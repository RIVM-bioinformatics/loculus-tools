import {
  act,
  cleanup,
  renderHook,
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

import { useFastaDataTransfer } from './useFastaDataTransfer';

const mocks = vi.hoisted(() => ({
  createUuid: vi.fn(() => '123e4567-e89b-12d3-a456-426614174000'),
  resolve: vi.fn(),
}));

vi.mock('tsyringe', () => ({
  container: { resolve: mocks.resolve },
}));

vi.mock('@gen-epix/ui-core/classes/services/WindowService', () => ({
  ['WindowService']: class {},
}));

vi.mock('@gen-epix/ui-core/utils/StringUtil', () => ({
  ['StringUtil']: { createUuid: mocks.createUuid },
}));

class MockBroadcastChannel extends EventTarget {
  public static instances: MockBroadcastChannel[] = [];

  public closed = false;

  public readonly messages: unknown[] = [];

  public readonly name: string;

  public constructor(name: string) {
    super();
    this.name = name;
    MockBroadcastChannel.instances.push(this);
  }

  public close(): void {
    this.closed = true;
  }

  public postMessage(message: unknown): void {
    this.messages.push(message);
  }
}

const createBrowserWindow = (open: () => null | Window) => Object.assign(new EventTarget(), {
  location: { origin: 'https://app.example' },
  open,
});

describe('useFastaDataTransfer sender', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    MockBroadcastChannel.instances = [];
    vi.stubGlobal('BroadcastChannel', undefined);
  });

  afterEach(() => {
    cleanup();
    vi.restoreAllMocks();
    vi.unstubAllGlobals();
  });

  it('opens the target before loading and sends after the receiver announces readiness', async () => {
    const targetPostMessage = vi.spyOn(window, 'postMessage').mockImplementation(() => undefined);
    const open = vi.fn(() => window);
    const browserWindow = createBrowserWindow(open);
    mocks.resolve.mockReturnValue({ window: browserWindow });
    const { result } = renderHook(() => useFastaDataTransfer());
    const data = { fasta: '>sample\nACGT', metaData: 'id\tcountry\nsample\tCanada' };
    const loadData = vi.fn(async () => {
      expect(open).toHaveBeenCalledOnce();
      browserWindow.dispatchEvent(new MessageEvent('message', {
        data: { type: 'data-receiver-ready' },
        origin: 'https://viewer.example',
        source: window,
      }));
      const loadedData = await Promise.resolve(data);
      return loadedData;
    });

    await act(async () => {
      await result.current('https://viewer.example/tree', loadData);
    });

    expect(open).toHaveBeenCalledExactlyOnceWith('https://viewer.example/tree');
    expect(loadData).toHaveBeenCalledOnce();
    expect(targetPostMessage).toHaveBeenCalledExactlyOnceWith({
      ...data,
      type: 'import-data',
    }, 'https://viewer.example');
  });

  it('does not load data when a cross-origin popup is blocked', async () => {
    const open = vi.fn(() => null);
    const browserWindow = createBrowserWindow(open);
    mocks.resolve.mockReturnValue({ window: browserWindow });
    const { result } = renderHook(() => useFastaDataTransfer());
    const loadData = vi.fn<() => Promise<{ fasta: string; metaData: undefined }>>()
      .mockResolvedValue({ fasta: '>sample\nACGT', metaData: undefined });

    await act(async () => {
      await result.current('https://viewer.example/tree', loadData);
    });

    expect(open).toHaveBeenCalledOnce();
    expect(loadData).not.toHaveBeenCalled();
  });

  it('uses a same-origin broadcast channel when opening a popup is blocked', async () => {
    vi.stubGlobal('BroadcastChannel', MockBroadcastChannel);
    const open = vi.fn(() => null);
    const browserWindow = createBrowserWindow(open);
    mocks.resolve.mockReturnValue({ window: browserWindow });
    const { result } = renderHook(() => useFastaDataTransfer());
    const data = { fasta: '>sample\nACGT', metaData: undefined };
    const loadData = vi.fn(async () => {
      const channel = MockBroadcastChannel.instances[0];
      channel?.dispatchEvent(new MessageEvent('message', { data: { type: 'not-ready' } }));
      channel?.dispatchEvent(new MessageEvent('message', { data: { type: 'data-receiver-ready' } }));
      channel?.dispatchEvent(new MessageEvent('message', { data: { type: 'data-receiver-ready' } }));
      const loadedData = await Promise.resolve(data);
      return loadedData;
    });

    await act(async () => {
      await result.current('https://app.example/tree', loadData);
    });

    const channel = MockBroadcastChannel.instances[0];
    expect(open).toHaveBeenCalledExactlyOnceWith(
      'https://app.example/tree?data-receiver-channel=loculus-data-123e4567-e89b-12d3-a456-426614174000',
    );
    expect(channel?.messages).toContainEqual({ ...data, type: 'import-data' });
    expect(channel?.closed).toBe(true);
  });

  it('closes the target and rethrows data-loading failures', async () => {
    const close = vi.spyOn(window, 'close').mockImplementation(() => undefined);
    const browserWindow = createBrowserWindow(vi.fn(() => window));
    mocks.resolve.mockReturnValue({ window: browserWindow });
    const { result } = renderHook(() => useFastaDataTransfer());
    const error = new Error('Unable to load sequences');

    const loadData = vi.fn<() => Promise<{ fasta: string; metaData: undefined }>>().mockRejectedValue(error);

    await expect(result.current('https://viewer.example/tree', loadData)).rejects.toBe(error);

    expect(close).toHaveBeenCalledOnce();
  });
});

describe('useFastaDataTransfer receiver', () => {
  const originalOpenerDescriptor = Object.getOwnPropertyDescriptor(window, 'opener');

  beforeEach(() => {
    vi.clearAllMocks();
    MockBroadcastChannel.instances = [];
    vi.stubGlobal('BroadcastChannel', MockBroadcastChannel);
    window.history.replaceState({}, '', '/?data-receiver-channel=loculus-data-123e4567-e89b-12d3-a456-426614174000');
  });

  afterEach(() => {
    cleanup();
    vi.restoreAllMocks();
    vi.unstubAllGlobals();
    if (originalOpenerDescriptor) {
      Object.defineProperty(window, 'opener', originalOpenerDescriptor);
    } else {
      Reflect.deleteProperty(window, 'opener');
    }
    window.history.replaceState({}, '', '/');
  });

  it('accepts window messages only from an allowed origin and the opener', async () => {
    vi.stubGlobal('BroadcastChannel', undefined);
    Object.defineProperty(window, 'opener', { configurable: true, value: window });
    const postMessage = vi.spyOn(window, 'postMessage').mockImplementation(() => undefined);
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => undefined);
    const onDataReceived = vi.fn<(data: { fasta: string; metaData: string | undefined }) => Promise<void>>()
      .mockResolvedValue(undefined);
    renderHook(() => useFastaDataTransfer({
      allowedPostMessageOrigins: ['https://sender.example'],
      onDataReceived,
    }));

    expect(postMessage).toHaveBeenCalledExactlyOnceWith(
      { type: 'data-receiver-ready' },
      'https://sender.example',
    );

    window.dispatchEvent(new MessageEvent('message', {
      data: { fasta: '>blocked\nAAAA', type: 'import-data' },
      origin: 'https://untrusted.example',
      source: window,
    }));
    window.dispatchEvent(new MessageEvent('message', {
      data: { fasta: '>sample\nACGT', metaData: 42, type: 'import-data' },
      origin: 'https://sender.example',
      source: window,
    }));

    await waitFor(() => expect(onDataReceived).toHaveBeenCalledOnce());

    expect(warn).toHaveBeenCalledWith(
      'Invalid message received. Check that https://untrusted.example is one of https://sender.example.',
    );
    expect(onDataReceived).toHaveBeenCalledExactlyOnceWith({
      fasta: '>sample\nACGT',
      metaData: undefined,
    });
  });

  it('announces readiness, validates import messages, and ignores duplicate deliveries', async () => {
    const onDataReceived = vi.fn<(data: { fasta: string; metaData: string | undefined }) => Promise<void>>()
      .mockResolvedValue(undefined);
    const { unmount } = renderHook(() => useFastaDataTransfer({ onDataReceived }));
    const channel = MockBroadcastChannel.instances[0];

    expect(window.location.search).toBe('');
    expect(channel?.messages).toEqual([{ type: 'data-receiver-ready' }]);

    act(() => {
      channel?.dispatchEvent(new MessageEvent('message', {
        data: { fasta: '>sample\nACGT', metaData: 'id\tcountry\nsample\tCanada', type: 'import-data' },
      }));
      channel?.dispatchEvent(new MessageEvent('message', {
        data: { fasta: '>duplicate\nTTTT', type: 'import-data' },
      }));
    });
    await waitFor(() => expect(onDataReceived).toHaveBeenCalledOnce());

    expect(onDataReceived).toHaveBeenCalledExactlyOnceWith({
      fasta: '>sample\nACGT',
      metaData: 'id\tcountry\nsample\tCanada',
    });
    expect(channel?.closed).toBe(true);

    unmount();
  });
});
