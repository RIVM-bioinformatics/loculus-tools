import 'reflect-metadata';
import {
  act,
  cleanup,
  fireEvent,
  render,
  screen,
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
import type { MetadataParseResult } from '@rivm-loculus-tools/common-frontend/models/metadata.models';
import { FastaDataEventBusService } from '@rivm-loculus-tools/common-frontend/classes/services/FastaDataEventBusService';

import { phylogenyViewerStore } from '../../../stores/phylogenyViewerStore';

import { PhylogenyViewerPageDrawer } from './PhylogenyViewerPageDrawer';

const mockDrawerSettings = vi.hoisted(() => vi.fn(() => null));

vi.mock('@rivm-loculus-tools/common-frontend/components/ui/PageCommonDrawer', () => ({
  ['PageCommonDrawer']: ({ children }: { children: ReactNode }) => (
    <div>
      {children}
    </div>
  ),
}));

vi.mock('./PhylogenyViewerPageDrawerCalculationSettings', () => ({
  ['PhylogenyViewerPageDrawerCalculationSettings']: mockDrawerSettings,
}));

vi.mock('./PhylogenyViewerPageDrawerMetadataStyling', () => ({
  ['PhylogenyViewerPageDrawerMetadataStyling']: mockDrawerSettings,
}));

vi.mock('./PhylogenyViewerPageDrawerViewSettings', () => ({
  ['PhylogenyViewerPageDrawerViewSettings']: mockDrawerSettings,
}));

const parsedMetadata: MetadataParseResult = {
  columns: ['id'],
  records: [],
  recordsByAccession: {},
  recordsByColumn: {},
  recordsBySampleId: {},
};

let eventBusService: FastaDataEventBusService;

describe('PhylogenyViewerPageDrawer', () => {
  beforeEach(() => {
    container.reset();
    eventBusService = new FastaDataEventBusService();
    container.registerInstance(FastaDataEventBusService, eventBusService);
    phylogenyViewerStore.setState(phylogenyViewerStore.getInitialState(), true);
  });

  afterEach(() => {
    cleanup();
    container.reset();
    vi.restoreAllMocks();
  });

  it('emits the import-dialog event when the data button is clicked', () => {
    const emitSpy = vi.spyOn(eventBusService, 'emit');
    render(
      <PhylogenyViewerPageDrawer />,
    );

    fireEvent.click(screen.getByRole('button', { name: 'Load / Replace Data' }));

    expect(emitSpy).toHaveBeenCalledWith('onShowImportDialog');
  });

  it('toggles calculation and view accordions independently', () => {
    render(
      <PhylogenyViewerPageDrawer />,
    );

    const calculationSummary = screen.getByRole('button', { name: 'Tree calculation' });
    const viewSummary = screen.getByRole('button', { name: 'View settings' });
    expect(calculationSummary.getAttribute('aria-expanded')).toBe('false');
    expect(viewSummary.getAttribute('aria-expanded')).toBe('false');

    fireEvent.click(calculationSummary);
    expect(calculationSummary.getAttribute('aria-expanded')).toBe('true');
    fireEvent.click(viewSummary);
    expect(calculationSummary.getAttribute('aria-expanded')).toBe('true');
    expect(viewSummary.getAttribute('aria-expanded')).toBe('true');
    fireEvent.click(calculationSummary);
    expect(calculationSummary.getAttribute('aria-expanded')).toBe('false');
    expect(viewSummary.getAttribute('aria-expanded')).toBe('true');
  });

  it('enables metadata settings when metadata exists and collapses them when it is cleared', () => {
    render(
      <PhylogenyViewerPageDrawer />,
    );

    const metadataSummary = screen.getByRole('button', { name: 'Metadata & styling' });
    expect(metadataSummary).toHaveProperty('disabled', true);

    act(() => phylogenyViewerStore.setState({ parsedMetadata }));
    expect(metadataSummary).toHaveProperty('disabled', false);
    fireEvent.click(metadataSummary);
    expect(metadataSummary.getAttribute('aria-expanded')).toBe('true');

    const viewSummary = screen.getByRole('button', { name: 'View settings' });
    fireEvent.click(viewSummary);
    act(() => phylogenyViewerStore.setState({ parsedMetadata: null }));

    expect(metadataSummary).toHaveProperty('disabled', true);
    expect(metadataSummary.getAttribute('aria-expanded')).toBe('false');
    expect(viewSummary.getAttribute('aria-expanded')).toBe('true');
  });
});
