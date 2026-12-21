import {
  cleanup,
  fireEvent,
  render,
  screen,
  waitFor,
} from '@testing-library/react';
import type { DialogAction } from '@gen-epix/ui-core-components/components/Dialog';
import {
  isValidElement,
  useCallback,
} from 'react';
import {
  afterEach,
  describe,
  expect,
  it,
  vi,
} from 'vitest';

import { FastaDataImportDialog } from './FastaDataImportDialog';

type MockFileDropZoneProps = {
  accept: string;
  files: FileList | null;
  helperText?: string;
  label?: string;
  onFilesSelected: (files: FileList) => void;
};

vi.mock('@gen-epix/ui-core-components/hoc/withDialog', () => ({
  withDialog: (content: unknown) => content,
}));

vi.mock('@gen-epix/ui-core-components/components/FileDropZone', () => ({
  ['FileDropZone']: ({ accept, helperText, label, onFilesSelected }: MockFileDropZoneProps) => {
    const onClickSelectFile = useCallback(() => {
      const fileContent = label === 'TSV Metadata File' ? 'id\tcountry\nsample\tNL' : '>file-sample\nACGT';
      const file = Object.assign(new File([fileContent], label ?? accept), {
        text: async () => Promise.resolve(fileContent),
      });
      const files = {
        0: file,
        item: (index: number) => index === 0 ? file : null,
        length: 1,
        [Symbol.iterator]: () => [file][Symbol.iterator](),
      } satisfies FileList;
      onFilesSelected(files);
    }, [accept, label, onFilesSelected]);

    return (
      <button onClick={onClickSelectFile}>
        {label ?? helperText ?? accept}
      </button>
    );
  },
}));

const getLoadAction = (actions: DialogAction[]) => {
  const action = actions.find((candidate) => (
    !isValidElement(candidate) &&
    typeof candidate === 'object' &&
    candidate !== null &&
    'label' in candidate &&
    candidate.label === 'Load & Calculate'
  ));

  if (!action || isValidElement(action) || !('onClick' in action) || !('label' in action)) {
    throw new Error('Expected the load-data dialog action.');
  }
  return action;
};

describe('FastaDataImportDialog', () => {
  afterEach(() => {
    cleanup();
    vi.restoreAllMocks();
  });

  it('submits trimmed FASTA and metadata pasted in their respective tabs', async () => {
    let actions: DialogAction[] = [];
    const onActionsChange = vi.fn<(nextActions: DialogAction[]) => void>((nextActions) => {
      actions = nextActions;
    });
    const onDataChange = vi.fn();
    const onClose = vi.fn();

    render(
      <FastaDataImportDialog
        onActionsChange={onActionsChange}
        onClose={onClose}
        onDataChange={onDataChange}
        onError={vi.fn()}
      />,
    );

    const pasteTabs = screen.getAllByRole('tab', { name: 'Direct Paste' });
    fireEvent.click(pasteTabs[0]);
    fireEvent.click(pasteTabs[1]);
    fireEvent.change(screen.getByRole('textbox', { name: 'Paste FASTA Content' }), {
      target: { value: '  >sample\nACGT  ' },
    });
    fireEvent.change(screen.getByRole('textbox', { name: 'Paste TSV Content' }), {
      target: { value: '  id\tcountry\nsample\tNL  ' },
    });

    await waitFor(() => expect(onActionsChange).toHaveBeenCalled());
    const loadAction = getLoadAction(actions);
    render(
      <button onClick={loadAction.onClick}>
        {loadAction.label}
      </button>,
    );
    fireEvent.click(screen.getByRole('button', { name: 'Load & Calculate' }));

    expect(onDataChange).toHaveBeenCalledExactlyOnceWith('>sample\nACGT', 'id\tcountry\nsample\tNL');
    expect(onClose).toHaveBeenCalledOnce();
  });

  it('reports an error when the required FASTA input is empty', async () => {
    let actions: DialogAction[] = [];
    const onActionsChange = vi.fn<(nextActions: DialogAction[]) => void>((nextActions) => {
      actions = nextActions;
    });
    const onDataChange = vi.fn();
    const onError = vi.fn();
    const consoleError = vi.spyOn(console, 'error').mockImplementation(() => undefined);

    render(
      <FastaDataImportDialog
        onActionsChange={onActionsChange}
        onDataChange={onDataChange}
        onError={onError}
      />,
    );

    await waitFor(() => expect(onActionsChange).toHaveBeenCalled());
    const loadAction = getLoadAction(actions);
    render(
      <button onClick={loadAction.onClick}>
        {loadAction.label}
      </button>,
    );
    fireEvent.click(screen.getByRole('button', { name: 'Load & Calculate' }));

    await waitFor(() => expect(onError).toHaveBeenCalledWith(
      new Error('Please provide FASTA sequence data via file, URL, or paste.'),
    ));
    expect(consoleError).toHaveBeenCalledOnce();
    expect(onDataChange).not.toHaveBeenCalled();
  });

  it('loads FASTA and metadata from selected files', async () => {
    let actions: DialogAction[] = [];
    const onActionsChange = vi.fn<(nextActions: DialogAction[]) => void>((nextActions) => {
      actions = nextActions;
    });
    const onDataChange = vi.fn();

    render(
      <FastaDataImportDialog
        onActionsChange={onActionsChange}
        onDataChange={onDataChange}
        onError={vi.fn()}
      />,
    );

    fireEvent.click(screen.getByRole('button', { name: 'Drag & drop .fasta / .fa alignment file' }));
    fireEvent.click(screen.getByRole('button', { name: 'TSV Metadata File' }));
    await waitFor(() => expect(onActionsChange).toHaveBeenCalled());

    const loadAction = getLoadAction(actions);
    render(
      <button onClick={loadAction.onClick}>
        {loadAction.label}
      </button>,
    );
    fireEvent.click(screen.getByRole('button', { name: 'Load & Calculate' }));

    await waitFor(() => expect(onDataChange).toHaveBeenCalledExactlyOnceWith(
      '>file-sample\nACGT',
      'id\tcountry\nsample\tNL',
    ));
  });

  it('loads both inputs from URLs and reports a metadata fetch failure', async () => {
    const fetch = vi.fn()
      .mockResolvedValueOnce({ ok: true, text: async () => Promise.resolve('>remote\nACGT') })
      .mockResolvedValueOnce({ ok: false, status: 503, statusText: 'Unavailable' });
    vi.stubGlobal('fetch', fetch);
    let actions: DialogAction[] = [];
    const onActionsChange = vi.fn<(nextActions: DialogAction[]) => void>((nextActions) => {
      actions = nextActions;
    });
    const onError = vi.fn();

    render(
      <FastaDataImportDialog
        onActionsChange={onActionsChange}
        onDataChange={vi.fn()}
        onError={onError}
      />,
    );

    const urlTabs = screen.getAllByRole('tab', { name: 'Public URL' });
    fireEvent.click(urlTabs[0]);
    fireEvent.click(urlTabs[1]);
    fireEvent.change(screen.getByRole('textbox', { name: 'FASTA URL' }), {
      target: { value: ' https://data.example/sequences.fasta ' },
    });
    fireEvent.change(screen.getByRole('textbox', { name: 'Metadata TSV URL' }), {
      target: { value: 'https://data.example/metadata.tsv' },
    });
    await waitFor(() => expect(onActionsChange).toHaveBeenCalled());

    const loadAction = getLoadAction(actions);
    render(
      <button onClick={loadAction.onClick}>
        {loadAction.label}
      </button>,
    );
    fireEvent.click(screen.getByRole('button', { name: 'Load & Calculate' }));

    await waitFor(() => expect(onError).toHaveBeenCalledWith(
      new Error('Failed to fetch Metadata from URL (503 Unavailable)'),
    ));
    expect(fetch).toHaveBeenNthCalledWith(1, 'https://data.example/sequences.fasta');
    expect(fetch).toHaveBeenNthCalledWith(2, 'https://data.example/metadata.tsv');
  });

  it('loads both URL inputs and includes configured extra actions', async () => {
    const fetch = vi.fn()
      .mockResolvedValueOnce({ ok: true, text: async () => Promise.resolve('>remote\nACGT') })
      .mockResolvedValueOnce({ ok: true, text: async () => Promise.resolve('id\tcountry\nremote\tNL') });
    vi.stubGlobal('fetch', fetch);
    let actions: DialogAction[] = [];
    const onActionsChange = vi.fn<(nextActions: DialogAction[]) => void>((nextActions) => {
      actions = nextActions;
    });
    const onDataChange = vi.fn();

    render(
      <FastaDataImportDialog
        extraActions={[{ label: 'Help', onClick: vi.fn(), variant: 'outlined' }]}
        onActionsChange={onActionsChange}
        onDataChange={onDataChange}
        onError={vi.fn()}
      />,
    );

    const urlTabs = screen.getAllByRole('tab', { name: 'Public URL' });
    fireEvent.click(urlTabs[0]);
    fireEvent.click(urlTabs[1]);
    fireEvent.change(screen.getByRole('textbox', { name: 'FASTA URL' }), {
      target: { value: 'https://data.example/sequences.fasta' },
    });
    fireEvent.change(screen.getByRole('textbox', { name: 'Metadata TSV URL' }), {
      target: { value: 'https://data.example/metadata.tsv' },
    });
    await waitFor(() => expect(onActionsChange).toHaveBeenCalled());

    expect(actions[0]).toMatchObject({ label: 'Help' });
    const loadAction = getLoadAction(actions);
    render(
      <button onClick={loadAction.onClick}>
        {loadAction.label}
      </button>,
    );
    fireEvent.click(screen.getByRole('button', { name: 'Load & Calculate' }));

    await waitFor(() => expect(onDataChange).toHaveBeenCalledExactlyOnceWith(
      '>remote\nACGT',
      'id\tcountry\nremote\tNL',
    ));
  });

  it('shows and clears the provided initial error message', () => {
    const onNoCloseButtonChange = vi.fn();
    const onDisableBackdropClickChange = vi.fn();

    render(
      <FastaDataImportDialog
        onDataChange={vi.fn()}
        onDisableBackdropClickChange={onDisableBackdropClickChange}
        onError={vi.fn()}
        onNoCloseButtonChange={onNoCloseButtonChange}
        openProps={{ initialErrorMessage: 'Import failed' }}
      />,
    );

    expect(screen.getByRole('alert').textContent).toBe('Import failed');
    expect(onNoCloseButtonChange).toHaveBeenCalledExactlyOnceWith(true);
    expect(onDisableBackdropClickChange).toHaveBeenCalledExactlyOnceWith(true);

    fireEvent.click(screen.getByRole('button', { name: 'Close' }));
    expect(screen.queryByRole('alert')).toBeNull();
  });

  it('reports a non-successful FASTA URL response', async () => {
    const fetch = vi.fn().mockResolvedValue({
      ok: false,
      status: 404,
      statusText: 'Not Found',
    });
    vi.stubGlobal('fetch', fetch);
    let actions: DialogAction[] = [];
    const onActionsChange = vi.fn<(nextActions: DialogAction[]) => void>((nextActions) => {
      actions = nextActions;
    });
    const onError = vi.fn();
    vi.spyOn(console, 'error').mockImplementation(() => undefined);

    render(
      <FastaDataImportDialog
        onActionsChange={onActionsChange}
        onDataChange={vi.fn()}
        onError={onError}
      />,
    );

    fireEvent.click(screen.getAllByRole('tab', { name: 'Public URL' })[0]);
    fireEvent.change(screen.getByRole('textbox', { name: 'FASTA URL' }), {
      target: { value: 'https://data.example/missing.fasta' },
    });
    await waitFor(() => expect(onActionsChange).toHaveBeenCalled());
    const loadAction = getLoadAction(actions);
    render(
      <button onClick={loadAction.onClick}>
        {loadAction.label}
      </button>,
    );
    fireEvent.click(screen.getByRole('button', { name: 'Load & Calculate' }));

    await waitFor(() => expect(onError).toHaveBeenCalledWith(
      new Error('Failed to fetch FASTA from URL (404 Not Found)'),
    ));
  });

  it('allows metadata to remain empty when FASTA is provided', async () => {
    let actions: DialogAction[] = [];
    const onActionsChange = vi.fn<(nextActions: DialogAction[]) => void>((nextActions) => {
      actions = nextActions;
    });
    const onDataChange = vi.fn();

    render(
      <FastaDataImportDialog
        onActionsChange={onActionsChange}
        onDataChange={onDataChange}
        onError={vi.fn()}
      />,
    );

    const pasteTabs = screen.getAllByRole('tab', { name: 'Direct Paste' });
    fireEvent.click(pasteTabs[0]);
    fireEvent.click(pasteTabs[1]);
    fireEvent.change(screen.getByRole('textbox', { name: 'Paste FASTA Content' }), {
      target: { value: '>sample\nACGT' },
    });
    await waitFor(() => expect(onActionsChange).toHaveBeenCalled());

    const loadAction = getLoadAction(actions);
    render(
      <button onClick={loadAction.onClick}>
        {loadAction.label}
      </button>,
    );
    fireEvent.click(screen.getByRole('button', { name: 'Load & Calculate' }));

    expect(onDataChange).toHaveBeenCalledExactlyOnceWith('>sample\nACGT', '');
  });
});
