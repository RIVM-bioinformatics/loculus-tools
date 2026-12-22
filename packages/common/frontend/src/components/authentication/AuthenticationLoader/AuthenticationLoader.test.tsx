import 'reflect-metadata';
import { StrictMode } from 'react';
import {
  cleanup,
  render,
  screen,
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

import { LoculusService } from '../../../classes/services/LoculusService';

import { AuthenticationLoader } from './AuthenticationLoader';

describe('AuthenticationLoader', () => {
  beforeEach(() => {
    window.history.replaceState(null, '', '/');
    window.dispatchEvent(new PopStateEvent('popstate'));
  });

  afterEach(() => {
    cleanup();
    vi.restoreAllMocks();
  });

  it('renders children and reports missing authentication parameters', async () => {
    const init = vi.spyOn(LoculusService.prototype, 'init');
    const consoleError = vi.spyOn(console, 'error').mockImplementation(() => undefined);

    render(
      <StrictMode>
        <AuthenticationLoader>
          <p>
            {'Application content'}
          </p>
        </AuthenticationLoader>
      </StrictMode>,
    );

    expect(screen.getByText('Application content')).toBeTruthy();
    await waitFor(() => expect(consoleError).toHaveBeenCalledExactlyOnceWith(
      'Missing authentication parameters in URL.',
    ));
    expect(init).not.toHaveBeenCalled();
  });

  it('initializes authentication with the URL service parameters', async () => {
    window.history.replaceState(
      null,
      '',
      '/?auth-client-id=client&auth-endpoint=https%3A%2F%2Fauth.example&auth-realm=realm',
    );
    window.dispatchEvent(new PopStateEvent('popstate'));
    const init = vi.spyOn(LoculusService.prototype, 'init').mockResolvedValue();

    render(
      <AuthenticationLoader>
        <p>
          {'Authenticated content'}
        </p>
      </AuthenticationLoader>,
    );

    await waitFor(() => expect(init).toHaveBeenCalledExactlyOnceWith({
      authClientId: 'client',
      authEndpoint: 'https://auth.example',
      authRealm: 'realm',
    }));
    expect(screen.getByText('Authenticated content')).toBeTruthy();
  });

  it('logs initialization failures', async () => {
    const error = new Error('Authentication failed');
    window.history.replaceState(
      null,
      '',
      '/?auth-client-id=client&auth-endpoint=https%3A%2F%2Fauth.example&auth-realm=realm',
    );
    window.dispatchEvent(new PopStateEvent('popstate'));
    vi.spyOn(LoculusService.prototype, 'init').mockRejectedValue(error);
    const consoleError = vi.spyOn(console, 'error').mockImplementation(() => undefined);

    render(
      <AuthenticationLoader>
        <p>
          {'Public content'}
        </p>
      </AuthenticationLoader>,
    );

    await waitFor(() => expect(consoleError).toHaveBeenCalledExactlyOnceWith(
      'Failed to initialize authentication:',
      error,
    ));
    expect(screen.getByText('Public content')).toBeTruthy();
  });
});
