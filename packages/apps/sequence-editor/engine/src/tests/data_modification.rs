//! Tests for the `DataModificationResult` contract returned by data-modifying engine calls.

use crate::{DataModificationResult, MsaEngine};

fn loaded_engine() -> MsaEngine {
    let mut e = MsaEngine::new();
    e.load_fasta(">seq1\nATGC\n>seq2\nATGC").unwrap();
    e
}

#[test]
fn applied_mutation_reports_changed_and_current_revision() {
    let mut e = loaded_engine();
    let before = e.get_revision();

    let result = e.mutate_base(&[0], &[0], b'T').unwrap();

    assert!(result.changed);
    assert_eq!(result.revision, e.get_revision());
    assert_ne!(result.revision, before);
}

#[test]
fn noop_mutation_reports_unchanged_and_keeps_revision() {
    let mut e = loaded_engine();
    let before = e.get_revision();

    let result = e.mutate_base(&[0], &[0], b'A').unwrap();

    assert_eq!(
        result,
        DataModificationResult {
            changed: false,
            revision: before,
        }
    );
}

#[test]
fn undo_and_redo_on_empty_stacks_report_unchanged() {
    let mut e = loaded_engine();
    let before = e.get_revision();

    assert!(!e.undo().unwrap().changed);
    assert!(!e.redo().unwrap().changed);
    assert_eq!(e.get_revision(), before);
}

#[test]
fn undo_and_redo_applied_report_changed_and_updated_revision() {
    let mut e = loaded_engine();
    e.mutate_base(&[0], &[0], b'T').unwrap();

    let undo_result = e.undo().unwrap();
    assert!(undo_result.changed);
    assert_eq!(undo_result.revision, e.get_revision());

    let redo_result = e.redo().unwrap();
    assert!(redo_result.changed);
    assert_eq!(redo_result.revision, e.get_revision());
}

#[test]
fn reset_always_reports_changed() {
    let mut e = MsaEngine::new();
    let result = e.reset().unwrap();

    assert!(result.changed);
    assert_eq!(result.revision, e.get_revision());
}

#[test]
fn load_fasta_reports_changed_for_non_empty_and_unchanged_for_empty() {
    let mut e = MsaEngine::new();
    let empty_result = e.load_fasta("   \n\t ").unwrap();
    assert!(!empty_result.changed);
    assert_eq!(empty_result.revision, e.get_revision());

    let loaded_result = e.load_fasta(">seq1\nATGC").unwrap();
    assert!(loaded_result.changed);
    assert_eq!(loaded_result.revision, e.get_revision());
}

#[test]
fn serializes_with_camel_case_wire_fields() {
    let result = DataModificationResult {
        changed: true,
        revision: 7,
    };

    assert_eq!(
        serde_json::to_value(result).unwrap(),
        serde_json::json!({ "changed": true, "revision": 7 })
    );
}
