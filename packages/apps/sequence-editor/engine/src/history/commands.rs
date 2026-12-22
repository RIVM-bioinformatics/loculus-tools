//! reversible undo/redo command definitions and heap-size estimation.

use crate::MoveDirection;

#[derive(Debug, PartialEq, Eq)]
pub struct HorizontalMoveRecord {
    pub rows: Vec<usize>,
    pub start_col: usize,
    pub end_col: usize,
    pub direction: MoveDirection,
}

#[derive(Debug, PartialEq, Eq)]
pub struct SubstitutionRecord {
    pub positions: Vec<(usize, usize, u8)>,
}

#[derive(Debug, PartialEq, Eq)]
pub struct PrependedSequencesRecord {
    pub count: usize,
    pub names: Vec<String>,
    pub sequences: Vec<Vec<u8>>,
    pub previous_alignment_width: usize,
}

#[derive(Debug, PartialEq, Eq)]
pub struct InsertAtSubsetRecord {
    pub target_rows: Vec<usize>,
    pub insertion_col: usize,
    pub padded_short_rows: Vec<(usize, usize)>,
    pub previous_alignment_width: usize,
}

#[derive(Debug, PartialEq, Eq)]
pub struct DeleteAtSubsetRecord {
    pub target_rows: Vec<usize>,
    pub column_index: usize,
}

#[derive(Debug, PartialEq, Eq)]
pub struct DeleteColumnRecord {
    pub column_index: usize,
    pub removed_bases: Vec<Option<u8>>,
    pub previous_alignment_width: usize,
}

#[derive(Debug, PartialEq, Eq)]
pub struct DeletedRowRecord {
    pub row_indices: Vec<usize>,
    pub names: Vec<String>,
    pub sequences: Vec<Vec<u8>>,
    pub previous_alignment_width: usize,
}

#[derive(Debug, PartialEq, Eq)]
pub struct RowReorderRecord {
    pub inverse_order: Vec<usize>,
}

#[derive(Debug, PartialEq, Eq)]
pub struct ReplacedMatrixRecord {
    pub sequences: Vec<Vec<u8>>,
    pub previous_alignment_width: usize,
}

#[derive(Debug, PartialEq, Eq)]
pub enum UndoCommand {
    Substitutions(SubstitutionRecord),
    PrependedSequences(PrependedSequencesRecord),
    InsertAtSubset(InsertAtSubsetRecord),
    DeleteAtSubset(DeleteAtSubsetRecord),
    DeleteColumn(DeleteColumnRecord),
    DeletedRow(DeletedRowRecord),
    HorizontalMove(HorizontalMoveRecord),
    RowReorder(RowReorderRecord),
    ReplaceMatrix(ReplacedMatrixRecord),
}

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
}
