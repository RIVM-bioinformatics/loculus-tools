//! nucleotide, amino acid, and record name search functionalities.

mod algorithms;
mod queries;

pub use queries::search;

#[cfg(test)]
mod tests;
