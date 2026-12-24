import {
  useCallback,
  useMemo,
} from 'react';
import {
  Alert,
  Box,
  Button,
  Chip,
  Paper,
  Table,
  TableBody,
  TableCell,
  TableContainer,
  TableHead,
  TableRow,
  Typography,
} from '@mui/material';
import ArrowBackIcon from '@mui/icons-material/ArrowBack';
import ArrowForwardIcon from '@mui/icons-material/ArrowForward';
import FileDownloadOutlinedIcon from '@mui/icons-material/FileDownloadOutlined';
import { useStore } from 'zustand';
import { ExportUtil } from '@rivm-loculus-tools/common-frontend/utils/ExportUtil';
import { MetaDataUtil } from '@rivm-loculus-tools/common-frontend/utils/MetaDataUtil';

import type {
  AlignmentResult,
  ConsensusResult,
} from '../../../models/pipeline.models';
import { recordMergerStore } from '../../../stores/recordMergerStore';

export type MergeReviewViewProps = {
  alignmentResult: AlignmentResult;
  consensusResult: ConsensusResult;
};

export const MergeReviewView = ({ alignmentResult, consensusResult }: MergeReviewViewProps) => {
  const parsedFasta = useStore(recordMergerStore, (state) => state.parsedFasta);
  const parsedMetadata = useStore(recordMergerStore, (state) => state.parsedMetadata);
  const matchKeyField = useStore(recordMergerStore, (state) => state.matchKeyField);
  const setActiveStep = useStore(recordMergerStore, (state) => state.setActiveStep);

  const sequenceMap = useMemo(() => {
    const map = new Map<string, number>();
    for (const seq of parsedFasta?.sequences ?? []) {
      map.set(seq.id, seq.length);
    }
    return map;
  }, [parsedFasta]);

  const metadataColumns = useMemo(
    () => parsedMetadata?.columns ?? [],
    [parsedMetadata],
  );

  const differingColumns = useMemo(() => {
    const differing = new Set<string>();
    for (const col of metadataColumns) {
      const uniqueValues = new Set<string>();
      for (const id of consensusResult.selectedIds) {
        const metaRec = MetaDataUtil.getRecordForSample(parsedMetadata, id, matchKeyField);
        const value = metaRec?.[col]?.trim();
        if (value) {
          uniqueValues.add(value);
        }
      }
      if (uniqueValues.size > 1) {
        differing.add(col);
      }
    }
    return differing;
  }, [consensusResult.selectedIds, matchKeyField, metadataColumns, parsedMetadata]);

  const onClickBackToAlignment = useCallback(() => {
    setActiveStep('INSPECT_ALIGNMENT');
  }, [setActiveStep]);

  const onClickDownloadConsensus = useCallback(() => {
    ExportUtil.downloadFastaFile(consensusResult.consensusFasta, 'merged_consensus.fasta');
  }, [consensusResult.consensusFasta]);

  const onClickProceedToUpload = useCallback(() => {
    setActiveStep('UPLOAD_COMBINED');
  }, [setActiveStep]);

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
          {metadataColumns.length > 0 && (
            <Chip
              color={differingColumns.size > 0 ? 'warning' : 'success'}
              label={differingColumns.size > 0
                ? `${differingColumns.size} of ${metadataColumns.length} metadata fields differ`
                : `All ${metadataColumns.length} metadata fields consistent`}
              size={'small'}
              variant={'outlined'}
            />
          )}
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
            endIcon={<ArrowForwardIcon />}
            onClick={onClickProceedToUpload}
            size={'small'}
            variant={'contained'}
          >
            {'Next: Upload Combined Record'}
          </Button>
        </Box>
      </Paper>
      {metadataColumns.length === 0 && (
        <Alert severity={'info'}>
          {'No metadata TSV was loaded. You can still review the source record IDs below and fill in combined metadata fields in the next step.'}
        </Alert>
      )}
      {/* Full-Width Source Records Metadata Review */}
      <Paper
        sx={{ borderRadius: 2, display: 'flex', flex: 1, flexDirection: 'column', gap: 1.5, minHeight: 0, overflow: 'hidden', p: 2 }}
        variant={'outlined'}
      >
        <Box sx={{ alignItems: 'center', display: 'flex', flexWrap: 'wrap', gap: 1, justifyContent: 'space-between' }}>
          <Typography
            sx={{ fontWeight: 700 }}
            variant={'subtitle1'}
          >
            {'Source Records Metadata Review'}
          </Typography>
          <Typography
            color={'text.secondary'}
            variant={'caption'}
          >
            {'Shared metadata values across selected source records will be pre-filled in the upload step; differing fields are highlighted for resolution.'}
          </Typography>
        </Box>
        <TableContainer sx={{ flex: 1, overflow: 'auto' }}>
          <Table
            size={'small'}
            stickyHeader
          >
            <TableHead>
              <TableRow>
                <TableCell sx={{ fontWeight: 700, whiteSpace: 'nowrap' }}>
                  {'Sequence ID'}
                </TableCell>
                <TableCell
                  align={'right'}
                  sx={{ fontWeight: 700, whiteSpace: 'nowrap' }}
                >
                  {'Length (bp)'}
                </TableCell>
                {metadataColumns.map((col) => {
                  const hasDiff = differingColumns.has(col);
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
                            color={'warning'}
                            label={'Differs'}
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
              {consensusResult.selectedIds.map((id) => {
                const metaRec = MetaDataUtil.getRecordForSample(parsedMetadata, id, matchKeyField);
                const seqLength = sequenceMap.get(id);
                return (
                  <TableRow
                    hover
                    key={id}
                  >
                    <TableCell>
                      <Typography
                        sx={{ fontFamily: 'monospace', fontWeight: 600, whiteSpace: 'nowrap' }}
                        variant={'body2'}
                      >
                        {id}
                      </Typography>
                    </TableCell>
                    <TableCell align={'right'}>
                      <Typography
                        sx={{ fontFamily: 'monospace', whiteSpace: 'nowrap' }}
                        variant={'body2'}
                      >
                        {seqLength !== undefined ? seqLength.toLocaleString() : '—'}
                      </Typography>
                    </TableCell>
                    {metadataColumns.map((col) => (
                      <TableCell
                        key={col}
                        sx={differingColumns.has(col) ? { backgroundColor: 'action.hover' } : undefined}
                      >
                        <Typography
                          noWrap
                          sx={{ maxWidth: 220 }}
                          variant={'body2'}
                        >
                          {metaRec?.[col] || '—'}
                        </Typography>
                      </TableCell>
                    ))}
                  </TableRow>
                );
              })}
            </TableBody>
          </Table>
        </TableContainer>
      </Paper>
    </Box>
  );
};
