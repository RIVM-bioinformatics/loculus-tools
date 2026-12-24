import { container } from 'tsyringe';
import type { DialogAction } from '@gen-epix/ui-core-components/components/Dialog';
import {
  useCallback,
  useEffect,
  useRef,
} from 'react';
import type { StoreApi } from 'zustand';
import { useStore } from 'zustand';

import { FastaDataEventBusService } from '../../../classes/services/FastaDataEventBusService';
import { UrlService } from '../../../classes/services/UrlService';
import { LOADING_STATUS } from '../../../models/fasta.models';
import type { FastaDataStore } from '../../../stores/fastaDataStore';
import { UrlUtil } from '../../../utils/UrlUtil';
import { ResourceFetchUtil } from '../../../utils/ResourceFetchUtil';
import type { FastaDataImportDialogRefMethods } from '../FastaDataImportDialog';
import { FastaDataImportDialog } from '../FastaDataImportDialog';
import { ErrorUtil } from '../../../utils/ErrorUtil';
import { LoculusService } from '../../../classes/services/LoculusService';
import { useConfig } from '../../../hooks/useConfig';
import type { FastaTransferData } from '../../../hooks/useFastaDataTransfer';
import { useFastaDataTransfer } from '../../../hooks/useFastaDataTransfer';


export type FastaDataImportDialogLoaderProps = {
  extraActions?: DialogAction[];
  fastaDescription?: string;
  store: StoreApi<FastaDataStore>;
};

export const FastaDataImportDialogLoader = ({ extraActions, fastaDescription, store }: FastaDataImportDialogLoaderProps) => {
  const config = useConfig();
  const setData = useStore(store, (state) => state.setData);
  const setLoadingStatus = useStore(store, (state) => state.setLoadingStatus);
  const fastaDataImportDialogRef = useRef<FastaDataImportDialogRefMethods>(null);

  const onDataReceived = useCallback(async ({ fasta, metaData }: FastaTransferData) => {
    await setData(fasta, metaData);
    fastaDataImportDialogRef.current?.close();
  }, [setData]);
  useFastaDataTransfer({
    allowedPostMessageOrigins: config.allowedPostMessageOrigins,
    onDataReceived,
  });

  useEffect(() => {
    const removers = [
      // eslint-disable-next-line @eslint-react/web-api-no-leaked-event-listener
      container.resolve(FastaDataEventBusService).addEventListener('onShowImportDialog', (initialErrorMessage?: string) => {
        fastaDataImportDialogRef.current?.open(initialErrorMessage ? { initialErrorMessage } : undefined);
      }),
      // eslint-disable-next-line @eslint-react/web-api-no-leaked-event-listener
      container.resolve(FastaDataEventBusService).addEventListener('onCloseImportDialog', () => {
        fastaDataImportDialogRef.current?.close();
      }),
    ];
    return () => {
      removers.forEach((remove) => remove());
    };
  }, []);

  useEffect(() => {
    const handleMessage = async (event: MessageEvent<unknown>) => {
      if (
        !config.allowedPostMessageOrigins?.includes(event.origin)
        ||
        event.source !== window.opener
        || typeof event.data !== 'object'
        || event.data === null
        || !('type' in event.data)
        || event.data.type !== 'import-data'
        || !('fasta' in event.data)
        || typeof event.data.fasta !== 'string'
      ) {
        if (!config.allowedPostMessageOrigins?.length) {
          console.warn(`Message received from ${event.origin} but no allowed origins are configured in 'config.allowedPostMessageOrigins'.`);
        } else {
          console.warn(`Invalid message received. Check that ${event.origin} is one of ${config.allowedPostMessageOrigins?.join(', ')}.`);
        }
        return;
      }

      const metaData = 'metaData' in event.data && typeof event.data.metaData === 'string'
        ? event.data.metaData
        : undefined;
      await setData(event.data.fasta, metaData);
      fastaDataImportDialogRef.current?.close();
    };
    window.addEventListener('message', handleMessage);
    const openerWindow = window.opener as null | Window;
    openerWindow?.postMessage({ type: 'data-receiver-ready' }, '*');

    return () => {
      window.removeEventListener('message', handleMessage);
    };
  }, [config.allowedPostMessageOrigins, setData]);

  useEffect(() => {
    // Scan URL parameters for deep-linking
    const { inputFastaUrl, inputMetadataUrl } = UrlService.getParamsFromUrl(window.location.href);

    const fetchFasta = async () => {
      if (!inputFastaUrl) {
        throw new Error('Invalid input-fasta URL.');
      }
      const fastaText = await ResourceFetchUtil.fetchText(inputFastaUrl, 'FASTA');
      if (!fastaText.trim()) {
        setLoadingStatus(LOADING_STATUS.ERROR);
        throw new Error('The input-fasta URL returned no sequence data. Check that the URL and requested accession(s) are correct.');
      }
      return fastaText;
    };

    const fetchMetadata = async () => {
      if (!inputMetadataUrl) {
        return undefined;
      }
      try {
        return await ResourceFetchUtil.fetchText(inputMetadataUrl, 'Metadata');
      } catch (metaErr) {
        console.warn('[App] Failed to auto-fetch metadata:', metaErr);
        return undefined;
      }
    };

    const loadDeepLinkedData = async () => {
      setLoadingStatus(LOADING_STATUS.LOADING);
      try {
        const fastaText = await fetchFasta();
        const metaText = await fetchMetadata();
        await setData(fastaText, metaText);
      } catch (fastaErr) {
        console.error('[App] Failed to auto-load FASTA:', fastaErr);
        const message = fastaErr instanceof Error ? fastaErr.message : 'Failed to auto-load FASTA from the provided URL.';
        container.resolve(FastaDataEventBusService).emit('onShowImportDialog', message);
      }
    };

    const handleDeepLinking = async () => {
      if (inputFastaUrl) {
        await loadDeepLinkedData();
        return;
      }
      // PV1-02: Show data loading modal if no data provided via URL query params
      container.resolve(FastaDataEventBusService).emit('onShowImportDialog');
    };

    void handleDeepLinking();
  }, [setData, setLoadingStatus]);

  const handleError = useCallback((errorMessage: string) => {
    fastaDataImportDialogRef.current?.close();
    container.resolve(FastaDataEventBusService).emit('onShowImportDialog', errorMessage);
  }, []);

  const onDataChange = useCallback(async (fastaContent: string, metadataContent?: string) => {
    try {
      await setData(fastaContent, metadataContent);
      fastaDataImportDialogRef.current?.close();
    } catch (e) {
      handleError(ErrorUtil.getErrorMessage(e, 'Unknown error'));
    } finally {
      // clear any search params from the URL
      UrlUtil.clearSearchParams();
      container.resolve(LoculusService).clear();
    }
  }, [handleError, setData]);

  const onError = useCallback((errorMessage: unknown) => {
    handleError(ErrorUtil.getErrorMessage(errorMessage, 'Unknown error'));
  }, [handleError]);

  return (
    <FastaDataImportDialog
      extraActions={extraActions}
      fastaDescription={fastaDescription}
      onDataChange={onDataChange}
      onError={onError}
      ref={fastaDataImportDialogRef}
    />
  );
};
