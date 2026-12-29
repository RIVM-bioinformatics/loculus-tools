//! applying in-place aligned fasta data to the existing multiple sequence alignment matrix

use crate::MsaEngine;
use crate::alphabets::is_iupac;
use crate::errors::{ErrorContext, StructuredEngineError};
use crate::history::{self, ReplacedMatrixRecord, UndoCommand};
use crate::io::parse_fasta_records;

pub(crate) fn apply_aligned_fasta(
    engine: &mut MsaEngine,
    fasta_content: &str,
    expected_revision: Option<usize>,
) -> Result<(), StructuredEngineError> {
    if let Some(expected) = expected_revision
        && expected != engine.revision
    {
        return Err(StructuredEngineError::with_code(
            "StaleRevision",
            format!(
                "Cannot apply alignment: expected revision {expected}, but engine is at revision {}",
                engine.revision
            ),
            None,
        ));
    }

    let (names, sequences) = parse_fasta_records(fasta_content)?;
    if sequences.len() != engine.nucleotide_sequences.len() {
        return Err(StructuredEngineError::with_code(
            "AlignmentMismatch",
            format!(
                "Aligned sequence count ({}) does not match current matrix ({})",
                sequences.len(),
                engine.nucleotide_sequences.len()
            ),
            None,
        ));
    }

    if sequences.is_empty() {
        return Ok(());
    }

    let expected_len = sequences[0].len();
    if sequences.iter().any(|s| s.len() != expected_len) {
        return Err(StructuredEngineError::with_code(
            "AlignmentMismatch",
            "Aligned sequences must all have equal row lengths".to_string(),
            None,
        ));
    }

    if names != engine.names {
        return Err(StructuredEngineError::with_code(
            "AlignmentMismatch",
            "Aligned sequence headers or order do not match current matrix".to_string(),
            None,
        ));
    }

    for (idx, (aligned_seq, current_seq)) in sequences
        .iter()
        .zip(&engine.nucleotide_sequences)
        .enumerate()
    {
        let mut aligned_iter = aligned_seq.iter().copied().filter(|&b| is_iupac(b));
        let mut current_iter = current_seq.iter().copied().filter(|&b| is_iupac(b));
        let is_same = loop {
            match (aligned_iter.next(), current_iter.next()) {
                (Some(a), Some(b)) if a.eq_ignore_ascii_case(&b) => continue,
                (None, None) => break true,
                _ => break false,
            }
        };
        if !is_same {
            return Err(StructuredEngineError::with_code(
                "AlignmentMismatch",
                format!(
                    "Cannot apply alignment: sequence '{}' at index {idx} has modified residue content",
                    engine.names[idx]
                ),
                Some(Box::new(ErrorContext {
                    row: Some(idx),
                    sequence_id: Some(engine.names[idx].clone()),
                    ..ErrorContext::default()
                })),
            ));
        }
    }

    replace_matrix_with_undo(engine, names, sequences);
    Ok(())
}

/// Replace matrix with newly aligned data via pointer swap, capturing a
/// `ReplaceMatrix` undo transaction and clearing cached translation data.
///
/// If `names`, `sequences`, and the resulting `alignment_width` are all
/// byte-for-byte identical to the current matrix state, this is a no-op that
/// leaves history, `revision`, and `aminoacid_sequences` untouched.
pub fn replace_matrix_with_undo(
    engine: &mut MsaEngine,
    names: Vec<String>,
    sequences: Vec<Vec<u8>>,
) {
    let next_alignment_width = sequences.first().map_or(0, Vec::len);
    if engine.alignment_width == next_alignment_width
        && engine.nucleotide_sequences == sequences
        && engine.names == names
    {
        return;
    }
    let prev_alignment_width = engine.alignment_width;
    engine.alignment_width = next_alignment_width;
    let prev_sequences = std::mem::replace(&mut engine.nucleotide_sequences, sequences);
    engine.names = names;
    history::push_to_undo_stack(
        engine,
        UndoCommand::ReplaceMatrix(ReplacedMatrixRecord {
            sequences: prev_sequences,
            previous_alignment_width: prev_alignment_width,
        }),
    );
}
