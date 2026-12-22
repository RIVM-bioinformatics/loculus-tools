import 'reflect-metadata';
import {
  act,
  cleanup,
  fireEvent,
  render,
  screen,
} from '@testing-library/react';
import type { PopperProps } from '@mui/material/Popper';
import type {
  ReactNode,
  Ref,
} from 'react';
import { Subject } from '@gen-epix/ui-core/classes/Subject';
import type { MetadataParseResult } from '@rivm-loculus-tools/common-frontend/models/metadata.models';
import {
  afterEach,
  beforeEach,
  describe,
  expect,
  it,
  vi,
} from 'vitest';

import type { NodeTooltipInfo } from '../../../models/tree.models';
import { TREE_CONFIG } from '../../../constants/tree';
import { phylogenyViewerStore } from '../../../stores/phylogenyViewerStore';

import { PhylogenyTreeViewDraggableNodeTooltip } from './PhylogenyTreeViewDraggableNodeTooltip';

type TestPopperProps = {
  anchorEl?: unknown;
  children?: ReactNode;
  ref?: Ref<HTMLDivElement>;
} & Omit<PopperProps, 'anchorEl' | 'children'>;

type VirtualElement = {
  getBoundingClientRect: () => DOMRect;
};

const isVirtualElement = (value: unknown): value is VirtualElement =>
  typeof value === 'object'
  && value !== null
  && 'getBoundingClientRect' in value
  && typeof value.getBoundingClientRect === 'function';

vi.mock('@mui/material', async (importOriginal) => {
  const actual = await importOriginal<Record<string, unknown>>();
  return {
    ...actual,
    ['Popper']: ({ anchorEl, children, ref }: TestPopperProps) => {
      const position = isVirtualElement(anchorEl)
        ? anchorEl.getBoundingClientRect()
        : undefined;
      const serializedPosition: unknown = position?.toJSON();
      return (
        <div
          data-anchor-rect={JSON.stringify(serializedPosition)}
          data-anchor-x={position?.x}
          data-anchor-y={position?.y}
          data-testid={'popper'}
          ref={ref}
        >
          {children}
        </div>
      );
    },
  };
});

const recordA = {
  country: 'NL',
  empty: '',
  id: 'A',
};
const metadata: MetadataParseResult = {
  columns: ['id', 'country', 'empty'],
  records: [recordA],
  recordsByAccession: {},
  recordsByColumn: {
    id: {
      A: recordA,
    },
  },
  recordsBySampleId: {
    A: recordA,
  },
};

const leafTooltip = (overrides: Partial<NodeTooltipInfo> = {}): NodeTooltipInfo => ({
  isLeaf: true,
  nodeName: 'A',
  x: 10,
  y: 20,
  ...overrides,
});

const renderTooltip = (
  tooltip: NodeTooltipInfo,
  collapsedLeaveNodesSubject = new Subject<string[]>([]),
) => {
  phylogenyViewerStore.setState({ tooltip });
  return {
    collapsedLeaveNodesSubject,
    ...render(
      <PhylogenyTreeViewDraggableNodeTooltip
        collapsedLeaveNodesSubject={collapsedLeaveNodesSubject}
      />,
    ),
  };
};

describe('PhylogenyTreeViewDraggableNodeTooltip', () => {
  beforeEach(() => {
    phylogenyViewerStore.setState(phylogenyViewerStore.getInitialState(), true);
  });

  afterEach(() => {
    cleanup();
  });

  it('renders nothing when no node tooltip is selected', () => {
    const collapsedLeaveNodesSubject = new Subject<string[]>([]);
    const { container: root } = render(
      <PhylogenyTreeViewDraggableNodeTooltip
        collapsedLeaveNodesSubject={collapsedLeaveNodesSubject}
      />,
    );

    expect(root.firstChild).toBeNull();
    act(() => collapsedLeaveNodesSubject.next(['A']));
    expect(phylogenyViewerStore.getState().tooltip).toBeNull();
  });

  it('shows metadata found by the match key and marks empty values as missing', () => {
    phylogenyViewerStore.setState({
      matchKeyField: 'id',
      parsedMetadata: metadata,
    });
    renderTooltip(leafTooltip());

    expect(screen.getByRole('heading', { name: 'A' })).toBeTruthy();
    expect(screen.getByText('Leaf Sample')).toBeTruthy();
    expect(screen.getByText('Sample Metadata')).toBeTruthy();
    expect(screen.getByText('NL')).toBeTruthy();
    expect(screen.getByText('<missing>')).toBeTruthy();
  });

  it('falls back to tooltip metadata when the sample is not indexed', () => {
    phylogenyViewerStore.setState({
      matchKeyField: 'id',
      parsedMetadata: {
        ...metadata,
        records: [],
        recordsByColumn: {},
        recordsBySampleId: {},
      },
    });
    renderTooltip(leafTooltip({
      metadata: {
        source: 'tooltip',
        value: '',
      },
    }));

    expect(screen.getByText('Sample Metadata')).toBeTruthy();
    expect(screen.getByText('tooltip')).toBeTruthy();
    expect(screen.getByText('<missing>')).toBeTruthy();
  });

  it('explains when a leaf has no available metadata', () => {
    renderTooltip(leafTooltip());

    expect(screen.getByText('No TSV metadata loaded for this accession.')).toBeTruthy();
  });

  it('collapses and expands a subtree while preserving unrelated collapsed leaves', () => {
    const collapsedLeaveNodesSubject = new Subject<string[]>(['outside', 'B']);
    renderTooltip({
      descendantCount: 3,
      isLeaf: false,
      nodeName: 'ancestor',
      subTreeLeaveNames: ['A', 'B'],
      x: 10,
      y: 20,
    }, collapsedLeaveNodesSubject);

    expect(screen.getByText('Internal Clade Node')).toBeTruthy();
    expect(screen.getByText('3 leaves')).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Collapse Subtree' })).toBeTruthy();
    expect(screen.getByTestId('popper').getAttribute('data-anchor-rect')).toBe('{}');
    expect(screen.getByTestId('popper').getAttribute('data-anchor-x')).toBe('25');
    expect(screen.getByTestId('popper').getAttribute('data-anchor-y')).toBe('20');

    fireEvent.click(screen.getByRole('button', { name: 'Collapse Subtree' }));
    expect(collapsedLeaveNodesSubject.data).toEqual(['outside', 'B', 'A']);
    expect(screen.getByRole('button', { name: 'Expand Subtree' })).toBeTruthy();
    expect(screen.getByTestId('popper').getAttribute('data-anchor-y')).toBe(
      `${20 - TREE_CONFIG.TREE_ITEM_HEIGHT}`,
    );

    fireEvent.click(screen.getByRole('button', { name: 'Expand Subtree' }));
    expect(collapsedLeaveNodesSubject.data).toEqual(['outside']);
    expect(screen.getByRole('button', { name: 'Collapse Subtree' })).toBeTruthy();
    expect(screen.getByTestId('popper').getAttribute('data-anchor-y')).toBe('20');
  });

  it('uses the subtree size and then zero as the default descendant count', () => {
    renderTooltip({
      isLeaf: false,
      nodeName: 'ancestor',
      subTreeLeaveNames: ['A', 'B'],
      x: 10,
      y: 20,
    });
    expect(screen.getByText('2 leaves')).toBeTruthy();

    cleanup();
    phylogenyViewerStore.setState({
      tooltip: {
        isLeaf: false,
        nodeName: 'ancestor',
        x: 10,
        y: 20,
      },
    });
    render(
      <PhylogenyTreeViewDraggableNodeTooltip
        collapsedLeaveNodesSubject={new Subject<string[]>([])}
      />,
    );
    expect(screen.getByText('0 leaves')).toBeTruthy();
  });

  it('closes the tooltip from its close button and when clicking away', async () => {
    renderTooltip(leafTooltip());
    act(() => {
      fireEvent.click(screen.getByTestId('CloseIcon'));
    });
    expect(phylogenyViewerStore.getState().tooltip).toBeNull();

    cleanup();
    phylogenyViewerStore.setState({ tooltip: leafTooltip() });
    render(
      <>
        <button
          data-testid={'outside'}
          type={'button'}
        >
          {'outside'}
        </button>
        <PhylogenyTreeViewDraggableNodeTooltip
          collapsedLeaveNodesSubject={new Subject<string[]>([])}
        />
      </>,
    );
    await act(async () => {
      await new Promise<void>((resolve) => {
        setTimeout(resolve, 0);
      });
    });
    act(() => {
      fireEvent.click(screen.getByTestId('outside'));
    });
    expect(phylogenyViewerStore.getState().tooltip).toBeNull();
  });
});
