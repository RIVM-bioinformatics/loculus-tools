//! FASTA parsing, loading, and serialization helpers.

use crate::MsaEngine;
use crate::alphabets::{is_gap, is_iupac};
use crate::errors::{ErrorContext, InvalidCharacterContext, StructuredEngineError};
use crate::history::{self, PrependedSequencesRecord, UndoCommand};


pub(crate) fn parse_fasta_records(
    fasta_content: &str,
) -> Result<(Vec<String>, Vec<Vec<u8>>), StructuredEngineError> {
    let mut staged_sequences = Vec::new();
    let mut staged_names = Vec::new();
    let mut current_name: Option<String> = None;
    let mut current_seq: Vec<u8> = Vec::new();
    let mut current_position = 0;
    let mut invalid_characters = Vec::new();

    for (line_index, raw_line) in fasta_content.lines().enumerate() {
        let line_number = line_index + 1;
        let line = raw_line.trim();
        if line.is_empty() {
            continue;
        }
        if let Some(header) = line.strip_prefix('>') {
            if let Some(name) = current_name.take() {
                // Empty records (a header with no following sequence) are
                // retained with a length of zero rather than being dropped.
                staged_names.push(name);
                staged_sequences.push(std::mem::take(&mut current_seq));
            }
            current_position = 0;
            let header_text = header.trim();
            current_name = Some(header_text.to_string());
        } else {
            let Some(name) = current_name.as_deref() else {
                return Err(StructuredEngineError::with_code(
                    "InvalidFastaFormat",
                    format!("Sequence data appears before a FASTA header on line {line_number}"),
                    Some(Box::new(ErrorContext {
                        line: Some(line_number),
                        ..ErrorContext::default()
                    })),
                ));
            };
            let sequence_id = name.split_whitespace().next().unwrap_or(name);

            for character in line.chars() {
                if character.is_ascii_whitespace() {
                    continue;
                }
                current_position += 1;
                let uppercase = character.to_ascii_uppercase();
                if !uppercase.is_ascii() || (!is_iupac(uppercase as u8) && !is_gap(uppercase as u8))
                {
                    invalid_characters.push(InvalidCharacterContext {
                        sequence_id: sequence_id.to_owned(),
                        position: current_position,
                        line: line_number,
                        invalid_char: character.to_string(),
                        byte: character.is_ascii().then_some(character as u8),
                    });
                    continue;
                }
                current_seq.push(uppercase as u8);
            }
        }
    }

    if let Some(first) = invalid_characters.first() {
        let byte_description = first
            .byte
            .map(|byte| format!(" (0x{byte:02X})"))
            .unwrap_or_default();
        let message = format!(
            "Found {} invalid FASTA character(s). First: '{}'{} in sequence {:?} at position {}, line {}; see context.invalidCharacters for all occurrences. Expected an IUPAC nucleotide or '-'",
            invalid_characters.len(),
            first.invalid_char,
            byte_description,
            first.sequence_id,
            first.position,
            first.line
        );
        return Err(StructuredEngineError::with_code(
            "InvalidAlphabet",
            message,
            Some(Box::new(ErrorContext {
                sequence_id: Some(first.sequence_id.clone()),
                position: Some(first.position),
                line: Some(first.line),
                invalid_char: Some(first.invalid_char.clone()),
                byte: first.byte,
                invalid_characters: Some(invalid_characters),
                ..ErrorContext::default()
            })),
        ));
    }

    if let Some(name) = current_name {
        // Retain a trailing empty record (header with no sequence) as well.
        staged_names.push(name);
        staged_sequences.push(current_seq);
    }

    Ok((staged_names, staged_sequences))
}

pub(crate) fn format_fasta_string(
    names: &[String],
    sequences: &[Vec<u8>],
) -> Result<String, StructuredEngineError> {
    let seq_len: usize = sequences.iter().map(|s| s.len() + 1).sum();
    let header_len: usize = names.iter().map(|n| n.len() + 2).sum();
    let total_len = header_len + seq_len;
    let mut out = String::with_capacity(total_len);

    for (name, seq) in names.iter().zip(sequences) {
        out.push('>');
        out.push_str(name);
        out.push('\n');
        let seq_str = std::str::from_utf8(seq).map_err(|e| {
            StructuredEngineError::with_code(
                "InvalidUtf8",
                format!("Failed to encode sequence '{name}' as UTF-8: {e}"),
                Some(Box::new(ErrorContext {
                    sequence_id: Some(name.clone()),
                    ..ErrorContext::default()
                })),
            )
        })?;
        out.push_str(seq_str);
        out.push('\n');
    }
    Ok(out)
}

pub(crate) fn load_fasta(
    engine: &mut MsaEngine,
    fasta_content: &str,
) -> Result<(), StructuredEngineError> {
    let (mut staged_names, mut staged_sequences) = parse_fasta_records(fasta_content)?;
    if staged_sequences.is_empty() {
        return Ok(());
    }

    let has_existing_state = !engine.nucleotide_sequences.is_empty()
        || !engine.undo_stack.is_empty()
        || !engine.redo_stack.is_empty();

    let count = staged_sequences.len();
    let prev_alignment_width = engine.alignment_width;
    let batch_width = staged_sequences.iter().map(Vec::len).max().unwrap_or(0);
    staged_sequences.append(&mut engine.nucleotide_sequences);
    staged_names.append(&mut engine.names);

    engine.nucleotide_sequences = staged_sequences;
    engine.names = staged_names;
    engine.alignment_width = engine.alignment_width.max(batch_width);
    engine.viewport_buffer.clear();

    if has_existing_state {
        history::push_to_undo_stack(
            engine,
            UndoCommand::PrependedSequences(PrependedSequencesRecord {
                count,
                names: Vec::new(),
                sequences: Vec::new(),
                previous_alignment_width: prev_alignment_width,
            }),
        );
    } else {
        engine.aminoacid_sequences.clear();
        engine.codon_overlay.clear();
        engine.revision = engine.revision.wrapping_add(1);
    }

    Ok(())
}

/// Returns the full matrix as a FASTA byte vector.
/// `include_gaps` determines whether gap characters (`-`) are included in the output.
/// Sequences and record names are separated with a newline.
pub(crate) fn export_fasta_bytes(engine: &MsaEngine, include_gaps: bool) -> Vec<u8> {
    let seq_len: usize = if include_gaps {
        engine
            .nucleotide_sequences
            .iter()
            .map(|s| s.len() + 1)
            .sum::<usize>()
    } else {
        engine
            .nucleotide_sequences
            .iter()
            .map(|s| s.iter().filter(|&&b| !is_gap(b)).count() + 1)
            .sum::<usize>()
    };
    let header_len: usize = engine.names.iter().map(|n| n.len() + 2).sum::<usize>();
    let total_len = header_len + seq_len;
    let mut fasta = Vec::with_capacity(total_len);

    for (name, sequence) in engine.names.iter().zip(&engine.nucleotide_sequences) {
        fasta.push(b'>');
        fasta.extend_from_slice(name.as_bytes());
        fasta.push(b'\n');
        if include_gaps {
            fasta.extend_from_slice(sequence);
        } else {
            for &byte in sequence {
                if !is_gap(byte) {
                    fasta.push(byte);
                }
            }
        }
        fasta.push(b'\n');
    }

    fasta
}

pub(crate) fn export_gapped_fasta(
    engine: &MsaEngine,
) -> Result<js_sys::Uint8Array, StructuredEngineError> {
    let bytes = export_fasta_bytes(engine, true);
    Ok(js_sys::Uint8Array::from(&bytes[..]))
}

pub(crate) fn export_ungapped_fasta(
    engine: &MsaEngine,
) -> Result<js_sys::Uint8Array, StructuredEngineError> {
    let bytes = export_fasta_bytes(engine, false);
    Ok(js_sys::Uint8Array::from(&bytes[..]))
}
