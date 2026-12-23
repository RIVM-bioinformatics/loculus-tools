# AGENTS.md

## Repository Overview

`loculus-tools` is a private pnpm/Lerna monorepo containing browser-based tools
for curation and ad-hoc analysis in the Loculus platform. The repository is
organized around independently runnable applications rather than a shared
runtime service. Most application code is TypeScript/React; computationally
intensive functionality can be implemented in Rust and compiled to WebAssembly.

The current top-level layout is:

```text
.
├── package.json              # Root scripts, package manager, and dev tooling
├── pnpm-workspace.yaml       # Workspace package globs and approved builds
├── lerna.json                # Lerna package globs and pnpm client
├── packages/apps/
│   ├── mst-viewer/           # Minimum spanning tree viewer (placeholder here)
│   ├── phylogeny-viewer/     # React/Vite phylogenetic tree viewer
│   ├── record-merger/        # Record merging tool (placeholder here)
│   └── sequence-editor/      # React/Vite UI plus Rust/WASM MSA engine
├── packages/common/
│   ├── config/                # Shared Vite/Vitest config factories
│   └── frontend/              # Shared React/Vite frontend foundation
├── scripts/
│   ├── build-wasm.mjs         # Builds every discovered Rust engine
│   ├── installDep.mjs        # Dependency/install helper
│   ├── install-linked.mjs     # Linked-package install helper
│   └── update-exports.mjs    # Generates package export maps
├── .husky/                   # Git hook configuration
└── .vscode/                  # Workspace/editor settings
```

`CLAUDE.md` delegates repository instructions to this file. Keep this document
as the shared source of truth for Copilot, Codex, Cursor, and other agents.

## Package and Workspace Model

The root `package.json` uses pnpm `12.14.0` and Lerna `10.1.1`. Lerna and the
pnpm workspace discover the following package families:

```text
packages/apps/**/frontend
packages/apps/**/frontend-demo
packages/apps/**/engine/wasm
packages/common/**
```

The pnpm workspace includes:

```yaml
packages:
  - packages/apps/**/frontend
  - packages/apps/**/frontend-demo
  - packages/apps/**/engine/wasm
  - packages/common/**
```

The Rust `engine` directories are build inputs, not pnpm packages. Their output
is written into sibling `wasm` packages. A frontend that consumes an engine uses
a `workspace:^` dependency on that generated package.

### Application status

- `packages/apps/phylogeny-viewer/frontend` is a reusable React/Vite library
  package (`@rivm-loculus-tools/phylogeny-viewer`) with validate, lint,
  lint-fix, update-exports, check-types, build, and preview scripts.
- `packages/apps/phylogeny-viewer/frontend-demo` is a standalone React/Vite demo
  application (`@rivm-loculus-tools/phylogeny-viewer-demo`) with start, build,
  preview, and validation scripts.
- `packages/apps/sequence-editor/engine` is a Rust crate compiled for native
  tests and WebAssembly.
- `packages/apps/sequence-editor/frontend` is a reusable React/Vite UI component
  and library package (`@rivm-loculus-tools/sequence-editor`) with validate,
  lint, lint-fix, update-exports, check-types, start, build, and preview scripts.
- `packages/apps/sequence-editor/frontend-demo` is a standalone React/Vite demo
  application (`@rivm-loculus-tools/sequence-editor-demo`) mounting
  `SequenceEditorDemoApp`, with start, build, preview, and validation scripts.
- `packages/apps/propagator/frontend` is the reusable React/Vite submission
  preview and propagation package (`@rivm-loculus-tools/propagator`).
- `packages/apps/propagator/frontend-demo` is its authenticated React/Vite demo
  (`@rivm-loculus-tools/propagator-demo`), with sample data and a local submit
  endpoint mock.
- `packages/common/frontend` is a shared frontend foundation package
  (`@rivm-loculus-tools/common-frontend`).
- `packages/common/config` provides shared Vite library configuration factories
  (`@rivm-loculus-tools/common-config`). Keep package-specific build and test
  options in each package's `vite.config.ts`; Vitest settings belong there too.
- `packages/apps/mst-viewer` currently contains only `.gitkeep` files in its
  `frontend`, `engine`, and `wasm` directories. Do not assume it is buildable.
- `packages/apps/record-merger` currently contains only `.gitkeep` files in its
  `frontend`, `engine`, and `wasm` directories. Do not assume it is buildable.

Do not add a package to the root scripts merely because its directory exists.
First add the package manifest and the scripts expected by the Lerna commands.

## Architecture

### Common frontend shape

Frontend packages are browser applications built with React and Vite. Their
usual boundary is:

```text
index.html
  -> src/main.tsx
    -> application root component
      -> pages / feature components
        -> services, stores, hooks, models, and utilities
```

The UI owns presentation, user interaction, routing/deep-link handling, and
browser APIs. Domain-specific computation should remain behind a service,
worker, or engine boundary instead of being spread through view components.

### Phylogeny viewer

`packages/apps/phylogeny-viewer/frontend-demo/src/main.tsx` mounts the demo
application `PhylogenyViewerDemoApp` under `StrictMode`. The reusable library source
tree under `packages/apps/phylogeny-viewer/frontend/src/` is organized into:

- `components/app` and `components/pages` for application/page composition.
- `components/dialogs` for import and validation feedback flows.
- `components/ui` for reusable UI wrappers.
- `classes/services` for long-lived services, including the FastTree and TN93
  Aioli services and their shared abstract service.
- `models` for calculation, FASTA, metadata, and tree data shapes.
- `stores` for UI state managed with Zustand.
- `hooks` for cross-cutting behavior such as deep linking.
- `utils` for color generation, export, FASTA parsing, metadata parsing, and URL
  handling.
- `theme` and `@types` for styling, fonts, and local/external type declarations.

The application performs analysis in the browser. It supports two calculation
paths: TN93 distance calculation followed by neighbor joining, and FastTree via
Biowasm/Aioli. Tool preloading is worker-backed. Tree rendering is delegated to
the Gen-EpiX phylogenetic tree component on an HTML5 Canvas. FASTA alignment
validation, TSV metadata enrichment, search, inspection, collapse/expand, and
Newick/image export remain client-side concerns.

The viewer also supports deep links with `input-fasta` and `input-metadata`
query parameters. Keep URL parsing and data-import error handling in the
existing hook/dialog boundaries rather than inside the tree renderer.

### Sequence editor

The sequence editor has three explicit layers:

```text
React UI (SequenceEditor)
  -> EditorWorkerService (Comlink proxy + command queue)
    -> EngineWorker / AlignerWorker (Web Workers)
      -> wasm-bindgen MsaEngine (+ Tsify wire types)
        -> Rust alignment matrix, domain modules, and edit history
```

The Rust engine under `packages/apps/sequence-editor/engine/src/` is the single
source of truth for the alignment. `lib.rs` is the thin `#[wasm_bindgen]`
entrypoint; core primitives live at the crate root (`alphabets`, `constants`,
`data_modification`, `errors`, `viewport`), while domain logic lives in
dedicated modules (`alignment`, `history`, `io`, `mutations`, `search`).
Mutating `MsaEngine` methods go through `track_modification` and return
`Result<DataModificationResult, StructuredEngineError>`, with TypeScript
declarations emitted directly into `engine/wasm/sequence_editor.d.ts` via
`tsify`. The engine does not access the DOM, network, or React.

The frontend worker bridge lives under `frontend/src/classes/workers/`
(`EngineWorker`, `AlignerWorker`) and `frontend/src/classes/services/`
(`EditorWorkerService`). `EditorWorkerService` serializes commands through a
Comlink proxy, propagates `DataModificationResult` and `StructuredEngineError`,
and runs off-thread MAFFT re-alignment in an ephemeral `AlignerWorker`.

The renderer requests only the visible viewport. Coordinates are inclusive
0-indexed ranges; Rust `update_viewport` returns full clamped rows padded to
`alignment_width` with ASCII space (`0x20`), and `EngineWorker` slices visible
columns into a fixed-stride `rows * cols` buffer (optionally attaching
`codon_overlay` or returning translated views via `translate`). After a
mutation (`result.changed === true`), refetch metadata and the affected
viewport. The engine's API and design contracts are documented in:

- `packages/apps/sequence-editor/engine/engine-api.md` for frontend consumers.
- `packages/apps/sequence-editor/engine/engine.md` for Rust implementation and
  data-structure details.

The standalone demo entry point in `packages/apps/sequence-editor/frontend-demo/src/main.tsx`
mounts `SequenceEditorDemoApp`, while `packages/apps/sequence-editor/frontend`
exposes the production-facing library components (`SequenceEditor`, `SequenceEditorApp`),
services, and state stores.

### Propagator

The propagator loads FASTA and metadata from `input-fasta` and `input-metadata`
URL parameters, authenticates through the shared `App`, and previews a
submission before confirming. It strips accession fields, maps the FASTA
headers to metadata `id` values, and submits multipart data to
`{return-url}/{target-organism}/submit` with OPEN data-use terms.

### Rust/WASM build boundary

Any app with an `engine/Cargo.toml` is discovered by
`scripts/build-wasm.mjs`. The script:

1. Checks that `wasm-pack` is installed.
2. Prefers `~/.cargo/bin` so rustup's toolchain is used.
3. Runs `wasm-pack build --target web --out-dir wasm` from the engine.
4. Rewrites the generated WASM package name to
   `@rivm-loculus-tools/<app>-wasm`.
5. Removes the engine's generated `target` directory.

The generated `wasm` directory is ignored by default. Its `package.json` must
be force-added for a new engine package so pnpm can resolve its `workspace:^`
dependency on a fresh checkout before the first postinstall build.

Do not hand-edit generated WASM JavaScript, TypeScript declarations, or binary
files. Change Rust sources or the build script, then regenerate the output.

## Tooling and Commands

Run commands from the repository root unless a command explicitly says
otherwise.

### Initial setup

Prerequisites:

- Node.js 18 or newer.
- pnpm 12.14.0, as pinned by the root `packageManager` field.
- Rust via rustup and `wasm-pack` 0.15.1 for the sequence editor or any Rust engine.

```bash
pnpm install
```

The root `postinstall` invokes `pnpm run build-wasm`. If pnpm reports
`Already up to date` and does not run lifecycle scripts, force the lifecycle:

```bash
pnpm install --force
```

This behavior matters after changing a lifecycle script without changing the
dependency graph.

### Root scripts

```bash
pnpm build-wasm              # Build every discovered Rust engine to WASM
pnpm start-phylo             # Start phylogeny-viewer demo through its workspace filter
pnpm start-seq               # Start sequence-editor demo through its workspace filter
pnpm update-exports          # Run export-map generation across Lerna packages
pnpm validate                # Run each package's validate script with streaming
pnpm lint                    # Run each package's lint script
pnpm lint-fix                # Auto-fix lint issues package-wide
pnpm check-types             # Type-check packages that expose this script
pnpm test                    # Run packages' test-run scripts
pnpm build                   # Build packages that expose build scripts
pnpm add-missing-translations
pnpm clean                   # Remove Lerna package node_modules and root modules
```

`validate`, `lint`, `check-types`, `test`, and `build` are Lerna fan-out
commands. A package must define the corresponding script to participate
reliably. The root currently has no application runtime or backend server.

### Package-scoped commands

Use pnpm filters to avoid running unrelated packages:

```bash
pnpm --filter @rivm-loculus-tools/phylogeny-viewer-demo start
pnpm --filter @rivm-loculus-tools/phylogeny-viewer lint
pnpm --filter @rivm-loculus-tools/phylogeny-viewer check-types
pnpm --filter @rivm-loculus-tools/phylogeny-viewer build
pnpm --filter @rivm-loculus-tools/phylogeny-viewer preview

pnpm --filter @rivm-loculus-tools/sequence-editor-demo start
pnpm --filter @rivm-loculus-tools/sequence-editor lint
pnpm --filter @rivm-loculus-tools/sequence-editor check-types
pnpm --filter @rivm-loculus-tools/sequence-editor test-run
pnpm --filter @rivm-loculus-tools/sequence-editor build

pnpm --filter @rivm-loculus-tools/propagator validate
pnpm --filter @rivm-loculus-tools/propagator build
pnpm --filter @rivm-loculus-tools/propagator-demo start
```

Both the phylogeny viewer and sequence editor packages define `validate`, `lint`,
and `check-types` scripts (`validate` executes `lint` followed by `check-types`).
The sequence editor frontend defines `test-run` for its Vitest suite; the phylogeny
viewer frontend does not currently define an automated unit test runner script.

### Rust checks

Run Rust checks from `packages/apps/sequence-editor/engine`:

```bash
cargo test
cargo fmt -- --check
cargo clippy --all-targets --all-features -- -D warnings
```

Use `wasm-pack build --target web --out-dir wasm` there when a focused WASM
rebuild is needed. The root script is preferred when multiple engine packages
must be rebuilt.

## Development Conventions

- Preserve the existing package boundaries. Put shared behavior in an existing
  service, hook, model, utility, or engine layer before introducing a new
  cross-package abstraction.
- Keep browser-only behavior in frontend packages. Keep alignment state and
  mutations in the Rust engine; keep worker protocol concerns in the worker
  bridge; keep rendering concerns in React/canvas components.
- Use the existing React, MUI, Emotion, Zustand, i18next, and Gen-EpiX patterns
  already present in the package being changed.
- Reuse `@rivm-loculus-tools/common-config` for UI library Vite configs and pass
  package-specific build/test options to its factory rather than duplicating the
  common library setup.
- Always respect the repository's `.editorconfig`: use UTF-8, LF line endings,
  two-space indentation, spaces rather than tabs, single quotes where the
  language/tooling supports quote configuration, and a final newline.
- Use the package's existing TypeScript configuration and ESLint configuration.
  Do not introduce a second formatter or a new build system for one package.
- Prefer named types and existing models over duplicating object shapes in
  components or services.
- Treat generated WASM output, Vite `dist`, Cargo `target`, and dependency
  directories as build artifacts. Do not make source changes there.
- Keep public package exports synchronized with source entry points. When a
  package uses the generated export workflow, run `pnpm update-exports` from the
  package root as required by `scripts/update-exports.mjs`.
- Keep user-facing translations in the established i18next setup and use the
  existing translation maintenance command when adding keys.

## Change and Validation Workflow

Before editing:

1. Identify the owning package and the nearest code that directly controls the
   behavior.
2. Read the package manifest and nearby README/API documentation.
3. Inspect the applicable ESLint configuration and rules before generating or
  modifying TypeScript/JavaScript code. The phylogeny viewer uses the flat
  config in `packages/apps/phylogeny-viewer/frontend/eslint.config.js`, which
  delegates to `@gen-epix/eslint-config`.
4. Check the working tree and preserve unrelated user changes.

After editing TypeScript/React:

```bash
pnpm --filter <package> lint
pnpm --filter <package> check-types
```

Always try the package's ESLint auto-fix command first when lint errors are
present. For a direct ESLint invocation, use `eslint --fix` with the same file
or source path as the package lint command. Review the result rather than
assuming auto-fix is harmless. If errors remain after auto-fix, fix them with
an LLM-guided code edit while preserving the configured rules; do not suppress
rules or disable checks merely to make the command pass.

For the phylogeny viewer, run the package `validate` script when both checks are
needed. For the sequence editor, run its build and the Rust checks when the
corresponding layer changes.

After editing Rust:

```bash
cargo fmt -- --check
cargo test
cargo clippy --all-targets --all-features -- -D warnings
pnpm run build-wasm
```

When behavior crosses the worker/WASM boundary, validate both the Rust engine
and the consuming frontend. Pay particular attention to request ordering,
buffer ownership, viewport dimensions, and error propagation.

### PR Review & Scope Guarding

- **Defect vs. Architectural Enhancement**: In reviews or when resolving review findings, strictly separate immediate defects and broken invariants from secondary architectural proposals or pre-existing technical debt.
- **Triage Development Tracks**: Keep PR changes minimal, localized, and focused exclusively on the PR's original scope. Never implement new subsystems or expand public APIs merely because a review comment suggested it as a possible enhancement.
- **Cross-Reference Existing Issues**: Before designing solutions for broader problems discovered during review, check open issues (`gh issue list --search "<keyword>" --state open`). If already tracked, link and comment on the existing issue with the new findings.
- **Open New Issues for Secondary Tracks**: If a valid architectural limitation or technical debt is discovered during review that is best resolved on a separate track, highlight it in the review and use the `create-issue` skill to open a new, well-scoped GitHub issue.

## Important Operational Pitfalls

- A successful no-op `pnpm install` may skip root lifecycle scripts. Use
  `pnpm install --force` when WASM output is missing or stale.
- `wasm-pack` 0.15.1 must be installed and its `wasm32-unknown-unknown` target
  must be available through rustup.
- The generated WASM package name is rewritten by the build script. Do not
  rename it manually in generated output.
- The engine expects pre-aligned FASTA input. It does not perform alignment and
  does not force every loaded row to have the same length.
- Sequence-editor viewport ranges are inclusive. Rust `update_viewport` returns
  full clamped rows padded to `alignment_width`; `EngineWorker` slices columns
  to maintain the frontend `bytes.length === rows * cols` invariant, and
  invalid ranges return an empty result.
- Both structural and base-substitution edits use compact, reversible
  `UndoCommand` deltas or pointer swaps (`Substitutions`, `HorizontalMove`,
  `RowReorder`, `InsertAtSubset`, `DeleteAtSubset`, `DeleteColumn`, `DeletedRow`,
  `PrependedSequences`, `ReplaceMatrix`) rather than full-matrix clones. History
  is bounded by `DEFAULT_MAX_UNDO_DEPTH` (2000) and `DEFAULT_MAX_HISTORY_BYTES`
  (256 MiB) via `VecDeque` eviction. Mutating methods return
  `DataModificationResult { changed, revision }`, and no-op mutations return
  `changed: false` while leaving history, `revision`, `aminoacid_sequences`,
  and `codon_overlay` untouched. Performance changes must preserve these
  invariants unless the engine design documentation is updated too.
- Phylogeny calculations run in the browser and may depend on worker-preloaded
  Biowasm tools. Avoid moving large calculations onto the React render path.
- `mst-viewer` and `record-merger` are not currently implemented packages in
  this checkout, despite their directory names appearing in the repository
  README.

## Agent Customization

This file is the canonical entry point for repository work. Organization of skills,
prompts, scoped instructions, custom agents, and client adapters lives in
`.agents/CUSTOMIZATION.md`.

## Documentation Map

- `README.md`: repository setup, package inventory, prerequisites, and root
  commands.
- `packages/apps/phylogeny-viewer/frontend/README.md`: phylogeny viewer
  features, development, demo data, and deep-link inputs.
- `packages/apps/sequence-editor/README.md`: sequence editor layout, setup, and
  layer architecture.
- `packages/apps/propagator/README.md`: propagator URL parameters and submission
  behavior.
- `packages/apps/sequence-editor/engine/engine-api.md`: worker-facing frontend
  API and editing rules.
- `packages/apps/sequence-editor/engine/engine.md`: Rust engine internals,
  memory model, viewport behavior, and WASM boundary.
- `packages/common/config/vite-config.factory.ts`: shared Vite/Vitest
  configuration for reusable UI libraries.
- `scripts/build-wasm.mjs`: authoritative engine discovery and generated package
  build process.
- `scripts/update-exports.mjs`: authoritative source-to-export-map generation.

When this guide conflicts with executable configuration, prefer the manifests,
scripts, and package-local implementation, then update this guide to match.
