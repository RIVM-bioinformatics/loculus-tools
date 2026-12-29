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
  isReadOnly: boolean;
  onChangeValue: (column: string, value: string) => void;
  sourceOptions: SourceFieldOption[];
  value: string;
};

export const MetadataFieldResolver = ({
  column,
  isDiffering,
  isReadOnly,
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
    statusLabel = isReadOnly ? 'Conflict (derived)' : 'Needs resolution';
  } else if (isReadOnly) {
    statusColor = 'default';
    statusLabel = 'Derived';
  } else if (isDiffering) {
    statusColor = 'success';
    statusLabel = 'Resolved';
  }
  let placeholder = 'Enter value...';
  if (isReadOnly) {
    placeholder = 'Derived by the record merger';
  } else if (isDiffering) {
    placeholder = 'Select a source value above or enter custom text...';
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
            {!isReadOnly && sourceOptions.map((option) => (
              <MetadataSourceOptionChip
                column={column}
                isSelected={value === option.value}
                key={option.value}
                onSelectValue={onChangeValue}
                option={option}
              />
            ))}
            {isReadOnly && sourceOptions.map((option) => (
              <Chip
                key={option.value}
                label={option.value}
                size={'small'}
                variant={'outlined'}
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
        placeholder={placeholder}
        size={'small'}
        slotProps={{ input: { readOnly: isReadOnly } }}
        value={value}
      />
    </Paper>
  );
};
