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
import type { Browser } from 'igv';

import type { AlignmentResult } from '../../../models/pipeline.models';

export type IgvAlignmentViewProps = {
  alignmentResult: AlignmentResult;
};

export const IgvAlignmentView = ({ alignmentResult }: IgvAlignmentViewProps) => {
  const containerRef = useRef<HTMLDivElement>(null);
  const [initializationError, setInitializationError] = useState<null | string>(null);

  useEffect(() => {
    const container = containerRef.current;
    if (!container) {
      return;
    }

    let browser: Browser | null = null;
    let isDisposed = false;
    setInitializationError(null);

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
          name: 'Aligned Selected Records (BAM)',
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
    }).catch((err: unknown) => {
      if (isDisposed) {
        return;
      }
      console.error('[IgvAlignmentView] Failed to initialize IGV.js browser:', err);
      setInitializationError(err instanceof Error ? err.message : 'Failed to initialize the IGV.js alignment view.');
    });

    return () => {
      isDisposed = true;
      if (browser) {
        igv.removeBrowser(browser);
      }
    };
  }, [alignmentResult]);

  return (
    <Paper
      sx={{ borderRadius: 2, overflow: 'hidden', p: 2 }}
      variant={'outlined'}
    >
      <Box sx={{ alignItems: 'center', display: 'flex', justifyContent: 'space-between', mb: 1.5 }}>
        <Typography
          sx={{ fontWeight: 700 }}
          variant={'subtitle1'}
        >
          {'IGV.js Alignment View'}
        </Typography>
        <Typography
          color={'text.secondary'}
          variant={'caption'}
        >
          {`Reference: ${alignmentResult.referenceId} | Track: ${alignmentResult.selectedIds.length} aligned BAM records (${alignmentResult.preset})`}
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
        sx={{ minHeight: 380, width: '100%' }}
      />
    </Paper>
  );
};
