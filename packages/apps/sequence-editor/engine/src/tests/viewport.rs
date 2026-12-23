//! Unit tests for windowed viewport slice extraction, padding, codon overlays, and translation views.

use super::helpers::engine_with_sample;
use crate::alphabets::get_amino_acid_codon_overlay;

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
    let overlay = get_amino_acid_codon_overlay(1, &sequences, 6);

    assert_eq!(
        overlay,
        [b"NNNGGG".to_vec(), b"X     ".to_vec(), b"      ".to_vec()]
    );
}

#[test]
fn codon_overlay_check_invalid_reading_frame() {
    let mut engine = engine_with_sample();
    for frame in [0, 5] {
        let err = engine.codon_overlay(frame).unwrap_err();
        assert_eq!(err.code, "InvalidReadingFrame");
        assert_eq!(err.context.unwrap().frame, Some(frame));
    }
}

#[test]
fn codon_overlay_check_reading_frame_offset() {
    let sequences = [b"ATGTT".to_vec(), b"A".to_vec(), Vec::new()];
    assert_eq!(
        get_amino_acid_codon_overlay(1, &sequences, 5),
        [b"MMMXX".to_vec(), b"X    ".to_vec(), b"     ".to_vec()]
    );
    assert_eq!(
        get_amino_acid_codon_overlay(2, &sequences, 5),
        [b"XCCCX".to_vec(), b"X    ".to_vec(), b"     ".to_vec()]
    );
    assert_eq!(
        get_amino_acid_codon_overlay(3, &sequences, 5),
        [b"XXVVV".to_vec(), b"X    ".to_vec(), b"     ".to_vec()]
    );
}

#[test]
fn translate_rejects_invalid_reading_frame_with_context() {
    let mut e = engine_with_sample();
    let err = e.translate(5).unwrap_err();
    assert_eq!(err.code, "InvalidReadingFrame");
    assert_eq!(err.context.unwrap().frame, Some(5));
}
