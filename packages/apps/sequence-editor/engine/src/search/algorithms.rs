//! Search result types and sequence search algorithms.

use crate::constants::MAX_SEARCH_RESULTS;
use serde::Serialize;

#[derive(Serialize, Clone, Copy, Debug, PartialEq, Eq)]
#[serde(rename_all = "snake_case")]
pub enum MatrixType {
    Nucleotide,
    AminoAcid,
    RecordName,
}

/// `Serialize` lets `serde_wasm_bindgen` turn this straight into a plain JS
/// object (`{ row, col, matrix_type }`) when it crosses the wasm-bindgen boundary.
#[derive(Serialize, Clone, Debug, PartialEq, Eq)]
pub struct Match {
    /// Row (sequence) index of the match.
    pub row: usize,
    /// Column index where the match starts within the row.
    pub col: usize,
    pub matrix_type: MatrixType,
}

#[derive(Serialize, Clone, Debug, PartialEq, Eq)]
pub struct SearchResult {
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

    pub fn append(&mut self, other: SearchResult, max_search_results: usize) {
        self.truncated |= other.truncated;
        let remaining = max_search_results.saturating_sub(self.positions.len());
        if other.positions.len() > remaining {
            self.truncated = true;
        }
        let take = other.positions.len().min(remaining);
        self.positions
            .extend(other.positions.into_iter().take(take));
        self.num_matches = self.positions.len();
    }
}

pub fn sliding_window_search(
    matrix: &[Vec<u8>],
    query: &str,
    matrix_type: MatrixType,
) -> SearchResult {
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
