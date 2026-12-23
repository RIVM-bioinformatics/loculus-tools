import 'reflect-metadata';
import {
  act,
  cleanup,
  fireEvent,
  render,
  screen,
  waitFor,
} from '@testing-library/react';
import { renderToString } from 'react-dom/server';
import {
  afterEach,
  beforeEach,
  describe,
  expect,
  it,
  vi,
} from 'vitest';
import { container } from 'tsyringe';
import { LoculusService } from '@rivm-loculus-tools/common-frontend/classes/services/LoculusService';
import { ResourceFetchUtil } from '@rivm-loculus-tools/common-frontend/utils/ResourceFetchUtil';

import { Propagator } from './Propagator';

const defaultUrlParams = {
  'input-fasta': 'https://data.example/sequences.fasta',
  'input-metadata': 'https://data.example/metadata.tsv',
  'return-url': 'https://backend.example',
  'target-organism': 'target',
};
const defaultFasta = '>sample-1\nACGT\n>sample-2\nACGA';
const defaultMetadata = 'id\tgroupId\tcountry\nsample-1\t123\tNetherlands\nsample-2\t123\tFrance';

describe('Propagator', () => {
  let loculusService: LoculusService;
  let fetchTextImplementation: typeof ResourceFetchUtil.fetchText;
  let submitSequencesImplementation: typeof LoculusService.prototype.submitSequences;
  let fastaText: string;
  let metadataText: string;
  let fetchSignals: AbortSignal[];
  let receivedAbortController: AbortController | undefined;

  const setLocation = (params = new URLSearchParams(defaultUrlParams)) => {
    window.history.replaceState({}, '', `/?${params.toString()}`);
  };

  const setAuthentication = (authenticated: boolean, initialized: boolean) => {
    Object.defineProperty(loculusService, 'data', {
      configurable: true,
      value: { authenticated, initialized },
    });
  };

  const renderLoaded = async () => {
    const view = render(
      <Propagator />,
    );
    await screen.findByRole('table');
    return view;
  };

  beforeEach(() => {
    cleanup();
    setLocation();
    fastaText = defaultFasta;
    metadataText = defaultMetadata;
    fetchSignals = [];
    receivedAbortController = undefined;

    loculusService = container.resolve(LoculusService);
    setAuthentication(true, true);
    vi.spyOn(container, 'resolve').mockImplementation((token) => {
      if (token === LoculusService) {
        return loculusService;
      }
      throw new Error('Unexpected service resolution');
    });

    fetchTextImplementation = async (_url, label, signal) => {
      if (signal) {
        fetchSignals.push(signal);
      }
      return Promise.resolve(label === 'FASTA' ? fastaText : metadataText);
    };
    vi.spyOn(ResourceFetchUtil, 'fetchText').mockImplementation(async (url, label, signal) => (
      fetchTextImplementation(url, label, signal)
    ));

    submitSequencesImplementation = async (_submission, _returnUrl, _targetOrganism, abortController) => {
      receivedAbortController = abortController;
      return Promise.resolve();
    };
    vi.spyOn(loculusService, 'submitSequences').mockImplementation(async (submission, returnUrl, targetOrganism, abortController) => (
      submitSequencesImplementation(submission, returnUrl, targetOrganism, abortController)
    ));
    vi.spyOn(window, 'close').mockImplementation(() => undefined);
  });

  afterEach(() => {
    cleanup();
    vi.restoreAllMocks();
  });

  it('prepares and displays a submission preview, then submits successfully', async () => {
    let resolveSubmission: (() => void) | undefined;
    submitSequencesImplementation = async (_submission, _returnUrl, _targetOrganism, abortController) => {
      receivedAbortController = abortController;
      await new Promise<void>((resolve) => {
        resolveSubmission = resolve;
      });
    };

    await renderLoaded();

    expect(screen.getByText('2 sequence(s) will be submitted to target organism "target".')).toBeTruthy();
    expect(screen.getByText(/https:\/\/backend\.example\/target\/submit/)).toBeTruthy();
    expect(screen.getByRole('columnheader', { name: 'id' })).toBeTruthy();
    expect(screen.getByRole('cell', { name: 'sample-1' })).toBeTruthy();
    expect(screen.getByRole('cell', { name: 'Netherlands' })).toBeTruthy();
    expect(fetchSignals).toHaveLength(2);
    expect(screen.getByRole('button', { name: 'OK' }).hasAttribute('disabled')).toBe(false);

    fireEvent.click(screen.getByRole('button', { name: 'OK' }));
    expect(await screen.findByText('Submitting 2 sequences to "target"…')).toBeTruthy();
    expect(receivedAbortController?.signal.aborted).toBe(false);

    await act(async () => {
      resolveSubmission?.();
      await Promise.resolve();
    });

    expect(await screen.findByText('2 sequences submitted successfully.')).toBeTruthy();
    expect(loculusService.submitSequences).toHaveBeenCalledWith(
      expect.objectContaining({ groupId: 123, sequenceCount: 2 }),
      'https://backend.example',
      'target',
      expect.any(AbortController),
    );

    fireEvent.click(screen.getByRole('button', { name: 'Close' }));
    expect(window.close).toHaveBeenCalledOnce();
  });

  it('uses singular wording for a one-sequence preview and success message', async () => {
    fastaText = '>sample-1\nACGT';
    metadataText = 'id\tgroupId\nsample-1\t123';

    await renderLoaded();

    expect(screen.getByText('1 sequence(s) will be submitted to target organism "target".')).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'OK' }));

    expect(await screen.findByText('1 sequence submitted successfully.')).toBeTruthy();
  });

  it('shows the authentication-in-progress state while the service initializes', async () => {
    setAuthentication(false, false);

    render(
      <Propagator />,
    );

    expect(await screen.findByText('Waiting for authentication with Loculus to initialize.')).toBeTruthy();
    await waitFor(() => expect(fetchSignals).toHaveLength(2));
    expect(screen.queryByRole('button', { name: 'OK' })).toBeNull();
  });

  it('shows an authentication error after initialization when unauthenticated', async () => {
    setAuthentication(false, true);

    render(
      <Propagator />,
    );

    expect(await screen.findByText(/You must be authenticated with Loculus to submit/)).toBeTruthy();
    expect(screen.queryByRole('button', { name: 'OK' })).toBeNull();
  });

  it('uses the unauthenticated snapshot when rendered on the server', () => {
    const markup = renderToString(
      <Propagator />,
    );

    expect(markup).toContain('Waiting for authentication with Loculus to initialize.');
  });

  it('reports missing FASTA or metadata URL parameters without fetching', async () => {
    const params = new URLSearchParams(defaultUrlParams);
    params.delete('input-metadata');
    setLocation(params);

    render(
      <Propagator />,
    );

    expect(await screen.findByText('Both input-fasta and input-metadata URL parameters are required.')).toBeTruthy();
    expect(fetchSignals).toHaveLength(0);
  });

  it.each([
    ['missing return URL', (params: URLSearchParams) => params.delete('return-url')],
    ['blank target organism', (params: URLSearchParams) => params.set('target-organism', '  ')],
  ])('reports missing submission parameters for %s', async (_case, updateParams) => {
    const params = new URLSearchParams(defaultUrlParams);
    updateParams(params);
    setLocation(params);

    render(
      <Propagator />,
    );

    expect(await screen.findByText('The return-url and target-organism URL parameters are required.')).toBeTruthy();
    expect(fetchSignals).toHaveLength(0);
  });

  it('reports empty fetched content', async () => {
    fastaText = ' \n ';

    render(
      <Propagator />,
    );

    expect(await screen.findByText('The FASTA URL returned no data.')).toBeTruthy();
  });

  it('reports malformed metadata and does not create a submission', async () => {
    metadataText = 'id\tgroupId';

    render(
      <Propagator />,
    );

    expect(await screen.findByText('Metadata file must contain at least a header row and one data row.')).toBeTruthy();
  });

  it('shows submission preparation errors from invalid metadata', async () => {
    metadataText = 'id\tcountry\nsample-1\tNetherlands\nsample-2\tFrance';

    render(
      <Propagator />,
    );

    expect(await screen.findByText('Metadata must contain a groupId column to submit to Loculus.')).toBeTruthy();
  });

  it('reports submit failures and permits retrying', async () => {
    let submitCount = 0;
    submitSequencesImplementation = async () => {
      submitCount += 1;
      if (submitCount === 1) {
        return Promise.reject(new Error('upload failed'));
      }
      return Promise.resolve();
    };

    await renderLoaded();
    fireEvent.click(screen.getByRole('button', { name: 'OK' }));

    expect(await screen.findByText('Error - Failed to upload sequences')).toBeTruthy();
    expect(screen.getByRole('button', { name: 'OK' }).hasAttribute('disabled')).toBe(false);

    fireEvent.click(screen.getByRole('button', { name: 'OK' }));
    expect(await screen.findByText('2 sequences submitted successfully.')).toBeTruthy();
    expect(screen.queryByText('Error - Failed to upload sequences')).toBeNull();
  });

  it('aborts preview requests and closes when the user cancels', async () => {
    await renderLoaded();

    fireEvent.click(screen.getByRole('button', { name: 'Cancel' }));

    expect(screen.getByText('No submission was made.')).toBeTruthy();
    expect(fetchSignals.every((signal) => signal.aborted)).toBe(true);
    expect(screen.getByRole('button', { name: 'OK' }).hasAttribute('disabled')).toBe(true);
    expect(window.close).toHaveBeenCalledOnce();
    expect(loculusService.submitSequences).not.toHaveBeenCalled();
  });

  it('aborts preview requests when unmounted while loading', async () => {
    const pendingFetchResolvers: Array<(text: string) => void> = [];
    fetchTextImplementation = async (_url, _label, signal) => {
      if (signal) {
        fetchSignals.push(signal);
      }
      return new Promise<string>((resolve) => {
        pendingFetchResolvers.push(resolve);
      });
    };

    const { unmount } = render(
      <Propagator />,
    );
    await waitFor(() => expect(fetchSignals).toHaveLength(2));
    const signals = [...fetchSignals];

    unmount();

    expect(signals.every((signal) => signal.aborted)).toBe(true);
    act(() => {
      pendingFetchResolvers.forEach((resolve) => resolve(defaultFasta));
    });
  });

  it('aborts an in-flight submission when unmounted', async () => {
    submitSequencesImplementation = async (_submission, _returnUrl, _targetOrganism, abortController) => {
      receivedAbortController = abortController;
      await new Promise<void>((_resolve, reject) => {
        abortController.signal.addEventListener('abort', () => {
          reject(new DOMException('Aborted', 'AbortError'));
        }, { once: true });
      });
    };

    const { unmount } = await renderLoaded();
    fireEvent.click(screen.getByRole('button', { name: 'OK' }));
    await screen.findByText('Submitting 2 sequences to "target"…');

    unmount();

    expect(receivedAbortController?.signal.aborted).toBe(true);
  });
});
