//! MAFFT FFT-NS-1 alignment execution and standalone FASTA alignment.

use mafft::{AlignmentMode, MafftEngine, ScoringModel, SeqType, Sequence, SequenceSet};

use crate::alphabets::is_iupac;
use crate::constants::{
    MAX_ALIGNMENT_OUTPUT_CELLS, MAX_ALIGNMENT_SEQUENCES, MAX_ALIGNMENT_TOTAL_RESIDUES,
};
use crate::errors::{ErrorContext, StructuredEngineError};
use crate::io::{format_fasta_string, parse_fasta_records};

/// Executes MAFFT FFT-NS-1 progressive alignment on sequence records.
///
/// Features and invariants enforced:
/// - Input size limits (`MAX_ALIGNMENT_SEQUENCES`, `MAX_ALIGNMENT_TOTAL_RESIDUES`,
///   and `MAX_ALIGNMENT_OUTPUT_CELLS`) are checked before launching heavy computations
///   to prevent browser WASM OOM aborts.
/// - Gaps (`-`) are explicitly stripped from sequence records prior to invoking MAFFT.
/// - Sequences containing zero non-gap residues (all-gap or empty rows) are preserved:
///   they are bypassed during progressive alignment and re-emitted as all-gap rows
///   with length equal to the resulting aligned width.
/// - At least two sequences containing nucleotide residues are required; otherwise, an
///   `EmptySequence` structured error is returned.
/// - Alignment mode FFT-NS-1 is enforced using `AlignmentMode::FftNs2` with `with_retree(1)`.
/// - Aligned output is validated to guarantee consistent, uniform row lengths.
pub fn run_mafft_alignment(
    names: &[String],
    sequences: &[Vec<u8>],
) -> Result<(Vec<String>, Vec<Vec<u8>>), StructuredEngineError> {
    if sequences.len() > MAX_ALIGNMENT_SEQUENCES {
        return Err(StructuredEngineError::with_code(
            "InputTooLarge",
            format!(
                "Cannot align: sequence count ({}) exceeds maximum supported limit of {MAX_ALIGNMENT_SEQUENCES}",
                sequences.len()
            ),
            None,
        ));
    }

    let mut total_residues: usize = 0;
    let mut max_seq_len: usize = 0;
    let mut non_empty_indices = Vec::new();
    let mut ungapped_sequences = Vec::new();

    for (idx, (name, seq)) in names.iter().zip(sequences).enumerate() {
        let ungapped: Vec<u8> = seq.iter().copied().filter(|&c| is_iupac(c)).collect();
        total_residues = total_residues.saturating_add(ungapped.len());
        if ungapped.len() > max_seq_len {
            max_seq_len = ungapped.len();
        }
        if !ungapped.is_empty() {
            non_empty_indices.push(idx);
            ungapped_sequences.push((name.clone(), ungapped));
        }
    }

    if total_residues > MAX_ALIGNMENT_TOTAL_RESIDUES {
        return Err(StructuredEngineError::with_code(
            "InputTooLarge",
            format!(
                "Cannot align: total residue count ({total_residues}) exceeds maximum supported limit of {MAX_ALIGNMENT_TOTAL_RESIDUES}"
            ),
            None,
        ));
    }

    let projected_cells = sequences.len().saturating_mul(max_seq_len);
    if projected_cells > MAX_ALIGNMENT_OUTPUT_CELLS {
        return Err(StructuredEngineError::with_code(
            "InputTooLarge",
            format!(
                "Cannot align: projected output matrix size ({projected_cells} cells) exceeds maximum supported limit of {MAX_ALIGNMENT_OUTPUT_CELLS}"
            ),
            None,
        ));
    }

    if sequences.len() < 2 {
        return Ok((names.to_vec(), sequences.to_vec()));
    }

    if non_empty_indices.len() < 2 {
        let (err_msg, context) = if non_empty_indices.is_empty() {
            (
                "Cannot re-align: no sequences contain nucleotide residues".to_string(),
                None,
            )
        } else {
            let single_idx = non_empty_indices[0];
            let name = &names[single_idx];
            (
                format!(
                    "Cannot re-align: at least 2 sequences with nucleotide residues are required (only sequence '{name}' at index {single_idx} contains residues)"
                ),
                Some(Box::new(ErrorContext {
                    row: Some(single_idx),
                    sequence_id: Some(name.clone()),
                    ..ErrorContext::default()
                })),
            )
        };

        return Err(StructuredEngineError::with_code(
            "EmptySequence",
            err_msg,
            context,
        ));
    }

    let input = SequenceSet {
        sequences: ungapped_sequences
            .into_iter()
            .map(|(name, data)| Sequence { name, data })
            .collect(),
        seq_type: SeqType::Dna,
    };

    let engine = MafftEngine::new(AlignmentMode::FftNs2)
        .with_scoring_model(ScoringModel::Dna)
        .with_retree(1);
    let msa = engine.align(&input);

    if msa.sequences.len() != non_empty_indices.len()
        || msa.names.len() != non_empty_indices.len()
        || msa.sequences.iter().any(|s| s.is_empty())
        || msa
            .sequences
            .iter()
            .any(|s| s.len() != msa.sequences[0].len())
    {
        return Err(StructuredEngineError::with_code(
            "AlignmentFailed",
            "MAFFT alignment failed to produce a valid aligned sequence set".to_string(),
            None,
        ));
    }

    let aligned_width = msa.sequences[0].len();
    let output_cells = sequences.len().saturating_mul(aligned_width);
    if output_cells > MAX_ALIGNMENT_OUTPUT_CELLS {
        return Err(StructuredEngineError::with_code(
            "InputTooLarge",
            format!(
                "Cannot align: resulting aligned matrix size ({output_cells} cells) exceeds maximum supported limit of {MAX_ALIGNMENT_OUTPUT_CELLS}"
            ),
            None,
        ));
    }
    let mut aligned_sequences = Vec::with_capacity(sequences.len());
    let mut msa_iter = msa.sequences.into_iter();
    let mut next_non_empty_pos = 0;

    for (idx, _) in sequences.iter().enumerate() {
        if next_non_empty_pos < non_empty_indices.len()
            && non_empty_indices[next_non_empty_pos] == idx
        {
            next_non_empty_pos += 1;
            let mut seq = msa_iter
                .next()
                .expect("msa sequence exists for non-empty index");
            seq.make_ascii_uppercase();
            aligned_sequences.push(seq);
        } else {
            aligned_sequences.push(vec![b'-'; aligned_width]);
        }
    }

    Ok((names.to_vec(), aligned_sequences))
}

pub(crate) fn align_fasta(fasta_content: &str) -> Result<String, StructuredEngineError> {
    let (names, sequences) = parse_fasta_records(fasta_content)?;
    if sequences.len() < 2 {
        return format_fasta_string(&names, &sequences);
    }

    let (aligned_names, aligned_sequences) = run_mafft_alignment(&names, &sequences)?;
    format_fasta_string(&aligned_names, &aligned_sequences)
}
