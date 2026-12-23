import 'reflect-metadata';
import {
  describe,
  expect,
  it,
} from 'vitest';

import { SequenceEditorPageDrawer } from '../../components/ui/SequenceEditorPageDrawer';
import { SequenceEditorPageHeader } from '../../components/ui/SequenceEditorPageHeader';

import { SequenceEditorStandardConfigUtil } from './SequenceEditorStandardConfigUtil';

describe('SequenceEditorStandardConfigUtil.createConfig', () => {
  it('provides the application name and sequence-editor header and drawer', () => {
    const config = SequenceEditorStandardConfigUtil.createConfig();

    expect(config).toMatchObject({
      applicationName: 'MindTheGap',
      drawerComponent: SequenceEditorPageDrawer,
      headerComponent: SequenceEditorPageHeader,
    });
  });
});
