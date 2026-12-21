import 'reflect-metadata';
import {
  act,
  cleanup,
  render,
} from '@testing-library/react';
import { container } from 'tsyringe';
import {
  afterEach,
  beforeEach,
  describe,
  expect,
  it,
  vi,
} from 'vitest';
import type { PhylogeneticTreeProps } from '@gen-epix/ui-phylogenetic-tree/components/PhylogeneticTree';
import { PhylogeneticTree } from '@gen-epix/ui-phylogenetic-tree/components/PhylogeneticTree';
import { NewickUtil } from '@gen-epix/ui-phylogenetic-tree/utils/NewickUtil';
import type { TreePathProperties } from '@gen-epix/ui-phylogenetic-tree/models/tree.models';
import { ExportUtil } from '@rivm-loculus-tools/common-frontend/utils/ExportUtil';
import type { MetadataParseResult } from '@rivm-loculus-tools/common-frontend/models/metadata.models';

import { PhylogenyViewerEventBusService } from '../../../classes/services/PhylogenyViewerEventBusService';
import { TREE_CONFIG } from '../../../constants/tree';
import { TREE_DOWNLOAD_TYPE } from '../../../models/tree.models';
import { phylogenyViewerStore } from '../../../stores/phylogenyViewerStore';

import { PhylogenyTreeView } from './PhylogenyTreeView';

vi.mock('@gen-epix/ui-phylogenetic-tree/components/PhylogeneticTree', () => ({
  ['PhylogeneticTree']: vi.fn(() => null),
}));

vi.mock('./PhylogenyTreeViewDraggableNodeTooltip', () => ({
  ['PhylogenyTreeViewDraggableNodeTooltip']: () => null,
}));

const recordA = {
  country: 'NL',
  id: 'A',
  region: 'North',
};
const recordB = {
  country: 'BE',
  id: 'B',
  region: '',
};
const parsedMetadata: MetadataParseResult = {
  columns: ['id', 'country', 'region'],
  records: [recordA, recordB],
  recordsByAccession: {},
  recordsByColumn: {
    country: {
      BE: recordB,
      NL: recordA,
    },
    id: {
      A: recordA,
      B: recordB,
    },
  },
  recordsBySampleId: {
    A: recordA,
    B: recordB,
  },
};

let eventBusService: PhylogenyViewerEventBusService;

const getTreeProps = (): PhylogeneticTreeProps => {
  const props = vi.mocked(PhylogeneticTree).mock.lastCall?.[0];
  if (!props) {
    throw new Error('PhylogeneticTree was not rendered');
  }
  return props;
};

const clickPath = (pathProperties: TreePathProperties): void => {
  const onPathClick = getTreeProps().onPathClick;
  if (!onPathClick) {
    throw new Error('PhylogeneticTree has no path-click handler');
  }

  act(() => onPathClick({
    mouseEvent: new MouseEvent('click', { clientX: 24, clientY: 42 }),
    pathProperties,
  }));
};

describe('PhylogenyTreeView', () => {
  beforeEach(() => {
    container.reset();
    eventBusService = new PhylogenyViewerEventBusService();
    container.registerInstance(PhylogenyViewerEventBusService, eventBusService);
    phylogenyViewerStore.setState(phylogenyViewerStore.getInitialState(), true);
    vi.clearAllMocks();
  });

  afterEach(() => {
    cleanup();
    container.reset();
    vi.restoreAllMocks();
  });

  it('passes an empty tree and raw leaf labels for blank Newick input', () => {
    render(
      <PhylogenyTreeView newick={'  \n '} />,
    );

    const props = getTreeProps();
    expect(props.tree).toBeUndefined();
    expect(props.sortedLeafNames).toEqual([]);
    expect(props.getLeafLabel?.('sample-1')).toBe('sample-1');
    expect(props.nodeNameColors).toBeUndefined();
  });

  it('parses Newick and maps metadata labels and colors for known and missing records', () => {
    phylogenyViewerStore.setState({
      colorByField: 'country',
      colorMap: {
        NL: {
          color: '#123456',
          count: 1,
          isMissing: false,
        },
      },
      matchKeyField: 'id',
      parsedMetadata,
      selectedLabelFields: ['id', 'country', 'region'],
    });

    render(
      <PhylogenyTreeView newick={'((A,B),C);'} />,
    );

    const props = getTreeProps();
    expect(props.tree).toBeDefined();
    expect(props.sortedLeafNames).toHaveLength(3);
    expect(props.sortedLeafNames).toEqual(expect.arrayContaining(['A', 'B', 'C']));
    expect(props.getLeafLabel?.('A')).toBe('A | NL | North');
    expect(props.getLeafLabel?.('B')).toBe('B | BE | <missing>');
    expect(props.getLeafLabel?.('C')).toBe('C');
    expect(props.nodeNameColors).toEqual({
      A: '#123456',
      B: TREE_CONFIG.MISSING_COLOR,
      C: TREE_CONFIG.MISSING_COLOR,
    });
    expect(props.headerHeight).toBe(TREE_CONFIG.TREE_HEADER_HEIGHT);
    expect(props.shouldShowDistances).toBe(true);
    expect(props.shouldShowLeafLabels).toBe(true);
  });

  it('uses the missing color when a metadata record has an empty value', () => {
    const metadataWithEmptyCountry: MetadataParseResult = {
      ...parsedMetadata,
      recordsByColumn: {
        ...parsedMetadata.recordsByColumn,
        id: {
          A: { ...recordA, country: '' },
        },
      },
    };
    phylogenyViewerStore.setState({
      colorByField: 'country',
      colorMap: {
        NL: {
          color: '#123456',
          count: 1,
          isMissing: false,
        },
      },
      matchKeyField: 'id',
      parsedMetadata: metadataWithEmptyCountry,
    });

    render(
      <PhylogenyTreeView newick={'(A);'} />,
    );

    expect(getTreeProps().nodeNameColors).toEqual({
      A: TREE_CONFIG.MISSING_COLOR,
    });
  });

  it('logs Newick parse failures and renders without a tree', () => {
    const parseError = new Error('invalid Newick');
    const parseSpy = vi.spyOn(NewickUtil, 'parse').mockImplementation(() => {
      throw parseError;
    });
    const consoleError = vi.spyOn(console, 'error').mockImplementation(() => undefined);

    render(
      <PhylogenyTreeView newick={'  malformed  '} />,
    );

    expect(parseSpy).toHaveBeenCalledWith('malformed');
    expect(consoleError).toHaveBeenCalledWith('Failed to parse Newick tree', parseError);
    expect(getTreeProps().tree).toBeUndefined();
    expect(getTreeProps().sortedLeafNames).toEqual([]);
  });

  it('updates tooltips for tree nodes and path groups, retaining the current tooltip for empty paths', () => {
    render(
      <PhylogenyTreeView newick={'(A,B);'} />,
    );

    clickPath({
      subTreeLeaveNames: [],
      treeNode: {
        children: [],
        name: 'A',
        size: 3,
      },
    });
    expect(phylogenyViewerStore.getState().tooltip).toMatchObject({
      descendantCount: 3,
      isLeaf: true,
      nodeName: 'A',
      x: 24,
      y: 42,
    });

    clickPath({
      subTreeLeaveNames: [],
      treeNode: {
        children: [{ name: 'A' }],
        subTreeLeaveNames: ['A', 'B'],
      },
    });
    expect(phylogenyViewerStore.getState().tooltip).toMatchObject({
      descendantCount: 2,
      isLeaf: false,
      nodeName: '',
      subTreeLeaveNames: ['A', 'B'],
    });

    clickPath({
      subTreeLeaveNames: [],
      treeNode: {
        children: [{ name: 'A' }],
      },
    });
    expect(phylogenyViewerStore.getState().tooltip).toMatchObject({
      descendantCount: 1,
      isLeaf: false,
    });

    clickPath({
      subTreeLeaveNames: ['A', 'B'],
    });
    expect(phylogenyViewerStore.getState().tooltip).toMatchObject({
      descendantCount: 2,
      isLeaf: false,
      nodeName: 'A',
    });

    clickPath({
      subTreeLeaveNames: ['A'],
    });
    expect(phylogenyViewerStore.getState().tooltip).toMatchObject({
      descendantCount: 1,
      isLeaf: true,
      nodeName: 'A',
    });

    const tooltip = phylogenyViewerStore.getState().tooltip;
    clickPath({ subTreeLeaveNames: [] });
    expect(phylogenyViewerStore.getState().tooltip).toBe(tooltip);
  });

  it('uses an empty label when a nonempty path has no first leaf name', () => {
    render(
      <PhylogenyTreeView newick={'(A,B);'} />,
    );

    const onPathClick = getTreeProps().onPathClick;
    if (!onPathClick) {
      throw new Error('PhylogeneticTree has no path-click handler');
    }

    act(() => {
      Reflect.apply(onPathClick, undefined, [{
        mouseEvent: new MouseEvent('click'),
        pathProperties: {
          subTreeLeaveNames: [undefined],
        },
      }]);
    });

    expect(phylogenyViewerStore.getState().tooltip).toMatchObject({
      descendantCount: 1,
      isLeaf: true,
      nodeName: '',
    });
  });

  it('clears the tooltip when the tree renderer reports missing path properties', () => {
    phylogenyViewerStore.setState({
      tooltip: {
        isLeaf: true,
        nodeName: 'previous',
        x: 0,
        y: 0,
      },
    });
    render(
      <PhylogenyTreeView newick={'(A,B);'} />,
    );

    const onPathClick = getTreeProps().onPathClick;
    if (!onPathClick) {
      throw new Error('PhylogeneticTree has no path-click handler');
    }

    act(() => {
      Reflect.apply(onPathClick, undefined, [{
        mouseEvent: new MouseEvent('click'),
        pathProperties: undefined,
      }]);
    });

    expect(phylogenyViewerStore.getState().tooltip).toBeNull();
  });

  it('synchronizes persisted highlight IDs while preserving active highlights', () => {
    render(
      <PhylogenyTreeView newick={'(A,B);'} />,
    );

    const subject = getTreeProps().highlightedNodeNamesSubject;
    if (!subject) {
      throw new Error('PhylogeneticTree has no highlight subject');
    }
    subject.next({
      highlightedNodeNames: ['active'],
      persistedHighlightedNodeNames: [],
    });

    act(() => phylogenyViewerStore.setState({ highlightedIds: ['A'] }));
    expect(subject.data).toEqual({
      highlightedNodeNames: ['active'],
      persistedHighlightedNodeNames: ['A'],
    });

    const nextSpy = vi.spyOn(subject, 'next');
    act(() => phylogenyViewerStore.setState({ searchQuery: 'unchanged IDs' }));
    expect(nextSpy).not.toHaveBeenCalled();

    act(() => phylogenyViewerStore.setState({ highlightedIds: [] }));
    expect(subject.data).toEqual({
      highlightedNodeNames: [],
      persistedHighlightedNodeNames: [],
    });
  });

  it('exports the current canvas in each supported format and ignores unknown events', () => {
    const jpegSpy = vi.spyOn(ExportUtil, 'downloadCanvasAsImage').mockImplementation(() => undefined);
    const svgSpy = vi.spyOn(ExportUtil, 'downloadCanvasAsSvg').mockImplementation(() => undefined);
    const { unmount } = render(
      <PhylogenyTreeView newick={'(A,B);'} />,
    );
    const canvas = document.createElement('canvas');

    act(() => getTreeProps().onCanvasChange?.(canvas));
    act(() => eventBusService.emit('onDownloadCanvas', TREE_DOWNLOAD_TYPE.JPEG));
    act(() => eventBusService.emit('onDownloadCanvas', TREE_DOWNLOAD_TYPE.PNG));
    act(() => eventBusService.emit('onDownloadCanvas', TREE_DOWNLOAD_TYPE.SVG));
    act(() => eventBusService.emit('onDownloadCanvas'));

    expect(jpegSpy).toHaveBeenNthCalledWith(1, canvas, 'jpeg', 'phylogenetic_tree');
    expect(jpegSpy).toHaveBeenNthCalledWith(2, canvas, 'png', 'phylogenetic_tree');
    expect(svgSpy).toHaveBeenCalledWith(canvas, 'phylogenetic_tree.svg');

    act(() => unmount());
    act(() => eventBusService.emit('onDownloadCanvas', TREE_DOWNLOAD_TYPE.JPEG));
    expect(jpegSpy).toHaveBeenCalledTimes(2);
  });

  it('passes changed display options through and stores an absent canvas as null', () => {
    const jpegSpy = vi.spyOn(ExportUtil, 'downloadCanvasAsImage').mockImplementation(() => undefined);
    phylogenyViewerStore.setState({
      showBranchLengths: false,
      showLeafLabels: false,
      showScaleBar: false,
    });
    render(
      <PhylogenyTreeView newick={'(A,B);'} />,
    );

    expect(getTreeProps().headerHeight).toBe(0);
    expect(getTreeProps().shouldShowDistances).toBe(false);
    expect(getTreeProps().shouldShowLeafLabels).toBe(false);

    act(() => getTreeProps().onCanvasChange?.());
    act(() => eventBusService.emit('onDownloadCanvas', TREE_DOWNLOAD_TYPE.PNG));
    expect(jpegSpy).toHaveBeenCalledWith(
      null,
      'png',
      'phylogenetic_tree',
    );
  });
});
