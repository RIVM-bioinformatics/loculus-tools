import 'reflect-metadata';
import {
  afterEach,
  describe,
  expect,
  it,
} from 'vitest';
import { container } from 'tsyringe';
import { createTheme } from '@mui/material/styles';

import { CONFIG_TOKEN } from '../../constants/config.constants';
import type { ConfigBase } from '../../models/config.models';

import { DependencyContainerUtil } from './DependencyContainerUtil';

const config: ConfigBase = {
  applicationName: 'Test application',
  theme: createTheme(),
};

describe('DependencyContainerUtil', () => {
  afterEach(() => {
    container.reset();
  });

  it('registers and resolves the application configuration', () => {
    DependencyContainerUtil.registerConfig(config);

    expect(DependencyContainerUtil.resolveConfig()).toBe(config);
  });

  it('resolves configuration from a supplied dependency container', () => {
    const childContainer = container.createChildContainer();
    childContainer.register(CONFIG_TOKEN, { useValue: config });

    expect(DependencyContainerUtil.resolveConfig(childContainer)).toBe(config);
  });
});
