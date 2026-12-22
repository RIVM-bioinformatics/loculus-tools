import {
  Alert,
  AlertTitle,
  Box,
  Button,
  CircularProgress,
  Container,
  LinearProgress,
  Table,
  TableBody,
  TableCell,
  TableContainer,
  TableHead,
  TableRow,
  Typography,
} from '@mui/material';
import { LoculusService } from '@rivm-loculus-tools/common-frontend/classes/services/LoculusService';
import { UrlService } from '@rivm-loculus-tools/common-frontend/classes/services/UrlService';
import { MetaDataUtil } from '@rivm-loculus-tools/common-frontend/utils/MetaDataUtil';
import { ResourceFetchUtil } from '@rivm-loculus-tools/common-frontend/utils/ResourceFetchUtil';
import {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  useSyncExternalStore,
} from 'react';
import { container } from 'tsyringe';
import type { Submission } from '@rivm-loculus-tools/common-frontend/classes/services/LoculusService';

const fetchNonEmptyText = async (label: string, url: string, signal: AbortSignal): Promise<string> => {
  const content = await ResourceFetchUtil.fetchText(url, label, signal);
  if (!content.trim()) {
    throw new Error(`The ${label} URL returned no data.`);
  }
  return content;
};

export const Propagator = () => {
  const loculusService = useMemo(() => container.resolve(LoculusService), []);
  const urlParams = useMemo(() => UrlService.getParamsFromUrl(window.location.href), []);
  const loadAbortControllerRef = useRef<AbortController | null>(null);
  const submitAbortControllerRef = useRef<AbortController | null>(null);
  const [submission, setSubmission] = useState<null | Submission>(null);
  const [submissionUrl, setSubmissionUrl] = useState('');
  const [isLoading, setIsLoading] = useState(true);
  const [loadError, setLoadError] = useState<null | string>(null);
  const [hasSubmitError, setHasSubmitError] = useState(false);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [didSubmit, setDidSubmit] = useState(false);
  const [wasCancelled, setWasCancelled] = useState(false);

  const isAuthenticated = useSyncExternalStore(
    useCallback((onStoreChange) => loculusService.subscribe(onStoreChange), [loculusService]),
    useCallback(() => loculusService.data.authenticated, [loculusService]),
    () => false,
  );
  const isAuthenticationInitialized = useSyncExternalStore(
    useCallback((onStoreChange) => loculusService.subscribe(onStoreChange), [loculusService]),
    useCallback(() => loculusService.data.initialized, [loculusService]),
    () => false,
  );

  useEffect(() => {
    const abortController = new AbortController();
    loadAbortControllerRef.current = abortController;

    const loadSubmissionPreview = async () => {
      try {
        const { inputFastaUrl, inputMetadataUrl, returnUrl, targetOrganism } = urlParams;
        if (!inputFastaUrl || !inputMetadataUrl) {
          throw new Error('Both input-fasta and input-metadata URL parameters are required.');
        }
        if (!returnUrl || !targetOrganism?.trim()) {
          throw new Error('The return-url and target-organism URL parameters are required.');
        }

        const [fasta, metadataText] = await Promise.all([
          fetchNonEmptyText('FASTA', inputFastaUrl, abortController.signal),
          fetchNonEmptyText('Metadata', inputMetadataUrl, abortController.signal),
        ]);
        const metaData = MetaDataUtil.parseTsv(metadataText);
        if (metaData.error) {
          throw new Error(metaData.error);
        }

        const preparedSubmission = LoculusService.createSubmission(fasta, metaData);
        const preparedSubmissionUrl = LoculusService.createSubmissionUrl(
          returnUrl,
          targetOrganism,
          preparedSubmission.groupId,
        );
        setSubmission(preparedSubmission);
        setSubmissionUrl(preparedSubmissionUrl);
      } catch (error: unknown) {
        if (!abortController.signal.aborted) {
          setLoadError(error instanceof Error ? error.message : 'Unable to prepare submission.');
        }
      } finally {
        if (!abortController.signal.aborted) {
          setIsLoading(false);
        }
      }
    };

    void loadSubmissionPreview();
    return () => {
      abortController.abort();
      loadAbortControllerRef.current = null;
    };
  }, [urlParams]);

  useEffect(() => () => {
    submitAbortControllerRef.current?.abort();
  }, []);

  const onSubmit = useCallback(async () => {
    if (!submission || !urlParams.returnUrl || !urlParams.targetOrganism || !isAuthenticated) {
      return;
    }

    const abortController = new AbortController();
    submitAbortControllerRef.current = abortController;
    setHasSubmitError(false);
    setIsSubmitting(true);

    try {
      await loculusService.submitSequences(
        submission,
        urlParams.returnUrl,
        urlParams.targetOrganism,
        abortController,
      );
      setDidSubmit(true);
    } catch {
      if (!abortController.signal.aborted) {
        setHasSubmitError(true);
      }
    } finally {
      if (!abortController.signal.aborted) {
        submitAbortControllerRef.current = null;
        setIsSubmitting(false);
      }
    }
  }, [isAuthenticated, loculusService, submission, urlParams.returnUrl, urlParams.targetOrganism]);

  const onClose = useCallback(() => {
    window.close();
  }, []);

  const onCancel = useCallback(() => {
    loadAbortControllerRef.current?.abort();
    submitAbortControllerRef.current?.abort();
    setIsSubmitting(false);
    setWasCancelled(true);
    onClose();
  }, [onClose]);

  const metadataRows = useMemo(() => {
    if (!submission) {
      return { columns: [], rows: [] };
    }

    const [header, ...rows] = submission.metadata.split(/\r?\n/);
    return {
      columns: header?.split('\t') ?? [],
      rows: rows.filter((row) => row.length > 0).map((row) => row.split('\t')),
    };
  }, [submission]);
  const idColumnIndex = metadataRows.columns.indexOf('id');

  return (
    <Container
      maxWidth={'xl'}
      sx={{
        display: 'grid',
        gridTemplateColumns: 'minmax(0, 1fr)',
        gridTemplateRows: 'max-content minmax(0, 1fr)',
        height: '100%',
        minHeight: 0,
        paddingBottom: 2,
        paddingTop: 2,
      }}
    >
      <Typography
        component={'h1'}
        variant={'h4'}
      >
        {'Propagate Loculus data'}
      </Typography>
      <Box sx={{ display: 'flex', flexDirection: 'column', minHeight: 0, minWidth: 0 }}>
        {isSubmitting && (
          <Box sx={{ display: 'grid', gap: 1, marginTop: 1 }}>
            {submission && (
              <Typography>
                {`Submitting ${submission.sequenceCount} sequence${submission.sequenceCount === 1 ? '' : 's'} to "${urlParams.targetOrganism}"…`}
              </Typography>
            )}
            <LinearProgress />
          </Box>
        )}
        {!isSubmitting && didSubmit && submission && (
          <>
            <Alert
              severity={'success'}
              sx={{ marginTop: 1 }}
            >
              {`${submission.sequenceCount} sequence${submission.sequenceCount === 1 ? '' : 's'} submitted successfully.`}
            </Alert>
            <Box sx={{ display: 'flex', justifyContent: 'flex-end', paddingY: 1 }}>
              <Button
                onClick={onClose}
                variant={'contained'}
              >
                {'Close'}
              </Button>
            </Box>
          </>
        )}
        {!isSubmitting && !didSubmit && !isAuthenticated && !isAuthenticationInitialized && (
          <Alert
            severity={'warning'}
            sx={{ marginTop: 1 }}
          >
            <AlertTitle>
              {'Authentication in progress'}
            </AlertTitle>
            {'Waiting for authentication with Loculus to initialize.'}
          </Alert>
        )}
        {!isSubmitting && !didSubmit && !isAuthenticated && isAuthenticationInitialized && (
          <Alert
            severity={'error'}
            sx={{ marginTop: 1 }}
          >
            <AlertTitle>
              {'Authentication error'}
            </AlertTitle>
            {'You must be authenticated with Loculus to submit. Log in to Loculus in another tab, then reload this page.'}
          </Alert>
        )}
        {!isSubmitting && !didSubmit && isAuthenticated && (
          <>
            {isLoading && (
              <Box sx={{ alignItems: 'center', display: 'flex', gap: 1 }}>
                <CircularProgress size={20} />
                <Typography>
                  {'Loading FASTA and metadata preview…'}
                </Typography>
              </Box>
            )}
            {loadError && (
              <Alert
                severity={'error'}
                sx={{ marginTop: 1 }}
              >
                <AlertTitle>
                  {'Submission preparation error'}
                </AlertTitle>
                {loadError}
              </Alert>
            )}
            {submission && (
              <>
                <Typography>
                  {`${submission.sequenceCount} sequence(s) will be submitted to target organism "${urlParams.targetOrganism}".`}
                </Typography>
                <Alert
                  severity={'info'}
                  sx={{
                    marginTop: 1,
                  }}
                >
                  <AlertTitle>
                    {'Submission destination'}
                  </AlertTitle>
                  <Typography
                    component={'code'}
                    sx={{ overflowWrap: 'anywhere' }}
                  >
                    {submissionUrl}
                  </Typography>
                </Alert>
                {hasSubmitError && (
                  <Alert
                    severity={'error'}
                    sx={{
                      marginTop: 1,
                    }}
                  >
                    {'Error - Failed to upload sequences'}
                  </Alert>
                )}
                {wasCancelled && (
                  <Alert
                    severity={'info'}
                    sx={{
                      marginTop: 1,
                    }}
                  >
                    <AlertTitle>
                      {'Cancelled'}
                    </AlertTitle>
                    {'No submission was made.'}
                  </Alert>
                )}
                <TableContainer
                  sx={{ flexShrink: 1, marginTop: 1, maxHeight: '100%', maxWidth: '100%', minHeight: 0, minWidth: 0, overflow: 'auto', width: '100%' }}
                >
                  <Table
                    size={'small'}
                    stickyHeader
                    sx={{ maxWidth: '100%', tableLayout: 'fixed', whiteSpace: 'nowrap', width: '100%' }}
                  >
                    <TableHead>
                      <TableRow>
                        {metadataRows.columns.map((column) => (
                          <TableCell key={column}>
                            {column}
                          </TableCell>
                        ))}
                      </TableRow>
                    </TableHead>
                    <TableBody>
                      {metadataRows.rows.map((row) => (
                        <TableRow key={row[idColumnIndex]}>
                          {metadataRows.columns.map((column, columnIndex) => (
                            <TableCell key={column}>
                              {row[columnIndex] ?? ''}
                            </TableCell>
                          ))}
                        </TableRow>
                      ))}
                    </TableBody>
                  </Table>
                </TableContainer>
              </>
            )}
            <Box sx={{ display: 'flex', flexShrink: 0, gap: 1, justifyContent: 'flex-end', paddingY: 1 }}>
              <Button
                disabled={isSubmitting || didSubmit || wasCancelled}
                onClick={onCancel}
                variant={'outlined'}
              >
                {'Cancel'}
              </Button>
              <Button
                disabled={isLoading || !submission || !isAuthenticated || isSubmitting || didSubmit || wasCancelled}
                onClick={onSubmit}
                variant={'contained'}
              >
                {'OK'}
              </Button>
            </Box>
          </>
        )}
      </Box>
    </Container>
  );
};
