//! Unit tests for FASTA parsing, loading, metadata getters, and FASTA export.

use super::export_fasta_bytes;
use crate::MsaEngine;
use crate::tests::helpers::engine_with_sample;

#[test]
fn loads_three_sequences() {
    let e = engine_with_sample();
    assert_eq!(e.get_sequence_count(), 3);
    assert_eq!(e.get_alignment_width(), 8);
    assert_eq!(e.get_name(0), "seq1 first record");
    assert_eq!(e.get_name(1), "seq2");
    assert_eq!(e.get_name(2), "seq3 third record");
}

#[test]
fn load_fasta_preserves_full_header() {
    let mut e = MsaEngine::new();
    e.load_fasta(">seq1 this is the description\nATGCATGCATGC")
        .expect("valid FASTA");

    assert_eq!(e.get_name(0), "seq1 this is the description");
}

#[test]
fn handles_multiline_sequences() {
    let mut e = MsaEngine::new();
    e.load_fasta(">x\nATGC\nATGC\n>y\nTTTT\nGGGG")
        .expect("valid multiline FASTA");
    assert_eq!(e.get_sequence_count(), 2);
    // alignment_width = longest sequence length = 8 (ATGCATGC / TTTTGGGG)
    assert_eq!(e.get_alignment_width(), 8);
    assert_eq!(e.get_base(0, 4), b'A');
    assert_eq!(e.get_base(1, 4), b'G');
}

#[test]
fn spot_checks_via_get_base() {
    let e = engine_with_sample();
    assert_eq!(e.get_base(0, 0), b'A');
    assert_eq!(e.get_base(0, 7), b'C');
    assert_eq!(e.get_base(1, 6), b'-');
    assert_eq!(e.get_base(2, 7), b'C');
}

#[test]
fn row_lengths_match() {
    let e = engine_with_sample();
    assert_eq!(e.get_row_length(0), 8);
    assert_eq!(e.get_row_length(1), 8);
    assert_eq!(e.get_row_length(2), 8);
    assert_eq!(e.get_row_length(99), 0);
}

#[test]
fn out_of_range_base_returns_zero() {
    let e = engine_with_sample();
    assert_eq!(e.get_base(0, 100), 0);
    assert_eq!(e.get_base(100, 0), 0);
}

#[test]
fn empty_fasta_loads_zero() {
    let mut e = MsaEngine::new();
    assert!(!e.load_fasta("").unwrap().changed);
    assert_eq!(e.get_sequence_count(), 0);
    assert_eq!(e.get_alignment_width(), 0);
}

#[test]
fn load_fasta_retains_empty_records_with_zero_length() {
    let mut e = MsaEngine::new();
    assert!(
        e.load_fasta(
            ">seq1 first record\nATGCATGCATGC\n>seq2\nATGGTGCAT-TC\n>seq3 third record\n>seq4"
        )
        .unwrap()
        .changed
    );
    assert_eq!(e.get_sequence_count(), 4);
    assert_eq!(e.get_row_length(0), 12);
    assert_eq!(e.get_row_length(1), 12);
    assert_eq!(e.get_row_length(2), 0);
    assert_eq!(e.get_row_length(3), 0);
}

#[test]
fn exports_loaded_alignment_as_unwrapped_fasta() {
    let e = engine_with_sample();

    assert_eq!(
        export_fasta_bytes(&e, true),
        b">seq1 first record\nATGCATGC\n>seq2\nATGGTG-A\n>seq3 third record\nATGCAT-C\n"
    );
}

#[test]
fn exports_loaded_alignment_as_ungapped_fasta() {
    let e = engine_with_sample();

    assert_eq!(
        export_fasta_bytes(&e, false),
        b">seq1 first record\nATGCATGC\n>seq2\nATGGTGA\n>seq3 third record\nATGCATC\n"
    );
}

#[test]
fn exports_edited_alignment() {
    let mut e = engine_with_sample();
    assert!(e.mutate_base(&[0], &[0], b'G').is_ok());

    assert_eq!(
        export_fasta_bytes(&e, true),
        b">seq1 first record\nGTGCATGC\n>seq2\nATGGTG-A\n>seq3 third record\nATGCAT-C\n"
    );
    assert_eq!(
        export_fasta_bytes(&e, false),
        b">seq1 first record\nGTGCATGC\n>seq2\nATGGTGA\n>seq3 third record\nATGCATC\n"
    );
}

#[test]
fn exports_current_row_order() {
    let mut e = engine_with_sample();
    assert!(e.move_rows_up(&[1]).is_ok());

    assert_eq!(
        export_fasta_bytes(&e, true),
        b">seq2\nATGGTG-A\n>seq1 first record\nATGCATGC\n>seq3 third record\nATGCAT-C\n"
    );
    assert_eq!(
        export_fasta_bytes(&e, false),
        b">seq2\nATGGTGA\n>seq1 first record\nATGCATGC\n>seq3 third record\nATGCATC\n"
    );
}

#[test]
fn exports_empty_engine_as_empty_buffer() {
    let e = MsaEngine::new();

    assert!(export_fasta_bytes(&e, true).is_empty());
    assert!(export_fasta_bytes(&e, false).is_empty());
}

#[test]
fn exports_ungapped_with_various_gap_distributions() {
    let mut e = MsaEngine::new();
    e.load_fasta(">all_gaps\n---\n>mixed\n-A-T-G-\n>no_gaps\nCGTA\n>empty\n")
        .expect("valid FASTA");

    assert_eq!(
        export_fasta_bytes(&e, true),
        b">all_gaps\n---\n>mixed\n-A-T-G-\n>no_gaps\nCGTA\n>empty\n\n"
    );
    assert_eq!(
        export_fasta_bytes(&e, false),
        b">all_gaps\n\n>mixed\nATG\n>no_gaps\nCGTA\n>empty\n\n"
    );
}

#[test]
fn exports_utf8_headers_correctly() {
    let mut e = MsaEngine::new();
    e.load_fasta(">sēq 1\nAT-G\n>record_čšž\nCGTA\n")
        .expect("valid FASTA");

    assert_eq!(
        export_fasta_bytes(&e, true),
        ">sēq 1\nAT-G\n>record_čšž\nCGTA\n".as_bytes()
    );
    assert_eq!(
        export_fasta_bytes(&e, false),
        ">sēq 1\nATG\n>record_čšž\nCGTA\n".as_bytes()
    );
}

#[test]
fn reload_prepends_onto_existing_and_reset_clears() {
    let mut e = engine_with_sample();
    assert_eq!(e.get_sequence_count(), 3);
    assert_eq!(e.get_alignment_width(), 8);

    // Prepend without reset adds to existing sequences
    e.load_fasta(">only\nAT").expect("valid prepended FASTA");
    assert_eq!(e.get_sequence_count(), 4);
    assert_eq!(e.get_alignment_width(), 8);
    assert_eq!(e.get_name(0), "only");
    assert_eq!(e.get_name(1), "seq1 first record");
    assert_eq!(e.undo_depth(), 1);

    // Reset clears all sequences, width, and history
    e.reset().unwrap();
    assert_eq!(e.get_sequence_count(), 0);
    assert_eq!(e.get_alignment_width(), 0);
    assert_eq!(e.undo_depth(), 0);
    assert_eq!(e.redo_depth(), 0);

    // Loading onto reset engine starts fresh with undo_depth == 0
    e.load_fasta(">only\nAT").expect("valid replacement FASTA");
    assert_eq!(e.get_sequence_count(), 1);
    assert_eq!(e.get_alignment_width(), 2);
    assert_eq!(e.get_name(0), "only");
    assert_eq!(e.undo_depth(), 0);
}

#[test]
fn load_fasta_accepts_iupac_symbols_lowercase_and_gaps() {
    let mut e = MsaEngine::new();
    let result = e
        .load_fasta(">upper\nACGTURYSWKMBDHVN-\n>lower\nacgturyswkmbdhvn-")
        .unwrap();

    assert!(result.changed);
    assert_eq!(e.get_sequence_count(), 2);
    assert_eq!(e.get_alignment_width(), 17);
    assert_eq!(e.get_base(1, 0), b'A');
    assert_eq!(e.get_base(1, 16), b'-');
}

#[test]
fn load_fasta_rejects_invalid_alphabet_with_record_and_position_context() {
    let mut e = MsaEngine::new();
    let error = e
        .load_fasta(">first record\nACGT\n>bad record\nACZGT")
        .unwrap_err();

    assert_eq!(error.code, "InvalidAlphabet");
    assert!(error.message.contains("'Z' (0x5A)"));
    assert!(
        error
            .message
            .contains("sequence \"bad\" at position 3, line 4")
    );
    let context = error.context.unwrap();
    assert_eq!(context.sequence_id.as_deref(), Some("bad"));
    assert_eq!(context.position, Some(3));
    assert_eq!(context.line, Some(4));
    assert_eq!(context.invalid_char.as_deref(), Some("Z"));
    assert_eq!(context.byte, Some(b'Z'));
    assert_eq!(context.invalid_characters.unwrap().len(), 1);
}

#[test]
fn load_fasta_reports_invalid_characters_across_all_records() {
    let mut e = MsaEngine::new();
    let error = e
        .load_fasta(
            ">seq1 first record\nATGCATGCATGC?\n>seq2\nATGGTGCAT-TC?\n>seq3 third record\nATGCAT-CATGC?",
        )
        .unwrap_err();

    assert_eq!(error.code, "InvalidAlphabet");
    assert!(error.message.contains("Found 3 invalid FASTA character(s)"));
    let occurrences = error.context.unwrap().invalid_characters.unwrap();
    assert_eq!(occurrences.len(), 3);
    assert_eq!(occurrences[0].sequence_id, "seq1");
    assert_eq!(occurrences[0].position, 13);
    assert_eq!(occurrences[0].line, 2);
    assert_eq!(occurrences[0].invalid_char, "?");
    assert_eq!(occurrences[0].byte, Some(b'?'));
    assert_eq!(occurrences[1].sequence_id, "seq2");
    assert_eq!(occurrences[1].position, 13);
    assert_eq!(occurrences[1].line, 4);
    assert_eq!(occurrences[2].sequence_id, "seq3");
    assert_eq!(occurrences[2].position, 13);
    assert_eq!(occurrences[2].line, 6);
}

#[test]
fn load_fasta_rejects_digits_punctuation_and_non_ascii() {
    for invalid in [">seq\nAC1T", ">seq\nAC.T", ">seq\nAC?T", ">seq\nACéT"] {
        let mut e = MsaEngine::new();
        let error = e.load_fasta(invalid).unwrap_err();
        assert_eq!(error.code, "InvalidAlphabet", "input: {invalid}");
        assert!(error.context.unwrap().invalid_char.is_some());
    }
}

#[test]
fn load_fasta_allows_punctuation_and_numbers_in_headers() {
    let mut e = MsaEngine::new();
    e.load_fasta(">seq-1 description with 123 & symbols\nACGT-N")
        .unwrap();

    assert_eq!(e.get_name(0), "seq-1 description with 123 & symbols");
    assert_eq!(e.get_alignment_width(), 6);
}

#[test]
fn load_fasta_invalid_input_preserves_engine_data_and_history() {
    let mut e = engine_with_sample();
    e.mutate_base(&[0], &[0], b'T').unwrap();
    e.mutate_base(&[0], &[1], b'A').unwrap();
    assert!(e.undo().unwrap().changed);

    let error = e
        .load_fasta(">replacement\nACGT\n>invalid\nACG?T")
        .unwrap_err();

    assert_eq!(error.code, "InvalidAlphabet");
    assert_eq!(e.get_sequence_count(), 3);
    assert_eq!(e.get_alignment_width(), 8);
    assert_eq!(e.get_name(0), "seq1 first record");
    assert_eq!(e.get_base(0, 0), b'T');
    assert_eq!(e.get_base(0, 1), b'T');
    assert_eq!(e.undo_depth(), 1);
    assert_eq!(e.redo_depth(), 1);

    assert!(e.redo().unwrap().changed);
    assert_eq!(e.get_base(0, 1), b'A');
    assert!(e.undo().unwrap().changed);
    assert_eq!(e.get_base(0, 1), b'T');
}

#[test]
fn load_fasta_rejects_sequence_data_before_header() {
    let mut e = MsaEngine::new();
    let error = e.load_fasta("ACGT\n>seq\nACGT").unwrap_err();

    assert_eq!(error.code, "InvalidFastaFormat");
    assert_eq!(error.context.unwrap().line, Some(1));
    assert_eq!(e.get_sequence_count(), 0);
}

#[test]
fn alignment_width_from_longest_sequence() {
    let mut e = MsaEngine::new();
    e.load_fasta(">seq1\nATGC\n>seq2\nATGCATGC\n>seq3\nATGCAT")
        .unwrap();
    // Longest sequence is seq2 with length 8.
    assert_eq!(e.get_alignment_width(), 8);
    assert_eq!(e.get_row_length(0), 4);
    assert_eq!(e.get_row_length(1), 8);
    assert_eq!(e.get_row_length(2), 6);
}

#[test]
fn alignment_width_uses_longest_record_flushed_at_eof() {
    let mut e = MsaEngine::new();
    e.load_fasta(">short1\nAT\n>short2\nATG\n>long_last\nATGCATGCA")
        .unwrap();

    assert_eq!(e.get_sequence_count(), 3);
    assert_eq!(e.get_alignment_width(), 9);
    assert_eq!(e.get_row_length(0), 2);
    assert_eq!(e.get_row_length(1), 3);
    assert_eq!(e.get_row_length(2), 9);
}

#[test]
fn load_fasta_prepends_in_order_ahead_of_existing_rows() {
    let mut e = MsaEngine::new();
    e.load_fasta(">seqA\nAAAA\n>seqB\nCCCC").unwrap();
    assert_eq!(e.get_sequence_count(), 2);
    assert_eq!(e.get_name(0), "seqA");
    assert_eq!(e.get_name(1), "seqB");
    assert_eq!(e.undo_depth(), 0);

    // Prepend a multi-sequence batch
    let result = e.load_fasta(">seq1\nTTTT\n>seq2\nGGGG").unwrap();
    assert!(result.changed);
    assert_eq!(e.get_sequence_count(), 4);
    assert_eq!(e.get_name(0), "seq1");
    assert_eq!(e.get_name(1), "seq2");
    assert_eq!(e.get_name(2), "seqA");
    assert_eq!(e.get_name(3), "seqB");
    assert_eq!(e.get_base(0, 0), b'T');
    assert_eq!(e.get_base(1, 0), b'G');
    assert_eq!(e.get_base(2, 0), b'A');
    assert_eq!(e.get_base(3, 0), b'C');
    assert_eq!(e.undo_depth(), 1);
}

#[test]
fn load_fasta_updates_alignment_width_to_max_existing_and_batch() {
    let mut e = MsaEngine::new();
    e.load_fasta(">seq1\nATGCATGC").unwrap();
    assert_eq!(e.get_alignment_width(), 8);

    // Case 1: Prepending narrower sequence (width 4) leaves alignment_width at 8
    e.load_fasta(">short\nACGT").unwrap();
    assert_eq!(e.get_sequence_count(), 2);
    assert_eq!(e.get_alignment_width(), 8);
    assert_eq!(e.get_row_length(0), 4);
    assert_eq!(e.get_row_length(1), 8);

    // Case 2: Prepending wider sequence (width 12) expands alignment_width to 12
    e.load_fasta(">long\nATGCATGCATGC").unwrap();
    assert_eq!(e.get_sequence_count(), 3);
    assert_eq!(e.get_alignment_width(), 12);
    assert_eq!(e.get_row_length(0), 12);
    assert_eq!(e.get_row_length(1), 4);
    assert_eq!(e.get_row_length(2), 8);

}

#[test]
fn load_fasta_empty_input_is_noop_without_undo() {
    let mut e = engine_with_sample();
    assert_eq!(e.get_sequence_count(), 3);
    assert_eq!(e.undo_depth(), 0);

    let result = e.load_fasta("   \n\n  ").unwrap();
    assert!(!result.changed);
    assert_eq!(e.get_sequence_count(), 3);
    assert_eq!(e.undo_depth(), 0);
}

#[test]
fn load_fasta_clears_translation_and_codon_overlay_caches_on_fresh_load() {
    let mut e = MsaEngine::new();
    e.aminoacid_sequences = vec![b"MA".to_vec()];
    e.codon_overlay = vec![b"MMMAAA".to_vec()];

    let result = e.load_fasta(">seq1\nATGCAT").unwrap();
    assert!(result.changed);
    assert!(e.aminoacid_sequences.is_empty());
    assert!(e.codon_overlay.is_empty());
}
