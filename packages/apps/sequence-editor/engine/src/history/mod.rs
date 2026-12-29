//! Transactional undo/redo history: compact delta commands, bounded stack eviction, and replay.

mod apply;
mod commands;
mod stack;

pub(crate) use apply::{apply_redo_action, apply_undo_action};
pub(crate) use commands::{
    DeleteAtSubsetRecord, DeleteColumnRecord, DeletedRowRecord, HorizontalMoveRecord,
    InsertAtSubsetRecord, PrependedSequencesRecord, ReplacedMatrixRecord, RowReorderRecord,
    SubstitutionRecord, UndoCommand,
};
pub(crate) use stack::{push_to_undo_stack, set_max_history_bytes, set_max_undo_depth};

#[cfg(test)]
mod tests;
