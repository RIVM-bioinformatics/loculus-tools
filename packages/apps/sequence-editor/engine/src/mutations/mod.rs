//! Matrix mutation operations: cell/column edits, horizontal moves, row reordering, and row deletion.

mod errors;

use wasm_bindgen::prelude::*;

/// Direction for horizontal character movement.
#[wasm_bindgen]
#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub enum MoveDirection {
    Left,
    Right,
}
