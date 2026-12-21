import 'reflect-metadata';
import {
  act,
  cleanup,
  render,
} from '@testing-library/react';
import {
  afterEach,
  beforeEach,
  describe,
  expect,
  it,
  vi,
} from 'vitest';
import { GenericForm } from '@gen-epix/ui-core-form/components/helpers/GenericForm';
import type { GenericFormProps } from '@gen-epix/ui-core-form/components/helpers/GenericForm';
import { FORM_FIELD_DEFINITION_TYPE } from '@gen-epix/ui-core-form/models/form.models';

import { phylogenyViewerStore } from '../../../stores/phylogenyViewerStore';

import { PhylogenyViewerPageDrawerViewSettings } from './PhylogenyViewerPageDrawerViewSettings';

vi.mock('@gen-epix/ui-core-form/components/helpers/GenericForm', () => ({
  ['GenericForm']: vi.fn(() => null),
}));

type ViewSettingsFormFields = {
  showBranchLengths?: boolean;
  showLeafLabels?: boolean;
  showScaleBar?: boolean;
};

const getFormProps = () => {
  const props = vi.mocked(GenericForm).mock.lastCall?.[0];
  if (!props) {
    throw new Error('GenericForm was not rendered');
  }
  return props as GenericFormProps<ViewSettingsFormFields>;
};

const getSwitchField = (name: string) => {
  const definition = getFormProps().formFieldDefinitions.find((field) => field.name === name);
  if (definition?.definition !== FORM_FIELD_DEFINITION_TYPE.SWITCH) {
    throw new Error(`Missing switch field: ${name}`);
  }
  return definition;
};

const triggerChange = (name: string, value: unknown): void => {
  const definition = getSwitchField(name);
  if (!definition.onChange) {
    throw new Error(`Switch field has no change handler: ${name}`);
  }
  Reflect.apply(definition.onChange, undefined, [value]);
};

describe('PhylogenyViewerPageDrawerViewSettings', () => {
  beforeEach(() => {
    phylogenyViewerStore.setState(phylogenyViewerStore.getInitialState(), true);
    vi.clearAllMocks();
  });

  afterEach(() => {
    cleanup();
  });

  it('reflects initial store settings and updates each setting through its form callback', () => {
    render(
      <PhylogenyViewerPageDrawerViewSettings />,
    );

    expect(getFormProps().formMethods.getValues()).toEqual({
      showBranchLengths: true,
      showLeafLabels: true,
      showScaleBar: true,
    });
    expect(getFormProps().formFieldDefinitions.map(({ label, name }) => [name, label])).toEqual([
      ['showLeafLabels', 'Show leaf labels'],
      ['showBranchLengths', 'Show branch lengths'],
      ['showScaleBar', 'Show scale bar'],
    ]);

    act(() => triggerChange('showLeafLabels', false));
    act(() => triggerChange('showBranchLengths', false));
    act(() => triggerChange('showScaleBar', false));

    expect(phylogenyViewerStore.getState()).toMatchObject({
      showBranchLengths: false,
      showLeafLabels: false,
      showScaleBar: false,
    });
    expect(getFormProps().formMethods.getValues()).toEqual({
      showBranchLengths: false,
      showLeafLabels: false,
      showScaleBar: false,
    });
  });
});
