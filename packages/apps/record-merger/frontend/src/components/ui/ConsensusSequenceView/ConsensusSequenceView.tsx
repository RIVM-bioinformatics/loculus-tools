import type {
  MouseEvent,
  WheelEvent,
} from 'react';
import {
  useCallback,
  useEffect,
  useMemo,
  useState,
} from 'react';
import {
  Box,
  Button,
  Chip,
  IconButton,
  Paper,
  ToggleButton,
  ToggleButtonGroup,
  Tooltip,
  Typography,
} from '@mui/material';
import CheckIcon from '@mui/icons-material/Check';
import ChevronLeftIcon from '@mui/icons-material/ChevronLeft';
import ChevronRightIcon from '@mui/icons-material/ChevronRight';
import ContentCopyIcon from '@mui/icons-material/ContentCopy';
import RestartAltIcon from '@mui/icons-material/RestartAlt';
import ZoomInIcon from '@mui/icons-material/ZoomIn';
import ZoomOutIcon from '@mui/icons-material/ZoomOut';

import type {
  AlignmentResult,
  ConsensusResult,
  GenomeLocus,
} from '../../../models/pipeline.models';
import {
  computeBaseCounts,
  extractConsensusForLocus,
  IUPAC_AMBIGUITY_DESCRIPTIONS,
} from '../../../utils/ConsensusCoordinateUtil';

export type ConsensusSequenceViewProps = {
  alignmentResult: AlignmentResult;
  consensusResult: ConsensusResult;
  onNavigateLocus?: (locus: GenomeLocus) => void;
  onResetZoom?: () => void;
  onZoomIn?: () => void;
  onZoomOut?: () => void;
  visibleLocus: GenomeLocus;
};

type DisplayMode = 'full' | 'synced';

const COLORED_BASE_LIMIT = 2000;
const COPIED_RESET_DELAY_MS = 1800;
const IUPAC_HIGHLIGHT_COLOR = '#8e24aa';

const NUCLEOTIDE_COLORS: Record<string, string> = {
  A: 'rgb(0, 150, 0)',
  C: 'rgb(0, 0, 200)',
  G: 'rgb(209, 113, 5)',
  N: 'rgb(110, 110, 110)',
  T: 'rgb(220, 0, 0)',
  U: 'rgb(220, 0, 0)',
};

const getBaseColor = (ch: string): string => {
  const upper = ch.toUpperCase();
  if (upper in IUPAC_AMBIGUITY_DESCRIPTIONS) {
    return IUPAC_HIGHLIGHT_COLOR;
  }
  return NUCLEOTIDE_COLORS[upper] ?? 'rgb(120, 120, 120)';
};

const getBaseTooltip = (ch: string, pos: number): string | undefined => {
  const upper = ch.toUpperCase();
  const iupacMeaning = IUPAC_AMBIGUITY_DESCRIPTIONS[upper];
  if (iupacMeaning) {
    return `Pos ${pos.toLocaleString()}: ${upper} (IUPAC: ${iupacMeaning})`;
  }
  if (ch !== upper && (upper === 'A' || upper === 'C' || upper === 'G' || upper === 'T')) {
    return `Pos ${pos.toLocaleString()}: ${ch} (Heterozygous base / deletion)`;
  }
  return undefined;
};

export const ConsensusSequenceView = ({
  alignmentResult,
  consensusResult,
  onNavigateLocus,
  onResetZoom,
  onZoomIn,
  onZoomOut,
  visibleLocus,
}: ConsensusSequenceViewProps) => {
  const [displayMode, setDisplayMode] = useState<DisplayMode>('synced');
  const [didCopy, setDidCopy] = useState(false);

  useEffect(() => {
    if (!didCopy) {
      return;
    }
    const timer = window.setTimeout(() => {
      setDidCopy(false);
    }, COPIED_RESET_DELAY_MS);
    return () => {
      window.clearTimeout(timer);
    };
  }, [didCopy]);

  const locusSlice = useMemo(
    () => extractConsensusForLocus(consensusResult, visibleLocus, alignmentResult.referenceLength),
    [alignmentResult.referenceLength, consensusResult, visibleLocus],
  );

  const isSyncedZoomed = displayMode === 'synced' && !locusSlice.isFullGenome;

  const activeSequence = displayMode === 'synced'
    ? locusSlice.bases
    : consensusResult.consensusSequence;

  const baseCounts = useMemo(
    () => computeBaseCounts(activeSequence),
    [activeSequence],
  );

  const coloredBases = useMemo(() => {
    if (displayMode !== 'synced' || locusSlice.isFullGenome || locusSlice.bases.length === 0 || locusSlice.bases.length > COLORED_BASE_LIMIT) {
      return null;
    }
    return Array.from(locusSlice.bases, (base, offset) => ({
      base,
      isIupac: base.toUpperCase() in IUPAC_AMBIGUITY_DESCRIPTIONS,
      pos: locusSlice.start + offset,
    }));
  }, [displayMode, locusSlice.bases, locusSlice.isFullGenome, locusSlice.start]);

  const panWindow = useCallback((direction: -1 | 1) => {
    if (!onNavigateLocus || locusSlice.isFullGenome) {
      return;
    }
    const windowSize = Math.max(1, locusSlice.end - locusSlice.start + 1);
    const step = Math.max(1, Math.round(windowSize * 0.25));
    const maxStart = Math.max(1, alignmentResult.referenceLength - windowSize + 1);
    const nextStart = Math.min(maxStart, Math.max(1, locusSlice.start + direction * step));
    const nextEnd = Math.min(alignmentResult.referenceLength, nextStart + windowSize - 1);
    onNavigateLocus({
      chr: visibleLocus.chr || alignmentResult.referenceId,
      end: nextEnd,
      start: nextStart,
    });
  }, [
    alignmentResult.referenceId,
    alignmentResult.referenceLength,
    locusSlice.end,
    locusSlice.isFullGenome,
    locusSlice.start,
    onNavigateLocus,
    visibleLocus.chr,
  ]);

  const onClickPanLeft = useCallback(() => {
    panWindow(-1);
  }, [panWindow]);

  const onClickPanRight = useCallback(() => {
    panWindow(1);
  }, [panWindow]);

  const onWheelSequence = useCallback((event: WheelEvent<HTMLElement>) => {
    if (displayMode !== 'synced' || locusSlice.isFullGenome || !onNavigateLocus) {
      return;
    }
    let horizontalDelta = 0;
    if (Math.abs(event.deltaX) > Math.abs(event.deltaY)) {
      horizontalDelta = event.deltaX;
    } else if (event.shiftKey) {
      horizontalDelta = event.deltaY;
    }

    if (horizontalDelta === 0) {
      return;
    }
    event.preventDefault();
    panWindow(horizontalDelta > 0 ? 1 : -1);
  }, [displayMode, locusSlice.isFullGenome, onNavigateLocus, panWindow]);

  const onChangeDisplayMode = useCallback((_event: MouseEvent<HTMLElement>, nextMode: DisplayMode | null) => {
    if (nextMode) {
      setDisplayMode(nextMode);
    }
  }, []);

  const onClickCopy = useCallback(async () => {
    const textToCopy = displayMode === 'full'
      ? consensusResult.consensusFasta
      : `>${consensusResult.consensusHeader} region=${visibleLocus.chr}:${locusSlice.start}-${locusSlice.end}\n${locusSlice.bases}\n`;
    try {
      await navigator.clipboard.writeText(textToCopy);
      setDidCopy(true);
    } catch (err: unknown) {
      console.warn('[ConsensusSequenceView] Failed to copy consensus sequence:', err);
    }
  }, [
    consensusResult.consensusFasta,
    consensusResult.consensusHeader,
    displayMode,
    locusSlice.bases,
    locusSlice.end,
    locusSlice.start,
    visibleLocus.chr,
  ]);

  const windowSpan = locusSlice.end - locusSlice.start + 1;
  const isEmptySyncedRegion = displayMode === 'synced' && locusSlice.bases.length === 0;
  const plainSequenceText = displayMode === 'full'
    ? consensusResult.consensusFasta
    : `>${consensusResult.consensusHeader}${locusSlice.isFullGenome ? '' : ` region=${visibleLocus.chr}:${locusSlice.start}-${locusSlice.end}`}\n${locusSlice.bases}`;

  return (
    <Paper
      sx={{ borderRadius: 2, display: 'flex', flexDirection: 'column', gap: 1.5, p: 2 }}
      variant={'outlined'}
    >
      <Box
        sx={{
          alignItems: { md: 'center', xs: 'flex-start' },
          display: 'flex',
          flexDirection: { md: 'row', xs: 'column' },
          gap: 1,
          justifyContent: 'space-between',
        }}
      >
        <Box sx={{ alignItems: 'center', display: 'flex', flexWrap: 'wrap', gap: 1 }}>
          <Typography
            sx={{ fontWeight: 700 }}
            variant={'subtitle1'}
          >
            {'Called Consensus Sequence'}
          </Typography>
          <Chip
            color={isSyncedZoomed ? 'primary' : 'default'}
            label={locusSlice.isFullGenome
              ? `Full Genome: ${visibleLocus.chr}:1–${alignmentResult.referenceLength.toLocaleString()} (${consensusResult.consensusSequence.length.toLocaleString()} bp)`
              : `Synced IGV Region: ${visibleLocus.chr}:${locusSlice.start.toLocaleString()}–${locusSlice.end.toLocaleString()} (${windowSpan.toLocaleString()} bp ref • ${locusSlice.bases.length.toLocaleString()} bp consensus)`}
            size={'small'}
            variant={isSyncedZoomed ? 'filled' : 'outlined'}
          />
          {isSyncedZoomed && locusSlice.insertionCount > 0 && (
            <Chip
              color={'info'}
              label={`+${locusSlice.insertionCount} ins`}
              size={'small'}
              variant={'outlined'}
            />
          )}
          {isSyncedZoomed && locusSlice.deletionCount > 0 && (
            <Chip
              color={'warning'}
              label={`-${locusSlice.deletionCount} del`}
              size={'small'}
              variant={'outlined'}
            />
          )}
        </Box>
        <Box sx={{ alignItems: 'center', display: 'flex', flexWrap: 'wrap', gap: 1 }}>
          <Box sx={{ alignItems: 'center', display: 'flex', gap: 0.25 }}>
            <Tooltip title={'Pan IGV & consensus left'}>
              <span>
                <IconButton
                  disabled={locusSlice.isFullGenome || !onNavigateLocus}
                  onClick={onClickPanLeft}
                  size={'small'}
                >
                  <ChevronLeftIcon fontSize={'small'} />
                </IconButton>
              </span>
            </Tooltip>
            <Tooltip title={'Zoom in IGV & consensus'}>
              <span>
                <IconButton
                  disabled={!onZoomIn}
                  onClick={onZoomIn}
                  size={'small'}
                >
                  <ZoomInIcon fontSize={'small'} />
                </IconButton>
              </span>
            </Tooltip>
            <Tooltip title={'Zoom out IGV & consensus'}>
              <span>
                <IconButton
                  disabled={locusSlice.isFullGenome || !onZoomOut}
                  onClick={onZoomOut}
                  size={'small'}
                >
                  <ZoomOutIcon fontSize={'small'} />
                </IconButton>
              </span>
            </Tooltip>
            <Tooltip title={'Pan IGV & consensus right'}>
              <span>
                <IconButton
                  disabled={locusSlice.isFullGenome || !onNavigateLocus}
                  onClick={onClickPanRight}
                  size={'small'}
                >
                  <ChevronRightIcon fontSize={'small'} />
                </IconButton>
              </span>
            </Tooltip>
            <Tooltip title={'Reset zoom to full genome'}>
              <span>
                <IconButton
                  disabled={locusSlice.isFullGenome || !onResetZoom}
                  onClick={onResetZoom}
                  size={'small'}
                >
                  <RestartAltIcon fontSize={'small'} />
                </IconButton>
              </span>
            </Tooltip>
          </Box>
          <ToggleButtonGroup
            exclusive
            onChange={onChangeDisplayMode}
            size={'small'}
            value={displayMode}
          >
            <ToggleButton
              sx={{ py: 0.25, textTransform: 'none' }}
              value={'synced'}
            >
              {'Synced Region'}
            </ToggleButton>
            <ToggleButton
              sx={{ py: 0.25, textTransform: 'none' }}
              value={'full'}
            >
              {'Full FASTA'}
            </ToggleButton>
          </ToggleButtonGroup>
          <Button
            onClick={onClickCopy}
            size={'small'}
            startIcon={didCopy ? <CheckIcon fontSize={'small'} /> : <ContentCopyIcon fontSize={'small'} />}
            variant={'outlined'}
          >
            {didCopy ? 'Copied' : 'Copy'}
          </Button>
        </Box>
      </Box>
      <Box sx={{ alignItems: 'center', display: 'flex', flexWrap: 'wrap', gap: 0.75 }}>
        <Typography
          color={'text.secondary'}
          sx={{ mr: 0.5 }}
          variant={'caption'}
        >
          {isSyncedZoomed ? 'Visible Region Bases:' : 'Consensus Bases:'}
        </Typography>
        <Chip
          label={`A: ${baseCounts.a.toLocaleString()}`}
          size={'small'}
          variant={'outlined'}
        />
        <Chip
          label={`C: ${baseCounts.c.toLocaleString()}`}
          size={'small'}
          variant={'outlined'}
        />
        <Chip
          label={`G: ${baseCounts.g.toLocaleString()}`}
          size={'small'}
          variant={'outlined'}
        />
        <Chip
          label={`T: ${baseCounts.t.toLocaleString()}`}
          size={'small'}
          variant={'outlined'}
        />
        <Chip
          color={baseCounts.iupac > 0 ? 'secondary' : 'default'}
          label={`IUPAC Ambiguous: ${baseCounts.iupac.toLocaleString()}`}
          size={'small'}
          variant={'outlined'}
        />
        <Chip
          color={baseCounts.n > 0 ? 'warning' : 'default'}
          label={`N: ${baseCounts.n.toLocaleString()}`}
          size={'small'}
          variant={'outlined'}
        />
        {baseCounts.other > 0 && (
          <Chip
            label={`Deletions (*): ${baseCounts.other.toLocaleString()}`}
            size={'small'}
            variant={'outlined'}
          />
        )}
      </Box>
      {isEmptySyncedRegion && (
        <Box
          sx={{
            backgroundColor: 'action.hover',
            border: '1px solid',
            borderColor: 'divider',
            borderRadius: 1,
            p: 2,
          }}
        >
          <Typography
            color={'text.secondary'}
            variant={'body2'}
          >
            {'No aligned consensus coverage in this IGV region. Zoom out or pan to an aligned region to inspect bases.'}
          </Typography>
        </Box>
      )}
      {!isEmptySyncedRegion && coloredBases && (
        <Box
          onWheel={onWheelSequence}
          sx={{
            backgroundColor: 'action.hover',
            border: '1px solid',
            borderColor: 'divider',
            borderRadius: 1,
            boxSizing: 'border-box',
            fontFamily: 'monospace',
            fontSize: '0.82rem',
            letterSpacing: '0.02em',
            lineHeight: 1.7,
            maxHeight: 260,
            overflow: 'auto',
            overflowWrap: 'anywhere',
            p: 1.5,
            whiteSpace: 'normal',
            width: '100%',
            wordBreak: 'break-all',
          }}
        >
          {coloredBases.map(({ base, isIupac, pos }) => (
            <Box
              component={'span'}
              key={pos}
              sx={{
                ...(isIupac ? { backgroundColor: 'rgba(142, 36, 170, 0.14)', borderRadius: '2px' } : {}),
                color: getBaseColor(base),
                fontWeight: isIupac ? 700 : 600,
              }}
              title={getBaseTooltip(base, pos)}
            >
              {base}
            </Box>
          ))}
        </Box>
      )}
      {!isEmptySyncedRegion && !coloredBases && (
        <Box
          component={'pre'}
          onWheel={onWheelSequence}
          sx={{
            backgroundColor: 'action.hover',
            border: '1px solid',
            borderColor: 'divider',
            borderRadius: 1,
            boxSizing: 'border-box',
            fontFamily: 'monospace',
            fontSize: '0.75rem',
            m: 0,
            maxHeight: 260,
            minHeight: 140,
            overflow: 'auto',
            overflowWrap: 'anywhere',
            p: 1.5,
            whiteSpace: 'pre-wrap',
            width: '100%',
            wordBreak: 'break-all',
          }}
        >
          {plainSequenceText}
        </Box>
      )}
    </Paper>
  );
};
