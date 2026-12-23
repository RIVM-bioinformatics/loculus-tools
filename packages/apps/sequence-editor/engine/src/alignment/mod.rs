//! Multiple sequence alignment utilities and operations.


mod apply;
mod commands;
mod mafft;

pub use mafft::run_mafft_alignment;

pub(crate) use apply::apply_aligned_fasta;
pub(crate) use commands::realign;
pub(crate) use mafft::align_fasta;

#[cfg(test)]
mod tests;
