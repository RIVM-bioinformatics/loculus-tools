# @rivm-loculus-tools/sequence-editor

A reusable React package for editing pre-aligned nucleotide FASTA data in the
browser. Its virtualized canvas UI uses a Rust/WebAssembly engine in a Web
Worker for alignment state, editing, undo/redo, and export.

## Install

```bash
npm install @rivm-loculus-tools/sequence-editor
```

The package exports the full-page `SequenceEditorApp` and the editor component
through public subpaths:

```ts
import { SequenceEditorApp } from '@rivm-loculus-tools/sequence-editor/components/app/SequenceEditorApp';
import { SequenceEditor } from '@rivm-loculus-tools/sequence-editor/components/ui/SequenceEditor';
```

The WebAssembly engine is installed as a package dependency. React, the Loculus
common frontend package, and the UI libraries are peer dependencies; install
the peer dependencies required by the modules you use. See the
[package manifest](https://github.com/RIVM-bioinformatics/loculus-tools/blob/main/packages/apps/sequence-editor/frontend/package.json)
for the complete list.

For the worker-facing engine API and editing behavior, see the
[engine API guide](https://github.com/RIVM-bioinformatics/loculus-tools/blob/main/packages/apps/sequence-editor/engine/engine-api.md).
The [sequence-editor source](https://github.com/RIVM-bioinformatics/loculus-tools/tree/main/packages/apps/sequence-editor)
includes the demo and development instructions.
