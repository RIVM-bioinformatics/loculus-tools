import {
  Box,
  Button,
  ButtonGroup,
  Divider,
  FormControl,
  FormLabel,
} from '@mui/material';
import DifferenceIcon from '@mui/icons-material/Difference';
import { useCallback } from 'react';
import { useStore } from 'zustand';

import { READING_MODE } from '../../../models/editor.models';
import { sequenceEditorStore } from '../../../stores/sequenceEditorStore';

const readingFrames = [1, 2, 3] as const;

type SequenceActionsBarProps = {
  onBeforeReadingViewChange?: (readingMode: READING_MODE, prevReadingMode: READING_MODE, readingFrame: number, prevReadingFrame: number) => void;
};

export const SequenceActionsBar = ({ onBeforeReadingViewChange }: SequenceActionsBarProps) => {
  const isDiffHighlightingEnabled = useStore(sequenceEditorStore, (state) => state.isDiffHighlightingEnabled);
  const setIsDiffHighlightingEnabled = useStore(sequenceEditorStore, (state) => state.setIsDiffHighlightingEnabled);
  const setReadingMode = useStore(sequenceEditorStore, (state) => state.setReadingMode);
  const readingMode = useStore(sequenceEditorStore, (state) => state.readingMode);
  const readingFrame = useStore(sequenceEditorStore, (state) => state.readingFrame ?? 1);

  const onReadingFrameChange = useCallback((frame: 1 | 2 | 3) => {
    if (readingFrame !== frame) {
      onBeforeReadingViewChange?.(readingMode, readingMode, frame, readingFrame);
    }
    sequenceEditorStore.setState({ readingFrame: frame });
  }, [onBeforeReadingViewChange, readingFrame, readingMode]);
  const onReadingFrameOneClick = useCallback(() => onReadingFrameChange(1), [onReadingFrameChange]);
  const onReadingFrameTwoClick = useCallback(() => onReadingFrameChange(2), [onReadingFrameChange]);
  const onReadingFrameThreeClick = useCallback(() => onReadingFrameChange(3), [onReadingFrameChange]);

  const onReadingModeChange = useCallback((newReadingMode: READING_MODE) => {
    if (readingMode !== newReadingMode) {
      onBeforeReadingViewChange?.(newReadingMode, readingMode, readingFrame, readingFrame);
    }
    setReadingMode(newReadingMode);
  }, [onBeforeReadingViewChange, readingFrame, readingMode, setReadingMode]);

  const onDiffHighlightingButtonClick = useCallback(() => {
    setIsDiffHighlightingEnabled(!isDiffHighlightingEnabled);
  }, [isDiffHighlightingEnabled, setIsDiffHighlightingEnabled]);

  return (
    <Box
      sx={{
        alignItems: 'center',
        display: 'flex',
        gap: 1,
        margin: 1,
      }}
    >
      <FormControl
        sx={{
          alignItems: 'center',
          display: 'flex',
          flexDirection: 'row',
          gap: 1,
        }}
      >
        <FormLabel
          id={'reading-mode-label'}
          sx={{
            fontSize: '0.875rem',
          }}
        >
          {'Reading mode'}
        </FormLabel>
        <ButtonGroup
          aria-labelledby={'reading-mode-label'}
          size={'small'}
          variant={'outlined'}
        >
          <Button
            aria-pressed={readingMode === READING_MODE.NUCLEOTIDE}
            // eslint-disable-next-line @eslint-react/kit/jsx-no-bind
            onClick={() => onReadingModeChange(READING_MODE.NUCLEOTIDE)}
            variant={readingMode === READING_MODE.NUCLEOTIDE ? 'contained' : 'outlined'}
          >
            {'Nucleotide'}
          </Button>
          <Button
            aria-pressed={readingMode === READING_MODE.NUCLEOTIDE_PLUS_AMINO_ACIDS}
            // eslint-disable-next-line @eslint-react/kit/jsx-no-bind
            onClick={() => onReadingModeChange(READING_MODE.NUCLEOTIDE_PLUS_AMINO_ACIDS)}
            variant={readingMode === READING_MODE.NUCLEOTIDE_PLUS_AMINO_ACIDS ? 'contained' : 'outlined'}
          >
            {'Nucleotide + Amino acids'}
          </Button>
          <Button
            aria-pressed={readingMode === READING_MODE.AMINO_ACIDS}
            // eslint-disable-next-line @eslint-react/kit/jsx-no-bind
            onClick={() => onReadingModeChange(READING_MODE.AMINO_ACIDS)}
            variant={readingMode === READING_MODE.AMINO_ACIDS ? 'contained' : 'outlined'}
          >
            {'Amino acids'}
          </Button>
          <Button
            aria-pressed={readingMode === READING_MODE.AMINO_ACIDS_CONDENSED}
            // eslint-disable-next-line @eslint-react/kit/jsx-no-bind
            onClick={() => onReadingModeChange(READING_MODE.AMINO_ACIDS_CONDENSED)}
            variant={readingMode === READING_MODE.AMINO_ACIDS_CONDENSED ? 'contained' : 'outlined'}
          >
            {'Amino acids (condensed)'}
          </Button>
        </ButtonGroup>
      </FormControl>
      <Divider
        flexItem
        orientation={'vertical'}
        variant={'middle'}
      />
      <Button
        aria-pressed={isDiffHighlightingEnabled}
        onClick={onDiffHighlightingButtonClick}
        size={'small'}
        startIcon={<DifferenceIcon fontSize={'small'} />}
        variant={isDiffHighlightingEnabled ? 'contained' : 'outlined'}
      >
        {'Show differences'}
      </Button>
      {readingMode !== READING_MODE.NUCLEOTIDE && (
        <>
          <Divider
            flexItem
            orientation={'vertical'}
            variant={'middle'}
          />
          <FormControl
            sx={{
              alignItems: 'center',
              display: 'flex',
              flexDirection: 'row',
              gap: 1,
            }}
          >
            <FormLabel
              id={'reading-frame-label'}
              sx={{
                fontSize: '0.875rem',
              }}
            >
              {'Reading frame'}
            </FormLabel>
            <ButtonGroup
              aria-labelledby={'reading-frame-label'}
              size={'small'}
              variant={'outlined'}
            >
              <Button
                aria-pressed={readingFrame === readingFrames[0]}
                onClick={onReadingFrameOneClick}
                variant={readingFrame === readingFrames[0] ? 'contained' : 'outlined'}
              >
                {readingFrames[0]}
              </Button>
              <Button
                aria-pressed={readingFrame === readingFrames[1]}
                onClick={onReadingFrameTwoClick}
                variant={readingFrame === readingFrames[1] ? 'contained' : 'outlined'}
              >
                {readingFrames[1]}
              </Button>
              <Button
                aria-pressed={readingFrame === readingFrames[2]}
                onClick={onReadingFrameThreeClick}
                variant={readingFrame === readingFrames[2] ? 'contained' : 'outlined'}
              >
                {readingFrames[2]}
              </Button>
            </ButtonGroup>
          </FormControl>
        </>
      )}

    </Box>
  );
};
