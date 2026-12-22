import 'reflect-metadata';
import {
  act,
  cleanup,
  render,
} from '@testing-library/react';
import type {
  ReactNode,
  Ref,
} from 'react';
import { useImperativeHandle } from 'react';
import { container } from 'tsyringe';
import {
  afterEach,
  beforeEach,
  describe,
  expect,
  it,
  vi,
} from 'vitest';
import { NewickUtil } from '@gen-epix/ui-phylogenetic-tree/utils/NewickUtil';
import { BackdropSpinner } from '@gen-epix/ui-core-components/components/BackdropSpinner';
import { FastaDataImportDialogLoader } from '@rivm-loculus-tools/common-frontend/components/fasta/FastaDataImportDialogLoader';
import { FastaNotLoaded } from '@rivm-loculus-tools/common-frontend/components/fasta/FastaNotLoaded';
import { LOADING_STATUS } from '@rivm-loculus-tools/common-frontend/models/fasta.models';

import type { AlignmentErrorDialogRefMethods } from '../../components/ui/AlignmentErrorDialog';
import { PhylogenyViewerEventBusService } from '../../classes/services/PhylogenyViewerEventBusService';
import { CALCULATION_STATUS } from '../../models/calculation.models';
import { phylogenyViewerStore } from '../../stores/phylogenyViewerStore';
import { Legend } from '../../components/ui/Legend';
import { PhylogenyTreeView } from '../../components/ui/PhylogenyTreeView';
import { PhylogenyViewerSearchBar } from '../../components/ui/PhylogenyViewerSearchBar';

import { PhylogenyViewerPageMainPage } from './PhylogenyViewerPageMainPage';

const { openDialog } = vi.hoisted(() => ({
  openDialog: vi.fn(),
}));

vi.mock('@rivm-loculus-tools/common-frontend/components/ui/PageCommon', () => ({
  ['PageCommon']: vi.fn(({ children }: { children: ReactNode }) => (
    <div>
      {children}
    </div>
  )),
}));

vi.mock('@rivm-loculus-tools/common-frontend/components/fasta/FastaNotLoaded', () => ({
  ['FastaNotLoaded']: vi.fn(() => null),
}));

vi.mock('@rivm-loculus-tools/common-frontend/components/fasta/FastaDataImportDialogLoader', () => ({
  ['FastaDataImportDialogLoader']: vi.fn(() => null),
}));

vi.mock('@gen-epix/ui-core-components/components/BackdropSpinner', () => ({
  ['BackdropSpinner']: vi.fn(() => null),
}));

vi.mock('@rivm-loculus-tools/common-frontend/hooks/useConfig', () => ({
  useConfig: vi.fn(() => ({ fastaImportExtraActions: [] })),
}));

vi.mock('../../components/ui/PhylogenyTreeView', () => ({
  ['PhylogenyTreeView']: vi.fn(() => null),
}));

vi.mock('../../components/ui/PhylogenyViewerSearchBar', () => ({
  ['PhylogenyViewerSearchBar']: vi.fn(() => null),
}));

vi.mock('../../components/ui/Legend', () => ({
  ['Legend']: vi.fn(() => null),
}));

vi.mock('../../components/ui/AlignmentErrorDialog', () => ({
  ['AlignmentErrorDialog']: vi.fn(({
    ref,
  }: { ref: Ref<null | Pick<AlignmentErrorDialogRefMethods, 'open'>> }) => {
    useImperativeHandle(ref, () => ({
      open: openDialog,
    }));
    return null;
  }),
}));

let eventBusService: PhylogenyViewerEventBusService;

const getSpinnerProps = () => {
  const props = vi.mocked(BackdropSpinner).mock.lastCall?.[0];
  if (!props) {
    throw new Error('BackdropSpinner was not rendered');
  }
  return props;
};

describe('PhylogenyViewerPageMainPage', () => {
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

  it('shows the empty state when Newick input is blank and configures the loading UI', () => {
    render(
      <PhylogenyViewerPageMainPage />,
    );

    expect(vi.mocked(FastaNotLoaded).mock.lastCall?.[0].title).toBe('No Phylogenetic Tree Loaded');
    expect(vi.mocked(PhylogenyTreeView)).not.toHaveBeenCalled();
    expect(vi.mocked(Legend)).not.toHaveBeenCalled();
    expect(getSpinnerProps()).toMatchObject({
      label: 'Computing phylogenetic tree (TN93 + NJ)',
      open: false,
    });
    expect(vi.mocked(FastaDataImportDialogLoader).mock.lastCall?.[0].extraActions).toEqual([]);
    expect(vi.mocked(FastaDataImportDialogLoader).mock.lastCall?.[0].store).toBe(phylogenyViewerStore);
  });

  it('renders the tree, search bar, and legend when a named tree and color field are available', () => {
    phylogenyViewerStore.setState({
      colorByField: 'country',
      newick: ' (A,B); ',
    });
    render(
      <PhylogenyViewerPageMainPage />,
    );

    expect(vi.mocked(PhylogenyTreeView).mock.lastCall?.[0].newick).toBe(' (A,B); ');
    expect(vi.mocked(PhylogenyViewerSearchBar)).toHaveBeenCalledOnce();
    expect(vi.mocked(Legend)).toHaveBeenCalledOnce();
    expect(vi.mocked(FastaNotLoaded)).not.toHaveBeenCalled();
  });

  it('omits the legend when no color field is selected', () => {
    phylogenyViewerStore.setState({ newick: '(A,B);' });
    render(
      <PhylogenyViewerPageMainPage />,
    );

    expect(vi.mocked(PhylogenyTreeView)).toHaveBeenCalledOnce();
    expect(vi.mocked(Legend)).not.toHaveBeenCalled();
  });

  it('keeps the empty state when a parsed tree has no leaf names', () => {
    vi.spyOn(NewickUtil, 'getSortedNames').mockReturnValue([]);
    phylogenyViewerStore.setState({ newick: '(A,B);' });

    render(
      <PhylogenyViewerPageMainPage />,
    );

    expect(vi.mocked(FastaNotLoaded)).toHaveBeenCalledOnce();
    expect(vi.mocked(PhylogenyTreeView)).not.toHaveBeenCalled();
  });

  it('logs malformed Newick and falls back to the empty state', () => {
    const parseError = new Error('invalid tree');
    vi.spyOn(NewickUtil, 'parse').mockImplementation(() => {
      throw parseError;
    });
    const consoleError = vi.spyOn(console, 'error').mockImplementation(() => undefined);
    phylogenyViewerStore.setState({ newick: ' malformed ' });

    render(
      <PhylogenyViewerPageMainPage />,
    );

    expect(consoleError).toHaveBeenCalledWith('Failed to parse Newick tree', parseError);
    expect(vi.mocked(FastaNotLoaded)).toHaveBeenCalledOnce();
    expect(vi.mocked(PhylogenyTreeView)).not.toHaveBeenCalled();
  });

  it.each([
    [CALCULATION_STATUS.LOADING, LOADING_STATUS.IDLE, 'tn93', 'TN93 + NJ'],
    [CALCULATION_STATUS.IDLE, LOADING_STATUS.LOADING, 'fasttree', 'FastTree'],
  ] as const)('shows the busy indicator for calculation %s and loading %s', (calculationStatus, loadingStatus, engine, engineLabel) => {
    phylogenyViewerStore.setState({
      calculationStatus,
      engine,
      loadingStatus,
    });
    render(
      <PhylogenyViewerPageMainPage />,
    );

    expect(getSpinnerProps()).toEqual({
      label: `Computing phylogenetic tree (${engineLabel})`,
      open: true,
    });
  });

  it('opens the alignment dialog for the event and removes its listener on unmount', () => {
    const { unmount } = render(
      <PhylogenyViewerPageMainPage />,
    );

    act(() => eventBusService.emit('onShowAlignmentErrorDialog'));
    expect(openDialog).toHaveBeenCalledOnce();

    act(() => unmount());
    act(() => eventBusService.emit('onShowAlignmentErrorDialog'));
    expect(openDialog).toHaveBeenCalledOnce();
  });
});
