# Engine API — Frontend Developer Guide

This document is written for **frontend developers** who will interact with the
sequence-editor engine **only through JavaScript/TypeScript** — you never need to
look at or touch the Rust code. It describes every function available to you,
what arguments they take, what they return, and how to use them correctly.

> **Companion documents**
>
> - [`engine.md`](./engine.md) — how the engine is implemented internally (Rust).
> - [`README.md`](../README.md) — how to build and run the app.

---

## 1. How You Talk to the Engine

You never call the Rust/WASM functions directly from React components. The
engine lives inside `EngineWorker` (a Web Worker wrapped with Comlink so
parsing, mutations, translation, search, and undo never block the UI thread),
and frontend code interacts with it through the singleton `EditorWorkerService`
resolved from `tsyringe`:

```ts
import { container } from 'tsyringe';
import { EditorWorkerService } from '../../../classes/services/EditorWorkerService';

const editorService = container.resolve(EditorWorkerService);
// editorService.initialize(), editorService.loadFasta(...), editorService.viewport(...), editorService.mutate(...), ...
```

Every method is **asynchronous**, serialized through `EditorWorkerService`'s
command queue, and supports an optional `AbortSignal`. Mutating commands return
a Tsify-generated `DataModificationResult`:

```ts
export interface DataModificationResult {
  /** Whether the call changed engine data, i.e. the `revision` advanced. */
  changed: boolean;
  /** Engine revision after the call. */
  revision: number;
}
```

### The `EngineWorkerApi` shape

Wire types (`DataModificationResult`, `StructuredEngineError`, `ErrorContext`,
`InvalidCharacterContext`) are generated from Rust via `tsify` into
`@rivm-loculus-tools/sequence-editor-wasm` and re-exported from
`frontend/src/models/editor.models.ts`.

```ts
interface EngineWorkerApi {
  initialize: () => Promise<void>;
  load: (fastaContent: string) => Promise<DataModificationResult>;
  reset: () => Promise<DataModificationResult>;
  viewport: (bounds: ViewportBounds, overlayReadingFrame?: number) => Promise<EngineViewportResult>;
  translate: (bounds: ViewportBounds, readingFrame: number) => Promise<EngineViewportResult>;
  search: (query: string, readingMode: READING_MODE, readingFrame: number) => Promise<EngineSearchResult>;
  mutate: (rows: number[], columns: number[], base: string) => Promise<DataModificationResult>;
  insert: (rows: number[], column: number) => Promise<DataModificationResult>;
  delete: (rows: number[], column: number) => Promise<DataModificationResult>;
  deleteColumn: (column: number) => Promise<DataModificationResult>;
  deleteRows: (rows: number[]) => Promise<DataModificationResult>;
  moveHorizontal: (rows: number[], columns: number[], direction: MoveDirection) => Promise<DataModificationResult>;
  moveRows: (rows: number[], options: MoveRowsOptions) => Promise<DataModificationResult>;
  moveRowsRelative: (rows: number[], delta: number) => Promise<DataModificationResult>;
  moveRowsGrouped: (rows: number[], targetRow: number) => Promise<DataModificationResult>;
  moveRowsToTop: (rows: number[]) => Promise<DataModificationResult>;
  moveRowsToBottom: (rows: number[]) => Promise<DataModificationResult>;
  moveRowsUp: (rows: number[]) => Promise<DataModificationResult>;
  moveRowsDown: (rows: number[]) => Promise<DataModificationResult>;
  applyAlignedFasta: (fasta: string, expectedRevision?: number) => Promise<DataModificationResult>;
  undo: () => Promise<DataModificationResult>;
  redo: () => Promise<DataModificationResult>;
  meta: () => Promise<EngineMeta>;
  name: (row: number) => Promise<string>;
  exportGappedFasta: () => Promise<string>;
  exportUngappedFasta: () => Promise<string>;
}
```

> **Note:** On `EditorWorkerService`, `load` is exposed as `loadFasta`, `meta`
> as `getMetaData`, `moveHorizontal` accepts `EDITOR_DIRECTION`, and `realign`
> / `cancelRealign` orchestrate off-thread MAFFT alignment in an ephemeral
> `AlignerWorker`.

---

## 2. Lifecycle & State

### `initialize(): Promise<void>`

Idempotently instantiates the WASM module and constructs the `MsaEngine` inside
`EngineWorker`. Safe to call multiple times; concurrent callers share a single
initialization promise.

```ts
await editorService.initialize();
```

### `reset(): Promise<DataModificationResult>`

Resets the engine to its initial empty state, clearing all sequences, names,
matrix width, viewport buffer, reading frame, amino-acid translations, codon
overlay cache, and undo/redo stacks. Advances `revision` and resolves with
`{ changed: true, revision }`.

```ts
const { changed, revision } = await editorService.reset();
```

---

## 3. Loading Data

### `load(fasta: string): Promise<DataModificationResult>`

*(Exposed as `editorService.loadFasta(fasta, abortSignal?)`.)*

Parses FASTA content into the engine and resolves with
`DataModificationResult` (`changed: true` when sequences were loaded,
`changed: false` for empty or whitespace-only no-op input).

```ts
const result = await editorService.loadFasta('>seq1\nATGCATGC\n>seq2\nATGGTG-A');
console.log(result.changed, result.revision); // true, 1
```

**Behavior to know:**

- Calling `load` **prepends** parsed sequences in order ahead of any existing rows.
- If the engine already contains state (sequences or undo/redo history), a
  compact `PrependedSequences` command is recorded before prepending, making the addition
  undoable via `undo()`. An initial load into a fresh or reset engine keeps
  `undoDepth === 0` while advancing `revision` and clearing translation/overlay caches.
- Calling `load` with empty or whitespace-only input is a no-op that returns
  `{ changed: false, revision }` without modifying `revision`, `redoDepth`, or
  the translation/codon-overlay caches.
- The global alignment width updates to `max(existing_width, batch_width)`.
- Sequence bytes are uppercased; internal whitespace is skipped; sequences may
  span multiple lines.
- Sequence bodies accept only IUPAC nucleotides (`ACGTURYSWKMBDHVN`, either
  case) and `-`. Any other character rejects the entire load with a
  `StructuredEngineError` code of `InvalidAlphabet`. Its message and context
  identify the sequence, invalid character, 1-based sequence position, and
  1-based input line. A rejected load preserves the existing data and history.
- Sequence data before the first `>` header rejects with
  `InvalidFastaFormat`.
- The row name is the complete trimmed header after `>`, including any
  description. Validation diagnostics identify the sequence by its first
  whitespace-delimited token.
- The input is expected to be **pre-aligned**. The engine does not enforce
  uniform row length — use `meta()` and `name()` to inspect the result.

---

## 4. Reading Data

### `meta(): Promise<EngineMeta>`

Returns overall alignment metadata:

```ts
interface EngineMeta {
  alignmentWidth: number; // global alignment width (columns)
  redoDepth: number;      // commands currently on the redo stack
  revision: number;       // increments mutation/undo/redo/reset counter
  sequenceCount: number;  // number of loaded sequences (rows)
  undoDepth: number;      // commands currently on the undo stack
}
```

Use this to size scroll areas, enable/disable Undo/Redo buttons, etc.

### `name(row: number): Promise<string>`

Returns the name/identifier of a given row, or `""` if the row index is out of
range.

```ts
const name = await engine.name(0); // e.g. "seq1"
```

### `viewport(bounds, overlayReadingFrame?): Promise<EngineViewportResult>`

Fetches a windowed slice of the nucleotide alignment. When
`overlayReadingFrame` (`1`, `2`, or `3`) is passed, the engine also computes
(or reuses the cached) full-width codon overlay and attaches it as
`aminoAcidCodonOverlay`.

```ts
interface ViewportBounds {
  startRow: number;
  endRow: number;
  startCol: number;
  endCol: number;
}

interface EngineViewportResult {
  aminoAcidCodonOverlay?: Uint8Array; // full row-major codon overlay when requested
  rows: number;                       // rows actually present in `bytes`
  cols: number;                       // columns per row
  startRow: number;                   // row index of the first row in the slice
  startCol: number;                   // column index of the first column in the slice
  bytes: Uint8Array;                  // the raw slice data (row-major)
}
```

**Slice semantics:**

- Rows `[startRow, endRow]` and columns `[startCol, endCol]` are **inclusive**.
- Every row contributes exactly `cols` bytes, so you can index
  `bytes[row * cols + col]` directly (`bytes.length === rows * cols`).
- Columns beyond the end of a sequence or `alignmentWidth` are padded with
  **space** (`0x20`).
- Bounds must be non-negative safe integers with `startRow <= endRow` and
  `startCol <= endCol`; `EngineWorker` rejects invalid or unordered bounds with
  an `Error`.
- Rows beyond `sequenceCount` are clamped; when `startRow >= sequenceCount` (or
  the engine is empty), `rows` is `0` and `bytes` is empty.
- The returned `bytes` is a **standalone copy** — you own it and it will not be
  overwritten by later calls.

**Interpreting the bytes:** each byte is an ASCII character code. Common values:

| Byte | Char | Meaning |
| ------ | ------ | --------- |
| `0x41` | `A` | Adenine |
| `0x43` | `C` | Cytosine |
| `0x47` | `G` | Guanine |
| `0x54` | `T` | Thymine |
| `0x2D` | `-` | Gap |
| `0x20` | ` ` | Padding (beyond sequence end) |

```ts
const { bytes, rows, cols } = await editorService.viewport({
  startRow: 0, endRow: 2, startCol: 0, endCol: 7,
});
// bytes.length === rows * cols
const baseAt = (row: number, col: number) =>
  String.fromCharCode(bytes[row * cols + col]);
```

### `translate(bounds, readingFrame): Promise<EngineViewportResult>`

Fetches a windowed slice of the condensed amino-acid translation for 1-based
`readingFrame` (`1`, `2`, or `3`). Incomplete leading/trailing codons are
marked `'X'`, and shorter rows are right-padded with ASCII space (`0x20`).

### `search(query, readingMode, readingFrame): Promise<EngineSearchResult>`

Runs case-insensitive search across the sequence matrix matching `readingMode`
(nucleotides for `NUCLEOTIDE` and `NUCLEOTIDE_PLUS_AMINO_ACIDS`; translated
amino acids for `readingFrame` `1`, `2`, or `3` for `AMINO_ACIDS` and
`AMINO_ACIDS_CONDENSED`) together with UTF-8 record names, capped at `10_000`
matches (`truncated: true` when clipped).

### `exportGappedFasta(): Promise<string>`

Serializes the full alignment as deterministic, unwrapped gapped FASTA.
Records are emitted in current row order with `\n` line endings. An empty
engine resolves with an empty string.

```ts
const fasta = await engine.exportGappedFasta();
```

### `exportUngappedFasta(): Promise<string>`

Serializes the full alignment as deterministic, unwrapped ungapped FASTA by
stripping all gap characters (`-`) from every sequence. Records are emitted in
current row order with `\n` line endings. An empty engine resolves with an empty
string.

```ts
const ungappedFasta = await engine.exportUngappedFasta();
```

---

## 5. Editing Data

All edit methods are **asynchronous** and resolve to a `DataModificationResult`
(`{ changed: boolean; revision: number }`), where `changed` is `true` when the
engine state actually changed and `false` for a no-op. After an applied edit
(`result.changed`), refetch metadata and the affected viewport to see the new
state.

### 5.0 Editing constraints (the ruleset)

The engine enforces a fixed set of editing constraints. Any edit that violates
one of them is rejected with an error code (see [section 8](#8-error-handling)) and **no rows are modified**
(all-or-nothing). The rules are:

1. **Delete only gaps.** You can only delete a `-` (dash) character. To delete
   an IUPAC character, first `mutate()` it to `-`, then `delete()` it.
2. **Insert only gaps.** You can only insert a `-` character. To insert an
   IUPAC character, first `insert()` a `-`, then `mutate()` it to the desired
   base. The `insert()` method has no `base` parameter.
3. **Mutate only between IUPAC and `-`.** Both the existing character at the
   target position and the new `base` must be an IUPAC nucleotide or `-`.
4. **Move only IUPAC into gaps, horizontally.** You can move IUPAC characters
   into the place of `-` characters, but never `-` into the place of IUPAC
   characters, and only within a single row. A move requires a `-` adjacent to
   the block in the move direction.
5. **Rows may be reordered freely.** `moveRowsUp` / `moveRowsDown` have no
   character-based constraints. Each call moves the specified rows by exactly
   one position.
6. **Subset delete pads targets at the end.** `delete()` only affects the
   specified rows; those rows get a `-` appended at the end to keep width
   unchanged.
7. **Subset insert pads non-targets at the end.** `insert()` only affects the
   specified rows; non-target rows get a `-` appended at the end so every row
   grows by one column and the alignment width increases by 1.
8. **`alignment_width` from the longest sequence.** The alignment width is set
   from the longest loaded sequence.

### `mutate(rows: number[], columns: number[], base: string): Promise<DataModificationResult>`

Changes the base across a target shape defined by a subset of rows and columns. Rows and columns not listed are
untouched.

```ts
const result = await editorService.mutate([0, 1], [3], 'G'); // set col 3 to 'G' on rows 0 and 1
await editorService.mutate([0, 1], [1, 2, 3], 'N'); // set cols 1..=3 to 'N' on rows 0 and 1
```

- `rows` — array of row indices to change.
- `columns` — array of column indices to change.
- `base` — a single character (e.g. `"A"`, `"G"`, `"-"`). Only the first
  character's code point is used.
- Out-of-range rows/columns and cells already equal to `base` are silently skipped; if no cell changes, resolves with `changed: false` as a no-op.
- The entire operation is recorded as a single compact `Substitutions` transaction in the undo stack.

**Validation (Rule 3, [section 5](#50-editing-constraints-the-ruleset)):** The existing character at each target position must be
an IUPAC nucleotide (`A`, `C`, `G`, `T`, `U`, `R`, `Y`, `S`, `W`, `K`, `M`,
`B`, `D`, `H`, `V`, `N`) or a gap (`-`), **and** the `base` being written must
itself be an IUPAC nucleotide or a gap (`-`). If any target position contains a
character that is neither, or `base` is neither, the promise rejects with error
code `"MutateNotIupac"` and **no rows are modified** (all-or-nothing).

### `insert(rows: number[], col: number): Promise<DataModificationResult>`

Inserts a gap (`-`) at a single column on a **subset** of rows. The inserted
character is always `-` — there is no `base` parameter. Target rows receive the
gap at `col_idx`; **non-target rows have a `-` appended at the end** to keep
matrix width consistent. The alignment width increases by 1. Returns
`changed: false` as a no-op if the matrix is empty or no valid in-bounds row
indices are passed.

```ts
await editorService.insert([0, 1], 2);
// row 0,1 get '-' at col 2; all other rows get '-' appended at end
```

- `rows` — array of row indices to receive the gap at `col_idx`.
- `col` — the column index where the gap is inserted in target rows.

### `delete(rows: number[], col: number): Promise<DataModificationResult>`

Deletes a column on a **subset** of rows. Only the rows in `rows` are affected:
the character at `col` is removed and a `-` is appended at the end to keep the
row length unchanged. **Non-target rows are completely untouched.** Returns
`changed: false` as a no-op if no valid in-bounds target rows have a base at
`col`.

```ts
await editorService.delete([0, 2], 1);
```

**Validation (Rule 1, [section 5](#50-editing-constraints-the-ruleset)):** The character at `col` in every in-bounds target row must be
gap (`-`). If any target row has a non-`-` character at that position, the
promise rejects with error code `"DeleteNotGap"` and **no rows are modified**
(all-or-nothing). To delete an IUPAC character, first mutate it to `-` via
`mutate()`, then call `delete()`.

### `deleteColumn(col: number): Promise<DataModificationResult>`

Deletes a column from **every** row, shrinking the alignment width by 1. This is
the width-shrinking inverse of a full-column insert. Returns `changed: false`
if the matrix is empty or `col >= alignmentWidth`.

```ts
await editorService.deleteColumn(4);
```

### `deleteRows(rows: number[]): Promise<DataModificationResult>`

Deletes the specified row indices from the matrix in a single atomic transaction.
- Out-of-bounds indices are ignored.
- Records a compact `DeletedRow` undo step if at least one row was removed (resolves with `changed: false` otherwise).
- Recomputes alignment width from remaining rows (or 0 if all rows were deleted).

```ts
await editorService.deleteRows([1, 3]);
```

### `moveHorizontal(rows: number[], cols: number[], direction: MoveDirection): Promise<DataModificationResult>`

Moves a contiguous block of IUPAC characters horizontally by **1 position**
across one or more rows. Each call moves exactly 1 position; issue multiple calls
for multi-position moves.

```ts
await editorService.moveHorizontal([0], [2, 3, 4, 5], EDITOR_DIRECTION.LEFT);
// Row 0: "A-GCATGC" → "AGCAT-GC"
```

- `rows` — row indices to operate on. Duplicate row indices are deduplicated.
- `cols` — column indices forming the block to move. Non-contiguous indices are
  treated as the range `[min, max]`.
- `direction` — `MoveDirection.Left` / `MoveDirection.Right` on `EngineWorkerApi` (`EDITOR_DIRECTION.LEFT` / `EDITOR_DIRECTION.RIGHT` on `EditorWorkerService`).

**Validation (Rule 4, [section 5](#50-editing-constraints-the-ruleset)):** All characters in the selected block must be IUPAC
nucleotides (not `-`). The adjacent position in the move direction must be a
gap (`-`). If either condition fails on any target row, the promise rejects with error code
`"MoveNotIupac"` or `"MoveNoGapTarget"` and **no rows are modified**
(all-or-nothing). A single compact `HorizontalMove` undo entry records the entire multi-row move.

### `moveRows(rows: number[], options: MoveRowsOptions): Promise<DataModificationResult>`

Standardized vertical move command supporting all reordering modes:
- `{ mode: 'relative', delta: number }`: relative in-place shift.
- `{ mode: 'grouped', targetRow: number }`: grouped move to destination index.
- `{ mode: 'top' }`: snap and group to row 0.
- `{ mode: 'bottom' }`: snap and group to the bottom.

### `moveRowsRelative(rows: number[], delta: number): Promise<DataModificationResult>`

Shifts each specified row by `delta` positions (`-` for up, `+` for down). Disjoint rows (e.g. `[1, 3, 8]` with delta `+1` -> `[2, 4, 9]`) preserve their spacing. Contiguous joined blocks (e.g. `[1, 2, 3]` with delta `+1` -> `[2, 3, 4]`) move together as a solid unit. Rows hitting alignment boundaries remain pinned while other unconstrained rows continue shifting.

### `moveRowsUp(rows: number[]): Promise<DataModificationResult>`

Convenience method calling `moveRowsRelative(rows, -1)`.

### `moveRowsDown(rows: number[]): Promise<DataModificationResult>`

Convenience method calling `moveRowsRelative(rows, 1)`.

### `moveRowsGrouped(rows: number[], targetRow: number): Promise<DataModificationResult>`

Moves the specified rows and groups them into a contiguous block starting at `targetRow`. The selected rows preserve their relative order within the group; surrounding unselected rows shift cleanly around the group.

```ts
await editorService.moveRowsGrouped([4, 5, 10], 6); // rows 4, 5, 10 move to 6, 7, 8
```

### `moveRowsToTop(rows: number[]): Promise<DataModificationResult>`

Snaps the specified rows to the top (index `0`) as a contiguous group, preserving their relative internal order.

```ts
await editorService.moveRowsToTop([2, 4]); // rows 2 and 4 become rows 0 and 1
```

### `moveRowsToBottom(rows: number[]): Promise<DataModificationResult>`

Snaps the specified rows to the bottom as a contiguous group, preserving their relative internal order.

```ts
await editorService.moveRowsToBottom([1, 3]); // rows 1 and 3 become the last rows
```

### `realign` and Sequence Alignment Workflow

Sequence re-alignment uses MAFFT's fast progressive alignment (`AlignmentMode::FftNs2` with `ScoringModel::Dna` and `with_retree(1)` for FFT-NS-1). In the browser architecture, alignment is run **off-thread** in an ephemeral `AlignerWorker` to keep the UI and the primary `EngineWorker` responsive, and to allow cancellation at any time:

1. `EditorWorkerService.realign(signal?: AbortSignal): CommandResultWithAbortSignal<DataModificationResult>` atomically captures `exportGappedFasta()` and `meta().revision` (`startRevision`) in a single queued `runCommand`.
2. It spins up an ephemeral `AlignerWorker` running `align_fasta(fasta)`. If cancelled, the worker can be terminated immediately without corrupting engine state.
3. Upon completion, the result is committed via `applyAlignedFasta(alignedFasta, startRevision)`. If another mutation ran in the meantime, `"StaleRevision"` is raised.

> **Note:** The underlying Rust engine also provides a synchronous `MsaEngine::realign()` method for native unit tests and non-worker environments. In frontend code, `EditorWorkerService.realign()` is the authoritative entry point.

- Safe no-op (`changed: false`) if fewer than 2 sequences are loaded.
- Enforces size limits (`MAX_ALIGNMENT_SEQUENCES = 1,000`, `MAX_ALIGNMENT_TOTAL_RESIDUES = 5,000,000`, and `MAX_ALIGNMENT_OUTPUT_CELLS = 500,000,000`), rejecting with a `StructuredEngineError` code of `InputTooLarge` if exceeded.
- Strips existing gaps prior to progressive alignment while preserving all-gap rows mid-edit as padded gap rows with length matching the new aligned width.
- Requires at least 2 sequences containing non-gap nucleotide residues. Rejects with a `StructuredEngineError` code of `EmptySequence` without mutating the matrix or recording an undo entry if fewer than 2 sequences contain residues.
- Captures a compact `ReplaceMatrix` swap so that the entire re-alignment can be reversed with `undo()` and re-applied with `redo()` (`changed: false` if the resulting matrix is byte-for-byte identical).
- Invalidates the amino-acid translation and codon-overlay caches when the matrix changes.

### `applyAlignedFasta(fasta: string, expectedRevision?: number): Promise<DataModificationResult>`

Applies an externally aligned FASTA (e.g. calculated off-thread in an `AlignerWorker`) to the engine matrix.

```ts
await engine.applyAlignedFasta(alignedFasta, startRevision);
```

- When `expectedRevision` is provided and does not match the engine's current `revision`, rejects immediately with error code `"StaleRevision"` before parsing the FASTA.
- Validates that the number of sequences in the aligned FASTA matches the matrix.
- Validates that all aligned rows have uniform, equal row lengths.
- Validates that sequence headers and row ordering strictly match the matrix.
- Validates that ungapped nucleotide residue identities are strictly conserved across every sequence.
- If the incoming matrix (`names`, `sequences`, and resulting `alignment_width`) is byte-for-byte identical to the current matrix, resolves with `changed: false` as a no-op without recording a `ReplaceMatrix` undo entry, advancing `revision`, or clearing `aminoacid_sequences` / `codon_overlay`.
- Otherwise, records a `ReplaceMatrix` pointer swap so that the entire re-alignment can be reversed with `undo()` and re-applied with `redo()`, updates `alignment_width` and matrix sequences, increments `revision`, and invalidates the amino-acid translation and codon-overlay caches.

---

## 6. Undo / Redo

### `undo(): Promise<DataModificationResult>`

Reverses the most recent edit. Resolves with `changed: true` if an undo was
applied, or `changed: false` if the undo stack is empty.

```ts
const { changed, revision } = await editorService.undo();
```

### `redo(): Promise<DataModificationResult>`

Re-applies the most recently undone edit. Resolves with `changed: true` if a
redo was applied, or `changed: false` if the redo stack is empty.

```ts
const { changed, revision } = await editorService.redo();
```

**Behavior to know:**

- History is bounded by both command depth (`2000` default) and estimated heap byte budget (`256 MiB` default), evicting oldest undo entries in FIFO order.
- A new applied edit after an undo **clears the redo stack** (the redo branch is
  invalidated); no-ops leave both stacks, `revision`, `aminoacid_sequences`, and
  `codon_overlay` untouched.
- Use `getMetaData().undoDepth` / `getMetaData().redoDepth` to enable/disable buttons.

---

## 7. Typical Usage Flow

```tsx
const editorService = container.resolve(EditorWorkerService);

await editorService.initialize();
await editorService.reset();
const loaded = await editorService.loadFasta(SAMPLE_FASTA);
if (loaded.changed) {
  const meta = await editorService.getMetaData();
  const slice = await editorService.viewport(
    { startRow: 0, endRow: 2, startCol: 0, endCol: 11 },
    /* overlayReadingFrame */ 1,
  );
  // render slice.bytes and slice.aminoAcidCodonOverlay
}

const edit = await editorService.mutate([0, 1], [3], 'G');
if (edit.changed) {
  // refetch metadata and visible viewport
}
```

---

## 8. Error Handling

All methods return promises that **reject** on failure. `EditorWorkerService`
automatically formats errors into the store's `latestMessage` using
`EngineErrorUtil.getEngineErrorMessage(error)` and re-throws so callers can
handle or ignore them as needed.

### Structured errors (Tsify)

Engine methods that fail validation reject with a plain JS object matching the
Tsify-generated `StructuredEngineError` interface (re-exported from
`frontend/src/models/editor.models.ts`). It carries a stable `.code`, readable
`.message`, and optional `.context` (`ErrorContext`) with offending coordinates,
base, movement direction, reading frame, or FASTA diagnostics. Use
`EngineErrorUtil.isStructuredEngineError(err)` to narrow an `unknown` catch
value:

```ts
import { EngineErrorUtil } from '../../../utils/EngineErrorUtil';

try {
  await editorService.delete([0], 3); // col 3 is 'A', not '-'
} catch (err: unknown) {
  if (EngineErrorUtil.isStructuredEngineError(err) && err.code === 'DeleteNotGap') {
    console.log(err.message, err.context?.row, err.context?.col, err.context?.base);
  }
}
```

FASTA load errors use `InvalidAlphabet`. The context's `invalidCharacters`
array (`InvalidCharacterContext[]`) contains every invalid character across all
records, with its `sequenceId`, `position`, `line`, and `invalidChar`; `byte` is
present for ASCII characters. The other FASTA context fields mirror the first
occurrence for convenience. `InvalidFastaFormat` includes the offending `line`.

```ts
try {
  await editorService.loadFasta('>seq1\nACGTZ');
} catch (err: unknown) {
  if (EngineErrorUtil.isStructuredEngineError(err) && err.code === 'InvalidAlphabet') {
    console.error(err.message, err.context?.invalidCharacters);
  }
}
```

| Error code | Triggered by | Meaning |
| ------------ | ------------- | --------- |
| `"DeleteNotGap"` | `delete()` | Attempted to delete a non-`-` character. Mutate it to `-` first. |
| `"MutateNotIupac"` | `mutate()` | Attempted to mutate a character that is not IUPAC or `-`, or to write a base that is not IUPAC or `-`. |
| `"MoveNotIupac"` | `moveHorizontal()` | Attempted to move a block containing non-IUPAC characters. |
| `"MoveNoGapTarget"` | `moveHorizontal()` | No gap adjacent to the block in the move direction. |
| `"InvalidAlphabet"` | `load()` / `loadFasta()` | A sequence contains a character outside IUPAC nucleotides and `-`; the rejected load is atomic. |
| `"InvalidFastaFormat"` | `load()` / `loadFasta()` | Sequence data appears before the first FASTA header. |
| `"InvalidReadingFrame"` | `translate()`, `codon_overlay()`, `get_aminoacid_sequences()`, `search()` | Reading frame is not 1, 2, or 3; context includes `frame`. |
| `"InvalidUtf8"` | `align_fasta()` | A sequence could not be encoded as UTF-8 when formatting aligned FASTA. |
| `"StaleRevision"` | `applyAlignedFasta()` | The engine `revision` changed between exporting FASTA and applying the aligned result. |
| `"AlignmentMismatch"` | `applyAlignedFasta()` | Sequence count, lengths, headers, or ungapped residues do not match the current matrix. |
| `"EmptySequence"` | `realign()`, `align_fasta()` | Fewer than 2 sequences contain non-gap nucleotide residues. |
| `"InputTooLarge"` | `realign()`, `align_fasta()` | Alignment input or output exceeds engine memory limits. |
| `"AlignmentFailed"` | `realign()`, `align_fasta()` | MAFFT returned an invalid aligned sequence set. |
| `"SerializationError"` | `search()` | Search results could not be serialized across the WASM boundary. |

---

## 9. Quick Reference

| Method (`EngineWorkerApi`) | Arguments | Returns | Purpose |
| -------- | ----------- | --------- | --------- |
| `initialize` | — | `Promise<void>` | Idempotently initialize WASM module and engine |
| `load` (`loadFasta`) | `fasta: string` | `Promise<DataModificationResult>` | Parse and prepend FASTA (`changed: false` for empty no-op) |
| `reset` | — | `Promise<DataModificationResult>` | Reset engine to initial empty state (`changed: true`, advances `revision`) |
| `meta` (`getMetaData`) | — | `Promise<EngineMeta>` | Alignment metadata (rows, width, `revision`, undo/redo depth) |
| `name` | `row: number` | `Promise<string>` | Row name |
| `exportGappedFasta` | — | `Promise<string>` | Export full alignment as gapped FASTA |
| `exportUngappedFasta` | — | `Promise<string>` | Export full alignment as ungapped FASTA |
| `viewport` | `bounds, overlayReadingFrame?` | `Promise<EngineViewportResult>` | Fetch a windowed nucleotide slice (optionally with codon overlay) |
| `translate` | `bounds, readingFrame` | `Promise<EngineViewportResult>` | Fetch a windowed condensed amino-acid translation slice (frame `1..=3`) |
| `search` | `query, readingMode, readingFrame` | `Promise<EngineSearchResult>` | Case-insensitive search across the active reading-mode matrix and headers |
| `mutate` | `rows, columns, base` | `Promise<DataModificationResult>` | Change bases on a subset of rows (`changed: false` on no-op) |
| `insert` | `rows, col` | `Promise<DataModificationResult>` | Insert a `-` at col on target rows; append `-` on non-targets |
| `delete` | `rows, col` | `Promise<DataModificationResult>` | Delete a gap at col on target rows (validates target is `-`) |
| `deleteColumn` | `col` | `Promise<DataModificationResult>` | Delete a column from all rows |
| `deleteRows` | `rows` | `Promise<DataModificationResult>` | Delete specified rows from alignment |
| `moveHorizontal` | `rows, cols, direction` | `Promise<DataModificationResult>` | Move IUPAC block 1 position left/right within specified rows |
| `moveRows` / `moveRows*` | `rows, ...` | `Promise<DataModificationResult>` | Reorder rows (`relative`, `grouped`, `top`, `bottom`, `up`, `down`) |
| `applyAlignedFasta` | `fasta, expectedRevision?` | `Promise<DataModificationResult>` | Apply aligned FASTA with `ReplaceMatrix` swap and stale-revision check |
| `undo` | — | `Promise<DataModificationResult>` | Undo last edit (`changed: false` when undo stack is empty) |
| `redo` | — | `Promise<DataModificationResult>` | Redo last undone edit (`changed: false` when redo stack is empty) |
