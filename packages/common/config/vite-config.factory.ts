import {
  globSync,
  readFileSync,
} from 'node:fs';
import {
  dirname,
  join,
  resolve,
} from 'node:path';

import react from '@vitejs/plugin-react';
import {
  esmExternalRequirePlugin,
  normalizePath,
} from 'vite';
import type { PluginOption } from 'vite';
import dts from 'vite-plugin-dts';
import { libInjectCss } from 'vite-plugin-lib-inject-css';
import type { Target } from 'vite-plugin-static-copy';
import { viteStaticCopy } from 'vite-plugin-static-copy';
import svgr from 'vite-plugin-svgr';
import { defineConfig } from 'vitest/config';
import type { InlineConfig } from 'vitest/node';

type PackageManifest = {
  peerDependencies?: Record<string, string>;
};

type UiLibraryViteConfigOptions = {
  additionalEntryDirectories?: string[];
  additionalFlatEntryDirectories?: string[];
  base?: string;
  injectCss?: boolean;
  plugins?: PluginOption[];
  root: string;
  test?: InlineConfig;
  tsconfigPath?: string;
  useReactPlugin?: boolean;
  useSvgrPlugin?: boolean;
};

const entryDirectories = [
  'classes',
  'components',
  'constants',
  'context',
  'dataHooks',
  'hoc',
  'hooks',
  'locale',
  'pages',
  'routes',
  'stores',
  'theme',
  'utils',
];

const flatEntryDirectories = [
  'models',
  'constants',
  'setup',
];

const createPeerDependencyExternalPatterns = (root: string): RegExp[] => {
  const packageJson = JSON.parse(
    readFileSync(join(root, 'package.json'), 'utf8'),
  ) as PackageManifest;

  return Object.keys(packageJson.peerDependencies ?? {}).map((dependency) => {
    const escapedDependency = dependency.replace(/[.*+?^${}()|[\]\\]/g, String.raw`\$&`);
    return new RegExp(`^${escapedDependency}(?:/.+)?$`);
  });
};

const discoverEntries = (
  root: string,
  extraEntryDirectories: string[],
  extraFlatEntryDirectories: string[],
): { entries: Record<string, string>; flatKeys: Set<string> } => {
  const entries: Record<string, string> = {};
  const flatKeys = new Set<string>();
  const normalizedRoot = normalizePath(root);
  const srcDirectory = normalizePath(join(root, 'src'));
  const srcDirectoryPrefix = `${srcDirectory}/`;
  const rootPrefix = `${normalizedRoot}/`;

  globSync([...entryDirectories, ...extraEntryDirectories].map((directory) => join(srcDirectory, directory, '**', 'index.ts')))
    .map(normalizePath)
    .forEach((file) => {
      const key = dirname(file).replace(srcDirectoryPrefix, '');
      entries[key] = `./${file.replace(rootPrefix, '')}`;
    });

  globSync([...flatEntryDirectories, ...extraFlatEntryDirectories].map((directory) => join(srcDirectory, directory, '*.ts')), {
    exclude: ['**/*.test.ts', '**/*.spec.ts'],
  })
    .map(normalizePath)
    .filter((file) => !file.endsWith('/index.ts'))
    .forEach((file) => {
      const key = file.replace(srcDirectoryPrefix, '').replace(/\.ts$/, '');
      entries[key] = `./${file.replace(rootPrefix, '')}`;
      flatKeys.add(key);
    });

  return { entries, flatKeys };
};

const createStaticCopyTargets = (root: string): Target[] => {
  const targets: Target[] = [
    {
      dest: '@types',
      rename: { stripBase: true },
      src: ['./src/@types/**/*.d.ts'],
    },
    {
      dest: './locale',
      rename: { stripBase: true },
      src: ['./src/locale'],
    },
  ];

  return targets.filter((target) => {
    const sources = Array.isArray(target.src) ? target.src : [target.src];
    return sources.some((source) => globSync(resolve(root, source)).length > 0);
  });
};

export const createUiLibraryViteConfig = (options: UiLibraryViteConfigOptions) => {
  const {
    additionalEntryDirectories = [],
    additionalFlatEntryDirectories = [],
    base,
    injectCss = false,
    plugins = [],
    root,
    test,
    tsconfigPath = './tsconfig.build.json',
    useReactPlugin = false,
    useSvgrPlugin = false,
  } = options;
  const { entries, flatKeys } = discoverEntries(root, additionalEntryDirectories, additionalFlatEntryDirectories);
  const configPlugins: PluginOption[] = [...plugins];

  if (useReactPlugin) {
    configPlugins.push(react());
  }
  if (useSvgrPlugin) {
    configPlugins.push(svgr());
  }
  if (injectCss) {
    configPlugins.push(libInjectCss());
  }

  configPlugins.push(
    dts({
      entryRoot: './src',
      insertTypesEntry: false,
      tsconfigPath,
    }),
    viteStaticCopy({
      targets: createStaticCopyTargets(root),
    }),
  );

  return defineConfig({
    ...(base && { base }),
    build: {
      copyPublicDir: false,
      lib: {
        entry: entries,
        fileName: (_format, entryAlias) => {
          if (entryAlias === 'index') {
            return 'index.js';
          }
          return flatKeys.has(entryAlias) ? `${entryAlias}.js` : `${entryAlias}/index.js`;
        },
        formats: ['es'],
      },
      rolldownOptions: {
        output: {
          chunkFileNames: '_chunks/[name].js',
        },
        plugins: [
          esmExternalRequirePlugin({
            external: createPeerDependencyExternalPatterns(root),
          }),
        ],
        treeshake: true,
      },
      sourcemap: true,
    },
    plugins: configPlugins,
    ...(test && { test }),
  });
};
