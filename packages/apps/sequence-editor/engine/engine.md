# The Sequence-Editor Engine

This document describes the **Rust/WASM MSA engine**, which can also be seen as the "brain" of the sequence
editor.  
Here, it is described what the engine is, how it is implemented, how it is exposed
to JavaScript, and how it fits into the wider architecture.

> [!NOTE]
> **Scope:** This document covers the engine crate (`packages/apps/sequence-editor/engine/src/`) and its
> WASM boundary. The Web Worker bridge (`EngineWorker` / `AlignerWorker`), `EditorWorkerService`, the React UI, and the Canvas renderer are
> separate layers that *consume* the engine; they are referenced here only where
> they shape the engine's API.
>
> **For frontend developers:** If you only ever interact with the engine through
> JavaScript (never the Rust source), see the companion document
> [`engine-api.md`](./engine-api.md), which describes every WASM-exposed function
> from a pure JavaScript point of view.

---

## 1. What the Engine Is

The engine is a Rust crate (`sequence-editor`) compiled to WebAssembly via
`wasm-bindgen`. It is the single source of truth for the alignment data:

- It **owns** the entire alignment matrix in memory.
- It **parses** FASTA input into that matrix.
- It **mutates** the matrix (substitutions, insertions, deletions).
- It **maintains** transactional undo/redo history.
- It **extracts** windowed viewport slices for rendering.

Everything else in the system (the Web Worker, the React shell, the Canvas
renderer), is a consumer of the engine. The engine never touches the DOM, never renders, and never talks to the network.  
It is purely a synchronous in-memory data engine.

### Design goals

- **Performance:** Optimized for viral genomes (up to ~80 sequences × 200K base pairs, ~16MB raw matrix) with instant mutations and non-blocking rendering.
- **Zero-allocation scrolling:** A single reusable viewport buffer avoids
  per-scroll allocations.
- **Windowed access:** The frontend never has to deal with the whole matrix; it always works with a bounded slice to reduce memory usage and improve performance.
- **Simple, compact history:** Undo/redo via compact, reversible `UndoCommand`
  deltas and pointer swaps ($O(\text{affected cells/indices})$ memory) bounded by
  both depth (`2000`) and byte budget (`256 MiB`).

> [!NOTE]
> **If the intended usecase is ~16MB, why go through all this effort to make a separate engine instead of doing everything in the React app?**
>
> It's a fair question — at ~16MB the data trivially fits in memory, so why add a
> Rust/WASM layer and a Web Worker at all? The short answer is that the 16MB footprint only makes the *memory* trivial; it says nothing about the harder problems of *who owns the data*, *how edits stay consistent and atomic*, *how the UI stays responsive*, and *how the logic is verified*. The separate engine addresses these concerns. Concretely:
>
> 1. **Separation of concerns & testability:** Keeping the business logic
> (parsing, matrix layout, mutation logic, history) in a pure Rust crate
> decoupled from the UI makes it testable in isolation (see
> [section 7.1](#71-from-rust-native-tests)).
> 2. **Previous lessons:** In an earlier PoC of this project we implemented
> the same editing logic *inside* the React app, and it quickly became
> completely unmaintainable (by hand at least).
> 3. **A single source of truth for the alignment.** The sequence information,
> and all its derived information (e.g. `alignment_width`), lives in only
> one place: the engine. The React side can now only be concerned with
> the questions *how to render?* and *how to pass on interactions?*.
> 4. **Windowed access keeps the frontend cheap.** Because the engine owns the
> full matrix and only hands out bounded viewport slices, the entire React
> layer operates on O(visible cells) data. This is what makes the
> sliding-window Canvas renderer viable and keeps scrolling smooth no matter
> the size of the alignment (with some limits of course).
> 5. **The Web Worker model keeps the UI thread responsive.** All parsing, structural
> edits, compact undo/redo history recording, and search run synchronously in the
> worker, off the main thread, so a large FASTA parse or a structural insert
> across 80 sequences never drops a frame on the UI thread. Doing this in
> React would block rendering for a noticeable period.
> 6. **Computationally heavy features require speed.** Features such as 3-frame
> nucleotide→amino-acid translation, codon overlays, multi-match search, and
> progressive MAFFT re-alignment are computationally expensive. These actions
> gain significantly from a compiled implementation running off the main thread.

---

## 2. Where It Lives

```text
packages/apps/sequence-editor/
├── engine/
│   ├── Cargo.toml                # crate manifest (edition 2024, resolver 3)
│   ├── src/
│   │   ├── lib.rs                # thin #[wasm_bindgen] entrypoint & MsaEngine
│   │   ├── alphabets.rs          # IUPAC/gap/amino alphabets & 3-frame translation
│   │   ├── constants.rs          # history, search, viewport & alignment limits
│   │   ├── data_modification.rs  # DataModificationResult (Tsify) & track_modification
│   │   ├── errors.rs             # EditError, StructuredEngineError, ErrorContext (Tsify)
│   │   ├── viewport.rs           # update_viewport & codon_overlay
│   │   ├── alignment/            # MAFFT FFT-NS-1 realign, align_fasta, apply_aligned_fasta + tests.rs
│   │   ├── history/              # UndoCommand records, bounded stacks, undo/redo replay + tests.rs
│   │   ├── io/                   # FASTA parsing, load_fasta, gapped/ungapped export + tests.rs
│   │   ├── mutations/            # cell/column & row mutations, domain errors + tests.rs
│   │   ├── search/               # nucleotide/amino-acid/header search algorithms & queries + tests.rs
│   │   └── tests/                # shared helpers + root-layer/workflow unit tests
│   └── wasm/                     # wasm-pack build output (@rivm-loculus-tools/sequence-editor-wasm)
├── frontend/                     # reusable React/Vite library (@rivm-loculus-tools/sequence-editor)
└── frontend-demo/                # standalone demo app (@rivm-loculus-tools/sequence-editor-demo)
```

`src/lib.rs` acts as the thin `#[wasm_bindgen]` entrypoint: core primitives live
at the crate root, while domain logic lives in dedicated modules (`alignment`,
`history`, `io`, `mutations`, `search`), each with its own `tests.rs` module.
Root-layer and cross-module tests live under `src/tests/`.

The crate is configured in `Cargo.toml` as:

```toml
[package]
name = "sequence-editor"
version = "0.1.0"
edition = "2024"
resolver = "3"

[lib]
crate-type = ["cdylib", "rlib"]   # cdylib → .wasm; rlib → native tests

[dependencies]
wasm-bindgen = "0.2.125"
js-sys = "0.3.77"                 # requires 0.3.x; "0.2" resolves to an ancient broken version
serde-wasm-bindgen = "0.6"
mafft = { version = "0.2.0", default-features = false }  # pure-Rust MAFFT implementation
tsify = "0.5.8"                   # emits TS declarations for wire types into sequence_editor.d.ts

[dependencies.serde]
version = "1.0"
features = ["derive"]
```

> **Note:** `js-sys` requires `0.3.x` (any `0.3` release). Using
> `js-sys = "0.2"` resolves to an ancient `0.2.7` that will not compile against
> modern `wasm-bindgen`.

---

## 3. Core Data Structures

### 3.1 `MsaEngine`

The engine is a single `#[wasm_bindgen]` struct that owns all state:

```rust
pub const DEFAULT_MAX_UNDO_DEPTH: usize = 2000;
pub const DEFAULT_MAX_HISTORY_BYTES: usize = 256 * 1024 * 1024;

#[wasm_bindgen]
pub struct MsaEngine {
    pub(crate) nucleotide_sequences: Vec<Vec<u8>>, // the alignment matrix, row-major
    pub(crate) aminoacid_sequences: Vec<Vec<u8>>,  // lazily computed translation cache for active reading frame
    pub(crate) codon_overlay: Vec<Vec<u8>>,        // lazily computed per-base codon overlay cache
    pub(crate) include_codon_map: bool,            // whether codon_overlay() should return data
    pub(crate) include_translation_map: bool,      // whether translate() should return data
    pub(crate) reading_frame: Option<u8>,          // active 1-based reading frame (1, 2, or 3)
    pub(crate) names: Vec<String>,                 // one row identifier per sequence
    pub(crate) alignment_width: usize,             // global column count
    pub(crate) viewport_buffer: Vec<u8>,           // reusable slice buffer
    pub(crate) undo_stack: VecDeque<UndoCommand>,
    pub(crate) redo_stack: VecDeque<UndoCommand>,
    pub(crate) history_bytes: usize,
    pub(crate) max_undo_depth: usize,
    pub(crate) max_history_bytes: usize,
    pub(crate) revision: usize,
}
```

| Field | Purpose |
| ------- | --------- |
| `nucleotide_sequences` | The matrix. Each inner `Vec<u8>` is one sequence of ASCII bytes (`b'A'`, `b'-'`, ...). |
| `aminoacid_sequences` | Lazily populated condensed amino-acid translation cache for `reading_frame`; invalidated on reading-frame changes, applied mutations, `undo()`, `redo()`, `load_fasta()`, and `reset()`. |
| `codon_overlay` | Lazily populated full-width codon overlay cache for `reading_frame`; invalidated alongside `aminoacid_sequences`. |
| `include_codon_map` / `include_translation_map` | Feature flags controlling whether `codon_overlay()` / `translate()` compute and return non-empty buffers. |
| `reading_frame` | Currently selected 1-based reading frame (`Some(1..=3)` or `None`). Changing it clears both translation caches. |
| `names` | Row identifiers, parallel to `nucleotide_sequences`. |
| `alignment_width` | The global number of columns. Set from the longest sequence at load time. |
| `viewport_buffer` | A single reusable buffer for viewport extraction, pre-allocated to ~5000 bytes and grown on demand. |
| `undo_stack` / `redo_stack` | Bounded transactional edit history (`VecDeque` for O(1) oldest-entry FIFO eviction on `undo_stack`). |
| `history_bytes` | Exact sum of `UndoCommand::estimated_byte_size()` across `undo_stack` and `redo_stack`. |
| `max_undo_depth` / `max_history_bytes` | Dual history bounds (defaults `2000` commands and `256 MiB`). |
| `revision` | Monotonically wrapping counter incremented on applied mutations, non-empty loads, `undo()`, `redo()`, and `reset()`. |

### 3.2 `UndoCommand`

History is stored without `Clone` using compact reversible record structs and pointer swaps:

- **`Substitutions(SubstitutionRecord { positions: Vec<(usize, usize, u8)> })`**: `(row, col, base_to_restore)` tuples swapped in-place on `undo`/`redo`.
- **`HorizontalMove(HorizontalMoveRecord { rows, start_col, end_col, direction })`**: 1-column block rotation across `rows` over inclusive `[start_col, end_col]`.
- **`RowReorder(RowReorderRecord { inverse_order: Vec<usize> })`**: row permutation applied in-place via cycle decomposition (moving `Vec<u8>`/`String` headers without cloning bytes).
- **`InsertAtSubset(InsertAtSubsetRecord { target_rows, insertion_col, padded_short_rows, previous_alignment_width })`**: records target rows plus `(row_idx, orig_len)` only for ragged short rows padded before insertion.
- **`DeleteAtSubset(DeleteAtSubsetRecord { target_rows, column_index })`**: target rows had `b'-'` removed at `column_index` and `b'-'` appended at end.
- **`DeleteColumn(DeleteColumnRecord { column_index, removed_bases, previous_alignment_width })`**: stores 1 `Option<u8>` per row (`None` for short ragged rows).
- **`DeletedRow(DeletedRowRecord { row_indices, names, sequences, previous_alignment_width })`**: owns moved `names` and `sequences` on `undo_stack`; when undone onto `redo_stack`, clears `names`/`sequences` and retains only `row_indices` to re-delete.
- **`PrependedSequences(PrependedSequencesRecord { count, names, sequences, previous_alignment_width })`**: stores `count` only on `undo_stack`; when undone onto `redo_stack`, holds drained `names`/`sequences`.
- **`ReplaceMatrix(ReplacedMatrixRecord { sequences, previous_alignment_width })`**: swaps `nucleotide_sequences` via `std::mem::replace`/`std::mem::swap` for `realign` and `apply_aligned_fasta`.

`UndoCommand::estimated_byte_size(&self) -> usize` computes `size_of::<Self>()` plus heap capacities of owned vectors/strings. `push_to_undo_stack()` clears `redo_stack`, evicts oldest `undo_stack` entries via `pop_front()` until both `max_undo_depth` and `max_history_bytes` are satisfied, recomputes `history_bytes`, increments `revision`, and clears both `aminoacid_sequences` and `codon_overlay`.

### 3.3 `DataModificationResult`

Every data-modifying `MsaEngine` method delegates to `self.track_modification(...)` in `src/data_modification.rs` and returns `Result<DataModificationResult, StructuredEngineError>`:

```rust
#[derive(Clone, Copy, Debug, PartialEq, Eq, Serialize, Tsify)]
#[serde(rename_all = "camelCase")]
pub struct DataModificationResult {
    pub changed: bool,   // true iff revision advanced during the call
    pub revision: usize, // engine revision after the call
}
```

`DataModificationResult` derives `Tsify` and implements `WasmDescribe` / `IntoWasmAbi` via `tsify::Ts<Self>`, so `wasm-pack` emits its TypeScript interface directly into `wasm/sequence_editor.d.ts` while Rust callers and tests receive the plain struct.

---

## 4. The WASM Boundary API

All public methods are exposed to JavaScript via `wasm-bindgen`. The engine
returns `js_sys::Uint8Array` rather than raw `*const u8` pointers, because the
engine lives inside a Web Worker and raw pointers are only meaningful within
that worker's WASM linear memory. Wire types (`DataModificationResult`,
`StructuredEngineError`, `ErrorContext`, `InvalidCharacterContext`) derive
`tsify::Tsify` so TypeScript consumers share exact generated definitions.

### 4.1 Lifecycle

| Method | Signature (JS-facing) | Description |
|--------|----------------------|-------------|
| `new()` | `new MsaEngine()` | Construct an empty engine. |
| `reset()` | `reset(): DataModificationResult` | Reset the engine to its initial empty state, clearing all sequences, names, caches, reading frame, and undo/redo history while advancing `revision` (always reports `changed: true`). |

### 4.2 Loading

| Method | Signature | Description |
|--------|-----------|-------------|
| `load_fasta` | `load_fasta(fasta: string): DataModificationResult` | Validate and parse FASTA atomically; prepend sequences ahead of existing rows, update width, and record a compact `PrependedSequences` command if prior state exists. Returns `{ changed: false, revision }` for empty/whitespace-only input, or throws `StructuredEngineError` on invalid input. |

`load_fasta` behavior:

- Parses into temporary sequence/name buffers first. Only after the complete
  input is valid are sequences prepended ahead of existing rows;
  invalid input leaves the current engine state intact.
- If the engine already contains state (sequences or undo/redo history), a
  `PrependedSequences` command is recorded so the addition can be undone (`Ctrl+Z` / `Cmd+Z`).
  Initial load into a fresh or reset engine keeps `undo_depth == 0` and advances `revision`.
- Empty or whitespace-only input is a no-op that returns `{ changed: false, revision }`
  without modifying `revision`, `redo_stack`, `aminoacid_sequences`, or `codon_overlay`.
- Scans line by line. A line starting with `>` begins a new record; the complete
  trimmed header after `>` becomes the row name. Validation diagnostics use the
  first whitespace-delimited token as the sequence ID.
- Sequence lines are appended as **uppercased** ASCII bytes; internal whitespace
  is skipped. Sequences may span multiple lines.
- Sequence bodies accept only IUPAC nucleotide characters
  (`ACGTURYSWKMBDHVN`, either case) and `-`. Other characters, including
  non-ASCII characters, reject with `StructuredEngineError` code
  `InvalidAlphabet`. The `invalidCharacters` context array lists every
  occurrence across all records, with its sequence ID, invalid character,
  1-based sequence position, and 1-based input line. Scalar context fields
  mirror the first occurrence.
- Sequence data before the first header rejects with `InvalidFastaFormat`.
- The global `alignment_width` is updated to `max(existing_width, batch_width)`.
  Sequences are loaded as-is even if they differ in length — the engine does
  **not** enforce uniform length. Shorter sequences pad with spaces during
  viewport extraction. The caller can detect ragged alignments via `get_row_length`.
- Blank lines are ignored.
- Returns `DataModificationResult { changed, revision }`.

> **Assumption:** The input is expected to be *pre-aligned* (as provided by
> Loculus). The engine does not perform alignment itself.

### 4.3 Viewport, Translation, Codon Overlay, and Search

| Method | Signature | Description |
| -------- | ----------- | ------------- |
| `update_viewport` | `update_viewport(startRow, endRow, startCol, endCol): Uint8Array` | Validate inclusive bounds against `MAX_VIEWPORT_BYTES`, refill the reusable viewport buffer with full clamped rows padded with `b' '` to `alignment_width` (`rows * alignment_width` bytes), and return a `Uint8Array`. Returns an empty `Uint8Array` on empty matrix or invalid/oversized bounds. |
| `get_viewport_len` | `get_viewport_len(): number` | Bytes currently held in the viewport buffer. |
| `codon_overlay` | `codon_overlay(readingFrame: number): Uint8Array` | Validate 1-based `readingFrame` (`1`, `2`, or `3`), ensure the centralized `aminoacid_sequences` cache is up to date, and when `include_codon_map` is `true`, derive and return the flattened codon overlay (`sequence_count * alignment_width` bytes, incomplete leading/trailing codons marked `'X'`, short rows space-padded). |
| `get_aminoacid_sequences` | `get_aminoacid_sequences(readingFrame: number): Uint8Array` | Validate 1-based `readingFrame` (`1`, `2`, or `3`), ensure the centralized `aminoacid_sequences` cache is up to date, and return flattened fixed-width condensed amino-acid sequences regardless of `include_translation_map`. |
| `translate` | `translate(readingFrame: number): Uint8Array` | Validate 1-based `readingFrame` (`1`, `2`, or `3`), ensure the centralized `aminoacid_sequences` cache is up to date, and when `include_translation_map` is `true`, return flattened fixed-width condensed amino-acid sequences. |
| `search` | `search(query: string, readingMode: ReadingMode, readingFrame: number): SearchResult` | Case-insensitive search across the active sequence matrix (`Nucleotides` / `NucleotidesPlusAminoacids` search nucleotides; `AminoAcid` / `AminoAcidsCondensed` ensure the `readingFrame` amino-acid cache and search amino acids) plus UTF-8 record names, capped at `MAX_SEARCH_RESULTS` (`10_000`). |

**Viewport slice semantics:**

- Rows `[start_row, end_row]` **inclusive**; columns `[start_col, end_col]`
  **inclusive**.
- Row indices are clamped to the number of loaded sequences.
- Rust `update_viewport` writes every clamped row in full, right-padded with
  `b' '` (space) to `alignment_width`. `EngineWorker` slices visible columns
  `[startCol, endCol]` and pads columns past `alignment_width` with spaces so
  the UI receives a fixed-stride `rows * cols` buffer.
- If the engine is empty, `start_row > clamped_end_row`, `start_col > end_col`,
  or `rows * cols > MAX_VIEWPORT_BYTES`, an empty `Uint8Array` (`0` bytes) is
  returned.

### 4.4 Metadata & Reading-Frame Getters / Setters

| Method | Signature | Description |
| -------- | ----------- | ------------- |
| `get_sequence_count` | `(): number` | Number of loaded sequences. |
| `get_alignment_width` | `(): number` | Global column count (0 if empty). |
| `get_name` | `(row: number): string` | Row name, or `""` if out of range. |
| `get_base` | `(row: number, col: number): number` | Raw byte at `(row, col)`, or `0` if out of range. Useful for spot-checking cells. |
| `get_row_length` | `(row: number): number` | Length of a specific row, or `0` if invalid. Useful for detecting ragged alignments. |
| `get_reading_frame` | `(): number \| undefined` | Currently active 1-based reading frame (`1`, `2`, or `3`), or `undefined`. |
| `set_reading_frame` | `(frame?: number \| null): void` | Update reading frame; clears `aminoacid_sequences` and `codon_overlay` whenever the frame changes. |
| `get_include_codon_map` / `set_include_codon_map` | `(): boolean` / `(include: boolean): void` | Get or toggle whether `codon_overlay()` returns overlay data. |
| `get_include_translation_map` / `set_include_translation_map` | `(): boolean` / `(include: boolean): void` | Get or toggle whether `translate()` returns translated amino-acid data. |
| `undo_depth` | `(): number` | Number of commands on the undo stack. |
| `redo_depth` | `(): number` | Number of commands on the redo stack. |
| `get_revision` | `(): number` | Monotonic revision counter across applied edits, non-empty loads, `undo`, `redo`, and `reset`. |
| `get_history_bytes` | `(): number` | Estimated heap byte footprint across undo and redo stacks. |
| `get_max_undo_depth` | `(): number` | Configured maximum undo stack depth (default `2000`). |
| `set_max_undo_depth` | `(max_depth: number): void` | Set maximum undo stack depth and immediately evict oldest undo entries if exceeded. |
| `get_max_history_bytes` | `(): number` | Configured maximum history byte budget (default `256 MiB`). |
| `set_max_history_bytes` | `(max_bytes: number): void` | Set maximum history byte budget and immediately evict oldest entries if exceeded. |

### 4.5 FASTA Export

| Method | Signature | Description |
| -------- | ----------- | ------------- |
| `export_gapped_fasta` | `(): Uint8Array` | Serialize the full matrix as deterministic, unwrapped gapped FASTA. |
| `export_ungapped_fasta` | `(): Uint8Array` | Serialize the full matrix as deterministic, unwrapped ungapped FASTA (stripping all `-` gaps). |

Both methods return a `Uint8Array` of UTF-8 encoded FASTA bytes. Headers preserve their original UTF-8 text, while nucleotide sequence bodies contain ASCII characters (`ACGTURYSWKMBDHVN` and `-`). Records are emitted in current row order with `\n` line endings. An empty engine returns an empty buffer.

---

## 5. The Mutation Core

All mutation methods run **synchronously** on the worker thread. Each one
records an `UndoCommand` onto `undo_stack` *before* mutating, and clears the
`redo_stack` (a new edit invalidates the redo branch). The main thread only
sends a command and awaits an acknowledgment.

### 5.0 Editing constraints (the ruleset)

The mutation core is governed by a fixed set of editing constraints. These
constraints define exactly which combinations of actions are allowed and which
are rejected. Every mutation method below enforces them and returns a
`StructuredEngineError` (see [section 5.10](#510-structured-errors)) when a
constraint is violated, leaving the matrix **unchanged**
(all-or-nothing).

1. **Delete only gaps.** It is only possible to delete an item in the matrix if
   that item is the `-` (dash) character. Deleting any other character is not
   allowed.
   - To delete an IUPAC character, a user must first mutate it to `-`, then
     delete it.
   - Attempting to delete a non-`-` character is rejected with
    `EditError::DeleteNotGap` and the mutation is not applied.
2. **Insert only gaps.** It is only possible to insert a `-` (dash) character
   into the matrix. Inserting any other character is not allowed.
   - To insert an IUPAC character, a user must first insert a `-`, then mutate
     it to the desired IUPAC character.
   - The insert API has no `base` parameter — only `-` can ever be inserted.
3. **Mutate only between IUPAC and `-`.** It is only possible to mutate an
   IUPAC character to another IUPAC character or to `-`. Mutating any other
   character is not allowed.
   - Both the existing character at the target position **and** the new base
     must be IUPAC or `-`.
   - Attempting to mutate a character that is not IUPAC or `-` (either as the
     source or the destination) is rejected with `EditError::MutateNotIupac` and the
     mutation is not applied.
4. **Move only IUPAC into gaps, horizontally.** Moving a character within the
   matrix is allowed, but only IUPAC characters may be moved into the place of
   `-` characters.
   - A user cannot move `-` characters into the place of an IUPAC character.
   - A user *can* move IUPAC characters into the place of `-` characters (this
     shifts the `-` character).
   - Moving may only happen horizontally (within one row); vertical movement
     between rows is not allowed.
   - If there are no `-` characters in the row to accommodate the move, the
     action is rejected with `EditError::MoveNoGapTarget` and the move is not
     applied. If the selected block contains a non-IUPAC character, the action
     is rejected with `EditError::MoveNotIupac`.
5. **Rows may be reordered freely.** It is possible to reorder the rows in the
   matrix regardless of the characters present in those rows. Reordering has no
   character-based constraints.
   - The engine exposes `move_rows_up` / `move_rows_down` (a move-up/move-down
     direction parameter).
   - Multiple rows may be moved at the same time.
   - A move-up or move-down command applies a single move of one position for
     the specified rows. To move a row multiple positions, issue multiple
     commands.
6. **Subset delete pads targets at the end.** `delete_at_subset` applies only
   to the specified rows (in conjunction with rule 1). To keep matrix width
   unchanged, the rows that were the target of the delete have a `-` appended
   at the very end of the row.
7. **Subset insert pads non-targets at the end.** `insert_at_subset` applies
   only to the specified rows (in conjunction with rule 2). Target rows receive
   the `-` at the specified column index; non-target rows have a `-` appended
   at the very end of the row so that every row grows by exactly one column and
   the global alignment width increases by 1.
8. **`alignment_width` from the longest sequence.** `alignment_width` is set
   from the longest sequence loaded into the matrix (not the first).

### 5.1 `mutate_base(rows, cols, base)`

Simultaneous block character change (substitution) on a subset of rows and
columns.

- Only the cells in the Cartesian product of `rows` and `cols` are touched; all others are left unchanged.
- Out-of-range rows or columns are silently skipped.
- **Validation (Rule 3, [section 5](#50-editing-constraints-the-ruleset)):** The existing character at each target position must
  be an IUPAC nucleotide or `-`, **and** the new base must itself be an IUPAC
  nucleotide or `-`. If any target position contains a character that is
  neither, or the new base is neither, the method returns `EditError::MutateNotIupac`
  and **no rows are modified** (all-or-nothing).
- Records a `Substitutions` undo command capturing only the cells whose byte
  actually changed (`seq[c] != new_base`).
- If no cells are actually mutated (empty inputs, all out of range, or all
  targets already equal `new_base`), it is a no-op and leaves `undo_stack`,
  `redo_stack`, `revision`, `aminoacid_sequences`, and `codon_overlay` untouched.
- Returns `Ok(DataModificationResult)` on success (`changed: false` on no-op), or `Err(StructuredEngineError)` (`MutateNotIupac`) on validation failure.

### 5.2 `insert_at_subset(rows, col)`

Simultaneous gap insertion at a single column on a **subset** of rows. The
inserted character is always `-` (there is no `base` parameter).

- If the matrix is empty or no valid in-bounds row indices are provided, returns `Ok(DataModificationResult { changed: false, revision })` as a no-op.
- Target rows receive `-` at `col_idx` (ragged short rows are padded first and their original lengths saved in `padded_short_rows`).
- **Non-target rows have a `-` appended at the end** to keep matrix width
  consistent (they are not modified at `col_idx`).
- `alignment_width` is updated from the resulting row lengths.
- Records an `InsertAtSubset` undo command.
- Returns `Ok(DataModificationResult)` (no validation is needed since only `-` can be inserted).

### 5.3 `delete_at_subset(rows, col)`

Simultaneous deletion at a single column on a **subset** of rows.

- Only the in-bounds rows in `rows` where `col < seq.len()` are affected. The character at `col` is **removed**
  and a `-` is appended at the end to keep the row length unchanged.
- **Non-target rows are completely untouched** (no gap-fill, no modification).
- `alignment_width` is left unchanged.
- **Validation (Rule 1, [section 5](#50-editing-constraints-the-ruleset)):** The character at `col` in every in-bounds target row (`col < seq.len()`) must be
  `-`. If any target row has a non-`-` character, the method returns
  `EditError::DeleteNotGap` and **no rows are modified** (all-or-nothing).
- If no valid in-bounds target rows have a base at `col`, returns `Ok(DataModificationResult { changed: false, revision })` as a no-op.
- Records a `DeleteAtSubset` undo command.
- Returns `Ok(DataModificationResult)` on success, or `Err(StructuredEngineError)` (`DeleteNotGap`) on validation failure.

### 5.4 `delete_column(col)`

Delete a column from **every** row, shrinking `alignment_width` by 1.

- No-op (`changed: false`) if the matrix is empty or `col >= alignment_width`.
- This is the width-preserving inverse of a full-column insert.
- Records a `DeleteColumn` undo command storing one `Option<u8>` per row.
- Returns `Ok(DataModificationResult)`.

### 5.5 `move_horizontal(row_indices, col_indices, direction)`

Move a contiguous block of IUPAC characters horizontally by **1 position**
across one or more rows. Each call moves exactly 1 position; callers issue multiple
calls for multi-position moves.

- `col_indices` is treated as the range `[min, max]` — non-contiguous indices
  are clamped to their min/max.
- `row_indices` specifies the rows to move. Duplicate row indices are deduplicated
  while preserving order.
- **Left move:** validates all selected chars are IUPAC and the position to the
  left is `-`, then rotates the block left by 1 (the `-` moves to the end of
  the block).
- **Right move:** validates all selected chars are IUPAC and the position to the
  right is `-`, then rotates the block right by 1 (the `-` moves to the start
  of the block).
- Returns `Err(EditError::MoveNotIupac)` if any selected character is not IUPAC,
  or `Err(EditError::MoveNoGapTarget)` if the adjacent position is not `-` (all-or-nothing:
  if any target row fails validation, no row is modified).
- Out-of-range rows or rows shorter than the selected column range are skipped.
- Records a single `HorizontalMove` undo command for the entire multi-row operation.

### 5.6 Row reordering (`move_rows_relative`, `move_rows_grouped`, `move_rows_to_top`, `move_rows_to_bottom`, `move_rows_up`, `move_rows_down`)

Reorder rows without character constraints, updating both `sequences` and `names` together.

- `move_rows_relative(row_indices, delta)`:
  - Shifts each specified row by `delta` positions (`+` for down, `-` for up).
  - Partitions selection into contiguous blocks. Disjoint rows (e.g. `[1, 3, 8]` with delta `+1` -> `[2, 4, 9]`) preserve their spacing. Joined blocks (e.g. `[1, 2, 3]` with delta `+1` -> `[2, 3, 4]`) move as a unit.
  - Rows hitting boundaries are pinned while other unconstrained blocks continue shifting.
- `move_rows_up(row_indices)`: convenience wrapper calling `move_rows_relative(row_indices, -1)`.
- `move_rows_down(row_indices)`: convenience wrapper calling `move_rows_relative(row_indices, 1)`.
- `move_rows_grouped(row_indices, target_row)`:
  - Gathers the selected rows into a contiguous block placed starting at `target_row` (e.g. rows `[4, 5, 10]` with target `6` move to `6, 7, 8`).
  - Selected rows retain their relative internal order; surrounding unselected rows retain their relative order around the group.
  - Clamps `target_row` to `0..=(sequence_count - selected_count)`.
- `move_rows_to_top(row_indices)`: snaps and groups the selected rows at the top (index `0`).
- `move_rows_to_bottom(row_indices)`: snaps and groups the selected rows at the bottom (index `sequence_count - selected_count`).
- **Undo History & No-Op Rule**: Every row movement permutes rows in-place via cycle decomposition and records at most **one** `RowReorder { inverse_order }` undo command. If the resulting order is identical to the current order (e.g. attempting to move rows already at boundary), no undo entry is recorded and `changed: false` is returned.
- Returns `Ok(DataModificationResult)`.

### 5.7 Row Deletion (`delete_rows`)

`MsaEngine::delete_rows(&mut self, row_indices: &[usize]) -> Result<DataModificationResult, StructuredEngineError>`

- **Atomicity**: Deduplicates and bounds-checks `row_indices`. If no valid rows exist, returns `Ok(DataModificationResult { changed: false, revision })` without pushing an undo entry. Otherwise, moves deleted rows in ascending index order into `DeletedRow`.
- **Width recalculation**: Recomputes `alignment_width` from the maximum length of remaining rows, or `0` if all rows are removed.
- **Cache invalidation**: Clears `aminoacid_sequences` and `codon_overlay` via `push_to_undo_stack`.
- **Zero-row state**: The matrix safely supports `sequence_count == 0`; `undo()` restores all deleted rows and original width.

### 5.8 Sequence re-alignment (`realign`)

Re-aligns all loaded sequences across the whole matrix using the pure-Rust `mafft` crate (`AlignmentMode::FftNs2` with `ScoringModel::Dna` and `with_retree(1)` for FFT-NS-1).

- Safe no-op (`changed: false`) when fewer than 2 sequences are loaded (no undo entry recorded).
- Enforces size bounds (`MAX_ALIGNMENT_SEQUENCES = 1,000`, `MAX_ALIGNMENT_TOTAL_RESIDUES = 5,000,000`, and `MAX_ALIGNMENT_OUTPUT_CELLS = 500,000,000`) returning `InputTooLarge` if exceeded to prevent WASM linear memory exhaustion.
- Strips existing gap characters (`-`) prior to invoking MAFFT progressive alignment.
- Preserves all-gap or empty rows mid-edit, emitting them as uniform all-gap rows with length equal to the aligned width.
- Requires at least 2 sequences containing non-gap nucleotide residues; rejects with `EmptySequence` error before mutating state if fewer than 2 sequences have residues.
- Unaligned/ragged sequences are progressively aligned; `alignment_width` is updated to the maximum sequence length after alignment.
- Swaps the previous matrix into a `ReplaceMatrix` undo entry prior to mutating (or returns `changed: false` without recording if the aligned matrix is byte-for-byte identical), enabling complete multi-level transactional `undo()` and `redo()`.
- Invalidates and clears `aminoacid_sequences` and `codon_overlay` caches when the matrix changes so subsequent translated views reflect the new alignment coordinates.
- Returns `Ok(DataModificationResult)`.

### 5.9 External alignment integration (`apply_aligned_fasta` & `align_fasta`)

To support non-blocking and cancelable sequence re-alignment, the engine provides:
- Standalone `align_fasta(fasta_content: &str) -> Result<String, StructuredEngineError>`: Computes MAFFT FFT-NS-1 on an unaligned or gapped FASTA string, suitable for execution inside an ephemeral worker without initializing the full engine. Preserves all-gap rows and returns formatted FASTA or returns `StructuredEngineError` if UTF-8 encoding or validation fails.
- Method `apply_aligned_fasta(&mut self, fasta_content: &str, expected_revision: Option<usize>) -> Result<DataModificationResult, StructuredEngineError>`: Checks `expected_revision` first (returning `"StaleRevision"` before parsing FASTA if mismatched), then validates that sequence counts match, all aligned rows have uniform equal lengths, sequence headers and order match the current matrix, and ungapped residue identities are strictly conserved. If the resulting matrix is byte-for-byte identical to the current state (`names`, `sequences`, and `alignment_width`), returns `changed: false` and leaves history, `revision`, `aminoacid_sequences`, and `codon_overlay` untouched; otherwise swaps the previous matrix into a `ReplaceMatrix` command onto `undo_stack`, updates `alignment_width`, increments `revision`, and clears `aminoacid_sequences` and `codon_overlay`.

### 5.10 Structured errors

WASM-facing data-modifying methods return `Result<DataModificationResult, StructuredEngineError>`, and `translate` / `codon_overlay` / `get_aminoacid_sequences` / `search` / FASTA export / standalone `align_fasta` return `Result<_, StructuredEngineError>`. The private `MutateError`, `DeleteError`, `MoveError` (in `src/mutations/errors.rs`), and `TranslateError` (in `src/alphabets.rs`) variants preserve the failing coordinates, base, direction, or reading frame. Their conversions produce a stable error code, readable message, and optional `ErrorContext` fields.

```rust
#[derive(Clone, Debug, PartialEq, Eq, Serialize, Tsify)]
pub struct StructuredEngineError {
  pub code: String,
  pub message: String,
  pub context: Option<Box<ErrorContext>>,
}

#[derive(Clone, Debug, Default, PartialEq, Eq, Serialize, Tsify)]
pub struct ErrorContext {
  pub row: Option<usize>,
  pub col: Option<usize>,
  pub base: Option<String>,
  pub frame: Option<u8>,
  pub mode: Option<String>,
  pub direction: Option<String>,
  pub sequence_id: Option<String>,
  pub position: Option<usize>,
  pub line: Option<usize>,
  pub invalid_char: Option<String>,
  pub byte: Option<u8>,
  pub invalid_characters: Option<Vec<InvalidCharacterContext>>,
}

#[derive(Clone, Debug, PartialEq, Eq, Serialize, Tsify)]
pub struct InvalidCharacterContext {
  pub sequence_id: String,
  pub position: usize,
  pub line: usize,
  pub invalid_char: String,
  pub byte: Option<u8>,
}
```

The types derive `serde::Serialize` and `tsify::Tsify`; `From<StructuredEngineError> for JsValue`
uses `serde_wasm_bindgen` so wasm-bindgen throws the plain structured object while
`tsify` emits matching TypeScript interfaces (`StructuredEngineError`,
`ErrorContext`, `InvalidCharacterContext`) into `wasm/sequence_editor.d.ts`.
Context is boxed (`Option<Box<ErrorContext>>`) to keep the error type compact
and avoid oversized `Result` types, while serializing identically to JavaScript.
Optional context fields are omitted when absent.

| Code | Meaning | Context |
| ---------- | ------- | --------- |
| `DeleteNotGap` | Attempted to delete a non-`-` character. | `row`, `col`, `base` |
| `MutateNotIupac` | Target or replacement character is not IUPAC or `-`. | `row`, `col`, and/or `base` |
| `MoveNotIupac` | Selected block contains a non-IUPAC character. | `row`, `col`, `base` |
| `MoveNoGapTarget` | No adjacent gap or alignment boundary reached. | `row`, `col`, `direction`, and optional `base` |
| `InvalidReadingFrame` | `translate`, `codon_overlay`, `get_aminoacid_sequences`, or `search` requested a frame outside 1, 2, or 3. | `frame` |
| `InvalidAlphabet` | Sequence contains characters outside IUPAC nucleotides and `-`. | `invalidCharacters` lists every occurrence; scalar fields mirror the first |
| `InvalidFastaFormat` | Sequence data appears before a FASTA header. | `line` |
| `InvalidUtf8` | Sequence could not be encoded as UTF-8 during `align_fasta`. | `sequenceId` |
| `StaleRevision` | `apply_aligned_fasta` received an `expected_revision` that does not match `self.revision`. | None |
| `AlignmentMismatch` | `apply_aligned_fasta` sequence count, lengths, headers, or residues do not match the current matrix. | `row`, `sequenceId` on residue mismatch |
| `EmptySequence` | Fewer than 2 sequences contain nucleotide residues for alignment. | `row`, `sequenceId` |
| `InputTooLarge` | Matrix or alignment exceeds `MAX_ALIGNMENT_*` limits. | None |
| `AlignmentFailed` | MAFFT returned an invalid aligned sequence set. | None |
| `SerializationError` | `search` failed to serialize its `SearchResult` across the WASM boundary. | None |

---

## 6. Undo / Redo

The engine maintains bounded `VecDeque<UndoCommand>` stacks (`undo_stack` and `redo_stack`) in `src/history/`. Every applied mutation pushes onto `undo_stack` via `push_to_undo_stack()`, clears `redo_stack`, evicts oldest entries in FIFO order when `max_undo_depth` (`2000`) or `max_history_bytes` (`256 MiB`) would be exceeded, recomputes `history_bytes`, increments `revision`, and clears `aminoacid_sequences` and `codon_overlay`.

### 6.1 `undo(): DataModificationResult`

Pops the most recent command (`pop_back()`) via `history::apply_undo_action()` and reverses it in-place:

- **`Substitutions`**: swaps `(row, col, target_base)` in-place inside `positions` with zero heap allocations (filtering out-of-bounds entries via compaction); leaves `revision` unchanged (`changed: false`) if zero cells were in-bounds.
- **`HorizontalMove` / `RowReorder` / `InsertAtSubset` / `DeleteAtSubset` / `DeleteColumn` / `DeletedRow` / `PrependedSequences` / `ReplaceMatrix`**: applies the exact compact inverse in-place or via pointer swaps (`DeletedRow` moves restored rows back into the matrix and keeps only `row_indices` on `redo_stack`; `PrependedSequences` drains prepended rows onto `redo_stack`; `ReplaceMatrix` swaps buffers via `std::mem::swap`).

Recomputes `history_bytes`, enforces `max_history_bytes` across both stacks, increments `revision`, and clears `aminoacid_sequences` and `codon_overlay`. Specifically:

- If the reverse command's `estimated_byte_size()` alone exceeds `max_history_bytes`, `redo_stack` is cleared and the oversized redo entry is not pushed (preserving earlier `undo_stack` entries while preventing older redo entries from skipping over the un-recorded undone step).
- Otherwise, the reverse command is pushed onto `redo_stack`, `history_bytes` is recomputed, and if `history_bytes > max_history_bytes`, oldest `undo_stack` entries are evicted first (`pop_front()`), followed by oldest `redo_stack` entries (`pop_front()`) if `undo_stack` is empty.

Returns `Ok(DataModificationResult { changed, revision })` (`changed: true` if an undo was applied, `changed: false` if the undo stack was empty or degenerate).

### 6.2 `redo(): DataModificationResult`

Symmetric to `undo`. Pops from `redo_stack`, re-applies the forward edit in-place via `history::apply_redo_action()`, pushes the reverse command back to `undo_stack` while enforcing `max_undo_depth` and `max_history_bytes` (clearing `undo_stack` without pushing if the command itself exceeds `max_history_bytes` or `max_undo_depth == 0`, otherwise evicting oldest `undo_stack` then oldest `redo_stack` entries as needed), recomputes `history_bytes`, increments `revision`, and clears `aminoacid_sequences` and `codon_overlay`.

Returns `Ok(DataModificationResult { changed, revision })` (`changed: true` if a redo was applied, `changed: false` if the redo stack was empty or degenerate).

### 6.3 Invariants

- No-op mutations return `changed: false` and leave `undo_stack`, `redo_stack`, `revision`, `aminoacid_sequences`, and `codon_overlay` untouched.
- A new applied edit after an undo clears `redo_stack` (the redo branch is invalidated).
- `history_bytes` is always recomputed from `undo_stack` + `redo_stack` so payload transitions (`DeletedRow`, `PrependedSequences`, `ReplaceMatrix`) never drift, and `get_history_bytes() <= get_max_history_bytes()` holds across `push_to_undo_stack()`, `undo()`, `redo()`, `set_max_undo_depth()`, and `set_max_history_bytes()`.
- `undo()` and `redo()` clear both `aminoacid_sequences` and `codon_overlay` so translated and overlay views remain consistent with restored nucleotide states.

---

## 7. How to Interact With the Engine

### 7.1 From Rust (native tests)

The engine is a normal Rust crate and can be exercised directly. Unit tests live
in `<domain>/tests.rs` and `src/tests/`. Run with:

```bash
cargo test          # from packages/apps/sequence-editor/engine/
```

A minimal native usage:

```rust
let mut e = MsaEngine::new();
let loaded = e.load_fasta(">seq1\nATGCATGC\n>seq2\nATGGTG-A").unwrap();
assert!(loaded.changed);
assert_eq!(e.get_sequence_count(), 2);
assert_eq!(e.get_alignment_width(), 8);

// Mutation, undo, and redo methods return Result<DataModificationResult, StructuredEngineError>.
let mutated = e.mutate_base(&[0], &[3], b'G').unwrap();
assert!(mutated.changed);
assert_eq!(e.get_base(0, 3), b'G');
assert!(e.undo().unwrap().changed);
assert_eq!(e.get_base(0, 3), b'C');

// Attempting to delete a non-gap returns a structured error.
let err = e.delete_at_subset(&[0], 0).unwrap_err(); // col 0 is 'A', not '-'
assert_eq!(err.code, "DeleteNotGap");
assert_eq!(err.context.unwrap().base.as_deref(), Some("A"));
assert_eq!(e.get_base(0, 0), b'A'); // unchanged
```

### 7.2 From JavaScript (via WASM)

The engine is compiled via the monorepo build script (which runs `wasm-pack` and
rewrites the generated package name to `@rivm-loculus-tools/sequence-editor-wasm`):

```bash
pnpm build-wasm
```

The generated bindings in `engine/wasm/sequence_editor.d.ts` expose the methods
described in [section 4](#4-the-wasm-boundary-api) plus the Tsify-generated wire
interfaces (`DataModificationResult`, `StructuredEngineError`, `ErrorContext`,
`InvalidCharacterContext`). Note that `&[usize]` maps to `Uint32Array | number[]`
in the JS bindings.

### 7.3 From the Web Worker (the intended production path)

The engine instance is owned by `EngineWorker`
(`frontend/src/classes/workers/EngineWorker/EngineWorker.ts`), exposed to the
main thread via Comlink and wrapped by `EditorWorkerService`
(`frontend/src/classes/services/EditorWorkerService/EditorWorkerService.ts`).
The UI never calls the WASM module directly:

1. `EngineWorker` lazily and idempotently initializes the WASM module and
   constructs a single `MsaEngine` instance.
2. Mutating methods forward directly to `MsaEngine` and return
   `Promise<DataModificationResult>`; thrown `StructuredEngineError` objects
   propagate across Comlink and are narrowed on the main thread via
   `EngineErrorUtil.isStructuredEngineError()`.
3. `viewport()` and `translate()` slice visible columns from the engine's
   full-row buffers and optionally attach `codon_overlay` bytes.
4. `EditorWorkerService.realign()` runs standalone `align_fasta()` inside an
   ephemeral `AlignerWorker` so alignment can be cancelled without blocking or
   corrupting `EngineWorker`, then commits via `applyAlignedFasta(fasta, startRevision)`.

---

## 8. How the Engine Fits the Architecture

```text
[ React UI (SequenceEditor) ]
           │ queued Comlink commands
           ▼
[ EditorWorkerService ] ──spawns──► [ AlignerWorker (ephemeral MAFFT) ]
           │ Comlink proxy
           ▼
   [ EngineWorker ] ──owns──► [ Rust WASM Engine (MsaEngine) ]
           │
           ▼ (Uint8Array slices + DataModificationResult)
  [ 2D Canvas Render Loop ]
```

- **Rust/WASM (the engine)** — the brain: matrix, mutation math, parsing,
  translation, codon overlay, search, MAFFT alignment, and history.
- **Web Workers (`EngineWorker` & `AlignerWorker`)** — own WASM instances off
  the main thread so parsing, mutations, search, translation, and alignment
  never block the UI or render loop.
- **`EditorWorkerService`** — serializes commands, handles cancellation, and
  surfaces `StructuredEngineError` messages to the store.
- **React + 2D Canvas (`SequenceEditor`)** — high-level UI state, selection,
  keyboard shortcuts, and virtualized canvas rendering.

---

## 9. Performance Characteristics

- **Viewport extraction** reuses a pre-allocated buffer (avoiding per-scroll
  allocations) and returns clamped full rows for fast typed-array slicing in
  `EngineWorker`.
- **Substitutions** are O(changed cells) and record O(changed cells) undo data.
- **Structural edits** record compact O(affected rows/cells) deltas or O(1)
  pointer swaps (`ReplaceMatrix`, `DeletedRow`, `PrependedSequences`), bounded by
  `max_undo_depth` (`2000`) and `max_history_bytes` (`256 MiB`).
- **Translation & codon overlay** are lazily computed per active reading frame
  and cached until the matrix or reading frame changes.

---

## 10. Current Status

| Area | Status |
| ------ | -------- |
| Modular Rust engine (`src/lib.rs` + root primitives + domain modules) | ✅ Done |
| Core data structures & memory layout (`MsaEngine`, reusable viewport buffer) | ✅ Done |
| WASM boundary API & Tsify wire types (`DataModificationResult`, `StructuredEngineError`, `ErrorContext`, `InvalidCharacterContext`) | ✅ Done |
| Mutation core (`mutate_base`, `insert_at_subset`, `delete_at_subset`, `delete_column`, `delete_rows`, `move_horizontal`, `move_rows_*`) | ✅ Done |
| Undo/Redo (9 compact `UndoCommand` variants + bounded `VecDeque` depth/byte eviction) | ✅ Done |
| FASTA import/export (atomic validation, gapped & ungapped export) | ✅ Done |
| MAFFT FFT-NS-1 alignment (`realign`, `align_fasta`, `apply_aligned_fasta`) | ✅ Done |
| Amino-acid translation & codon overlay (`translate`, `codon_overlay`, 1-based reading frames) | ✅ Done |
| Search (nucleotides, cached amino acids, UTF-8 record names) | ✅ Done |
| Comlink Web Worker bridge (`EngineWorker`, `AlignerWorker`, `EditorWorkerService`) & 2D Canvas renderer | ✅ Done (in `frontend/`) |

The engine covers the core alignment matrix, FASTA I/O, mutation core, bounded
undo/redo history, 3-frame translation/codon overlays, search, and MAFFT
re-alignment. The Comlink worker bridge (`EngineWorker`, `AlignerWorker`),
`EditorWorkerService`, and 2D Canvas renderer live in `frontend/`.

---

## 11. Known Limitations & Future Work

- **Ragged alignments:** `load_fasta` does not enforce uniform row length; the
  caller must detect and handle raggedness via `get_row_length`.
- **Untyped search wire return:** `MsaEngine::search` returns
  `Result<JsValue, StructuredEngineError>` — errors are typed, but the `Ok`
  payload (`SearchResult`) is still an untyped `JsValue` rather than a
  Tsify-generated wire interface.
- **Full-row viewport extraction:** Rust `update_viewport` currently writes
  full clamped rows padded to `alignment_width` and relies on `EngineWorker` to
  slice the visible column range `[startCol, endCol]`.
- **Amino-acid editing & gap-insensitive search:** Editing remains
  nucleotide-based, and search currently performs exact case-insensitive
  matching (no gap-insensitive motif matching yet).
