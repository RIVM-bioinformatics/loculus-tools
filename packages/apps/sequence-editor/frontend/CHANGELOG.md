# Changelog

## [1.12.0](https://github.com/RIVM-bioinformatics/loculus-tools/compare/sequence-editor-frontend-v1.11.0...sequence-editor-frontend-v1.12.0) (2026-12-22)


### Features

* condensed amino acids view ([#103](https://github.com/RIVM-bioinformatics/loculus-tools/issues/103)) ([cfc4d82](https://github.com/RIVM-bioinformatics/loculus-tools/commit/cfc4d8213502660dcb58bb09494a3aa4bd6414ce))
* **frontend:** propagater ([#104](https://github.com/RIVM-bioinformatics/loculus-tools/issues/104)) ([b02dae4](https://github.com/RIVM-bioinformatics/loculus-tools/commit/b02dae4b40db60abcb4b8534f3bcd646a6bfe00e))
* **frontend:** update dependencies to latest ([b70a863](https://github.com/RIVM-bioinformatics/loculus-tools/commit/b70a86326d9f3ab803d4189b4fb96461f640a18a))
* **phylo:** add collapse tree functionality ([1f24c7d](https://github.com/RIVM-bioinformatics/loculus-tools/commit/1f24c7d4b787088f057641e813fe638676443e91))
* **seqeditor:** implement difference viewer ([53a285b](https://github.com/RIVM-bioinformatics/loculus-tools/commit/53a285b60432306c45c6deda49a52c9404abf23f))


### Bug Fixes

* **seqeditor:** keyboard shortcuts ([#102](https://github.com/RIVM-bioinformatics/loculus-tools/issues/102)) ([c8ca80f](https://github.com/RIVM-bioinformatics/loculus-tools/commit/c8ca80fe083b067dd7ef78bd893b8fbd20848a96))

## [1.11.0](https://github.com/RIVM-bioinformatics/loculus-tools/compare/sequence-editor-frontend-v1.10.0...sequence-editor-frontend-v1.11.0) (2026-12-01)


### Features

* add amino acid codon overlay functionality to viewport extraction ([#93](https://github.com/RIVM-bioinformatics/loculus-tools/issues/93)) ([2ea330c](https://github.com/RIVM-bioinformatics/loculus-tools/commit/2ea330c10f521ca13d2b534534f08e4dd3c50a3f))
* add amino acid codon overlay functionality to viewport extraction ([#93](https://github.com/RIVM-bioinformatics/loculus-tools/issues/93)) ([e29d71b](https://github.com/RIVM-bioinformatics/loculus-tools/commit/e29d71bb621c48344a5595cc8d3e188dc711de31))
* add constants for undo stack depth and max history bytes ([2ea330c](https://github.com/RIVM-bioinformatics/loculus-tools/commit/2ea330c10f521ca13d2b534534f08e4dd3c50a3f))
* add history tracking for insert at subset commands ([2ea330c](https://github.com/RIVM-bioinformatics/loculus-tools/commit/2ea330c10f521ca13d2b534534f08e4dd3c50a3f))
* add history tracking for prepended sequences ([2ea330c](https://github.com/RIVM-bioinformatics/loculus-tools/commit/2ea330c10f521ca13d2b534534f08e4dd3c50a3f))
* add new history tracking for delete at subset command ([2ea330c](https://github.com/RIVM-bioinformatics/loculus-tools/commit/2ea330c10f521ca13d2b534534f08e4dd3c50a3f))
* add new history tracking for delete column command ([2ea330c](https://github.com/RIVM-bioinformatics/loculus-tools/commit/2ea330c10f521ca13d2b534534f08e4dd3c50a3f))
* add new history tracking for delete rows command ([2ea330c](https://github.com/RIVM-bioinformatics/loculus-tools/commit/2ea330c10f521ca13d2b534534f08e4dd3c50a3f))
* add new history tracking for full matrix replacement commands ([2ea330c](https://github.com/RIVM-bioinformatics/loculus-tools/commit/2ea330c10f521ca13d2b534534f08e4dd3c50a3f))
* add new history tracking for horizontal move command ([2ea330c](https://github.com/RIVM-bioinformatics/loculus-tools/commit/2ea330c10f521ca13d2b534534f08e4dd3c50a3f))
* add new history tracking for row reorder commands ([2ea330c](https://github.com/RIVM-bioinformatics/loculus-tools/commit/2ea330c10f521ca13d2b534534f08e4dd3c50a3f))
* add stalerevision StructuredEngineError return value to `apply_aligned_fasta` call ([2ea330c](https://github.com/RIVM-bioinformatics/loculus-tools/commit/2ea330c10f521ca13d2b534534f08e4dd3c50a3f))
* enhance runCommand to support abort behavior configuration ([2ea330c](https://github.com/RIVM-bioinformatics/loculus-tools/commit/2ea330c10f521ca13d2b534534f08e4dd3c50a3f))
* extend MsaEngine struct with history bytes and revision tracking ([2ea330c](https://github.com/RIVM-bioinformatics/loculus-tools/commit/2ea330c10f521ca13d2b534534f08e4dd3c50a3f))
* **frontend:** create useFastaDataTransfer hook ([0a2f1ac](https://github.com/RIVM-bioinformatics/loculus-tools/commit/0a2f1acf00a1f255b3170ae541371e5ce5592a90))
* implement apply_undo_action and apply_redo_action for command handling ([2ea330c](https://github.com/RIVM-bioinformatics/loculus-tools/commit/2ea330c10f521ca13d2b534534f08e4dd3c50a3f))
* implement delete at subset functionality in redo action ([2ea330c](https://github.com/RIVM-bioinformatics/loculus-tools/commit/2ea330c10f521ca13d2b534534f08e4dd3c50a3f))
* implement UndoCommand and SubstitutionRecord for history tracking ([2ea330c](https://github.com/RIVM-bioinformatics/loculus-tools/commit/2ea330c10f521ca13d2b534534f08e4dd3c50a3f))
* move push to undo command to history module ([2ea330c](https://github.com/RIVM-bioinformatics/loculus-tools/commit/2ea330c10f521ca13d2b534534f08e4dd3c50a3f))
* optimize history memory usage and tracking ([2ea330c](https://github.com/RIVM-bioinformatics/loculus-tools/commit/2ea330c10f521ca13d2b534534f08e4dd3c50a3f))
* optimize row reordering by implementing in-place permutation ([2ea330c](https://github.com/RIVM-bioinformatics/loculus-tools/commit/2ea330c10f521ca13d2b534534f08e4dd3c50a3f))
* **seqeditor:** add deselect menu option and improve some styling ([e383a6f](https://github.com/RIVM-bioinformatics/loculus-tools/commit/e383a6f3226a60472cea5a12fa13cffd81a2f3a4))
* **seqeditor:** frontend amino acid translations ([5c90717](https://github.com/RIVM-bioinformatics/loculus-tools/commit/5c90717989ff92a5c6274468ddc84625eaf2b2b0))


### Bug Fixes

* attempt to fix message between sequence editor and phylogeny viewer ([508561c](https://github.com/RIVM-bioinformatics/loculus-tools/commit/508561c36914fb97dfd81a952775ab93ce8b4ea9))
* don't track a history event when applying identical sequence matrices ([2ea330c](https://github.com/RIVM-bioinformatics/loculus-tools/commit/2ea330c10f521ca13d2b534534f08e4dd3c50a3f))
* improve validation in apply_undo_action and apply_redo_action for RowReorderCommand ([2ea330c](https://github.com/RIVM-bioinformatics/loculus-tools/commit/2ea330c10f521ca13d2b534534f08e4dd3c50a3f))
* remove async code in window.open ([ed2f710](https://github.com/RIVM-bioinformatics/loculus-tools/commit/ed2f710fb45f479c75109d1f5422aef830041d53))
* update delete row history tracking to work in batches ([2ea330c](https://github.com/RIVM-bioinformatics/loculus-tools/commit/2ea330c10f521ca13d2b534534f08e4dd3c50a3f))
* use gapped fasta when sequence editor opens in phylogeny viewer ([e192f76](https://github.com/RIVM-bioinformatics/loculus-tools/commit/e192f76a2b1f45a9431f71dff175b3be2751621a))

## [1.10.0](https://github.com/RIVM-bioinformatics/loculus-tools/compare/sequence-editor-frontend-v1.9.0...sequence-editor-frontend-v1.10.0) (2026-11-17)


### Features

* implement open in phylogeny viewer and update dependencies ([#91](https://github.com/RIVM-bioinformatics/loculus-tools/issues/91)) ([151daea](https://github.com/RIVM-bioinformatics/loculus-tools/commit/151daea0186ac9f555c730dd8deb82fe9a54a31c))
* update depencies and use nodejs 26.x ([151daea](https://github.com/RIVM-bioinformatics/loculus-tools/commit/151daea0186ac9f555c730dd8deb82fe9a54a31c))

## [1.9.0](https://github.com/RIVM-bioinformatics/loculus-tools/compare/sequence-editor-frontend-v1.8.0...sequence-editor-frontend-v1.9.0) (2026-11-11)


### Features

* **engine:** prepend data and delete rows ([#85](https://github.com/RIVM-bioinformatics/loculus-tools/issues/85)) ([363bb26](https://github.com/RIVM-bioinformatics/loculus-tools/commit/363bb2619b23ebe522ea34769afca1746c69a432))
* **frontend:** impelement row deleting functionality in the sequence editor ([cf443fb](https://github.com/RIVM-bioinformatics/loculus-tools/commit/cf443fbf478c7c46a0a6cf1f81d1a36577e5a176))
* **frontend:** implement copy to clipboard in sequence edtior ([57ddf40](https://github.com/RIVM-bioinformatics/loculus-tools/commit/57ddf405ddb80a8e7cdb01cbb4a47544b4606d9c))
* **frontend:** implement pasting sequences in sequence editor ([b955244](https://github.com/RIVM-bioinformatics/loculus-tools/commit/b9552449fc2044cca17d38221e59bf31a1df7928))


### Bug Fixes

* **frontend:** implement an abort controller for requests to the engine ([1a781d4](https://github.com/RIVM-bioinformatics/loculus-tools/commit/1a781d43dbe4366ae0f2885b89e0ff1e63486baf))

## [1.8.0](https://github.com/RIVM-bioinformatics/loculus-tools/compare/sequence-editor-frontend-v1.7.1...sequence-editor-frontend-v1.8.0) (2026-11-09)


### Features

* **frontend:** loculus callback ([#86](https://github.com/RIVM-bioinformatics/loculus-tools/issues/86)) ([751f264](https://github.com/RIVM-bioinformatics/loculus-tools/commit/751f2642aed114413c6396b551469ea61e537cdf))
* **frontent:** make fasta loading label configurable ([f60206d](https://github.com/RIVM-bioinformatics/loculus-tools/commit/f60206d842daec3bb59466bf4d52052bf0f9618a))


### Bug Fixes

* **frontend:** fix keyboard shortcuts ([766677c](https://github.com/RIVM-bioinformatics/loculus-tools/commit/766677c9b74b8b8330086b246a9359031f9a8e47))
* **frontend:** prioritize UI-elements over cells in sequence edtior ([22b3bd0](https://github.com/RIVM-bioinformatics/loculus-tools/commit/22b3bd0416a4a41aeb8b0a3a3ee3c33a0ecdb0f2))

## [1.7.1](https://github.com/RIVM-bioinformatics/loculus-tools/compare/sequence-editor-frontend-v1.7.0...sequence-editor-frontend-v1.7.1) (2026-11-03)


### Bug Fixes

* **frontent:** fix schema url for palette json ([dcd8943](https://github.com/RIVM-bioinformatics/loculus-tools/commit/dcd8943981091523a51ccc3f78b21898966a0667))

## [1.7.0](https://github.com/RIVM-bioinformatics/loculus-tools/compare/sequence-editor-frontend-v1.6.6...sequence-editor-frontend-v1.7.0) (2026-11-03)


### Features

* **frontent:** custom palette ([#79](https://github.com/RIVM-bioinformatics/loculus-tools/issues/79)) ([c22760b](https://github.com/RIVM-bioinformatics/loculus-tools/commit/c22760b2e3ae802b0c9911163c785959f77bdaf2))
* **sequence-editor, engine:** add mafft to cargo dependencies ([06d2263](https://github.com/RIVM-bioinformatics/loculus-tools/commit/06d226303bbd57347b924a5aa56f202caf6f8b3c))
* **sequence-editor, engine:** add max output cells limit for MAFFT alignment (preflight check) ([06d2263](https://github.com/RIVM-bioinformatics/loculus-tools/commit/06d226303bbd57347b924a5aa56f202caf6f8b3c))
* **sequence-editor, engine:** add standalone apply_aligned_fasta and align_fasta functions for sequence alignment ([06d2263](https://github.com/RIVM-bioinformatics/loculus-tools/commit/06d226303bbd57347b924a5aa56f202caf6f8b3c))
* **sequence-editor, engine:** implement initialization of secondary AlignmentWorker as part of the EditorWorkerService for analysis and termination ([06d2263](https://github.com/RIVM-bioinformatics/loculus-tools/commit/06d226303bbd57347b924a5aa56f202caf6f8b3c))
* **sequence-editor, engine:** implement MAFFT-based sequence alignment and realignment functionality using `FFT-NS-1` ([06d2263](https://github.com/RIVM-bioinformatics/loculus-tools/commit/06d226303bbd57347b924a5aa56f202caf6f8b3c))
* **sequence-editor, engine:** implement MAFFT-based sequence alignment and realignment functionality using `FFT-NS-1` ([06d2263](https://github.com/RIVM-bioinformatics/loculus-tools/commit/06d226303bbd57347b924a5aa56f202caf6f8b3c))
* **sequence-editor, frontend:** add a secondary worker; AlignerWorker for MAFFT sequence alignment ([06d2263](https://github.com/RIVM-bioinformatics/loculus-tools/commit/06d226303bbd57347b924a5aa56f202caf6f8b3c))
* **sequence-editor, frontend:** add align button to sequence editor page header ([06d2263](https://github.com/RIVM-bioinformatics/loculus-tools/commit/06d226303bbd57347b924a5aa56f202caf6f8b3c))
* **sequence-editor, frontend:** add an 'isRealigning' state to frontend data store ([06d2263](https://github.com/RIVM-bioinformatics/loculus-tools/commit/06d226303bbd57347b924a5aa56f202caf6f8b3c))
* **sequence-editor, frontend:** add realign functionality to EditorWorker and EngineWorker ([06d2263](https://github.com/RIVM-bioinformatics/loculus-tools/commit/06d226303bbd57347b924a5aa56f202caf6f8b3c))
* **sequence-editor, frontend:** add SequenceEditorRealignModal and integrate realignment cancellation ([06d2263](https://github.com/RIVM-bioinformatics/loculus-tools/commit/06d226303bbd57347b924a5aa56f202caf6f8b3c))
* **sequence-editor:** enhance horizontal move actions to support multi-row selectors ([06d2263](https://github.com/RIVM-bioinformatics/loculus-tools/commit/06d226303bbd57347b924a5aa56f202caf6f8b3c)), closes [#31](https://github.com/RIVM-bioinformatics/loculus-tools/issues/31)
* **sequence-editor:** refine horizontal movement logic to handle edge cases and improve selection updates ([06d2263](https://github.com/RIVM-bioinformatics/loculus-tools/commit/06d226303bbd57347b924a5aa56f202caf6f8b3c))


### Bug Fixes

* **dependencies:** specify MAFFT version with default features disabled ([06d2263](https://github.com/RIVM-bioinformatics/loculus-tools/commit/06d226303bbd57347b924a5aa56f202caf6f8b3c))
* **sequence-editor, engine:** accept lowercase residues in apply_aligned_fasta and display errors emitted from realign function ([06d2263](https://github.com/RIVM-bioinformatics/loculus-tools/commit/06d226303bbd57347b924a5aa56f202caf6f8b3c))
* **sequence-editor, frontend:** implement abort handling for realignment process ([06d2263](https://github.com/RIVM-bioinformatics/loculus-tools/commit/06d226303bbd57347b924a5aa56f202caf6f8b3c))
* **sequence-editor, frontend:** improve abort handling in alignment process ([06d2263](https://github.com/RIVM-bioinformatics/loculus-tools/commit/06d226303bbd57347b924a5aa56f202caf6f8b3c))
* **sequence-editor, frontend:** Update aria-label for re-align button to reflect realigning state ([06d2263](https://github.com/RIVM-bioinformatics/loculus-tools/commit/06d226303bbd57347b924a5aa56f202caf6f8b3c))
* **sequence-editor, frontend:** Update tooltip and aria-label for re-align button ([06d2263](https://github.com/RIVM-bioinformatics/loculus-tools/commit/06d226303bbd57347b924a5aa56f202caf6f8b3c))

## [1.6.6](https://github.com/RIVM-bioinformatics/loculus-tools/compare/sequence-editor-frontend-v1.6.5...sequence-editor-frontend-v1.6.6) (2026-11-02)


### Bug Fixes

* **frontend:** fix worker import again ([ff8ecc9](https://github.com/RIVM-bioinformatics/loculus-tools/commit/ff8ecc9a8484877deea34851fa7e434d43b32045))

## [1.6.5](https://github.com/RIVM-bioinformatics/loculus-tools/compare/sequence-editor-frontend-v1.6.4...sequence-editor-frontend-v1.6.5) (2026-11-02)


### Bug Fixes

* **frontend:** fix worker import ([441ba08](https://github.com/RIVM-bioinformatics/loculus-tools/commit/441ba0852b56f4fca5d1706a934695f374162bab))

## [1.6.4](https://github.com/RIVM-bioinformatics/loculus-tools/compare/sequence-editor-frontend-v1.6.3...sequence-editor-frontend-v1.6.4) (2026-11-02)


### Bug Fixes

* **frontend:** fix wasm export ([bbfb042](https://github.com/RIVM-bioinformatics/loculus-tools/commit/bbfb0424a5c6760d1d86db476d2c407a762c4707))

## [1.6.3](https://github.com/RIVM-bioinformatics/loculus-tools/compare/sequence-editor-frontend-v1.6.2...sequence-editor-frontend-v1.6.3) (2026-11-02)


### Bug Fixes

* **frontend:** fix peer depencencies again ([788cb5a](https://github.com/RIVM-bioinformatics/loculus-tools/commit/788cb5a05a1705a3ff69ab34c02d1c87940256f6))

## [1.6.2](https://github.com/RIVM-bioinformatics/loculus-tools/compare/sequence-editor-frontend-v1.6.1...sequence-editor-frontend-v1.6.2) (2026-11-02)


### Bug Fixes

* **frontend:** fix peer dependencies ([fa394fb](https://github.com/RIVM-bioinformatics/loculus-tools/commit/fa394fb11272b3528f2f4db3e5aad1611fcab7b8))

## [1.6.1](https://github.com/RIVM-bioinformatics/loculus-tools/compare/sequence-editor-frontend-v1.6.0...sequence-editor-frontend-v1.6.1) (2026-10-30)


### Bug Fixes

* **frontend:** fix wasm peers dependency ([4eb4610](https://github.com/RIVM-bioinformatics/loculus-tools/commit/4eb4610962dd10465a2bd08eefd1b1157b5cfaf0))

## [1.6.0](https://github.com/RIVM-bioinformatics/loculus-tools/compare/sequence-editor-frontend-v1.5.0...sequence-editor-frontend-v1.6.0) (2026-10-30)


### Features

* **frontend:** implement more theming options ([fb2071c](https://github.com/RIVM-bioinformatics/loculus-tools/commit/fb2071c9360eb6aaa6c49158f8bc0b46e0cade82))


### Bug Fixes

* **frontend:** preload sequence editor wasm ([d3ce447](https://github.com/RIVM-bioinformatics/loculus-tools/commit/d3ce447c0147c7d4fb8f2ff972124dba8a3cae18))

## [1.5.0](https://github.com/RIVM-bioinformatics/loculus-tools/compare/sequence-editor-frontend-v1.4.0...sequence-editor-frontend-v1.5.0) (2026-10-29)


### Features

* export SequenceEditorApp ([adcfadf](https://github.com/RIVM-bioinformatics/loculus-tools/commit/adcfadfd548e6499bfd3fb742a3728018157ffb8))

## [1.4.0](https://github.com/RIVM-bioinformatics/loculus-tools/compare/sequence-editor-frontend-v1.3.0...sequence-editor-frontend-v1.4.0) (2026-10-29)


### Features

* **frontend:** update dependencies and create demo theme's ([35552a2](https://github.com/RIVM-bioinformatics/loculus-tools/commit/35552a25d47dacff1f2a2c47881baea9cee1868d))

## [1.3.0](https://github.com/RIVM-bioinformatics/loculus-tools/compare/sequence-editor-frontend-v1.2.0...sequence-editor-frontend-v1.3.0) (2026-10-27)


### Features

* **frontend:** use root container from tsyringe to resolve dependencies ([cb40503](https://github.com/RIVM-bioinformatics/loculus-tools/commit/cb4050362248a6350116e6bda6b6d234365fac05))

## [1.2.0](https://github.com/RIVM-bioinformatics/loculus-tools/compare/sequence-editor-frontend-v1.1.0...sequence-editor-frontend-v1.2.0) (2026-10-27)


### Features

* update to latest gen-epix-up dependencies ([b5883ef](https://github.com/RIVM-bioinformatics/loculus-tools/commit/b5883ef9a8741ad0e1601fed6110d4ca43fae8b4))

## [1.1.0](https://github.com/RIVM-bioinformatics/loculus-tools/compare/sequence-editor-frontend-v1.0.1...sequence-editor-frontend-v1.1.0) (2026-10-20)


### Features

* **frontend:** allow demo impor buttons to be set through the config ([160ac88](https://github.com/RIVM-bioinformatics/loculus-tools/commit/160ac88617c627ab51d406d2d09cb8df314c7bae))
* **frontend:** allow page customization ([#61](https://github.com/RIVM-bioinformatics/loculus-tools/issues/61)) ([6268b9e](https://github.com/RIVM-bioinformatics/loculus-tools/commit/6268b9ed4c57dd056753c74190763eb6e602376b))
* **sequence-editor, engine:** mutate bases in multi-row and multi-column ranges as a single operation ([4c4aa64](https://github.com/RIVM-bioinformatics/loculus-tools/commit/4c4aa64ed0cbf06a78f196645535e9508427a2b2))

## [1.0.1](https://github.com/RIVM-bioinformatics/loculus-tools/compare/sequence-editor-frontend-v1.0.0...sequence-editor-frontend-v1.0.1) (2026-10-19)


### Bug Fixes

* fix release please old package paths ([450c9f9](https://github.com/RIVM-bioinformatics/loculus-tools/commit/450c9f95d9177875f0fa4be5f4154f8b5605df08))

## 1.0.0 (2026-10-19)


### Features

* **sequence-editor, engine:** add dedicated fast export functionality for gapped and ungapped sequences ([#51](https://github.com/RIVM-bioinformatics/loculus-tools/issues/51)) ([2a437e6](https://github.com/RIVM-bioinformatics/loculus-tools/commit/2a437e61da349de5ff27a2fe3ced12e4a52a0d58))
* setup dependency-injection ([48fd7d9](https://github.com/RIVM-bioinformatics/loculus-tools/commit/48fd7d9279e5934edf4d08f591ff9ef1383b53f9))


### Bug Fixes

* fix release please config and trigger release ([d44f2b2](https://github.com/RIVM-bioinformatics/loculus-tools/commit/d44f2b27e68797d5bf2f70d21f1a1b2b238378d8))

## [0.2.0](https://github.com/RIVM-bioinformatics/loculus-tools/compare/sequence-editor-frontend-v0.1.7...sequence-editor-frontend-v0.2.0) (2026-10-14)


### Features

* **frontend:** update all dependencies to latest ([49c674b](https://github.com/RIVM-bioinformatics/loculus-tools/commit/49c674b29607412ffce52743f6025dcc34e7e197))


### Bug Fixes

* **sequence-editor,engine:** correct alignment display format in status bar ([b3e4b18](https://github.com/RIVM-bioinformatics/loculus-tools/commit/b3e4b185a3d8f7452c757208b9c1c6431ef55bce))

## [0.1.7](https://github.com/RIVM-bioinformatics/loculus-tools/compare/sequence-editor-frontend-v0.1.6...sequence-editor-frontend-v0.1.7) (2026-10-13)


### Bug Fixes

* fix pnpm lock ([daa2a97](https://github.com/RIVM-bioinformatics/loculus-tools/commit/daa2a9756ee6df7330fde967287fcfb33b5d6506))

## [0.1.6](https://github.com/RIVM-bioinformatics/loculus-tools/compare/sequence-editor-frontend-v0.1.5...sequence-editor-frontend-v0.1.6) (2026-10-13)


### Bug Fixes

* setup peer dependencies correctly ([cec8b44](https://github.com/RIVM-bioinformatics/loculus-tools/commit/cec8b441e90a2fe5619b8c28f58509d13ec1f830))

## [0.1.5](https://github.com/RIVM-bioinformatics/loculus-tools/compare/sequence-editor-frontend-v0.1.4...sequence-editor-frontend-v0.1.5) (2026-10-13)


### Bug Fixes

* publish dist folders ([02cff4a](https://github.com/RIVM-bioinformatics/loculus-tools/commit/02cff4ac844a9208bdbef0a636afe15f83b3f25e))

## [0.1.4](https://github.com/RIVM-bioinformatics/loculus-tools/compare/sequence-editor-frontend-v0.1.3...sequence-editor-frontend-v0.1.4) (2026-10-13)


### Bug Fixes

* change version specifier for workspace packages ([b4a2d72](https://github.com/RIVM-bioinformatics/loculus-tools/commit/b4a2d72017faf76d8ebec4a77ca1142ecfb7312e))

## [0.1.3](https://github.com/RIVM-bioinformatics/loculus-tools/compare/sequence-editor-frontend-v0.1.2...sequence-editor-frontend-v0.1.3) (2026-10-13)


### Bug Fixes

* fix repository URL once more ([2094f8e](https://github.com/RIVM-bioinformatics/loculus-tools/commit/2094f8e27412eebbe2c4308f31a5d5d8341d94c5))

## [0.1.2](https://github.com/RIVM-bioinformatics/loculus-tools/compare/sequence-editor-frontend-v0.1.1...sequence-editor-frontend-v0.1.2) (2026-10-13)


### Bug Fixes

* fix repository URL in package.json files ([b9afa16](https://github.com/RIVM-bioinformatics/loculus-tools/commit/b9afa16b4621a1ded75e908fce0d28b01cf0c8d5))

## [0.1.1](https://github.com/RIVM-bioinformatics/loculus-tools/compare/sequence-editor-frontend-v0.1.0...sequence-editor-frontend-v0.1.1) (2026-10-13)


### Bug Fixes

* fix build of sequence-editor-frontend ([2818746](https://github.com/RIVM-bioinformatics/loculus-tools/commit/2818746276bfa4b064f41083d989b2f3d6a3bf35))
* trigger release ([36721cc](https://github.com/RIVM-bioinformatics/loculus-tools/commit/36721ccb4cf1541a7f42ae64445fb8304a9c4c57))

## 0.1.0 (2026-10-13)


### Features

* setup release please ([8cb6a5a](https://github.com/RIVM-bioinformatics/loculus-tools/commit/8cb6a5ad5325b37737d95bef2e6892892b7d4043))
