import 'reflect-metadata';
import {
  cleanup,
  render,
} from '@testing-library/react';
import {
  afterEach,
  beforeEach,
  describe,
  expect,
  it,
  vi,
} from 'vitest';
import { isValidElement } from 'react';
import type {
  ElementType,
  ReactNode,
} from 'react';
import { LOADING_STATUS } from '@rivm-loculus-tools/common-frontend/models/fasta.models';
import { FastaDataImportDialogLoader } from '@rivm-loculus-tools/common-frontend/components/fasta/FastaDataImportDialogLoader';
import { FastaNotLoaded } from '@rivm-loculus-tools/common-frontend/components/fasta/FastaNotLoaded';
import { PageCommon } from '@rivm-loculus-tools/common-frontend/components/ui/PageCommon';
import { BackdropSpinner } from '@gen-epix/ui-core-components/components/BackdropSpinner';

import { SequenceEditor } from '../../components/ui/SequenceEditor';
import { sequenceEditorStore } from '../../stores/sequenceEditorStore';

import { SequenceEditorMainPage } from './SequenceEditorMainPage';

vi.mock('@rivm-loculus-tools/common-frontend/hooks/useConfig', () => ({
  useConfig: () => ({ fastaImportExtraActions: ['import-extra-action'] }),
}));

vi.mock('@rivm-loculus-tools/common-frontend/components/ui/PageCommon', () => ({
  ['PageCommon']: vi.fn(() => null),
}));

vi.mock('@rivm-loculus-tools/common-frontend/components/fasta/FastaNotLoaded', () => ({
  ['FastaNotLoaded']: vi.fn(),
}));

vi.mock('@rivm-loculus-tools/common-frontend/components/fasta/FastaDataImportDialogLoader', () => ({
  ['FastaDataImportDialogLoader']: vi.fn(),
}));

vi.mock('@gen-epix/ui-core-components/components/BackdropSpinner', () => ({
  ['BackdropSpinner']: vi.fn(),
}));

vi.mock('../../components/ui/SequenceEditor', () => ({
  ['SequenceEditor']: vi.fn(),
}));

type PagePropsForTest = {
  children: ReactNode;
  isNoInteraction: boolean;
  title: string;
};

const getPageProps = (): PagePropsForTest => {
  const props: unknown = vi.mocked(PageCommon).mock.lastCall?.[0];
  if (typeof props !== 'object' || props === null) {
    throw new Error('PageCommon was not rendered');
  }
  return props as PagePropsForTest;
};

const getChildProps = <TProps,>(children: ReactNode, component: ElementType): TProps => {
  const child: unknown = (Array.isArray(children) ? children as unknown[] : [children]).find((element: unknown) => (
    isValidElement(element) && element.type === component
  ));
  if (!isValidElement<TProps>(child)) {
    throw new Error('Expected child component was not rendered');
  }
  return child.props;
};

describe('SequenceEditorMainPage', () => {
  beforeEach(() => {
    sequenceEditorStore.setState(sequenceEditorStore.getInitialState(), true);
    vi.clearAllMocks();
  });

  afterEach(() => {
    cleanup();
  });

  it('shows the empty state when no FASTA is loaded and keeps import available', () => {
    render(
      <SequenceEditorMainPage />,
    );

    const children = getPageProps().children;
    expect(getPageProps()).toMatchObject({ isNoInteraction: false, title: 'Sequence Editor' });
    expect(getChildProps<{ title: string }>(children, FastaNotLoaded).title).toBe('No FASTA Sequence Loaded');
    expect(getChildProps<{ extraActions: string[] }>(children, FastaDataImportDialogLoader).extraActions).toEqual(['import-extra-action']);
    expect(getChildProps<{ open: boolean }>(children, BackdropSpinner).open).toBe(false);
    expect(vi.mocked(SequenceEditor)).not.toHaveBeenCalled();
  });

  it('shows the editor and loading spinner while the data is being processed', () => {
    sequenceEditorStore.setState({
      loadingStatus: LOADING_STATUS.LOADING,
      rawFasta: '>sequence\nACGT',
    });

    render(
      <SequenceEditorMainPage />,
    );

    const children = getPageProps().children;
    expect(getChildProps<unknown>(children, SequenceEditor)).toBeTruthy();
    expect(getChildProps<{ open: boolean }>(children, BackdropSpinner).open).toBe(true);
    expect(() => getChildProps<unknown>(children, FastaNotLoaded)).toThrow('Expected child component was not rendered');
  });
});
