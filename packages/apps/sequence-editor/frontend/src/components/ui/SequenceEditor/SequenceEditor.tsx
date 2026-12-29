import { container } from 'tsyringe';
import type {
  MouseEvent as ReactMouseEvent,
  UIEvent,
} from 'react';
import {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
} from 'react';
import {
  Box,
  useTheme,
} from '@mui/material';
import { Subject } from '@gen-epix/ui-core/classes/Subject';
import { useDebouncedCallback } from 'use-debounce';
import { DevicePixelRatioService } from '@gen-epix/ui-core/classes/services/DevicePixelRatioService';
import { KeyboardShortcutService } from '@gen-epix/ui-core/classes/services/KeyboardShortcutService';
import { useStore } from 'zustand';
import { ExportUtil } from '@rivm-loculus-tools/common-frontend/utils/ExportUtil';
import type { UploadToLoculusModalRefMethods } from '@rivm-loculus-tools/common-frontend/components/loculus/UploadToLoculusModal';
import { UploadToLoculusModal } from '@rivm-loculus-tools/common-frontend/components/loculus/UploadToLoculusModal';
import { WindowService } from '@gen-epix/ui-core/classes/services/WindowService';
import { useConfig } from '@rivm-loculus-tools/common-frontend/hooks/useConfig';
import { useFastaDataTransfer } from '@rivm-loculus-tools/common-frontend/hooks/useFastaDataTransfer';

import { EditorWorkerService } from '../../../classes/services/EditorWorkerService';
import { SequenceEditorEventBusService } from '../../../classes/services/SequenceEditorEventBusService';
import type {
  DataModificationResult,
  EditorAssembly,
  EditorPathProperties,
  EditorSelection,
  EngineMeta,
  EngineSearchResult,
  EngineViewportResult,
  GridGeometry,
  GridRangeWithRowNames,
  GridRangeWithViewportResults,
  VisibleGridRangeWithArguments,
} from '../../../models/editor.models';
import {
  EDITOR_DIRECTION,
  EDITOR_PATH_PROPERTIES_TYPE,
  READING_MODE,
} from '../../../models/editor.models';
import {
  DEFAULT_GRID_GEOMETRY,
  IUPAC_KEYS,
  KEYBOARD_SHORTCUTS,
  MIN_LABEL_WIDTH,
} from '../../../constants';
import { SequenceEditorUtil } from '../../../utils/SequenceEditorUtil';
import { EngineErrorUtil } from '../../../utils/EngineErrorUtil';
import { sequenceEditorStore } from '../../../stores/sequenceEditorStore';
import { SequenceEditorSearchBar } from '../SequenceEditorSearchBar';
import type { SequenceEditorRealignModalRefMethods } from '../SequenceEditorRealignModal';
import { SequenceEditorRealignModal } from '../SequenceEditorRealignModal';
import type { SequenceEditorConfig } from '../../../models/config.models';
import { SequenceEditorMenu } from '../SequenceEditorMenu';
import { SequenceActionsBar } from '../SequenceActionsBar';

import { SequenceEditorStatusBar } from './SequenceEditorStatusBar';
import type { SequenceEditorGotoPositionDialogRefMethods } from './SequenceEditorGotoPositionDialog';
import { SequenceEditorGotoPositionDialog } from './SequenceEditorGotoPositionDialog';

export const SequenceEditor = () => {
  const config = useConfig<SequenceEditorConfig>();
  const transferFastaData = useFastaDataTransfer();
  const isRealigning = useStore(sequenceEditorStore, (state) => state.isRealigning);
  const rawFasta = useStore(sequenceEditorStore, (state) => state.rawFasta);
  const setEngineMeta = useStore(sequenceEditorStore, (state) => state.setEngineMeta);
  const setSelection = useStore(sequenceEditorStore, (state) => state.setSelection);
  const uploadToLoculusModalRef = useRef<null | UploadToLoculusModalRefMethods>(null);
  const sequenceEditorGotoPositionDialogRef = useRef<null | SequenceEditorGotoPositionDialogRefMethods>(null);
  const sequenceEditorRealignModalRef = useRef<null | SequenceEditorRealignModalRefMethods>(null);
  const editorService = useMemo(() => container.resolve(EditorWorkerService), []);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const editorAssemblyRef = useRef<EditorAssembly | null>(null);
  const labelResizeRef = useRef<{ startLabelWidth: number; startX: number } | null>(null);
  const selectionDragRef = useRef<EditorPathProperties | null>(null);
  const selectionAnchorRef = useRef<EditorPathProperties | null>(null);
  const containerRef = useRef<HTMLDivElement>(null);
  const scrollContainerRef = useRef<HTMLDivElement>(null);
  const scrollbarSpacerRef = useRef<HTMLDivElement>(null);
  const [containerDimensions, setContainerDimensions] = useState<{ height: number; width: number }>({ height: 0, width: 0 });
  const [devicePixelRatio, setDevicePixelRatio] = useState(() => container.resolve(DevicePixelRatioService).data);
  const verticalScrollBarSizeRef = useRef(0);
  const horizontalScrollBarSizeRef = useRef(0);
  const scrollSubject = useMemo(() => new Subject<{ scrollLeft: number; scrollTop: number }>({ scrollLeft: 0, scrollTop: 0 }), []);
  const containerDimensionsRef = useRef(containerDimensions);
  const metaSubject = useMemo(() => new Subject<EngineMeta | null>(null), []);
  const visibleRangeSubject = useMemo(() => new Subject<null | VisibleGridRangeWithArguments>(null), []);
  const cachedGridRangeWithViewPortResultRef = useRef<GridRangeWithViewportResults | null>(null);
  const cachedGridRangeWithRowNamesRef = useRef<GridRangeWithRowNames | null>(null);
  const geometrySubject = useMemo(() => new Subject<GridGeometry>(DEFAULT_GRID_GEOMETRY), []);
  const selectionSubject = useMemo(() => new Subject<EditorSelection | null>(null), []);
  const initialSelectionRef = useRef<EditorSelection | null>(null);
  const visibleRangeRequestRef = useRef(0);
  const pendingVisibleRangeRef = useRef<null | VisibleGridRangeWithArguments>(null);
  const processingVisibleRangeRef = useRef(false);
  const theme = useTheme();

  useEffect(() => {
    if (isRealigning) {
      sequenceEditorRealignModalRef.current?.open();
    } else {
      sequenceEditorRealignModalRef.current?.close();
    }
  }, [isRealigning]);

  const updateScrollbars = useCallback(() => {
    const spacer = scrollbarSpacerRef.current;
    if (!spacer) {
      return;
    }

    const geometry = geometrySubject.data;
    const meta = metaSubject.data;
    if (geometry && meta) {
      const alignmentWidth = SequenceEditorUtil.getDisplayAlignmentWidth(
        meta.alignmentWidth,
        sequenceEditorStore.getState().readingMode,
      );
      const horizontalSize = geometry.labelWidth + geometry.cellWidth + alignmentWidth * geometry.cellWidth;
      const verticalSize = geometry.rulerHeight + meta.sequenceCount * geometry.cellHeight;
      if (horizontalScrollBarSizeRef.current !== horizontalSize) {
        horizontalScrollBarSizeRef.current = horizontalSize;
      }
      if (verticalScrollBarSizeRef.current !== verticalSize) {
        verticalScrollBarSizeRef.current = verticalSize;
      }
    }

    const { height, width } = containerDimensionsRef.current;
    const spacerWidth = `${Math.max(horizontalScrollBarSizeRef.current, width)}px`;
    const spacerHeight = `${Math.max(verticalScrollBarSizeRef.current, height)}px`;
    if (spacer.style.width !== spacerWidth) {
      spacer.style.width = spacerWidth;
    }
    if (spacer.style.height !== spacerHeight) {
      spacer.style.height = spacerHeight;
    }
  }, [geometrySubject, metaSubject]);

  const updateMeta = useCallback(async (abortSignal?: AbortSignal) => {
    const metaCommand = container.resolve(EditorWorkerService).getMetaData(abortSignal);
    const meta = await metaCommand;
    if (metaCommand.abortSignal?.aborted) {
      return null;
    }
    metaSubject.next(meta);
    return meta;
  }, [metaSubject]);

  const updateVisibleRange = useCallback(() => {
    const geometry = geometrySubject.data;
    const meta = metaSubject.data;
    if (!meta || !geometry) {
      return;
    }
    const { scrollLeft, scrollTop } = scrollSubject.data;
    const { height, width } = containerDimensionsRef.current;
    const alignmentWidth = SequenceEditorUtil.getDisplayAlignmentWidth(
      meta.alignmentWidth,
      sequenceEditorStore.getState().readingMode,
    );
    const visibleRange = SequenceEditorUtil.getVisibleGridRange({
      geometry,
      numCols: alignmentWidth,
      numRows: meta.sequenceCount,
      scrollLeft,
      scrollTop,
      viewportHeight: height,
      viewportWidth: width,
    });
    visibleRangeSubject.next({
      geometry,
      scrollLeft,
      scrollTop,
      viewportHeight: height,
      viewportWidth: width,
      visibleGridRange: visibleRange,
    });
  }, [geometrySubject, metaSubject, scrollSubject, visibleRangeSubject]);

  const updateDimensionsDebounced = useDebouncedCallback((width: number, height: number) => {
    setContainerDimensions({ height, width });
  }, 0, { trailing: true });

  useEffect(() => {
    containerDimensionsRef.current = containerDimensions;
    updateScrollbars();
    updateVisibleRange();
  }, [containerDimensions, updateScrollbars, updateVisibleRange]);

  const maxLabelWidth = containerDimensions.width > 0 ? containerDimensions.width / 2 : MIN_LABEL_WIDTH;
  const getSelectionAnchor = (selection: EditorSelection | null): EditorPathProperties | null => {
    if (selection?.rows?.length) {
      return {
        row: selection.rows[0],
        type: EDITOR_PATH_PROPERTIES_TYPE.LABEL,
      };
    }
    if (selection?.cols?.length) {
      return {
        col: selection.cols[0],
        type: EDITOR_PATH_PROPERTIES_TYPE.RULER,
      };
    }
    return null;
  };

  const onBeforeReadingViewChange = useCallback((readingMode: READING_MODE, prevReadingMode: READING_MODE, readingFrame: number, prevReadingFrame: number) => {
    if (SequenceEditorUtil.shouldClearSearchOnReadingModeChange(readingMode, prevReadingMode)) {
      sequenceEditorStore.getState().setSearchQuery('');
      container.resolve(SequenceEditorEventBusService).emit('onSearch', '');
    }

    if (
      readingMode === READING_MODE.AMINO_ACIDS
      && readingMode === prevReadingMode
      && readingFrame !== prevReadingFrame
    ) {
      const selection = selectionSubject.data;
      const meta = metaSubject.data;
      if (selection && meta) {
        const alignedSelection = SequenceEditorUtil.getAminoAcidAlignedSelection(
          selection,
          readingFrame,
          meta.alignmentWidth,
        );
        selectionSubject.next(alignedSelection);
        selectionAnchorRef.current = getSelectionAnchor(alignedSelection);
        initialSelectionRef.current = alignedSelection;
        selectionDragRef.current = null;
      }
      return;
    }

    if (readingMode === prevReadingMode) {
      return;
    }
    if (!SequenceEditorUtil.shouldClearSelectionOnReadingViewChange(selectionSubject.data)) {
      return;
    }

    selectionSubject.next(null);
    selectionAnchorRef.current = null;
    initialSelectionRef.current = null;
    selectionDragRef.current = null;
  }, [metaSubject, selectionSubject]);

  useEffect(() => {
    const removers = [
      metaSubject.subscribe(data => {
        setEngineMeta(data);
      }),
      selectionSubject.subscribe(data => {
        setSelection(data);
      }),
    ];
    return () => {
      removers.forEach(remove => remove());
      sequenceEditorStore.getState().setLatestMessage(null);
      setEngineMeta(null);
      setSelection(null);
    };
  }, [metaSubject, selectionSubject, setEngineMeta, setSelection]);

  useEffect(() => {
    if (containerDimensions.width <= 0) {
      return;
    }
    const geometry = geometrySubject.data;
    if (geometry.labelWidth > maxLabelWidth) {
      geometrySubject.next({
        ...geometry,
        labelWidth: maxLabelWidth,
      });
    }
  }, [containerDimensions.width, geometrySubject, maxLabelWidth]);


  // Observe the scroll container itself (not its outer wrapper) so contentRect
  // reflects the area actually visible past the always-on scrollbar gutter.
  useEffect(() => {
    const element = scrollContainerRef.current;
    if (!element) {
      return;
    }
    const observer = new ResizeObserver(([entry]) => {
      if (!entry) {
        return;
      }
      const height = Math.max(1, entry.contentRect.height);
      const width = Math.max(1, entry.contentRect.width);
      updateDimensionsDebounced(width, height);

    });
    observer.observe(element);
    return () => observer.disconnect();
  }, [editorService, updateDimensionsDebounced]);

  useEffect(() => {
    const abortController = new AbortController();
    const perform = async () => {
      cachedGridRangeWithViewPortResultRef.current = null;
      cachedGridRangeWithRowNamesRef.current = null;
      scrollSubject.next({ scrollLeft: 0, scrollTop: 0 });
      selectionSubject.next(null);
      selectionAnchorRef.current = null;
      const initializeCommand = editorService.initialize(abortController.signal);
      await initializeCommand;
      if (initializeCommand.abortSignal?.aborted) {
        return;
      }
      const resetCommand = editorService.reset(abortController.signal);
      await resetCommand;
      if (resetCommand.abortSignal?.aborted) {
        return;
      }
      const loadCommand = editorService.loadFasta(rawFasta, abortController.signal);
      await loadCommand;
      if (loadCommand.abortSignal?.aborted) {
        return;
      }
      await updateMeta(abortController.signal);
    };
    perform().catch((error) => {
      if (!abortController.signal.aborted) {
        console.error(error);
      }
    });
    return () => abortController.abort();
  }, [editorService, rawFasta, scrollSubject, selectionSubject, updateMeta, updateVisibleRange]);

  useEffect(() => {
    let animationFrame: null | number = null;
    let isActive = true;
    let activeAbortController: AbortController | null = null;
    let searchResult: EngineSearchResult | null = null;
    let searchResultHighlightedIndex: null | number = null;

    const processVisibleRange = async (): Promise<void> => {
      if (!isActive || processingVisibleRangeRef.current) {
        return;
      }
      processingVisibleRangeRef.current = true;

      try {
        while (isActive && pendingVisibleRangeRef.current) {
          const visibleGridRangeWithArguments = pendingVisibleRangeRef.current;
          pendingVisibleRangeRef.current = null;
          const requestId = visibleRangeRequestRef.current;
          const abortController = activeAbortController;
          if (!abortController || abortController.signal.aborted) {
            return;
          }

          if (!cachedGridRangeWithRowNamesRef.current || !SequenceEditorUtil.isWithinGridRange({
            cachedGridRange: cachedGridRangeWithRowNamesRef.current.range,
            visibleGridRange: visibleGridRangeWithArguments.visibleGridRange.visible,
          })) {
            const rowNames: string[] = [];
            for (let i = visibleGridRangeWithArguments.visibleGridRange.cache.startRow; i <= visibleGridRangeWithArguments.visibleGridRange.cache.endRow; i++) {
              const nameCommand = editorService.name(i, abortController.signal);
              rowNames.push(await nameCommand);
              if (nameCommand.abortSignal?.aborted) {
                return;
              }
            }

            if (!isActive || abortController.signal.aborted) {
              return;
            }
            cachedGridRangeWithRowNamesRef.current = {
              range: visibleGridRangeWithArguments.visibleGridRange.cache,
              rowNames,
            };
          }

          const cachedViewportRange = cachedGridRangeWithViewPortResultRef.current?.range;
          if (!cachedViewportRange || !SequenceEditorUtil.isWithinGridRange({
            cachedGridRange: cachedViewportRange,
            visibleGridRange: visibleGridRangeWithArguments.visibleGridRange.visible,
          })) {
            const bounds = {
              endCol: visibleGridRangeWithArguments.visibleGridRange.cache.endCol,
              endRow: visibleGridRangeWithArguments.visibleGridRange.cache.endRow,
              startCol: visibleGridRangeWithArguments.visibleGridRange.cache.startCol,
              startRow: visibleGridRangeWithArguments.visibleGridRange.cache.startRow,
            };
            const { readingFrame, readingMode } = sequenceEditorStore.getState();
            const viewportReadingFrame = readingMode !== READING_MODE.NUCLEOTIDE
              ? readingFrame
              : undefined;
            const viewportCommand = readingMode === READING_MODE.AMINO_ACIDS_CONDENSED
              ? editorService.translate(bounds, readingFrame, abortController.signal)
              : editorService.viewport(
                bounds,
                viewportReadingFrame,
                abortController.signal,
              );
            const viewportResult = await viewportCommand;
            if (!isActive || viewportCommand.abortSignal?.aborted) {
              return;
            }
            cachedGridRangeWithViewPortResultRef.current = {
              range: visibleGridRangeWithArguments.visibleGridRange.cache,
              viewportResult,
            };
          }

          if (requestId !== visibleRangeRequestRef.current) {
            continue;
          }
          const storeState = sequenceEditorStore.getState();
          const cachedViewport = cachedGridRangeWithViewPortResultRef.current;
          let diffHighlightingReferenceRowResult: EngineViewportResult | null = null;
          if (storeState.isDiffHighlightingEnabled && cachedViewport) {
            const { viewportResult } = cachedViewport;
            const referenceRow = storeState.diffHighlightingReferenceRow;
            const referenceRowIsVisible = referenceRow >= viewportResult.startRow
              && referenceRow < viewportResult.startRow + viewportResult.rows;
            if (referenceRowIsVisible) {
              diffHighlightingReferenceRowResult = viewportResult;
            } else if (viewportResult.cols > 0) {
              const cachedReferenceRowResult = cachedViewport.diffHighlightingReferenceRowResult;
              if (
                cachedReferenceRowResult?.startRow === referenceRow
                && cachedReferenceRowResult.startCol === viewportResult.startCol
                && cachedReferenceRowResult.cols === viewportResult.cols
              ) {
                diffHighlightingReferenceRowResult = cachedReferenceRowResult;
              } else {
                const overlayReadingFrame = storeState.readingMode !== READING_MODE.NUCLEOTIDE
                  ? storeState.readingFrame
                  : undefined;
                const referenceRowBounds = {
                  endCol: viewportResult.startCol + viewportResult.cols - 1,
                  endRow: referenceRow,
                  startCol: viewportResult.startCol,
                  startRow: referenceRow,
                };
                const referenceRowCommand = storeState.readingMode === READING_MODE.AMINO_ACIDS_CONDENSED
                  ? editorService.translate(referenceRowBounds, storeState.readingFrame, abortController.signal)
                  : editorService.viewport(referenceRowBounds, overlayReadingFrame, abortController.signal);
                const referenceRowResult = await referenceRowCommand;
                if (!isActive || referenceRowCommand.abortSignal?.aborted) {
                  return;
                }
                if (requestId !== visibleRangeRequestRef.current) {
                  continue;
                }
                if (cachedGridRangeWithViewPortResultRef.current === cachedViewport) {
                  cachedGridRangeWithViewPortResultRef.current = {
                    ...cachedViewport,
                    diffHighlightingReferenceRowResult: referenceRowResult,
                  };
                }
                diffHighlightingReferenceRowResult = referenceRowResult;
              }
            }
          }
          if (requestId !== visibleRangeRequestRef.current) {
            continue;
          }
          if (animationFrame !== null) {
            cancelAnimationFrame(animationFrame);
          }
          animationFrame = requestAnimationFrame(() => {
            if (!isActive || requestId !== visibleRangeRequestRef.current) {
              return;
            }
            const drawState = sequenceEditorStore.getState();
            const drawViewportCache = cachedGridRangeWithViewPortResultRef.current;
            if (!canvasRef.current || !drawState.nucleotidePalette || !drawState.aminoAcidPalette || !drawViewportCache || !metaSubject.data || !cachedGridRangeWithRowNamesRef.current) {
              return;
            }
            if (drawState.isDiffHighlightingEnabled && !diffHighlightingReferenceRowResult) {
              return;
            }
            const drawMeta = metaSubject.data;
            editorAssemblyRef.current = SequenceEditorUtil.drawCanvas({
              aminoAcidPalette: drawState.aminoAcidPalette,
              canvasElement: canvasRef.current,
              devicePixelRatio: container.resolve(DevicePixelRatioService).data,
              diffHighlightingReferenceRow: drawState.diffHighlightingReferenceRow,
              diffHighlightingReferenceRowResult,
              geometry: visibleGridRangeWithArguments.geometry,
              isDiffHighlightingEnabled: drawState.isDiffHighlightingEnabled,
              meta: drawMeta
                ? {
                  ...drawMeta,
                  alignmentWidth: SequenceEditorUtil.getDisplayAlignmentWidth(
                    drawMeta.alignmentWidth,
                    drawState.readingMode,
                  ),
                }
                : drawMeta,
              nucleotidePalette: drawState.nucleotidePalette,
              readingFrame: drawState.readingFrame,
              readingMode: drawState.readingMode,
              rowNames: cachedGridRangeWithRowNamesRef.current.rowNames,
              rowNamesStartRow: cachedGridRangeWithRowNamesRef.current.range.startRow,
              scrollLeft: visibleGridRangeWithArguments.scrollLeft,
              scrollTop: visibleGridRangeWithArguments.scrollTop,
              searchResult,
              searchResultHighlightedIndex,
              selection: selectionSubject.data,
              viewport: drawViewportCache.viewportResult,
              viewportHeight: visibleGridRangeWithArguments.viewportHeight,
              viewportWidth: visibleGridRangeWithArguments.viewportWidth,
            });
          });
        }
      } catch (error) {
        if (!(error instanceof DOMException && error.name === 'AbortError')) {
          throw error;
        }
      } finally {
        processingVisibleRangeRef.current = false;
        if (isActive && pendingVisibleRangeRef.current) {
          void processVisibleRange();
        }
      }
    };

    const unsubscribeItems = [
      sequenceEditorStore.subscribe((state, prevState) => {
        let shouldProcess = false;
        if (state.searchResult !== prevState.searchResult) {
          searchResult = state.searchResult;
          shouldProcess = true;
        }
        if (state.searchResultHighlightedIndex !== prevState.searchResultHighlightedIndex) {
          searchResultHighlightedIndex = state.searchResultHighlightedIndex;
          SequenceEditorUtil.scrollToSearchResult({
            geometry: geometrySubject.data,
            readingFrame: state.readingFrame,
            readingMode: state.readingMode,
            scrollContainer: scrollContainerRef.current,
            searchResult: state.searchResult,
            searchResultHighlightedIndex: state.searchResultHighlightedIndex,
          });
          shouldProcess = true;
        }
        if (shouldProcess) {
          updateVisibleRange();
        }
      }),
      visibleRangeSubject.subscribe((visibleGridRangeWithArguments) => {
        if (!visibleGridRangeWithArguments) {
          return;
        }
        activeAbortController?.abort();
        activeAbortController = new AbortController();
        pendingVisibleRangeRef.current = visibleGridRangeWithArguments;
        visibleRangeRequestRef.current += 1;
        void processVisibleRange();
      }),
    ];
    return () => {
      isActive = false;
      activeAbortController?.abort();
      pendingVisibleRangeRef.current = null;
      if (animationFrame !== null) {
        cancelAnimationFrame(animationFrame);
      }
      visibleRangeRequestRef.current += 1;
      unsubscribeItems.forEach(unsubscribe => unsubscribe());
    };
  }, [editorService, geometrySubject, metaSubject, scrollSubject, selectionSubject, updateScrollbars, updateVisibleRange, visibleRangeSubject]);

  useEffect(() => {
    const unsubscribeItems = [
      sequenceEditorStore.subscribe((state, prevState) => {
        if (state.readingMode !== prevState.readingMode || state.readingFrame !== prevState.readingFrame) {
          cachedGridRangeWithViewPortResultRef.current = null;
          const scrollContainer = state.readingMode !== prevState.readingMode
            ? scrollContainerRef.current
            : null;
          const prevScrollLeft = scrollContainer?.scrollLeft;
          updateScrollbars();
          if (scrollContainer && prevScrollLeft !== undefined) {
            const scrollLeft = SequenceEditorUtil.getScrollLeftForReadingModeChange(
              prevScrollLeft,
              state.readingMode,
              prevState.readingMode,
            );
            if (scrollLeft !== prevScrollLeft) {
              scrollContainer.scrollLeft = scrollLeft;
              scrollSubject.next({
                scrollLeft: scrollContainer.scrollLeft,
                scrollTop: scrollContainer.scrollTop,
              });
            }
          }
          updateVisibleRange();
        }
        if (SequenceEditorUtil.shouldReapplySearchOnReadingFrameChange(state.readingFrame, prevState.readingFrame)) {
          container.resolve(SequenceEditorEventBusService).emit('onSearch', state.searchQuery);
        }
        if (state.nucleotidePalette !== prevState.nucleotidePalette || state.aminoAcidPalette !== prevState.aminoAcidPalette) {
          updateVisibleRange();
        }
        if (
          state.isDiffHighlightingEnabled !== prevState.isDiffHighlightingEnabled
          || state.diffHighlightingReferenceRow !== prevState.diffHighlightingReferenceRow
        ) {
          updateVisibleRange();
        }
      }),
      geometrySubject.subscribe(() => {
        updateScrollbars();
        updateVisibleRange();
      }),
      scrollSubject.subscribe(() => updateVisibleRange()),
      metaSubject.subscribe((data) => {
        if (data) {
          updateScrollbars();
          updateVisibleRange();
        }
      }),
      selectionSubject.subscribe(() => updateVisibleRange()),
      container.resolve(DevicePixelRatioService).subscribe((nextDevicePixelRatio) => {
        setDevicePixelRatio(nextDevicePixelRatio);
        updateScrollbars();
        updateVisibleRange();
      }),
    ];
    return () => {
      unsubscribeItems.forEach(unsubscribe => unsubscribe());
    };
  }, [editorService, geometrySubject, metaSubject, scrollSubject, selectionSubject, updateScrollbars, updateVisibleRange]);

  // Captures raw keyboard shortcuts and forwards them as bus events; business logic lives in the listener effect below.
  useEffect(() => {
    const mutateSelection = (event: KeyboardEvent) => {
      const base = event.key.toUpperCase();
      if (!IUPAC_KEYS.has(base)) {
        return;
      }
      event.preventDefault();
      container.resolve(SequenceEditorEventBusService).emit('onMutateSelection', base);
    };

    const register = (shortcut: typeof KEYBOARD_SHORTCUTS[string]) => container.resolve(KeyboardShortcutService).registerShortcut({
      callback: shortcut.callback,
      element: containerRef.current!,
      ...shortcut.shortcut,
    });

    const removers = [
      register(KEYBOARD_SHORTCUTS.copySelection),
      register(KEYBOARD_SHORTCUTS.deselect),

      // Expand selection with shift + arrow keys
      register(KEYBOARD_SHORTCUTS.expandSelectionLeft),
      register(KEYBOARD_SHORTCUTS.expandSelectionRight),
      register(KEYBOARD_SHORTCUTS.expandSelectionUp),
      register(KEYBOARD_SHORTCUTS.expandSelectionDown),

      // Move selection box with arrow keys
      register(KEYBOARD_SHORTCUTS.moveSelectionLeft),
      register(KEYBOARD_SHORTCUTS.moveSelectionRight),
      register(KEYBOARD_SHORTCUTS.moveSelectionUp),
      register(KEYBOARD_SHORTCUTS.moveSelectionDown),

      // Move rows vertically (one step)
      register(KEYBOARD_SHORTCUTS.moveRowUp),
      register(KEYBOARD_SHORTCUTS.moveRowDown),
      // Move rows vertically (top / bottom)
      register(KEYBOARD_SHORTCUTS.moveRowToStart),
      register(KEYBOARD_SHORTCUTS.moveRowToEnd),

      // Move cells horizontally
      register(KEYBOARD_SHORTCUTS.moveCellLeft),
      register(KEYBOARD_SHORTCUTS.moveCellRight),

      register(KEYBOARD_SHORTCUTS.scrollToLineStart),
      register(KEYBOARD_SHORTCUTS.scrollToLineEnd),
      register(KEYBOARD_SHORTCUTS.scrollPageUp),
      register(KEYBOARD_SHORTCUTS.scrollPageDown),

      register(KEYBOARD_SHORTCUTS.insertGap),
      register(KEYBOARD_SHORTCUTS.deleteBackward),
      register(KEYBOARD_SHORTCUTS.deleteSelection),
      register(KEYBOARD_SHORTCUTS.deleteRows),
      register(KEYBOARD_SHORTCUTS.deleteRowsMac),
      register(KEYBOARD_SHORTCUTS.deleteBase),
      register(KEYBOARD_SHORTCUTS.pasteFasta),

      // Undo (Cmd+Z / Ctrl+Z)
      register(KEYBOARD_SHORTCUTS.undo),
      // Redo (Cmd+Shift+Z / Ctrl+Shift+Z)
      register(KEYBOARD_SHORTCUTS.redo),

      // Goto Position Dialog (Cmd+G / Ctrl+G)
      register(KEYBOARD_SHORTCUTS.gotoPosition),

      container.resolve(KeyboardShortcutService).registerShortcut({ callback: mutateSelection, element: containerRef.current! }),
      container.resolve(KeyboardShortcutService).registerShortcut({ callback: mutateSelection, element: containerRef.current!, modifiers: [['Shift']] }),
    ];
    return () => {
      removers.forEach(callbackfn => callbackfn());
    };
  }, []);

  const preventMutations = useCallback(() => {
    const readingMode = sequenceEditorStore.getState().readingMode;
    if (readingMode === READING_MODE.AMINO_ACIDS || readingMode === READING_MODE.AMINO_ACIDS_CONDENSED) {
      sequenceEditorStore.getState().setLatestMessage('Editing is not allowed in amino acid reading mode.');
      return true;
    }
    return false;
  }, []);

  // Executes the editor actions for the keyboard shortcuts emitted via the event bus.
  useEffect(() => {
    const execute = async (args: {
      abortSignal?: AbortSignal;
      command: () => Promise<DataModificationResult | null>;
      getSelectionPostCommand?: () => EditorSelection | null;
      invalidateRowNames?: boolean;
      postCommand?: () => Promise<void> | void;
    }): Promise<boolean> => {
      const { abortSignal, command, getSelectionPostCommand, invalidateRowNames, postCommand } = args;
      try {
        const result = await command();
        if (abortSignal?.aborted || !result?.changed) {
          return false;
        }
        cachedGridRangeWithViewPortResultRef.current = null;
        if (invalidateRowNames) {
          cachedGridRangeWithRowNamesRef.current = null;
        }
        await updateMeta();
        if (getSelectionPostCommand) {
          const selection = getSelectionPostCommand();
          selectionSubject.next(selection);
          selectionAnchorRef.current = getSelectionAnchor(selection);
          initialSelectionRef.current = selection;
        }
        await postCommand?.();
        return true;
      } catch (error) {
        if (!abortSignal?.aborted) {
          console.error('Failed to post command:', error);
        }
        return false;
      }
    };

    const getReferenceRowPostCommand = (
      rows: number[],
      direction: EDITOR_DIRECTION,
      sequenceCount: number,
      moveToEnd: boolean,
    ) => {
      const referenceRow = sequenceEditorStore.getState().diffHighlightingReferenceRow;
      const movedReferenceRow = SequenceEditorUtil.getMovedReferenceRowIndex(
        referenceRow,
        rows,
        direction,
        sequenceCount,
        moveToEnd,
      );
      return () => {
        sequenceEditorStore.getState().setDiffHighlightingReferenceRow(movedReferenceRow);
      };
    };

    const mutate = async (base: string) => {
      if (!metaSubject.data) {
        return;
      }
      if (preventMutations()) {
        return;
      }
      const mutateArguments = SequenceEditorUtil.getMutateArguments(selectionSubject.data, metaSubject.data);
      if (!mutateArguments) {
        return;
      }
      await execute({
        command: async () => editorService.mutate(mutateArguments.rows, mutateArguments.columns, base),
      });
    };

    const moveSelection = (direction: EDITOR_DIRECTION) => {
      if (!metaSubject.data) {
        return;
      }
      const { readingFrame, readingMode } = sequenceEditorStore.getState();
      const newSelection = SequenceEditorUtil.getMovedSelection(
        selectionSubject.data,
        direction,
        metaSubject.data,
        readingMode,
        readingFrame,
      );
      if (newSelection) {
        selectionSubject.next(newSelection);
        selectionAnchorRef.current = getSelectionAnchor(newSelection);
        if (initialSelectionRef.current) {
          const newInitialSelection = SequenceEditorUtil.getMovedSelection(
            initialSelectionRef.current,
            direction,
            metaSubject.data,
            readingMode,
            readingFrame,
          );
          initialSelectionRef.current = newInitialSelection;
        } else {
          initialSelectionRef.current = newSelection;
        }
      }
    };

    const expandSelection = (direction: EDITOR_DIRECTION) => {
      if (!metaSubject.data || !initialSelectionRef.current || !selectionSubject.data) {
        return;
      }
      const newSelection = SequenceEditorUtil.getExpandedSelection(
        selectionSubject.data,
        initialSelectionRef.current,
        direction,
        metaSubject.data,
        sequenceEditorStore.getState().readingMode,
      );
      if (newSelection) {
        selectionSubject.next(newSelection);
      }
    };

    const moveRowsEnd = async (direction: EDITOR_DIRECTION) => {
      if (!metaSubject.data) {
        return;
      }
      const rows = SequenceEditorUtil.getRowsToMove(selectionSubject.data, direction, metaSubject.data);
      if (!rows) {
        return;
      }
      await execute({
        command: async () => {
          if (direction === EDITOR_DIRECTION.UP) {
            const result = await editorService.moveRowsToTop(rows);
            if (result.changed && scrollContainerRef.current) {
              scrollContainerRef.current.scrollTop = 0;
            }
            return result;
          }
          const result = await editorService.moveRowsToBottom(rows);
          if (result.changed && scrollContainerRef.current) {
            scrollContainerRef.current.scrollTop =
              scrollContainerRef.current.scrollHeight - scrollContainerRef.current.clientHeight;
          }
          return result;
        },
        getSelectionPostCommand: () =>
          SequenceEditorUtil.getMovedRowsEndSelection(selectionSubject.data, direction, metaSubject.data),
        invalidateRowNames: true,
        postCommand: getReferenceRowPostCommand(rows, direction, metaSubject.data.sequenceCount, true),
      });
    };

    const moveRows = async (direction: EDITOR_DIRECTION) => {
      if (!metaSubject.data) {
        return;
      }
      const rows = SequenceEditorUtil.getRowsToMove(selectionSubject.data, direction, metaSubject.data);
      if (!rows) {
        return;
      }
      await execute({
        command: async () => {
          if (direction === EDITOR_DIRECTION.UP) {
            return editorService.moveRowsUp(rows);
          }
          return editorService.moveRowsDown(rows);
        },
        getSelectionPostCommand: () => SequenceEditorUtil.getMovedRowsRelativeSelection(selectionSubject.data, direction, metaSubject.data),
        invalidateRowNames: true,
        postCommand: getReferenceRowPostCommand(rows, direction, metaSubject.data.sequenceCount, false),
      });
    };

    const moveCells = async (direction: EDITOR_DIRECTION) => {
      if (preventMutations()) {
        return;
      }
      if (!metaSubject.data) {
        return;
      }
      if (direction !== EDITOR_DIRECTION.LEFT && direction !== EDITOR_DIRECTION.RIGHT) {
        return;
      }
      if (!selectionSubject.data?.cells && (!selectionSubject.data?.cols || selectionSubject.data.cols.length === 0)) {
        return;
      }
      const mutateArguments = SequenceEditorUtil.getMutateArguments(selectionSubject.data, metaSubject.data);
      if (!mutateArguments || mutateArguments.columns.length === 0 || mutateArguments.rows.length === 0) {
        return;
      }
      await execute({
        command: async () => editorService.moveHorizontal(mutateArguments.rows, mutateArguments.columns, direction),
        getSelectionPostCommand: () => SequenceEditorUtil.getPostUpsertSelection(selectionSubject.data, direction),
      });
    };

    const eventBusService = container.resolve(SequenceEditorEventBusService);
    let searchAbortController: AbortController | null = null;
    let clipboardAbortController: AbortController | null = null;
    const loadClipboardFasta = async (fasta: string) => {
      if (preventMutations()) {
        return;
      }
      if (sequenceEditorStore.getState().isRealigning) {
        return;
      }
      if (!fasta.trimStart().startsWith('>')) {
        return;
      }
      clipboardAbortController?.abort();
      const abortController = new AbortController();
      clipboardAbortController = abortController;
      try {
        await execute({
          abortSignal: abortController.signal,
          command: async () => {
            const loadCommand = editorService.loadFasta(fasta, abortController.signal);
            const result = await loadCommand;
            if (loadCommand.abortSignal?.aborted) {
              return null;
            }
            if (!result.changed) {
              return result;
            }
            if (sequenceEditorStore.getState().searchQuery) {
              eventBusService.emit('onSearch', sequenceEditorStore.getState().searchQuery);
            }
            sequenceEditorStore.getState().setLatestMessage('Pasted sequences from clipboard');
            return result;
          },
          getSelectionPostCommand: () => SequenceEditorUtil.getPostPasteSequencesSelection(selectionSubject.data, fasta),
          invalidateRowNames: true,
        });
      } catch (error) {
        if (!abortController.signal.aborted) {
          console.error('Failed to load FASTA from clipboard:', error);
          sequenceEditorStore.getState().setLatestMessage('Failed to load FASTA from clipboard.');
        }
      } finally {
        if (clipboardAbortController === abortController) {
          clipboardAbortController = null;
        }
      }
    };
    const onWindowPaste = (event: ClipboardEvent) => {
      const target = event.target;
      if (target instanceof HTMLElement && (target.isContentEditable || target.closest('input, textarea, select'))) {
        return;
      }
      const fasta = event.clipboardData?.getData('text/plain') ?? '';
      if (!fasta.trimStart().startsWith('>')) {
        return;
      }
      event.preventDefault();
      void loadClipboardFasta(fasta);
    };
    // eslint-disable-next-line @eslint-react/web-api-no-leaked-event-listener
    container.resolve(WindowService).window.addEventListener('paste', onWindowPaste);
    const removers = [
      () => container.resolve(WindowService).window.removeEventListener('paste', onWindowPaste),
      // eslint-disable-next-line @eslint-react/web-api-no-leaked-event-listener
      eventBusService.addEventListener('onSearch', async (searchQuery) => {
        if (!searchQuery) {
          searchAbortController?.abort();
          return;
        }
        searchAbortController?.abort();
        const abortController = new AbortController();
        searchAbortController = abortController;
        const { readingFrame, readingMode } = sequenceEditorStore.getState();
        const searchCommand = editorService.search(searchQuery, readingMode, readingFrame, abortController.signal);
        try {
          const result = await searchCommand;
          if (!searchCommand.abortSignal?.aborted) {
            sequenceEditorStore.getState().setSearchResult(result);
          }
        } catch (error) {
          if (!abortController.signal.aborted) {
            console.error('Failed to search sequences:', error);
          }
        }
      }),
      // eslint-disable-next-line @eslint-react/web-api-no-leaked-event-listener
      eventBusService.addEventListener('onDeselect', () => {
        selectionSubject.next(null);
        selectionAnchorRef.current = null;
        initialSelectionRef.current = null;
      }),
      // eslint-disable-next-line @eslint-react/web-api-no-leaked-event-listener
      eventBusService.addEventListener('onExpandSelection', (direction) => expandSelection(direction)),
      // eslint-disable-next-line @eslint-react/web-api-no-leaked-event-listener
      eventBusService.addEventListener('onCopySelection', async () => {
        const selection = selectionSubject.data;
        if (!selection) {
          return;
        }
        try {
          const fasta = await editorService.exportGappedFasta();
          const selectedFasta = SequenceEditorUtil.getSelectedFasta(fasta, selection);
          if (!selectedFasta) {
            return;
          }
          await navigator.clipboard.writeText(selectedFasta);
          sequenceEditorStore.getState().setLatestMessage('Copied selected sequences to clipboard');
        } catch (error) {
          console.error('Failed to copy selected sequences:', error);
          sequenceEditorStore.getState().setLatestMessage('Failed to copy selected sequences to clipboard.');
        }
      }),
      // eslint-disable-next-line @eslint-react/web-api-no-leaked-event-listener
      eventBusService.addEventListener('onPasteFasta', async () => {
        try {
          console.log('Reading FASTA from clipboard');
          const clipboardText = await navigator.clipboard.readText();
          await loadClipboardFasta(clipboardText);
        } catch (error) {
          console.error('Failed to read FASTA from clipboard:', error);
          sequenceEditorStore.getState().setLatestMessage('Failed to read FASTA from clipboard.');
        }
      }),
      // eslint-disable-next-line @eslint-react/web-api-no-leaked-event-listener
      eventBusService.addEventListener('onGotoPosition', () => sequenceEditorGotoPositionDialogRef.current?.open({})),
      // eslint-disable-next-line @eslint-react/web-api-no-leaked-event-listener
      eventBusService.addEventListener('onMoveSelection', (direction) => moveSelection(direction)),
      // eslint-disable-next-line @eslint-react/web-api-no-leaked-event-listener
      eventBusService.addEventListener('onMoveRows', (direction) => {
        void moveRows(direction);
      }),
      // eslint-disable-next-line @eslint-react/web-api-no-leaked-event-listener
      eventBusService.addEventListener('onMoveRowsEnd', (direction) => {
        void moveRowsEnd(direction);
      }),
      // eslint-disable-next-line @eslint-react/web-api-no-leaked-event-listener
      eventBusService.addEventListener('onMoveCells', (direction) => {
        void moveCells(direction);
      }),
      // eslint-disable-next-line @eslint-react/web-api-no-leaked-event-listener
      eventBusService.addEventListener('onScrollToLineStart', () => {
        const scrollContainer = scrollContainerRef.current;
        if (scrollContainer) {
          scrollContainer.scrollLeft = 0;
        }
      }),
      // eslint-disable-next-line @eslint-react/web-api-no-leaked-event-listener
      eventBusService.addEventListener('onScrollToLineEnd', () => {
        const scrollContainer = scrollContainerRef.current;
        if (scrollContainer) {
          scrollContainer.scrollLeft = scrollContainer.scrollWidth - scrollContainer.clientWidth;
        }
      }),
      // eslint-disable-next-line @eslint-react/web-api-no-leaked-event-listener
      eventBusService.addEventListener('onScrollPageUp', () => {
        const scrollContainer = scrollContainerRef.current;
        if (scrollContainer) {
          scrollContainer.scrollTop = Math.max(0, scrollContainer.scrollTop - scrollContainer.clientHeight);
        }
      }),
      // eslint-disable-next-line @eslint-react/web-api-no-leaked-event-listener
      eventBusService.addEventListener('onScrollPageDown', () => {
        const scrollContainer = scrollContainerRef.current;
        if (scrollContainer) {
          scrollContainer.scrollTop = Math.min(
            scrollContainer.scrollHeight - scrollContainer.clientHeight,
            scrollContainer.scrollTop + scrollContainer.clientHeight,
          );
        }
      }),
      // eslint-disable-next-line @eslint-react/web-api-no-leaked-event-listener
      eventBusService.addEventListener('onInsert', () => {
        void (async () => {
          if (!metaSubject.data) {
            return;
          }
          if (preventMutations()) {
            return;
          }
          const upsertArguments = SequenceEditorUtil.getUpsertArguments(selectionSubject.data, metaSubject.data);
          if (!upsertArguments) {
            return;
          }
          await execute({
            command: async () => editorService.insert(upsertArguments.rows, upsertArguments.col),
            getSelectionPostCommand: () => SequenceEditorUtil.getPostUpsertSelection(selectionSubject.data, EDITOR_DIRECTION.RIGHT),
          });
        })();
      }),
      // eslint-disable-next-line @eslint-react/web-api-no-leaked-event-listener
      eventBusService.addEventListener('onDeleteBackward', () => {
        void (async () => {
          if (!metaSubject.data) {
            return;
          }
          if (preventMutations()) {
            return;
          }
          const upsertArguments = SequenceEditorUtil.getUpsertArguments(selectionSubject.data, metaSubject.data, -1);
          if (!upsertArguments) {
            return;
          }
          await execute({
            command: async () => editorService.delete(upsertArguments.rows, upsertArguments.col),
            getSelectionPostCommand: () => SequenceEditorUtil.getPostUpsertSelection(selectionSubject.data, EDITOR_DIRECTION.LEFT),
          });
        })();
      }),
      // eslint-disable-next-line @eslint-react/web-api-no-leaked-event-listener
      eventBusService.addEventListener('onDeleteRows', () => {
        void (async () => {
          const selection = selectionSubject.data;
          const rows = selection?.rows;
          const meta = metaSubject.data;
          if (!rows?.length || !meta) {
            return;
          }
          const deleted = await execute({
            command: async () => editorService.deleteRows(rows),
            getSelectionPostCommand: () => SequenceEditorUtil.getPostDeleteRowsSelection(selection, meta.sequenceCount),
            invalidateRowNames: true,
          });
          if (deleted) {
            sequenceEditorStore.getState().setLatestMessage(`${rows.length} row${rows.length > 1 ? 's' : ''} deleted`);
          }
        })();
      }),
      // eslint-disable-next-line @eslint-react/web-api-no-leaked-event-listener
      eventBusService.addEventListener('onMutateSelection', (base) => {
        void mutate(base);
      }),
      // eslint-disable-next-line @eslint-react/web-api-no-leaked-event-listener
      eventBusService.addEventListener('onUndo', () => {
        void execute({
          command: async () => editorService.undo(),
          getSelectionPostCommand: () => null,
          invalidateRowNames: true,
        });
      }),
      // eslint-disable-next-line @eslint-react/web-api-no-leaked-event-listener
      eventBusService.addEventListener('onCancelRealign', () => {
        editorService.cancelRealign();
      }),
      // eslint-disable-next-line @eslint-react/web-api-no-leaked-event-listener
      eventBusService.addEventListener('onRealign', () => {
        sequenceEditorStore.getState().setIsRealigning(true);
        void execute({
          command: async () => {
            try {
              return await editorService.realign();
            } catch (error) {
              if (error instanceof DOMException && error.name === 'AbortError') {
                return null;
              }
              sequenceEditorStore.getState().setLatestMessage(EngineErrorUtil.getEngineErrorMessage(error));
              throw error;
            } finally {
              sequenceEditorStore.getState().setIsRealigning(false);
            }
          },
          getSelectionPostCommand: () => null,
          invalidateRowNames: true,
        });
      }),
      // eslint-disable-next-line @eslint-react/web-api-no-leaked-event-listener
      eventBusService.addEventListener('onRedo', () => {
        void execute({
          command: async () => editorService.redo(),
          getSelectionPostCommand: () => null,
          invalidateRowNames: true,
        });
      }),
      // eslint-disable-next-line @eslint-react/web-api-no-leaked-event-listener
      eventBusService.addEventListener('onExportGappedFasta', async () => {
        const fasta = await editorService.exportGappedFasta();
        ExportUtil.downloadFastaFile(fasta, 'sequence.gapped.fasta');
      }),
      // eslint-disable-next-line @eslint-react/web-api-no-leaked-event-listener
      eventBusService.addEventListener('onExportUngappedFasta', async () => {
        const fasta = await editorService.exportUngappedFasta();
        ExportUtil.downloadFastaFile(fasta, 'sequence.ungapped.fasta');
      }),
      // eslint-disable-next-line @eslint-react/web-api-no-leaked-event-listener
      eventBusService.addEventListener('onExportToLoculus', async () => {
        const fasta = await editorService.exportUngappedFasta();
        const { parsedMetadata: metaData, rawFasta: originalFasta } = sequenceEditorStore.getState();
        uploadToLoculusModalRef.current?.open({ fasta, metaData, rawFasta: originalFasta });
      }),
      // eslint-disable-next-line @eslint-react/web-api-no-leaked-event-listener
      eventBusService.addEventListener('onOpenInPhylogenyViewer', async () => {
        if (!config.phylogenyViewerUrl) {
          return;
        }
        await transferFastaData(config.phylogenyViewerUrl, async () => ({
          fasta: await editorService.exportGappedFasta(),
          metaData: sequenceEditorStore.getState().rawMetadata,
        }));
      }),
    ];
    return () => {
      window.removeEventListener('paste', onWindowPaste);
      searchAbortController?.abort();
      clipboardAbortController?.abort();
      removers.forEach(remover => remover());
      editorService.cancelRealign();
    };
  }, [editorService, selectionSubject, updateMeta, updateVisibleRange, metaSubject, config.phylogenyViewerUrl, transferFastaData, preventMutations]);

  useEffect(() => {
    updateVisibleRange();
  }, [updateVisibleRange]);

  const onScrollContainerScroll = useCallback((event: UIEvent<HTMLDivElement>) => {
    const target = event.currentTarget;
    scrollSubject.next({
      scrollLeft: target.scrollLeft,
      scrollTop: target.scrollTop,
    });
  }, [scrollSubject]);

  const onScrollContainerMouseDown = useCallback((event: ReactMouseEvent<HTMLElement>) => {
    containerRef.current?.focus();
    const scrollContainer = event.currentTarget;

    // Determine if the mouse event occurred on the scrollbars (allow the user to maintain the selection while interacting with the scrollbars)
    const scrollContainerRect = scrollContainer.getBoundingClientRect();
    const isVerticalScrollbar = event.clientX >= scrollContainerRect.left + scrollContainer.clientWidth;
    const isHorizontalScrollbar = event.clientY >= scrollContainerRect.top + scrollContainer.clientHeight;
    if (isVerticalScrollbar || isHorizontalScrollbar) {
      return;
    }

    const canvas = canvasRef.current;
    const editorAssembly = editorAssemblyRef.current;
    const currentDevicePixelRatio = container.resolve(DevicePixelRatioService).data;
    if (!canvas || !editorAssembly) {
      return;
    }

    const path = SequenceEditorUtil.getPathPropertiesFromCanvas({
      canvas,
      devicePixelRatio: currentDevicePixelRatio,
      editorAssembly,
      event: event.nativeEvent,
    });
    if (!path) {
      selectionSubject.next(null);
      selectionAnchorRef.current = null;
      initialSelectionRef.current = null;
      selectionDragRef.current = null;
      return;
    }
    if (path.type === EDITOR_PATH_PROPERTIES_TYPE.REFERENCE_ROW_BUTTON) {
      event.preventDefault();
      selectionDragRef.current = null;
      sequenceEditorStore.getState().setDiffHighlightingReferenceRow(path.row);
      return;
    }
    if (path.type !== EDITOR_PATH_PROPERTIES_TYPE.DIVIDER) {
      const shiftClickSelection = event.shiftKey
        ? SequenceEditorUtil.getShiftClickSelection({
          alignmentWidth: metaSubject.data?.alignmentWidth,
          currentSelection: selectionSubject.data,
          endPath: path,
          readingFrame: sequenceEditorStore.getState().readingFrame,
          readingMode: sequenceEditorStore.getState().readingMode,
          startPath: selectionAnchorRef.current,
        })
        : undefined;
      if (shiftClickSelection) {
        event.preventDefault();
        selectionDragRef.current = null;
        selectionSubject.next(shiftClickSelection);
        return;
      }

      if (path.type === EDITOR_PATH_PROPERTIES_TYPE.LABEL && (event.metaKey || event.ctrlKey)) {
        const selectedRows = selectionSubject.data?.rows ?? [];
        const nextSelectedRows = selectedRows.includes(path.row)
          ? selectedRows.filter(row => row !== path.row)
          : [...selectedRows, path.row].sort((firstRow, secondRow) => firstRow - secondRow);

        event.preventDefault();
        selectionDragRef.current = null;
        if (nextSelectedRows.length === 0) {
          selectionSubject.next(null);
          selectionAnchorRef.current = null;
          initialSelectionRef.current = null;
          return;
        }
        selectionSubject.next({
          rows: nextSelectedRows,
        });
        selectionAnchorRef.current = path;
        initialSelectionRef.current = {
          rows: nextSelectedRows,
        };
        return;
      }

      const selection = SequenceEditorUtil.getSelectionFromPathProperties({
        alignmentWidth: metaSubject.data?.alignmentWidth,
        endPath: path,
        readingFrame: sequenceEditorStore.getState().readingFrame,
        readingMode: sequenceEditorStore.getState().readingMode,
        startPath: path,
      });
      if (!selection) {
        return;
      }
      event.preventDefault();
      selectionDragRef.current = path;
      selectionAnchorRef.current = path;
      selectionSubject.next(selection);
      initialSelectionRef.current = selection;
      return;
    }

    event.preventDefault();
    selectionDragRef.current = null;
    labelResizeRef.current = {
      startLabelWidth: geometrySubject.data.labelWidth,
      startX: event.clientX,
    };
  }, [geometrySubject, metaSubject, selectionSubject]);

  const onScrollContainerMouseMove = useCallback((event: ReactMouseEvent<HTMLElement>) => {
    const canvas = canvasRef.current;
    const containerElement = containerRef.current;
    const currentDevicePixelRatio = container.resolve(DevicePixelRatioService).data;
    const resize = labelResizeRef.current;
    if (!containerElement || !canvas) {
      return;
    }

    if (resize) {
      const labelWidth = Math.min(maxLabelWidth, Math.max(MIN_LABEL_WIDTH, resize.startLabelWidth + event.clientX - resize.startX));
      geometrySubject.next({
        ...geometrySubject.data,
        labelWidth,
      });
      containerElement.style.cursor = 'col-resize';
      return;
    }

    const selectionStart = selectionDragRef.current;
    if (selectionStart) {
      const editorAssembly = editorAssemblyRef.current;
      if (!editorAssembly) {
        return;
      }

      const path = SequenceEditorUtil.getPathPropertiesFromCanvas({
        canvas,
        devicePixelRatio: currentDevicePixelRatio,
        editorAssembly,
        event: event.nativeEvent,
      });
      if (!path) {
        return;
      }

      const selection = SequenceEditorUtil.getSelectionFromPathProperties({
        alignmentWidth: metaSubject.data?.alignmentWidth,
        endPath: path,
        readingFrame: sequenceEditorStore.getState().readingFrame,
        readingMode: sequenceEditorStore.getState().readingMode,
        startPath: selectionStart,
      });
      if (selection) {
        selectionSubject.next(selection);
        initialSelectionRef.current = selection;
      }
      return;
    }

    const editorAssembly = editorAssemblyRef.current;
    if (!editorAssembly) {
      return;
    }

    const path = SequenceEditorUtil.getPathPropertiesFromCanvas({
      canvas,
      devicePixelRatio: currentDevicePixelRatio,
      editorAssembly,
      event: event.nativeEvent,
    });
    if (!path) {
      containerElement.style.cursor = 'default';
      return;
    }

    if (path.type === EDITOR_PATH_PROPERTIES_TYPE.DIVIDER) {
      containerElement.style.cursor = 'col-resize';
    } else if (path.type === EDITOR_PATH_PROPERTIES_TYPE.REFERENCE_ROW_BUTTON) {
      containerElement.style.cursor = 'pointer';
    } else {
      containerElement.style.cursor = 'default';
    }
  }, [geometrySubject, maxLabelWidth, metaSubject, selectionSubject]);

  const onContainerMouseUp = useCallback(() => {
    labelResizeRef.current = null;
    selectionDragRef.current = null;
  }, []);

  const onGotoPosition = useCallback((x: null | number, y: null | number) => {
    SequenceEditorUtil.scrollToPosition({
      geometry: geometrySubject.data,
      scrollContainer: scrollContainerRef.current,
      x,
      y,
    });
  }, [geometrySubject]);

  const canvasWidth = Math.max(1, Math.floor(containerDimensions.width * devicePixelRatio));
  const canvasHeight = Math.max(1, Math.floor(containerDimensions.height * devicePixelRatio));

  return (
    <Box
      sx={{
        display: 'grid',
        gridTemplateRows: 'max-content max-content auto',
        height: '100%',
        position: 'relative',
        width: '100%',
      }}
    >
      <Box
        sx={{
          borderBottom: `1px solid ${theme.palette.divider}`,
          py: 0.5,
        }}
      >
        <SequenceEditorMenu />
      </Box>
      <Box
        sx={{
          alignItems: 'center',
          display: 'grid',
          gap: 1,
          gridTemplateColumns: '4fr 1fr',
          position: 'relative',
        }}
      >
        <SequenceActionsBar onBeforeReadingViewChange={onBeforeReadingViewChange} />
        <SequenceEditorSearchBar />
      </Box>
      <Box
        onMouseUp={onContainerMouseUp}
        ref={containerRef}
        sx={{
          '&:focus-visible': {
            outline: 'none',
          },
          height: `calc(100% - ${theme.spacing(3)})`,
          marginBottom: theme.spacing(3),
          position: 'relative',
          width: '100%',
        }}
        tabIndex={0}
      >
        <Box
          onMouseDown={onScrollContainerMouseDown}
          onMouseMove={onScrollContainerMouseMove}
          onScroll={onScrollContainerScroll}
          ref={scrollContainerRef}
          sx={{
            height: '100%',
            overflowX: 'scroll',
            overflowY: 'scroll',
            position: 'absolute',
            width: '100%',
            zIndex: 1,
          }}
        >
          <Box
            ref={scrollbarSpacerRef}
            sx={{
              pointerEvents: 'none',
            }}
          />
        </Box>
        <canvas
          height={canvasHeight}
          ref={canvasRef}
          style={{
            display: 'block',
            height: `${containerDimensions.height}px`,
            imageRendering: 'pixelated',
            left: 0,
            pointerEvents: 'auto',
            position: 'absolute',
            top: 0,
            width: `${containerDimensions.width}px`,
            zIndex: 0,
          }}
          width={canvasWidth}
        />
        <Box
          sx={{
            bottom: theme.spacing(-3),
            height: theme.spacing(3),
            left: 0,
            position: 'absolute',
            width: '100%',
            zIndex: 2,
          }}
        >
          <SequenceEditorStatusBar />
        </Box>
      </Box>
      <SequenceEditorGotoPositionDialog
        onGotoPosition={onGotoPosition}
        ref={sequenceEditorGotoPositionDialogRef}
      />
      <SequenceEditorRealignModal ref={sequenceEditorRealignModalRef} />
      <UploadToLoculusModal ref={uploadToLoculusModalRef} />
    </Box>
  );
};
