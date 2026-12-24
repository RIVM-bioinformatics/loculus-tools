import {
  useEffect,
  useRef,
  useState,
} from 'react';
import {
  Alert,
  Box,
  Paper,
  Typography,
} from '@mui/material';
import igv from 'igv';
import type {
  Browser,
  Tracks,
} from 'igv';

import type {
  AlignmentResult,
  ConsensusResult,
  GenomeLocus,
} from '../../../models/pipeline.models';

export type IgvAlignmentViewProps = {
  alignmentResult: AlignmentResult;
  consensusResult?: ConsensusResult | null;
  onBrowserReady?: (browser: Browser | null) => void;
  onLocusChange?: (locus: GenomeLocus) => void;
};

type IgvReferenceFrame = {
  chr?: string;
  end?: number;
  start?: number;
};

const ALIGNMENTS_TRACK_NAME = 'Aligned Selected Records (BAM)';
const CONSENSUS_TRACK_NAME = 'Called Consensus';

export const IgvAlignmentView = ({
  alignmentResult,
  consensusResult = null,
  onBrowserReady,
  onLocusChange,
}: IgvAlignmentViewProps) => {
  const containerRef = useRef<HTMLDivElement>(null);
  const browserRef = useRef<Browser | null>(null);
  const consensusTrackRef = useRef<null | Tracks.Track>(null);
  const lastEmittedLocusRef = useRef<GenomeLocus | null>(null);
  const onBrowserReadyRef = useRef(onBrowserReady);
  const onLocusChangeRef = useRef(onLocusChange);

  const [browserReadyVersion, setBrowserReadyVersion] = useState(0);
  const [initializationError, setInitializationError] = useState<null | string>(null);

  useEffect(() => {
    onBrowserReadyRef.current = onBrowserReady;
  }, [onBrowserReady]);

  useEffect(() => {
    onLocusChangeRef.current = onLocusChange;
  }, [onLocusChange]);

  useEffect(() => {
    const container = containerRef.current;
    if (!container) {
      return;
    }

    let browser: Browser | null = null;
    let isDisposed = false;
    consensusTrackRef.current = null;
    lastEmittedLocusRef.current = null;
    setInitializationError(null);

    const emitLocus = (nextLocus: GenomeLocus) => {
      const prev = lastEmittedLocusRef.current;
      if (
        prev?.chr === nextLocus.chr &&
        prev.start === nextLocus.start &&
        prev.end === nextLocus.end
      ) {
        return;
      }
      lastEmittedLocusRef.current = nextLocus;
      onLocusChangeRef.current?.(nextLocus);
    };

    void igv.createBrowser(container, {
      locus: `${alignmentResult.referenceId}:1-${alignmentResult.referenceLength}`,
      reference: {
        fastaURL: alignmentResult.referenceFastaBlobUrl,
        id: alignmentResult.referenceId,
        indexURL: alignmentResult.referenceFaiBlobUrl,
        name: alignmentResult.referenceId,
      },
      showNavigation: true,
      tracks: [
        {
          format: 'bam',
          indexURL: alignmentResult.baiBlobUrl,
          name: ALIGNMENTS_TRACK_NAME,
          order: 1,
          type: 'alignment',
          url: alignmentResult.bamBlobUrl,
        },
      ],
    }).then((createdBrowser) => {
      if (isDisposed) {
        igv.removeBrowser(createdBrowser);
        return;
      }

      browser = createdBrowser;
      browserRef.current = createdBrowser;
      onBrowserReadyRef.current?.(createdBrowser);

      emitLocus({
        chr: alignmentResult.referenceId,
        end: alignmentResult.referenceLength,
        start: 1,
      });

      createdBrowser.on('locuschange', (referenceFrameList: unknown) => {
        if (isDisposed || !Array.isArray(referenceFrameList) || referenceFrameList.length === 0) {
          return;
        }
        const frame = referenceFrameList[0] as IgvReferenceFrame;
        if (typeof frame.start !== 'number' || typeof frame.end !== 'number') {
          return;
        }
        const start = Math.min(alignmentResult.referenceLength, Math.max(1, Math.floor(frame.start) + 1));
        const end = Math.min(alignmentResult.referenceLength, Math.max(start, Math.ceil(frame.end)));
        emitLocus({
          chr: frame.chr || alignmentResult.referenceId,
          end,
          start,
        });
      });

      setBrowserReadyVersion((version) => version + 1);
    }).catch((err: unknown) => {
      if (isDisposed) {
        return;
      }
      console.error('[IgvAlignmentView] Failed to initialize IGV.js browser:', err);
      setInitializationError(err instanceof Error ? err.message : 'Failed to initialize the IGV.js alignment view.');
    });

    return () => {
      isDisposed = true;
      consensusTrackRef.current = null;
      browserRef.current = null;
      onBrowserReadyRef.current?.(null);
      if (browser) {
        igv.removeBrowser(browser);
      }
    };
  }, [alignmentResult]);

  useEffect(() => {
    const browser = browserRef.current;
    if (!browser || browserReadyVersion === 0) {
      return;
    }

    let isDisposed = false;

    const removeExistingConsensusTrack = () => {
      if (consensusTrackRef.current) {
        try {
          browser.removeTrack(consensusTrackRef.current);
        } catch {
          // Track may already have been removed by the user in IGV
        }
        consensusTrackRef.current = null;
      }
      try {
        browser.removeTrackByName(CONSENSUS_TRACK_NAME);
      } catch {
        // Ignore if track is not present
      }
    };

    removeExistingConsensusTrack();

    if (!consensusResult?.consensusBamBlobUrl || !consensusResult?.consensusBaiBlobUrl) {
      return;
    }

    void browser.loadTrack({
      alignmentRowHeight: 20,
      color: '#b0bec5',
      format: 'bam',
      height: 52,
      indexURL: consensusResult.consensusBaiBlobUrl,
      name: CONSENSUS_TRACK_NAME,
      order: 2,
      showCoverage: false,
      showInsertionText: true,
      showMismatches: true,
      type: 'alignment',
      url: consensusResult.consensusBamBlobUrl,
    }).then((loadedTrack) => {
      if (isDisposed) {
        try {
          browser.removeTrack(loadedTrack);
        } catch {
          // Browser may already be disposed
        }
        return;
      }
      consensusTrackRef.current = loadedTrack;
    }).catch((err: unknown) => {
      if (!isDisposed) {
        console.warn('[IgvAlignmentView] Failed to load called consensus track in IGV.js:', err);
      }
    });

    return () => {
      isDisposed = true;
    };
  }, [browserReadyVersion, consensusResult]);

  const hasConsensusTrack = Boolean(consensusResult?.consensusBamBlobUrl && consensusResult?.consensusBaiBlobUrl);

  return (
    <Paper
      sx={{ borderRadius: 2, overflow: 'hidden', p: 2 }}
      variant={'outlined'}
    >
      <Box sx={{ alignItems: 'center', display: 'flex', flexWrap: 'wrap', gap: 1, justifyContent: 'space-between', mb: 1.5 }}>
        <Typography
          sx={{ fontWeight: 700 }}
          variant={'subtitle1'}
        >
          {'IGV.js Alignment & Consensus View'}
        </Typography>
        <Typography
          color={'text.secondary'}
          variant={'caption'}
        >
          {`Reference: ${alignmentResult.referenceId} | Tracks: ${alignmentResult.selectedIds.length} aligned BAM records (${alignmentResult.preset})${hasConsensusTrack ? ' + Called Consensus' : ''}`}
        </Typography>
      </Box>
      {initializationError && (
        <Alert
          severity={'error'}
          sx={{ mb: 1.5 }}
        >
          {initializationError}
        </Alert>
      )}
      <Box
        ref={containerRef}
        sx={{ minHeight: 420, width: '100%' }}
      />
    </Paper>
  );
};
