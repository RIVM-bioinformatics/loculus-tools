import 'reflect-metadata';
import { createTheme } from '@mui/material/styles';
import { container } from 'tsyringe';
import {
  afterEach,
  beforeEach,
  describe,
  expect,
  it,
  vi,
} from 'vitest';
import { FastaUtil } from '@rivm-loculus-tools/common-frontend/utils/FastaUtil';
import { MetaDataUtil } from '@rivm-loculus-tools/common-frontend/utils/MetaDataUtil';

import { FastTreeAioliService } from '../../classes/services/FastTreeAioliService';
import { PhylogenyViewerEventBusService } from '../../classes/services/PhylogenyViewerEventBusService';
import { TN93AioliService } from '../../classes/services/TN93AioliService';
import { CALCULATION_STATUS } from '../../models/calculation.models';
import type { PhylogenyViewerConfig } from '../../models/config.models';

import { phylogenyViewerStore } from './phylogenyViewerStore';

const alignedFasta = '>sample-1\nACGT\n>sample-2\nACGA';
const metadataTsv = 'id\tcountry\tcity\nsample-1\tNetherlands\tUtrecht\nsample-2\tFrance\tParis';

const createConfig = (): PhylogenyViewerConfig => ({
  applicationName: 'Test',
  theme: createTheme(),
});

describe('phylogenyViewerStore', () => {
  let tn93Service: TN93AioliService;
  let fastTreeService: FastTreeAioliService;
  let eventBus: PhylogenyViewerEventBusService;
  let tn93GetTree: ReturnType<typeof vi.fn>;
  let fastTreeGetTree: ReturnType<typeof vi.fn>;
  let emitSpy: ReturnType<typeof vi.spyOn>;

  beforeEach(() => {
    phylogenyViewerStore.setState(phylogenyViewerStore.getInitialState(), true);
    tn93Service = new TN93AioliService(createConfig());
    fastTreeService = new FastTreeAioliService(createConfig());
    eventBus = new PhylogenyViewerEventBusService();
    tn93GetTree = vi.spyOn(tn93Service, 'getTree').mockResolvedValue('(A,B);');
    fastTreeGetTree = vi.spyOn(fastTreeService, 'getTree').mockResolvedValue('(A,B);');
    emitSpy = vi.spyOn(eventBus, 'emit');

    vi.spyOn(container, 'resolve').mockImplementation((token) => {
      if (token === TN93AioliService) {
        return tn93Service;
      }
      if (token === FastTreeAioliService) {
        return fastTreeService;
      }
      if (token === PhylogenyViewerEventBusService) {
        return eventBus;
      }
      throw new Error('Unexpected service resolution');
    });
    vi.spyOn(console, 'error').mockImplementation(() => undefined);
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('starts with the default calculation and tree-view state', () => {
    expect(phylogenyViewerStore.getState()).toMatchObject({
      calculationError: null,
      calculationStatus: CALCULATION_STATUS.IDLE,
      colorByField: null,
      colorMap: {},
      engine: 'tn93',
      fastTreeMode: 'noml',
      fastTreeParams: {
        bootstrapping: 1000,
        gamma: true,
        model: 'gtr',
        spr: 4,
      },
      lastCalculationExecutionTimeMs: null,
      newick: '',
      searchQuery: '',
      selectedLabelFields: [],
      showBranchLengths: true,
      showLeafLabels: true,
      showScaleBar: true,
      tooltip: null,
    });
  });

  it('marks calculation as loading and stores a successful TN93 result', async () => {
    let resolveTree: (tree: string) => void = () => undefined;
    tn93GetTree.mockReturnValueOnce(new Promise<string>((resolve) => {
      resolveTree = resolve;
    }));
    phylogenyViewerStore.setState({
      calculationError: 'previous error',
      lastCalculationExecutionTimeMs: 42,
      newick: '(old);',
      rawFasta: alignedFasta,
    });

    const calculation = phylogenyViewerStore.getState().calculateTree();

    expect(phylogenyViewerStore.getState()).toMatchObject({
      calculationError: null,
      calculationStatus: CALCULATION_STATUS.LOADING,
      lastCalculationExecutionTimeMs: null,
      newick: '',
    });
    expect(tn93GetTree).toHaveBeenCalledWith(alignedFasta);

    resolveTree('(sample-1,sample-2);');
    await expect(calculation).resolves.toBe('(sample-1,sample-2);');
    expect(phylogenyViewerStore.getState()).toMatchObject({
      calculationError: null,
      calculationStatus: CALCULATION_STATUS.SUCCESS,
      newick: '(sample-1,sample-2);',
    });
    expect(typeof phylogenyViewerStore.getState().lastCalculationExecutionTimeMs).toBe('number');
  });

  it('uses the configured FastTree mode and parameters', async () => {
    phylogenyViewerStore.setState({
      engine: 'fasttree',
      fastTreeMode: 'ml',
      fastTreeParams: {
        bootstrapping: 250,
        gamma: false,
        model: 'jc',
        spr: 2,
      },
      rawFasta: alignedFasta,
    });

    await expect(phylogenyViewerStore.getState().calculateTree()).resolves.toBe('(A,B);');

    expect(fastTreeGetTree).toHaveBeenCalledWith(alignedFasta, 'ml', {
      bootstrapping: 250,
      gamma: false,
      model: 'jc',
      spr: 2,
    });
    expect(tn93GetTree).not.toHaveBeenCalled();
  });

  it.each([
    [new Error('tree failed'), 'tree failed'],
    ['non-error rejection', 'Failed to calculate phylogenetic tree.'],
  ])('records calculation failures and returns null', async (failure, message) => {
    tn93GetTree.mockRejectedValueOnce(failure);

    await expect(phylogenyViewerStore.getState().calculateTree()).resolves.toBeNull();

    expect(phylogenyViewerStore.getState()).toMatchObject({
      calculationError: message,
      calculationStatus: CALCULATION_STATUS.ERROR,
    });
    expect(console.error).toHaveBeenCalledWith(
      '[phylogenyViewerStore] Error during tree calculation:',
      failure,
    );
  });

  it('resets calculation state without changing the dataset', () => {
    phylogenyViewerStore.setState({
      calculationError: 'failed',
      calculationStatus: CALCULATION_STATUS.ERROR,
      lastCalculationExecutionTimeMs: 12,
      newick: '(A,B);',
      rawFasta: alignedFasta,
    });

    phylogenyViewerStore.getState().resetCalculation();

    expect(phylogenyViewerStore.getState()).toMatchObject({
      calculationError: null,
      calculationStatus: CALCULATION_STATUS.IDLE,
      lastCalculationExecutionTimeMs: null,
      newick: '',
      rawFasta: alignedFasta,
    });
  });

  it('resets dataset-specific color and label selections', () => {
    phylogenyViewerStore.setState({
      colorByField: 'country',
      colorMap: { ['Netherlands']: { color: '#000000', count: 1, isMissing: false } },
      parsedFasta: FastaUtil.parseFasta(alignedFasta),
      rawFasta: alignedFasta,
      selectedLabelFields: ['country'],
    });

    phylogenyViewerStore.getState().resetDataset();

    expect(phylogenyViewerStore.getState()).toMatchObject({
      colorByField: null,
      colorMap: {},
      parsedFasta: null,
      rawFasta: '',
      selectedLabelFields: [],
    });
  });

  it('restores default tree-view controls and clears search highlights and tooltip', () => {
    phylogenyViewerStore.setState({
      highlightedIds: ['sample-1'],
      searchQuery: 'sample',
      showBranchLengths: false,
      showLeafLabels: false,
      showScaleBar: false,
      tooltip: { isLeaf: true, nodeName: 'sample-1', x: 2, y: 3 },
    });

    phylogenyViewerStore.getState().resetTreeView();

    expect(phylogenyViewerStore.getState()).toMatchObject({
      highlightedIds: [],
      searchQuery: '',
      showBranchLengths: true,
      showLeafLabels: true,
      showScaleBar: true,
      tooltip: null,
    });
  });

  it('clears the color field and map when passed an empty field', () => {
    phylogenyViewerStore.setState({
      colorByField: 'country',
      colorMap: { ['Netherlands']: { color: '#000000', count: 1, isMissing: false } },
    });

    phylogenyViewerStore.getState().setColorByField('');

    expect(phylogenyViewerStore.getState()).toMatchObject({
      colorByField: null,
      colorMap: {},
    });
  });

  it('builds a color map with value counts and missing-value colors', () => {
    const parsedMetadata = MetaDataUtil.parseTsv('id\tcountry\nA\tCanada\nB\t\nC\t-');
    phylogenyViewerStore.setState({ parsedMetadata });

    phylogenyViewerStore.getState().setColorByField('country');

    expect(phylogenyViewerStore.getState().colorByField).toBe('country');
    expect(phylogenyViewerStore.getState().colorMap).toMatchObject({
      '': { color: '#f00', count: 0, isMissing: true },
      '-': { color: '#f00', count: 1, isMissing: true },
      ['Canada']: { count: 1, isMissing: false },
    });
  });

  it('creates an empty color map when metadata is not loaded', () => {
    phylogenyViewerStore.getState().setColorByField('country');

    expect(phylogenyViewerStore.getState()).toMatchObject({
      colorByField: 'country',
      colorMap: {},
    });
  });

  it('loads aligned data, selects a forced color field, and calculates the tree', async () => {
    const result = await phylogenyViewerStore.getState().setData(alignedFasta, metadataTsv, 'city');

    expect(result.fastaResult.isAligned).toBe(true);
    expect(result.metadataResult?.columns).toEqual(['id', 'country', 'city']);
    expect(tn93GetTree).toHaveBeenCalledWith(alignedFasta);
    expect(phylogenyViewerStore.getState()).toMatchObject({
      calculationStatus: CALCULATION_STATUS.SUCCESS,
      colorByField: 'city',
      matchKeyField: 'id',
      newick: '(A,B);',
      rawFasta: alignedFasta,
      rawMetadata: metadataTsv,
    });
  });

  it('uses a preferred metadata field when a requested color field is unavailable', async () => {
    const tsv = 'label\tcountry\tcity\nA\tCanada\tToronto\nB\tFrance\tParis';

    await phylogenyViewerStore.getState().setData(alignedFasta, tsv, 'unavailable');

    expect(phylogenyViewerStore.getState().colorByField).toBe('country');
  });

  it('falls back to the first metadata field when no preferred field exists', async () => {
    const tsv = 'district\tpostalCode\nNorth\t1000\nSouth\t2000';

    await phylogenyViewerStore.getState().setData(alignedFasta, tsv);

    expect(phylogenyViewerStore.getState().colorByField).toBe('district');
  });

  it('loads aligned FASTA without metadata and still calculates the tree', async () => {
    const result = await phylogenyViewerStore.getState().setData(alignedFasta);

    expect(result.metadataResult).toBeUndefined();
    expect(phylogenyViewerStore.getState()).toMatchObject({
      calculationStatus: CALCULATION_STATUS.SUCCESS,
      colorByField: null,
      parsedMetadata: null,
      rawFasta: alignedFasta,
    });
  });

  it('emits the alignment error event and rejects unaligned FASTA input', async () => {
    const unalignedFasta = '>sample-1\nACGT\n>sample-2\nACG';

    await expect(phylogenyViewerStore.getState().setData(unalignedFasta)).rejects.toThrow('Fasta data is not aligned');

    expect(emitSpy).toHaveBeenCalledWith('onShowAlignmentErrorDialog');
    expect(phylogenyViewerStore.getState().calculationStatus).toBe(CALCULATION_STATUS.IDLE);
    expect(tn93GetTree).not.toHaveBeenCalled();
  });

  it('updates engine, FastTree mode, and only the supplied FastTree parameters', () => {
    phylogenyViewerStore.getState().setEngine('fasttree');
    phylogenyViewerStore.getState().setFastTreeMode('ml');
    phylogenyViewerStore.getState().setFastTreeParams({ gamma: false, spr: 8 });

    expect(phylogenyViewerStore.getState()).toMatchObject({
      engine: 'fasttree',
      fastTreeMode: 'ml',
      fastTreeParams: {
        bootstrapping: 1000,
        gamma: false,
        model: 'gtr',
        spr: 8,
      },
    });
  });

  it('resets search, color, and labels when the match key changes', () => {
    phylogenyViewerStore.setState({
      colorByField: 'country',
      colorMap: { ['Canada']: { color: '#000000', count: 1, isMissing: false } },
      highlightedIds: ['sample-1'],
      searchQuery: 'sample',
      selectedLabelFields: ['country'],
    });

    phylogenyViewerStore.getState().setMatchKeyField('id');

    expect(phylogenyViewerStore.getState()).toMatchObject({
      colorByField: null,
      colorMap: {},
      highlightedIds: [],
      matchKeyField: 'id',
      searchQuery: '',
      selectedLabelFields: ['id'],
    });
  });

  it('clears selected labels when the match key is removed', () => {
    phylogenyViewerStore.setState({
      matchKeyField: 'id',
      selectedLabelFields: ['id', 'country'],
    });

    phylogenyViewerStore.getState().setMatchKeyField(null);

    expect(phylogenyViewerStore.getState()).toMatchObject({
      matchKeyField: null,
      selectedLabelFields: [],
    });
  });

  it('clears search state for an empty query and highlights matching FASTA and metadata IDs', () => {
    phylogenyViewerStore.setState({
      parsedFasta: FastaUtil.parseFasta(alignedFasta),
      parsedMetadata: MetaDataUtil.parseTsv(metadataTsv),
    });

    phylogenyViewerStore.getState().setSearchQuery(' NETHERLANDS ');

    expect(phylogenyViewerStore.getState()).toMatchObject({
      highlightedIds: ['sample-1'],
      searchQuery: ' NETHERLANDS ',
    });

    phylogenyViewerStore.getState().setSearchQuery('');

    expect(phylogenyViewerStore.getState()).toMatchObject({
      highlightedIds: [],
      searchQuery: '',
    });
  });

  it('handles a search when no FASTA or metadata has been loaded', () => {
    phylogenyViewerStore.getState().setSearchQuery('sample');

    expect(phylogenyViewerStore.getState()).toMatchObject({
      highlightedIds: [],
      searchQuery: 'sample',
    });
  });

  it('keeps the match key first in selected label fields', () => {
    phylogenyViewerStore.setState({ matchKeyField: 'id' });

    phylogenyViewerStore.getState().setSelectedLabelFields(['country', 'id']);

    expect(phylogenyViewerStore.getState().selectedLabelFields).toEqual(['id', 'country']);
  });

  it('updates tree display controls and tooltip', () => {
    const tooltip = { isLeaf: true, nodeName: 'sample-1', x: 2, y: 3 };
    const store = phylogenyViewerStore.getState();

    store.setShowBranchLengths(false);
    store.setShowLeafLabels(false);
    store.setShowScaleBar(false);
    store.setTooltip(tooltip);

    expect(phylogenyViewerStore.getState()).toMatchObject({
      showBranchLengths: false,
      showLeafLabels: false,
      showScaleBar: false,
      tooltip,
    });

    phylogenyViewerStore.getState().setTooltip(null);
    expect(phylogenyViewerStore.getState().tooltip).toBeNull();
  });

  it('sets Newick data as a successful calculation and clears prior errors', () => {
    phylogenyViewerStore.setState({
      calculationError: 'previous error',
      calculationStatus: CALCULATION_STATUS.ERROR,
    });

    phylogenyViewerStore.getState().setNewick('(A,B);');

    expect(phylogenyViewerStore.getState()).toMatchObject({
      calculationError: null,
      calculationStatus: CALCULATION_STATUS.SUCCESS,
      newick: '(A,B);',
    });
  });
});
