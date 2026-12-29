import type {
  ChangeEvent,
  ReactNode,
  SyntheticEvent,
} from 'react';
import { useCallback } from 'react';
import {
  Box,
  Paper,
  Tab,
  Tabs,
  TextField,
  Typography,
} from '@mui/material';
import { FileDropZone } from '@gen-epix/ui-core-components/components/FileDropZone';

import type { ImportSourceValue } from './ImportSourceCard.utils';
import { IMPORT_TAB } from './ImportSourceCard.utils';

export type ImportSourceCardProps = {
  accept: string;
  description: string;
  dropHelperText?: string;
  dropLabel?: string;
  icon: ReactNode;
  multiple?: boolean;
  onChange: (next: ImportSourceValue) => void;
  pasteLabel: string;
  pastePlaceholder: string;
  title: string;
  urlHelperText: string;
  urlLabel: string;
  urlPlaceholder: string;
  value: ImportSourceValue;
};

export const ImportSourceCard = ({
  accept,
  description,
  dropHelperText,
  dropLabel,
  icon,
  multiple = false,
  onChange,
  pasteLabel,
  pastePlaceholder,
  title,
  urlHelperText,
  urlLabel,
  urlPlaceholder,
  value,
}: ImportSourceCardProps) => {
  const onChangeTab = useCallback((_event: SyntheticEvent, tab: IMPORT_TAB) => {
    onChange({ ...value, tab });
  }, [onChange, value]);

  const onFilesSelected = useCallback((files: FileList) => {
    onChange({ ...value, files });
  }, [onChange, value]);

  const onChangeUrlText = useCallback((event: ChangeEvent<HTMLInputElement>) => {
    onChange({ ...value, urlText: event.target.value });
  }, [onChange, value]);

  const onChangePasteText = useCallback((event: ChangeEvent<HTMLInputElement>) => {
    onChange({ ...value, text: event.target.value });
  }, [onChange, value]);

  return (
    <Paper
      sx={{ borderRadius: 2, p: 2.5 }}
      variant={'outlined'}
    >
      <Box sx={{ alignItems: 'center', display: 'flex', gap: 1, mb: 1.5 }}>
        {icon}
        <Typography
          sx={{ fontWeight: 700 }}
          variant={'subtitle1'}
        >
          {title}
        </Typography>
      </Box>
      <Typography
        color={'text.secondary'}
        sx={{ display: 'block', mb: 2 }}
        variant={'caption'}
      >
        {description}
      </Typography>
      <Tabs
        onChange={onChangeTab}
        sx={{ mb: 2, minHeight: 36 }}
        value={value.tab}
      >
        <Tab
          label={'File Upload'}
          sx={{ fontSize: '0.85rem', py: 0.5 }}
          value={IMPORT_TAB.DROP}
        />
        <Tab
          label={multiple ? 'Public URL(s)' : 'Public URL'}
          sx={{ fontSize: '0.85rem', py: 0.5 }}
          value={IMPORT_TAB.URL}
        />
        <Tab
          label={'Direct Paste'}
          sx={{ fontSize: '0.85rem', py: 0.5 }}
          value={IMPORT_TAB.PASTE}
        />
      </Tabs>
      {value.tab === IMPORT_TAB.DROP && (
        <FileDropZone
          accept={accept}
          files={value.files}
          helperText={dropHelperText}
          label={dropLabel}
          multiple={multiple}
          onFilesSelected={onFilesSelected}
        />
      )}
      {value.tab === IMPORT_TAB.URL && (
        <Box
          sx={multiple
            ? { minHeight: 180 }
            : { display: 'flex', flexDirection: 'column', gap: 1.5, justifyContent: 'center', minHeight: 180 }}
        >
          <TextField
            fullWidth
            helperText={urlHelperText}
            label={urlLabel}
            multiline={multiple}
            onChange={onChangeUrlText}
            placeholder={urlPlaceholder}
            rows={multiple ? 5 : undefined}
            value={value.urlText}
            variant={'outlined'}
          />
        </Box>
      )}
      {value.tab === IMPORT_TAB.PASTE && (
        <Box sx={{ minHeight: 180 }}>
          <TextField
            fullWidth
            label={pasteLabel}
            multiline
            onChange={onChangePasteText}
            placeholder={pastePlaceholder}
            rows={6}
            sx={{ fontFamily: 'monospace' }}
            value={value.text}
            variant={'outlined'}
          />
        </Box>
      )}
    </Paper>
  );
};
