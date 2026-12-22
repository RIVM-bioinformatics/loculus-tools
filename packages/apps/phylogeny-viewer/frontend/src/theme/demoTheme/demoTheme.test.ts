import {
  describe,
  expect,
  it,
} from 'vitest';

import {
  createPhylogenyViewerTheme,
  createPhylogenyViewerThemeOptions,
} from './demoTheme';

describe('phylogeny viewer theme', () => {
  it('extends shared theme options with tree styling', () => {
    const options = createPhylogenyViewerThemeOptions('light');
    const dimFn: unknown = options.components?.GenEpixUiPhylogeneticTree?.defaultProps?.dimFn;
    const dimmedColor: unknown = typeof dimFn === 'function'
      ? Reflect.apply(dimFn, undefined, ['#000000'])
      : undefined;

    expect(options.palette?.mode).toBe('light');
    expect(options.components?.MuiButton).toBeDefined();
    expect(options.components?.GenEpixUiPhylogeneticTree).toMatchObject({
      backgroundColor: '#fff',
      labelFont: '0.7rem "Roboto Flex"',
      regularFillColorSupportLine: '#E0E6F1',
      scaleColor: '#334155',
      scaleFont: 'bold 0.7rem "Roboto Flex"',
      supportLineColorLinked: '#0f0',
      supportLineColorUnlinked: '#f00',
      treeColor: '#334155',
    });
    expect(typeof dimFn).toBe('function');
    expect(dimmedColor).toBeTruthy();
  });

  it('creates a Material UI theme with the requested palette mode', () => {
    const theme = createPhylogenyViewerTheme('dark');

    expect(theme.palette.mode).toBe('dark');
    expect(theme.components?.GenEpixUiPhylogeneticTree).toMatchObject({
      backgroundColor: '#fff',
      treeColor: '#334155',
    });
  });
});
