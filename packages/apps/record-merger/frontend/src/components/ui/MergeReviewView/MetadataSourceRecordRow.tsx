import { useCallback } from 'react';
import {
  Box,
  Button,
  TableCell,
  TableRow,
  Tooltip,
  Typography,
} from '@mui/material';

import {
  getMetadataRecordValue,
  isReadOnlyMetadataColumn,
} from '../../../utils/MetadataMergeUtil';

import { MetadataSourceValueCell } from './MetadataSourceValueCell';

export type MetadataSourceRecordRowProps = {
  columns: string[];
  differingColumnSet: Set<string>;
  mergedMetadataValues: Record<string, string>;
  metaRecord: Record<string, string> | undefined;
  onApplyRecord: (recordId: string) => void;
  onSelectCellValue: (column: string, value: string) => void;
  recordId: string;
  seqLength: number | undefined;
};

export const MetadataSourceRecordRow = ({
  columns,
  differingColumnSet,
  mergedMetadataValues,
  metaRecord,
  onApplyRecord,
  onSelectCellValue,
  recordId,
  seqLength,
}: MetadataSourceRecordRowProps) => {
  const onClickUseRecord = useCallback(() => {
    onApplyRecord(recordId);
  }, [onApplyRecord, recordId]);

  return (
    <TableRow hover>
      <TableCell>
        <Box sx={{ alignItems: 'center', display: 'flex', gap: 1, justifyContent: 'space-between' }}>
          <Typography
            sx={{ fontFamily: 'monospace', fontWeight: 600, whiteSpace: 'nowrap' }}
            variant={'body2'}
          >
            {recordId}
          </Typography>
          <Tooltip title={`Copy all metadata fields from ${recordId} into the merged record`}>
            <Button
              onClick={onClickUseRecord}
              size={'small'}
              sx={{ minWidth: 'auto', px: 1, py: 0.15, textTransform: 'none', whiteSpace: 'nowrap' }}
              variant={'text'}
            >
              {'Use record'}
            </Button>
          </Tooltip>
        </Box>
      </TableCell>
      <TableCell align={'right'}>
        <Typography
          sx={{ fontFamily: 'monospace', whiteSpace: 'nowrap' }}
          variant={'body2'}
        >
          {seqLength !== undefined ? seqLength.toLocaleString() : '—'}
        </Typography>
      </TableCell>
      {columns.map((col) => {
        const cellValue = getMetadataRecordValue(metaRecord, col);
        return (
          <MetadataSourceValueCell
            column={col}
            isDiffering={differingColumnSet.has(col)}
            isSelectable={!isReadOnlyMetadataColumn(col)}
            isSelected={Boolean(cellValue) && mergedMetadataValues[col] === cellValue}
            key={col}
            onSelectCellValue={onSelectCellValue}
            value={cellValue}
          />
        );
      })}
    </TableRow>
  );
};
