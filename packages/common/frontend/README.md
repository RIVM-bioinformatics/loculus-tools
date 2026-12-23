# @rivm-loculus-tools/common-frontend

Shared React components, services, hooks, and utilities used by Loculus browser
tools. The package provides common application layout and authentication,
FASTA/metadata workflows, page components, and browser-side helpers.

## Install

```bash
npm install @rivm-loculus-tools/common-frontend
```

Import functionality through its public subpath exports, for example:

```ts
import { App } from '@rivm-loculus-tools/common-frontend/components/app/App';
import { FastaUtil } from '@rivm-loculus-tools/common-frontend/utils/FastaUtil';
```

React, MUI, Emotion, i18next, and the Gen-EpiX UI packages are external peer
dependencies. Install the peer dependencies required by the modules you use;
the complete list is in the
[package manifest](https://github.com/RIVM-bioinformatics/loculus-tools/blob/main/packages/common/frontend/package.json).

For examples of the package used by Loculus tools, see the
[loculus-tools repository](https://github.com/RIVM-bioinformatics/loculus-tools).
