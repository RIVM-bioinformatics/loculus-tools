# @rivm-loculus-tools/phylogeny-viewer

A reusable React package for interactive, browser-based phylogenetic analysis
and tree visualization. It supports TN93 distance calculation with
neighbor-joining and FastTree, plus sequence validation, metadata enrichment,
search, and Newick or image export.

## Install

```bash
npm install @rivm-loculus-tools/phylogeny-viewer
```

The package exports React components and utilities through named subpaths.
For example:

```ts
import { PhylogenyViewerApp } from '@rivm-loculus-tools/phylogeny-viewer/components/app/PhylogenyViewerApp';
```

React, the Loculus common frontend package, and the UI libraries are peer
dependencies. Install the peer dependencies required by the modules you use;
the complete list is in the
[package manifest](https://github.com/RIVM-bioinformatics/loculus-tools/blob/main/packages/apps/phylogeny-viewer/frontend/package.json).

## Demo and development

The demo application and development instructions are in the
[phylogeny viewer source](https://github.com/RIVM-bioinformatics/loculus-tools/tree/main/packages/apps/phylogeny-viewer).
From a checkout of the monorepo, start its demo with:

```bash
pnpm --filter @rivm-loculus-tools/phylogeny-viewer-demo start
```
