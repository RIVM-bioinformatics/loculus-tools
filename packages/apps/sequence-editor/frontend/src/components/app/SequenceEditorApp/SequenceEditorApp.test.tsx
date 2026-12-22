import {
  cleanup,
  render,
  waitFor,
} from '@testing-library/react';
import {
  afterEach,
  beforeEach,
  describe,
  expect,
  it,
  vi,
} from 'vitest';

import { SequenceEditorApp } from './SequenceEditorApp';

const mocks = vi.hoisted(() => ({
  app: vi.fn<(props: { children?: unknown; useAuthentication?: boolean }) => null>(() => null),
  initialize: vi.fn(),
  resolve: vi.fn(),
}));

vi.mock('tsyringe', () => ({
  container: { resolve: mocks.resolve },
}));

vi.mock('@rivm-loculus-tools/common-frontend/components/app/App', () => ({
  ['App']: mocks.app,
}));

vi.mock('../../../classes/services/EditorWorkerService', () => ({
  ['EditorWorkerService']: class {},
}));

vi.mock('../../../pages/SequenceEditorMainPage', () => ({
  ['SequenceEditorMainPage']: vi.fn(() => null),
}));

describe('SequenceEditorApp', () => {
  beforeEach(() => {
    mocks.initialize.mockResolvedValue(undefined);
    mocks.resolve.mockReturnValue({ initialize: mocks.initialize });
  });

  afterEach(() => {
    cleanup();
    vi.restoreAllMocks();
  });

  it('initializes the engine and renders the authenticated application page', async () => {
    render(
      <SequenceEditorApp />,
    );

    expect(mocks.app.mock.lastCall?.[0].useAuthentication).toBe(true);
    expect(mocks.app.mock.lastCall?.[0].children).toBeDefined();
    await waitFor(() => expect(mocks.initialize).toHaveBeenCalledOnce());
  });

  it('logs initialization errors without preventing the application from rendering', async () => {
    const error = new Error('Engine initialization failed');
    mocks.initialize.mockRejectedValueOnce(error);
    const consoleError = vi.spyOn(console, 'error').mockImplementation(() => undefined);

    render(
      <SequenceEditorApp />,
    );

    await waitFor(() => expect(consoleError).toHaveBeenCalledExactlyOnceWith(error));
    expect(mocks.app.mock.lastCall?.[0].useAuthentication).toBe(true);
    expect(mocks.app.mock.lastCall?.[0].children).toBeDefined();
  });
});
