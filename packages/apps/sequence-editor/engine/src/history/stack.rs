//! Bounded undo/redo stack pushing, byte-tracking, and eviction limits.

use super::commands::UndoCommand;
use crate::MsaEngine;

/// Recompute the total history bytes for the given engine by summing the
/// estimated byte sizes of all undo and redo commands.
pub(super) fn recompute_history_bytes(engine: &mut MsaEngine) {
    engine.history_bytes = engine
        .undo_stack
        .iter()
        .chain(engine.redo_stack.iter())
        .map(UndoCommand::estimated_byte_size)
        .sum();
}

/// Update the maximum undo depth, evicting the oldest undo entries if exceeded.
pub(crate) fn set_max_undo_depth(engine: &mut MsaEngine, max_depth: usize) {
    engine.max_undo_depth = max_depth;
    while engine.undo_stack.len() > engine.max_undo_depth {
        engine.undo_stack.pop_front();
    }
    recompute_history_bytes(engine);
}

/// Update the maximum history byte budget, evicting the oldest entries if exceeded.
pub(crate) fn set_max_history_bytes(engine: &mut MsaEngine, max_bytes: usize) {
    engine.max_history_bytes = max_bytes;
    recompute_history_bytes(engine);
    while !engine.undo_stack.is_empty() && engine.history_bytes > engine.max_history_bytes {
        engine.undo_stack.pop_front();
        recompute_history_bytes(engine);
    }
    while !engine.redo_stack.is_empty() && engine.history_bytes > engine.max_history_bytes {
        engine.redo_stack.pop_front();
        recompute_history_bytes(engine);
    }
}

/// Push an undo command to the bounded undo stack, evicting old commands if necessary.
pub(super) fn push_to_undo_bounded(engine: &mut MsaEngine, cmd: UndoCommand) {
    let cmd_bytes = cmd.estimated_byte_size();
    if engine.max_undo_depth == 0 || cmd_bytes > engine.max_history_bytes {
        engine.undo_stack.clear();
        recompute_history_bytes(engine);
        return;
    }
    recompute_history_bytes(engine);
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
    recompute_history_bytes(engine);
}

/// Push a redo command to the bounded redo stack, evicting old commands if necessary.
pub(super) fn push_to_redo_bounded(engine: &mut MsaEngine, cmd: UndoCommand) {
    let cmd_bytes = cmd.estimated_byte_size();
    if cmd_bytes > engine.max_history_bytes {
        engine.redo_stack.clear();
        recompute_history_bytes(engine);
        return;
    }
    engine.redo_stack.push_back(cmd);
    recompute_history_bytes(engine);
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
    recompute_history_bytes(engine);
}

/// Record a new undoable command, clearing the redo stack/branch and invalidating
/// the cached amino-acid translation frames.
pub(crate) fn push_to_undo_stack(engine: &mut MsaEngine, cmd: UndoCommand) {
    engine.redo_stack.clear();
    push_to_undo_bounded(engine, cmd);
    engine.revision = engine.revision.wrapping_add(1);
    engine.aminoacid_sequences.clear();
    engine.codon_overlay.clear();
}
