//! Sequence-editor rust based wasm engine.
//!
//! The engine stores the alignment matrix as `Vec<Vec<u8>>` of ASCII bytes
//! (e.g. `b'A'`, `b'-'`). All public methods are exposed to JavaScript via
//! `wasm-bindgen`. Viewport extraction returns JavaScript typed arrays so the
//! owning Web Worker can transfer their buffers across `postMessage` without
//! handing out raw pointers into WASM linear memory.
//!
//! This crate root acts as the thin functional entrypoint: core primitives
//! live at the root (`alphabets`, `constants`, `errors`, `modification`,
//! `viewport`), while domain-specific logic lives in dedicated modules
//! (`io`, `mutations`, `history`, `search`, `alignment`).

// Bound to the JS `console.log`, so this works in both the main thread and
// Web Worker (the engine's actual home) — both expose a global `console`.
#[cfg(target_arch = "wasm32")]
#[wasm_bindgen]
extern "C" {
    #[wasm_bindgen(js_namespace = console)]
    fn log(s: &str);
}

/// `println!`-style logging that shows up in the browser/worker devtools
/// console. Use like `console_log!("query={:?} rows={}", query, n);`.
#[cfg(target_arch = "wasm32")]
macro_rules! console_log {
    ($($arg:tt)*) => { log(&format!($($arg)*)) };
}

#[cfg(not(target_arch = "wasm32"))]
macro_rules! console_log {
    ($($arg:tt)*) => {
        let _ = format!($($arg)*);
    };
}


mod alphabets;
mod constants;
mod history;
mod search_algorithms;
mod mutations;
mod data_modification;
mod errors;
mod alignment;
mod io;

pub use data_modification::DataModificationResult;
pub use errors::{EditError, ErrorContext, InvalidCharacterContext, StructuredEngineError};
pub use mutations::MoveDirection;
pub use alignment::run_mafft_alignment;

use constants::{
  MAX_VIEWPORT_BYTES,
  DEFAULT_MAX_HISTORY_BYTES, 
  DEFAULT_MAX_UNDO_DEPTH
};
use history::UndoCommand;
use alphabets::{is_amino, is_gap, is_iupac, translate_codon};
use mafft::{AlignmentMode, MafftEngine, ScoringModel, SeqType, Sequence, SequenceSet};
use search_algorithms::{MAX_SEARCH_RESULTS, Match, MatrixType, SearchResult, naive_search};
use serde::Serialize;
use std::collections::VecDeque;
use wasm_bindgen::prelude::*;

/// The core MSA engine. Owns the alignment matrix, row names, the reusable
/// viewport buffer, and the bounded undo/redo stacks.
#[wasm_bindgen]
pub struct MsaEngine {
    /// `nucleotide_sequences`; the inner matrix of ASCII bytes (e.g. `b'A'`, `b'-'`).
    /// `aminoacid_sequences`; lazily computed 3-frame amino-acid translation cache.
    /// `reading_frame`; the current reading frame for amino-acid translation (1, 2, or 3).
    /// `names`; row names / identifiers (one per sequence, in order).
    /// `alignment_width`; global alignment width (number of columns). Set to
    /// the length of the longest sequence after all sequences are loaded.
    /// `viewport_buffer`; reusable buffer for viewport extraction. Cleared and refilled on each `update_viewport` call to avoid per-scroll allocations.
    /// `undo_stack` and `redo_stack`; bounded transactional history of compact edits.
    pub(crate) nucleotide_sequences: Vec<Vec<u8>>,
    pub(crate) aminoacid_sequences: Vec<Vec<u8>>,
    pub(crate) codon_overlay: Vec<Vec<u8>>,
    pub(crate) include_codon_map: bool,
    pub(crate) include_translation_map: bool,
    pub(crate) reading_frame: Option<u8>,
    pub(crate) names: Vec<String>,
    pub(crate) alignment_width: usize,
    pub(crate) viewport_buffer: Vec<u8>,
    pub(crate) undo_stack: VecDeque<UndoCommand>,
    pub(crate) redo_stack: VecDeque<UndoCommand>,
    pub(crate) history_bytes: usize,
    pub(crate) max_undo_depth: usize,
    pub(crate) max_history_bytes: usize,
    pub(crate) revision: usize,
}

#[derive(Clone, Copy, Debug, PartialEq, Eq)]
enum TranslateError {
    InvalidReadingFrame { frame: u8 },
}

impl From<TranslateError> for StructuredEngineError {
    fn from(error: TranslateError) -> Self {
        match error {
            TranslateError::InvalidReadingFrame { frame } => Self {
                code: "InvalidReadingFrame".to_owned(),
                message: format!("Invalid reading frame {frame}; expected frame 1, 2, or 3"),
                context: Some(Box::new(ErrorContext {
                    frame: Some(frame),
                    ..ErrorContext::default()
                })),
            },
        }
    }
}

/// Return the length of an inclusive range `[start, end]`, or `None` if the
/// range is invalid or would overflow `usize`.
fn inclusive_range_len(start: usize, end: usize) -> Option<usize> {
    end.checked_sub(start)?.checked_add(1)
}


#[wasm_bindgen]
impl MsaEngine {
    /// Construct an empty engine.
    #[wasm_bindgen(constructor)]
    pub fn new() -> MsaEngine {
        MsaEngine {
            nucleotide_sequences: Vec::new(),
            aminoacid_sequences: Vec::new(),
            reading_frame: None,
            codon_overlay: Vec::new(),
            include_codon_map: false,
            include_translation_map: false,
            names: Vec::new(),
            alignment_width: 0,
            // Pre-allocate for a typical screen-sized viewport (rows * cols).
            // Will grow automatically if a larger slice is requested.
            viewport_buffer: Vec::with_capacity(5000),
            undo_stack: VecDeque::new(),
            redo_stack: VecDeque::new(),
            history_bytes: 0,
            max_undo_depth: DEFAULT_MAX_UNDO_DEPTH,
            max_history_bytes: DEFAULT_MAX_HISTORY_BYTES,
            revision: 0,
        }
    }

    /// Reset the engine to its initial empty state, clearing all sequences,
    /// names, cached amino-acid translations, viewport buffer, and undo/redo history.
    /// Advances the `revision` so in-flight async workflows are rejected; the
    /// result therefore always reports `changed: true`.
    #[wasm_bindgen]
    pub fn reset(&mut self) -> Result<DataModificationResult, StructuredEngineError> {
        self.track_modification(|engine| {
            let next_revision = engine.revision.wrapping_add(1);
            let max_undo_depth = engine.max_undo_depth;
            let max_history_bytes = engine.max_history_bytes;
            *engine = Self::new();
            engine.revision = next_revision;
            engine.max_undo_depth = max_undo_depth;
            engine.max_history_bytes = max_history_bytes;
            Ok(())
        })
    }

    /// Get the current revision number of the engine.
    pub fn get_revision(&self) -> usize {
        self.revision
    }

    /// Whether callers requested the codon translation map for rendering.
    pub fn get_include_codon_map(&self) -> bool {
        self.include_codon_map
    }

    /// Enable or disable returning the codon translation map to the frontend.
    pub fn set_include_codon_map(&mut self, include: bool) {
        self.include_codon_map = include;
    }

    pub fn get_reading_frame(&self) -> Option<u8> {
        self.reading_frame
    }

    pub fn set_reading_frame(&mut self, reading_frame: Option<u8>) {
        if self.reading_frame != reading_frame {
            self.aminoacid_sequences.clear();
            self.codon_overlay.clear();
            self.reading_frame = reading_frame;
        }
    }

    /// Whether callers requested the translation map for rendering.
    pub fn get_include_translation_map(&self) -> bool {
        self.include_translation_map
    }

    /// Enable or disable returning the translation map to the frontend.
    pub fn set_include_translation_map(&mut self, include: bool) {
        self.include_translation_map = include;
    }

    /// Estimated total heap size (in bytes) of the undo and redo stacks.
    pub fn get_history_bytes(&self) -> usize {
        self.history_bytes
    }

    /// Configured maximum number of commands retained on the undo stack.
    pub fn get_max_undo_depth(&self) -> usize {
        self.max_undo_depth
    }

    /// Update the maximum undo depth and evicting the oldest undo entries if exceeded.
    pub fn set_max_undo_depth(&mut self, max_depth: usize) {
        self.max_undo_depth = max_depth;
        while self.undo_stack.len() > self.max_undo_depth {
            self.undo_stack.pop_front();
        }
        UndoCommand::recompute_history_bytes(self);
    }

    /// Configured maximum estimated heap byte budget for undo/redo history.
    pub fn get_max_history_bytes(&self) -> usize {
        self.max_history_bytes
    }

    /// Update the maximum history byte size and evicting the oldest entries if exceeded.
    pub fn set_max_history_bytes(&mut self, max_bytes: usize) {
        self.max_history_bytes = max_bytes;
        UndoCommand::recompute_history_bytes(self);
        while !self.undo_stack.is_empty() && self.history_bytes > self.max_history_bytes {
            self.undo_stack.pop_front();
            UndoCommand::recompute_history_bytes(self);
        }
        while !self.redo_stack.is_empty() && self.history_bytes > self.max_history_bytes {
            self.redo_stack.pop_front();
            UndoCommand::recompute_history_bytes(self);
        }
    }

    /// Parse FASTA content and prepend the parsed sequences in order ahead
    /// of any existing rows.
    ///
    /// If the engine already contains state (sequences or undo/redo history),
    /// a compact `PrependSequences` command is recorded so the addition can be undone.
    /// If the engine is empty and has no history, no undo record is created
    /// (`undo_depth == 0`) while `revision` still advances.
    ///
    /// Empty or headerless-empty input is a no-op (`revision`, `redo_stack`, and
    /// `aminoacid_sequences` are left untouched).
    ///
    /// The global `alignment_width` is updated to `max(existing_width, batch_width)`.
    /// Shorter sequences are NOT automatically padded in memory; callers can
    /// detect ragged alignments via `get_row_length` and viewport extractions
    /// pad with spaces.
    ///
    /// Returns `changed: false` for empty input. Invalid sequence characters
    /// reject the load without changing the current engine state.
    pub fn load_fasta(
        &mut self,
        fasta_content: &str,
    ) -> Result<DataModificationResult, StructuredEngineError> {
        self.track_modification(|engine| io::load_fasta(engine, fasta_content))
    }

    /// Extract a windowed slice of the matrix into the reusable viewport buffer
    /// and return it as a `Uint8Array`.
    ///
    /// The slice covers rows `[start_row, end_row]` inclusive and columns
    /// `[start_col, end_col]` inclusive. Row indices are clamped to the
    /// number of loaded sequences. Every row always contributes exactly
    /// `(end_col - start_col + 1)` bytes; columns that lie beyond the end of
    /// the sequence are filled with `b' '` (space). This keeps the buffer
    /// strictly row-major with a fixed stride, so callers can index
    /// `bytes[r * cols + c]` without inspecting per-row lengths.
    #[wasm_bindgen]
    pub fn update_viewport(
        &mut self,
        start_row: usize,
        end_row: usize,
        start_col: usize,
        end_col: usize,
    ) -> js_sys::Uint8Array {
        self.viewport_buffer.clear();

        // Clamp row range to valid bounds.
        if self.nucleotide_sequences.is_empty() {
            return js_sys::Uint8Array::new(&wasm_bindgen::JsValue::from(0));
        }
        let row_end = end_row.min(self.nucleotide_sequences.len() - 1);
        if start_row > row_end {
            return js_sys::Uint8Array::new(&wasm_bindgen::JsValue::from(0));
        }
        // If the start column is greater than the end column, return an empty slice.
        if start_col > end_col {
            return js_sys::Uint8Array::new(&wasm_bindgen::JsValue::from(0));
        }

        // Compute the number of rows and columns in the requested slice, checking for overflow.
        let rows = match inclusive_range_len(start_row, row_end) {
            Some(rows) => rows,
            None => {
                return js_sys::Uint8Array::new(&wasm_bindgen::JsValue::from(0));
            }
        };

        // Fixed column stride: every row contributes exactly this many bytes.
        let cols = match inclusive_range_len(start_col, end_col) {
            Some(cols) => cols,
            None => {
                return js_sys::Uint8Array::new(&wasm_bindgen::JsValue::from(0));
            }
        };

        // Check that the total byte length does not exceed the maximum allowed for the viewport buffer.
        let byte_len = match rows.checked_mul(cols) {
            Some(byte_len) if byte_len <= MAX_VIEWPORT_BYTES => byte_len,
            _ => {
                return js_sys::Uint8Array::new(&wasm_bindgen::JsValue::from(0));
            }
        };

        // Reserve the necessary capacity in the viewport buffer. If it fails, return an empty Uint8Array.
        if self.viewport_buffer.try_reserve_exact(byte_len).is_err() {
            return js_sys::Uint8Array::new(&wasm_bindgen::JsValue::from(0));
        }

        // Actual viewport extraction logic
        for r in start_row..=row_end {
            if let Some(seq) = self.nucleotide_sequences.get(r) {
                let row_start = self.viewport_buffer.len();
                self.viewport_buffer.extend_from_slice(&seq[..]);
                self.viewport_buffer
                    .resize(row_start + self.alignment_width, b' ');
            }
        }
        js_sys::Uint8Array::from(&self.viewport_buffer[..])
    }

    /// create a function for checking the query input
    /// It should be in the alphabet of the sequences, otherwise return an error message
    fn is_valid_nucleotide_query(&self, query: &str) -> bool {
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

    fn is_valid_amino_acid_query(&self, query: &str) -> bool {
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

    fn is_valid_record_name_query(&self, query: &str) -> bool {
        if query.is_empty() {
            return false;
        }
        // Record names can contain arbitrary UTF-8 characters (e.g. internationalized headers).
        // Disallow newlines and null bytes which cannot appear in FASTA headers.
        !query.chars().any(|c| c == '\n' || c == '\r' || c == '\0')
    }

    fn search_nucleotide(&self, query: &str) -> SearchResult {
        if self.nucleotide_sequences.is_empty() || !self.is_valid_nucleotide_query(query) {
            SearchResult::empty(query)
        } else {
            naive_search(&self.nucleotide_sequences, query, MatrixType::Nucleotide)
        }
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

    fn search_record_names(&self, query: &str) -> SearchResult {
        if self.names.is_empty() || !self.is_valid_record_name_query(query) {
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

    #[wasm_bindgen]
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

    fn get_amino_acid_codon_overlay(
        reading_frame: u8,
        nucleotide_sequences: &[Vec<u8>],
        alignment_width: usize,
    ) -> Vec<Vec<u8>> {
        let mut amino_acid_codon_overlay = Vec::new();
        let frame_offset = usize::from(reading_frame - 1);
        for seq in nucleotide_sequences.iter() {
            let mut amino_acid_codon_overlay_per_seq: Vec<u8> = Vec::new();

            //Check if the sequence is shorter than the frame offset and adjust accordingly
            let sequence_frame_offset = frame_offset.min(seq.len());

            // add X for incomplete codon at the start based on reading_frame
            amino_acid_codon_overlay_per_seq.extend(vec![b'X'; sequence_frame_offset]);

            // translate codons in the sequence starting from the reading frame offset
            for codon in seq[sequence_frame_offset..].chunks(3) {
                if codon.len() < 3 {
                    // if the codon is incomplete, fill with X
                    amino_acid_codon_overlay_per_seq.extend(vec![b'X'; codon.len()]);
                } else {
                    let translated_codon = translate_codon([codon[0], codon[1], codon[2]]);
                    amino_acid_codon_overlay_per_seq.extend(vec![translated_codon; 3]);
                }
            }
            amino_acid_codon_overlay_per_seq.resize(alignment_width, b' ');
            amino_acid_codon_overlay.push(amino_acid_codon_overlay_per_seq);
        }
        amino_acid_codon_overlay
    }

    #[wasm_bindgen]
    pub fn codon_overlay(
        &mut self,
        reading_frame: u8,
    ) -> Result<js_sys::Uint8Array, wasm_bindgen::JsValue> {
        if !(1..=3).contains(&reading_frame) {
            return Err(
                StructuredEngineError::from(TranslateError::InvalidReadingFrame {
                    frame: reading_frame,
                })
                .into(),
            );
        }

        if !self.include_codon_map {
            return Ok(js_sys::Uint8Array::new(&wasm_bindgen::JsValue::from(0)));
        }

        if self.nucleotide_sequences.is_empty() {
            return Ok(js_sys::Uint8Array::new(&wasm_bindgen::JsValue::from(0)));
        }

        if self.codon_overlay.is_empty() || self.reading_frame != Some(reading_frame) {
            self.set_reading_frame(Some(reading_frame));
            self.codon_overlay = Self::get_amino_acid_codon_overlay(
                reading_frame,
                &self.nucleotide_sequences,
                self.alignment_width,
            );
        }

        if self.codon_overlay.is_empty() {
            return Ok(js_sys::Uint8Array::new(&wasm_bindgen::JsValue::from(0)));
        }

        Ok(js_sys::Uint8Array::from(
            self.codon_overlay.concat().as_slice(),
        ))
    }

    /// Get the amino acid sequences for a specific reading frame from the nucleotide sequences.
    /// `reading_frame` should be 1, 2, or 3.
    /// `nucleotide_sequences` is a slice of nucleotide sequences to translate.
    ///
    /// Returns a vector of amino acid sequences corresponding to the input nucleotide sequences.
    fn get_amino_acid_sequences(
        reading_frame: u8,
        nucleotide_sequences: &[Vec<u8>],
    ) -> Vec<Vec<u8>> {
        let mut amino_acid_sequences = Vec::new();
        let frame_offset = usize::from(reading_frame - 1);
        for seq in nucleotide_sequences.iter() {
            let mut amino_acid_sequence: Vec<u8> = Vec::new();

            //Check if the sequence is shorter than the frame offset and adjust accordingly
            let sequence_frame_offset = frame_offset.min(seq.len());

            amino_acid_sequence.extend(vec![b'X'; sequence_frame_offset.div_ceil(3)]);

            // translate codons in the sequence starting from the reading frame offset
            for codon in seq[sequence_frame_offset..].chunks(3) {
                if codon.len() < 3 {
                    // if the codon is incomplete, fill with X
                    amino_acid_sequence.extend(vec![b'X']);
                } else {
                    let translated_codon = translate_codon([codon[0], codon[1], codon[2]]);
                    amino_acid_sequence.extend(vec![translated_codon]);
                }
            }
            amino_acid_sequences.push(amino_acid_sequence);
        }

        let alignment_width = amino_acid_sequences.iter().map(Vec::len).max().unwrap_or(0);
        for amino_acid_sequence in &mut amino_acid_sequences {
            amino_acid_sequence.resize(alignment_width, b' ');
        }
        amino_acid_sequences
    }

    #[wasm_bindgen]
    pub fn translate(
        &mut self,
        reading_frame: u8,
    ) -> Result<js_sys::Uint8Array, wasm_bindgen::JsValue> {
        if !(1..=3).contains(&reading_frame) {
            return Err(
                StructuredEngineError::from(TranslateError::InvalidReadingFrame {
                    frame: reading_frame,
                })
                .into(),
            );
        }

        if !self.include_translation_map {
            return Ok(js_sys::Uint8Array::new(&wasm_bindgen::JsValue::from(0)));
        }

        if self.nucleotide_sequences.is_empty() {
            return Ok(js_sys::Uint8Array::new(&wasm_bindgen::JsValue::from(0)));
        }

        if self.aminoacid_sequences.is_empty() || self.reading_frame != Some(reading_frame) {
            self.set_reading_frame(Some(reading_frame));
            self.aminoacid_sequences =
                Self::get_amino_acid_sequences(reading_frame, &self.nucleotide_sequences);
        }

        if self.aminoacid_sequences.is_empty() {
            return Ok(js_sys::Uint8Array::new(&wasm_bindgen::JsValue::from(0)));
        }

        Ok(js_sys::Uint8Array::from(
            self.aminoacid_sequences.concat().as_slice(),
        ))
    }

    /// Number of bytes currently held in the viewport buffer.
    pub fn get_viewport_len(&self) -> usize {
        self.viewport_buffer.len()
    }

    /// Number of sequences currently loaded.
    pub fn get_sequence_count(&self) -> usize {
        self.nucleotide_sequences.len()
    }

    /// Global alignment width (columns). Zero if nothing is loaded.
    pub fn get_alignment_width(&self) -> usize {
        self.alignment_width
    }

    /// Return the name/identifier of a given row, or an empty string if the
    /// index is out of range.
    pub fn get_name(&self, row: usize) -> String {
        self.names.get(row).cloned().unwrap_or_default()
    }

    /// Return the raw byte at `(row, col)`, or `0` if out of range.
    /// Useful for the test harness to spot-check individual cells.
    pub fn get_base(&self, row: usize, col: usize) -> u8 {
        self.nucleotide_sequences
            .get(row)
            .and_then(|seq| seq.get(col).copied())
            .unwrap_or(0)
    }

    /// Return the length of a specific row, or `0` if the row index is invalid.
    pub fn get_row_length(&self, row: usize) -> usize {
        self.nucleotide_sequences
            .get(row)
            .map(|seq| seq.len())
            .unwrap_or(0)
    }

    /// Returns the full matrix as a fasta byte vector.
    /// `include_gaps` determines whether gap characters (`-`) are included in the output.
    /// sequences and record-names are separated with a newline.
    fn export_fasta_bytes(&self, include_gaps: bool) -> Vec<u8> {
        let seq_len: usize = if include_gaps {
            self.nucleotide_sequences
                .iter()
                .map(|s| s.len() + 1)
                .sum::<usize>()
        } else {
            self.nucleotide_sequences
                .iter()
                .map(|s| s.iter().filter(|&&b| !is_gap(b)).count() + 1)
                .sum::<usize>()
        };
        let header_len: usize = self.names.iter().map(|n| n.len() + 2).sum::<usize>();
        let total_len = header_len + seq_len;
        let mut fasta = Vec::with_capacity(total_len);

        for (name, sequence) in self.names.iter().zip(&self.nucleotide_sequences) {
            fasta.push(b'>');
            fasta.extend_from_slice(name.as_bytes());
            fasta.push(b'\n');
            if include_gaps {
                fasta.extend_from_slice(sequence);
            } else {
                for &byte in sequence {
                    if !is_gap(byte) {
                        fasta.push(byte);
                    }
                }
            }
            fasta.push(b'\n');
        }

        fasta
    }

    /// Serialize the full matrix as a gapped FASTA.
    /// Returns the bytes wrapped in a `js_sys::Uint8Array`.
    /// Each record is emitted in its current row order and ends with a newline.
    /// An empty engine exports an empty buffer.
    pub fn export_gapped_fasta(&self) -> Result<js_sys::Uint8Array, StructuredEngineError> {
        io::export_gapped_fasta(self)
    }

    /// Serialize the current full matrix as an ungapped FASTA.
    /// Meaning that all gap characters (`-`) are stripped from every sequence.
    /// Returns the bytes wrapped in a `js_sys::Uint8Array`.
    /// Each record is emitted in its current row order and ends with a newline.
    /// An empty engine exports an empty buffer.
    pub fn export_ungapped_fasta(&self) -> Result<js_sys::Uint8Array, StructuredEngineError> {
        io::export_ungapped_fasta(self)
    }

    /// Simultaneous block character change (substitution) on a subset of rows
    /// and columns. Rows and columns outside `row_indices` and `col_indices`
    /// are untouched. Out-of-range rows or columns are silently skipped.
    /// Positions already equal to `new_base` are skipped; if no cell changes,
    /// this is a no-op (`revision`, `redo_stack`, and `aminoacid_sequences` are preserved).
    ///
    /// The entire operation is recorded as a single transaction in the undo stack.
    /// Returns a typed error on validation failure; no rows are modified.
    pub fn mutate_base(
        &mut self,
        row_indices: &[usize],
        col_indices: &[usize],
        new_base: u8,
    ) -> Result<DataModificationResult, StructuredEngineError> {
        self.track_modification(|engine| {
            mutations::mutate_base(engine, row_indices, col_indices, new_base)
        })
    }

    /// Simultaneous gap insertion at a single column index on a subset of
    /// rows. The inserted character is always `-` (gap). Target rows receive
    /// the gap at the clamped insertion column; non-target rows have a `-`
    /// appended at the end to keep matrix width consistent.
    ///
    /// If the matrix is empty or no valid in-bounds row indices are provided,
    /// this is doing nothing.
    pub fn insert_at_subset(
        &mut self,
        row_indices: &[usize],
        col_idx: usize,
    ) -> Result<DataModificationResult, StructuredEngineError> {
        self.track_modification(|engine| mutations::insert_at_subset(engine, row_indices, col_idx))
    }

    /// Simultaneous deletion at a single column index on a subset of rows.
    /// Only rows in `row_indices` are affected: the character at `col_idx`
    /// is removed and a `-` is appended at the end to keep width unchanged.
    /// Non-target rows are completely untouched.
    ///
    /// If no in-bounds target rows have a base at `col_idx`, this is a no-op.
    /// Returns `DeleteNotGap` if any target position contains a non-`-`
    /// character; the operation is all-or-nothing.
    pub fn delete_at_subset(
        &mut self,
        row_indices: &[usize],
        col_idx: usize,
    ) -> Result<DataModificationResult, StructuredEngineError> {
        self.track_modification(|engine| mutations::delete_at_subset(engine, row_indices, col_idx))
    }

    /// Delete a column from every row, shrinking `alignment_width` by 1.
    /// This is the width-preserving inverse of a full-column insert.
    /// Returns `changed: false` when the matrix is empty or `col_idx` is out of range.
    pub fn delete_column(
        &mut self,
        col_idx: usize,
    ) -> Result<DataModificationResult, StructuredEngineError> {
        self.track_modification(|engine| mutations::delete_column(engine, col_idx))
    }

    /// Move a contiguous block of IUPAC characters horizontally by 1 position
    /// across one or more rows. Each call moves exactly 1 position; callers must
    /// issue multiple calls for multi-position moves.
    ///
    /// `col_indices` is treated as a range `[min, max]`, non-contiguous
    /// indices are clamped to their min/max.
    ///
    /// **Left move:** validates the selected chars are IUPAC and the position
    /// to the left is `-`, then rotates the block left by 1.
    ///
    /// **Right move:** validates the selected chars are IUPAC and the position
    /// to the right is `-`, then rotates the block right by 1.
    ///
    /// The entire operation is recorded as a single transaction in the undo stack.
    /// Returns a typed error on failure; the operation is all-or-nothing.
    pub fn move_horizontal(
        &mut self,
        row_indices: &[usize],
        col_indices: &[usize],
        direction: MoveDirection,
    ) -> Result<DataModificationResult, StructuredEngineError> {
        self.track_modification(|engine| {
            mutations::move_horizontal(engine, row_indices, col_indices, direction)
        })
    }

    /// Move the specified rows relative to their current positions by `delta`
    /// steps (+ for down, - for up). Disjoint rows preserve their relative spacing
    /// unless blocked by alignment boundaries. Rows hitting boundaries remain at
    /// their boundary while other rows continue shifting.
    ///
    /// Even for multi-step shifts, this records at most ONE `RowReorder` command
    /// on the undo stack, and records nothing if no rows actually move.
    pub fn move_rows_relative(
        &mut self,
        row_indices: &[usize],
        delta: isize,
    ) -> Result<DataModificationResult, StructuredEngineError> {
        self.track_modification(|engine| mutations::move_rows_relative(engine, row_indices, delta))
    }


    /// Move the specified rows and simultaneously group them into a contiguous
    /// block placed starting at `target_row`. Selected rows preserve their
    /// relative order within the group. Unselected rows preserve their relative
    /// order around the inserted group.
    ///
    /// Clamps `target_row` to `0..=(N - selected_count)`.
    /// Records at most ONE `RowReorder` command on the undo stack, and nothing
    /// if the resulting order is unchanged.
    pub fn move_rows_grouped(
        &mut self,
        row_indices: &[usize],
        target_row: usize,
    ) -> Result<DataModificationResult, StructuredEngineError> {
        self.track_modification(|engine| {
            mutations::move_rows_grouped(engine, row_indices, target_row)
        })
    }

    /// Snap the specified rows to the top (index 0) as a grouped contiguous block,
    /// preserving their relative order.
    pub fn move_rows_to_top(
        &mut self,
        row_indices: &[usize],
    ) -> Result<DataModificationResult, StructuredEngineError> {
        self.track_modification(|engine| mutations::move_rows_to_top(engine, row_indices))
    }

    /// Snap the specified rows to the bottom as a grouped contiguous block,
    /// preserving their relative order.
    pub fn move_rows_to_bottom(
        &mut self,
        row_indices: &[usize],
    ) -> Result<DataModificationResult, StructuredEngineError> {
        self.track_modification(|engine| mutations::move_rows_to_bottom(engine, row_indices))
    }

    /// Move the specified rows up by 1 position, preserving relative spacing.
    /// Rows already at the top (index 0) are skipped.
    /// Returns `changed: false` without creating an undo entry if no row moved.
    pub fn move_rows_up(
        &mut self,
        row_indices: &[usize],
    ) -> Result<DataModificationResult, StructuredEngineError> {
        self.track_modification(|engine| mutations::move_rows_up(engine, row_indices))
    }

    /// Move the specified rows down by 1 position, preserving relative spacing.
    /// Rows already at the bottom are skipped.
    /// Returns `changed: false` without creating an undo entry if no row moved.
    pub fn move_rows_down(
        &mut self,
        row_indices: &[usize],
    ) -> Result<DataModificationResult, StructuredEngineError> {
        self.track_modification(|engine| mutations::move_rows_down(engine, row_indices))
    }

    /// Delete one or more rows from the matrix by row index.
    ///
    /// Out-of-bounds indices are ignored, and duplicate indices are deduplicated.
    /// If no valid in-bounds rows are specified or the matrix is already empty,
    /// this is a safe no-op and records no undo entry.
    ///
    /// Otherwise, moves the deleted rows into a compact `DeleteRows` record,
    /// removes them from `nucleotide_sequences` and `names`, recomputes
    /// `alignment_width` from the remaining sequences (or sets it to 0 if all
    /// rows were deleted).
    pub fn delete_rows(
        &mut self,
        row_indices: &[usize],
    ) -> Result<DataModificationResult, StructuredEngineError> {
        self.track_modification(|engine| mutations::delete_rows(engine, row_indices))
    }

    /// Re-align all sequences in the matrix using MAFFT FFT-NS-1.
    /// To use FFT-NS-1, initialize the MAFFT engine with `AlignmentMode::FftNs2` and set `with_retree(1)`.
    /// This forces the number of tree build steps to 1, ensuring FFT-NS-1 behavior.
    ///
    /// Preserves all-gap or empty rows mid-edit by padding them with gaps to the resulting
    /// alignment width. Explicitly strips existing gaps from sequences containing nucleotide
    /// residues before progressive alignment.
    ///
    /// Captures a `ReplaceMatrix` swap before modification so that the
    /// entire re-alignment can be undone and redone via `undo()` and `redo()`.
    ///
    /// If there are fewer than 2 sequences, this is a safe no-op.
    pub fn realign(&mut self) -> Result<DataModificationResult, StructuredEngineError> {
        self.track_modification(alignment::realign)
    }

    /// Apply an externally aligned FASTA into the engine, recording a single
    /// `ReplaceMatrix` undo transaction so the alignment can be undone and redone
    /// via `undo()` and `redo()`.
    ///
    /// When `expected_revision` is `Some(rev)` and `rev != self.revision`,
    /// rejects the stale alignment with error code `"StaleRevision"` before
    /// parsing the FASTA.
    ///
    /// Enforces strict validation:
    /// - Sequence count must match the currently loaded matrix.
    /// - All rows in the aligned FASTA must have equal length (uniform alignment width).
    /// - Sequence headers and ordering must strictly match `self.names`.
    /// - Ungapped nucleotide residue identities must be conserved for each sequence.
    pub fn apply_aligned_fasta(
        &mut self,
        fasta_content: &str,
        expected_revision: Option<usize>,
    ) -> Result<DataModificationResult, StructuredEngineError> {
        self.track_modification(|engine| {
            alignment::apply_aligned_fasta(engine, fasta_content, expected_revision)
        })
    }

    /// Undo the most recent command. Returns `changed: false` if the undo stack
    /// is empty or the command had no applicable target. Never returns `Err`
    /// today; the `Result` keeps the signature uniform with other mutations.
    pub fn undo(&mut self) -> Result<DataModificationResult, StructuredEngineError> {
        self.track_modification(|engine| {
            history::apply_undo_action(engine);
            Ok(())
        })
    }

    /// Redo the most recently undone command. Returns `changed: false` if the
    /// redo stack is empty or the command had no applicable target. Never
    /// returns `Err` today; the `Result` keeps the signature uniform.
    pub fn redo(&mut self) -> Result<DataModificationResult, StructuredEngineError> {
        self.track_modification(|engine| {
            history::apply_redo_action(engine);
            Ok(())
        })
    }

    /// Number of commands on the undo stack.
    pub fn undo_depth(&self) -> usize {
        self.undo_stack.len()
    }

    /// Number of commands on the redo stack.
    pub fn redo_depth(&self) -> usize {
        self.redo_stack.len()
    }
}

impl Default for MsaEngine {
    fn default() -> Self {
        Self::new()
    }
}


/// Standalone sequence alignment function for off-thread execution (e.g. AlignerWorker).
/// Takes a FASTA string (gapped or ungapped), re-aligns all sequences using MAFFT FFT-NS-1,
/// and returns the aligned result as a gapped FASTA string.
#[wasm_bindgen]
pub fn align_fasta(fasta_content: &str) -> Result<String, StructuredEngineError> {
    alignment::align_fasta(fasta_content)
}

// Root-layer unit tests, shared fixtures, and cross-module workflow tests live
// under `src/tests/`. Domain-specific unit tests live inside each domain
// module's own `tests.rs` (`io`, `mutations`, `history`, `search`, `alignment`).
#[cfg(test)]
mod tests;
