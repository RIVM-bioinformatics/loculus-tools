import { useCallback } from 'react';
import {
  Chip,
  Tooltip,
} from '@mui/material';
import CheckIcon from '@mui/icons-material/Check';

import type { SourceFieldOption } from '../../../utils/MetadataMergeUtil';

export type MetadataSourceOptionChipProps = {
  column: string;
  isSelected: boolean;
  onSelectValue: (column: string, value: string) => void;
  option: SourceFieldOption;
};

export const MetadataSourceOptionChip = ({
  column,
  isSelected,
  onSelectValue,
  option,
}: MetadataSourceOptionChipProps) => {
  const onClick = useCallback(() => {
    onSelectValue(column, option.value);
  }, [column, onSelectValue, option.value]);

  const attribution = option.recordIds.length === 1
    ? option.recordIds[0]
    : `${option.recordIds.length} records`;

  return (
    <Tooltip title={`Use "${option.value}" (from: ${option.recordIds.join(', ')})`}>
      <Chip
        clickable
        color={isSelected ? 'primary' : 'default'}
        icon={isSelected ? <CheckIcon fontSize={'small'} /> : undefined}
        label={`${option.value} (${attribution})`}
        onClick={onClick}
        size={'small'}
        sx={{ maxWidth: '100%' }}
        variant={isSelected ? 'filled' : 'outlined'}
      />
    </Tooltip>
  );
};
