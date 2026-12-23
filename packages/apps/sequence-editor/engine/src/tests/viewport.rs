//! Unit tests for windowed viewport slice extraction, padding, codon overlays, and translation views.

use super::helpers::engine_with_sample;
use crate::constants::MAX_VIEWPORT_BYTES;
use crate::errors::ErrorContext;
use crate::get_aminoacid_codon_overlay;

#[test]
fn viewport_buffer_logic_via_get_base() {
    // We verify the underlying matrix layout that drives viewport reads.
    let e = engine_with_sample();
    // Row 0, cols 0..=3 -> "ATGC"
    let expected: Vec<u8> = (0..=3).map(|c| e.get_base(0, c)).collect();
    assert_eq!(expected, b"ATGC");
    // Row 1, cols 4..=7 -> "TG-A"
    let expected: Vec<u8> = (4..=7).map(|c| e.get_base(1, c)).collect();
    assert_eq!(expected, b"TG-A");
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
