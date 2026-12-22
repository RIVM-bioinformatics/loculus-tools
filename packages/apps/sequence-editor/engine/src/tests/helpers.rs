//! Shared test fixtures for sequence-editor engine unit tests.

use crate::MsaEngine;

pub(crate) fn engine_with_sample() -> MsaEngine {
    let mut e = MsaEngine::new();
    e.load_fasta(">seq1 first record\nATGCATGC\n>seq2\nATGGTG-A\n>seq3 third record\nATGCAT-C")
        .expect("valid sample FASTA");
    e
}

pub(crate) fn engine_with_n_rows(n: usize) -> MsaEngine {
    let mut e = MsaEngine::new();
    let mut fasta = String::new();
    for i in 0..n {
        fasta.push_str(&format!(">seq{i}\nATGC\n"));
    }
    e.load_fasta(&fasta).expect("valid fasta");
    e
}
