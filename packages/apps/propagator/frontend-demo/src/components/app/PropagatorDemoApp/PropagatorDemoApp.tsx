import { DependencyContainerUtil } from '@rivm-loculus-tools/common-frontend/utils/DependencyContainerUtil';
import { createDemoThemeOptions } from '@rivm-loculus-tools/common-frontend/theme/demoTheme';
import { PropagatorApp } from '@rivm-loculus-tools/propagator/components/app/PropagatorApp';
import { PropagatorStandardConfigUtil } from '@rivm-loculus-tools/propagator/utils/PropagatorStandardConfigUtil';
import ImportExportIcon from '@mui/icons-material/ImportExport';
import {
  Box,
  createTheme,
  Typography,
} from '@mui/material';
import { useMemo } from 'react';

export const PropagatorDemoApp = () => {
  const config = useMemo(() => {
    const standardConfig = PropagatorStandardConfigUtil.createConfig();

    return {
      ...standardConfig,
      pageConfig: {
        ...standardConfig.pageConfig,
        appBarIcon: <ImportExportIcon sx={{ fontSize: 24 }} />,
        beforeAppBarComponent: (
          <Box
            sx={{
              alignItems: 'center',
              display: 'flex',
              gap: 1,
              height: 48,
              paddingLeft: 2,
            }}
          >
            <Typography
              component={'h1'}
              sx={{
                color: 'primary.main',
                fontSize: '1.5rem',
                fontWeight: 600,
              }}
            >
              {'Loculus'}
            </Typography>
          </Box>
        ),
      },
      theme: createTheme(createDemoThemeOptions('light')),
    };
  }, []);

  DependencyContainerUtil.registerConfig(config);

  return (
    <PropagatorApp />
  );
};
