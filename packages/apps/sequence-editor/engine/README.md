# @rivm-loculus-tools/sequence-editor-wasm

The generated WebAssembly module for the sequence editor's Rust alignment
engine. It provides the low-level engine used by
[`@rivm-loculus-tools/sequence-editor`](https://www.npmjs.com/package/@rivm-loculus-tools/sequence-editor)
to parse FASTA, maintain alignment data and edit history, and serve visible
viewport slices.

## Install

```bash
npm install @rivm-loculus-tools/sequence-editor-wasm
```

This package contains the generated JavaScript module, TypeScript declarations,
and WebAssembly binary. Most applications should use the higher-level
`@rivm-loculus-tools/sequence-editor` package, which depends on this engine and
manages its Web Worker integration.

See the
[engine API guide](https://github.com/RIVM-bioinformatics/loculus-tools/blob/main/packages/apps/sequence-editor/engine/engine-api.md)
for the engine contract and the
[Rust engine guide](https://github.com/RIVM-bioinformatics/loculus-tools/blob/main/packages/apps/sequence-editor/engine/engine.md)
for implementation details.
