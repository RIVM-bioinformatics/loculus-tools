/// Default maximum number of commands retained on the undo stack.
pub const DEFAULT_MAX_UNDO_DEPTH: usize = 2000;

/// Default maximum estimated heap byte budget for combined undo/redo history.
pub const DEFAULT_MAX_HISTORY_BYTES: usize = 256 * 1024 * 1024;

pub const MAX_SEARCH_RESULTS: usize = 10_000;

/// Matches the worker's SharedArrayBuffer capacity and bounds direct WASM calls.
/// TODO: we may need to revisit this later for a more logical max size of a viewport. i.e. Do we even want to support 200K columns in the viewport if a modern display can only show a few thousand (pixels) at a time? For now, this is a safe upper bound that matches the worker's buffer size.
pub(crate) const MAX_VIEWPORT_BYTES: usize = 80 * 200_000;

/// Maximum sequence count supported for in-browser MAFFT alignment.
/// Prevents unconstrained O(N²) pairwise distance calculation and FFT allocations
/// from exhausting 32-bit WASM linear memory.
pub const MAX_ALIGNMENT_SEQUENCES: usize = 1_000;

/// Maximum total residue count (across all sequences) supported for in-browser MAFFT alignment.
pub const MAX_ALIGNMENT_TOTAL_RESIDUES: usize = 5_000_000;

/// Maximum projected matrix cells (sequence count * max sequence length or aligned width)
/// supported for in-browser MAFFT alignment.
/// Prevents padded matrix allocations for extreme ragged/empty row combinations from exhausting 32-bit WASM memory.
pub const MAX_ALIGNMENT_OUTPUT_CELLS: usize = 500_000_000;
