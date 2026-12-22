pub(crate) mod enums;
pub(crate) mod structs;

pub use enums::UndoCommand;
pub use structs::{
    DeleteAtSubsetRecord, DeleteColumnRecord, DeletedRowRecord, HorizontalMoveRecord,
    InsertAtSubsetRecord, PrependedSequencesRecord, ReplacedMatrixRecord, RowReorderRecord,
    SubstitutionRecord,
};

use crate::MoveDirection;
pub use crate::MsaEngine;

impl UndoCommand {
    pub fn estimated_byte_size(&self) -> usize {
        let base = std::mem::size_of::<Self>();
        let heap = match self {
            Self::Substitutions(SubstitutionRecord { positions }) => {
                positions.capacity() * std::mem::size_of::<(usize, usize, u8)>()
            }
            Self::PrependedSequences(PrependedSequencesRecord {
                names, sequences, ..
            }) => {
                names.capacity() * std::mem::size_of::<String>()
                    + names.iter().map(String::capacity).sum::<usize>()
                    + sequences.capacity() * std::mem::size_of::<Vec<u8>>()
                    + sequences.iter().map(Vec::capacity).sum::<usize>()
            }
            Self::InsertAtSubset(InsertAtSubsetRecord {
                target_rows,
                padded_short_rows,
                ..
            }) => {
                target_rows.capacity() * std::mem::size_of::<usize>()
                    + padded_short_rows.capacity() * std::mem::size_of::<(usize, usize)>()
            }
            Self::DeleteAtSubset(DeleteAtSubsetRecord { target_rows, .. }) => {
                target_rows.capacity() * std::mem::size_of::<usize>()
            }
            Self::DeleteColumn(DeleteColumnRecord { removed_bases, .. }) => {
                removed_bases.capacity() * std::mem::size_of::<Option<u8>>()
            }
            Self::DeletedRow(DeletedRowRecord {
                row_indices,
                names,
                sequences,
                ..
            }) => {
                row_indices.capacity() * std::mem::size_of::<usize>()
                    + names.capacity() * std::mem::size_of::<String>()
                    + names.iter().map(String::capacity).sum::<usize>()
                    + sequences.capacity() * std::mem::size_of::<Vec<u8>>()
                    + sequences.iter().map(Vec::capacity).sum::<usize>()
            }
            Self::HorizontalMove(HorizontalMoveRecord { rows, .. }) => {
                rows.capacity() * std::mem::size_of::<usize>()
            }
            Self::RowReorder(RowReorderRecord { inverse_order }) => {
                inverse_order.capacity() * std::mem::size_of::<usize>()
            }
            Self::ReplaceMatrix(ReplacedMatrixRecord { sequences, .. }) => {
                sequences.capacity() * std::mem::size_of::<Vec<u8>>()
                    + sequences.iter().map(Vec::capacity).sum::<usize>()
            }
        };
        base.saturating_add(heap)
    }

    // Recompute the total history bytes for the given engine by summing the estimated byte sizes of all undo and redo commands.
    pub fn recompute_history_bytes(engine: &mut MsaEngine) {
        engine.history_bytes = engine
            .undo_stack
            .iter()
            .chain(engine.redo_stack.iter())
            .map(UndoCommand::estimated_byte_size)
            .sum();
    }
}

// Push an undo command to the bounded undo stack, evicting old commands if necessary.
pub(crate) fn push_to_undo_bounded(engine: &mut MsaEngine, cmd: UndoCommand) {
    let cmd_bytes = cmd.estimated_byte_size();
    if engine.max_undo_depth == 0 || cmd_bytes > engine.max_history_bytes {
        engine.undo_stack.clear();
        UndoCommand::recompute_history_bytes(engine);
        return;
    }
    UndoCommand::recompute_history_bytes(engine);
    while !engine.undo_stack.is_empty()
        && (engine.undo_stack.len() >= engine.max_undo_depth
            || engine.history_bytes.saturating_add(cmd_bytes) > engine.max_history_bytes)
    {
        if let Some(evicted) = engine.undo_stack.pop_front() {
            engine.history_bytes = engine
                .history_bytes
                .saturating_sub(evicted.estimated_byte_size());
        }
    }
    while !engine.redo_stack.is_empty()
        && engine.history_bytes.saturating_add(cmd_bytes) > engine.max_history_bytes
    {
        if let Some(evicted) = engine.redo_stack.pop_front() {
            engine.history_bytes = engine
                .history_bytes
                .saturating_sub(evicted.estimated_byte_size());
        }
    }

    engine.undo_stack.push_back(cmd);
    UndoCommand::recompute_history_bytes(engine);
}

pub(crate) fn push_to_redo_bounded(engine: &mut MsaEngine, cmd: UndoCommand) {
    let cmd_bytes = cmd.estimated_byte_size();
    if cmd_bytes > engine.max_history_bytes {
        engine.redo_stack.clear();
        UndoCommand::recompute_history_bytes(engine);
        return;
    }
    engine.redo_stack.push_back(cmd);
    UndoCommand::recompute_history_bytes(engine);
    while engine.history_bytes > engine.max_history_bytes {
        if let Some(evicted) = engine.undo_stack.pop_front() {
            engine.history_bytes = engine
                .history_bytes
                .saturating_sub(evicted.estimated_byte_size());
        } else if !engine.redo_stack.is_empty() {
            let evicted = engine.redo_stack.pop_front().unwrap();
            engine.history_bytes = engine
                .history_bytes
                .saturating_sub(evicted.estimated_byte_size());
        } else {
            break;
        }
    }
    UndoCommand::recompute_history_bytes(engine);
}

// Record a new undoable command, clearing the redo stack/branch
pub(crate) fn push_to_undo_stack(engine: &mut MsaEngine, cmd: UndoCommand) {
    engine.redo_stack.clear();
    push_to_undo_bounded(engine, cmd);
    engine.revision = engine.revision.wrapping_add(1);
    engine.aminoacid_sequences.clear();
    engine.codon_overlay.clear();
}

pub(crate) fn apply_undo_action(engine: &mut MsaEngine) -> bool {
    let cmd = match engine.undo_stack.pop_back() {
        Some(c) => c,
        None => return false,
    };
    let redo_cmd = match cmd {
        UndoCommand::Substitutions(SubstitutionRecord { mut positions }) => {
            let mut write_idx = 0;
            for read_idx in 0..positions.len() {
                let (row, col, target_base) = positions[read_idx];
                if let Some(seq) = engine.nucleotide_sequences.get_mut(row)
                    && let Some(base) = seq.get_mut(col)
                {
                    let prev_base = *base;
                    *base = target_base;
                    positions[write_idx] = (row, col, prev_base);
                    write_idx += 1;
                }
            }
            positions.truncate(write_idx);
            if positions.is_empty() {
                UndoCommand::recompute_history_bytes(engine);
                return false;
            }
            UndoCommand::Substitutions(SubstitutionRecord { positions })
        }
        UndoCommand::PrependedSequences(PrependedSequencesRecord {
            count,
            previous_alignment_width,
            ..
        }) => {
            let actual_count = count.min(engine.nucleotide_sequences.len());
            if actual_count == 0 {
                UndoCommand::recompute_history_bytes(engine);
                return false;
            }
            let drained_sequences = engine.nucleotide_sequences.drain(..actual_count).collect();
            let drained_names = engine.names.drain(..actual_count).collect();
            let redo_prev_width = engine.alignment_width;
            engine.alignment_width = previous_alignment_width;
            engine.viewport_buffer.clear();
            UndoCommand::PrependedSequences(PrependedSequencesRecord {
                count: actual_count,
                names: drained_names,
                sequences: drained_sequences,
                previous_alignment_width: redo_prev_width,
            })
        }
        UndoCommand::InsertAtSubset(InsertAtSubsetRecord {
            target_rows,
            insertion_col,
            padded_short_rows,
            previous_alignment_width,
        }) => {
            let mut target_cursor = 0;
            for (r, seq) in engine.nucleotide_sequences.iter_mut().enumerate() {
                if target_rows.get(target_cursor) == Some(&r) {
                    if insertion_col < seq.len() {
                        seq.remove(insertion_col);
                    }
                    target_cursor += 1;
                } else {
                    seq.pop();
                }
            }
            for &(r, original_len) in &padded_short_rows {
                if let Some(seq) = engine.nucleotide_sequences.get_mut(r) {
                    seq.truncate(original_len);
                }
            }
            engine.alignment_width = previous_alignment_width;
            UndoCommand::InsertAtSubset(InsertAtSubsetRecord {
                target_rows,
                insertion_col,
                padded_short_rows,
                previous_alignment_width,
            })
        }
        UndoCommand::DeleteAtSubset(DeleteAtSubsetRecord {
            target_rows,
            column_index,
        }) => {
            for &r in &target_rows {
                if let Some(seq) = engine.nucleotide_sequences.get_mut(r)
                    && column_index < seq.len()
                {
                    seq.pop();
                    seq.insert(column_index, b'-');
                }
            }
            UndoCommand::DeleteAtSubset(DeleteAtSubsetRecord {
                target_rows,
                column_index,
            })
        }
        UndoCommand::DeleteColumn(DeleteColumnRecord {
            column_index,
            removed_bases,
            previous_alignment_width,
        }) => {
            for (seq, &base) in engine.nucleotide_sequences.iter_mut().zip(&removed_bases) {
                if let Some(base) = base {
                    let insert_at = column_index.min(seq.len());
                    seq.insert(insert_at, base);
                }
            }
            engine.alignment_width = previous_alignment_width;
            UndoCommand::DeleteColumn(DeleteColumnRecord {
                column_index,
                removed_bases,
                previous_alignment_width,
            })
        }
        UndoCommand::DeletedRow(DeletedRowRecord {
            row_indices,
            names,
            sequences,
            previous_alignment_width,
        }) => {
            let count = row_indices.len().min(names.len()).min(sequences.len());
            if count == 0 {
                UndoCommand::recompute_history_bytes(engine);
                return false;
            }
            let total_rows = engine.nucleotide_sequences.len() + count;
            let mut restored_sequences = Vec::with_capacity(total_rows);
            let mut restored_names = Vec::with_capacity(total_rows);
            let mut next_row_indices = Vec::with_capacity(count);
            let mut kept_iterator = std::mem::take(&mut engine.nucleotide_sequences)
                .into_iter()
                .zip(std::mem::take(&mut engine.names));
            let mut deleted_iterator = row_indices
                .into_iter()
                .zip(names.into_iter().zip(sequences))
                .take(count)
                .peekable();

            for target_index in 0..total_rows {
                if deleted_iterator
                    .peek()
                    .is_some_and(|(row_index, _)| *row_index == target_index)
                {
                    let (_, (name, seq)) = deleted_iterator.next().unwrap();
                    next_row_indices.push(target_index);
                    restored_sequences.push(seq);
                    restored_names.push(name);
                } else if let Some((seq, name)) = kept_iterator.next() {
                    restored_sequences.push(seq);
                    restored_names.push(name);
                }
            }
            for (_, (name, seq)) in deleted_iterator {
                let inserted_at = restored_sequences.len();
                next_row_indices.push(inserted_at);
                restored_sequences.push(seq);
                restored_names.push(name);
            }
            for (seq, name) in kept_iterator {
                restored_sequences.push(seq);
                restored_names.push(name);
            }

            engine.nucleotide_sequences = restored_sequences;
            engine.names = restored_names;
            engine.alignment_width = previous_alignment_width;

            UndoCommand::DeletedRow(DeletedRowRecord {
                row_indices: next_row_indices,
                names: Vec::new(),
                sequences: Vec::new(),
                previous_alignment_width,
            })
        }
        UndoCommand::HorizontalMove(HorizontalMoveRecord {
            rows,
            start_col,
            end_col,
            direction,
        }) => {
            for &r in &rows {
                if let Some(seq) = engine.nucleotide_sequences.get_mut(r) {
                    match direction {
                        MoveDirection::Left => {
                            if start_col > 0 && end_col < seq.len() {
                                let gap = seq[end_col];
                                seq.copy_within(start_col - 1..end_col, start_col);
                                seq[start_col - 1] = gap;
                            }
                        }
                        MoveDirection::Right => {
                            if end_col + 1 < seq.len() {
                                let gap = seq[start_col];
                                seq.copy_within(start_col + 1..=end_col + 1, start_col);
                                seq[end_col + 1] = gap;
                            }
                        }
                    }
                }
            }
            UndoCommand::HorizontalMove(HorizontalMoveRecord {
                rows,
                start_col,
                end_col,
                direction,
            })
        }
        UndoCommand::RowReorder(RowReorderRecord { inverse_order }) => {
            let len = inverse_order.len();
            if len != engine.nucleotide_sequences.len()
                || inverse_order.iter().any(|&src| src >= len)
            {
                UndoCommand::recompute_history_bytes(engine);
                return false;
            }
            let mut next_inverse = vec![0usize; len];
            for (i, &src) in inverse_order.iter().enumerate() {
                next_inverse[src] = i;
            }
            engine.permute_rows_in_place(&inverse_order);
            UndoCommand::RowReorder(RowReorderRecord {
                inverse_order: next_inverse,
            })
        }
        UndoCommand::ReplaceMatrix(ReplacedMatrixRecord {
            mut sequences,
            mut previous_alignment_width,
        }) => {
            std::mem::swap(&mut engine.nucleotide_sequences, &mut sequences);
            std::mem::swap(&mut engine.alignment_width, &mut previous_alignment_width);
            UndoCommand::ReplaceMatrix(ReplacedMatrixRecord {
                sequences,
                previous_alignment_width,
            })
        }
    };
    push_to_redo_bounded(engine, redo_cmd);
    engine.revision = engine.revision.wrapping_add(1);
    engine.aminoacid_sequences.clear();
    engine.codon_overlay.clear();
    true
}

pub(crate) fn apply_redo_action(engine: &mut MsaEngine) -> bool {
    let cmd = match engine.redo_stack.pop_back() {
        Some(c) => c,
        None => return false,
    };
    match cmd {
        UndoCommand::Substitutions(SubstitutionRecord { mut positions }) => {
            let mut write_idx = 0;
            for read_idx in 0..positions.len() {
                let (row, col, target_base) = positions[read_idx];
                if let Some(seq) = engine.nucleotide_sequences.get_mut(row)
                    && let Some(base) = seq.get_mut(col)
                {
                    let prev_base = *base;
                    *base = target_base;
                    positions[write_idx] = (row, col, prev_base);
                    write_idx += 1;
                }
            }
            positions.truncate(write_idx);
            if positions.is_empty() {
                UndoCommand::recompute_history_bytes(engine);
                return false;
            }
            push_to_undo_bounded(
                engine,
                UndoCommand::Substitutions(SubstitutionRecord { positions }),
            );
        }
        UndoCommand::PrependedSequences(PrependedSequencesRecord {
            count,
            mut names,
            mut sequences,
            ..
        }) => {
            let prev_alignment_width = engine.alignment_width;
            let batch_width = sequences.iter().map(Vec::len).max().unwrap_or(0);
            sequences.append(&mut engine.nucleotide_sequences);
            names.append(&mut engine.names);
            engine.nucleotide_sequences = sequences;
            engine.names = names;
            engine.alignment_width = engine.alignment_width.max(batch_width);
            engine.viewport_buffer.clear();
            push_to_undo_bounded(
                engine,
                UndoCommand::PrependedSequences(PrependedSequencesRecord {
                    count,
                    names: Vec::new(),
                    sequences: Vec::new(),
                    previous_alignment_width: prev_alignment_width,
                }),
            );
        }
        UndoCommand::InsertAtSubset(InsertAtSubsetRecord {
            target_rows,
            insertion_col,
            padded_short_rows,
            previous_alignment_width,
        }) => {
            let mut target_cursor = 0;
            for (r, seq) in engine.nucleotide_sequences.iter_mut().enumerate() {
                if seq.len() < insertion_col {
                    seq.resize(insertion_col, b'-');
                }
                if target_rows.get(target_cursor) == Some(&r) {
                    seq.insert(insertion_col, b'-');
                    target_cursor += 1;
                } else {
                    seq.push(b'-');
                }
            }
            engine.alignment_width = engine
                .nucleotide_sequences
                .iter()
                .map(Vec::len)
                .max()
                .unwrap_or(0);
            push_to_undo_bounded(
                engine,
                UndoCommand::InsertAtSubset(InsertAtSubsetRecord {
                    target_rows,
                    insertion_col,
                    padded_short_rows,
                    previous_alignment_width,
                }),
            );
        }
        UndoCommand::DeleteAtSubset(DeleteAtSubsetRecord {
            target_rows,
            column_index,
        }) => {
            for &row in &target_rows {
                if let Some(seq) = engine.nucleotide_sequences.get_mut(row)
                    && column_index < seq.len()
                {
                    seq.remove(column_index);
                    seq.push(b'-');
                }
            }
            push_to_undo_bounded(
                engine,
                UndoCommand::DeleteAtSubset(DeleteAtSubsetRecord {
                    target_rows,
                    column_index,
                }),
            );
        }
        UndoCommand::DeleteColumn(DeleteColumnRecord {
            column_index,
            removed_bases,
            previous_alignment_width,
        }) => {
            for seq in engine.nucleotide_sequences.iter_mut() {
                if column_index < seq.len() {
                    seq.remove(column_index);
                }
            }
            engine.alignment_width = engine
                .nucleotide_sequences
                .iter()
                .map(Vec::len)
                .max()
                .unwrap_or(0);
            push_to_undo_bounded(
                engine,
                UndoCommand::DeleteColumn(DeleteColumnRecord {
                    column_index,
                    removed_bases,
                    previous_alignment_width,
                }),
            );
        }
        UndoCommand::DeletedRow(DeletedRowRecord { row_indices, .. }) => {
            let n = engine.nucleotide_sequences.len();
            let prev_alignment_width = engine.alignment_width;
            let mut to_delete = vec![false; n];
            let mut delete_count = 0;
            for &r in &row_indices {
                if r < n && !to_delete[r] {
                    to_delete[r] = true;
                    delete_count += 1;
                }
            }
            if delete_count == 0 {
                UndoCommand::recompute_history_bytes(engine);
                return false;
            }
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
            push_to_undo_bounded(
                engine,
                UndoCommand::DeletedRow(DeletedRowRecord {
                    row_indices: deleted_row_indices,
                    names: deleted_names,
                    sequences: deleted_sequences,
                    previous_alignment_width: prev_alignment_width,
                }),
            );
        }
        UndoCommand::HorizontalMove(HorizontalMoveRecord {
            rows,
            start_col,
            end_col,
            direction,
        }) => {
            for &row in &rows {
                if let Some(seq) = engine.nucleotide_sequences.get_mut(row) {
                    match direction {
                        MoveDirection::Left => {
                            if start_col > 0 && end_col < seq.len() {
                                let gap = seq[start_col - 1];
                                seq.copy_within(start_col..=end_col, start_col - 1);
                                seq[end_col] = gap;
                            }
                        }
                        MoveDirection::Right => {
                            if end_col + 1 < seq.len() {
                                let gap = seq[end_col + 1];
                                seq.copy_within(start_col..=end_col, start_col + 1);
                                seq[start_col] = gap;
                            }
                        }
                    }
                }
            }
            push_to_undo_bounded(
                engine,
                UndoCommand::HorizontalMove(HorizontalMoveRecord {
                    rows,
                    start_col,
                    end_col,
                    direction,
                }),
            );
        }
        UndoCommand::RowReorder(RowReorderRecord { inverse_order }) => {
            let len = inverse_order.len();
            if len != engine.nucleotide_sequences.len()
                || inverse_order.iter().any(|&pos| pos >= len)
            {
                UndoCommand::recompute_history_bytes(engine);
                return false;
            }
            let mut next_inverse = vec![0usize; len];
            for (i, &pos) in inverse_order.iter().enumerate() {
                next_inverse[pos] = i;
            }
            engine.permute_rows_in_place(&inverse_order);
            push_to_undo_bounded(
                engine,
                UndoCommand::RowReorder(RowReorderRecord {
                    inverse_order: next_inverse,
                }),
            );
        }
        UndoCommand::ReplaceMatrix(ReplacedMatrixRecord {
            mut sequences,
            mut previous_alignment_width,
        }) => {
            std::mem::swap(&mut engine.nucleotide_sequences, &mut sequences);
            std::mem::swap(&mut engine.alignment_width, &mut previous_alignment_width);
            push_to_undo_bounded(
                engine,
                UndoCommand::ReplaceMatrix(ReplacedMatrixRecord {
                    sequences,
                    previous_alignment_width,
                }),
            );
        }
    }
    engine.revision = engine.revision.wrapping_add(1);
    engine.aminoacid_sequences.clear();
    engine.codon_overlay.clear();
    true
}

#[cfg(test)]
mod tests;
