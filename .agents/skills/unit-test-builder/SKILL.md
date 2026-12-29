---
name: unit-test-builder
description: Generate or update focused, hermetic unit tests for Rust engine crates. Use for Rust behavior, boundaries, and regressions; use create-frontend-unit-test for TypeScript frontend tests.
---

# Rust Unit Test Builder

Create fast, deterministic tests for Rust crates in `loculus-tools`. Read
`.agents/AGENTS.md` and the target crate's source and `Cargo.toml` before
editing. For TypeScript/React frontend tests, use
`.agents/skills/create-frontend-unit-test/SKILL.md`.

## Rust Engine Crate (`packages/apps/**/engine`)

Engine crates are native Rust crates with `Cargo.toml`.

1. **Test Location and Organization**:
   - Do **not** place tests inline inside implementation source files.
   - Place domain-specific unit tests in `<domain>/tests.rs` (e.g. `src/alignment/tests.rs`, `src/history/tests.rs`, `src/io/tests.rs`, `src/mutations/tests.rs`, `src/search/tests.rs`) and declare them in `<domain>/mod.rs` with `#[cfg(test)] mod tests;`.
   - Place root-layer unit tests, shared fixtures (`src/tests/helpers.rs`), and cross-module workflow tests under `src/tests/` (e.g. `alphabets.rs`, `data_modification.rs`, `errors.rs`, `viewport.rs`, `workflows.rs`), declared in `src/lib.rs` via `#[cfg(test)] mod tests;`. This keeps implementation modules focused and clearly namespaces `cargo test` output (e.g. `io::tests::...`, `mutations::tests::...`, `tests::viewport::...`).
   - Broader integration tests spanning multiple subsystems or full binary/WASM flows can live in `engine/tests/`.
2. **Key Invariants to Test**:
   - Inclusive coordinate ranges `(start_row..=end_row, start_col..=end_col)`.
   - Viewport row clamping (`end_row` clamped to loaded sequence bounds), full-row space padding (`0x20`) to `alignment_width`, and empty results (`0` bytes) when `start_row > clamped_row_end` or `start_col > end_col`.
   - `DataModificationResult { changed, revision }`: applied edits report `changed: true` and advance `revision`; no-ops report `changed: false` and preserve history, `revision`, `aminoacid_sequences`, and `codon_overlay`.
   - Mutations: single-base edits, rectangular range edits, row reordering, row deletion, horizontal moves, and gap insertions/deletions.
   - Undo/redo stacks: compact reversible `UndoCommand` deltas and pointer swaps bounded by `DEFAULT_MAX_UNDO_DEPTH` and `DEFAULT_MAX_HISTORY_BYTES`, clearing `aminoacid_sequences` and `codon_overlay` on applied changes.
   - Error handling: malformed FASTA, invalid IUPAC/reading-frame inputs, stale revisions, and empty inputs returning `StructuredEngineError`.
3. **Execution**:
   ```bash
   cd packages/apps/<app>/engine
   cargo test <test_name_or_module>
   ```
4. **Hermeticity**: Keep engine tests pure and native; do not rely on DOM, network, or filesystem paths outside `tmp_dir` if needed.

## General Workflow

1. Identify the public behavior and the smallest relevant test file.
2. Test intended behavior and contracts rather than mirroring internal implementation details.
3. Cover success paths, expected errors, empty inputs, malformed data, and edge boundaries.
4. Inspect symmetric branches together (e.g., move rows up vs down, single vs batch edits, collapsed vs expanded tree nodes).
5. Run the narrowest relevant test immediately after editing.
6. If it fails, repair the failure in that same slice before widening test scope.
7. Report the exact validation command run and its result.
