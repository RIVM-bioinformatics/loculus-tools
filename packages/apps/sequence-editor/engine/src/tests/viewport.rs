//! Unit tests for windowed viewport slice extraction, padding, codon overlays, and translation views.

use super::helpers::engine_with_sample;
use crate::alphabets::{
    TranslateError, create_codon_overlay, ensure_amino_acid_cache, translate_amino_acids,
};
use crate::{MsaEngine, StructuredEngineError};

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
    let amino_acids = translate_amino_acids(1, &sequences);
    let overlay = create_codon_overlay(1, &amino_acids, &sequences, 6);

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
    let frame_1 = translate_amino_acids(1, &sequences);
    let frame_2 = translate_amino_acids(2, &sequences);
    let frame_3 = translate_amino_acids(3, &sequences);
    assert_eq!(
        create_codon_overlay(1, &frame_1, &sequences, 5),
        [b"MMMXX".to_vec(), b"X    ".to_vec(), b"     ".to_vec()]
    );
    assert_eq!(
        create_codon_overlay(2, &frame_2, &sequences, 5),
        [b"XCCCX".to_vec(), b"X    ".to_vec(), b"     ".to_vec()]
    );
    assert_eq!(
        create_codon_overlay(3, &frame_3, &sequences, 5),
        [b"XXVVV".to_vec(), b"X    ".to_vec(), b"     ".to_vec()]
    );
}

#[test]
fn codon_overlay_is_derived_from_amino_acids() {
    let nucleotides = [b"ATGTTT".to_vec()];
    let amino_acids = translate_amino_acids(1, &nucleotides);
    let overlay = create_codon_overlay(1, &amino_acids, &nucleotides, 6);

    assert_eq!(overlay, [b"MMMFFF".to_vec()]);
}

#[test]
fn translate_rejects_invalid_reading_frame_with_context() {
    let mut e = engine_with_sample();
    let err = e.translate(5).unwrap_err();
    assert_eq!(err.code, "InvalidReadingFrame");
    assert_eq!(err.context.unwrap().frame, Some(5));
}

#[test]
fn translate_invalid_reading_frame_returns_structured_error() {
    let mut engine = engine_with_sample();

    for frame in [0, 4, 5] {
        let err: StructuredEngineError = TranslateError::InvalidReadingFrame { frame }.into();
        assert_eq!(err.code, "InvalidReadingFrame");
        assert_eq!(
            err.message,
            format!("Invalid reading frame {frame}; expected frame 1, 2, or 3")
        );
        assert_eq!(err.context.as_ref().unwrap().frame, Some(frame));

        let cache_err = ensure_amino_acid_cache(&mut engine, frame).unwrap_err();
        assert_eq!(cache_err.code, "InvalidReadingFrame");
        assert_eq!(
            cache_err.context.as_ref().and_then(|context| context.frame),
            Some(frame)
        );
    }
}

#[test]
fn reading_frame_getter_returns_the_current_frame() {
    let mut e = MsaEngine::new();
    assert_eq!(e.get_reading_frame(), None);

    for frame in [Some(1), Some(2), Some(3), None] {
        e.set_reading_frame(frame);
        assert_eq!(e.get_reading_frame(), frame);
    }
}

#[test]
fn setting_reading_frame_clears_translation_caches_only_when_changed() {
    let mut e = MsaEngine::new();
    e.set_reading_frame(Some(1));
    e.aminoacid_sequences = vec![b"MA".to_vec()];
    e.codon_overlay = vec![b"MMMAAA".to_vec()];

    e.set_reading_frame(Some(1));
    assert_eq!(e.aminoacid_sequences, [b"MA".to_vec()]);
    assert_eq!(e.codon_overlay, [b"MMMAAA".to_vec()]);

    e.set_reading_frame(Some(2));
    assert_eq!(e.get_reading_frame(), Some(2));
    assert!(e.aminoacid_sequences.is_empty());
    assert!(e.codon_overlay.is_empty());

    e.aminoacid_sequences = vec![b"MA".to_vec()];
    e.codon_overlay = vec![b"MMMAAA".to_vec()];
    e.set_reading_frame(None);
    assert_eq!(e.get_reading_frame(), None);
    assert!(e.aminoacid_sequences.is_empty());
    assert!(e.codon_overlay.is_empty());
}

#[test]
fn codon_overlay_has_one_alignment_width_stride_per_sequence() {
    let sequences = [b"ATG".to_vec(), b"A".to_vec(), Vec::new()];
    let amino_acids = translate_amino_acids(1, &sequences);
    let alignment_width = 3;
    let overlay = create_codon_overlay(1, &amino_acids, &sequences, alignment_width);
    let flattened = overlay.concat();

    assert_eq!(flattened.len(), sequences.len() * alignment_width);
    assert_eq!(flattened, b"MMMX     ");
}

#[test]
fn translated_sequences_have_fixed_width_for_all_reading_frames() {
    let sequences = [
        b"ATGAAA".to_vec(),
        b"ATG".to_vec(),
        b"".to_vec(),
        b"A".to_vec(),
    ];

    assert_eq!(
        translate_amino_acids(1, &sequences),
        [
            b"MK".to_vec(),
            b"M ".to_vec(),
            b"  ".to_vec(),
            b"X ".to_vec()
        ]
    );
    assert_eq!(
        translate_amino_acids(2, &sequences),
        [
            b"X*X".to_vec(),
            b"XX ".to_vec(),
            b"   ".to_vec(),
            b"X  ".to_vec()
        ]
    );
    assert_eq!(
        translate_amino_acids(3, &sequences),
        [
            b"XEX".to_vec(),
            b"XX ".to_vec(),
            b"   ".to_vec(),
            b"X  ".to_vec()
        ]
    );
}

#[test]
fn aminoacid_cache_tracks_requested_reading_frame() {
    let mut engine = engine_with_sample();
    ensure_amino_acid_cache(&mut engine, 2).unwrap();

    assert_eq!(engine.reading_frame, Some(2));
    assert!(!engine.aminoacid_sequences.is_empty());
}

#[test]
fn repeated_frame_is_reused() {
    let mut engine = engine_with_sample();
    ensure_amino_acid_cache(&mut engine, 1).unwrap();
    let cache = engine.aminoacid_sequences.clone();
    ensure_amino_acid_cache(&mut engine, 1).unwrap();

    assert_eq!(cache, engine.aminoacid_sequences);
}

#[test]
fn changing_frame_rebuilds_translation_cache() {
    let mut engine = engine_with_sample();
    ensure_amino_acid_cache(&mut engine, 1).unwrap();
    let frame_1 = engine.aminoacid_sequences.clone();
    ensure_amino_acid_cache(&mut engine, 2).unwrap();

    assert_eq!(engine.reading_frame, Some(2));
    assert_ne!(frame_1, engine.aminoacid_sequences);
}

#[test]
fn changing_frame_invalidates_overlay() {
    let mut engine = engine_with_sample();
    ensure_amino_acid_cache(&mut engine, 1).unwrap();
    engine.codon_overlay = vec![vec![1u8]; engine.nucleotide_sequences.len()];
    ensure_amino_acid_cache(&mut engine, 2).unwrap();

    assert!(engine.codon_overlay.is_empty());
}
