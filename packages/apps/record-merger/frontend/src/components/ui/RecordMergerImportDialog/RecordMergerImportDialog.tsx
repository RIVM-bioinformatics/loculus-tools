import type { ReactElement } from 'react';
import {
  useCallback,
  useEffect,
  useState,
} from 'react';
import {
  Alert,
  Box,
  CircularProgress,
} from '@mui/material';
import DnaIcon from '@mui/icons-material/Biotech';
import MenuBookOutlinedIcon from '@mui/icons-material/MenuBookOutlined';
import TableChartIcon from '@mui/icons-material/TableChart';
import type {
  WithDialogRefMethods,
  WithDialogRenderProps,
} from '@gen-epix/ui-core-components/hoc/withDialog';
import { withDialog } from '@gen-epix/ui-core-components/hoc/withDialog';
import type { DialogAction } from '@gen-epix/ui-core-components/components/Dialog';

import { ImportSourceCard } from './ImportSourceCard';
import type { ImportSourceValue } from './ImportSourceCard.utils';
import {
  createInitialImportSourceValue,
  resolveImportSourceTexts,
} from './ImportSourceCard.utils';

export interface RecordMergerImportDialogOpenProps {
  initialErrorMessage?: string;
}

export interface RecordMergerImportDialogProps extends WithDialogRenderProps<RecordMergerImportDialogOpenProps> {
  extraActions?: DialogAction[];
  onDataChange: (fastaContents: string[], referenceContent: string, metadataContent?: string) => void;
  onError: (error: unknown) => void;
}

export type RecordMergerImportDialogRefMethods = WithDialogRefMethods<RecordMergerImportDialogProps, RecordMergerImportDialogOpenProps>;

export const RecordMergerImportDialog = withDialog<RecordMergerImportDialogProps, RecordMergerImportDialogOpenProps>((
  {
    extraActions,
    onActionsChange,
    onClose,
    onDataChange,
    onDisableBackdropClickChange,
    onError,
    onNoCloseButtonChange,
    openProps,
  }: RecordMergerImportDialogProps,
): ReactElement => {
  const [fastaSource, setFastaSource] = useState<ImportSourceValue>(createInitialImportSourceValue);
  const [referenceSource, setReferenceSource] = useState<ImportSourceValue>(createInitialImportSourceValue);
  const [metadataSource, setMetadataSource] = useState<ImportSourceValue>(createInitialImportSourceValue);

  const [isLoading, setIsLoading] = useState(false);
  const [errorMsg, setErrorMsg] = useState<null | string>(null);

  useEffect(() => {
    setErrorMsg(openProps?.initialErrorMessage ?? null);
  }, [openProps]);

  useEffect(() => {
    if (onNoCloseButtonChange) {
      onNoCloseButtonChange(!!openProps?.initialErrorMessage);
    }
    if (onDisableBackdropClickChange) {
      onDisableBackdropClickChange(!!openProps?.initialErrorMessage);
    }
  }, [onDisableBackdropClickChange, onNoCloseButtonChange, openProps?.initialErrorMessage]);

  const onCloseError = useCallback(() => setErrorMsg(null), []);
  const onChangeFastaSource = useCallback((next: ImportSourceValue) => setFastaSource(next), []);
  const onChangeReferenceSource = useCallback((next: ImportSourceValue) => setReferenceSource(next), []);
  const onChangeMetadataSource = useCallback((next: ImportSourceValue) => setMetadataSource(next), []);

  const onClickLoadData = useCallback(async () => {
    setErrorMsg(null);
    setIsLoading(true);

    try {
      const fastaContents = await resolveImportSourceTexts(fastaSource, 'Input FASTA', true);
      if (fastaContents.filter((content) => content.trim().length > 0).length === 0) {
        throw new Error('Please provide at least one input FASTA sequence file, URL, or pasted content.');
      }

      const [referenceContent = ''] = await resolveImportSourceTexts(referenceSource, 'Reference FASTA');
      if (!referenceContent.trim()) {
        throw new Error('Please provide a reference FASTA sequence via file, URL, or paste.');
      }

      const [metadataContent = ''] = await resolveImportSourceTexts(metadataSource, 'Metadata TSV');

      onDataChange(fastaContents, referenceContent, metadataContent || undefined);
      if (onClose) {
        onClose();
      }
    } catch (err: unknown) {
      console.error('[RecordMergerImportDialog] Data import failed:', err);
      onError(err);
    } finally {
      setIsLoading(false);
    }
  }, [
    fastaSource,
    metadataSource,
    onClose,
    onDataChange,
    onError,
    referenceSource,
  ]);

  useEffect(() => {
    const actions: DialogAction[] = [
      {
        disabled: isLoading,
        label: isLoading ? 'Loading...' : 'Load Records & Reference',
        onClick: onClickLoadData,
        startIcon: isLoading ? (
          <CircularProgress
            color={'inherit'}
            size={18}
          />
        ) : undefined,
        variant: 'contained',
      },
    ];
    if (extraActions?.length) {
      actions.unshift(...extraActions);
    }
    if (onActionsChange) {
      onActionsChange(actions);
    }
  }, [extraActions, isLoading, onActionsChange, onClickLoadData]);

  return (
    <>
      {errorMsg && (
        <Alert
          onClose={onCloseError}
          severity={'error'}
          sx={{ marginBottom: 2 }}
        >
          {errorMsg}
        </Alert>
      )}
      <Box sx={{ display: 'grid', gap: 2.5, gridTemplateColumns: { lg: '1fr 1fr 1fr', xs: '1fr' } }}>
        <ImportSourceCard
          accept={'.fasta,.fa,.fna,.aln'}
          description={'Select one or more FASTA files containing records to inspect and merge.'}
          dropHelperText={'Drag & drop one or more .fasta / .fa files'}
          icon={<DnaIcon color={'primary'} />}
          multiple
          onChange={onChangeFastaSource}
          pasteLabel={'Paste Input FASTA Content'}
          pastePlaceholder={'>seq1\nACTG...\n>seq2\nACTG...'}
          title={'1. Input FASTA Sequences (required)'}
          urlHelperText={'Enter one or more publicly accessible FASTA URLs (one per line)'}
          urlLabel={'FASTA URL(s)'}
          urlPlaceholder={'https://example.com/batch1.fasta\nhttps://example.com/batch2.fasta'}
          value={fastaSource}
        />
        <ImportSourceCard
          accept={'.fasta,.fa,.fna'}
          description={'Alignment target and IGV.js reference (excluded from consensus calling).'}
          dropHelperText={'Drag & drop reference .fasta / .fa file'}
          icon={<MenuBookOutlinedIcon color={'primary'} />}
          onChange={onChangeReferenceSource}
          pasteLabel={'Paste Reference FASTA Content'}
          pastePlaceholder={'>NC_045512.2\nATTAAAGGTTT...'}
          title={'2. Reference Sequence (required)'}
          urlHelperText={'Enter a publicly accessible URL to the reference genome FASTA'}
          urlLabel={'Reference FASTA URL'}
          urlPlaceholder={'https://example.com/reference.fasta'}
          value={referenceSource}
        />
        <ImportSourceCard
          accept={'.tsv,.txt,.csv'}
          description={'Sample attributes for filtering, selection, and merge summary review.'}
          dropLabel={'TSV Metadata File'}
          icon={<TableChartIcon color={'primary'} />}
          onChange={onChangeMetadataSource}
          pasteLabel={'Paste TSV Content'}
          pastePlaceholder={'SampleID\tCountry\tDate\nSample1\tNL\t2024-01-01'}
          title={'3. TSV Metadata (optional)'}
          urlHelperText={'Enter a publicly accessible URL to a TSV metadata file'}
          urlLabel={'Metadata TSV URL'}
          urlPlaceholder={'https://example.com/metadata.tsv'}
          value={metadataSource}
        />
      </Box>
    </>
  );
}, {
  defaultTitle: 'Load record merger data',
  fullWidth: true,
  maxWidth: 'xl',
  testId: 'RecordMergerImportDialog',
});
