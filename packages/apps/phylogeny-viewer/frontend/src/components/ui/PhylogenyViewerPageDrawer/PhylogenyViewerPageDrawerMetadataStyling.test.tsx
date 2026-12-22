import 'reflect-metadata';
import {
  act,
  cleanup,
  render,
  screen,
} from '@testing-library/react';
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
import { GenericForm } from '@gen-epix/ui-core-form/components/helpers/GenericForm';
import type { GenericFormProps } from '@gen-epix/ui-core-form/components/helpers/GenericForm';
import type { AutoCompleteOption } from '@gen-epix/ui-core-form/models/form.models';

import { phylogenyViewerStore } from '../../../stores/phylogenyViewerStore';

import { PhylogenyViewerPageDrawerMetadataStyling } from './PhylogenyViewerPageDrawerMetadataStyling';

vi.mock('@gen-epix/ui-core-form/components/helpers/GenericForm', () => ({
  ['GenericForm']: vi.fn(() => null),
}));

type MetadataStylingFormFields = {
  colorByField?: string;
  matchKeyField?: string;
  selectedLabelFields?: string[];
};

const createMetadata = (columns: string[]): MetadataParseResult => ({
  columns,
  records: [],
  recordsByAccession: {},
  recordsByColumn: {},
  recordsBySampleId: {},
});

const createFasta = (sequenceCount: number): FastaParseResult => ({
  expectedLength: 3,
  isAligned: true,
  sequences: Array.from({ length: sequenceCount }, (_, index) => {
    const id = `sample-${index + 1}`;
    return {
      accessionVersion: id,
      header: id,
      id,
      length: 3,
      sequence: 'AAA',
    };
  }),
});

const getFormProps = () => {
  const props = vi.mocked(GenericForm).mock.lastCall?.[0];
  if (!props) {
    throw new Error('GenericForm was not rendered');
  }
  return props as GenericFormProps<MetadataStylingFormFields>;
};

const getField = (name: string) => {
  const definition = getFormProps().formFieldDefinitions.find((field) => field.name === name);
  if (!definition) {
    throw new Error(`Missing form field: ${name}`);
  }
  return definition;
};

const getOptions = (name: string): AutoCompleteOption<string>[] => {
  const definition = getField(name);
  if (!('options' in definition) || !Array.isArray(definition.options)) {
    throw new Error(`Form field has no options: ${name}`);
  }
  return definition.options as AutoCompleteOption<string>[];
};

const triggerFieldChange = (name: string, value: unknown): void => {
  const definition = getField(name);
  if (!('onChange' in definition) || typeof definition.onChange !== 'function') {
    throw new Error(`Form field has no change handler: ${name}`);
  }
  Reflect.apply(definition.onChange, undefined, [value]);
};

describe('PhylogenyViewerPageDrawerMetadataStyling', () => {
  beforeEach(() => {
    phylogenyViewerStore.setState(phylogenyViewerStore.getInitialState(), true);
    vi.clearAllMocks();
  });

  afterEach(() => {
    cleanup();
  });

  it('disables dependent fields when metadata has no columns or match key', () => {
    phylogenyViewerStore.setState({
      parsedFasta: createFasta(0),
      parsedMetadata: createMetadata([]),
    });
    render(
      <PhylogenyViewerPageDrawerMetadataStyling />,
    );

    expect(getOptions('matchKeyField')).toEqual([]);
    expect(getField('colorByField').disabled).toBe(true);
    expect(getField('selectedLabelFields').disabled).toBe(true);
    expect(getFormProps().formMethods.getValues()).toEqual({
      colorByField: null,
      matchKeyField: null,
      selectedLabelFields: [],
    });
  });

  it('sorts matching, color, and label options and displays match summaries', () => {
    phylogenyViewerStore.setState({
      colorByField: 'country',
      columnMatchCounts: {
        alpha: 0,
        country: 2,
        id: 3,
        zeta: 2,
      },
      matchKeyField: 'id',
      parsedFasta: createFasta(4),
      parsedMetadata: createMetadata(['zeta', 'country', 'id', 'alpha']),
      selectedLabelFields: ['id', 'country'],
    });
    render(
      <PhylogenyViewerPageDrawerMetadataStyling />,
    );

    expect(getOptions('matchKeyField').map(({ secondaryLabel, value }) => [value, secondaryLabel])).toEqual([
      ['id', ' (3/4 matches)'],
      ['country', ' (2/4 matches)'],
      ['zeta', ' (2/4 matches)'],
      ['alpha', ' (0/4 matches)'],
    ]);
    expect(getOptions('colorByField').map(({ value }) => value)).toEqual([
      'alpha',
      'country',
      'id',
      'zeta',
    ]);
    expect(getOptions('selectedLabelFields').map(({ disabled, value }) => [value, disabled])).toEqual([
      ['id', true],
      ['alpha', undefined],
      ['country', undefined],
      ['zeta', undefined],
    ]);
    expect(getFormProps().formMethods.getValues()).toEqual({
      colorByField: 'country',
      matchKeyField: 'id',
      selectedLabelFields: ['id', 'country'],
    });

    const matchSummary = getField('matchKeyField').contentAfter;
    const labelFormat = getField('selectedLabelFields').contentAfter;
    if (!matchSummary || !labelFormat) {
      throw new Error('Expected metadata form summaries');
    }
    render(matchSummary);
    render(labelFormat);
    expect(screen.getByText('3/4 sequences matched')).toBeTruthy();
    expect(screen.getByText('id | country')).toBeTruthy();
  });

  it('omits match-count summaries when counts or FASTA sequences are unavailable', () => {
    phylogenyViewerStore.setState({
      parsedFasta: createFasta(2),
      parsedMetadata: createMetadata(['zeta', 'alpha']),
    });
    render(
      <PhylogenyViewerPageDrawerMetadataStyling />,
    );

    expect(getOptions('matchKeyField').map(({ secondaryLabel, value }) => [value, secondaryLabel])).toEqual([
      ['alpha', undefined],
      ['zeta', undefined],
    ]);
    expect(getField('matchKeyField').contentAfter).toBeTruthy();
  });

  it('normalizes field changes and updates the store through the form callbacks', () => {
    phylogenyViewerStore.setState({
      matchKeyField: 'id',
      parsedMetadata: createMetadata(['id', 'country', 'host']),
    });
    render(
      <PhylogenyViewerPageDrawerMetadataStyling />,
    );

    act(() => triggerFieldChange('matchKeyField', 'country'));
    expect(phylogenyViewerStore.getState().matchKeyField).toBe('country');
    expect(phylogenyViewerStore.getState().selectedLabelFields).toEqual(['country']);

    act(() => triggerFieldChange('colorByField', 'host'));
    expect(phylogenyViewerStore.getState().colorByField).toBe('host');
    act(() => triggerFieldChange('selectedLabelFields', ['country', 'host', 7]));
    expect(phylogenyViewerStore.getState().selectedLabelFields).toEqual(['country', 'host']);

    act(() => triggerFieldChange('matchKeyField', 7));
    expect(phylogenyViewerStore.getState().matchKeyField).toBeNull();
    expect(phylogenyViewerStore.getState().selectedLabelFields).toEqual([]);
    act(() => triggerFieldChange('colorByField', 7));
    expect(phylogenyViewerStore.getState().colorByField).toBeNull();
    act(() => triggerFieldChange('selectedLabelFields', 'country'));
    expect(phylogenyViewerStore.getState().selectedLabelFields).toEqual([]);
  });
});
