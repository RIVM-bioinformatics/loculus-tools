//! mutation-specific (domain) validation errors and conversions to wire error types.

use super::MoveDirection;
use crate::errors::{EditError, ErrorContext, StructuredEngineError};

#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub(super) enum MutateError {
    NewBaseNotIupac { base: u8 },
    TargetNotIupac { row: usize, col: usize, base: u8 },
}

impl From<MutateError> for EditError {
    fn from(_: MutateError) -> Self {
        Self::MutateNotIupac
    }
}

impl From<MutateError> for StructuredEngineError {
    fn from(error: MutateError) -> Self {
        match error {
            MutateError::NewBaseNotIupac { base } => Self::new(
                error.into(),
                format!(
                    "Invalid replacement character '{}' (0x{base:02X}); must be an IUPAC nucleotide or '-'",
                    base as char
                ),
                Some(Box::new(ErrorContext {
                    base: Some((base as char).to_string()),
                    ..ErrorContext::default()
                })),
            ),
            MutateError::TargetNotIupac { row, col, base } => Self::new(
                error.into(),
                format!(
                    "Target base '{}' at row {row}, column {col} is not an IUPAC nucleotide or '-'",
                    base as char
                ),
                Some(Box::new(ErrorContext {
                    row: Some(row),
                    col: Some(col),
                    base: Some((base as char).to_string()),
                    ..ErrorContext::default()
                })),
            ),
        }
    }
}

#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub(super) enum DeleteError {
    TargetNotGap { row: usize, col: usize, base: u8 },
}

impl From<DeleteError> for EditError {
    fn from(_: DeleteError) -> Self {
        Self::DeleteNotGap
    }
}

impl From<DeleteError> for StructuredEngineError {
    fn from(error: DeleteError) -> Self {
        match error {
            DeleteError::TargetNotGap { row, col, base } => Self::new(
                error.into(),
                format!(
                    "Cannot delete non-gap character '{}' at row {row}, column {col}. Mutate it to '-' first.",
                    base as char
                ),
                Some(Box::new(ErrorContext {
                    row: Some(row),
                    col: Some(col),
                    base: Some((base as char).to_string()),
                    ..ErrorContext::default()
                })),
            ),
        }
    }
}

#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub(super) enum MoveError {
    BlockNotIupac {
        row: usize,
        col: usize,
        base: u8,
    },
    TargetNotGap {
        row: usize,
        col: usize,
        base: u8,
        direction: MoveDirection,
    },
    BoundaryReached {
        row: usize,
        col: usize,
        direction: MoveDirection,
    },
}

impl From<MoveError> for EditError {
    fn from(error: MoveError) -> Self {
        match error {
            MoveError::BlockNotIupac { .. } => Self::MoveNotIupac,
            MoveError::TargetNotGap { .. } | MoveError::BoundaryReached { .. } => {
                Self::MoveNoGapTarget
            }
        }
    }
}

impl From<MoveError> for StructuredEngineError {
    fn from(error: MoveError) -> Self {
        match error {
            MoveError::BlockNotIupac { row, col, base } => Self::new(
                EditError::MoveNotIupac,
                format!(
                    "Selected block contains non-IUPAC character '{}' at row {row}, column {col}",
                    base as char
                ),
                Some(Box::new(ErrorContext {
                    row: Some(row),
                    col: Some(col),
                    base: Some((base as char).to_string()),
                    ..ErrorContext::default()
                })),
            ),
            MoveError::TargetNotGap {
                row,
                col,
                base,
                direction,
            } => Self::new(
                EditError::MoveNoGapTarget,
                format!(
                    "Destination column {col} in row {row} is occupied by '{}'; moving {direction:?} requires an adjacent '-' gap",
                    base as char
                ),
                Some(Box::new(ErrorContext {
                    row: Some(row),
                    col: Some(col),
                    base: Some((base as char).to_string()),
                    direction: Some(format!("{direction:?}")),
                    ..ErrorContext::default()
                })),
            ),
            MoveError::BoundaryReached {
                row,
                col,
                direction,
            } => Self::new(
                EditError::MoveNoGapTarget,
                format!(
                    "Cannot move {direction:?} from row {row}, column {col}; alignment boundary reached"
                ),
                Some(Box::new(ErrorContext {
                    row: Some(row),
                    col: Some(col),
                    direction: Some(format!("{direction:?}")),
                    ..ErrorContext::default()
                })),
            ),
        }
    }
}
