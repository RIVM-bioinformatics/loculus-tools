//! Cell, gap, column, and horizontal block mutations.

use super::MoveDirection;
use super::errors::{DeleteError, MoveError, MutateError};
use crate::MsaEngine;
use crate::alphabets::{is_gap, is_iupac};
use crate::errors::StructuredEngineError;
use crate::history::{
    self, DeleteAtSubsetRecord, DeleteColumnRecord, HorizontalMoveRecord, InsertAtSubsetRecord,
    SubstitutionRecord, UndoCommand,
};

pub(crate) fn mutate_base(
    engine: &mut MsaEngine,
    row_indices: &[usize],
    col_indices: &[usize],
    new_base: u8,
) -> Result<(), StructuredEngineError> {
    // Validate the destination base: it must be an IUPAC nucleotide or '-' (Rule 3).
    if !is_iupac(new_base) && !is_gap(new_base) {
        return Err(MutateError::NewBaseNotIupac { base: new_base }.into());
    }

    if row_indices.is_empty() || col_indices.is_empty() {
        return Ok(());
    }

    // Deduplicate row and column indices while preserving order.
    let mut seen_rows = std::collections::HashSet::new();
    let mut unique_rows = Vec::new();
    for &r in row_indices {
        if seen_rows.insert(r) {
            unique_rows.push(r);
        }
    }

    let mut seen_cols = std::collections::HashSet::new();
    let mut unique_cols = Vec::new();
    for &c in col_indices {
        if seen_cols.insert(c) {
            unique_cols.push(c);
        }
    }

    // Validate: all existing characters at target positions must be IUPAC or '-'.
    // All-or-nothing: if any in-bounds target character is invalid, fail without mutating.
    for &r in &unique_rows {
        if let Some(seq) = engine.nucleotide_sequences.get(r) {
            for &c in &unique_cols {
                if c < seq.len() {
                    let existing = seq[c];
                    if !is_iupac(existing) && !is_gap(existing) {
                        return Err(MutateError::TargetNotIupac {
                            row: r,
                            col: c,
                            base: existing,
                        }
                        .into());
                    }
                }
            }
        }
    }

    // Capture old bases only for positions whose value actually changes.
    let mut positions: Vec<(usize, usize, u8)> = Vec::new();
    for &r in &unique_rows {
        if let Some(seq) = engine.nucleotide_sequences.get(r) {
            for &c in &unique_cols {
                if c < seq.len() && seq[c] != new_base {
                    positions.push((r, c, seq[c]));
                }
            }
        }
    }

    if positions.is_empty() {
        return Ok(());
    }

    for &(r, c, _) in &positions {
        if let Some(seq) = engine.nucleotide_sequences.get_mut(r)
            && c < seq.len()
        {
            seq[c] = new_base;
        }
    }

    history::push_to_undo_stack(
        engine,
        UndoCommand::Substitutions(SubstitutionRecord { positions }),
    );

    Ok(())
}

pub(crate) fn insert_at_subset(
    engine: &mut MsaEngine,
    row_indices: &[usize],
    col_idx: usize,
) -> Result<(), StructuredEngineError> {
    if engine.nucleotide_sequences.is_empty() || row_indices.is_empty() {
        return Ok(());
    }

    let n = engine.nucleotide_sequences.len();
    let mut target_rows: Vec<usize> = row_indices.iter().copied().filter(|&r| r < n).collect();
    target_rows.sort_unstable();
    target_rows.dedup();
    if target_rows.is_empty() {
        return Ok(());
    }

    let previous_alignment_width = engine.alignment_width;
    // Clamp the insertion column to the current alignment width. If `col_idx` is greater than the current width, the gap will be appended to all rows.
    let insertion_col = col_idx.min(previous_alignment_width);
    let mut padded_short_rows = Vec::new();
    let mut target_cursor = 0;

    for (r, seq) in engine.nucleotide_sequences.iter_mut().enumerate() {
        // Pad rows that are shorter than the insertion column before inserting.
        if seq.len() < insertion_col {
            padded_short_rows.push((r, seq.len()));
            seq.resize(insertion_col, b'-');
        }
        if target_rows.get(target_cursor) == Some(&r) {
            seq.insert(insertion_col, b'-');
            target_cursor += 1;
        } else {
            seq.push(b'-'); // Balance unselected rows by appending gap at end
        }
    }
    engine.alignment_width = engine
        .nucleotide_sequences
        .iter()
        .map(Vec::len)
        .max()
        .unwrap_or(0);
    history::push_to_undo_stack(
        engine,
        UndoCommand::InsertAtSubset(InsertAtSubsetRecord {
            target_rows,
            insertion_col,
            padded_short_rows,
            previous_alignment_width,
        }),
    );
    Ok(())
}

pub(crate) fn delete_at_subset(
    engine: &mut MsaEngine,
    row_indices: &[usize],
    col_idx: usize,
) -> Result<(), StructuredEngineError> {
    if row_indices.is_empty() || engine.nucleotide_sequences.is_empty() {
        return Ok(());
    }

    let n = engine.nucleotide_sequences.len();
    let mut seen = vec![false; n];
    let mut target_rows = Vec::new();

    // Validate and collect unique in-bounds rows where `col_idx < seq.len()`.
    for &r in row_indices {
        if r >= n || seen[r] {
            continue;
        }
        seen[r] = true;
        let seq = &engine.nucleotide_sequences[r];
        if col_idx >= seq.len() {
            continue;
        }
        if !is_gap(seq[col_idx]) {
            return Err(DeleteError::TargetNotGap {
                row: r,
                col: col_idx,
                base: seq[col_idx],
            }
            .into());
        }
        target_rows.push(r);
    }

    if target_rows.is_empty() {
        return Ok(());
    }

    for &r in &target_rows {
        let seq = &mut engine.nucleotide_sequences[r];
        seq.remove(col_idx);
        seq.push(b'-'); // Pad at end to keep width unchanged
    }

    history::push_to_undo_stack(
        engine,
        UndoCommand::DeleteAtSubset(DeleteAtSubsetRecord {
            target_rows,
            column_index: col_idx,
        }),
    );
    // Width unchanged
    Ok(())
}

pub(crate) fn delete_column(
    engine: &mut MsaEngine,
    col_idx: usize,
) -> Result<(), StructuredEngineError> {
    // If the matrix is empty or the column is out of range for every row,
    // nothing is removed and the width must not change.
    if engine.nucleotide_sequences.is_empty() || col_idx >= engine.alignment_width {
        return Ok(());
    }
    let prev_alignment_width = engine.alignment_width;
    let mut removed_bases = Vec::with_capacity(engine.nucleotide_sequences.len());
    for seq in engine.nucleotide_sequences.iter_mut() {
        if col_idx < seq.len() {
            removed_bases.push(Some(seq.remove(col_idx)));
        } else {
            removed_bases.push(None);
        }
    }
    engine.alignment_width = engine
        .nucleotide_sequences
        .iter()
        .map(Vec::len)
        .max()
        .unwrap_or(0);
    history::push_to_undo_stack(
        engine,
        UndoCommand::DeleteColumn(DeleteColumnRecord {
            column_index: col_idx,
            removed_bases,
            previous_alignment_width: prev_alignment_width,
        }),
    );
    Ok(())
}

pub(crate) fn move_horizontal(
    engine: &mut MsaEngine,
    row_indices: &[usize],
    col_indices: &[usize],
    direction: MoveDirection,
) -> Result<(), StructuredEngineError> {
    if row_indices.is_empty() || col_indices.is_empty() {
        return Ok(());
    }

    let start = *col_indices.iter().min().unwrap();
    let end = *col_indices.iter().max().unwrap();

    // Deduplicate row indices while preserving order.
    let mut seen_rows = std::collections::HashSet::new();
    let mut unique_rows = Vec::new();
    for &r in row_indices {
        if seen_rows.insert(r) {
            unique_rows.push(r);
        }
    }

    // Filter rows that are in-bounds and long enough to contain the block.
    // Out-of-range rows or shorter rows are safely skipped.
    let target_rows: Vec<usize> = unique_rows
        .into_iter()
        .filter(|&r| {
            if let Some(seq) = engine.nucleotide_sequences.get(r) {
                end < seq.len()
            } else {
                false
            }
        })
        .collect();

    if target_rows.is_empty() {
        return Ok(());
    }

    // Validate all target rows first: all-or-nothing.
    // Pass 1: all selected characters must be IUPAC (not '-').
    for &r in &target_rows {
        let seq = &engine.nucleotide_sequences[r];
        for (offset, &base) in seq[start..=end].iter().enumerate() {
            if !is_iupac(base) {
                return Err(MoveError::BlockNotIupac {
                    row: r,
                    col: start + offset,
                    base,
                }
                .into());
            }
        }
    }

    // Pass 2: destination position in move direction must be a gap.
    for &r in &target_rows {
        let seq = &engine.nucleotide_sequences[r];
        match direction {
            MoveDirection::Left => {
                if start == 0 {
                    return Err(MoveError::BoundaryReached {
                        row: r,
                        col: 0,
                        direction: MoveDirection::Left,
                    }
                    .into());
                }
                if !is_gap(seq[start - 1]) {
                    return Err(MoveError::TargetNotGap {
                        row: r,
                        col: start - 1,
                        base: seq[start - 1],
                        direction: MoveDirection::Left,
                    }
                    .into());
                }
            }
            MoveDirection::Right => {
                if end + 1 >= seq.len() {
                    return Err(MoveError::BoundaryReached {
                        row: r,
                        col: seq.len(),
                        direction: MoveDirection::Right,
                    }
                    .into());
                }
                if !is_gap(seq[end + 1]) {
                    return Err(MoveError::TargetNotGap {
                        row: r,
                        col: end + 1,
                        base: seq[end + 1],
                        direction: MoveDirection::Right,
                    }
                    .into());
                }
            }
        }
    }

    for &r in &target_rows {
        let seq = &mut engine.nucleotide_sequences[r];
        match direction {
            MoveDirection::Left => {
                // Rotate [start-1, end] left by 1: the '-' at start-1 moves to end.
                let gap = seq[start - 1];
                seq.copy_within(start..=end, start - 1);
                seq[end] = gap;
            }
            MoveDirection::Right => {
                // Rotate [start, end+1] right by 1: the '-' at end+1 moves to start.
                let gap = seq[end + 1];
                seq.copy_within(start..=end, start + 1);
                seq[start] = gap;
            }
        }
    }

    history::push_to_undo_stack(
        engine,
        UndoCommand::HorizontalMove(HorizontalMoveRecord {
            rows: target_rows,
            start_col: start,
            end_col: end,
            direction,
        }),
    );

    Ok(())
}
