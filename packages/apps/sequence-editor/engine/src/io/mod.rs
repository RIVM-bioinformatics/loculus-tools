//! Input/output utilities for fasta files in the sequence editor engine.

mod fasta;

pub(crate) use fasta::{
    export_gapped_fasta, export_ungapped_fasta, format_fasta_string, load_fasta,
    parse_fasta_records,
};

#[cfg(test)]
pub(crate) use fasta::export_fasta_bytes;

#[cfg(test)]
mod tests;
