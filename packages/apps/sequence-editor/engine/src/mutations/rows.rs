//! Vertical row reordering and row deletion mutations.

use crate::MsaEngine;
use crate::errors::StructuredEngineError;
use crate::history::{self, DeletedRowRecord, RowReorderRecord, UndoCommand};

pub(crate) fn permute_rows_in_place(engine: &mut MsaEngine, order: &[usize]) {
    let n = order.len();
    if n != engine.nucleotide_sequences.len() || n != engine.names.len() {
        return;
    }
    let mut visited = vec![false; n];
    for start in 0..n {
        if visited[start] || order[start] == start {
            visited[start] = true;
            continue;
        }
        let mut curr = start;
        loop {
            visited[curr] = true;
            let next = order[curr];
            if visited[next] {
                break;
            }
            engine.nucleotide_sequences.swap(curr, next);
            engine.names.swap(curr, next);
            curr = next;
        }
    }
}

fn apply_row_reorder(engine: &mut MsaEngine, order: &[usize]) {
    let mut inverse_order = vec![0usize; order.len()];
    for (i, &src) in order.iter().enumerate() {
        inverse_order[src] = i;
    }
    permute_rows_in_place(engine, order);
    history::push_to_undo_stack(
        engine,
        UndoCommand::RowReorder(RowReorderRecord { inverse_order }),
    );
}

pub(crate) fn move_rows_relative(
    engine: &mut MsaEngine,
    row_indices: &[usize],
    delta: isize,
) -> Result<(), StructuredEngineError> {
    if row_indices.is_empty() || delta == 0 || engine.nucleotide_sequences.len() < 2 {
        return Ok(());
    }

    let n = engine.nucleotide_sequences.len();
    let mut indices: Vec<usize> = row_indices.iter().copied().filter(|&r| r < n).collect();
    indices.sort_unstable();
    indices.dedup();

    let k = indices.len();
    if k == 0 || k == n {
        return Ok(());
    }

    let steps = delta.unsigned_abs();
    let new_positions: Vec<usize> = if delta > 0 {
        let max_base = n - k;
        indices
            .iter()
            .enumerate()
            .map(|(i, &r)| (r.saturating_add(steps)).min(max_base + i))
            .collect()
    } else {
        indices
            .iter()
            .enumerate()
            .map(|(i, &r)| (r.saturating_sub(steps)).max(i))
            .collect()
    };

    if new_positions == indices {
        return Ok(());
    }

    let mut is_selected_dest = vec![false; n];
    for &p in &new_positions {
        is_selected_dest[p] = true;
    }

    let mut is_selected_orig = vec![false; n];
    for &r in &indices {
        is_selected_orig[r] = true;
    }

    let mut selected_iter = indices.iter().copied();
    let mut unselected_iter = (0..n).filter(|&r| !is_selected_orig[r]);

    let mut order = Vec::with_capacity(n);
    for &selected in &is_selected_dest {
        if selected {
            order.push(selected_iter.next().unwrap());
        } else {
            order.push(unselected_iter.next().unwrap());
        }
    }

    apply_row_reorder(engine, &order);

    Ok(())
}

pub(crate) fn move_rows_grouped(
    engine: &mut MsaEngine,
    row_indices: &[usize],
    target_row: usize,
) -> Result<(), StructuredEngineError> {
    if row_indices.is_empty() || engine.nucleotide_sequences.len() < 2 {
        return Ok(());
    }

    let n = engine.nucleotide_sequences.len();
    let mut selected: Vec<usize> = row_indices.iter().copied().filter(|&r| r < n).collect();
    selected.sort_unstable();
    selected.dedup();

    let k = selected.len();
    if k == 0 || k == n {
        return Ok(());
    }

    let mut unselected = Vec::with_capacity(n - k);
    let mut sel_iter = selected.iter().copied().peekable();
    for r in 0..n {
        if sel_iter.peek() == Some(&r) {
            sel_iter.next();
        } else {
            unselected.push(r);
        }
    }

    let start_pos = target_row.min(n - k);
    let mut new_order = Vec::with_capacity(n);
    new_order.extend_from_slice(&unselected[..start_pos]);
    new_order.extend_from_slice(&selected);
    new_order.extend_from_slice(&unselected[start_pos..]);

    let has_changed = new_order.iter().enumerate().any(|(i, &orig)| i != orig);
    if !has_changed {
        return Ok(());
    }

    apply_row_reorder(engine, &new_order);

    Ok(())
}

pub(crate) fn move_rows_to_top(
    engine: &mut MsaEngine,
    row_indices: &[usize],
) -> Result<(), StructuredEngineError> {
    move_rows_grouped(engine, row_indices, 0)
}

pub(crate) fn move_rows_to_bottom(
    engine: &mut MsaEngine,
    row_indices: &[usize],
) -> Result<(), StructuredEngineError> {
    let last_pos = engine.nucleotide_sequences.len().saturating_sub(1);
    move_rows_grouped(engine, row_indices, last_pos)
}

pub(crate) fn move_rows_up(
    engine: &mut MsaEngine,
    row_indices: &[usize],
) -> Result<(), StructuredEngineError> {
    move_rows_relative(engine, row_indices, -1)
}

pub(crate) fn move_rows_down(
    engine: &mut MsaEngine,
    row_indices: &[usize],
) -> Result<(), StructuredEngineError> {
    move_rows_relative(engine, row_indices, 1)
}

pub(crate) fn delete_rows(
    engine: &mut MsaEngine,
    row_indices: &[usize],
) -> Result<(), StructuredEngineError> {
    if row_indices.is_empty() || engine.nucleotide_sequences.is_empty() {
        return Ok(());
    }

    let n = engine.nucleotide_sequences.len();
    let mut to_delete = vec![false; n];
    let mut delete_count = 0;
    for &r in row_indices {
        if r < n && !to_delete[r] {
            to_delete[r] = true;
            delete_count += 1;
        }
    }

    if delete_count == 0 {
        return Ok(());
    }

    let prev_alignment_width = engine.alignment_width;
    let mut deleted_row_indices = Vec::with_capacity(delete_count);
    let mut deleted_names = Vec::with_capacity(delete_count);
    let mut deleted_sequences = Vec::with_capacity(delete_count);
    let mut kept_sequences = Vec::with_capacity(n - delete_count);
    let mut kept_names = Vec::with_capacity(n - delete_count);

    for (row_index, (sequence, name)) in engine
        .nucleotide_sequences
        .drain(..)
        .zip(engine.names.drain(..))
        .enumerate()
    {
        if to_delete[row_index] {
            deleted_row_indices.push(row_index);
            deleted_names.push(name);
            deleted_sequences.push(sequence);
        } else {
            kept_sequences.push(sequence);
            kept_names.push(name);
        }
    }

    engine.nucleotide_sequences = kept_sequences;
    engine.names = kept_names;
    engine.alignment_width = engine
        .nucleotide_sequences
        .iter()
        .map(Vec::len)
        .max()
        .unwrap_or(0);

    history::push_to_undo_stack(
        engine,
        UndoCommand::DeletedRow(DeletedRowRecord {
            row_indices: deleted_row_indices,
            names: deleted_names,
            sequences: deleted_sequences,
            previous_alignment_width: prev_alignment_width,
        }),
    );

    Ok(())
}
