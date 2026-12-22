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
   - Place unit tests in separate linked test module files under `src/`, named `<module>_tests.rs` (e.g. `engine_tests.rs` for `lib.rs`, `alphabets_tests.rs` for `alphabets.rs`, `search_algorithms_tests.rs` for `search_algorithms.rs`).
   - Declare and link test modules in `src/lib.rs` using `#[cfg(test)] mod <module>_tests;`. This keeps implementation source files focused strictly on their code and ensures `cargo test` output is clearly namespaced (e.g. `engine_tests::...`, `alphabets_tests::...`).
   - Broader integration tests spanning multiple subsystems or full binary/WASM flows can live in `engine/tests/`.
2. **Key Invariants to Test**:
   - Inclusive coordinate ranges `(start_row..=end_row, start_col..=end_col)`.
   - Viewport row clamping (`end_row` clamped to loaded sequence bounds) and byte slice invariant: `bytes.len() == rows * cols`.
   - Empty results (`0` bytes) when `start_row > clamped_row_end` or `start_col > end_col`.
   - Padding beyond sequence ends with ASCII spaces (`0x20`).
   - Mutations: single-base edits, rectangular range edits, row reordering, and gap insertions.
   - Undo/redo stacks: structural operations (full snapshots) vs base substitutions (compact records).
   - Error handling: malformed FASTA, invalid coordinate bounds, empty inputs.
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
