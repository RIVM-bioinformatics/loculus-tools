//! Alignment-related commands for the MSA engine.

use crate::MsaEngine;
use crate::alignment::apply::replace_matrix_with_undo;
use crate::alignment::mafft::run_mafft_alignment;
use crate::errors::StructuredEngineError;

pub(crate) fn realign(engine: &mut MsaEngine) -> Result<(), StructuredEngineError> {
    if engine.nucleotide_sequences.len() < 2 {
        return Ok(());
    }

    let (aligned_names, aligned_sequences) =
        run_mafft_alignment(&engine.names, &engine.nucleotide_sequences)?;

    replace_matrix_with_undo(engine, aligned_names, aligned_sequences);
    Ok(())
}
