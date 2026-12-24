import {
  useCallback,
  useEffect,
  useRef,
  useState,
} from 'react';
import {
  Alert,
  Box,
  Button,
  Chip,
  CircularProgress,
  Paper,
  Typography,
} from '@mui/material';
import ArrowBackIcon from '@mui/icons-material/ArrowBack';
import ArrowForwardIcon from '@mui/icons-material/ArrowForward';
import FileDownloadOutlinedIcon from '@mui/icons-material/FileDownloadOutlined';
import MergeTypeIcon from '@mui/icons-material/MergeType';
import RefreshIcon from '@mui/icons-material/Refresh';
import type { Browser } from 'igv';
import { useStore } from 'zustand';
import { DownloadUtil } from '@gen-epix/ui-core/utils/DownloadUtil';
import { ExportUtil } from '@rivm-loculus-tools/common-frontend/utils/ExportUtil';

import type {
  AlignmentResult,
  GenomeLocus,
} from '../../../models/pipeline.models';
import { PIPELINE_STATUS } from '../../../models/pipeline.models';
import { recordMergerStore } from '../../../stores/recordMergerStore';
import { ConsensusSequenceView } from '../ConsensusSequenceView';
import { IgvAlignmentView } from '../IgvAlignmentView';
import { PipelineParameterFields } from '../PipelineParameterFields';

export type AlignmentInspectViewProps = {
  alignmentResult: AlignmentResult;
};

export const AlignmentInspectView = ({ alignmentResult }: AlignmentInspectViewProps) => {
  const consensusResult = useStore(recordMergerStore, (state) => state.consensusResult);
  const pipelineStatus = useStore(recordMergerStore, (state) => state.pipelineStatus);
  const pipelineError = useStore(recordMergerStore, (state) => state.pipelineError);
  const setActiveStep = useStore(recordMergerStore, (state) => state.setActiveStep);
  const runAlignment = useStore(recordMergerStore, (state) => state.runAlignment);
  const runConsensus = useStore(recordMergerStore, (state) => state.runConsensus);

  const igvBrowserRef = useRef<Browser | null>(null);
  const [visibleLocus, setVisibleLocus] = useState<GenomeLocus>(() => ({
    chr: alignmentResult.referenceId,
    end: alignmentResult.referenceLength,
    start: 1,
  }));

  useEffect(() => {
    setVisibleLocus({
      chr: alignmentResult.referenceId,
      end: alignmentResult.referenceLength,
      start: 1,
    });
  }, [alignmentResult.referenceId, alignmentResult.referenceLength]);

  const isRunning =
    pipelineStatus === PIPELINE_STATUS.ALIGNING ||
    pipelineStatus === PIPELINE_STATUS.SORTING_INDEXING ||
    pipelineStatus === PIPELINE_STATUS.CALLING_CONSENSUS;

  const onBrowserReady = useCallback((browser: Browser | null) => {
    igvBrowserRef.current = browser;
  }, []);

  const onLocusChange = useCallback((locus: GenomeLocus) => {
    setVisibleLocus(locus);
  }, []);

  const onNavigateLocus = useCallback((locus: GenomeLocus) => {
    igvBrowserRef.current?.search(`${locus.chr}:${locus.start}-${locus.end}`);
  }, []);

  const onResetZoom = useCallback(() => {
    igvBrowserRef.current?.search(`${alignmentResult.referenceId}:1-${alignmentResult.referenceLength}`);
  }, [alignmentResult.referenceId, alignmentResult.referenceLength]);

  const onZoomIn = useCallback(() => {
    igvBrowserRef.current?.zoomIn();
  }, []);

  const onZoomOut = useCallback(() => {
    igvBrowserRef.current?.zoomOut();
  }, []);

  const onClickBackToSelection = useCallback(() => {
    setActiveStep('SELECT_RECORDS');
  }, [setActiveStep]);

  const onClickDownloadBam = useCallback(() => {
    DownloadUtil.createDownloadUrl(alignmentResult.bamBlobUrl, 'aligned.sorted.bam');
  }, [alignmentResult.bamBlobUrl]);

  const onClickDownloadConsensus = useCallback(() => {
    if (consensusResult?.consensusFasta) {
      ExportUtil.downloadFastaFile(consensusResult.consensusFasta, 'merged_consensus.fasta');
    }
  }, [consensusResult]);

  const onClickRerunAlignment = useCallback(async () => {
    await runAlignment();
  }, [runAlignment]);

  const onClickRunConsensus = useCallback(async () => {
    await runConsensus();
  }, [runConsensus]);

  const onClickProceedToMetadataReview = useCallback(() => {
    setActiveStep('REVIEW_MERGE');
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
      {/* Top Action & Alignment/Consensus Summary Bar */}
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
            onClick={onClickBackToSelection}
            size={'small'}
            startIcon={<ArrowBackIcon />}
            variant={'outlined'}
          >
            {'Back to Selection'}
          </Button>
          <Chip
            color={'primary'}
            label={`${alignmentResult.selectedIds.length} Records Aligned`}
            size={'small'}
          />
          <Chip
            label={`Reference: ${alignmentResult.referenceId} (${alignmentResult.referenceLength.toLocaleString()} bp)`}
            size={'small'}
            variant={'outlined'}
          />
          <Chip
            label={`Preset: ${alignmentResult.preset}`}
            size={'small'}
            variant={'outlined'}
          />
          {consensusResult && (
            <>
              <Chip
                color={'success'}
                label={`Consensus: ${consensusResult.consensusSequence.length.toLocaleString()} bp`}
                size={'small'}
                variant={'outlined'}
              />
              <Chip
                label={`Mode: ${consensusResult.params.mode} (-d ${consensusResult.params.minDepth}${consensusResult.params.callAmbiguous ? ', IUPAC' : ''})`}
                size={'small'}
                variant={'outlined'}
              />
            </>
          )}
        </Box>
        <Box sx={{ alignItems: 'center', display: 'flex', flexWrap: 'wrap', gap: 1 }}>
          <Button
            onClick={onClickDownloadBam}
            size={'small'}
            startIcon={<FileDownloadOutlinedIcon />}
            variant={'outlined'}
          >
            {'Download BAM'}
          </Button>
          <Button
            disabled={!consensusResult}
            onClick={onClickDownloadConsensus}
            size={'small'}
            startIcon={<FileDownloadOutlinedIcon />}
            variant={'outlined'}
          >
            {'Download Consensus'}
          </Button>
          <Button
            disabled={isRunning}
            onClick={onClickRerunAlignment}
            size={'small'}
            startIcon={<RefreshIcon />}
            variant={'outlined'}
          >
            {'Re-run Alignment'}
          </Button>
          <Button
            disabled={isRunning}
            onClick={onClickRunConsensus}
            size={'small'}
            startIcon={isRunning ? (
              <CircularProgress
                color={'inherit'}
                size={16}
              />
            ) : <MergeTypeIcon />}
            variant={'outlined'}
          >
            {consensusResult ? 'Re-call Consensus' : 'Call Consensus'}
          </Button>
          <Button
            color={'primary'}
            disabled={!consensusResult || isRunning}
            endIcon={<ArrowForwardIcon />}
            onClick={onClickProceedToMetadataReview}
            size={'small'}
            variant={'contained'}
          >
            {'Next: Review Metadata'}
          </Button>
        </Box>
      </Paper>
      {pipelineStatus === PIPELINE_STATUS.ERROR && pipelineError && (
        <Alert severity={'error'}>
          {pipelineError}
        </Alert>
      )}
      {/* Alignment & Consensus Parameters Tuning Strip */}
      <Paper
        sx={{
          borderRadius: 2,
          display: 'flex',
          flexDirection: 'column',
          gap: 1.5,
          p: 2,
        }}
        variant={'outlined'}
      >
        <Box sx={{ alignItems: 'center', display: 'flex', flexWrap: 'wrap', gap: 1, justifyContent: 'space-between' }}>
          <Typography
            sx={{ fontWeight: 700 }}
            variant={'subtitle2'}
          >
            {'Alignment & Consensus Parameters'}
          </Typography>
          <Typography
            color={'text.secondary'}
            variant={'caption'}
          >
            {'Zoom or pan in IGV.js to inspect alignments and the called consensus together. Adjust parameters and re-call consensus to update in place.'}
          </Typography>
        </Box>
        <PipelineParameterFields layout={'row'} />
      </Paper>
      {/* Interactive IGV.js Alignment & Consensus Tracks */}
      <IgvAlignmentView
        alignmentResult={alignmentResult}
        consensusResult={consensusResult}
        onBrowserReady={onBrowserReady}
        onLocusChange={onLocusChange}
      />
      {/* Synchronized Called Consensus Sequence Panel */}
      {consensusResult ? (
        <ConsensusSequenceView
          alignmentResult={alignmentResult}
          consensusResult={consensusResult}
          onNavigateLocus={onNavigateLocus}
          onResetZoom={onResetZoom}
          onZoomIn={onZoomIn}
          onZoomOut={onZoomOut}
          visibleLocus={visibleLocus}
        />
      ) : (
        <Alert severity={'info'}>
          {'No consensus sequence is available yet. Adjust consensus parameters above and click "Call Consensus".'}
        </Alert>
      )}
    </Box>
  );
};
