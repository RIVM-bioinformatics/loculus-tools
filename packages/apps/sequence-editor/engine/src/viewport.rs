//! viewport related functionalities for the sequence editor

use crate::alphabets;
use crate::constants::MAX_VIEWPORT_BYTES;
use crate::{MsaEngine, StructuredEngineError};

/// Return the length of an inclusive range `[start, end]`, or `None` if the
/// range is invalid or would overflow `usize`.
pub(crate) fn inclusive_range_len(start: usize, end: usize) -> Option<usize> {
    end.checked_sub(start)?.checked_add(1)
}

/// Extract clamped rows of the matrix into the reusable viewport buffer
/// and return them as a `Uint8Array`.
///
/// Validates inclusive bounds `[start_row, end_row]` and `[start_col, end_col]`
/// (clamping `end_row` to the loaded sequence count and returning an empty
/// `Uint8Array` on empty alignments, invalid ranges, or oversized requests).
/// Each clamped row is emitted in full and right-padded with `b' '` (space)
/// to `alignment_width` (`rows * alignment_width` bytes); the frontend
/// `EngineWorker` slices columns `[start_col, end_col]` into a fixed-stride
/// `rows * cols` buffer.
pub(crate) fn update_viewport(
    engine: &mut MsaEngine,
    start_row: usize,
    end_row: usize,
    start_col: usize,
    end_col: usize,
) -> js_sys::Uint8Array {
    engine.viewport_buffer.clear();

    // Clamp row range to valid bounds.
    if engine.nucleotide_sequences.is_empty() {
        return js_sys::Uint8Array::new(&wasm_bindgen::JsValue::from(0));
    }
    let row_end = end_row.min(engine.nucleotide_sequences.len() - 1);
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
    if engine.viewport_buffer.try_reserve_exact(byte_len).is_err() {
        return js_sys::Uint8Array::new(&wasm_bindgen::JsValue::from(0));
    }

    // Actual viewport extraction logic
    for r in start_row..=row_end {
        if let Some(seq) = engine.nucleotide_sequences.get(r) {
            let row_start = engine.viewport_buffer.len();
            engine.viewport_buffer.extend_from_slice(&seq[..]);
            engine
                .viewport_buffer
                .resize(row_start + engine.alignment_width, b' ');
        }
    }
    js_sys::Uint8Array::from(&engine.viewport_buffer[..])
}

pub(crate) fn codon_overlay(
    engine: &mut MsaEngine,
    reading_frame: u8,
) -> Result<js_sys::Uint8Array, StructuredEngineError> {
    if let Err(e) = alphabets::validate_reading_frame(reading_frame) {
        return Err(StructuredEngineError::from(e));
    }

    if !engine.include_codon_map {
        return Ok(js_sys::Uint8Array::new(&wasm_bindgen::JsValue::from(0)));
    }

    if engine.nucleotide_sequences.is_empty() {
        return Ok(js_sys::Uint8Array::new(&wasm_bindgen::JsValue::from(0)));
    }

    if engine.codon_overlay.is_empty() || engine.reading_frame != Some(reading_frame) {
        engine.set_reading_frame(Some(reading_frame));
        engine.codon_overlay = alphabets::get_amino_acid_codon_overlay(
            reading_frame,
            &engine.nucleotide_sequences,
            engine.alignment_width,
        );
    }

    if engine.codon_overlay.is_empty() {
        return Ok(js_sys::Uint8Array::new(&wasm_bindgen::JsValue::from(0)));
    }

    Ok(js_sys::Uint8Array::from(
        engine.codon_overlay.concat().as_slice(),
    ))
}
