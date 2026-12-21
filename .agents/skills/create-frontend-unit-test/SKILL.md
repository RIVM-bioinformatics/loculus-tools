---
name: create-frontend-unit-test
description: >-
  Create or update focused, colocated Vitest tests for TypeScript frontend
  implementations in loculus-tools. Use for frontend unit tests only; Rust
  engine tests belong to the unit-test-builder skill.
---

# Create or Update a Frontend Unit Test

## Scope and Eligibility

- Read `.agents/AGENTS.md`, applicable frontend instructions, and the target
  package's `package.json`, `vite.config.ts`, and nearby tests before editing.
- This skill covers TypeScript and TSX source under
  `packages/apps/**/frontend` and `packages/common/frontend`. Exclude all
  source files under `packages/apps/**/frontend-demo`, including demo app
  components and demo-only helpers. Do not create or update tests for demo
  packages even when their Vite configuration supports Vitest. This skill does
  not cover Rust sources, engine crates, generated WASM, config packages, or
  build output. Use the `unit-test-builder` skill for Rust engine tests.
- Accept one source-file path or one folder per invocation. For folders,
  discover eligible targets recursively, sort by workspace-relative path, and
  complete review and validation for one target before moving to the next.
  Leave existing tests untouched for skipped targets unless removal is
  explicitly requested.
- Use the owning package's `vite.config.ts` as the source of truth for test
  inclusion, project names, environment, setup files, and coverage exclusions.
  If a source file matches `test.coverage.exclude`, skip test creation and
  per-target coverage validation for it; do not change exclusions to make a
  target eligible.
- Skip tests, specs, declarations, configuration files, generated files,
  dependency/build directories, and test harness/setup files. Also skip
  declaration-only modules, type-only barrels, and files containing only
  constant data. Do not skip a whole `models`, `constants`, or `theme`
  directory by name when a module contains executable behavior.
- Before creating a test, verify that the package's Vitest configuration
  includes the test path and supports its environment. Do not assume every
  frontend package has a `test-run` script or that TSX component tests use a
  browser runner. If the package lacks a runner, does not include the requested
  extension, or needs new render/test infrastructure, stop and ask before
  adding scripts, dependencies, or configuration.
- Preserve unrelated user changes. Do not make production changes merely to
  satisfy an incorrect test expectation. A confirmed, backward-compatible
  frontend fix may be made when necessary to test the intended contract; do
  not change Rust engine code under this skill. If the intended behavior is
  unclear or a fix would break a public contract, stop and ask.
- Keep validation package-scoped. Run repository-wide commands only when
  explicitly requested or required by a release/CI gate.

## 1. Review the Target Before Editing

For each target, complete this assessment before creating or changing a test:

1. Read the target module and identify its public behavior, inputs, defaults,
   state changes, return values, exceptions, and side effects.
2. Read the nearest relevant caller, type/API contract, dependency, or fixture
   only as needed to establish expected behavior.
3. Find tests by both filename and imports of the target. Update an existing
   colocated test rather than creating a duplicate.
4. Compare implementation and contract for boundary errors, inconsistent
   defaults, mutation, missing validation, and incorrect error handling.
5. Identify one focused check that could disprove the current understanding.
   Derive expected results from the contract and callers, not by copying the
   implementation's calculation.
6. If a likely defect is found, establish intended behavior before encoding it
   in a test. If behavior is ambiguous, ask instead of asserting a guess.

If a new likely defect appears while writing or running the test, pause that
target and establish the contract before proceeding. If the issue cannot be
resolved without a breaking change, ask for approval and stop the folder batch.

## 2. Place the Test and Choose Its Runner

- Place the test beside its source module, preserving the source extension:
  `Module.ts` → `Module.test.ts`; `Component.tsx` → `Component.test.tsx`.
- Do not add scenario suffixes or a second test file for the same source
  module. Import the target from its local module where practical.
- A colocated filename is not enough to make a test runnable. Confirm that the
  owning Vite config's `test.include` (or project-specific include) matches it.
  Follow the configured project name and environment; do not copy a
  `unit`/`browser` split from another repository.
- Prefer tests for pure utilities, stores, services, parsers, formatters, and
  worker-protocol boundaries. Mock browser APIs such as Web Workers, Canvas,
  storage, and network only at the boundary needed to isolate the frontend
  target. Do not use frontend tests to assert Rust engine internals.
- For React components or hooks, use a renderer and React testing library
  already configured in that package. Drive observable behavior and user
  actions rather than calling hook internals. If none is configured, ask before
  introducing a renderer, browser mode, dependency, or setup file.
- Use only the package's existing setup and fixtures. Keep reusable test
  helpers under an existing `src/test/` convention rather than production
  directories. Never import browser-only helpers into a Node/jsdom test unless
  the package explicitly supports that combination.

## 3. Design the Cases

Before writing assertions, make a compact matrix for the target's behavior:
inputs and partitions, expected values/errors, side effects, and the case that
covers each. Include applicable cases such as:

- omitted/default, explicit `undefined` or `null`, empty and singleton inputs;
- values below, at, and above boundaries, including zero and negative values;
- valid, malformed, whitespace-only, duplicate, and exhausted inputs;
- interacting arguments, repeated calls, mutation, and state transitions;
- dependency failure, expected exceptions, return shape, and observable side
  effects.

Use finite equivalence classes for unbounded inputs. Cover the behavior rather
than the implementation's private call order. Do not test dependency behavior
or duplicate cases only to increase test count. Record in the final summary any
important inapplicable category or remaining gap.

## 4. Write the Test

- Use the package's Vitest style and APIs (`describe`, `it`/`test`, `expect`,
  and `vi`) and follow neighboring tests.
- Keep cases deterministic, independent, and hermetic. Mock dependencies at
  their boundary and restore mocks, spies, timers, and global state.
- Parameterize cases with the same setup and assertion using `it.each` or
  `test.each`; use a title that describes the behavior actually asserted.
- Use specific matchers and assert externally observable outcomes, not
  implementation details that do not affect behavior.
- Keep fixtures typed and complete enough for the behavior under test. Avoid
  shared mutable fixtures between cases.
- Keep test output clean. A warning, error, or uncaught exception is a defect
  unless the test intentionally asserts it with a restored spy. Do not hide
  unexpected output by changing the reporter or test harness.
- Do not add coverage exemptions, test-only production branches, or broad
  mocks that make a broken behavior pass.

## 5. Validate Focused Behavior and Coverage

Run commands from the repository root. Inspect the package scripts first and
use its actual package name. Run the narrowest applicable checks:

```bash
pnpm --filter <package> exec vitest run <test-path>
pnpm --filter <package> run lint-fix
pnpm --filter <package> run lint
pnpm --filter <package> run check-types
```

Only run scripts that exist. Use `test-run` for the package suite when the
package defines it or when suite-level validation is required. Do not use the
root `pnpm test` command for a focused test; it fans out through Lerna.

For a target not excluded by the owning Vite config, require 100% statements,
branches, functions, and lines when the configured coverage provider is
installed and available. Run focused coverage against the complete test file
and only the target source file, adding `--project <name>` only when that
project is declared in the package config:

```bash
pnpm --filter <package> exec vitest run --coverage \
  --coverage.include=<source-path> [--project <configured-project>] <test-path>
```

Verify that the target source actually appears in the report; a passing command
with no collected target is not coverage evidence. Do not average unrelated
files or edit exclusions to claim a threshold. If the provider is missing,
coverage cannot be verified, or the target cannot reach the required
threshold, report that plainly and ask before adding dependencies or weakening
the requirement.

After focused tests, inspect any coverage gaps and add only behavior-based
cases. Check verbose test output when warnings or uncaught errors are possible.
Do not commit generated coverage output. If implementation changed, validate
the owning frontend package and directly affected callers. If a frontend
change crosses the worker/WASM boundary, also run the existing Rust checks for
that engine without changing Rust sources under this skill.

Run package `lint` and `check-types` scripts when they exist. If lint reports
fixable issues, use the package's `lint-fix` script only when its scope is
appropriate; otherwise run ESLint's `--fix` on the changed test file and
inspect the result. Do not auto-fix unrelated package files.

## Final Checklist

- The requested source or folder was within the frontend scope.
- All `frontend-demo` sources were excluded from test creation.
- Each eligible source was reviewed and processed in sorted order; exclusions
  and unsupported test configurations were reported.
- Tests are colocated, unique, and included by the owning package's configured
  Vitest project.
- Existing runner, setup, mocks, and fixtures were reused; no unapproved test
  infrastructure was added.
- Applicable success, failure, boundary, state, and side-effect cases were
  covered without encoding a suspected defect as expected behavior.
- Coverage was verified for each eligible target when supported, or explicitly
  reported as unavailable/incomplete.
- Lint, type checks, and focused tests were run using commands that exist in
  the owning package; results are reported accurately.
- Rust engine changes were not made under this skill. Any production changes
  and backward-compatibility impact are stated in the final summary.
