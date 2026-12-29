//! Matrix mutation operations: cell/column edits, horizontal moves, row reordering, and row deletion.

mod cells;
mod errors;
mod rows;

use wasm_bindgen::prelude::*;

/// Direction for horizontal character movement.
#[wasm_bindgen]
#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub enum MoveDirection {
    Left,
    Right,
}

pub(crate) use cells::{
    delete_at_subset, delete_column, insert_at_subset, move_horizontal, mutate_base,
};
pub(crate) use rows::{
    delete_rows, move_rows_down, move_rows_grouped, move_rows_relative, move_rows_to_bottom,
    move_rows_to_top, move_rows_up, permute_rows_in_place,
};

#[cfg(test)]
mod tests;
