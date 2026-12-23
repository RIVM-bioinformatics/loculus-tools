//! Unit tests for windowed viewport slice extraction, padding, codon overlays, and translation views.

use super::helpers::engine_with_sample;
use crate::constants::MAX_VIEWPORT_BYTES;
use crate::errors::ErrorContext;
use crate::{MsaEngine, get_aminoacid_codon_overlay};

#[test]
fn viewport_buffer_logic_via_get_base() {
    // Direct update_viewport calls require the wasm-bindgen runtime, so we
    // verify the underlying matrix layout that update_viewport reads from.
    let e = engine_with_sample();
    // Row 0, cols 0..=3 -> "ATGC"
    let expected: Vec<u8> = (0..=3).map(|c| e.get_base(0, c)).collect();
    assert_eq!(expected, b"ATGC");
    // Row 1, cols 4..=7 -> "TG-A"
    let expected: Vec<u8> = (4..=7).map(|c| e.get_base(1, c)).collect();
    assert_eq!(expected, b"TG-A");
}

#[test]
fn update_viewport_into_writes_correct_bytes() {
    let mut e = engine_with_sample();
    // Full slice: 3 rows × 8 cols = 24 bytes.
    let mut out = vec![0u8; 24];
    let n = e.update_viewport_into(0, 2, 0, 7, &mut out);
    assert_eq!(n, 24);
    assert_eq!(&out[..8], b"ATGCATGC");
    assert_eq!(&out[8..16], b"ATGGTG-A");
    assert_eq!(&out[16..24], b"ATGCAT-C");
}

#[test]
fn update_viewport_into_partial_slice() {
    let mut e = engine_with_sample();
    // Rows 1..=2, cols 2..=5 -> 2 rows × 4 cols = 8 bytes.
    let mut out = vec![0u8; 8];
    let n = e.update_viewport_into(1, 2, 2, 5, &mut out);
    assert_eq!(n, 8);
    // seq2[2..=5] = "GGTG", seq3[2..=5] = "GCAT"
    assert_eq!(&out[..4], b"GGTG");
    assert_eq!(&out[4..], b"GCAT");
}

#[test]
fn update_viewport_into_out_of_range_returns_zero() {
    let mut e = engine_with_sample();
    let mut out = vec![0u8; 16];
    // Rows completely out of range.
    assert_eq!(e.update_viewport_into(100, 200, 0, 7, &mut out), 0);
    // start_col beyond all sequence lengths (all 8 chars, requesting col 100+).
    // Every row emits all-spaces for those cols, so the function still
    // returns rows * cols bytes — verify via the regression test below.
    // start_row > clamped row_end after clamp is the real "zero" trigger.
    let n = e.update_viewport_into(5, 2, 0, 7, &mut out); // start > end → 0
    assert_eq!(n, 0);
}

#[test]
fn update_viewport_into_invalid_column_range_returns_zero() {
    let mut e = engine_with_sample();
    let mut out = vec![0u8; 16];
    assert_eq!(e.update_viewport_into(0, 2, 8, 7, &mut out), 0);
}

#[test]
fn update_viewport_into_rejects_unrepresentable_or_oversized_ranges() {
    let mut e = engine_with_sample();
    let mut out = vec![0xFFu8; 16];

    // An inclusive range ending at usize::MAX cannot add its final endpoint.
    assert_eq!(e.update_viewport_into(0, 2, 0, usize::MAX, &mut out), 0);
    assert_eq!(out, vec![0xFFu8; 16]);

    // This stride is representable, but its requested byte count is not.
    assert_eq!(e.update_viewport_into(0, 2, 1, usize::MAX, &mut out), 0);
    assert_eq!(out, vec![0xFFu8; 16]);
}

#[test]
fn update_viewport_into_small_buffer_truncates() {
    let mut e = engine_with_sample();
    // stride = 8 cols per row; a 5-byte buffer can't fit even one full row,
    // so the function writes 0 complete rows and returns 0.
    let mut out = vec![0u8; 5];
    let n = e.update_viewport_into(0, 2, 0, 7, &mut out);
    assert_eq!(n, 0);
    // A buffer exactly one row wide gets the first row.
    let mut out = vec![0u8; 8];
    let n = e.update_viewport_into(0, 2, 0, 7, &mut out);
    assert_eq!(n, 8);
    assert_eq!(&out, b"ATGCATGC");
}

#[test]
fn update_viewport_into_empty_engine() {
    let mut e = MsaEngine::new();
    let mut out = vec![0u8; 16];
    assert_eq!(e.update_viewport_into(0, 5, 0, 5, &mut out), 0);
}

/// Regression test for the "bleeding row" bug: requesting columns beyond
/// the end of a sequence must pad with spaces rather than letting the next
/// row's bytes shift into the current row's slot.
#[test]
fn viewport_pads_short_rows_with_spaces() {
    let mut e = engine_with_sample();
    // Sequences are all 8 chars wide; request cols 0..=11 (4 beyond end).
    // Each row must be exactly 12 bytes: real data + space padding.
    let cols = 12usize;
    let rows = 3usize;
    let mut out = vec![0u8; rows * cols];
    let n = e.update_viewport_into(0, 2, 0, 11, &mut out);
    assert_eq!(n, rows * cols);
    assert_eq!(&out[0..cols], b"ATGCATGC    ");
    assert_eq!(&out[cols..2 * cols], b"ATGGTG-A    ");
    assert_eq!(&out[2 * cols..3 * cols], b"ATGCAT-C    ");
}

/// When start_col is beyond the end of every sequence every row is
/// all-spaces, but the stride is still maintained.
#[test]
fn viewport_pads_entirely_out_of_range_cols() {
    let mut e = engine_with_sample();
    let cols = 4usize;
    let rows = 3usize;
    let mut out = vec![0xFFu8; rows * cols];
    let n = e.update_viewport_into(0, 2, 100, 103, &mut out);
    assert_eq!(n, rows * cols);
    assert_eq!(&out, b"            "); // 12 spaces
}

#[test]
fn codon_overlay_check_sequence_lengths() {
    let sequences = [b"AATGGT".to_vec(), b"A".to_vec(), Vec::new()];
    let overlay = get_aminoacid_codon_overlay(1, &sequences).unwrap();

    assert_eq!(overlay, [b"NNNGGG".to_vec(), b"X".to_vec(), Vec::new()]);
}

#[test]
fn codon_overlay_check_invalid_reading_frame() {
    for frame in [0, 5] {
        let err = get_aminoacid_codon_overlay(frame, &[b"ATG".to_vec()]).unwrap_err();
        assert_eq!(err.code, "InvalidReadingFrame");
        assert_eq!(err.context.unwrap().frame, Some(frame));
    }
}

#[test]
fn codon_overlay_check_reading_frame_offset() {
    let sequences = [b"ATGTT".to_vec(), b"A".to_vec(), Vec::new()];
    assert_eq!(
        get_aminoacid_codon_overlay(1, &sequences).unwrap(),
        [b"MMMXX".to_vec(), b"X".to_vec(), Vec::new()]
    );
    assert_eq!(
        get_aminoacid_codon_overlay(2, &sequences).unwrap(),
        [b"XCCCX".to_vec(), b"X".to_vec(), Vec::new()]
    );
    assert_eq!(
        get_aminoacid_codon_overlay(3, &sequences).unwrap(),
        [b"XXVVV".to_vec(), b"X".to_vec(), Vec::new()]
    );
}

#[test]
fn translate_rejects_invalid_reading_frame_with_context() {
    let mut e = engine_with_sample();
    let err = e.translate(0, 0, 0, 0, 5).unwrap_err();
    assert_eq!(err.code, "InvalidReadingFrame");
    assert_eq!(err.context.unwrap().frame, Some(5));
}

#[test]
fn translate_rejects_oversized_and_overflowing_viewports_with_context() {
    for (start_row, end_row, start_col, end_col) in [
        (0, 0, 0, MAX_VIEWPORT_BYTES),
        (0, 1, 0, MAX_VIEWPORT_BYTES / 2),
        (0, 0, 0, usize::MAX),
        (0, 2, 0, usize::MAX / 2),
        (1, 1, 2, MAX_VIEWPORT_BYTES + 2),
    ] {
        let mut engine = engine_with_sample();
        let error = engine
            .translate(start_row, end_row, start_col, end_col, 2)
            .unwrap_err();
        assert_eq!(error.code, "InvalidViewport");
        assert!(error.message.contains(&MAX_VIEWPORT_BYTES.to_string()));
        assert_eq!(
            error.context,
            Some(Box::new(ErrorContext {
                row: Some(start_row),
                col: Some(start_col),
                frame: Some(2),
                ..ErrorContext::default()
            }))
        );
    }
}
