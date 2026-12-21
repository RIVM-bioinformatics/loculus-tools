use crate::MsaEngine;
use crate::alphabets::{is_amino, is_gap, is_iupac};
use serde::Serialize;
use wasm_bindgen::prelude::*;

#[cfg(test)]
#[path = "search_tests.rs"]
mod tests;

const MAX_SEARCH_RESULTS: usize = 10_000;

/// A single coordinate returned by the search engine.
#[derive(Serialize, Clone, Debug, PartialEq, Eq)]
pub struct Match {
    /// Row (sequence) index of the match.
    pub row: usize,
    /// Column index where the match starts within the row.
    pub col: usize,
    pub matrix_type: MatrixType,
}

#[derive(Serialize, Clone, Copy, Debug, PartialEq, Eq)]
#[serde(rename_all = "snake_case")]
pub enum MatrixType {
    Nucleotide,
    AminoAcid,
    RecordName,
}

#[derive(Serialize, Clone, Debug, PartialEq, Eq)]
struct SearchResult {
    pub query: String,
    pub num_matches: usize,
    pub truncated: bool,
    /// Positions of all matches found in the matrix.
    pub positions: Vec<Match>,
}

impl SearchResult {
    pub fn empty(query: &str) -> Self {
        SearchResult {
            query: query.to_string(),
            num_matches: 0,
            truncated: false,
            positions: Vec::new(),
        }
    }
}

fn is_valid_nucleotide_query(query: &str) -> bool {
    if query.is_empty() {
        return false;
    }
    for b in query.bytes().map(|byte| byte.to_ascii_uppercase()) {
        if !is_iupac(b) && !is_gap(b) {
            return false;
        }
    }
    true
}
fn is_valid_amino_acid_query(query: &str) -> bool {
    if query.is_empty() {
        return false;
    }
    for b in query.bytes().map(|byte| byte.to_ascii_uppercase()) {
        if !is_amino(b) && !is_gap(b) {
            return false;
        }
    }
    true
}
fn is_valid_record_name_query(query: &str) -> bool {
    if query.is_empty() {
        return false;
    }
    // Record names can contain arbitrary UTF-8 characters (e.g. internationalized headers).
    // Disallow newlines and null bytes which cannot appear in FASTA headers.
    !query.chars().any(|c| c == '\n' || c == '\r' || c == '\0')
}
// TODO: check/reimplement for updated amino acid sequences
fn search_amino_acid(&self, query: &str) -> SearchResult {
    if self.aminoacid_sequences.is_empty() || !self.is_valid_amino_acid_query(query) {
        return SearchResult::empty(query);
    }
    // let amino_acid_bytes: Vec<Vec<u8>> = self
    //     .aminoacid_sequences
    //     .iter()
    //     .map(|s| {
    //         let mut combined = s.frame_1.clone();
    //         combined.extend_from_slice(&s.frame_2);
    //         combined.extend_from_slice(&s.frame_3);
    //         combined
    //     })
    //     .collect();

    naive_search(&self.aminoacid_sequences, query, MatrixType::AminoAcid)
}

fn naive_search(matrix: &[Vec<u8>], query: &str, matrix_type: MatrixType) -> SearchResult {
    if query.is_empty() {
        return SearchResult::empty(query);
    }
    let query_bytes = query.as_bytes();
    let mut result = Vec::new();
    let mut truncated = false;

    for (row_idx, seq) in matrix.iter().enumerate() {
        let mut col_idx = 0;

        while col_idx + query_bytes.len() <= seq.len() {
            if seq[col_idx..col_idx + query_bytes.len()].eq_ignore_ascii_case(query_bytes) {
                if result.len() == MAX_SEARCH_RESULTS {
                    truncated = true;
                    break;
                }
                result.push(Match {
                    row: row_idx,
                    col: col_idx,
                    matrix_type,
                });
            }
            col_idx += 1;
        }
        if truncated {
            break;
        }
    }
    SearchResult {
        query: query.to_string(),
        num_matches: result.len(),
        truncated,
        positions: result,
    }
}

impl MsaEngine {
    fn search_nucleotide(&self, query: &str) -> SearchResult {
        if self.nucleotide_sequences.is_empty() || !is_valid_nucleotide_query(query) {
            SearchResult::empty(query)
        } else {
            naive_search(&self.nucleotide_sequences, query, MatrixType::Nucleotide)
        }
    }

    fn search_amino_acid(&self, query: &str) -> SearchResult {
        if self.aminoacid_sequences.is_empty() || !is_valid_amino_acid_query(query) {
            return SearchResult::empty(query);
        }
        let amino_acid_bytes: Vec<Vec<u8>> = self
            .aminoacid_sequences
            .iter()
            .map(|s| {
                let mut combined = s.frame_1.clone();
                combined.extend_from_slice(&s.frame_2);
                combined.extend_from_slice(&s.frame_3);
                combined
            })
            .collect();

        naive_search(&amino_acid_bytes, query, MatrixType::AminoAcid)
    }

    fn search_record_names(&self, query: &str) -> SearchResult {
        if self.names.is_empty() || !is_valid_record_name_query(query) {
            SearchResult::empty(query)
        } else {
            let query_uppercase = query.to_uppercase();
            let mut positions = Vec::new();
            let mut truncated = false;
            for (row, name) in self.names.iter().enumerate() {
                if name.to_uppercase().contains(&query_uppercase) {
                    if positions.len() == MAX_SEARCH_RESULTS {
                        truncated = true;
                        break;
                    }
                    positions.push(Match {
                        row,
                        col: 0,
                        matrix_type: MatrixType::RecordName,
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
    }

    fn search_all(&self, query: &str, check_record_names: bool) -> SearchResult {
        let nucleotide_result = self.search_nucleotide(query);
        let amino_acid_result = self.search_amino_acid(query);
        let record_names_result = if check_record_names {
            self.search_record_names(query)
        } else {
            SearchResult::empty(query)
        };

        let mut truncated = nucleotide_result.truncated
            || amino_acid_result.truncated
            || record_names_result.truncated;
        let mut all_positions = nucleotide_result.positions;
        all_positions.extend(amino_acid_result.positions);
        all_positions.extend(record_names_result.positions);
        if all_positions.len() > MAX_SEARCH_RESULTS {
            all_positions.truncate(MAX_SEARCH_RESULTS);
            truncated = true;
        }

        SearchResult {
            query: query.to_string(),
            num_matches: all_positions.len(),
            truncated,
            positions: all_positions,
        }
    }
}

/// Keep JS search function separate from Rust search logic
#[wasm_bindgen]
impl MsaEngine {
    pub fn search(&self, query: String, check_record_names: bool) -> Result<JsValue, JsValue> {
        console_log!(
            "Starting search with query: {}\nRecord names check: {}",
            query,
            check_record_names
        );

        let combined_result = self.search_all(&query, check_record_names);

        console_log!("Number of matches: {}", combined_result.num_matches);

        serde_wasm_bindgen::to_value(&combined_result)
            .map_err(|e| JsValue::from_str(&e.to_string()))
    }
}
