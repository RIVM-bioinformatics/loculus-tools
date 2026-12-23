//! Engine-level search over nucleotide sequences, amino-acid translations, and record names.

use wasm_bindgen::JsValue;


use crate::constants::MAX_SEARCH_RESULTS;
use super::algorithms::{Match, MatrixType, SearchResult, naive_search};
use crate::MsaEngine;
use crate::alphabets::{is_amino, is_gap, is_iupac};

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

pub(crate) fn search_nucleotide(engine: &MsaEngine, query: &str) -> SearchResult {
    if engine.nucleotide_sequences.is_empty() || !is_valid_nucleotide_query(query) {
        SearchResult::empty(query)
    } else {
        naive_search(&engine.nucleotide_sequences, query, MatrixType::Nucleotide)
    }
}

//TODO: check/reimplement for updated amino acid sequences
pub(crate) fn search_amino_acid(engine: &MsaEngine, query: &str) -> SearchResult {
    if engine.aminoacid_sequences.is_empty() || !is_valid_amino_acid_query(query) {
        return SearchResult::empty(query);
    }
    // let amino_acid_bytes: Vec<Vec<u8>> = engine
    //     .aminoacid_sequences
    //     .iter()
    //     .map(|s| {
    //         let mut combined = s.frame_1.clone();
    //         combined.extend_from_slice(&s.frame_2);
    //         combined.extend_from_slice(&s.frame_3);
    //         combined
    //     })
    //     .collect();

    naive_search(&engine.aminoacid_sequences, query, MatrixType::AminoAcid)
}

pub(crate) fn search_record_names(engine: &MsaEngine, query: &str) -> SearchResult {
    if engine.names.is_empty() || !is_valid_record_name_query(query) {
        SearchResult::empty(query)
    } else {
        let query_uppercase = query.to_uppercase();
        let mut positions = Vec::new();
        let mut truncated = false;
        for (row, name) in engine.names.iter().enumerate() {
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

pub(crate) fn search_all(
    engine: &MsaEngine,
    query: &str,
    check_record_names: bool,
) -> SearchResult {
    let nucleotide_result = search_nucleotide(engine, query);
    let amino_acid_result = search_amino_acid(engine, query);
    let record_names_result = if check_record_names {
        search_record_names(engine, query)
    } else {
        SearchResult::empty(query)
    };

    let mut truncated =
        nucleotide_result.truncated || amino_acid_result.truncated || record_names_result.truncated;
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

pub fn search(
    engine: &MsaEngine,
    query: &str,
    check_record_names: bool,
) -> Result<JsValue, JsValue> {
    console_log!(
        "Starting search with query: {}\nRecord names check: {}",
        query,
        check_record_names
    );

    let combined_result = search_all(engine, query, check_record_names);

    console_log!("Number of matches: {}", combined_result.num_matches);

    serde_wasm_bindgen::to_value(&combined_result).map_err(|e| JsValue::from_str(&e.to_string()))
}
