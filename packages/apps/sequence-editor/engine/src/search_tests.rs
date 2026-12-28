//! Tests for the search module.
//!
//! This module is nested below `search`, so private search helpers remain
//! accessible through `super::*`.

use super::*;

// Fixtures

fn engine_with_sample() -> MsaEngine {
    let mut engine = MsaEngine::new();

    engine
        .load_fasta(
            ">seq1 first record\nATGCATGC\n\
            >seq2\nATGGTG-A\n\
            >seq3 third record\nATGCAT-C",
        )
        .expect("valid sample FASTA");

    engine
}
/// Two identical uppercased sequences, so a matching search should hit both rows.
fn make_matrix() -> Vec<Vec<u8>> {
    vec![b"ACGTAAAACGT".to_vec(), b"ACGTAAAACGT".to_vec()]
}

// naive_search tests

#[test]
fn naive_search_finds_matches_in_every_row() {
    let matrix = make_matrix();
    let query = "ACGTA";

    let result = sliding_window_search(&matrix, query, MatrixType::Nucleotide);

    assert_eq!(result.query, query);
    assert_eq!(result.num_matches, 2);
    assert_eq!(result.positions.len(), 2);
    assert_eq!(result.positions[0].row, 0);
    assert_eq!(result.positions[1].row, 1);
}

#[test]
fn naive_search_case_insensitive_matching() {
    let matrix = vec![b"ACGTacgt".to_vec(), b"acgtACGT".to_vec()];

    for query in &["acgta", "ACGTA", "AcGtA"] {
        let result = sliding_window_search(&matrix, query, MatrixType::Nucleotide);
        assert_eq!(result.num_matches, 2);
        assert_eq!(result.positions.len(), 2);
        assert_eq!(result.positions[0].row, 0);
        assert_eq!(result.positions[1].row, 1);
    }
}

#[test]
fn naive_search_empty_query_returns_empty() {
    let matrix = make_matrix();
    let result = sliding_window_search(&matrix, "", MatrixType::Nucleotide);

    assert_eq!(result.num_matches, 0);
    assert!(!result.truncated);
    assert!(result.positions.is_empty());
}

#[test]
fn naive_search_reports_no_matches_for_missing_query() {
    let matrix = make_matrix();
    let result =
        sliding_window_search(&matrix, "this-query-does-not-exist", MatrixType::Nucleotide);

    assert_eq!(result.num_matches, 0);
    assert!(result.positions.is_empty());
}

// Record name search tests

#[test]
fn search_record_names_matches_substring_in_every_name() {
    let engine = engine_with_sample(); // names: "seq1", "seq2", "seq3"

    let result = engine.search_record_names("seq");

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
    let engine = engine_with_sample(); // names: "seq1", "seq2", "seq3"

    let result = engine.search_record_names("seq2");

    assert_eq!(result.num_matches, 1);
    assert_eq!(result.positions[0].row, 1);
}

#[test]
fn search_record_names_returns_empty_when_no_sequences_loaded() {
    let engine = MsaEngine::new();

    let result = engine.search_record_names("seq");

    assert_eq!(result.num_matches, 0);
    assert!(result.positions.is_empty());
}

#[test]
fn search_record_names_empty_query_returns_empty() {
    let engine = engine_with_sample();

    let result = engine.search_record_names("");

    assert_eq!(result.num_matches, 0);
    assert!(!result.truncated);
    assert!(result.positions.is_empty());
}

#[test]
fn search_record_names_case_insensitive_matching() {
    let engine = engine_with_sample(); // names: "seq1 first record", "seq2", "seq3 third record"

    // Uppercase query
    let upper = engine.search_record_names("SEQ");
    assert_eq!(upper.num_matches, 3);

    // Mixed case query
    let mixed = engine.search_record_names("sEq");
    assert_eq!(mixed.num_matches, 3);

    // Substring in header description
    let desc = engine.search_record_names("RECORD");
    assert_eq!(desc.num_matches, 2);
    assert_eq!(desc.positions[0].row, 0);
    assert_eq!(desc.positions[1].row, 2);
}

#[test]
fn search_record_names_limits_high_frequency_matches() {
    let mut engine = MsaEngine::new();
    let mut fasta = String::new();
    for i in 0..(MAX_SEARCH_RESULTS + 5) {
        fasta.push_str(&format!(">seq_{i}\nATGC\n"));
    }
    engine.load_fasta(&fasta).expect("valid FASTA");

    let result = engine.search_record_names("seq_");
    assert_eq!(result.num_matches, MAX_SEARCH_RESULTS);
    assert!(result.truncated);
    assert_eq!(result.positions.len(), MAX_SEARCH_RESULTS);
}

#[test]
fn search_record_names_utf8_queries() {
    let mut engine = MsaEngine::new();
    engine
        .load_fasta(">sēq 1 first record\nATGC\n>record_čšž\nATGC\n")
        .expect("valid FASTA");

    let result = engine.search_record_names("sēq");
    assert_eq!(result.query, "sēq");
    assert_eq!(result.num_matches, 1);
    assert_eq!(result.positions[0].row, 0);

    let result_upper = engine.search_record_names("ČŠŽ");
    assert_eq!(result_upper.query, "ČŠŽ");
    assert_eq!(result_upper.num_matches, 1);
    assert_eq!(result_upper.positions[0].row, 1);
}

#[test]
fn search_record_names_rejects_newlines_and_null_bytes() {
    let engine = engine_with_sample();

    let newline_result = engine.search_record_names("seq\n1");
    assert_eq!(newline_result.num_matches, 0);
    assert!(!newline_result.truncated);
    assert!(newline_result.positions.is_empty());

    let null_result = engine.search_record_names("seq\0name");
    assert_eq!(null_result.num_matches, 0);
    assert!(!null_result.truncated);
    assert!(null_result.positions.is_empty());
}

// Orchestrated search tests

#[test]
fn orchestrated_search_empty_query_returns_empty_result() {
    let mut engine = engine_with_sample();

    let result = engine
        .orchestrate_search("", ReadingMode::Nucleotides, 1)
        .expect("search succeeds");
    assert_eq!(result.query, "");
    assert_eq!(result.num_matches, 0);
    assert!(!result.truncated);
    assert!(result.positions.is_empty());
}

#[test]
fn orchestrated_search_includes_record_name_matches() {
    let mut engine = engine_with_sample();

    let result = engine
        .orchestrate_search("seq", ReadingMode::Nucleotides, 1)
        .expect("search succeeds");
    assert_eq!(result.num_matches, 3);
    assert_eq!(result.positions.len(), 3);
    assert!(
        result
            .positions
            .iter()
            .all(|m| m.matrix_type == MatrixType::RecordName)
    );
}

#[test]
fn orchestrated_search_finds_nucleotides_and_respects_reading_mode() {
    let mut engine = engine_with_sample();

    for reading_mode in [
        ReadingMode::Nucleotides,
        ReadingMode::NucleotidesPlusAminoacids,
    ] {
        let result = engine
            .orchestrate_search("ATGC", reading_mode, 1)
            .expect("search succeeds");

        assert_eq!(result.num_matches, 3);
        assert_eq!(
            result
                .positions
                .iter()
                .map(|hit| (hit.row, hit.col, hit.matrix_type))
                .collect::<Vec<_>>(),
            vec![
                (0, 0, MatrixType::Nucleotide),
                (0, 4, MatrixType::Nucleotide),
                (2, 0, MatrixType::Nucleotide),
            ]
        );
    }
}

#[test]
fn orchestrated_search_finds_amino_acids_in_both_amino_acid_modes() {
    let mut engine = engine_with_sample();

    for reading_mode in [ReadingMode::AminoAcid, ReadingMode::AminoAcidsCondensed] {
        let result = engine
            .orchestrate_search("M", reading_mode, 1)
            .expect("search succeeds");

        assert_eq!(result.num_matches, 3);
        assert!(
            result
                .positions
                .iter()
                .all(|hit| hit.matrix_type == MatrixType::AminoAcid)
        );
    }
}

#[test]
fn orchestrated_search_truncates_at_max_limit_across_sources() {
    let mut engine = MsaEngine::new();
    let mut fasta = String::new();
    // 6,000 records named "a_rec_...", each with sequence "ATGC".
    // Query "A" matches each header once (6,000 header hits < 10,000)
    // and each sequence once (6,000 nucleotide hits < 10,000).
    // Neither individual source is truncated, but their combined 12,000 hits
    // exceed MAX_SEARCH_RESULTS, exercising cross-source truncation in search_all.
    for i in 0..6_000 {
        fasta.push_str(&format!(">a_rec_{i}\nATGC\n"));
    }
    engine.load_fasta(&fasta).expect("valid FASTA");

    let result = engine
        .orchestrate_search("A", ReadingMode::Nucleotides, 1)
        .expect("search succeeds");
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

#[test]
fn matrix_type_serializes_with_snake_case_names() {
    assert_eq!(
        serde_json::to_value(MatrixType::Nucleotide).expect("serializes"),
        serde_json::json!("nucleotide")
    );
    assert_eq!(
        serde_json::to_value(MatrixType::AminoAcid).expect("serializes"),
        serde_json::json!("amino_acid")
    );
    assert_eq!(
        serde_json::to_value(MatrixType::RecordName).expect("serializes"),
        serde_json::json!("record_name")
    );
}

#[test]
fn orchestrated_search_accepts_lowercase_nucleotide_queries() {
    let mut engine = engine_with_sample();
    let result = engine
        .orchestrate_search("atgc", ReadingMode::Nucleotides, 1)
        .expect("search succeeds");

    assert_eq!(result.query, "atgc");
    assert_eq!(result.num_matches, 3);
    assert_eq!(result.positions.len(), 3);
    assert_eq!((result.positions[0].row, result.positions[0].col), (0, 0));
    assert_eq!((result.positions[1].row, result.positions[1].col), (0, 4));
    assert_eq!((result.positions[2].row, result.positions[2].col), (2, 0));
}

#[test]
fn search_limits_high_frequency_matches() {
    let matrix = vec![vec![b'A'; MAX_SEARCH_RESULTS + 1]];

    let naive_result = sliding_window_search(&matrix, "A", MatrixType::Nucleotide);
    assert_eq!(naive_result.num_matches, MAX_SEARCH_RESULTS);
    assert!(naive_result.truncated);
    assert_eq!(naive_result.positions.len(), MAX_SEARCH_RESULTS);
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
