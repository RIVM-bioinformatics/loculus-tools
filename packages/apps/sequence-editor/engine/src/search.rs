use crate::alphabets::{is_amino, is_gap, is_iupac};
use crate::{MsaEngine, StructuredEngineError};
use serde::Serialize;
use wasm_bindgen::prelude::*;

#[cfg(test)]
#[path = "search_tests.rs"]
mod tests;

const MAX_SEARCH_RESULTS: usize = 10_000;

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize)]
pub enum MatrixType {
    Nucleotide,
    AminoAcid,
    RecordName,
}

#[wasm_bindgen]
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum ReadingMode {
    Nucleotides,
    NucleotidesPlusAminoacids,
    AminoAcid,
    AminoAcidsCondensed,
}

#[derive(Serialize, Clone, Debug, PartialEq, Eq)]
pub struct Match {
    pub row: usize,
    pub col: usize,
    pub matrix_type: MatrixType,
}

#[derive(Serialize, Clone, Debug, PartialEq, Eq)]
struct SearchResult {
    pub query: String,
    pub num_matches: usize,
    pub truncated: bool,
    pub positions: Vec<Match>,
}

impl SearchResult {
    fn empty(query: &str) -> Self {
        SearchResult {
            query: query.to_string(),
            num_matches: 0,
            truncated: false,
            positions: Vec::new(),
        }
    }
    fn append(&mut self, other: SearchResult, max_search_results: usize) {
        self.truncated |= other.truncated;
        let remaining = max_search_results.saturating_sub(self.positions.len());
        if other.positions.len() > remaining {
            self.truncated = true;
        }
        let take = other.positions.len().min(remaining);
        self.positions
            .extend(other.positions.into_iter().take(take));
    }
}

fn is_valid_query(query: &str, validation_fn: fn(u8) -> bool) -> bool {
    query
        .bytes()
        .map(|byte| byte.to_ascii_uppercase())
        .all(|b| validation_fn(b) || is_gap(b))
}

fn is_valid_record_name_query(query: &str) -> bool {
    // Record names can contain arbitrary UTF-8 characters (e.g. internationalized headers).
    // Disallow newlines and null bytes which cannot appear in FASTA headers.
    query.chars().all(|c| c != '\n' && c != '\r' && c != '\0')
}

fn sliding_window_search(matrix: &[Vec<u8>], query: &str, matrix_type: MatrixType) -> SearchResult {
    // I know the query is already validated and non-empty, but just to make sure
    if query.is_empty() {
        return SearchResult::empty(query);
    }
    let query_bytes = query.as_bytes();
    let mut positions = Vec::new();
    let mut truncated = false;

    'rows: for (row, sequence) in matrix.iter().enumerate() {
        if sequence.len() < query_bytes.len() {
            continue 'rows;
        }
        for (column, window) in sequence.windows(query_bytes.len()).enumerate() {
            if !window.eq_ignore_ascii_case(query_bytes) {
                continue;
            }
            if positions.len() >= MAX_SEARCH_RESULTS {
                truncated = true;
                break 'rows;
            }
            positions.push(Match {
                row,
                col: column,
                matrix_type,
            });
        }
    }
    SearchResult {
        query: query.to_string(),
        num_matches: positions.len(),
        truncated,
        positions,
    }
}

impl MsaEngine {
    fn search_record_names(&self, query: &str) -> SearchResult {
        if query.is_empty() || !is_valid_record_name_query(query) {
            return SearchResult::empty(query);
        }
        let query_uppercase = query.to_lowercase();
        let mut positions = Vec::new();
        let mut truncated = false;

        for (row, name) in self.names.iter().enumerate() {
            if !name.to_lowercase().contains(&query_uppercase) {
                continue;
            }

            if positions.len() >= MAX_SEARCH_RESULTS {
                truncated = true;
                break;
            }
            positions.push(Match {
                row,
                col: 0,
                matrix_type: MatrixType::RecordName,
            });
        }
        SearchResult {
            query: query.to_string(),
            num_matches: positions.len(),
            truncated,
            positions,
        }
    }

    fn orchestrate_search(
        &mut self,
        query: &str,
        reading_mode: ReadingMode,
        reading_frame: u8,
    ) -> Result<SearchResult, StructuredEngineError> {
        let mut result = SearchResult::empty(query);
        match reading_mode {
            ReadingMode::Nucleotides | ReadingMode::NucleotidesPlusAminoacids => {
                if is_valid_query(query, is_iupac) {
                    result.append(
                        sliding_window_search(
                            &self.nucleotide_sequences,
                            query,
                            MatrixType::Nucleotide,
                        ),
                        MAX_SEARCH_RESULTS,
                    );
                }
            }
            ReadingMode::AminoAcid | ReadingMode::AminoAcidsCondensed => {
                if is_valid_query(query, is_amino) {
                    self.ensure_amino_acid_cache(reading_frame)?;
                    result.append(
                        sliding_window_search(
                            &self.aminoacid_sequences,
                            query,
                            MatrixType::AminoAcid,
                        ),
                        MAX_SEARCH_RESULTS,
                    );
                }
            }
        }

        // then validate and search based on the reading mode
        if is_valid_record_name_query(query) {
            let record_name_result = self.search_record_names(query);
            result.append(record_name_result, MAX_SEARCH_RESULTS);
        }
        Ok(result)
    }
}

#[cfg(test)]
impl MsaEngine {
    fn search_nucleotide(&self, query: &str) -> SearchResult {
        if self.nucleotide_sequences.is_empty() || !is_valid_query(query, is_iupac) {
            return SearchResult::empty(query);
        }
        sliding_window_search(&self.nucleotide_sequences, query, MatrixType::Nucleotide)
    }

    fn search_all(&self, query: &str, check_record_names: bool) -> SearchResult {
        let mut result = self.search_nucleotide(query);
        if check_record_names && is_valid_record_name_query(query) {
            result.append(self.search_record_names(query), MAX_SEARCH_RESULTS);
        }
        result.num_matches = result.positions.len();
        result
    }
}

/// Keep JS search function separate from Rust search logic
#[wasm_bindgen]
impl MsaEngine {
    /// Logs info, validates request, activates orchestration
    pub fn search(
        &mut self,
        query: String,
        reading_mode: ReadingMode,
        reading_frame: u8,
    ) -> Result<JsValue, JsValue> {
        console_log!(
            "Starting search with query: {}\nReading mode: {:?}\nReading frame: {:?}",
            query,
            reading_mode,
            reading_frame
        );

        if query.is_empty() {
            return serde_wasm_bindgen::to_value(&SearchResult::empty(&query))
                .map_err(|e| JsValue::from_str(&e.to_string()));
        }
        if !(1..=3).contains(&reading_frame) {
            return Err(JsValue::from_str("Reading frame must be 1, 2, or 3"));
        }

        let combined_result = self
            .orchestrate_search(&query, reading_mode, reading_frame)
            .map_err(JsValue::from)?;

        console_log!("Number of matches: {}", combined_result.num_matches);

        serde_wasm_bindgen::to_value(&combined_result)
            .map_err(|e| JsValue::from_str(&e.to_string()))
    }
}
