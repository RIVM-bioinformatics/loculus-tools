import type { ChangeEvent } from 'react';
import { useCallback } from 'react';
import {
  Box,
  Chip,
  Paper,
  TextField,
  Typography,
} from '@mui/material';

import type { SourceFieldOption } from '../../../utils/MetadataMergeUtil';

import { MetadataSourceOptionChip } from './MetadataSourceOptionChip';

export type MetadataFieldResolverProps = {
  column: string;
  isDiffering: boolean;
  onChangeValue: (column: string, value: string) => void;
  sourceOptions: SourceFieldOption[];
  value: string;
};

export const MetadataFieldResolver = ({
  column,
  isDiffering,
  onChangeValue,
  sourceOptions,
  value,
}: MetadataFieldResolverProps) => {
  const onInputChange = useCallback((event: ChangeEvent<HTMLInputElement>) => {
    onChangeValue(column, event.target.value);
  }, [column, onChangeValue]);

  const isResolved = Boolean(value.trim());
  const needsResolution = isDiffering && !isResolved;

  let statusColor: 'default' | 'success' | 'warning' = 'default';
  let statusLabel = sourceOptions.length === 0 ? 'Empty in sources' : 'Shared';
  if (needsResolution) {
    statusColor = 'warning';
    statusLabel = 'Needs resolution';
  } else if (isDiffering) {
    statusColor = 'success';
    statusLabel = 'Resolved';
  }

  return (
    <Paper
      sx={{
        borderColor: needsResolution ? 'warning.main' : 'divider',
        borderRadius: 1.5,
        display: 'flex',
        flexDirection: 'column',
        gap: 1.25,
        p: 1.5,
      }}
      variant={'outlined'}
    >
      <Box sx={{ alignItems: 'center', display: 'flex', flexWrap: 'wrap', gap: 1, justifyContent: 'space-between' }}>
        <Typography
          sx={{ fontWeight: 700 }}
          variant={'subtitle2'}
        >
          {column}
        </Typography>
        <Chip
          color={statusColor}
          label={statusLabel}
          size={'small'}
          variant={needsResolution ? 'filled' : 'outlined'}
        />
      </Box>
      {sourceOptions.length > 0 && (
        <Box sx={{ display: 'flex', flexDirection: 'column', gap: 0.75 }}>
          <Typography
            color={'text.secondary'}
            variant={'caption'}
          >
            {isDiffering ? 'Pick from source records:' : 'Source value:'}
          </Typography>
          <Box sx={{ display: 'flex', flexWrap: 'wrap', gap: 0.75 }}>
            {sourceOptions.map((option) => (
              <MetadataSourceOptionChip
                column={column}
                isSelected={value === option.value}
                key={option.value}
                onSelectValue={onChangeValue}
                option={option}
              />
            ))}
          </Box>
        </Box>
      )}
      <TextField
        color={needsResolution ? 'warning' : 'primary'}
        fullWidth
        label={`Merged ${column}`}
        onChange={onInputChange}
        placeholder={isDiffering ? 'Select a source value above or enter custom text...' : 'Enter value...'}
        size={'small'}
        value={value}
      />
    </Paper>
  );
};
