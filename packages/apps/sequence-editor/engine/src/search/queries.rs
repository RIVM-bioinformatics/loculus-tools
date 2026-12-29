//! Engine-level search over nucleotide sequences, amino-acid translations, and record names.

use wasm_bindgen::JsValue;

use super::ReadingMode;
use super::algorithms::{Match, MatrixType, SearchResult, sliding_window_search};
use crate::alphabets::{self, is_amino, is_gap, is_iupac};
use crate::constants::MAX_SEARCH_RESULTS;
use crate::{MsaEngine, StructuredEngineError};

fn is_valid_query(query: &str, validation_fn: fn(u8) -> bool) -> bool {
    !query.is_empty()
        && query
            .bytes()
            .map(|byte| byte.to_ascii_uppercase())
            .all(|b| validation_fn(b) || is_gap(b))
}

fn is_valid_record_name_query(query: &str) -> bool {
    // Record names can contain arbitrary UTF-8 characters (e.g. internationalized headers).
    // Disallow newlines and null bytes which cannot appear in FASTA headers.
    !query.is_empty() && query.chars().all(|c| c != '\n' && c != '\r' && c != '\0')
}

pub(crate) fn search_record_names(engine: &MsaEngine, query: &str) -> SearchResult {
    if query.is_empty() || !is_valid_record_name_query(query) {
        return SearchResult::empty(query);
    }
    let query_lowercase = query.to_lowercase();
    let mut positions = Vec::new();
    let mut truncated = false;

    for (row, name) in engine.names.iter().enumerate() {
        if !name.to_lowercase().contains(&query_lowercase) {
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

pub(crate) fn orchestrate_search(
    engine: &mut MsaEngine,
    query: &str,
    reading_mode: ReadingMode,
    reading_frame: u8,
) -> Result<SearchResult, StructuredEngineError> {
    if query.is_empty() {
        return Ok(SearchResult::empty(query));
    }
    alphabets::validate_reading_frame(reading_frame)?;

    let mut result = SearchResult::empty(query);
    match reading_mode {
        ReadingMode::Nucleotides | ReadingMode::NucleotidesPlusAminoacids => {
            if is_valid_query(query, is_iupac) {
                result.append(
                    sliding_window_search(
                        &engine.nucleotide_sequences,
                        query,
                        MatrixType::Nucleotide,
                    ),
                    MAX_SEARCH_RESULTS,
                );
            }
        }
        ReadingMode::AminoAcid | ReadingMode::AminoAcidsCondensed => {
            if is_valid_query(query, is_amino) {
                alphabets::ensure_amino_acid_cache(engine, reading_frame)?;
                result.append(
                    sliding_window_search(
                        &engine.aminoacid_sequences,
                        query,
                        MatrixType::AminoAcid,
                    ),
                    MAX_SEARCH_RESULTS,
                );
            }
        }
    }

    if is_valid_record_name_query(query) {
        let record_name_result = search_record_names(engine, query);
        result.append(record_name_result, MAX_SEARCH_RESULTS);
    }
    Ok(result)
}

pub fn search(
    engine: &mut MsaEngine,
    query: &str,
    reading_mode: ReadingMode,
    reading_frame: u8,
) -> Result<JsValue, StructuredEngineError> {
    let combined_result = if query.is_empty() {
        SearchResult::empty(query)
    } else {
        orchestrate_search(engine, query, reading_mode, reading_frame)?
    };

    serde_wasm_bindgen::to_value(&combined_result)
        .map_err(|e| StructuredEngineError::with_code("SerializationError", e.to_string(), None))
}
