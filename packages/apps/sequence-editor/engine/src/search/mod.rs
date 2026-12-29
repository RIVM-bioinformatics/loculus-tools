//! Nucleotide, amino acid, and record name search functionalities.

mod algorithms;
mod queries;

use wasm_bindgen::prelude::*;

/// Active sequence reading mode controlling which sequence matrix is searched.
#[wasm_bindgen]
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum ReadingMode {
    Nucleotides,
    NucleotidesPlusAminoacids,
    AminoAcid,
    AminoAcidsCondensed,
}

pub use queries::search;

#[cfg(test)]
mod tests;
