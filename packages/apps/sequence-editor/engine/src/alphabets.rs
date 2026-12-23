//! Sequence alphabets and nucleotide-to-amino-acid translation for the sequence-editor engine.
//!
//! Provides a bitset-based [`Alphabet`] type, pre-built constants for
//! IUPAC nucleotide codes, gap characters, and amino acids, plus pure
//! codon and three-frame sequence translation helpers.



use crate::MsaEngine;
use crate::errors::{StructuredEngineError, ErrorContext};

#[derive(Clone, Copy, Debug, PartialEq, Eq)]
enum TranslateError {
    InvalidReadingFrame { frame: u8 },
}

impl From<TranslateError> for StructuredEngineError {
    fn from(error: TranslateError) -> Self {
        match error {
            TranslateError::InvalidReadingFrame { frame } => Self {
                code: "InvalidReadingFrame".to_owned(),
                message: format!("Invalid reading frame {frame}; expected frame 1, 2, or 3"),
                context: Some(Box::new(ErrorContext {
                    frame: Some(frame),
                    ..ErrorContext::default()
                })),
            },
        }
    }
}

pub(crate) fn validate_reading_frame(frame: u8) -> Result<(), TranslateError> {
    if !(1..=3).contains(&frame) {
        return Err(StructuredEngineError::from(TranslateError::InvalidReadingFrame { frame }).into());
    }
    Ok(())
}


// Alphabet type

/// A set of valid ASCII byte characters for a sequence alphabet.
///
/// Uses a fixed-size 256-bit bitset so [`contains`](Alphabet::contains) is a
/// single array lookup without dependencies.
#[derive(Clone, Debug)]
pub struct Alphabet {
    /// Bit `i` is set if byte value `i` is a member of this alphabet.
    /// `pub(crate)` so the crate's test module can inspect it directly.
    pub(crate) table: [u64; 4],
}

impl Alphabet {
    /// Create an alphabet from a byte slice of valid characters.
    ///
    /// Upper/lower case variants must be listed/built explicitly if both are valid.
    /// This is a `const fn`, so the bitset is built at compile time.
    pub const fn new(symbols: &[u8]) -> Self {
        let mut table = [0u64; 4];
        let mut i = 0;
        while i < symbols.len() {
            let symbol = symbols[i];
            table[(symbol as usize) >> 6] |= 1u64 << (symbol as u32 & 63);
            i += 1;
        }
        Self { table }
    }

    /// Returns `true` if `c` is a member of this alphabet.
    #[inline]
    pub fn contains(&self, c: u8) -> bool {
        (self.table[(c as usize) >> 6] & (1u64 << (c as u32 & 63))) != 0
    }
}

// Pre-built alphabets

/// IUPAC nucleotide alphabet (DNA). Includes both upper and lower case.
///
/// Symbols: A, C, G, T, U, R, Y, S, W, K, M, B, D, H, V, N
/// (and their lower-case equivalents).
pub const IUPAC: &Alphabet = {
    const UPPER: &[u8] = b"ACGTURYSWKMBDHVN";

    const fn build_iupac() -> Alphabet {
        let mut table = [0u64; 4];
        let mut i = 0;
        while i < UPPER.len() {
            let upper_char = UPPER[i];
            table[(upper_char as usize) >> 6] |= 1u64 << (upper_char as u32 & 63);
            // Also insert lower-case variant
            let lower_char = upper_char.to_ascii_lowercase();
            table[(lower_char as usize) >> 6] |= 1u64 << (lower_char as u32 & 63);
            i += 1;
        }
        Alphabet { table }
    }

    const ALPH: &Alphabet = &build_iupac();
    ALPH
};

/// Gap character alphabet -> only `-`.
pub const GAP: &Alphabet = &Alphabet::new(b"-");

/// IUPAC amino acid alphabet. Includes both upper and lower case.
///
/// Symbols: F, L, I, M, V, S, P, T, A, Y, H, Q, N, K, D, E, C, W, R, G, B, Z, X, *
/// (and their lower-case equivalents).
pub const AMINO: &Alphabet = {
    const UPPER: &[u8] = b"FLIMVSPTAYHQNKDECWRGBZX*";
    const fn build_aa() -> Alphabet {
        let mut table = [0u64; 4];
        let mut i = 0;
        while i < UPPER.len() {
            let upper_char = UPPER[i];
            table[(upper_char as usize) >> 6] |= 1u64 << (upper_char as u32 & 63);
            // Also insert lower-case variant
            let lower_char = upper_char.to_ascii_lowercase();
            table[(lower_char as usize) >> 6] |= 1u64 << (lower_char as u32 & 63);
            i += 1;
        }
        Alphabet { table }
    }

    const ALPH: &Alphabet = &build_aa();
    ALPH
};

// Convenience helpers & validators

/// Returns `true` if `c` is a valid IUPAC nucleotide character.
#[inline]
pub fn is_iupac(c: u8) -> bool {
    IUPAC.contains(c)
}

/// Returns `true` if `c` is a gap character (`-`).
#[inline]
pub fn is_gap(c: u8) -> bool {
    GAP.contains(c)
}

#[inline]
pub fn is_amino(c: u8) -> bool {
    AMINO.contains(c)
}

/// Translate a DNA codon to its standard-code amino acid, as an ASCII byte
/// (`b'*'` for stop). Unknown/ambiguous codons map to `b'X'`.
///
/// A `const fn` match instead of a `HashMap`: `HashMap` can't be built at
/// compile time in stable Rust (its hasher isn't `const`-evaluable), whereas
/// this is a plain jump table the compiler can fold away entirely.
pub const fn translate_codon(codon: [u8; 3]) -> u8 {
    match &codon {
        // Phe
        b"TTT" | b"TTC" => b'F',
        // Leu
        b"TTA" | b"TTG" | b"CTT" | b"CTC" | b"CTA" | b"CTG" => b'L',
        // Ile
        b"ATT" | b"ATC" | b"ATA" => b'I',
        // Met
        b"ATG" => b'M',
        // Val
        b"GTT" | b"GTC" | b"GTA" | b"GTG" => b'V',
        // Ser
        b"TCT" | b"TCC" | b"TCA" | b"TCG" | b"AGT" | b"AGC" => b'S',
        // Pro
        b"CCT" | b"CCC" | b"CCA" | b"CCG" => b'P',
        // Thr
        b"ACT" | b"ACC" | b"ACA" | b"ACG" => b'T',
        // Ala
        b"GCT" | b"GCC" | b"GCA" | b"GCG" => b'A',
        // Tyr
        b"TAT" | b"TAC" => b'Y',
        // Stop
        b"TAA" | b"TAG" | b"TGA" => b'*',
        // His
        b"CAT" | b"CAC" => b'H',
        // Gln
        b"CAA" | b"CAG" => b'Q',
        // Asn
        b"AAT" | b"AAC" => b'N',
        // Lys
        b"AAA" | b"AAG" => b'K',
        // Asp
        b"GAT" | b"GAC" => b'D',
        // Glu
        b"GAA" | b"GAG" => b'E',
        // Cys
        b"TGT" | b"TGC" => b'C',
        // Trp
        b"TGG" => b'W',
        // Arg
        b"CGT" | b"CGC" | b"CGA" | b"CGG" | b"AGA" | b"AGG" => b'R',
        // Gly
        b"GGT" | b"GGC" | b"GGA" | b"GGG" => b'G',
        _ => b'X',
    }
}


pub(crate) fn translate(
    engine: &mut MsaEngine,
    reading_frame: u8,
) -> Result<js_sys::Uint8Array, StructuredEngineError> {
    if let Err(e) = validate_reading_frame(reading_frame) {
        return Err(StructuredEngineError::from(e));
    }

    if !engine.include_translation_map {
        return Ok(js_sys::Uint8Array::new(&wasm_bindgen::JsValue::from(0)));
    }

    if engine.nucleotide_sequences.is_empty() {
        return Ok(js_sys::Uint8Array::new(&wasm_bindgen::JsValue::from(0)));
    }

    if engine.aminoacid_sequences.is_empty() || engine.reading_frame != Some(reading_frame) {
        engine.set_reading_frame(Some(reading_frame));
        engine.aminoacid_sequences =
            get_amino_acid_sequences(reading_frame, &engine.nucleotide_sequences);
    }

    if engine.aminoacid_sequences.is_empty() {
        return Ok(js_sys::Uint8Array::new(&wasm_bindgen::JsValue::from(0)));
    }

    Ok(js_sys::Uint8Array::from(
        engine.aminoacid_sequences.concat().as_slice(),
    ))
}


/// Get the amino acid sequences for a specific reading frame from the nucleotide sequences.
/// `reading_frame` should be 1, 2, or 3.
/// `nucleotide_sequences` is a slice of nucleotide sequences to translate.
///
/// Returns a vector of amino acid sequences corresponding to the input nucleotide sequences.
pub fn get_amino_acid_sequences(
    reading_frame: u8,
    nucleotide_sequences: &[Vec<u8>],
) -> Vec<Vec<u8>> {
    let mut amino_acid_sequences = Vec::new();
    let frame_offset = usize::from(reading_frame - 1);
    for seq in nucleotide_sequences.iter() {
        let mut amino_acid_sequence: Vec<u8> = Vec::new();

        //Check if the sequence is shorter than the frame offset and adjust accordingly
        let sequence_frame_offset = frame_offset.min(seq.len());

        amino_acid_sequence.extend(vec![b'X'; sequence_frame_offset.div_ceil(3)]);

        // translate codons in the sequence starting from the reading frame offset
        for codon in seq[sequence_frame_offset..].chunks(3) {
            if codon.len() < 3 {
                // if the codon is incomplete, fill with X
                amino_acid_sequence.extend(vec![b'X']);
            } else {
                let translated_codon = translate_codon([codon[0], codon[1], codon[2]]);
                amino_acid_sequence.extend(vec![translated_codon]);
            }
        }
        amino_acid_sequences.push(amino_acid_sequence);
    }

    let alignment_width = amino_acid_sequences.iter().map(Vec::len).max().unwrap_or(0);
    for amino_acid_sequence in &mut amino_acid_sequences {
        amino_acid_sequence.resize(alignment_width, b' ');
    }
    amino_acid_sequences
}


//todo: check if we can combine get_amino_acid_sequences and get_amino_acid_codon_overlay into a single function with a flag for overlay (?)
/// Get the amino acid codon overlay for a specific reading frame from the nucleotide sequences.
/// `reading_frame` should be 1, 2, or 3.
/// `nucleotide_sequences` is a slice of nucleotide sequences to translate.
/// `alignment_width` is the width to which each amino acid sequence should be padded.
///
/// Returns a vector of amino acid codon overlay sequences corresponding to the input nucleotide sequences.
pub fn get_amino_acid_codon_overlay(
    reading_frame: u8,
    nucleotide_sequences: &[Vec<u8>],
    alignment_width: usize,
) -> Vec<Vec<u8>> {
    let mut amino_acid_codon_overlay = Vec::new();
    let frame_offset = usize::from(reading_frame - 1);
    for seq in nucleotide_sequences.iter() {
        let mut amino_acid_codon_overlay_per_seq: Vec<u8> = Vec::new();

        //Check if the sequence is shorter than the frame offset and adjust accordingly
        let sequence_frame_offset = frame_offset.min(seq.len());

        // add X for incomplete codon at the start based on reading_frame
        amino_acid_codon_overlay_per_seq.extend(vec![b'X'; sequence_frame_offset]);

        // translate codons in the sequence starting from the reading frame offset
        for codon in seq[sequence_frame_offset..].chunks(3) {
            if codon.len() < 3 {
                // if the codon is incomplete, fill with X
                amino_acid_codon_overlay_per_seq.extend(vec![b'X'; codon.len()]);
            } else {
                let translated_codon = translate_codon([codon[0], codon[1], codon[2]]);
                amino_acid_codon_overlay_per_seq.extend(vec![translated_codon; 3]);
            }
        }
        amino_acid_codon_overlay_per_seq.resize(alignment_width, b' ');
        amino_acid_codon_overlay.push(amino_acid_codon_overlay_per_seq);
    }
    amino_acid_codon_overlay
}

