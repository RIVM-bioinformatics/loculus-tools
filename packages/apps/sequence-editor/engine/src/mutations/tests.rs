//! Unit tests for cell mutations, gap/column edits, horizontal moves, row reordering, row deletion, and mutation error mappings.

use super::errors::{DeleteError, MoveError, MutateError};
use crate::errors::{EditError, StructuredEngineError};
use crate::tests::helpers::{engine_with_n_rows, engine_with_sample};
use crate::{MoveDirection, MsaEngine};

#[test]
fn mutate_base_changes_only_target_rows() {
    let mut e = engine_with_sample();
    // seq1[3] = C -> G, seq2[3] = G -> G (no-op), seq3 untouched
    assert!(e.mutate_base(&[0, 1], &[3], b'G').is_ok());
    assert_eq!(e.get_base(0, 3), b'G');
    assert_eq!(e.get_base(1, 3), b'G');
    assert_eq!(e.get_base(2, 3), b'C'); // unchanged
}

#[test]
fn mutate_base_changes_rectangle_atomically() {
    let mut e = engine_with_sample();
    assert!(e.mutate_base(&[0, 1], &[1, 2, 3], b'N').is_ok());
    for row in 0..=1 {
        for col in 1..=3 {
            assert_eq!(e.get_base(row, col), b'N');
        }
    }
    assert_eq!(e.get_base(2, 1), b'T');
    assert!(e.undo().unwrap().changed);
    assert_eq!(e.get_base(0, 1), b'T');
    assert_eq!(e.get_base(1, 3), b'G');
    assert!(e.redo().unwrap().changed);
    assert_eq!(e.get_base(0, 1), b'N');
    assert_eq!(e.get_base(1, 3), b'N');
}

#[test]
fn mutate_base_rejects_before_changing_any_position() {
    let mut e = engine_with_sample();
    let cols: Vec<usize> = (0..=7).collect();
    let err = e.mutate_base(&[0], &cols, b'X').unwrap_err();
    assert_eq!(err.code, "MutateNotIupac");
    assert_eq!(e.get_base(0, 0), b'A');
    assert_eq!(e.get_base(0, 7), b'C');
    assert_eq!(e.undo_depth(), 0);
}

#[test]
fn mutate_base_rejects_atomically_when_later_target_is_invalid() {
    let mut e = engine_with_sample();
    // Early targets (row 0, cols 0 and 2) are valid IUPAC.
    // Later target (row 1, col 2) is corrupted to a non-IUPAC/non-gap byte (space).
    e.nucleotide_sequences[1][2] = b' ';

    let err = e.mutate_base(&[0, 1], &[0, 2], b'T').unwrap_err();
    assert_eq!(err.code, "MutateNotIupac");
    let context = err.context.unwrap();
    assert_eq!(context.row, Some(1));
    assert_eq!(context.col, Some(2));
    assert_eq!(context.base.as_deref(), Some(" "));

    // Early targets must remain completely untouched
    assert_eq!(e.get_base(0, 0), b'A');
    assert_eq!(e.get_base(0, 2), b'G');
    assert_eq!(e.get_base(1, 0), b'A');
    assert_eq!(e.get_base(1, 2), b' ');

    // Undo stack must remain untouched
    assert_eq!(e.undo_depth(), 0);
}

#[test]
fn mutate_base_changes_arbitrary_shape_atomically() {
    let mut e = engine_with_sample();
    // Mutate rows 0 and 2 at columns 0 and 2 to 'G'
    assert!(e.mutate_base(&[0, 2], &[0, 2], b'G').is_ok());
    assert_eq!(e.get_base(0, 0), b'G');
    assert_eq!(e.get_base(0, 2), b'G');
    assert_eq!(e.get_base(2, 0), b'G');
    assert_eq!(e.get_base(2, 2), b'G');
    // Row 1 untouched
    assert_eq!(e.get_base(1, 0), b'A');
    assert_eq!(e.undo_depth(), 1);

    assert!(e.undo().unwrap().changed);
    assert_eq!(e.get_base(0, 0), b'A');
    assert_eq!(e.get_base(0, 2), b'G');
    assert_eq!(e.get_base(2, 0), b'A');
    assert_eq!(e.get_base(2, 2), b'G');

    assert!(e.redo().unwrap().changed);
    assert_eq!(e.get_base(0, 0), b'G');
    assert_eq!(e.get_base(0, 2), b'G');
}

#[test]
fn mutate_base_empty_inputs_is_noop() {
    let mut e = engine_with_sample();
    assert!(e.mutate_base(&[], &[0, 1], b'A').is_ok());
    assert!(e.mutate_base(&[0], &[], b'A').is_ok());
    assert_eq!(e.undo_depth(), 0);
}

#[test]
fn mutate_base_deduplicates_input_indices() {
    let mut e = engine_with_sample();
    assert!(e.mutate_base(&[0, 0, 0], &[1, 1], b'C').is_ok());
    assert_eq!(e.get_base(0, 1), b'C');
    assert_eq!(e.undo_depth(), 1);
    assert!(e.undo().unwrap().changed);
    assert_eq!(e.get_base(0, 1), b'T');
}

#[test]
fn mutate_skips_out_of_range_rows_and_cols() {
    let mut e = engine_with_sample();
    assert!(e.mutate_base(&[0, 99], &[3], b'T').is_ok());
    assert_eq!(e.get_base(0, 3), b'T');
    // col out of range: no-op, no panic
    assert!(e.mutate_base(&[0], &[999], b'T').is_ok());
    assert_eq!(e.get_base(0, 0), b'A');
}

#[test]
fn insert_at_subset_balances_with_gaps() {
    let mut e = engine_with_sample();
    // Insert '-' at col 2 on rows 0 and 1 only.
    assert!(e.insert_at_subset(&[0, 1], 2).is_ok());
    assert_eq!(e.get_alignment_width(), 9);
    // Row 0: AT - GCATGC -> "AT-GCATGC"
    assert_eq!(e.get_row_length(0), 9);
    assert_eq!(e.get_base(0, 2), b'-');
    // Row 2 (non-target): gets '-' appended at end -> "ATGCAT-C-"
    assert_eq!(e.get_base(2, 2), b'G'); // unchanged, non-target
    assert_eq!(e.get_row_length(2), 9);
}

#[test]
fn insert_at_subset_on_empty_engine_is_a_noop() {
    let mut e = MsaEngine::new();

    assert!(e.insert_at_subset(&[0], 0).is_ok());
    assert_eq!(e.get_sequence_count(), 0);
    assert_eq!(e.get_alignment_width(), 0);
    assert_eq!(e.undo_depth(), 0);
    assert_eq!(e.redo_depth(), 0);
}

#[test]
fn insert_at_subset_clamps_columns_beyond_alignment_width() {
    let mut e = engine_with_sample();

    assert!(e.insert_at_subset(&[0], 100).is_ok());
    assert_eq!(e.get_alignment_width(), 9);
    for row in 0..e.get_sequence_count() {
        assert_eq!(e.get_row_length(row), 9);
    }
    assert_eq!(e.get_base(0, 8), b'-');
}

#[test]
fn insert_at_subset_preserves_ragged_row_behavior() {
    let mut e = MsaEngine::new();
    e.load_fasta(">short\nATGC\n>long\nATGCATGC\n>middle\nATGCAT")
        .unwrap();

    assert!(e.insert_at_subset(&[0], 6).is_ok());
    assert_eq!(e.get_row_length(0), 7);
    assert_eq!(e.get_row_length(1), 9);
    assert_eq!(e.get_row_length(2), 7);
    assert_eq!(e.get_alignment_width(), 9);
    assert_eq!(e.get_base(0, 4), b'-');
    assert_eq!(e.get_base(0, 6), b'-');
    assert_eq!(e.get_base(2, 6), b'-');
}

#[test]
fn delete_at_subset_removes_from_targets_only() {
    let mut e = engine_with_sample();
    // Delete col 6 from rows 1 and 2 only. Both have '-' at col 6.
    // Row 0 untouched (no '-' at col 6).
    let result = e.delete_at_subset(&[1, 2], 6);
    assert!(result.is_ok());
    // Row 0: completely untouched -> "ATGCATGC" (len 8)
    assert_eq!(e.get_row_length(0), 8);
    assert_eq!(e.get_base(0, 0), b'A');
    assert_eq!(e.get_base(0, 6), b'G');
    // Row 1 was "ATGGTG-A" -> remove col 6 ('-'), append '-' -> "ATGGTGA-" (len 8)
    assert_eq!(e.get_row_length(1), 8);
    assert_eq!(e.get_base(1, 6), b'A');
    assert_eq!(e.get_base(1, 7), b'-');
    // Row 2 was "ATGCAT-C" -> remove col 6 ('-'), append '-' -> "ATGCATC-" (len 8)
    assert_eq!(e.get_row_length(2), 8);
    assert_eq!(e.get_base(2, 6), b'C');
    assert_eq!(e.get_base(2, 7), b'-');
}

#[test]
fn delete_column_shrinks_all_rows_and_width() {
    let mut e = engine_with_sample();
    assert!(e.delete_column(0).is_ok());
    assert_eq!(e.get_alignment_width(), 7);
    assert_eq!(e.get_row_length(0), 7);
    assert_eq!(e.get_row_length(1), 7);
    assert_eq!(e.get_row_length(2), 7);
    // First base of each row is now the old second base.
    assert_eq!(e.get_base(0, 0), b'T');
    assert_eq!(e.get_base(1, 0), b'T');
    assert_eq!(e.get_base(2, 0), b'T');
}

#[test]
fn delete_column_out_of_range_is_noop() {
    let mut e = engine_with_sample();
    let width_before = e.get_alignment_width();
    // Column beyond the alignment width: nothing removed, width unchanged.
    let err = e.delete_column(100);
    assert!(err.is_ok());
    assert_eq!(e.get_alignment_width(), width_before);
    assert_eq!(e.get_row_length(0), width_before);
    assert_eq!(e.get_base(0, 0), b'A');
    // No undo entry should have been recorded for a no-op.
    assert_eq!(e.undo_depth(), 0);
}

// ── Constraint validation tests (Rules 1-8) ──

#[test]
fn delete_non_gap_returns_error() {
    let mut e = engine_with_sample();
    // Row 0 col 0 is 'A' (IUPAC), not '-'. Delete must be rejected.
    let err = e.delete_at_subset(&[0], 0).unwrap_err();
    assert_eq!(err.code, "DeleteNotGap");
    let context = err.context.unwrap();
    assert_eq!(context.row, Some(0));
    assert_eq!(context.col, Some(0));
    assert_eq!(context.base.as_deref(), Some("A"));
    // Matrix must be completely unchanged.
    assert_eq!(e.get_base(0, 0), b'A');
    assert_eq!(e.get_row_length(0), 8);
}

#[test]
fn delete_gap_succeeds() {
    let mut e = engine_with_sample();
    // Row 1 col 6 is '-', Row 2 col 6 is '-'.
    let err = e.delete_at_subset(&[1, 2], 6);
    assert!(err.is_ok());
    // Row 1 col 6 was '-', removed, '-' appended at end
    assert_eq!(e.get_base(1, 6), b'A');
    // Row 0 completely untouched
    assert_eq!(e.get_base(0, 6), b'G');
}

#[test]
fn mutate_non_iupac_returns_error() {
    let mut e = engine_with_sample();

    // Mutating TO a non-IUPAC, non-gap character must be rejected (Rule 3).
    let err = e.mutate_base(&[0], &[6], b'X').unwrap_err();
    assert_eq!(err.code, "MutateNotIupac");
    assert_eq!(err.context.unwrap().base.as_deref(), Some("X"));
    assert_eq!(e.get_base(0, 6), b'G'); // unchanged

    // Directly corrupt a cell to a non-IUPAC, non-gap character (a space),
    // then attempt to mutate it — must be rejected (source validation).
    e.nucleotide_sequences[1][6] = b' ';
    let err = e.mutate_base(&[1], &[6], b'T').unwrap_err();
    assert_eq!(err.code, "MutateNotIupac");
    let context = err.context.unwrap();
    assert_eq!(context.row, Some(1));
    assert_eq!(context.col, Some(6));
    assert_eq!(context.base.as_deref(), Some(" "));
    assert_eq!(e.get_base(1, 6), b' '); // unchanged
}

#[test]
fn mutate_gap_is_allowed() {
    let mut e = engine_with_sample();
    // Row 1 col 6 is '-'. Mutating '-' to 'A' must succeed.
    let err = e.mutate_base(&[1], &[6], b'A');
    assert!(err.is_ok());
    assert_eq!(e.get_base(1, 6), b'A');
}

#[test]
fn mutate_iupac_to_gap_is_allowed() {
    let mut e = engine_with_sample();
    // Row 0 col 0 is 'A' (IUPAC). Mutate to '-' must succeed.
    let err = e.mutate_base(&[0], &[0], b'-');
    assert!(err.is_ok());
    assert_eq!(e.get_base(0, 0), b'-');
}

#[test]
fn delete_at_subset_non_targets_untouched() {
    let mut e = engine_with_sample();
    // Delete col 6 on rows 1 and 2 (both have '-' at col 6).
    let err = e.delete_at_subset(&[1, 2], 6);
    assert!(err.is_ok());
    // Row 0 (non-target) must be completely unchanged.
    assert_eq!(e.get_row_length(0), 8);
    assert_eq!(e.get_base(0, 0), b'A');
    assert_eq!(e.get_base(0, 1), b'T');
}

#[test]
fn insert_only_accepts_gap_by_default() {
    let mut e = engine_with_sample();
    // Insert at col 2 on rows 0 and 1. Only '-' is inserted.
    let err = e.insert_at_subset(&[0, 1], 2);
    assert!(err.is_ok());
    assert_eq!(e.get_alignment_width(), 9);
    // Target rows get '-' at col 2
    assert_eq!(e.get_base(0, 2), b'-');
    assert_eq!(e.get_base(1, 2), b'-');
    // Non-target rows get '-' appended at end
    assert_eq!(e.get_row_length(2), 9);
    assert_eq!(e.get_base(2, 8), b'-');
}

#[test]
fn insert_non_target_appends_gap() {
    let mut e = engine_with_sample();
    let orig_len = e.get_row_length(0);
    // Insert on row 0 only.
    assert!(e.insert_at_subset(&[0], 3).is_ok());
    assert_eq!(e.get_row_length(0), orig_len + 1);
    assert_eq!(e.get_row_length(1), orig_len + 1);
    assert_eq!(e.get_row_length(2), orig_len + 1);
    // Non-target rows (1, 2) have '-' appended at end
    assert_eq!(e.get_base(1, orig_len), b'-');
    assert_eq!(e.get_base(2, orig_len), b'-');
    // Target row (0) has '-' inserted at col 3
    assert_eq!(e.get_base(0, 3), b'-');
}

// ── Horizontal move tests (Rule 4) ──

#[test]
fn move_horizontal_left_succeeds() {
    let mut e = engine_with_sample();
    // Row 0: "ATGCATGC". Move "CATG" (cols 2..=5) left into col 1 which is 'T'.
    // But col 1 is 'T' (IUPAC), not '-'. So first mutate col 1 to '-'.
    assert!(e.mutate_base(&[0], &[1], b'-').is_ok());
    // Row 0: "A-GCATGC". Now move "GCAT" (cols 2..=5) left by 1.
    let err = e.move_horizontal(&[0], &[2, 3, 4, 5], MoveDirection::Left);
    assert!(err.is_ok());
    // After left move: "AGCAT-GC"
    assert_eq!(e.get_base(0, 0), b'A');
    assert_eq!(e.get_base(0, 1), b'G');
    assert_eq!(e.get_base(0, 2), b'C');
    assert_eq!(e.get_base(0, 3), b'A');
    assert_eq!(e.get_base(0, 4), b'T');
    assert_eq!(e.get_base(0, 5), b'-');
    assert_eq!(e.get_base(0, 6), b'G');
    assert_eq!(e.get_base(0, 7), b'C');
}

#[test]
fn move_horizontal_right_succeeds() {
    let mut e = engine_with_sample();
    // Row 1: "ATGGTG-A". Move "GGTG" (cols 2..=5) right into col 6 which is '-'.
    let err = e.move_horizontal(&[1], &[2, 3, 4, 5], MoveDirection::Right);
    assert!(err.is_ok());
    // After right move: "AT-GGTGA"
    assert_eq!(e.get_base(1, 0), b'A');
    assert_eq!(e.get_base(1, 1), b'T');
    assert_eq!(e.get_base(1, 2), b'-');
    assert_eq!(e.get_base(1, 3), b'G');
    assert_eq!(e.get_base(1, 4), b'G');
    assert_eq!(e.get_base(1, 5), b'T');
    assert_eq!(e.get_base(1, 6), b'G');
    assert_eq!(e.get_base(1, 7), b'A');
}

#[test]
fn move_horizontal_no_gap_target_returns_error() {
    let mut e = engine_with_sample();
    // Row 0: "ATGCATGC". Try to move "ATGC" (cols 0..=3) left — no space to left.
    let err = e
        .move_horizontal(&[0], &[0, 1, 2, 3], MoveDirection::Left)
        .unwrap_err();
    assert_eq!(err.code, "MoveNoGapTarget");
    let context = err.context.unwrap();
    assert_eq!(context.row, Some(0));
    assert_eq!(context.col, Some(0));
    assert_eq!(context.direction.as_deref(), Some("Left"));
    // Row 0: "ATGCATGC". Try to move "CATG" (cols 4..=7) right — no space to right.
    let err = e
        .move_horizontal(&[0], &[4, 5, 6, 7], MoveDirection::Right)
        .unwrap_err();
    assert_eq!(err.code, "MoveNoGapTarget");
    assert_eq!(err.context.unwrap().direction.as_deref(), Some("Right"));
}

#[test]
fn move_horizontal_not_iupac_returns_error() {
    let mut e = engine_with_sample();
    // Row 1 col 6 is '-'. Try to move a block that includes '-'.
    let err = e
        .move_horizontal(&[1], &[5, 6], MoveDirection::Left)
        .unwrap_err();
    // col 5 is 'G' (IUPAC), col 6 is '-' (not IUPAC) — should fail.
    assert_eq!(err.code, "MoveNotIupac");
    let context = err.context.unwrap();
    assert_eq!(context.row, Some(1));
    assert_eq!(context.col, Some(6));
    assert_eq!(context.base.as_deref(), Some("-"));
}

#[test]
fn move_horizontal_multi_row_left_succeeds() {
    let mut e = engine_with_sample();
    // Row 0: "ATGCATGC", Row 2: "ATGCAT-C"
    // Mutate col 1 to '-' in both rows:
    assert!(e.mutate_base(&[0, 2], &[1], b'-').is_ok());
    // Row 0: "A-GCATGC", Row 2: "A-GCAT-C"
    // Move cols 2..=5 left across rows 0 and 2
    let err = e.move_horizontal(&[0, 2], &[2, 3, 4, 5], MoveDirection::Left);
    assert!(err.is_ok());
    // Row 0: "AGCAT-GC"
    assert_eq!(e.get_base(0, 0), b'A');
    assert_eq!(e.get_base(0, 1), b'G');
    assert_eq!(e.get_base(0, 2), b'C');
    assert_eq!(e.get_base(0, 3), b'A');
    assert_eq!(e.get_base(0, 4), b'T');
    assert_eq!(e.get_base(0, 5), b'-');
    assert_eq!(e.get_base(0, 6), b'G');
    assert_eq!(e.get_base(0, 7), b'C');
    // Row 2: "AGCAT--C"
    assert_eq!(e.get_base(2, 0), b'A');
    assert_eq!(e.get_base(2, 1), b'G');
    assert_eq!(e.get_base(2, 2), b'C');
    assert_eq!(e.get_base(2, 3), b'A');
    assert_eq!(e.get_base(2, 4), b'T');
    assert_eq!(e.get_base(2, 5), b'-');
    assert_eq!(e.get_base(2, 6), b'-');
    assert_eq!(e.get_base(2, 7), b'C');
    // Row 1 untouched: "ATGGTG-A"
    assert_eq!(e.get_base(1, 1), b'T');
}

#[test]
fn move_horizontal_multi_row_right_succeeds() {
    let mut e = engine_with_sample();
    // Row 1: "ATGGTG-A" (col 6 is '-')
    // Row 2: "ATGCAT-C" (col 6 is '-')
    let err = e.move_horizontal(&[1, 2], &[2, 3, 4, 5], MoveDirection::Right);
    assert!(err.is_ok());
    // Row 1: "AT-GGTGA"
    assert_eq!(e.get_base(1, 2), b'-');
    assert_eq!(e.get_base(1, 3), b'G');
    assert_eq!(e.get_base(1, 4), b'G');
    assert_eq!(e.get_base(1, 5), b'T');
    assert_eq!(e.get_base(1, 6), b'G');
    assert_eq!(e.get_base(1, 7), b'A');
    // Row 2: "AT-GCATC"
    assert_eq!(e.get_base(2, 2), b'-');
    assert_eq!(e.get_base(2, 3), b'G');
    assert_eq!(e.get_base(2, 4), b'C');
    assert_eq!(e.get_base(2, 5), b'A');
    assert_eq!(e.get_base(2, 6), b'T');
    assert_eq!(e.get_base(2, 7), b'C');
    // Row 0 untouched
    assert_eq!(e.get_base(0, 2), b'G');
}

#[test]
fn move_horizontal_multi_row_atomic_on_target_not_gap() {
    let mut e = engine_with_sample();
    // Row 0 col 1 mutated to '-' -> "A-GCATGC"
    assert!(e.mutate_base(&[0], &[1], b'-').is_ok());
    // Row 1 is "ATGGTG-A" (col 1 is 'T', not '-')
    let err = e
        .move_horizontal(&[0, 1], &[2, 3, 4, 5], MoveDirection::Left)
        .unwrap_err();
    assert_eq!(err.code, "MoveNoGapTarget");
    let context = err.context.unwrap();
    assert_eq!(context.row, Some(1));
    assert_eq!(context.col, Some(1));
    // Atomic: Row 0 MUST NOT have moved
    assert_eq!(e.get_base(0, 1), b'-');
    assert_eq!(e.get_base(0, 2), b'G');
    // And no undo command was created for the move
    assert_eq!(e.undo_depth(), 1); // only the mutate_base
}

#[test]
fn move_horizontal_multi_row_atomic_on_not_iupac() {
    let mut e = engine_with_sample();
    // Row 0: "ATGCATGC", Row 1: "ATGGTG-A" (col 6 is '-')
    let err = e
        .move_horizontal(&[0, 1], &[5, 6], MoveDirection::Left)
        .unwrap_err();
    assert_eq!(err.code, "MoveNotIupac");
    let context = err.context.unwrap();
    assert_eq!(context.row, Some(1));
    assert_eq!(context.col, Some(6));
    // Row 0 untouched
    assert_eq!(e.get_base(0, 5), b'T');
}

#[test]
fn move_horizontal_multi_row_deduplicates_rows() {
    let mut e = engine_with_sample();
    // Row 1: "ATGGTG-A". Pass row 1 multiple times.
    assert!(
        e.move_horizontal(&[1, 1, 1], &[2, 3, 4, 5], MoveDirection::Right)
            .is_ok()
    );
    // After single move: "AT-GGTGA"
    assert_eq!(e.get_base(1, 2), b'-');
    assert_eq!(e.get_base(1, 3), b'G');
}

#[test]
fn move_horizontal_empty_rows_or_cols_is_noop() {
    let mut e = engine_with_sample();
    assert!(e.move_horizontal(&[], &[2, 3], MoveDirection::Left).is_ok());
    assert!(e.move_horizontal(&[0], &[], MoveDirection::Left).is_ok());
    assert_eq!(e.undo_depth(), 0);
}

#[test]
fn move_horizontal_skips_out_of_range_rows() {
    let mut e = engine_with_sample();
    // Row 999 is out-of-range, row 1 is valid
    assert!(
        e.move_horizontal(&[999, 1], &[2, 3, 4, 5], MoveDirection::Right)
            .is_ok()
    );
    assert_eq!(e.get_base(1, 2), b'-');
    assert_eq!(e.get_base(1, 3), b'G');
}

#[test]
fn move_horizontal_skips_short_rows_in_ragged_alignment() {
    let mut e = MsaEngine::new();
    let fasta = ">seq0\nATGCAT-C\n>seq1\nATG\n";
    assert!(e.load_fasta(fasta).unwrap().changed);
    assert_eq!(e.get_sequence_count(), 2);

    // When all target rows are short rows, move is a clean no-op
    let undo_depth = e.undo_depth();
    assert!(
        e.move_horizontal(&[1], &[2, 3, 4, 5], MoveDirection::Right)
            .is_ok()
    );
    assert_eq!(e.undo_depth(), undo_depth);

    // Row 0 has len 8 (end < 8 -> valid target).
    // Row 1 has len 3 (end >= 3 -> short row, skipped).
    assert!(
        e.move_horizontal(&[0, 1], &[2, 3, 4, 5], MoveDirection::Right)
            .is_ok()
    );
    // Row 0 rotated right: "AT-GCATC"
    assert_eq!(e.get_base(0, 1), b'T');
    assert_eq!(e.get_base(0, 2), b'-');
    assert_eq!(e.get_base(0, 3), b'G');
    assert_eq!(e.get_base(0, 4), b'C');
    assert_eq!(e.get_base(0, 5), b'A');
    assert_eq!(e.get_base(0, 6), b'T');
    assert_eq!(e.get_base(0, 7), b'C');

    // Row 1 is untouched: "ATG"
    assert_eq!(e.get_base(1, 0), b'A');
    assert_eq!(e.get_base(1, 1), b'T');
    assert_eq!(e.get_base(1, 2), b'G');
}

#[test]
fn move_rows_up_swaps_with_above() {
    let mut e = engine_with_sample();
    // Move row 1 up — swaps with row 0.
    let err = e.move_rows_up(&[1]);
    assert!(err.is_ok());
    assert_eq!(e.get_name(0), "seq2");
    assert_eq!(e.get_name(1), "seq1 first record");
    assert_eq!(e.get_name(2), "seq3 third record");
}

#[test]
fn move_rows_down_swaps_with_below() {
    let mut e = engine_with_sample();
    // Move row 1 down — swaps with row 2.
    let err = e.move_rows_down(&[1]);
    assert!(err.is_ok());
    assert_eq!(e.get_name(0), "seq1 first record");
    assert_eq!(e.get_name(1), "seq3 third record");
    assert_eq!(e.get_name(2), "seq2");
}

#[test]
fn move_rows_up_at_top_is_noop() {
    let mut e = engine_with_sample();
    let err = e.move_rows_up(&[0]);
    assert!(err.is_ok());
    assert_eq!(e.get_name(0), "seq1 first record");
}

#[test]
fn move_rows_down_at_bottom_is_noop() {
    let mut e = engine_with_sample();
    let err = e.move_rows_down(&[2]);
    assert!(err.is_ok());
    assert_eq!(e.get_name(2), "seq3 third record");
}

#[test]
fn move_rows_multiple_simultaneously() {
    let mut e = engine_with_sample();
    // Move rows 0 and 2 up. Row 0 is at top (no-op), row 2 swaps with row 1.
    let err = e.move_rows_up(&[0, 2]);
    assert!(err.is_ok());
    assert_eq!(e.get_name(0), "seq1 first record"); // unchanged (was at top)
    assert_eq!(e.get_name(1), "seq3 third record"); // row 2 moved up
    assert_eq!(e.get_name(2), "seq2"); // row 1 moved down
}

#[test]
fn move_rows_preserves_sequence_data() {
    let mut e = engine_with_sample();
    // Row 0: "ATGCATGC", Row 1: "ATGGTG-A"
    assert!(e.move_rows_up(&[1]).is_ok());
    // After swap, row 0 should have seq2's data, row 1 should have seq1's.
    assert_eq!(e.get_base(0, 0), b'A'); // seq2[0] = 'A'
    assert_eq!(e.get_base(0, 3), b'G'); // seq2[3] = 'G'
    assert_eq!(e.get_base(1, 0), b'A'); // seq1[0] = 'A'
    assert_eq!(e.get_base(1, 3), b'C'); // seq1[3] = 'C'
}

#[test]
fn move_rows_relative_preserves_spacing_down() {
    let mut e = engine_with_n_rows(12);
    // Rows 1, 3, 8 moved down by 1 -> should become 2, 4, 9
    assert!(e.move_rows_relative(&[1, 3, 8], 1).is_ok());
    assert_eq!(e.get_name(2), "seq1");
    assert_eq!(e.get_name(4), "seq3");
    assert_eq!(e.get_name(9), "seq8");
    assert_eq!(e.get_name(1), "seq2"); // shifted up
    assert_eq!(e.get_name(3), "seq4"); // shifted up
    assert_eq!(e.get_name(8), "seq9"); // shifted up

    // Undo restores
    assert_eq!(e.undo_depth(), 1);
    assert!(e.undo().unwrap().changed);
    assert_eq!(e.get_name(1), "seq1");
    assert_eq!(e.get_name(3), "seq3");
    assert_eq!(e.get_name(8), "seq8");
}

#[test]
fn move_rows_relative_preserves_spacing_up() {
    let mut e = engine_with_n_rows(12);
    // Rows 2, 4, 9 moved up by 1 -> should become 1, 3, 8
    assert!(e.move_rows_relative(&[2, 4, 9], -1).is_ok());
    assert_eq!(e.get_name(1), "seq2");
    assert_eq!(e.get_name(3), "seq4");
    assert_eq!(e.get_name(8), "seq9");
    assert_eq!(e.get_name(2), "seq1");
    assert_eq!(e.get_name(4), "seq3");
    assert_eq!(e.get_name(9), "seq8");
}

#[test]
fn move_rows_relative_joined_block_down() {
    let mut e = engine_with_n_rows(6);
    // Rows 1, 2, 3 moved down by 1 -> should become 2, 3, 4 as a solid unit
    assert!(e.move_rows_relative(&[1, 2, 3], 1).is_ok());
    assert_eq!(e.get_name(0), "seq0");
    assert_eq!(e.get_name(1), "seq4"); // jumped above the block
    assert_eq!(e.get_name(2), "seq1");
    assert_eq!(e.get_name(3), "seq2");
    assert_eq!(e.get_name(4), "seq3");
    assert_eq!(e.get_name(5), "seq5");

    assert_eq!(e.undo_depth(), 1);
    assert!(e.undo().unwrap().changed);
    assert_eq!(e.get_name(1), "seq1");
    assert_eq!(e.get_name(2), "seq2");
    assert_eq!(e.get_name(3), "seq3");
    assert_eq!(e.get_name(4), "seq4");
}

#[test]
fn move_rows_relative_joined_block_up() {
    let mut e = engine_with_n_rows(6);
    // Rows 2, 3, 4 moved up by 1 -> should become 1, 2, 3 as a solid unit
    assert!(e.move_rows_relative(&[2, 3, 4], -1).is_ok());
    assert_eq!(e.get_name(0), "seq0");
    assert_eq!(e.get_name(1), "seq2");
    assert_eq!(e.get_name(2), "seq3");
    assert_eq!(e.get_name(3), "seq4");
    assert_eq!(e.get_name(4), "seq1"); // jumped below the block
    assert_eq!(e.get_name(5), "seq5");
}

#[test]
fn move_rows_relative_boundary_pinned_block_does_not_scramble() {
    let mut e = engine_with_n_rows(6);
    // Boundary block at top [0, 1] moving up is a complete no-op: rows 0 and 1 must NOT swap!
    assert!(e.move_rows_relative(&[0, 1], -1).is_ok());
    assert_eq!(e.undo_depth(), 0);
    assert_eq!(e.get_name(0), "seq0");
    assert_eq!(e.get_name(1), "seq1");

    // Mixed: [0, 1] pinned at top, [3, 4] can move up to [2, 3]
    assert!(e.move_rows_relative(&[0, 1, 3, 4], -1).is_ok());
    assert_eq!(e.undo_depth(), 1);
    assert_eq!(e.get_name(0), "seq0");
    assert_eq!(e.get_name(1), "seq1");
    assert_eq!(e.get_name(2), "seq3");
    assert_eq!(e.get_name(3), "seq4");
    assert_eq!(e.get_name(4), "seq2"); // jumped below [3, 4]
    assert_eq!(e.get_name(5), "seq5");
}

#[test]
fn move_rows_grouped_to_target_index() {
    let mut e = engine_with_n_rows(12);
    // Rows 4, 5, 10 moved and grouped starting at target row 6 -> become rows 6, 7, 8
    assert!(e.move_rows_grouped(&[4, 5, 10], 6).is_ok());
    assert_eq!(e.get_name(6), "seq4");
    assert_eq!(e.get_name(7), "seq5");
    assert_eq!(e.get_name(8), "seq10");

    // Unselected rows around the group maintain relative order:
    // Original unselected: 0, 1, 2, 3, 6, 7, 8, 9, 11
    assert_eq!(e.get_name(0), "seq0");
    assert_eq!(e.get_name(1), "seq1");
    assert_eq!(e.get_name(2), "seq2");
    assert_eq!(e.get_name(3), "seq3");
    assert_eq!(e.get_name(4), "seq6");
    assert_eq!(e.get_name(5), "seq7");
    assert_eq!(e.get_name(9), "seq8");
    assert_eq!(e.get_name(10), "seq9");
    assert_eq!(e.get_name(11), "seq11");

    // 1 atomic undo restores everything
    assert_eq!(e.undo_depth(), 1);
    assert!(e.undo().unwrap().changed);
    assert_eq!(e.get_name(4), "seq4");
    assert_eq!(e.get_name(5), "seq5");
    assert_eq!(e.get_name(10), "seq10");
}

#[test]
fn move_rows_to_top_groups_arbitrary_selection_at_top() {
    let mut e = engine_with_n_rows(6);
    // Rows 2 and 4 moved to top
    assert!(e.move_rows_to_top(&[2, 4]).is_ok());
    assert_eq!(e.get_name(0), "seq2");
    assert_eq!(e.get_name(1), "seq4");
    assert_eq!(e.get_name(2), "seq0");
    assert_eq!(e.get_name(3), "seq1");
    assert_eq!(e.get_name(4), "seq3");
    assert_eq!(e.get_name(5), "seq5");

    assert_eq!(e.undo_depth(), 1);
    assert!(e.undo().unwrap().changed);
    assert_eq!(e.get_name(0), "seq0");
    assert_eq!(e.get_name(2), "seq2");
    assert_eq!(e.get_name(4), "seq4");
}

#[test]
fn move_rows_to_bottom_groups_arbitrary_selection_at_bottom() {
    let mut e = engine_with_n_rows(6);
    // Rows 1 and 3 moved to bottom
    assert!(e.move_rows_to_bottom(&[1, 3]).is_ok());
    assert_eq!(e.get_name(0), "seq0");
    assert_eq!(e.get_name(1), "seq2");
    assert_eq!(e.get_name(2), "seq4");
    assert_eq!(e.get_name(3), "seq5");
    assert_eq!(e.get_name(4), "seq1");
    assert_eq!(e.get_name(5), "seq3");

    assert_eq!(e.undo_depth(), 1);
    assert!(e.undo().unwrap().changed);
    assert_eq!(e.get_name(1), "seq1");
    assert_eq!(e.get_name(3), "seq3");
}

#[test]
fn move_rows_relative_with_isize_min_does_not_panic_and_pins_to_top() {
    let mut e = engine_with_n_rows(6);
    // Rows 2 and 4 moved with delta = isize::MIN should shift all the way to top without panicking
    assert!(e.move_rows_relative(&[2, 4], isize::MIN).is_ok());
    assert_eq!(e.get_name(0), "seq2");
    assert_eq!(e.get_name(1), "seq4");
    assert_eq!(e.get_name(2), "seq0");
    assert_eq!(e.get_name(3), "seq1");
    assert_eq!(e.get_name(4), "seq3");
    assert_eq!(e.get_name(5), "seq5");

    assert_eq!(e.undo_depth(), 1);
    assert!(e.undo().unwrap().changed);
    assert_eq!(e.get_name(0), "seq0");
    assert_eq!(e.get_name(2), "seq2");
    assert_eq!(e.get_name(4), "seq4");
}

#[test]
fn move_rows_relative_with_isize_max_does_not_hang_and_pins_to_bottom() {
    let mut e = engine_with_n_rows(6);
    // Rows 1 and 3 moved with delta = isize::MAX should shift all the way to bottom without hanging
    assert!(e.move_rows_relative(&[1, 3], isize::MAX).is_ok());
    assert_eq!(e.get_name(0), "seq0");
    assert_eq!(e.get_name(1), "seq2");
    assert_eq!(e.get_name(2), "seq4");
    assert_eq!(e.get_name(3), "seq5");
    assert_eq!(e.get_name(4), "seq1");
    assert_eq!(e.get_name(5), "seq3");

    assert_eq!(e.undo_depth(), 1);
    assert!(e.undo().unwrap().changed);
    assert_eq!(e.get_name(1), "seq1");
    assert_eq!(e.get_name(3), "seq3");
}

#[test]
fn move_rows_relative_mixed_boundary_up_and_down() {
    let mut e = engine_with_n_rows(6);
    // [0, 3] moved up by 1: row 0 remains at 0, row 3 moves to 2 (swaps with 2)
    assert!(e.move_rows_relative(&[0, 3], -1).is_ok());
    assert_eq!(e.get_name(0), "seq0");
    assert_eq!(e.get_name(1), "seq1");
    assert_eq!(e.get_name(2), "seq3");
    assert_eq!(e.get_name(3), "seq2");
    assert_eq!(e.get_name(4), "seq4");
    assert_eq!(e.get_name(5), "seq5");

    // [1, 5] moved down by 1: row 5 remains at 5, row 1 moves to 2 (swaps with 2 which is seq3)
    assert!(e.move_rows_relative(&[1, 5], 1).is_ok());
    assert_eq!(e.get_name(0), "seq0");
    assert_eq!(e.get_name(1), "seq3");
    assert_eq!(e.get_name(2), "seq1");
    assert_eq!(e.get_name(3), "seq2");
    assert_eq!(e.get_name(4), "seq4");
    assert_eq!(e.get_name(5), "seq5");
}

#[test]
fn move_rows_relative_large_selection_and_delta_executes_efficiently() {
    let n = 10_000;
    let mut e = engine_with_n_rows(n);
    // Select first 5,000 rows, move down by 2,500
    let selected: Vec<usize> = (0..5000).collect();
    assert!(e.move_rows_relative(&selected, 2500).is_ok());
    // Rows 0..2500 are now unselected (originally 5000..7500)
    assert_eq!(e.get_name(0), "seq5000");
    assert_eq!(e.get_name(2499), "seq7499");
    // Rows 2500..7500 are selected (originally 0..5000)
    assert_eq!(e.get_name(2500), "seq0");
    assert_eq!(e.get_name(7499), "seq4999");
    // Rows 7500..10000 remain unselected (originally 7500..10000)
    assert_eq!(e.get_name(7500), "seq7500");
    assert_eq!(e.get_name(9999), "seq9999");

    // Move back up by 2500
    let new_selected: Vec<usize> = (2500..7500).collect();
    assert!(e.move_rows_relative(&new_selected, -2500).is_ok());
    assert_eq!(e.get_name(0), "seq0");
    assert_eq!(e.get_name(4999), "seq4999");
    assert_eq!(e.get_name(5000), "seq5000");
}

#[test]
fn delete_rows_removes_single_and_disjoint_rows_and_updates_width() {
    let mut e = MsaEngine::new();
    e.load_fasta(
        ">seq0\nAAAAAAAAAA\n>seq1\nCCCCCCCCCC\n>seq2\nGGGGGGGGGG\n>seq3\nTTTTTTTTTT\n>seq4\nNNNNNNNNNN",
    )
    .unwrap();
    assert_eq!(e.get_sequence_count(), 5);
    assert_eq!(e.get_alignment_width(), 10);
    assert_eq!(e.undo_depth(), 0);

    // Delete single row: row 1 ("seq1")
    e.delete_rows(&[1]).unwrap();
    assert_eq!(e.get_sequence_count(), 4);
    assert_eq!(e.get_name(0), "seq0");
    assert_eq!(e.get_name(1), "seq2");
    assert_eq!(e.get_name(2), "seq3");
    assert_eq!(e.get_name(3), "seq4");
    assert_eq!(e.get_base(1, 0), b'G');
    assert_eq!(e.undo_depth(), 1);

    // Delete disjoint rows: row 0 ("seq0") and row 2 ("seq3") of current matrix
    e.delete_rows(&[0, 2]).unwrap();
    assert_eq!(e.get_sequence_count(), 2);
    assert_eq!(e.get_name(0), "seq2");
    assert_eq!(e.get_name(1), "seq4");
    assert_eq!(e.undo_depth(), 2);

    // Undo second deletion restores 4 rows
    assert!(e.undo().unwrap().changed);
    assert_eq!(e.get_sequence_count(), 4);
    assert_eq!(e.get_name(0), "seq0");
    assert_eq!(e.get_name(1), "seq2");
    assert_eq!(e.get_name(2), "seq3");
    assert_eq!(e.get_name(3), "seq4");

    // Undo first deletion restores all 5 rows
    assert!(e.undo().unwrap().changed);
    assert_eq!(e.get_sequence_count(), 5);
    assert_eq!(e.get_name(1), "seq1");
    assert_eq!(e.get_base(1, 0), b'C');
    assert_eq!(e.undo_depth(), 0);
}

#[test]
fn delete_rows_allows_deleting_all_rows_and_restoring_via_undo() {
    let mut e = engine_with_sample();
    assert_eq!(e.get_sequence_count(), 3);
    assert_eq!(e.get_alignment_width(), 8);

    // Delete all 3 rows
    e.delete_rows(&[0, 1, 2]).unwrap();
    assert_eq!(e.get_sequence_count(), 0);
    assert_eq!(e.get_alignment_width(), 0);
    assert_eq!(e.undo_depth(), 1);

    // Verify all getters on empty matrix are safe
    assert_eq!(e.get_name(0), "");
    assert_eq!(e.get_base(0, 0), 0);
    assert_eq!(e.get_row_length(0), 0);
    assert_eq!(crate::io::export_fasta_bytes(&e, true).len(), 0);
    assert_eq!(crate::io::export_fasta_bytes(&e, false).len(), 0);

    let mut out = [0u8; 16];
    assert_eq!(e.update_viewport_into(0, 5, 0, 10, &mut out), 0);

    // Restore via undo
    assert!(e.undo().unwrap().changed);
    assert_eq!(e.get_sequence_count(), 3);
    assert_eq!(e.get_alignment_width(), 8);
    assert_eq!(e.get_name(0), "seq1 first record");
    assert_eq!(e.get_name(1), "seq2");
    assert_eq!(e.get_name(2), "seq3 third record");
    assert_eq!(e.get_base(0, 0), b'A');
    assert_eq!(e.undo_depth(), 0);
    assert_eq!(e.redo_depth(), 1);

    // Reapply via redo
    assert!(e.redo().unwrap().changed);
    assert_eq!(e.get_sequence_count(), 0);
    assert_eq!(e.get_alignment_width(), 0);
    assert_eq!(e.undo_depth(), 1);
    assert_eq!(e.redo_depth(), 0);
}

#[test]
fn delete_rows_out_of_range_or_empty_is_noop_without_undo_entry() {
    let mut e = engine_with_sample();
    assert_eq!(e.get_sequence_count(), 3);
    assert_eq!(e.undo_depth(), 0);

    // Empty list
    e.delete_rows(&[]).unwrap();
    assert_eq!(e.get_sequence_count(), 3);
    assert_eq!(e.undo_depth(), 0);

    // Out-of-bounds indices
    e.delete_rows(&[10, 20, 100]).unwrap();
    assert_eq!(e.get_sequence_count(), 3);
    assert_eq!(e.undo_depth(), 0);

    // Empty engine
    let mut empty_e = MsaEngine::new();
    empty_e.delete_rows(&[0, 1]).unwrap();
    assert_eq!(empty_e.get_sequence_count(), 0);
    assert_eq!(empty_e.undo_depth(), 0);

    // Duplicated indices only delete target once
    e.delete_rows(&[0, 0, 0, 100]).unwrap();
    assert_eq!(e.get_sequence_count(), 2);
    assert_eq!(e.get_name(0), "seq2");
    assert_eq!(e.undo_depth(), 1);
}

#[test]
fn delete_rows_recomputes_ragged_alignment_width() {
    let mut e = MsaEngine::new();
    // 4 sequences of differing lengths: 20, 15, 10, 5
    e.load_fasta(">w20\nAAAAAAAAAAAAAAAAAAAA\n>w15\nCCCCCCCCCCCCCCC\n>w10\nGGGGGGGGGG\n>w5\nTTTTT")
        .unwrap();
    assert_eq!(e.get_sequence_count(), 4);
    assert_eq!(e.get_alignment_width(), 20);

    // Delete row 0 (length 20) -> alignment width reduces to 15
    e.delete_rows(&[0]).unwrap();
    assert_eq!(e.get_sequence_count(), 3);
    assert_eq!(e.get_alignment_width(), 15);

    // Delete row 0 of remaining (length 15) -> alignment width reduces to 10
    e.delete_rows(&[0]).unwrap();
    assert_eq!(e.get_sequence_count(), 2);
    assert_eq!(e.get_alignment_width(), 10);

    // Delete row 1 (length 5) -> alignment width remains 10 (length of row 0)
    e.delete_rows(&[1]).unwrap();
    assert_eq!(e.get_sequence_count(), 1);
    assert_eq!(e.get_alignment_width(), 10);

    // Undo: width restored to 10, then 15, then 20
    assert!(e.undo().unwrap().changed);
    assert_eq!(e.get_alignment_width(), 10);
    assert!(e.undo().unwrap().changed);
    assert_eq!(e.get_alignment_width(), 15);
    assert!(e.undo().unwrap().changed);
    assert_eq!(e.get_alignment_width(), 20);
}

#[test]
fn private_edit_errors_map_to_stable_categories() {
    assert_eq!(
        EditError::from(MutateError::NewBaseNotIupac { base: b'X' }),
        EditError::MutateNotIupac
    );
    assert_eq!(
        EditError::from(MutateError::TargetNotIupac {
            row: 2,
            col: 5,
            base: b' ',
        }),
        EditError::MutateNotIupac
    );
    assert_eq!(
        EditError::from(DeleteError::TargetNotGap {
            row: 0,
            col: 3,
            base: b'A',
        }),
        EditError::DeleteNotGap
    );
    assert_eq!(
        EditError::from(MoveError::BlockNotIupac {
            row: 1,
            col: 4,
            base: b'-',
        }),
        EditError::MoveNotIupac
    );
    assert_eq!(
        EditError::from(MoveError::TargetNotGap {
            row: 1,
            col: 6,
            base: b'G',
            direction: MoveDirection::Right,
        }),
        EditError::MoveNoGapTarget
    );
    assert_eq!(
        EditError::from(MoveError::BoundaryReached {
            row: 0,
            col: 0,
            direction: MoveDirection::Left,
        }),
        EditError::MoveNoGapTarget
    );

    let structured = StructuredEngineError::from(DeleteError::TargetNotGap {
        row: 2,
        col: 4,
        base: b'G',
    });
    assert_eq!(structured.code, "DeleteNotGap");
}
