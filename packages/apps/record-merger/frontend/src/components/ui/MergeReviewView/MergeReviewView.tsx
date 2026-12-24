import type { MouseEvent } from 'react';
import {
  useCallback,
  useEffect,
  useMemo,
  useState,
} from 'react';
import {
  Alert,
  Box,
  Button,
  Chip,
  FormControl,
  InputLabel,
  MenuItem,
  Paper,
  Select,
  Table,
  TableBody,
  TableCell,
  TableContainer,
  TableHead,
  TableRow,
  TextField,
  ToggleButton,
  ToggleButtonGroup,
  Typography,
} from '@mui/material';
import type { SelectChangeEvent } from '@mui/material';
import ArrowBackIcon from '@mui/icons-material/ArrowBack';
import ArrowForwardIcon from '@mui/icons-material/ArrowForward';
import FileDownloadOutlinedIcon from '@mui/icons-material/FileDownloadOutlined';
import RestartAltIcon from '@mui/icons-material/RestartAlt';
import { useStore } from 'zustand';
import { ExportUtil } from '@rivm-loculus-tools/common-frontend/utils/ExportUtil';
import { MetaDataUtil } from '@rivm-loculus-tools/common-frontend/utils/MetaDataUtil';

import type {
  AlignmentResult,
  ConsensusResult,
} from '../../../models/pipeline.models';
import { recordMergerStore } from '../../../stores/recordMergerStore';
import {
  computeDifferingMetadataColumns,
  computeSourceOptionsByColumn,
  countUnresolvedDifferingFields,
  getDefaultCombinedRecordId,
  getMetadataColumns,
  isDerivedMetadataColumn,
} from '../../../utils/MetadataMergeUtil';

import { MetadataFieldResolver } from './MetadataFieldResolver';
import { MetadataSourceRecordRow } from './MetadataSourceRecordRow';

export type MergeReviewViewProps = {
  alignmentResult: AlignmentResult;
  consensusResult: ConsensusResult;
};

type CurationFilter = 'all' | 'differing';

export const MergeReviewView = ({ alignmentResult, consensusResult }: MergeReviewViewProps) => {
  const parsedFasta = useStore(recordMergerStore, (state) => state.parsedFasta);
  const parsedMetadata = useStore(recordMergerStore, (state) => state.parsedMetadata);
  const matchKeyField = useStore(recordMergerStore, (state) => state.matchKeyField);
  const combinedRecordId = useStore(recordMergerStore, (state) => state.combinedRecordId);
  const mergedMetadataValues = useStore(recordMergerStore, (state) => state.mergedMetadataValues);
  const setActiveStep = useStore(recordMergerStore, (state) => state.setActiveStep);
  const setMergedMetadataValue = useStore(recordMergerStore, (state) => state.setMergedMetadataValue);
  const applySourceRecordMetadata = useStore(recordMergerStore, (state) => state.applySourceRecordMetadata);
  const resetMergedMetadata = useStore(recordMergerStore, (state) => state.resetMergedMetadata);

  const hasLoadedMetadata = Boolean(parsedMetadata?.columns && parsedMetadata.columns.length > 0);
  const columns = useMemo(
    () => getMetadataColumns(parsedMetadata),
    [parsedMetadata],
  );

  const defaultCombinedId = useMemo(
    () => getDefaultCombinedRecordId(consensusResult.selectedSubmissionIds),
    [consensusResult.selectedSubmissionIds],
  );

  useEffect(() => {
    if (!combinedRecordId && Object.keys(mergedMetadataValues).length === 0) {
      resetMergedMetadata(consensusResult.selectedIds);
    }
  }, [combinedRecordId, consensusResult.selectedIds, mergedMetadataValues, resetMergedMetadata]);

  const sequenceMap = useMemo(() => {
    const map = new Map<string, number>();
    for (const seq of parsedFasta?.sequences ?? []) {
      map.set(seq.id, seq.length);
    }
    return map;
  }, [parsedFasta]);

  const sourceOptionsByColumn = useMemo(
    () => computeSourceOptionsByColumn(columns, consensusResult.selectedIds, parsedMetadata, matchKeyField),
    [columns, consensusResult.selectedIds, matchKeyField, parsedMetadata],
  );

  const differingColumns = useMemo(
    () => computeDifferingMetadataColumns(columns, sourceOptionsByColumn),
    [columns, sourceOptionsByColumn],
  );

  const differingColumnSet = useMemo(
    () => new Set(differingColumns),
    [differingColumns],
  );

  const unresolvedCount = useMemo(
    () => countUnresolvedDifferingFields(differingColumns, mergedMetadataValues),
    [differingColumns, mergedMetadataValues],
  );
  const unresolvedDerivedColumns = useMemo(
    () => differingColumns.filter((column) => (
      isDerivedMetadataColumn(column) && !mergedMetadataValues[column]?.trim()
    )),
    [differingColumns, mergedMetadataValues],
  );

  const [curationFilter, setCurationFilter] = useState<CurationFilter>(
    () => (differingColumns.length > 0 ? 'differing' : 'all'),
  );
  const [selectedTemplateRecordId, setSelectedTemplateRecordId] = useState('');

  const displayedCurationColumns = useMemo(() => {
    const list = curationFilter === 'differing' && differingColumns.length > 0
      ? differingColumns
      : columns;

    // Keep a stable order (differing fields first, then shared fields) so cards never jump while editing
    return [...list].sort((colA, colB) => {
      const aDiff = differingColumnSet.has(colA);
      const bDiff = differingColumnSet.has(colB);
      if (aDiff !== bDiff) {
        return aDiff ? -1 : 1;
      }
      return 0;
    });
  }, [columns, curationFilter, differingColumnSet, differingColumns]);

  const onChangeCurationFilter = useCallback((_event: MouseEvent<HTMLElement>, nextFilter: CurationFilter | null) => {
    if (nextFilter) {
      setCurationFilter(nextFilter);
    }
  }, []);

  const onChangeTemplateRecord = useCallback((event: SelectChangeEvent) => {
    const recordId = event.target.value;
    setSelectedTemplateRecordId(recordId);
    if (recordId) {
      applySourceRecordMetadata(recordId);
    }
  }, [applySourceRecordMetadata]);

  const onApplySourceRecord = useCallback((recordId: string) => {
    setSelectedTemplateRecordId(recordId);
    applySourceRecordMetadata(recordId);
  }, [applySourceRecordMetadata]);

  const onChangeMetadataValue = useCallback((column: string, value: string) => {
    setMergedMetadataValue(column, value);
  }, [setMergedMetadataValue]);

  const onClickResetMetadata = useCallback(() => {
    setSelectedTemplateRecordId('');
    resetMergedMetadata(consensusResult.selectedIds);
  }, [consensusResult.selectedIds, resetMergedMetadata]);

  const onClickBackToAlignment = useCallback(() => {
    setActiveStep('INSPECT_ALIGNMENT');
  }, [setActiveStep]);

  const onClickDownloadConsensus = useCallback(() => {
    ExportUtil.downloadFastaFile(consensusResult.consensusFasta, 'merged_consensus.fasta');
  }, [consensusResult.consensusFasta]);

  const onClickProceedToUpload = useCallback(() => {
    setActiveStep('UPLOAD_COMBINED');
  }, [setActiveStep]);

  let summaryChipColor: 'success' | 'warning' = 'success';
  let summaryChipLabel = `All ${columns.length} metadata fields consistent`;
  if (differingColumns.length > 0 && unresolvedCount > 0) {
    summaryChipColor = 'warning';
    summaryChipLabel = `${unresolvedCount} of ${differingColumns.length} differing fields unresolved`;
  } else if (differingColumns.length > 0) {
    summaryChipColor = 'success';
    summaryChipLabel = `All ${differingColumns.length} differing fields resolved`;
  }

  return (
    <Box
      sx={{
        display: 'flex',
        flexDirection: 'column',
        gap: 2,
        height: '100%',
        overflow: 'auto',
        p: 2,
      }}
    >
      {/* Top Action & Metadata Review Summary Bar */}
      <Paper
        sx={{
          alignItems: { md: 'center', xs: 'flex-start' },
          borderRadius: 2,
          display: 'flex',
          flexDirection: { md: 'row', xs: 'column' },
          gap: 1.5,
          justifyContent: 'space-between',
          p: 2,
        }}
        variant={'outlined'}
      >
        <Box sx={{ alignItems: 'center', display: 'flex', flexWrap: 'wrap', gap: 1 }}>
          <Button
            onClick={onClickBackToAlignment}
            size={'small'}
            startIcon={<ArrowBackIcon />}
            variant={'outlined'}
          >
            {'Back to Alignment & Consensus'}
          </Button>
          <Chip
            color={'primary'}
            label={`${consensusResult.selectedIds.length} Source Records`}
            size={'small'}
          />
          <Chip
            label={`Reference: ${alignmentResult.referenceId} (${alignmentResult.referenceLength.toLocaleString()} bp)`}
            size={'small'}
            variant={'outlined'}
          />
          <Chip
            label={`Consensus: ${consensusResult.consensusSequence.length.toLocaleString()} bp`}
            size={'small'}
            variant={'outlined'}
          />
          <Chip
            color={summaryChipColor}
            label={summaryChipLabel}
            size={'small'}
            variant={summaryChipColor === 'warning' ? 'filled' : 'outlined'}
          />
        </Box>
        <Box sx={{ alignItems: 'center', display: 'flex', flexWrap: 'wrap', gap: 1 }}>
          <Button
            onClick={onClickDownloadConsensus}
            size={'small'}
            startIcon={<FileDownloadOutlinedIcon />}
            variant={'outlined'}
          >
            {'Download Consensus FASTA'}
          </Button>
          <Button
            color={'primary'}
            disabled={unresolvedCount > 0}
            endIcon={<ArrowForwardIcon />}
            onClick={onClickProceedToUpload}
            size={'small'}
            variant={'contained'}
          >
            {unresolvedCount > 0
              ? `Resolve ${unresolvedCount} Differing ${unresolvedCount === 1 ? 'Field' : 'Fields'}`
              : 'Next: Upload Combined Record'}
          </Button>
        </Box>
      </Paper>
      {!hasLoadedMetadata && (
        <Alert severity={'info'}>
          {'No metadata TSV was loaded. Default metadata fields are shown below so you can curate the combined record metadata before uploading.'}
        </Alert>
      )}
      {unresolvedCount > 0 && (
        <Alert severity={'warning'}>
          {unresolvedDerivedColumns.length > 0
            ? `System-derived ${unresolvedDerivedColumns.join(', ')} values conflict across the selected source records and cannot be edited here. Return to record selection or fix the source metadata before continuing.`
            : `Resolve all ${differingColumns.length} differing metadata ${differingColumns.length === 1 ? 'field' : 'fields'} before continuing. ${unresolvedCount} ${unresolvedCount === 1 ? 'field remains' : 'fields remain'} unresolved.`}
        </Alert>
      )}
      {/* Original Source Records vs. Live Merged Metadata Table */}
      <Paper
        sx={{ borderRadius: 2, display: 'flex', flexDirection: 'column', gap: 1.5, overflow: 'hidden', p: 2 }}
        variant={'outlined'}
      >
        <Box sx={{ alignItems: 'center', display: 'flex', flexWrap: 'wrap', gap: 1, justifyContent: 'space-between' }}>
          <Typography
            sx={{ fontWeight: 700 }}
            variant={'subtitle1'}
          >
            {'Original Source Records vs. Merged Metadata'}
          </Typography>
          <Typography
            color={'text.secondary'}
            variant={'caption'}
          >
            {'Click any cell in a differing column to pick that value, or click "Use record" to fill from an entire source record.'}
          </Typography>
        </Box>
        <TableContainer sx={{ maxHeight: 340, overflow: 'auto' }}>
          <Table
            size={'small'}
            stickyHeader
          >
            <TableHead>
              <TableRow>
                <TableCell sx={{ fontWeight: 700, whiteSpace: 'nowrap' }}>
                  {'Record'}
                </TableCell>
                <TableCell
                  align={'right'}
                  sx={{ fontWeight: 700, whiteSpace: 'nowrap' }}
                >
                  {'Length (bp)'}
                </TableCell>
                {columns.map((col) => {
                  const hasDiff = differingColumnSet.has(col);
                  const isResolved = Boolean(mergedMetadataValues[col]?.trim());
                  const isDerived = isDerivedMetadataColumn(col);
                  let fieldStatusColor: 'success' | 'warning' = 'warning';
                  let fieldStatusLabel = 'Differs';
                  if (isDerived || isResolved) {
                    fieldStatusColor = 'success';
                    fieldStatusLabel = isDerived ? 'Derived' : 'Resolved';
                  }
                  return (
                    <TableCell
                      key={col}
                      sx={{ fontWeight: 700, whiteSpace: 'nowrap' }}
                    >
                      <Box sx={{ alignItems: 'center', display: 'inline-flex', gap: 0.75 }}>
                        <span>
                          {col}
                        </span>
                        {hasDiff && (
                          <Chip
                            color={fieldStatusColor}
                            label={fieldStatusLabel}
                            size={'small'}
                            sx={{ fontSize: '0.65rem', height: 18 }}
                            variant={'outlined'}
                          />
                        )}
                      </Box>
                    </TableCell>
                  );
                })}
              </TableRow>
            </TableHead>
            <TableBody>
              {consensusResult.selectedIds.map((id) => (
                <MetadataSourceRecordRow
                  columns={columns}
                  differingColumnSet={differingColumnSet}
                  key={id}
                  mergedMetadataValues={mergedMetadataValues}
                  metaRecord={MetaDataUtil.getRecordForSample(parsedMetadata, id, matchKeyField)}
                  onApplyRecord={onApplySourceRecord}
                  onSelectCellValue={onChangeMetadataValue}
                  recordId={id}
                  seqLength={sequenceMap.get(id)}
                />
              ))}
              {/* Live Merged Metadata Preview Row */}
              <TableRow
                sx={{
                  backgroundColor: 'action.selected',
                  borderTop: '2px solid',
                  borderTopColor: 'primary.main',
                }}
              >
                <TableCell>
                  <Box sx={{ alignItems: 'center', display: 'flex', gap: 1 }}>
                    <Chip
                      color={'primary'}
                      label={'Merged'}
                      size={'small'}
                    />
                    <Typography
                      sx={{ fontFamily: 'monospace', fontWeight: 700, whiteSpace: 'nowrap' }}
                      variant={'body2'}
                    >
                      {combinedRecordId.trim() || defaultCombinedId}
                    </Typography>
                  </Box>
                </TableCell>
                <TableCell align={'right'}>
                  <Typography
                    sx={{ fontFamily: 'monospace', fontWeight: 700, whiteSpace: 'nowrap' }}
                    variant={'body2'}
                  >
                    {consensusResult.consensusSequence.length.toLocaleString()}
                  </Typography>
                </TableCell>
                {columns.map((col) => {
                  const mergedValue = mergedMetadataValues[col]?.trim() ?? '';
                  const isUnresolved = differingColumnSet.has(col) && !mergedValue;
                  return (
                    <TableCell key={col}>
                      {isUnresolved ? (
                        <Chip
                          color={'warning'}
                          label={'Unresolved'}
                          size={'small'}
                          sx={{ fontSize: '0.7rem', height: 20 }}
                          variant={'filled'}
                        />
                      ) : (
                        <Typography
                          noWrap
                          sx={{ fontWeight: 700, maxWidth: 220 }}
                          variant={'body2'}
                        >
                          {mergedValue || '—'}
                        </Typography>
                      )}
                    </TableCell>
                  );
                })}
              </TableRow>
            </TableBody>
          </Table>
        </TableContainer>
      </Paper>
      {/* Interactive Merged Metadata Curation & Resolution Panel */}
      <Paper
        sx={{ borderRadius: 2, display: 'flex', flexDirection: 'column', gap: 2, p: 2 }}
        variant={'outlined'}
      >
        <Box
          sx={{
            alignItems: { md: 'center', xs: 'flex-start' },
            display: 'flex',
            flexDirection: { md: 'row', xs: 'column' },
            gap: 1.5,
            justifyContent: 'space-between',
          }}
        >
          <Box>
            <Typography
              sx={{ fontWeight: 700 }}
              variant={'subtitle1'}
            >
              {'Curate Merged Metadata'}
            </Typography>
            <Typography
              color={'text.secondary'}
              variant={'caption'}
            >
              {'Resolve differing fields by picking a source record value or entering custom text. All choices carry directly into the upload step.'}
            </Typography>
          </Box>
          <Box sx={{ alignItems: 'center', display: 'flex', flexWrap: 'wrap', gap: 1 }}>
            <FormControl
              size={'small'}
              sx={{ minWidth: 220 }}
            >
              <InputLabel id={'fill-from-source-record-label'}>
                {'Fill from source record'}
              </InputLabel>
              <Select
                label={'Fill from source record'}
                labelId={'fill-from-source-record-label'}
                onChange={onChangeTemplateRecord}
                value={selectedTemplateRecordId}
              >
                <MenuItem value={''}>
                  <em>
                    {'Select a source record...'}
                  </em>
                </MenuItem>
                {consensusResult.selectedIds.map((id) => (
                  <MenuItem
                    key={id}
                    value={id}
                  >
                    {id}
                  </MenuItem>
                ))}
              </Select>
            </FormControl>
            <Button
              onClick={onClickResetMetadata}
              size={'small'}
              startIcon={<RestartAltIcon />}
              variant={'outlined'}
            >
              {'Reset Defaults'}
            </Button>
            {differingColumns.length > 0 && (
              <ToggleButtonGroup
                exclusive
                onChange={onChangeCurationFilter}
                size={'small'}
                value={curationFilter}
              >
                <ToggleButton
                  sx={{ py: 0.4, textTransform: 'none' }}
                  value={'differing'}
                >
                  {`Differing (${differingColumns.length})`}
                </ToggleButton>
                <ToggleButton
                  sx={{ py: 0.4, textTransform: 'none' }}
                  value={'all'}
                >
                  {`All Fields (${columns.length})`}
                </ToggleButton>
              </ToggleButtonGroup>
            )}
          </Box>
        </Box>
        <TextField
          fullWidth
          helperText={'FASTA header identifier for the merged sequence (automatically syncs matching ID metadata columns)'}
          label={'Combined Sequence ID'}
          size={'small'}
          slotProps={{ input: { readOnly: true } }}
          sx={{ maxWidth: 520 }}
          value={combinedRecordId}
        />
        <Box sx={{ display: 'grid', gap: 1.5, gridTemplateColumns: { lg: 'repeat(2, 1fr)', xs: '1fr' } }}>
          {displayedCurationColumns.map((col) => (
            <MetadataFieldResolver
              column={col}
              isDiffering={differingColumnSet.has(col)}
              isReadOnly={isDerivedMetadataColumn(col)}
              key={col}
              onChangeValue={onChangeMetadataValue}
              sourceOptions={sourceOptionsByColumn[col] ?? []}
              value={mergedMetadataValues[col] ?? ''}
            />
          ))}
        </Box>
      </Paper>
    </Box>
  );
};
