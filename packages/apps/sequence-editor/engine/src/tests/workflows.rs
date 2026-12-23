//! Cross-module engine workflow tests spanning I/O, mutations, history, viewport, and reset.

use super::helpers::engine_with_sample;

#[test]
fn reset_clears_all_state_and_caches() {
    let mut e = engine_with_sample();
    e.mutate_base(&[0], &[0], b'C').unwrap();
    assert_eq!(e.undo_depth(), 1);
    assert_eq!(e.get_sequence_count(), 3);
    assert_eq!(e.get_alignment_width(), 8);

    let mut out = [0u8; 8];
    e.update_viewport_into(0, 0, 0, 7, &mut out);

    e.reset().unwrap();
    assert_eq!(e.get_sequence_count(), 0);
    assert_eq!(e.get_alignment_width(), 0);
    assert_eq!(e.undo_depth(), 0);
    assert_eq!(e.redo_depth(), 0);
    assert_eq!(e.get_name(0), "");
    assert_eq!(e.get_base(0, 0), 0);
    assert_eq!(e.get_row_length(0), 0);
    assert_eq!(crate::io::export_fasta_bytes(&e, true).len(), 0);
    assert_eq!(crate::io::export_fasta_bytes(&e, false).len(), 0);
}
