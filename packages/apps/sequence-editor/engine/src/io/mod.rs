//! Input/output utilities for fasta files in the sequence editor engine.


mod fasta;

pub(crate) use fasta::{
  export_fasta_bytes, export_gapped_fasta, format_fasta_string, load_fasta, parse_fasta_records, export_ungapped_fasta,
};

