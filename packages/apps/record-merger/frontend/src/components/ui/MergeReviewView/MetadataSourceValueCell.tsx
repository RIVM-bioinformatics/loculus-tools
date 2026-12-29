import { useCallback } from 'react';
import {
  Box,
  TableCell,
  Tooltip,
  Typography,
} from '@mui/material';
import CheckIcon from '@mui/icons-material/Check';

export type MetadataSourceValueCellProps = {
  column: string;
  isDiffering: boolean;
  isSelectable: boolean;
  isSelected: boolean;
  onSelectCellValue: (column: string, value: string) => void;
  value: string;
};

export const MetadataSourceValueCell = ({
  column,
  isDiffering,
  isSelectable,
  isSelected,
  onSelectCellValue,
  value,
}: MetadataSourceValueCellProps) => {
  const canPick = isDiffering && isSelectable && Boolean(value);

  const onClick = useCallback(() => {
    if (canPick) {
      onSelectCellValue(column, value);
    }
  }, [canPick, column, onSelectCellValue, value]);

  const content = (
    <Box sx={{ alignItems: 'center', display: 'inline-flex', gap: 0.5, maxWidth: 220 }}>
      {canPick && isSelected && (
        <CheckIcon
          color={'primary'}
          sx={{ flexShrink: 0, fontSize: 15 }}
        />
      )}
      <Typography
        noWrap
        sx={{ fontWeight: canPick && isSelected ? 700 : 400 }}
        variant={'body2'}
      >
        {value || '—'}
      </Typography>
    </Box>
  );

  let backgroundColor: string | undefined;
  if (canPick && isSelected) {
    backgroundColor = 'action.selected';
  } else if (isDiffering) {
    backgroundColor = 'action.hover';
  }

  return (
    <TableCell
      onClick={canPick ? onClick : undefined}
      sx={{
        backgroundColor,
        cursor: canPick ? 'pointer' : 'default',
        ...(canPick ? { '&:hover': { backgroundColor: 'action.focus' } } : {}),
      }}
    >
      {canPick ? (
        <Tooltip title={`Click to use "${value}" for ${column}`}>
          {content}
        </Tooltip>
      ) : content}
    </TableCell>
  );
};
