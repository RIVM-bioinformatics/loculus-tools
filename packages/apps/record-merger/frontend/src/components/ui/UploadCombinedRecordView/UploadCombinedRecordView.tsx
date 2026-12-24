import {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  useSyncExternalStore,
} from 'react';
import {
  Alert,
  Box,
  Button,
  Chip,
  CircularProgress,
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
  Typography,
} from '@mui/material';
import type { SelectChangeEvent } from '@mui/material';
import ArrowBackIcon from '@mui/icons-material/ArrowBack';
import CloudUploadOutlinedIcon from '@mui/icons-material/CloudUploadOutlined';
import FileDownloadOutlinedIcon from '@mui/icons-material/FileDownloadOutlined';
import { container } from 'tsyringe';
import { useStore } from 'zustand';
import { LoculusService } from '@rivm-loculus-tools/common-frontend/classes/services/LoculusService';
import { UrlService } from '@rivm-loculus-tools/common-frontend/classes/services/UrlService';
import type { UrlParams } from '@rivm-loculus-tools/common-frontend/models/url.models';
import { ExportUtil } from '@rivm-loculus-tools/common-frontend/utils/ExportUtil';
import { MetaDataUtil } from '@rivm-loculus-tools/common-frontend/utils/MetaDataUtil';

import type { ConsensusResult } from '../../../models/pipeline.models';
import { recordMergerStore } from '../../../stores/recordMergerStore';
import {
  buildMergedSubmissionPayload,
  computeSourceOptionsByColumn,
  getMetadataColumns,
  isReadOnlyMetadataColumn,
} from '../../../utils/MetadataMergeUtil';

import { CombinedMetadataField } from './CombinedMetadataField';

export type UploadCombinedRecordViewProps = {
  consensusResult: ConsensusResult;
};

const EMPTY_URL_PARAMS: UrlParams = {};

const sanitizeTsvCell = (value: string): string => value.replace(/[\t\r\n]+/g, ' ').trim();

export const UploadCombinedRecordView = ({ consensusResult }: UploadCombinedRecordViewProps) => {
  const loculusService = useMemo(() => container.resolve(LoculusService), []);
  const urlService = useMemo(() => container.resolve(UrlService), []);

  const isAuthenticated = useSyncExternalStore(
    useCallback((onStoreChange) => loculusService.subscribe(onStoreChange), [loculusService]),
    useCallback(() => loculusService.data.authenticated, [loculusService]),
    () => false,
  );

  const urlData = useSyncExternalStore<UrlParams>(
    useCallback((onStoreChange) => urlService.subscribe(onStoreChange), [urlService]),
    useCallback(() => urlService.data, [urlService]),
    () => EMPTY_URL_PARAMS,
  );

  const returnUrl = urlData.returnUrl;
  const sourceOrganism = urlData.sourceOrganism ?? urlData.organism;
  const targetOrganisms = useMemo(() => {
    if (urlData.targetOrganisms && urlData.targetOrganisms.length > 0) {
      return urlData.targetOrganisms;
    }
    return sourceOrganism ? [sourceOrganism] : [];
  }, [sourceOrganism, urlData.targetOrganisms]);

  const parsedMetadata = useStore(recordMergerStore, (state) => state.parsedMetadata);
  const matchKeyField = useStore(recordMergerStore, (state) => state.matchKeyField);
  const combinedRecordId = useStore(recordMergerStore, (state) => state.combinedRecordId);
  const metadataValues = useStore(recordMergerStore, (state) => state.mergedMetadataValues);
  const setActiveStep = useStore(recordMergerStore, (state) => state.setActiveStep);
  const setMergedMetadataValue = useStore(recordMergerStore, (state) => state.setMergedMetadataValue);
  const resetMergedMetadata = useStore(recordMergerStore, (state) => state.resetMergedMetadata);

  const columns = useMemo(
    () => getMetadataColumns(parsedMetadata),
    [parsedMetadata],
  );

  const sourceValuesByColumn = useMemo(() => {
    const options = computeSourceOptionsByColumn(columns, consensusResult.selectedIds, parsedMetadata, matchKeyField);
    const map: Record<string, string[]> = {};
    for (const col of columns) {
      map[col] = (options[col] ?? []).map((opt) => opt.value);
    }
    return map;
  }, [columns, consensusResult.selectedIds, matchKeyField, parsedMetadata]);

  const [dataUseTermsType, setDataUseTermsType] = useState<'OPEN' | 'RESTRICTED'>('OPEN');
  const [selectedTargetOrganism, setSelectedTargetOrganism] = useState(() => targetOrganisms[0] ?? '');
  const [isUploading, setIsUploading] = useState(false);
  const [didUpload, setDidUpload] = useState(false);
  const [uploadError, setUploadError] = useState<null | string>(null);
  const abortControllerRef = useRef<AbortController | null>(null);

  useEffect(() => {
    if (!combinedRecordId && Object.keys(metadataValues).length === 0) {
      resetMergedMetadata(consensusResult.selectedIds);
    }
  }, [combinedRecordId, consensusResult.selectedIds, metadataValues, resetMergedMetadata]);

  useEffect(() => {
    setDidUpload(false);
    setUploadError(null);
  }, [consensusResult]);

  useEffect(() => {
    if (!targetOrganisms.includes(selectedTargetOrganism)) {
      setSelectedTargetOrganism(targetOrganisms[0] ?? '');
    }
  }, [selectedTargetOrganism, targetOrganisms]);

  useEffect(() => () => {
    abortControllerRef.current?.abort();
  }, []);

  const submissionPayload = useMemo(
    () => buildMergedSubmissionPayload({
      columns,
      mergedValues: metadataValues,
      sequence: consensusResult.consensusSequence,
      sourceIds: consensusResult.selectedSubmissionIds,
    }),
    [columns, consensusResult.consensusSequence, consensusResult.selectedSubmissionIds, metadataValues],
  );
  const {
    fasta: combinedFasta,
    metadataTsv: combinedMetadataTsv,
    submissionId,
  } = submissionPayload;

  const resolvedGroupId = useMemo(() => {
    const explicitGroupId = metadataValues.groupId?.trim();
    if (explicitGroupId) {
      return explicitGroupId;
    }
    return parsedMetadata ? MetaDataUtil.getGroupId(parsedMetadata) : '';
  }, [metadataValues.groupId, parsedMetadata]);

  const onChangeDataUseTermsType = useCallback((event: SelectChangeEvent) => {
    setDataUseTermsType(event.target.value === 'RESTRICTED' ? 'RESTRICTED' : 'OPEN');
  }, []);

  const onChangeTargetOrganism = useCallback((event: SelectChangeEvent) => {
    setSelectedTargetOrganism(event.target.value);
    setDidUpload(false);
  }, []);

  const onChangeMetadataValue = useCallback((column: string, value: string) => {
    setMergedMetadataValue(column, value);
  }, [setMergedMetadataValue]);

  const onClickBackToReview = useCallback(() => {
    setActiveStep('REVIEW_MERGE');
  }, [setActiveStep]);

  const onClickDownloadFasta = useCallback(() => {
    ExportUtil.downloadFastaFile(combinedFasta, `${submissionId}.fasta`);
  }, [combinedFasta, submissionId]);

  const onClickDownloadTsv = useCallback(() => {
    ExportUtil.downloadTsvFile(combinedMetadataTsv, `${submissionId}_metadata.tsv`);
  }, [combinedMetadataTsv, submissionId]);

  const onClickCloseTab = useCallback(() => {
    window.close();
  }, []);

  const onClickCancelUpload = useCallback(() => {
    abortControllerRef.current?.abort();
    abortControllerRef.current = null;
    setIsUploading(false);
  }, []);

  const onClickUploadToLoculus = useCallback(async () => {
    if (!returnUrl || !selectedTargetOrganism || !isAuthenticated) {
      return;
    }

    setUploadError(null);
    setDidUpload(false);
    setIsUploading(true);
    const abortController = new AbortController();
    abortControllerRef.current = abortController;

    try {
      await loculusService.submitCombinedSequence({
        abortController,
        dataUseTermsType,
        fasta: combinedFasta,
        groupId: resolvedGroupId || undefined,
        metadataTsv: combinedMetadataTsv,
        organism: selectedTargetOrganism,
        returnUrl,
      });
      setDidUpload(true);
    } catch (error: unknown) {
      if (!abortController.signal.aborted) {
        setUploadError(error instanceof Error ? error.message : 'Failed to upload combined record to Loculus.');
      }
    } finally {
      if (!abortController.signal.aborted) {
        abortControllerRef.current = null;
        setIsUploading(false);
      }
    }
  }, [
    combinedFasta,
    combinedMetadataTsv,
    dataUseTermsType,
    isAuthenticated,
    loculusService,
    resolvedGroupId,
    returnUrl,
    selectedTargetOrganism,
  ]);

  const hasSubmissionConfiguration = Boolean(returnUrl && selectedTargetOrganism);
  const canUploadToLoculus =
    isAuthenticated &&
    hasSubmissionConfiguration &&
    !isUploading &&
    !didUpload &&
    Boolean(submissionId) &&
    Boolean(resolvedGroupId);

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
      {/* Top Action & Upload Bar */}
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
            onClick={onClickBackToReview}
            size={'small'}
            startIcon={<ArrowBackIcon />}
            variant={'outlined'}
          >
            {'Back to Metadata Review'}
          </Button>
          <Chip
            color={'primary'}
            label={`1 Combined Record (${consensusResult.consensusSequence.length.toLocaleString()} bp)`}
            size={'small'}
          />
          <Chip
            label={`From ${consensusResult.selectedIds.length} source records`}
            size={'small'}
            variant={'outlined'}
          />
          {sourceOrganism && (
            <Chip
              label={`Source: ${sourceOrganism}`}
              size={'small'}
              variant={'outlined'}
            />
          )}
          {hasSubmissionConfiguration && (
            <Chip
              color={'info'}
              label={`Target: ${selectedTargetOrganism} (${returnUrl})`}
              size={'small'}
              variant={'outlined'}
            />
          )}
        </Box>
        <Box sx={{ alignItems: 'center', display: 'flex', flexWrap: 'wrap', gap: 1 }}>
          <Button
            onClick={onClickDownloadFasta}
            size={'small'}
            startIcon={<FileDownloadOutlinedIcon />}
            variant={'outlined'}
          >
            {'Download FASTA'}
          </Button>
          <Button
            onClick={onClickDownloadTsv}
            size={'small'}
            startIcon={<FileDownloadOutlinedIcon />}
            variant={'outlined'}
          >
            {'Download Metadata TSV'}
          </Button>
          {isUploading && (
            <Button
              onClick={onClickCancelUpload}
              size={'small'}
              variant={'outlined'}
            >
              {'Cancel Upload'}
            </Button>
          )}
          {didUpload ? (
            <Button
              color={'success'}
              onClick={onClickCloseTab}
              size={'small'}
              variant={'contained'}
            >
              {'Close Tab'}
            </Button>
          ) : (
            <Button
              color={'primary'}
              disabled={!canUploadToLoculus}
              onClick={onClickUploadToLoculus}
              size={'small'}
              startIcon={isUploading ? (
                <CircularProgress
                  color={'inherit'}
                  size={16}
                />
              ) : <CloudUploadOutlinedIcon />}
              variant={'contained'}
            >
              {isUploading ? 'Uploading...' : 'Upload Combined Record to Loculus'}
            </Button>
          )}
        </Box>
      </Paper>
      {!hasSubmissionConfiguration && (
        <Alert severity={'info'}>
          {'No Loculus return-url and target organism were provided in the URL. Direct Loculus submission is disabled, but you can edit and download the combined FASTA and metadata TSV files below.'}
        </Alert>
      )}
      {hasSubmissionConfiguration && !isAuthenticated && (
        <Alert severity={'warning'}>
          {'You are not authenticated with Loculus (Keycloak). Log in through Loculus to enable direct upload, or download the combined FASTA and metadata TSV files locally.'}
        </Alert>
      )}
      {hasSubmissionConfiguration && !resolvedGroupId && (
        <Alert severity={'warning'}>
          {'A groupId is required for Loculus submission. The source records did not provide one shared groupId; direct upload is disabled until valid metadata is supplied by Loculus.'}
        </Alert>
      )}
      {uploadError && (
        <Alert severity={'error'}>
          {uploadError}
        </Alert>
      )}
      {didUpload && (
        <Alert severity={'success'}>
          {`The combined consensus sequence and metadata have been submitted to ${selectedTargetOrganism}. You can close this tab.`}
        </Alert>
      )}
      {/* Metadata Editor & Payload Preview */}
      <Box sx={{ display: 'grid', gap: 2, gridTemplateColumns: { lg: '1fr 1.1fr', xs: '1fr' } }}>
        <Paper
          sx={{ borderRadius: 2, display: 'flex', flexDirection: 'column', gap: 2, p: 2 }}
          variant={'outlined'}
        >
          <Box>
            <Typography
              sx={{ fontWeight: 700 }}
              variant={'subtitle1'}
            >
              {'Combined Record Identity & Metadata'}
            </Typography>
            <Typography
              color={'text.secondary'}
              variant={'caption'}
            >
              {'Review or edit the combined sequence ID and metadata fields. Shared values across selected source records are pre-filled.'}
            </Typography>
          </Box>
          <Box sx={{ display: 'grid', gap: 1.5, gridTemplateColumns: { md: '1fr 220px 180px', xs: '1fr' } }}>
            <TextField
              fullWidth
              helperText={'Derived from the selected source IDs and used identically in the FASTA header and metadata TSV'}
              label={'Combined Sequence ID'}
              size={'small'}
              slotProps={{ input: { readOnly: true } }}
              value={submissionId}
            />
            <FormControl
              disabled={targetOrganisms.length === 0 || isUploading}
              size={'small'}
            >
              <InputLabel id={'target-organism-label'}>
                {'Target Organism'}
              </InputLabel>
              <Select
                label={'Target Organism'}
                labelId={'target-organism-label'}
                onChange={onChangeTargetOrganism}
                value={selectedTargetOrganism}
              >
                {targetOrganisms.map((targetOrganism) => (
                  <MenuItem
                    key={targetOrganism}
                    value={targetOrganism}
                  >
                    {targetOrganism}
                  </MenuItem>
                ))}
              </Select>
            </FormControl>
            <FormControl size={'small'}>
              <InputLabel id={'data-use-terms-label'}>
                {'Data Use Terms'}
              </InputLabel>
              <Select
                label={'Data Use Terms'}
                labelId={'data-use-terms-label'}
                onChange={onChangeDataUseTermsType}
                value={dataUseTermsType}
              >
                <MenuItem value={'OPEN'}>
                  {'OPEN'}
                </MenuItem>
                <MenuItem value={'RESTRICTED'}>
                  {'RESTRICTED'}
                </MenuItem>
              </Select>
            </FormControl>
          </Box>
          <Box sx={{ display: 'grid', gap: 1.5, gridTemplateColumns: { sm: '1fr 1fr', xs: '1fr' } }}>
            {columns.map((col) => (
              <CombinedMetadataField
                column={col}
                key={col}
                onChangeValue={onChangeMetadataValue}
                readOnly={isReadOnlyMetadataColumn(col)}
                sourceValues={sourceValuesByColumn[col] ?? []}
                value={metadataValues[col] ?? ''}
              />
            ))}
          </Box>
        </Paper>
        <Paper
          sx={{ borderRadius: 2, display: 'flex', flexDirection: 'column', gap: 2, overflow: 'hidden', p: 2 }}
          variant={'outlined'}
        >
          <Typography
            sx={{ fontWeight: 700 }}
            variant={'subtitle1'}
          >
            {'Submission Payload Preview'}
          </Typography>
          <Box sx={{ display: 'flex', flexDirection: 'column', gap: 1 }}>
            <Typography
              sx={{ fontWeight: 600 }}
              variant={'caption'}
            >
              {'metadata.tsv (1 row)'}
            </Typography>
            <TableContainer
              component={Paper}
              sx={{ overflowX: 'auto' }}
              variant={'outlined'}
            >
              <Table size={'small'}>
                <TableHead>
                  <TableRow>
                    {columns.map((col) => (
                      <TableCell
                        key={col}
                        sx={{ fontWeight: 700, whiteSpace: 'nowrap' }}
                      >
                        {col}
                      </TableCell>
                    ))}
                  </TableRow>
                </TableHead>
                <TableBody>
                  <TableRow>
                    {columns.map((col) => (
                      <TableCell
                        key={col}
                        sx={{ whiteSpace: 'nowrap' }}
                      >
                        {sanitizeTsvCell(metadataValues[col] ?? '') || '—'}
                      </TableCell>
                    ))}
                  </TableRow>
                </TableBody>
              </Table>
            </TableContainer>
          </Box>
          <Box sx={{ display: 'flex', flex: 1, flexDirection: 'column', gap: 1 }}>
            <Typography
              sx={{ fontWeight: 600 }}
              variant={'caption'}
            >
              {'sequences.fasta'}
            </Typography>
            <Box
              component={'pre'}
              sx={{
                backgroundColor: 'action.hover',
                border: '1px solid',
                borderColor: 'divider',
                borderRadius: 1,
                flex: 1,
                fontFamily: 'monospace',
                fontSize: '0.75rem',
                m: 0,
                maxHeight: 260,
                minHeight: 160,
                overflow: 'auto',
                p: 1.5,
                whiteSpace: 'pre-wrap',
                wordBreak: 'break-all',
              }}
            >
              {combinedFasta}
            </Box>
          </Box>
        </Paper>
      </Box>
    </Box>
  );
};
