# @rivm-loculus-tools/propagator

A reusable React package for previewing and submitting FASTA sequences with
metadata to a target Loculus organism collection. The app authenticates through
the shared Loculus frontend and shows a submission preview before confirmation.

## Install

```bash
npm install @rivm-loculus-tools/propagator
```

The package exposes the app, page, header, and standard configuration utility
through public subpaths. For example:

```ts
import { PropagatorApp } from '@rivm-loculus-tools/propagator/components/app/PropagatorApp';
```

The app reads `auth-client-id`, `auth-endpoint`, `auth-realm`, `return-url`,
`target-organism`, `input-fasta`, and `input-metadata` from the URL. It removes
`accession` and `accessionVersion` metadata columns, matches FASTA headers to
unique metadata `id` values, uses `groupId`, and submits with
`dataUseTermsType=OPEN` to `{return-url}/{target-organism}/submit`.

React, the Loculus common frontend package, and the UI libraries are peer
dependencies. Install the peer dependencies required by the modules you use;
the complete list is in the
[package manifest](https://github.com/RIVM-bioinformatics/loculus-tools/blob/main/packages/apps/propagator/frontend/package.json).
The monorepo's [propagator source](https://github.com/RIVM-bioinformatics/loculus-tools/tree/main/packages/apps/propagator)
contains demo and development instructions.
