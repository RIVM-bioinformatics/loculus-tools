//! Unit tests for the search module (`algorithms` and `queries`).
//!
//! Declared via `#[cfg(test)] mod tests;` in `search/mod.rs` so implementation
//! files stay focused on production logic.

use super::ReadingMode;
use super::algorithms::{MatrixType, sliding_window_search};
use super::queries::{orchestrate_search, search_record_names};
use crate::MsaEngine;
use crate::constants::MAX_SEARCH_RESULTS;
use crate::tests::helpers::engine_with_sample;

// A single real-world-shaped sequence, written across multiple source lines
// for readability. The trailing `\` on each line is a Rust string-literal
// continuation: it strips the newline (and leading whitespace) so the
// resulting byte string has no embedded `\n` bytes.
const SEQ_1: &[u8] = b"tggttctcacttgaactgcaagatcataatgaaacttgtcacgcctaaacgaacatgaaa\
tttcttgttttcttaggaatcatcacaactgtagctgcatttcaccaagaatgtagttta\
cagtcatgtactcaacatcaaccatatgtagttgatgacccgtgtcctattcacttctat\
tctaaatggtatattagagtaggagctagaaaatcagcacctttaattgaattgtgcgtg\
gatgaggctggttctaaatcacccattcagtacatcgatatcggtaattatacagtttcc\
tgtttaccttttacaattaattgccaggaacctaaattgggtagtcttgtagtgcgttgt\
tcgttctatgaagactttttagagtatcatgacgttcgtgttgttttagatttcatctaa\
acgaacaaactaaaatgtctgataatggaccccaaaatcagcgaaatgcaccccgcatta\
cgtttggtggaccctcagattcaactggcagtaaccagaatggagaacgcagtggggcgc\
gatcaaaacaacgtcggccccaaggtttacccaataatactgcgtcttggttcaccgctc\
tcactcaacatggcaaggaagaccttaaattccctcgaggacaaggcgttccaattaaca\
ccaatagcagtccagatgaccaaattggctactaccgaagagctaccagacgaattcgtg\
gtggtgacggtaaaatgaaagatctcagtccaagatggtatttctactacctaggaactg\
ggccagaagctggacttccctatggtgctaacaaagacggcatcatatgggttgcaactg\
agggagccttgaatacaccaaaagatcacattggcacccgcaatcctgctaacaatgctg\
caatcgtgctacaacttcctcaaggaacaacattgccaaaaggcttctacgcagaaggga\
gcagaggcggcagtcaagcctcttctcgttcctcatcacgtagtcgcaacagttcaagaa\
attcaactccaggcagcagtaggggaacttctcctgctagaatggctggcaatggcggtg\
atgctgctcttgctttgctgctgcttgacagattgaaccagcttgagagcaaaatgtctg\
gtaaaggccaacaacaacaaggccaaactgtcactaagaaatctgctgctgaggcttcta\
agaagcctcggcaaaaacgtactgccactaaagcatacaatgtaacacaagctttcggca\
gacgtggtccagaacaaacccaaggaaattttggggaccaggaactaatcagacaaggaa\
ctgattacaaacattggccgcaaattgcacaatttgcccccagcgcttcagcgttcttcg\
gaatgtcgcgcattggcatggaagtcacaccttcgggaacgtggttgacctacacaggtg\
ccatcaaattggatgacaaagatccaaatttcaaagatcaagtcattttgctgaataagc\
atattgacgcatacaaaacattcccaccaacagagcctaaaaaggacaaaaagaagaagg\
ctgatgaaactcaagccttaccgcagagacagaagaaacagcaaactgtgactcttcttc\
ctgctgcagatttggatgatttctccaaacaattgcaacaatccatgagcagtgctgact\
caactcaggcctaaactcatgcagaccacacaaggcagatgggctatataaacgttttcg\
cttttccgtttacgatatatagtctactcttgtgcagaatgaattctcgtaactacatag\
cacaagtagatgtagttaactttaatctcacatagcaatctttaatcagtgtgtaacatt\
agggaggacttgaaagagccaccacattttcaccgaggccacgcggagtacgatcgagtg\
tacagtgaacaatgctagggagagctgcctatatggaagagccctaatgtgtaaaattaa\
ttttagtagtgctatccccatgtgattttaatagcttcttaggagaatgacaaaaaaaaa\
aaaaaaaaaaaaaaaaaaaaaaa";

/// Two identical uppercased copies of `SEQ_1`, so a matching search should
/// hit both rows.
fn make_matrix() -> Vec<Vec<u8>> {
    let upper: Vec<u8> = SEQ_1.iter().map(u8::to_ascii_uppercase).collect();
    vec![upper.clone(), upper]
}

// sliding_window_search tests

#[test]
fn sliding_window_search_finds_matches_in_every_row() {
    let matrix = make_matrix();
    let query = "cattggcatggaagtcacaccttcgggaacgtggttgacct";

    let result = sliding_window_search(&matrix, query, MatrixType::Nucleotide);

    assert_eq!(result.query, query);
    assert_eq!(result.num_matches, 2);
    assert_eq!(result.positions.len(), 2);
    assert_eq!(result.positions[0].row, 0);
    assert_eq!(result.positions[1].row, 1);
}

#[test]
fn sliding_window_search_case_insensitive_matching() {
    let matrix = vec![b"ACGTacgt".to_vec(), b"acgtACGT".to_vec()];

    // Lowercase query matches uppercase and lowercase sequence data
    let lower_result = sliding_window_search(&matrix, "acgt", MatrixType::Nucleotide);
    assert_eq!(lower_result.num_matches, 4);
    assert_eq!(lower_result.positions.len(), 4);
    assert_eq!(
        (lower_result.positions[0].row, lower_result.positions[0].col),
        (0, 0)
    );
    assert_eq!(
        (lower_result.positions[1].row, lower_result.positions[1].col),
        (0, 4)
    );
    assert_eq!(
        (lower_result.positions[2].row, lower_result.positions[2].col),
        (1, 0)
    );
    assert_eq!(
        (lower_result.positions[3].row, lower_result.positions[3].col),
        (1, 4)
    );

    // Uppercase query matches uppercase and lowercase sequence data
    let upper_result = sliding_window_search(&matrix, "ACGT", MatrixType::Nucleotide);
    assert_eq!(upper_result.num_matches, 4);
    assert_eq!(upper_result.positions, lower_result.positions);

    // Mixed case query matches
    let mixed_result = sliding_window_search(&matrix, "AcGt", MatrixType::Nucleotide);
    assert_eq!(mixed_result.num_matches, 4);
    assert_eq!(mixed_result.positions, lower_result.positions);
}

#[test]
fn sliding_window_search_empty_query_returns_empty() {
    let matrix = make_matrix();
    let result = sliding_window_search(&matrix, "", MatrixType::Nucleotide);

    assert_eq!(result.num_matches, 0);
    assert!(!result.truncated);
    assert!(result.positions.is_empty());
}

#[test]
fn sliding_window_search_reports_no_matches_for_missing_query() {
    let matrix = make_matrix();
    let result =
        sliding_window_search(&matrix, "this-query-does-not-exist", MatrixType::Nucleotide);

    assert_eq!(result.num_matches, 0);
    assert!(result.positions.is_empty());
}

#[test]
fn search_limits_high_frequency_matches() {
    let matrix = vec![vec![b'A'; MAX_SEARCH_RESULTS + 1]];

    let result = sliding_window_search(&matrix, "A", MatrixType::Nucleotide);
    assert_eq!(result.num_matches, MAX_SEARCH_RESULTS);
    assert!(result.truncated);
    assert_eq!(result.positions.len(), MAX_SEARCH_RESULTS);
}

#[test]
fn search_limits_high_frequency_matches_across_multiple_rows() {
    let matrix = vec![vec![b'A'; 6_000], vec![b'A'; 6_000], vec![b'A'; 1_000]];

    let result = sliding_window_search(&matrix, "A", MatrixType::Nucleotide);
    assert_eq!(result.num_matches, MAX_SEARCH_RESULTS);
    assert!(result.truncated);
    assert_eq!(result.positions.len(), MAX_SEARCH_RESULTS);
    // All 6,000 matches from row 0 plus first 4,000 matches from row 1
    assert_eq!(result.positions[0].row, 0);
    assert_eq!(result.positions[5_999].row, 0);
    assert_eq!(result.positions[6_000].row, 1);
    assert_eq!(result.positions[9_999].row, 1);
}

// Record name search tests

#[test]
fn search_record_names_matches_substring_in_every_name() {
    let e = engine_with_sample(); // names: "seq1 first record", "seq2", "seq3 third record"

    let result = search_record_names(&e, "seq");

    assert_eq!(result.query, "seq");
    assert_eq!(result.num_matches, 3);
    assert_eq!(result.positions.len(), 3);
    assert_eq!(result.positions[0].row, 0);
    assert_eq!(result.positions[1].row, 1);
    assert_eq!(result.positions[2].row, 2);
    assert!(
        result
            .positions
            .iter()
            .all(|m| m.matrix_type == MatrixType::RecordName)
    );
}

#[test]
fn search_record_names_matches_only_matching_rows() {
    let e = engine_with_sample();

    let result = search_record_names(&e, "seq2");

    assert_eq!(result.num_matches, 1);
    assert_eq!(result.positions[0].row, 1);
}

#[test]
fn search_record_names_returns_empty_when_no_sequences_loaded() {
    let e = MsaEngine::new();

    let result = search_record_names(&e, "seq");

    assert_eq!(result.num_matches, 0);
    assert!(result.positions.is_empty());
}

#[test]
fn search_record_names_empty_query_returns_empty() {
    let e = engine_with_sample();

    let result = search_record_names(&e, "");

    assert_eq!(result.num_matches, 0);
    assert!(!result.truncated);
    assert!(result.positions.is_empty());
}

#[test]
fn search_record_names_case_insensitive_matching() {
    let e = engine_with_sample(); // names: "seq1 first record", "seq2", "seq3 third record"

    // Uppercase query
    let upper = search_record_names(&e, "SEQ");
    assert_eq!(upper.num_matches, 3);

    // Mixed case query
    let mixed = search_record_names(&e, "sEq");
    assert_eq!(mixed.num_matches, 3);

    // Substring in header description
    let desc = search_record_names(&e, "RECORD");
    assert_eq!(desc.num_matches, 2);
    assert_eq!(desc.positions[0].row, 0);
    assert_eq!(desc.positions[1].row, 2);
}

#[test]
fn search_record_names_limits_high_frequency_matches() {
    let mut e = MsaEngine::new();
    let mut fasta = String::new();
    for i in 0..(MAX_SEARCH_RESULTS + 5) {
        fasta.push_str(&format!(">seq_{i}\nATGC\n"));
    }
    e.load_fasta(&fasta).expect("valid FASTA");

    let result = search_record_names(&e, "seq_");
    assert_eq!(result.num_matches, MAX_SEARCH_RESULTS);
    assert!(result.truncated);
    assert_eq!(result.positions.len(), MAX_SEARCH_RESULTS);
}

#[test]
fn search_record_names_utf8_queries() {
    let mut e = MsaEngine::new();
    e.load_fasta(">sēq 1 first record\nATGC\n>record_čšž\nATGC\n")
        .expect("valid FASTA");

    let result = search_record_names(&e, "sēq");
    assert_eq!(result.query, "sēq");
    assert_eq!(result.num_matches, 1);
    assert_eq!(result.positions[0].row, 0);

    let result_upper = search_record_names(&e, "ČŠŽ");
    assert_eq!(result_upper.query, "ČŠŽ");
    assert_eq!(result_upper.num_matches, 1);
    assert_eq!(result_upper.positions[0].row, 1);
}

#[test]
fn search_record_names_rejects_newlines_and_null_bytes() {
    let e = engine_with_sample();

    let newline_result = search_record_names(&e, "seq\n1");
    assert_eq!(newline_result.num_matches, 0);
    assert!(!newline_result.truncated);
    assert!(newline_result.positions.is_empty());

    let null_result = search_record_names(&e, "seq\0name");
    assert_eq!(null_result.num_matches, 0);
    assert!(!null_result.truncated);
    assert!(null_result.positions.is_empty());
}

// Search orchestration tests

#[test]
fn orchestrate_search_empty_query_returns_empty_result() {
    let mut e = engine_with_sample();

    let result =
        orchestrate_search(&mut e, "", ReadingMode::Nucleotides, 1).expect("search succeeds");
    assert_eq!(result.query, "");
    assert_eq!(result.num_matches, 0);
    assert!(!result.truncated);
    assert!(result.positions.is_empty());
}

#[test]
fn orchestrate_search_rejects_invalid_reading_frame() {
    let mut e = engine_with_sample();

    for frame in [0, 4] {
        let err = orchestrate_search(&mut e, "ATG", ReadingMode::Nucleotides, frame).unwrap_err();
        assert_eq!(err.code, "InvalidReadingFrame");
        assert_eq!(err.context.as_ref().and_then(|c| c.frame), Some(frame));
    }
}

#[test]
fn nucleotide_search_accepts_lowercase_queries() {
    let mut e = engine_with_sample();
    let result =
        orchestrate_search(&mut e, "atgc", ReadingMode::Nucleotides, 1).expect("search succeeds");

    assert_eq!(result.query, "atgc");
    assert_eq!(result.num_matches, 3);
    assert_eq!(result.positions.len(), 3);
    assert_eq!((result.positions[0].row, result.positions[0].col), (0, 0));
    assert_eq!((result.positions[1].row, result.positions[1].col), (0, 4));
    assert_eq!((result.positions[2].row, result.positions[2].col), (2, 0));
}

#[test]
fn orchestrate_search_combines_nucleotide_and_record_name_matches() {
    let mut e = MsaEngine::new();
    e.load_fasta(">A_seq\nATGC").expect("valid sample FASTA");

    let result =
        orchestrate_search(&mut e, "A", ReadingMode::Nucleotides, 1).expect("search succeeds");

    assert_eq!(result.num_matches, 2);
    assert_eq!(result.positions.len(), 2);
    assert_eq!(result.positions[0].matrix_type, MatrixType::Nucleotide);
    assert_eq!(result.positions[1].matrix_type, MatrixType::RecordName);
}

#[test]
fn orchestrate_search_searches_amino_acids_for_requested_reading_frame() {
    let mut e = MsaEngine::new();
    // Frame 1: ATG -> M, AAA -> K  => "MK"
    // Frame 2: X, TGA -> *, A -> X => "X*X"
    // Frame 3: X, GAA -> E, A -> X => "XEX"
    e.load_fasta(">s1\nATGAAA").expect("valid FASTA");

    let frame_1 = orchestrate_search(&mut e, "mk", ReadingMode::AminoAcid, 1)
        .expect("frame 1 amino acid search succeeds");
    assert_eq!(frame_1.num_matches, 1);
    assert_eq!(frame_1.positions[0].row, 0);
    assert_eq!(frame_1.positions[0].col, 0);
    assert_eq!(frame_1.positions[0].matrix_type, MatrixType::AminoAcid);

    let frame_2 = orchestrate_search(&mut e, "*", ReadingMode::AminoAcidsCondensed, 2)
        .expect("frame 2 amino acid search succeeds");
    assert_eq!(frame_2.num_matches, 1);
    assert_eq!(frame_2.positions[0].row, 0);
    assert_eq!(frame_2.positions[0].col, 1);
    assert_eq!(frame_2.positions[0].matrix_type, MatrixType::AminoAcid);

    let frame_3 = orchestrate_search(&mut e, "E", ReadingMode::AminoAcid, 3)
        .expect("frame 3 amino acid search succeeds");
    assert_eq!(frame_3.num_matches, 1);
    assert_eq!(frame_3.positions[0].row, 0);
    assert_eq!(frame_3.positions[0].col, 1);
    assert_eq!(frame_3.positions[0].matrix_type, MatrixType::AminoAcid);
}

#[test]
fn orchestrate_search_nucleotides_plus_aminoacids_searches_nucleotides_and_names() {
    let mut e = MsaEngine::new();
    // "ATGAAA" translates to "MK" in frame 1; in NucleotidesPlusAminoacids mode,
    // nucleotide matrix (not amino-acid matrix) is searched alongside record names.
    e.load_fasta(">mk_seq\nATGAAA").expect("valid FASTA");

    let nuc_result = orchestrate_search(&mut e, "ATG", ReadingMode::NucleotidesPlusAminoacids, 1)
        .expect("search succeeds");
    assert_eq!(nuc_result.num_matches, 1);
    assert_eq!(nuc_result.positions[0].matrix_type, MatrixType::Nucleotide);

    let name_only_result =
        orchestrate_search(&mut e, "MK", ReadingMode::NucleotidesPlusAminoacids, 1)
            .expect("search succeeds");
    assert_eq!(name_only_result.num_matches, 1);
    assert_eq!(
        name_only_result.positions[0].matrix_type,
        MatrixType::RecordName
    );
}

#[test]
fn orchestrate_search_truncates_at_max_limit_across_sources() {
    let mut e = MsaEngine::new();
    let mut fasta = String::new();
    // 6,000 records named "a_rec_...", each with sequence "ATGC".
    // Query "A" matches each header once (6,000 header hits < 10,000)
    // and each sequence once (6,000 nucleotide hits < 10,000).
    // Neither individual source is truncated, but their combined 12,000 hits
    // exceed MAX_SEARCH_RESULTS, exercising cross-source truncation in orchestrate_search.
    for i in 0..6_000 {
        fasta.push_str(&format!(">a_rec_{i}\nATGC\n"));
    }
    e.load_fasta(&fasta).expect("valid FASTA");

    let result =
        orchestrate_search(&mut e, "A", ReadingMode::Nucleotides, 1).expect("search succeeds");
    assert_eq!(result.num_matches, MAX_SEARCH_RESULTS);
    assert!(result.truncated);
    assert_eq!(result.positions.len(), MAX_SEARCH_RESULTS);

    // Verify both sources contributed to the combined result before truncation
    let nucleotide_count = result
        .positions
        .iter()
        .filter(|m| m.matrix_type == MatrixType::Nucleotide)
        .count();
    let record_name_count = result
        .positions
        .iter()
        .filter(|m| m.matrix_type == MatrixType::RecordName)
        .count();
    assert_eq!(nucleotide_count, 6_000);
    assert_eq!(record_name_count, 4_000);
}
