---
name: "Rust Engine and WebAssembly Guidelines"
description: "Use for Rust engine crates compiled natively and targeted for WebAssembly (wasm32-unknown-unknown)."
applyTo: "packages/apps/**/engine/**/*.{rs,toml}"
---

- The Rust engine is the authoritative single source of truth for alignment data and computational logic; it must not interact with DOM, browser APIs, or React.
- Target compatibility: engines compile for `wasm32-unknown-unknown`. Avoid native-only APIs such as direct filesystem operations (`std::fs`), host network calls, or unsupported multi-threading primitives.
- Coordinate system & slice invariants:
  - Coordinate ranges are 0-indexed and **inclusive** `[start_row, end_row]` and `[start_col, end_col]`.
  - Viewport row ranges clamp to loaded sequence bounds (`row_end = end_row.min(sequences.len().saturating_sub(1))`).
  - `update_viewport` returns full clamped rows right-padded with ASCII space (`0x20`) to `alignment_width` (`rows * alignment_width` bytes); invalid ranges (such as `start_row > clamped_end_row` or `start_col > end_col`), oversized requests, or empty alignments return an empty slice (`0` bytes). The frontend `EngineWorker` slices visible columns `[startCol, endCol]` and pads beyond `alignment_width` to preserve the `bytes.len() == rows * cols` UI invariant.
- State mutations, wire types, and history:
  - Differentiate structural edits (row insertion/deletion/reordering, full alignment shifts) from single base substitutions.
  - Every data-modifying `MsaEngine` method goes through `track_modification` and returns `Result<DataModificationResult, StructuredEngineError>` (`{ changed, revision }`), with TypeScript wire declarations emitted via `tsify`.
  - Preserve undo/redo history and cache-invalidation invariants (`aminoacid_sequences` and `codon_overlay`) according to `packages/apps/sequence-editor/engine/engine.md`.
- Test organization:
  - Do not place unit tests inline inside implementation source files.
  - Domain modules (`alignment`, `history`, `io`, `mutations`, `search`) keep their unit tests in `<domain>/tests.rs`, conditionally declared in `<domain>/mod.rs` with `#[cfg(test)] mod tests;`.
  - Root-layer tests, shared test fixtures (`helpers.rs`), and cross-module workflow tests live under `src/tests/` (e.g. `alphabets.rs`, `data_modification.rs`, `errors.rs`, `viewport.rs`, `workflows.rs`), conditionally declared in `src/lib.rs` with `#[cfg(test)] mod tests;`. This keeps implementation modules focused and cleanly namespaces `cargo test` results.
- Quality checks:
  - Run checks inside the engine directory:
    ```bash
    cargo fmt -- --check
    cargo test
    cargo clippy --all-targets --all-features -- -D warnings
    ```
  - When changes affect WebAssembly bindings, rebuild via `pnpm run build-wasm` and verify generated typescript interfaces before committing.
  - Never hand-edit files in the generated `wasm/` directory; always change Rust sources or build scripts.
