import 'reflect-metadata';
import {
  act,
  cleanup,
  render,
} from '@testing-library/react';
import type { ReactNode } from 'react';
import { container } from 'tsyringe';
import {
  afterEach,
  beforeEach,
  describe,
  expect,
  it,
  vi,
} from 'vitest';
import type { FastaParseResult } from '@rivm-loculus-tools/common-frontend/models/fasta.models';
import type { MetadataParseResult } from '@rivm-loculus-tools/common-frontend/models/metadata.models';
import { FastaPageHeaderCenterComponent } from '@rivm-loculus-tools/common-frontend/components/fasta/FastaPageHeaderCenterComponent';
import { FastaPageHeaderResetButton } from '@rivm-loculus-tools/common-frontend/components/fasta/FastaPageHeaderResetButton';
import { PageCommonHeader } from '@rivm-loculus-tools/common-frontend/components/ui/PageCommonHeader';
import { ButtonWithMenu } from '@rivm-loculus-tools/common-frontend/components/ui/ButtonWithMenu';
import { ExportUtil } from '@rivm-loculus-tools/common-frontend/utils/ExportUtil';

import { PhylogenyViewerEventBusService } from '../../../classes/services/PhylogenyViewerEventBusService';
import { CALCULATION_STATUS } from '../../../models/calculation.models';
import { TREE_DOWNLOAD_TYPE } from '../../../models/tree.models';
import { phylogenyViewerStore } from '../../../stores/phylogenyViewerStore';

import { PhylogenyViewerPageHeader } from './PhylogenyViewerPageHeader';

vi.mock('@rivm-loculus-tools/common-frontend/components/ui/PageCommonHeader', () => ({
  ['PageCommonHeader']: vi.fn(({
    centerComponent,
    rightComponent,
  }: { centerComponent: ReactNode; rightComponent: ReactNode }) => (
    <div>
      {centerComponent}
      {rightComponent}
    </div>
  )),
}));

vi.mock('@rivm-loculus-tools/common-frontend/components/fasta/FastaPageHeaderCenterComponent', () => ({
  ['FastaPageHeaderCenterComponent']: vi.fn(() => null),
}));

vi.mock('@rivm-loculus-tools/common-frontend/components/fasta/FastaPageHeaderImportButton', () => ({
  ['FastaPageHeaderImportButton']: vi.fn(() => null),
}));

vi.mock('@rivm-loculus-tools/common-frontend/components/fasta/FastaPageHeaderResetButton', () => ({
  ['FastaPageHeaderResetButton']: vi.fn(() => null),
}));

vi.mock('@rivm-loculus-tools/common-frontend/components/ui/ButtonWithMenu', () => ({
  ['ButtonWithMenu']: vi.fn(() => null),
}));

const fasta: FastaParseResult = {
  expectedLength: 3,
  isAligned: true,
  sequences: [
    {
      accessionVersion: 'A',
      header: 'A',
      id: 'A',
      length: 3,
      sequence: 'AAA',
    },
    {
      accessionVersion: 'B',
      header: 'B',
      id: 'B',
      length: 3,
      sequence: 'CCC',
    },
  ],
};

const metadata: MetadataParseResult = {
  columns: ['id'],
  records: [
    { id: 'A' },
    { id: 'B' },
  ],
  recordsByAccession: {},
  recordsByColumn: {},
  recordsBySampleId: {},
};

let eventBusService: PhylogenyViewerEventBusService;

const getExportAction = (label: string): (() => void) => {
  const props = vi.mocked(ButtonWithMenu).mock.lastCall?.[0];
  const item = props?.items.find((menuItem) => menuItem.label === label);
  if (!item?.onClick) {
    throw new Error(`Missing export action: ${label}`);
  }
  return item.onClick;
};

describe('PhylogenyViewerPageHeader', () => {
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

  it('disables exports when there is no tree and passes zero counts to the common header', () => {
    render(
      <PhylogenyViewerPageHeader />,
    );

    expect(vi.mocked(PageCommonHeader).mock.lastCall?.[0].title).toBe('Phylogeny Viewer');
    expect(vi.mocked(ButtonWithMenu).mock.lastCall?.[0].disabled).toBe(true);
    expect(vi.mocked(FastaPageHeaderCenterComponent).mock.lastCall?.[0]).toMatchObject({
      metaDataCount: 0,
      sequenceCount: 0,
    });

    const downloadNewick = vi.spyOn(ExportUtil, 'downloadNewickFile').mockImplementation(() => undefined);
    getExportAction('Save as Newick (.nwk)')();
    expect(downloadNewick).not.toHaveBeenCalled();
  });

  it('exports Newick and requests the selected image formats from the tree view', () => {
    phylogenyViewerStore.setState({
      newick: '(A,B);',
      parsedFasta: fasta,
      parsedMetadata: metadata,
    });
    const emitSpy = vi.spyOn(eventBusService, 'emit');
    const downloadNewick = vi.spyOn(ExportUtil, 'downloadNewickFile').mockImplementation(() => undefined);
    render(
      <PhylogenyViewerPageHeader />,
    );

    expect(vi.mocked(ButtonWithMenu).mock.lastCall?.[0].disabled).toBe(false);
    expect(vi.mocked(FastaPageHeaderCenterComponent).mock.lastCall?.[0]).toMatchObject({
      metaDataCount: 2,
      sequenceCount: 2,
    });

    getExportAction('Save as Newick (.nwk)')();
    getExportAction('Save as PNG Image')();
    getExportAction('Save as JPEG Image')();
    getExportAction('Save as SVG Vector')();

    expect(downloadNewick).toHaveBeenCalledWith('(A,B);', 'phylogenetic_tree.nwk');
    expect(emitSpy).toHaveBeenNthCalledWith(1, 'onDownloadCanvas', TREE_DOWNLOAD_TYPE.PNG);
    expect(emitSpy).toHaveBeenNthCalledWith(2, 'onDownloadCanvas', TREE_DOWNLOAD_TYPE.JPEG);
    expect(emitSpy).toHaveBeenNthCalledWith(3, 'onDownloadCanvas', TREE_DOWNLOAD_TYPE.SVG);
  });

  it('resets the data, calculation, and tree-view state from the reset control', () => {
    phylogenyViewerStore.setState({
      calculationStatus: CALCULATION_STATUS.SUCCESS,
      highlightedIds: ['A'],
      newick: '(A,B);',
      parsedFasta: fasta,
      parsedMetadata: metadata,
      rawFasta: '>A\nAAA',
      searchQuery: 'A',
      showBranchLengths: false,
    });
    render(
      <PhylogenyViewerPageHeader />,
    );

    const onReset = vi.mocked(FastaPageHeaderResetButton).mock.lastCall?.[0].onReset;
    if (!onReset) {
      throw new Error('Reset button has no reset handler');
    }
    act(() => onReset());

    expect(phylogenyViewerStore.getState()).toMatchObject({
      calculationStatus: CALCULATION_STATUS.IDLE,
      highlightedIds: [],
      newick: '',
      parsedFasta: null,
      parsedMetadata: null,
      rawFasta: '',
      searchQuery: '',
      showBranchLengths: true,
    });
  });
});
