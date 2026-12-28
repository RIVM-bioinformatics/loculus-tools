import padStart from 'lodash/padStart';
import { StringUtil } from '@gen-epix/ui-core/utils/StringUtil';
import { FastaUtil } from '@rivm-loculus-tools/common-frontend/utils/FastaUtil';

import type {
  EditorAssembly,
  EditorPathProperties,
  EditorSelection,
  EngineMeta,
  EngineSearchResult,
  EngineViewportResult,
  GridGeometry,
  GridRange,
  SearchMatch,
  SearchResult,
  StatusBarSelectionStats,
  VisibleGridRange,
} from '../../models/editor.models';
import {
  EDITOR_DIRECTION,
  EDITOR_PATH_PROPERTIES_TYPE,
  MATRIX_TYPE,
  READING_MODE,
} from '../../models/editor.models';
import { NucleotideSymbol } from '../../models/palette.models';
import { PaletteUtil } from '../PaletteUtil';
import { DEFAULT_GRID_GEOMETRY } from '../../constants';
import type {
  AminoAcidPalette,
  NucleotidePalette,
  PaletteEntry,
} from '../../models/palette.models';

type CellRenderConfig = {
  aminoAcidCodonOverlay?: Uint8Array;
  aminoAcidPalette: AminoAcidPalette;
  diffHighlightingReferenceRow: number;
  diffHighlightingReferenceRowResult: EngineViewportResult | null;
  isDiffHighlightingEnabled: boolean;
  meta: EngineMeta;
  nucleotidePalette: NucleotidePalette;
  readingFrame: number;
  readingMode: READING_MODE;
};

type DiffCellRenderData = {
  backgroundLabel: string;
  colorByte: number;
  foregroundLabel: string;
  label: string;
};

type DiffHighlightingResult = {
  kind: 'equal' | 'missing';
  label: string;
};

type SearchRenderState = {
  highlightedSearchMatchFlags: null | Uint8Array;
  highlightedSearchMatchPath: null | Path2D;
  highlightedSearchRowFlags: null | Uint8Array;
  searchMatchFlags: null | Uint8Array;
  searchMatchPath: null | Path2D;
  searchRowFlags: null | Uint8Array;
};

const AMINO_ACID_CODON_WIDTH = 3;

export class SequenceEditorUtil {

  public static drawCanvas({
    aminoAcidPalette,
    canvasElement,
    devicePixelRatio,
    diffHighlightingReferenceRow = 0,
    diffHighlightingReferenceRowResult = null,
    geometry,
    isDiffHighlightingEnabled = false,
    meta,
    nucleotidePalette,
    readingFrame,
    readingMode,
    rowNames,
    rowNamesStartRow,
    scrollLeft,
    scrollTop,
    searchResult,
    searchResultHighlightedIndex,
    selection,
    viewport,
    viewportHeight,
    viewportWidth,
  }: {
    aminoAcidPalette: AminoAcidPalette;
    canvasElement: HTMLCanvasElement;
    devicePixelRatio: number;
    diffHighlightingReferenceRow?: number;
    diffHighlightingReferenceRowResult?: EngineViewportResult | null;
    geometry: GridGeometry;
    isDiffHighlightingEnabled?: boolean;
    meta: EngineMeta;
    nucleotidePalette: NucleotidePalette;
    readingFrame?: number;
    readingMode?: READING_MODE;
    rowNames: string[];
    rowNamesStartRow: number;
    scrollLeft: number;
    scrollTop: number;
    searchResult: EngineSearchResult | null;
    searchResultHighlightedIndex: null | number;
    selection: EditorSelection | null;
    viewport: EngineViewportResult;
    viewportHeight: number;
    viewportWidth: number;
  }): EditorAssembly {
    const editorAssembly: EditorAssembly = {
      cells: {
        pathPropertiesMap: new Map(),
      },
      divider: {
        pathPropertiesMap: new Map(),
      },
      labels: {
        pathPropertiesMap: new Map(),
      },
      ruler: {
        pathPropertiesMap: new Map(),
      },
    };

    if (!canvasElement) {
      return editorAssembly;
    }
    const context = canvasElement.getContext('2d');
    if (!context) {
      return editorAssembly;
    }

    const labelStringLength = meta.sequenceCount.toString().length;
    const isRowSelected = (row: number): boolean => {
      return selection?.rows?.includes(row) ?? false;
    };
    const isCellSelected = (row: number, col: number): boolean => Boolean(
      selection?.cells &&
      col >= selection.cells.startCol &&
      col <= selection.cells.endCol &&
      row >= selection.cells.startRow &&
      row <= selection.cells.endRow,
    ) || Boolean(
      selection?.cols?.includes(col),
    ) || Boolean(
      isRowSelected(row),
    );
    const highlightedSearchHit = searchResult && searchResultHighlightedIndex !== null
      ? SequenceEditorUtil.searchHitAt(searchResult, searchResultHighlightedIndex)
      : null;

    SequenceEditorUtil.draw(canvasElement, devicePixelRatio, () => {
      context.clearRect(0, 0, canvasElement.width, canvasElement.height);

      const { cellHeight, cellWidth, dividerWidth, labelWidth, rulerHeight } = geometry;
      const gridStart = labelWidth + dividerWidth;

      const {
        aminoAcidCodonOverlay,
        bytes,
        cols,
        rows,
        startCol,
        startRow,
      } = viewport;
      const cellRenderConfig = SequenceEditorUtil.getCellRenderConfig({
        aminoAcidCodonOverlay,
        aminoAcidPalette,
        diffHighlightingReferenceRow,
        diffHighlightingReferenceRowResult,
        isDiffHighlightingEnabled,
        meta,
        nucleotidePalette,
        readingFrame,
        readingMode,
      });
      const hasSearchResult = (searchResult?.positions.length ?? 0) > 0;
      const searchMatchFlags = hasSearchResult ? new Uint8Array(rows * cols) : null;
      const highlightedSearchMatchFlags = highlightedSearchHit ? new Uint8Array(rows * cols) : null;
      const searchRowFlags = hasSearchResult ? new Uint8Array(rows) : null;
      const highlightedSearchRowFlags = highlightedSearchHit ? new Uint8Array(rows) : null;
      const searchMatchPath = hasSearchResult ? new Path2D() : null;
      const highlightedSearchMatchPath = highlightedSearchHit ? new Path2D() : null;

      const addSearchHitToFlags = (
        hit: EngineSearchResult['positions'][number],
        flags: Uint8Array,
        query: string,
      ): void => {
        const { endCol, startCol: matchStartCol } = SequenceEditorUtil.getSearchHitDisplayRange(
          hit,
          query,
          cellRenderConfig.readingMode,
          cellRenderConfig.readingFrame,
        );
        const hitRow = hit.row - startRow;
        if (hitRow < 0 || hitRow >= rows) {
          return;
        }
        if (hit.matrix_type === MATRIX_TYPE.RECORD_NAME) {
          flags.fill(1, hitRow * cols, (hitRow + 1) * cols);
          return;
        }
        const hitStartCol = Math.max(startCol, matchStartCol);
        const hitEndCol = Math.min(startCol + cols, endCol);
        if (hitStartCol >= hitEndCol) {
          return;
        }
        const startIndex = hitRow * cols + hitStartCol - startCol;
        flags.fill(1, startIndex, startIndex + hitEndCol - hitStartCol);
      };

      const addSearchHitToRowFlags = (hit: EngineSearchResult['positions'][number], flags: Uint8Array): void => {
        if (hit.matrix_type === MATRIX_TYPE.RECORD_NAME && hit.row >= startRow && hit.row < startRow + rows) {
          flags[hit.row - startRow] = 1;
        }
      };

      if (searchResult && searchMatchFlags && searchRowFlags) {
        searchResult.positions.forEach((hit) => addSearchHitToFlags(hit, searchMatchFlags, searchResult.query));
        searchResult.positions.forEach((hit) => addSearchHitToRowFlags(hit, searchRowFlags));
        if (highlightedSearchHit && highlightedSearchMatchFlags && highlightedSearchRowFlags) {
          addSearchHitToFlags(highlightedSearchHit, highlightedSearchMatchFlags, searchResult.query);
          addSearchHitToRowFlags(highlightedSearchHit, highlightedSearchRowFlags);
        }
      }

      context.font = '12px monospace';
      const cellSearchState = SequenceEditorUtil.drawCells({
        bytes,
        cellHeight,
        cellRenderConfig,
        cellWidth,
        cols,
        context,
        editorAssembly,
        gridStart,
        isCellSelected,
        rows,
        rulerHeight,
        scrollLeft,
        scrollTop,
        searchRenderState: {
          highlightedSearchMatchFlags,
          highlightedSearchMatchPath,
          highlightedSearchRowFlags,
          searchMatchFlags,
          searchMatchPath,
          searchRowFlags,
        },
        startCol,
        startRow,
        viewportHeight,
        viewportWidth,
      });

      if (cellSearchState.hasSearchMatches && searchMatchPath) {
        context.strokeStyle = '#000000';
        context.lineWidth = 1;
        context.stroke(searchMatchPath);
      }
      if (cellSearchState.hasHighlightedSearchMatches && highlightedSearchMatchPath) {
        context.lineWidth = 2;
        context.stroke(highlightedSearchMatchPath);
      }

      // Render ruler
      context.fillStyle = '#edf2f6';
      context.fillRect(0, 0, viewportWidth, rulerHeight);
      context.font = '12px monospace';
      context.textBaseline = 'middle';

      const tickCols: number[] = [];
      context.strokeStyle = '#9fb3c8';
      context.lineWidth = 1;
      context.beginPath();
      for (let col = 0; col < cols; col++) {
        const isMajorTick = (startCol + col + 1) % 10 === 0;
        if (isMajorTick) {
          tickCols.push(col);
        }
        const rulerX = (startCol + col) * cellWidth + gridStart - scrollLeft;
        const rulerPath = new Path2D();
        rulerPath.rect(rulerX, 0, cellWidth, rulerHeight);
        rulerPath.closePath();
        editorAssembly.ruler.pathPropertiesMap.set(rulerPath, {
          col: startCol + col,
          type: EDITOR_PATH_PROPERTIES_TYPE.RULER,
        });
        const x = rulerX + 0.5;
        const tickHeight = isMajorTick ? 8 : 4;
        context.moveTo(x, rulerHeight);
        context.lineTo(x, rulerHeight - tickHeight);
      }
      context.stroke();

      context.fillStyle = '#486581';
      context.textAlign = 'center';
      tickCols.forEach((col) => {
        const x = (startCol + col) * cellWidth + gridStart - scrollLeft;
        const label = String(startCol + col + 1);
        const textWidth = context.measureText(label).width;
        // skip labels that would be clipped by the gutter or the canvas edge
        if (x - textWidth / 2 < gridStart || x + textWidth / 2 > viewportWidth) {
          return;
        }
        context.fillText(label, x, rulerHeight / 2);
      });
      context.textAlign = 'start';

      context.strokeStyle = '#bcccdc';
      context.lineWidth = 1;
      context.beginPath();
      context.moveTo(gridStart + 0.5, 0);
      context.lineTo(gridStart + 0.5, viewportHeight);
      context.moveTo(0, rulerHeight + 0.5);
      context.lineTo(viewportWidth, rulerHeight + 0.5);
      context.stroke();

      // Corner stays fixed above the label gutter; ruler marks scroll underneath it
      context.fillStyle = '#edf2f6';
      context.fillRect(0, 0, gridStart, rulerHeight);
      context.fillStyle = '#d9e2ec';
      context.fillRect(labelWidth, 0, dividerWidth, viewportHeight);
      const dividerPath = new Path2D();
      dividerPath.rect(labelWidth, 0, dividerWidth, viewportHeight);
      dividerPath.closePath();
      editorAssembly.divider.pathPropertiesMap.set(dividerPath, {
        type: EDITOR_PATH_PROPERTIES_TYPE.DIVIDER,
      });

      // Render labels
      context.fillStyle = '#f8fafb';
      context.fillRect(0, rulerHeight, labelWidth, viewportHeight - rulerHeight);
      context.font = '12px monospace';
      context.textBaseline = 'middle';
      context.save();
      context.beginPath();
      context.rect(0, rulerHeight, labelWidth, viewportHeight - rulerHeight);
      context.clip();
      for (let row = 0; row < rows; row++) {
        const y = (startRow + row) * cellHeight + rulerHeight - scrollTop;
        if (y + cellHeight < rulerHeight || y > viewportHeight) {
          continue;
        }
        const rowNameIndex = startRow + row - rowNamesStartRow;
        const labelRow = startRow + row;
        if (isDiffHighlightingEnabled) {
          const referenceRowButtonPath = new Path2D();
          referenceRowButtonPath.rect(0, y, 24, cellHeight);
          referenceRowButtonPath.closePath();
          editorAssembly.labels.pathPropertiesMap.set(referenceRowButtonPath, {
            row: labelRow,
            type: EDITOR_PATH_PROPERTIES_TYPE.REFERENCE_ROW_BUTTON,
          });
        }
        const labelPath = new Path2D();
        labelPath.rect(0, y, labelWidth, cellHeight);
        labelPath.closePath();
        editorAssembly.labels.pathPropertiesMap.set(labelPath, {
          row: labelRow,
          type: EDITOR_PATH_PROPERTIES_TYPE.LABEL,
        });
        const matchesSearchRow = searchRowFlags?.[row] === 1;
        const matchesHighlightedSearchRow = highlightedSearchRowFlags?.[row] === 1;
        const isLabelSelected = Boolean(selection?.cols) || Boolean(
          selection?.cells &&
          labelRow >= selection.cells.startRow &&
          labelRow <= selection.cells.endRow,
        ) || isRowSelected(labelRow);
        context.fillStyle = isLabelSelected ? '#1565c0' : '#f8fafb';
        context.fillRect(0, y, labelWidth, cellHeight);
        if (matchesSearchRow) {
          context.fillStyle = '#ffecb3';
          context.fillRect(0, y, labelWidth, cellHeight);
        }
        if (matchesHighlightedSearchRow) {
          context.fillStyle = 'rgba(255, 193, 7, 0.35)';
          context.fillRect(2, y + 2, Math.max(0, labelWidth - 4), Math.max(0, cellHeight - 4));
        }
        const labelColor = isLabelSelected ? '#ffffff' : '#334e68';
        context.fillStyle = labelColor;
        context.font = isDiffHighlightingEnabled && labelRow === diffHighlightingReferenceRow ? 'bold 12px monospace' : '12px monospace';
        if (isDiffHighlightingEnabled) {
          const buttonCenterX = 12;
          const buttonCenterY = y + cellHeight / 2;
          const buttonColor = isLabelSelected ? '#ffffff' : '#1565c0';
          context.beginPath();
          context.arc(buttonCenterX, buttonCenterY, 5, 0, Math.PI * 2);
          context.lineWidth = 1.5;
          context.strokeStyle = buttonColor;
          context.stroke();
          if (labelRow === diffHighlightingReferenceRow) {
            context.beginPath();
            context.arc(buttonCenterX, buttonCenterY, 2.5, 0, Math.PI * 2);
            context.fillStyle = buttonColor;
            context.fill();
          }
        }
        context.fillStyle = labelColor;
        context.fillText(
          `${padStart(String(startRow + row + 1), labelStringLength, '0')}: ${rowNames[rowNameIndex] ?? ''}`,
          isDiffHighlightingEnabled ? 26 : 8,
          y + cellHeight / 2,
        );
      }
      context.restore();
    });

    return editorAssembly;
  }

  public static getAminoAcidAlignedSelection(
    selection: EditorSelection,
    readingFrame: number,
    alignmentWidth: number,
  ): EditorSelection {
    const cells = selection.cells;
    if (cells) {
      const { endCol, startCol } = SequenceEditorUtil.getCodonAlignedColumnRange(
        cells.startCol,
        cells.endCol,
        readingFrame,
        alignmentWidth,
      );
      return {
        cells: {
          ...cells,
          endCol,
          startCol,
        },
      };
    }

    const cols = selection.cols;
    if (cols) {
      const alignedCols = new Set<number>();
      cols.forEach((col) => {
        const { endCol, startCol } = SequenceEditorUtil.getCodonAlignedColumnRange(
          col,
          col,
          readingFrame,
          alignmentWidth,
        );
        for (let alignedCol = startCol; alignedCol <= endCol; alignedCol++) {
          alignedCols.add(alignedCol);
        }
      });
      return { cols: [...alignedCols].sort((firstCol, secondCol) => firstCol - secondCol) };
    }

    return selection;
  }

  public static getDiffHighlightingResult({
    cellCharacter,
    isEnabled,
    isReferenceRow,
    referenceCharacter,
  }: {
    cellCharacter: string | undefined;
    isEnabled: boolean;
    isReferenceRow: boolean;
    referenceCharacter: string | undefined;
  }): DiffHighlightingResult | null {
    if (!isEnabled || isReferenceRow || cellCharacter === undefined || cellCharacter === ' ') {
      return null;
    }

    if (referenceCharacter === undefined || referenceCharacter === ' ') {
      return {
        kind: 'missing',
        label: NucleotideSymbol.GAP,
      };
    }

    if (cellCharacter === referenceCharacter) {
      return {
        kind: 'equal',
        label: NucleotideSymbol.NO_DIFF,
      };
    }

    return null;
  }

  public static getDisplayAlignmentWidth(alignmentWidth: number, readingMode: READING_MODE): number {
    return readingMode === READING_MODE.AMINO_ACIDS_CONDENSED
      ? Math.ceil(alignmentWidth / 3)
      : alignmentWidth;
  }

  public static getExpandedSelection(
    currentSelection: EditorSelection,
    initialSelection: EditorSelection,
    direction: EDITOR_DIRECTION,
    metaData: EngineMeta,
    readingMode: READING_MODE = READING_MODE.NUCLEOTIDE,
  ): EditorSelection | null {
    const columnStep = readingMode === READING_MODE.AMINO_ACIDS ? AMINO_ACID_CODON_WIDTH : 1;
    const cells = currentSelection.cells;
    if (cells) {
      if (direction === EDITOR_DIRECTION.LEFT) {
        const initialCells = initialSelection.cells;
        if (!initialCells) {
          return null;
        }
        const sameColumnRange = cells.startCol === initialCells.startCol && cells.endCol === initialCells.endCol;
        const expandsLeft = cells.startCol < initialCells.startCol
          || cells.endCol <= initialCells.startCol
          || (columnStep > 1 && sameColumnRange);
        const nextStartCol = expandsLeft ? cells.startCol - columnStep : cells.startCol;
        const endCol = expandsLeft ? cells.endCol : cells.endCol - columnStep;
        if (nextStartCol < 0) {
          return null;
        }
        return {
          cells: {
            ...cells,
            endCol,
            startCol: nextStartCol,
          },
        };
      }
      if (direction === EDITOR_DIRECTION.RIGHT) {
        const initialCells = initialSelection.cells;
        if (!initialCells) {
          return null;
        }
        const startCol = cells.startCol < initialCells.startCol ? cells.startCol + columnStep : cells.startCol;
        const endCol = cells.startCol < initialCells.startCol ? cells.endCol : cells.endCol + columnStep;
        if (endCol >= metaData.alignmentWidth) {
          return null;
        }
        return {
          cells: {
            ...cells,
            endCol,
            startCol,
          },
        };
      }
      if (direction === EDITOR_DIRECTION.UP) {
        const initialCells = initialSelection.cells;
        if (!initialCells) {
          return null;
        }
        const expandsUp = cells.startRow < initialCells.startRow || cells.endRow <= initialCells.startRow;
        const nextStartRow = expandsUp ? cells.startRow - 1 : cells.startRow;
        const endRow = expandsUp ? cells.endRow : cells.endRow - 1;
        if (nextStartRow < 0) {
          return null;
        }
        return {
          cells: {
            ...cells,
            endRow,
            startRow: nextStartRow,
          },
        };
      }
      const initialCells = initialSelection.cells;
      if (!initialCells) {
        return null;
      }
      const startRow = cells.startRow < initialCells.startRow ? cells.startRow + 1 : cells.startRow;
      const endRow = cells.startRow < initialCells.startRow ? cells.endRow : cells.endRow + 1;
      if (endRow >= metaData.sequenceCount) {
        return null;
      }
      return {
        cells: {
          ...cells,
          endRow,
          startRow,
        },
      };
    }

    const cols = currentSelection.cols;
    if (cols) {
      if (cols.length === 0 || (direction !== EDITOR_DIRECTION.LEFT && direction !== EDITOR_DIRECTION.RIGHT)) {
        return null;
      }
      const min = Math.min(...cols);
      const max = Math.max(...cols);
      const initialCols = initialSelection.cols;
      if (!initialCols || initialCols.length === 0) {
        return null;
      }
      const initialMin = Math.min(...initialCols);
      if (columnStep > 1) {
        const initialMax = Math.max(...initialCols);
        if (direction === EDITOR_DIRECTION.LEFT) {
          if (min < initialMin) {
            return min >= columnStep
              ? { cols: [...Array.from({ length: columnStep }, (_, index) => min - columnStep + index), ...cols] }
              : null;
          }
          if (max > initialMax) {
            return cols.length > columnStep ? { cols: cols.slice(0, -columnStep) } : null;
          }
          return min >= columnStep
            ? { cols: [...Array.from({ length: columnStep }, (_, index) => min - columnStep + index), ...cols] }
            : null;
        }
        if (max > initialMax) {
          return max + columnStep < metaData.alignmentWidth
            ? { cols: [...cols, ...Array.from({ length: columnStep }, (_, index) => max + index + 1)] }
            : null;
        }
        if (min < initialMin) {
          return cols.length > columnStep ? { cols: cols.slice(columnStep) } : null;
        }
        return max + columnStep < metaData.alignmentWidth
          ? { cols: [...cols, ...Array.from({ length: columnStep }, (_, index) => max + index + 1)] }
          : null;
      }
      if (direction === EDITOR_DIRECTION.LEFT) {
        if (max > initialMin) {
          return { cols: cols.slice(0, -1) };
        }
        return min > 0 ? { cols: [min - 1, ...cols] } : null;
      }
      if (min < initialMin) {
        return { cols: cols.slice(1) };
      }
      return max < metaData.alignmentWidth - 1 ? { cols: [...cols, max + 1] } : null;
    }

    const rows = currentSelection.rows;
    if (rows) {
      return currentSelection;
    }

    return null;
  }

  public static getMovedReferenceRowIndex(
    referenceRow: number,
    rowsToMove: number[],
    direction: EDITOR_DIRECTION,
    sequenceCount: number,
    moveToEnd: boolean,
  ): number {
    if (
      !Number.isInteger(referenceRow)
      || referenceRow < 0
      || referenceRow >= sequenceCount
      || (direction !== EDITOR_DIRECTION.UP && direction !== EDITOR_DIRECTION.DOWN)
    ) {
      return referenceRow;
    }

    const selectedRows = [...new Set(rowsToMove)]
      .filter((row) => Number.isInteger(row) && row >= 0 && row < sequenceCount)
      .sort((firstRow, secondRow) => firstRow - secondRow);
    if (selectedRows.length === 0) {
      return referenceRow;
    }

    const selectedRowsSet = new Set(selectedRows);
    let newRowOrder: number[];
    if (moveToEnd) {
      const unselectedRows = Array.from({ length: sequenceCount }, (_, row) => row)
        .filter((row) => !selectedRowsSet.has(row));
      const insertionIndex = direction === EDITOR_DIRECTION.UP ? 0 : unselectedRows.length;
      newRowOrder = [
        ...unselectedRows.slice(0, insertionIndex),
        ...selectedRows,
        ...unselectedRows.slice(insertionIndex),
      ];
    } else {
      const selectedDestinationRows = selectedRows.map((row, index) => direction === EDITOR_DIRECTION.UP
        ? Math.max(index, row - 1)
        : Math.min(sequenceCount - selectedRows.length + index, row + 1));
      const selectedDestinations = new Set(selectedDestinationRows);
      const unselectedRows = Array.from({ length: sequenceCount }, (_, row) => row)
        .filter((row) => !selectedRowsSet.has(row));
      let selectedIndex = 0;
      let unselectedIndex = 0;
      newRowOrder = Array.from({ length: sequenceCount }, (_, row) => {
        if (selectedDestinations.has(row)) {
          return selectedRows[selectedIndex++];
        }
        return unselectedRows[unselectedIndex++];
      });
    }

    return newRowOrder.indexOf(referenceRow);
  }

  public static getMovedRowsEndSelection(selection: EditorSelection | null, direction: EDITOR_DIRECTION, metaData: EngineMeta | null): EditorSelection | null {
    if (!selection || !metaData) {
      return null;
    }

    const targetRow = direction === EDITOR_DIRECTION.UP ? 0 : metaData.sequenceCount;
    return SequenceEditorUtil.getMovedRowsGroupedSelection(selection, targetRow, metaData);
  }

  public static getMovedRowsGroupedSelection(selection: EditorSelection | null, targetRow: number, metaData: EngineMeta | null): EditorSelection | null {
    if (!selection || !metaData) {
      return null;
    }

    const cells = selection.cells;
    if (cells) {
      const rowCount = cells.endRow - cells.startRow + 1;
      const startRow = Math.max(0, Math.min(targetRow, metaData.sequenceCount - rowCount));
      return {
        cells: {
          ...cells,
          endRow: startRow + rowCount - 1,
          startRow,
        },
      };
    }

    const rows = selection.rows;
    if (rows && rows.length > 0) {
      const rowCount = rows.length;
      const startRow = Math.max(0, Math.min(targetRow, metaData.sequenceCount - rowCount));
      return {
        rows: Array.from({ length: rowCount }, (_, idx) => startRow + idx),
      };
    }

    return null;
  }

  public static getMovedRowsRelativeSelection(selection: EditorSelection | null, direction: EDITOR_DIRECTION, metaData: EngineMeta | null): EditorSelection | null {
    if (!selection || !metaData) {
      return null;
    }

    const cells = selection.cells;
    if (cells) {
      const canMoveUp = direction === EDITOR_DIRECTION.UP && cells.startRow > 0;
      const canMoveDown = direction === EDITOR_DIRECTION.DOWN && cells.endRow < metaData.sequenceCount - 1;
      if (!canMoveUp && !canMoveDown) {
        return selection;
      }
      const offset = direction === EDITOR_DIRECTION.UP ? -1 : 1;
      return {
        cells: {
          ...cells,
          endRow: cells.endRow + offset,
          startRow: cells.startRow + offset,
        },
      };
    }

    const rows = selection.rows;
    if (rows && rows.length > 0) {
      const sortedRows = [...new Set(rows)].sort((a, b) => a - b);
      const k = sortedRows.length;
      if (direction === EDITOR_DIRECTION.UP) {
        return { rows: sortedRows.map((r, i) => Math.max(i, r - 1)) };
      }
      if (direction === EDITOR_DIRECTION.DOWN) {
        const maxBase = metaData.sequenceCount - k;
        return { rows: sortedRows.map((r, i) => Math.min(maxBase + i, r + 1)) };
      }
      return null;
    }

    return null;
  }

  public static getMovedSelection(
    selection: EditorSelection | null,
    direction: EDITOR_DIRECTION,
    metaData: EngineMeta | null,
    readingMode: READING_MODE = READING_MODE.NUCLEOTIDE,
    readingFrame: number = 1,
  ): EditorSelection | null {
    if (!selection || !metaData) {
      return null;
    }

    const isHorizontal = direction === EDITOR_DIRECTION.LEFT || direction === EDITOR_DIRECTION.RIGHT;
    const offset = direction === EDITOR_DIRECTION.LEFT || direction === EDITOR_DIRECTION.UP ? -1 : 1;
    const columnOffset = isHorizontal && readingMode === READING_MODE.AMINO_ACIDS
      ? offset * AMINO_ACID_CODON_WIDTH
      : offset;

    const cells = selection.cells;
    if (cells) {
      if (direction === EDITOR_DIRECTION.LEFT || direction === EDITOR_DIRECTION.RIGHT) {
        if (
          cells.startCol + columnOffset < 0
          || cells.endCol + columnOffset >= metaData.alignmentWidth
        ) {
          return null;
        }
        const movedSelection: EditorSelection = {
          cells: {
            endCol: cells.endCol + columnOffset,
            endRow: cells.endRow,
            startCol: cells.startCol + columnOffset,
            startRow: cells.startRow,
          },
        };
        return readingMode === READING_MODE.AMINO_ACIDS
          ? SequenceEditorUtil.getAminoAcidAlignedSelection(movedSelection, readingFrame, metaData.alignmentWidth)
          : movedSelection;
      }
      if (offset < 0 ? cells.startRow <= 0 : cells.endRow >= metaData.sequenceCount - 1) {
        return null;
      }
      return {
        cells: {
          endCol: cells.endCol,
          endRow: cells.endRow + offset,
          startCol: cells.startCol,
          startRow: cells.startRow + offset,
        },
      };
    }

    const cols = selection.cols;
    if (cols) {
      if ((direction !== EDITOR_DIRECTION.LEFT && direction !== EDITOR_DIRECTION.RIGHT) || cols.length === 0) {
        return null;
      }
      const min = Math.min(...cols);
      const max = Math.max(...cols);
      if (offset < 0 ? min <= 0 : max >= metaData.alignmentWidth - 1) {
        return null;
      }
      if (isHorizontal && readingMode === READING_MODE.AMINO_ACIDS) {
        if (min + columnOffset < 0 || max + columnOffset >= metaData.alignmentWidth) {
          return null;
        }
        return SequenceEditorUtil.getAminoAcidAlignedSelection({
          cols: cols.map(col => col + columnOffset),
        }, readingFrame, metaData.alignmentWidth);
      }
      return { cols: cols.map(col => col + offset) };
    }

    const rows = selection.rows;
    if (rows) {
      if ((direction !== EDITOR_DIRECTION.UP && direction !== EDITOR_DIRECTION.DOWN) || rows.length === 0) {
        return null;
      }
      return SequenceEditorUtil.getMovedRowsRelativeSelection(selection, direction, metaData);
    }

    return null;
  }

  public static getMutateArguments(selection: EditorSelection | null, metaData: EngineMeta, offset: number = 0): { columns: number[]; rows: number[] } | undefined {
    const cells = selection?.cells;
    if (cells) {
      const startCol = cells.startCol + offset;
      const endCol = cells.endCol + offset;
      return {
        columns: Array.from({ length: endCol - startCol + 1 }, (_, index) => startCol + index),
        rows: Array.from({ length: cells.endRow - cells.startRow + 1 }, (_, index) => cells.startRow + index),
      };
    }

    const cols = selection?.cols;
    if (cols) {
      return {
        columns: cols.map((col) => col + offset),
        rows: Array.from({ length: metaData.sequenceCount }, (_, index) => index),
      };
    }

    const rows = selection?.rows;
    if (rows) {
      return {
        columns: Array.from({ length: metaData.alignmentWidth }, (_, index) => index + offset),
        rows,
      };
    }

    return undefined;
  }

  /**
   * Performs a hit-test against the tree assembly's path maps to find the
   * tree node or line segment under the mouse cursor.
   *
   * Checks in priority order: node dots (via `isPointInPath`) -> horizontal
   * branch lines (with ±1 px vertical tolerance) -> vertical connector lines
   * (with ±1 px horizontal tolerance).
   *
   * @param params.canvas - The canvas element that received the mouse event.
   * @param params.event - The mouse event providing cursor coordinates.
   * @param params.treeAssembly - The assembly containing path maps to hit-test against.
  * @param params.devicePixelRatio - Screen DPR used when the canvas backing store is scaled.
   * @returns The {@link EditorPathProperties} of the hit cell, or `undefined` if nothing was hit.
   */
  public static getPathPropertiesFromCanvas(params: { canvas: HTMLCanvasElement; devicePixelRatio: number; editorAssembly: EditorAssembly; event: MouseEvent }): EditorPathProperties | undefined {
    const { canvas, devicePixelRatio, editorAssembly, event } = params;

    const ctx = SequenceEditorUtil.getCanvasContext(canvas);
    const rect = canvas.getBoundingClientRect();
    const canvasScaleX = canvas.width / rect.width;
    const canvasScaleY = canvas.height / rect.height;
    const canvasX = (event.clientX - rect.left) * canvasScaleX / devicePixelRatio;
    const canvasY = (event.clientY - rect.top) * canvasScaleY / devicePixelRatio;

    for (const [path, pathProperties] of editorAssembly.ruler.pathPropertiesMap) {
      if (ctx.isPointInPath(path, canvasX, canvasY)) {
        return pathProperties;
      }
    }

    for (const [path, pathProperties] of editorAssembly.labels.pathPropertiesMap) {
      if (ctx.isPointInPath(path, canvasX, canvasY)) {
        return pathProperties;
      }
    }

    for (const [path, pathProperties] of editorAssembly.divider.pathPropertiesMap) {
      if (ctx.isPointInPath(path, canvasX, canvasY)) {
        return pathProperties;
      }
    }

    for (const [path, pathProperties] of editorAssembly.cells.pathPropertiesMap) {
      if (ctx.isPointInPath(path, canvasX, canvasY)) {
        return pathProperties;
      }
    }

    return undefined;
  }

  public static getPostDeleteRowsSelection(selection: EditorSelection | null, sequenceCount: number): EditorSelection | null {
    const rows = selection?.rows;
    if (!rows?.length) {
      return null;
    }

    const deletedRows = Array.from(new Set(rows.filter(row => Number.isInteger(row) && row >= 0 && row < sequenceCount))).sort((a, b) => a - b);
    if (deletedRows.length === 0) {
      return null;
    }

    const remainingRowCount = sequenceCount - deletedRows.length;
    if (remainingRowCount === 0) {
      return null;
    }

    const startRow = Math.min(deletedRows[0], remainingRowCount - 1);
    const selectedRowCount = Math.min(deletedRows.length, remainingRowCount - startRow);
    return {
      rows: Array.from({ length: selectedRowCount }, (_, index) => startRow + index),
    };
  }

  public static getPostPasteSequencesSelection(selection: EditorSelection | null, insertedFasta: string): EditorSelection | null {
    if (!selection) {
      return null;
    }

    const prependedNumRows = insertedFasta.trim().split('\n').filter(line => line.startsWith('>')).map((_, index) => index);

    if (selection.cols) {
      return {
        cols: selection.cols,
      };
    }
    if (selection.rows) {
      // move the current selection down by the number of prepended rows
      return {
        rows: selection.rows.map(row => row + prependedNumRows.length),
      };
    }
    if (selection.cells) {
      return {
        cells: {
          endCol: selection.cells.endCol,
          endRow: selection.cells.endRow + prependedNumRows.length,
          startCol: selection.cells.startCol,
          startRow: selection.cells.startRow + prependedNumRows.length,
        },
      };
    }
    return null;
  }

  public static getPostUpsertSelection(selection: EditorSelection | null, direction: EDITOR_DIRECTION): EditorSelection | null {
    if (!selection) {
      return null;
    }

    if (direction !== EDITOR_DIRECTION.LEFT && direction !== EDITOR_DIRECTION.RIGHT) {
      return selection;
    }

    const offset = direction === EDITOR_DIRECTION.LEFT ? -1 : 1;

    const cells = selection.cells;
    if (cells) {
      const nextStartCol = cells.startCol + offset;
      const nextEndCol = cells.endCol + offset;
      if (nextStartCol < 0) {
        return selection;
      }
      return {
        cells: {
          endCol: nextEndCol,
          endRow: cells.endRow,
          startCol: nextStartCol,
          startRow: cells.startRow,
        },
      };
    }

    const cols = selection.cols;
    if (cols) {
      const nextCols = cols.map(col => col + offset);
      if (nextCols.some(col => col < 0)) {
        return selection;
      }
      return {
        cols: nextCols,
      };
    }

    const rows = selection.rows;
    if (rows) {
      return {
        rows,
      };
    }

    return null;
  }

  public static getRowsToMove(selection: EditorSelection | null, direction: EDITOR_DIRECTION, metaData: EngineMeta): number[] | undefined {
    const cells = selection?.cells;
    const rows = selection?.rows ?? (cells
      ? Array.from({ length: cells.endRow - cells.startRow + 1 }, (_, index) => cells.startRow + index)
      : undefined);
    if (!rows || rows.length === 0) {
      return undefined;
    }

    const sortedRows = [...new Set(rows)].sort((a, b) => a - b);
    const k = sortedRows.length;
    if (k === 0 || k === metaData.sequenceCount) {
      return undefined;
    }

    if (direction === EDITOR_DIRECTION.UP) {
      const alreadyAtTop = sortedRows.every((row, idx) => row === idx);
      if (alreadyAtTop) {
        return undefined;
      }
    } else if (direction === EDITOR_DIRECTION.DOWN) {
      const alreadyAtBottom = sortedRows.every((row, idx) => row === metaData.sequenceCount - k + idx);
      if (alreadyAtBottom) {
        return undefined;
      }
    }
    return rows;
  }

  public static getScrollLeftForReadingModeChange(
    scrollLeft: number,
    readingMode: READING_MODE,
    prevReadingMode: READING_MODE,
  ): number {
    if (readingMode === prevReadingMode) {
      return scrollLeft;
    }
    if (readingMode === READING_MODE.AMINO_ACIDS_CONDENSED) {
      return scrollLeft / 3;
    }
    if (prevReadingMode === READING_MODE.AMINO_ACIDS_CONDENSED) {
      return scrollLeft * 3;
    }
    return scrollLeft;
  }

  public static getSelectedFasta(fasta: string, selection: EditorSelection | null): string {
    if (!selection) {
      return '';
    }

    const parseResult = FastaUtil.parseFasta(fasta);
    if (parseResult.error) {
      throw new Error(parseResult.error);
    }

    const getValidRows = (rows: number[]): string[] => [...new Set(rows)]
      .filter((row) => Number.isInteger(row) && row >= 0 && row < parseResult.sequences.length)
      .sort((firstRow, secondRow) => firstRow - secondRow)
      .map((row) => parseResult.sequences[row].sequence);

    let selectedSequences: string[];
    if (selection.cells) {
      const { endCol, endRow, startCol, startRow } = selection.cells;
      const firstRow = Math.min(startRow, endRow);
      const lastRow = Math.max(startRow, endRow);
      const firstCol = Math.min(startCol, endCol);
      const lastCol = Math.max(startCol, endCol);
      selectedSequences = getValidRows(
        Array.from({ length: lastRow - firstRow + 1 }, (_, index) => firstRow + index),
      ).map((sequence) => sequence.slice(firstCol, lastCol + 1));
    } else if (selection.cols) {
      const columns = [...new Set(selection.cols)]
        .filter((column) => Number.isInteger(column) && column >= 0)
        .sort((firstColumn, secondColumn) => firstColumn - secondColumn);
      if (columns.length === 0) {
        return '';
      }
      selectedSequences = getValidRows(
        Array.from({ length: parseResult.sequences.length }, (_, row) => row),
      ).map((sequence) => columns.map((column) => sequence[column] ?? '').join(''));
    } else {
      selectedSequences = getValidRows(selection.rows ?? []);
    }

    return selectedSequences
      .map((sequence) => `>${StringUtil.createUuid()}\n${sequence}\n`)
      .join('');
  }

  public static getSelectionFromPathProperties(params: {
    alignmentWidth?: number;
    endPath: EditorPathProperties;
    readingFrame?: number;
    readingMode?: READING_MODE;
    startPath: EditorPathProperties;
  }): EditorSelection | undefined {
    const {
      alignmentWidth,
      endPath,
      readingFrame = 1,
      readingMode = READING_MODE.NUCLEOTIDE,
      startPath,
    } = params;
    const alignSelection = (selection: EditorSelection): EditorSelection => (
      readingMode === READING_MODE.AMINO_ACIDS && alignmentWidth !== undefined
        ? SequenceEditorUtil.getAminoAcidAlignedSelection(selection, readingFrame, alignmentWidth)
        : selection
    );

    if (startPath.type === EDITOR_PATH_PROPERTIES_TYPE.RULER && (
      endPath.type === EDITOR_PATH_PROPERTIES_TYPE.RULER ||
      endPath.type === EDITOR_PATH_PROPERTIES_TYPE.CELL
    )) {
      const startCol = Math.min(startPath.col, endPath.col);
      const endCol = Math.max(startPath.col, endPath.col);
      return alignSelection({
        cols: Array.from({ length: endCol - startCol + 1 }, (_, index) => startCol + index),
      });
    }

    if (startPath.type === EDITOR_PATH_PROPERTIES_TYPE.CELL && endPath.type === EDITOR_PATH_PROPERTIES_TYPE.CELL) {
      return alignSelection({
        cells: {
          endCol: Math.max(startPath.col, endPath.col),
          endRow: Math.max(startPath.row, endPath.row),
          startCol: Math.min(startPath.col, endPath.col),
          startRow: Math.min(startPath.row, endPath.row),
        },
      });
    }

    if (startPath.type === EDITOR_PATH_PROPERTIES_TYPE.LABEL && endPath.type === EDITOR_PATH_PROPERTIES_TYPE.LABEL) {
      const startRow = Math.min(startPath.row, endPath.row);
      const endRow = Math.max(startPath.row, endPath.row);
      return {
        rows: Array.from({ length: endRow - startRow + 1 }, (_, index) => startRow + index),
      };
    }

    return undefined;
  }

  public static getShiftClickSelection(params: {
    alignmentWidth?: number;
    currentSelection: EditorSelection | null;
    endPath: EditorPathProperties;
    readingFrame?: number;
    readingMode?: READING_MODE;
    startPath: EditorPathProperties | null;
  }): EditorSelection | undefined {
    const {
      alignmentWidth,
      currentSelection,
      endPath,
      readingFrame,
      readingMode,
      startPath,
    } = params;
    if (!currentSelection || !startPath) {
      return undefined;
    }

    if (
      currentSelection.rows?.length &&
      startPath.type === EDITOR_PATH_PROPERTIES_TYPE.LABEL &&
      endPath.type === EDITOR_PATH_PROPERTIES_TYPE.LABEL
    ) {
      return SequenceEditorUtil.getSelectionFromPathProperties({
        alignmentWidth,
        endPath,
        readingFrame,
        readingMode,
        startPath,
      });
    }

    if (
      currentSelection.cols?.length &&
      startPath.type === EDITOR_PATH_PROPERTIES_TYPE.RULER &&
      (endPath.type === EDITOR_PATH_PROPERTIES_TYPE.RULER || endPath.type === EDITOR_PATH_PROPERTIES_TYPE.CELL)
    ) {
      return SequenceEditorUtil.getSelectionFromPathProperties({
        alignmentWidth,
        endPath,
        readingFrame,
        readingMode,
        startPath,
      });
    }

    return undefined;
  }

  public static getSingleSelectedRow(selection: EditorSelection | null): number | undefined {
    const rows = selection?.rows;
    return rows?.length === 1 ? rows[0] : undefined;
  }

  public static getStatusBarSelectionStats(selection: EditorSelection | null, meta: EngineMeta | null = null): StatusBarSelectionStats {
    if (!selection) {
      return {
        cols: 0,
        pos: 0,
        selectedSeqs: 0,
        totalSelectedChars: 0,
      };
    }

    if (selection.cells) {
      const cols = selection.cells.endCol - selection.cells.startCol + 1;
      const selectedSeqs = selection.cells.endRow - selection.cells.startRow + 1;
      return {
        cols,
        pos: selection.cells.startCol + 1,
        selectedSeqs,
        totalSelectedChars: cols * selectedSeqs,
      };
    }

    if (selection.cols) {
      const cols = selection.cols.length;
      const selectedSeqs = meta?.sequenceCount ?? 0;
      return {
        cols,
        pos: selection.cols[0] === undefined ? 0 : selection.cols[0] + 1,
        selectedSeqs,
        totalSelectedChars: cols * selectedSeqs,
      };
    }

    const selectedSeqs = selection.rows?.length ?? 0;
    const cols = meta?.alignmentWidth ?? 0;
    return {
      cols,
      pos: 0,
      selectedSeqs,
      totalSelectedChars: cols * selectedSeqs,
    };
  }

  public static getUpsertArguments(selection: EditorSelection | null, metaData: EngineMeta, offset: number = 0): { col: number; rows: number[] } | undefined {
    const cells = selection?.cells;
    if (cells) {
      return {
        col: cells.startCol + offset,
        rows: Array.from({ length: cells.endRow - cells.startRow + 1 }, (_, index) => cells.startRow + index),
      };
    }

    const cols = selection?.cols;
    if (cols) {
      return {
        col: cols[0] + offset,
        rows: Array.from({ length: metaData.sequenceCount }, (_, index) => index),
      };
    }

    const rows = selection?.rows;
    if (rows) {
      return {
        col: 0 + offset,
        rows,
      };
    }

    return undefined;
  }

  public static getVisibleGridRange(params: {
    geometry?: GridGeometry;
    numCols: number;
    numRows: number;
    scrollLeft: number;
    scrollTop: number;
    viewportHeight: number;
    viewportWidth: number;
  }): VisibleGridRange {
    const {
      geometry = DEFAULT_GRID_GEOMETRY,
      numCols,
      numRows,
      scrollLeft,
      scrollTop,
      viewportHeight,
      viewportWidth,
    } = params;
    const gridStart = geometry.labelWidth + geometry.dividerWidth;
    const visibleStartCol = Math.max(0, Math.floor(scrollLeft / geometry.cellWidth));
    const visibleEndCol = Math.min(
      numCols,
      visibleStartCol + Math.max(1, Math.ceil((viewportWidth - gridStart) / geometry.cellWidth) + 1),
    );
    const visibleStartRow = Math.max(0, Math.floor(Math.max(0, scrollTop - geometry.rulerHeight) / geometry.cellHeight));
    const visibleEndRow = Math.min(
      numRows,
      visibleStartRow + Math.max(1, Math.ceil((viewportHeight - geometry.rulerHeight) / geometry.cellHeight) + 1),
    );

    return {
      cache: {
        endCol: Math.min(numCols, visibleEndCol + geometry.numOverscanCols),
        endRow: Math.min(numRows, visibleEndRow + geometry.numOverscanRows),
        startCol: Math.max(0, visibleStartCol - geometry.numOverscanCols),
        startRow: Math.max(0, visibleStartRow - geometry.numOverscanRows),
      },
      visible: {
        endCol: visibleEndCol,
        endRow: visibleEndRow,
        startCol: visibleStartCol,
        startRow: visibleStartRow,
      },
    };
  }

  public static isWithinGridRange(params: { cachedGridRange: GridRange; visibleGridRange: GridRange }): boolean {
    const { cachedGridRange, visibleGridRange } = params;
    return (
      visibleGridRange.startCol >= cachedGridRange.startCol &&
      visibleGridRange.endCol <= cachedGridRange.endCol &&
      visibleGridRange.startRow >= cachedGridRange.startRow &&
      visibleGridRange.endRow <= cachedGridRange.endRow
    );
  }

  public static scrollToPosition(params: {
    geometry: GridGeometry;
    scrollContainer: null | Pick<HTMLDivElement, 'scrollLeft' | 'scrollTo' | 'scrollTop'>;
    x: null | number;
    y: null | number;
  }): void {
    const {
      geometry,
      scrollContainer,
      x,
      y,
    } = params;
    if (!scrollContainer) {
      return;
    }
    scrollContainer.scrollTo({
      left: x === null ? scrollContainer.scrollLeft : Math.max(0, x - 1) * geometry.cellWidth,
      top: y === null ? scrollContainer.scrollTop : Math.max(0, y - 1) * geometry.cellHeight,
    });
  }

  public static scrollToSearchResult(params: {
    geometry: GridGeometry;
    readingFrame: number;
    readingMode: READING_MODE;
    scrollContainer: null | Pick<HTMLDivElement, 'scrollLeft' | 'scrollTo' | 'scrollTop'>;
    searchResult: EngineSearchResult | null;
    searchResultHighlightedIndex: null | number;
  }): void {
    const {
      geometry,
      readingFrame,
      readingMode,
      scrollContainer,
      searchResult,
      searchResultHighlightedIndex,
    } = params;
    if (!searchResult || searchResultHighlightedIndex === null) {
      return;
    }

    const searchHit = SequenceEditorUtil.searchHitAt(searchResult, searchResultHighlightedIndex);
    if (!searchHit) {
      return;
    }
    const { startCol } = SequenceEditorUtil.getSearchHitDisplayRange(searchHit, searchResult.query, readingMode, readingFrame);
    SequenceEditorUtil.scrollToPosition({
      geometry,
      scrollContainer,
      x: startCol + 1,
      y: searchHit.row + 1,
    });
  }

  public static shouldClearSearchOnReadingModeChange(readingMode: READING_MODE, prevReadingMode: READING_MODE): boolean {
    if (readingMode === prevReadingMode) {
      return false;
    }

    const isNucleotideMode = (mode: READING_MODE) => (
      mode === READING_MODE.NUCLEOTIDE
      || mode === READING_MODE.NUCLEOTIDE_PLUS_AMINO_ACIDS
    );
    const isAminoAcidMode = (mode: READING_MODE) => (
      mode === READING_MODE.AMINO_ACIDS
      || mode === READING_MODE.AMINO_ACIDS_CONDENSED
    );

    return !(
      (isNucleotideMode(readingMode) && isNucleotideMode(prevReadingMode))
      || (isAminoAcidMode(readingMode) && isAminoAcidMode(prevReadingMode))
    );
  }

  public static shouldClearSelectionOnReadingViewChange(selection: EditorSelection | null): boolean {
    return selection?.cells !== undefined || Boolean(selection?.cols?.length);
  }

  public static shouldReapplySearchOnReadingFrameChange(readingFrame: number, prevReadingFrame: number): boolean {
    return readingFrame !== prevReadingFrame;
  }

  /**
  * Helper that wraps a canvas drawing callback with a DPR-aware transform, then
  * restores the context to its pre-call state.
   *
   * @param canvas - The canvas element whose 2D context to use.
   * @param devicePixelRatio - Screen DPR to scale up for HiDPI rendering.
   * @param callback - Drawing operations to perform inside the transform.
   */
  private static draw(canvas: HTMLCanvasElement, devicePixelRatio: number, callback: (ctx: CanvasRenderingContext2D) => void): void {
    const ctx = SequenceEditorUtil.getCanvasContext(canvas);
    ctx.setTransform(devicePixelRatio, 0, 0, devicePixelRatio, 0, 0);
    callback(ctx);
    ctx.setTransform(1, 0, 0, 1, 0, 0);
  }

  private static drawCell({
    bytes,
    cellHeight,
    cellRenderConfig,
    cellWidth,
    col,
    cols,
    context,
    editorAssembly,
    gridStart,
    highlightedSearchMatchFlags,
    highlightedSearchMatchPath,
    highlightedSearchRowFlags,
    isCellSelected,
    row,
    scrollLeft,
    searchMatchFlags,
    searchMatchPath,
    searchRowFlags,
    startCol,
    startRow,
    viewportWidth,
    x,
    y,
  }: {
    bytes: Uint8Array;
    cellHeight: number;
    cellRenderConfig: CellRenderConfig;
    cellWidth: number;
    col: number;
    cols: number;
    context: CanvasRenderingContext2D;
    editorAssembly: EditorAssembly;
    gridStart: number;
    highlightedSearchMatchFlags: null | Uint8Array;
    highlightedSearchMatchPath: null | Path2D;
    highlightedSearchRowFlags: null | Uint8Array;
    isCellSelected: (row: number, col: number) => boolean;
    row: number;
    scrollLeft: number;
    searchMatchFlags: null | Uint8Array;
    searchMatchPath: null | Path2D;
    searchRowFlags: null | Uint8Array;
    startCol: number;
    startRow: number;
    viewportWidth: number;
    x: number;
    y: number;
  }): { hasHighlightedSearchMatches: boolean; hasSearchMatches: boolean } {
    const cellCol = startCol + col;
    const cellRow = startRow + row;
    const { colorByte, colors, label } = SequenceEditorUtil.getCellRenderData({
      bytes,
      cellCol,
      cellRenderConfig,
      cellRow,
      col,
      cols,
      row,
      startCol,
    });
    let cellBackground = colors.background;
    if (colorByte === undefined) {
      cellBackground = '#e9eef2';
    } else if (colorByte === ' '.charCodeAt(0)) {
      cellBackground = '#f7f8f9';
    }
    let cellForeground = colors.foreground;
    if (isCellSelected(cellRow, cellCol)) {
      cellBackground = colors.backgroundSelected;
      cellForeground = colors.foregroundSelected;
    }
    const cellIndex = row * cols + col;
    const matchesSearch = searchMatchFlags?.[cellIndex] === 1;
    const matchesHighlightedSearch = highlightedSearchMatchFlags?.[cellIndex] === 1;
    let searchOutlineX = x;
    let searchOutlineWidth = cellWidth;
    let shouldDrawSearchOutline = matchesSearch;
    let visibleSearchGroupStartCol = cellCol;
    let visibleSearchGroupEndCol = cellCol + 1;
    if (
      matchesSearch
      && cellRenderConfig.readingMode === READING_MODE.AMINO_ACIDS
      && searchRowFlags?.[row] !== 1
    ) {
      const frameOffset = cellRenderConfig.readingFrame - 1;
      const groupStartCol = cellCol < frameOffset
        ? 0
        : frameOffset + Math.floor((cellCol - frameOffset) / 3) * 3;
      const maxGroupWidth = cellCol < frameOffset ? frameOffset : 3;
      let groupWidth = 0;
      while (groupWidth < maxGroupWidth && groupStartCol + groupWidth < cellRenderConfig.meta.alignmentWidth) {
        const overlayByte = SequenceEditorUtil.getCellOverlayByte({
          aminoAcidCodonOverlay: cellRenderConfig.aminoAcidCodonOverlay,
          cellCol: groupStartCol + groupWidth,
          cellRow,
          meta: cellRenderConfig.meta,
        });
        if (overlayByte === undefined || overlayByte === ' '.charCodeAt(0)) {
          break;
        }
        groupWidth++;
      }

      const firstVisibleCol = Math.max(startCol, Math.floor(scrollLeft / cellWidth), groupStartCol);
      const endVisibleCol = Math.min(
        startCol + cols,
        Math.floor((viewportWidth - gridStart + scrollLeft) / cellWidth) + 1,
        groupStartCol + groupWidth,
      );
      visibleSearchGroupStartCol = firstVisibleCol;
      visibleSearchGroupEndCol = endVisibleCol;
      shouldDrawSearchOutline = cellCol === firstVisibleCol && firstVisibleCol < endVisibleCol;
      if (shouldDrawSearchOutline) {
        searchOutlineX = Math.max(gridStart, x);
        searchOutlineWidth = Math.min(
          viewportWidth,
          gridStart + endVisibleCol * cellWidth - scrollLeft,
        ) - searchOutlineX;
      }
    }
    const rectanglePath = new Path2D();
    rectanglePath.rect(x, y, cellWidth, cellHeight);
    rectanglePath.closePath();
    editorAssembly.cells.pathPropertiesMap.set(rectanglePath, {
      col: cellCol,
      row: cellRow,
      type: EDITOR_PATH_PROPERTIES_TYPE.CELL,
    });
    context.fillStyle = cellBackground;
    const fillX = Math.floor(x);
    const fillY = Math.floor(y);
    const fillRight = Math.ceil(x + cellWidth);
    const fillBottom = Math.ceil(y + cellHeight);
    context.fillRect(fillX, fillY, fillRight - fillX, fillBottom - fillY);
    const isHighlightedAminoAcidMatch = matchesHighlightedSearch
      && cellRenderConfig.readingMode === READING_MODE.AMINO_ACIDS
      && searchRowFlags?.[row] !== 1;
    if (isHighlightedAminoAcidMatch) {
      if (cellCol >= visibleSearchGroupStartCol && cellCol < visibleSearchGroupEndCol) {
        const highlightLeft = cellCol === visibleSearchGroupStartCol ? Math.max(gridStart, x) + 2 : x;
        const highlightRight = cellCol === visibleSearchGroupEndCol - 1
          ? Math.min(viewportWidth, x + cellWidth) - 2
          : x + cellWidth;
        context.fillStyle = 'rgba(255, 193, 7, 0.35)';
        context.fillRect(
          highlightLeft,
          y + 2,
          Math.max(0, highlightRight - highlightLeft),
          Math.max(0, cellHeight - 4),
        );
      }
    } else if (matchesHighlightedSearch || highlightedSearchRowFlags?.[row] === 1) {
      context.fillStyle = 'rgba(255, 193, 7, 0.35)';
      context.fillRect(x + 2, y + 2, Math.max(0, cellWidth - 4), Math.max(0, cellHeight - 4));
    }
    context.fillStyle = cellForeground;
    context.textAlign = 'center';
    context.textBaseline = 'middle';
    context.fillText(label, x + cellWidth / 2, y + cellHeight / 2);
    let hasHighlightedSearchMatches = false;
    if ((matchesSearch || searchRowFlags?.[row] === 1) && searchMatchPath && shouldDrawSearchOutline) {
      searchMatchPath.rect(searchOutlineX + 0.5, y + 0.5, searchOutlineWidth - 1, cellHeight - 1);
      if ((matchesHighlightedSearch || highlightedSearchRowFlags?.[row] === 1) && highlightedSearchMatchPath) {
        hasHighlightedSearchMatches = true;
        highlightedSearchMatchPath.rect(searchOutlineX + 1, y + 1, searchOutlineWidth - 2, cellHeight - 2);
      }
    }
    return {
      hasHighlightedSearchMatches,
      hasSearchMatches: matchesSearch || searchRowFlags?.[row] === 1,
    };
  }

  private static drawCells({
    bytes,
    cellHeight,
    cellRenderConfig,
    cellWidth,
    cols,
    context,
    editorAssembly,
    gridStart,
    isCellSelected,
    rows,
    rulerHeight,
    scrollLeft,
    scrollTop,
    searchRenderState,
    startCol,
    startRow,
    viewportHeight,
    viewportWidth,
  }: {
    bytes: Uint8Array;
    cellHeight: number;
    cellRenderConfig: CellRenderConfig;
    cellWidth: number;
    cols: number;
    context: CanvasRenderingContext2D;
    editorAssembly: EditorAssembly;
    gridStart: number;
    isCellSelected: (row: number, col: number) => boolean;
    rows: number;
    rulerHeight: number;
    scrollLeft: number;
    scrollTop: number;
    searchRenderState: SearchRenderState;
    startCol: number;
    startRow: number;
    viewportHeight: number;
    viewportWidth: number;
  }): { hasHighlightedSearchMatches: boolean; hasSearchMatches: boolean } {
    let hasHighlightedSearchMatches = false;
    let hasSearchMatches = false;
    const {
      highlightedSearchMatchFlags,
      highlightedSearchMatchPath,
      highlightedSearchRowFlags,
      searchMatchFlags,
      searchMatchPath,
      searchRowFlags,
    } = searchRenderState;

    for (let row = 0; row < rows; row++) {
      const y = (startRow + row) * cellHeight + rulerHeight - scrollTop;
      if (y + cellHeight < rulerHeight || y > viewportHeight) {
        continue;
      }
      for (let col = 0; col < cols; col++) {
        const x = (startCol + col) * cellWidth + gridStart - scrollLeft;
        if (x + cellWidth < gridStart || x > viewportWidth) {
          continue;
        }
        const result = SequenceEditorUtil.drawCell({
          bytes,
          cellHeight,
          cellRenderConfig,
          cellWidth,
          col,
          cols,
          context,
          editorAssembly,
          gridStart,
          highlightedSearchMatchFlags,
          highlightedSearchMatchPath,
          highlightedSearchRowFlags,
          isCellSelected,
          row,
          scrollLeft,
          searchMatchFlags,
          searchMatchPath,
          searchRowFlags,
          startCol,
          startRow,
          viewportWidth,
          x,
          y,
        });
        hasSearchMatches ||= result.hasSearchMatches;
        hasHighlightedSearchMatches ||= result.hasHighlightedSearchMatches;
      }
    }

    return { hasHighlightedSearchMatches, hasSearchMatches };
  }

  private static getCanvasContext(canvas: HTMLCanvasElement): CanvasRenderingContext2D {
    const ctx = canvas.getContext('2d');
    if (!ctx) {
      throw new Error('Failed to acquire 2D canvas context.');
    }
    return ctx;
  }

  private static getCellDiffHighlightingResult({
    cellCol,
    cellRow,
    diffCellByte,
    diffHighlightingReferenceRow,
    diffHighlightingReferenceRowResult,
    isDiffHighlightingEnabled,
    meta,
    readingMode,
  }: {
    cellCol: number;
    cellRow: number;
    diffCellByte: number | undefined;
    diffHighlightingReferenceRow: number;
    diffHighlightingReferenceRowResult: EngineViewportResult | null;
    isDiffHighlightingEnabled: boolean;
    meta: EngineMeta;
    readingMode: READING_MODE;
  }): DiffHighlightingResult | null {
    if (!isDiffHighlightingEnabled || !diffHighlightingReferenceRowResult) {
      return null;
    }

    const referenceCharacter = SequenceEditorUtil.getReferenceCharacter({
      cellCol,
      diffHighlightingReferenceRow,
      diffHighlightingReferenceRowResult,
      meta,
      readingMode,
    });

    return SequenceEditorUtil.getDiffHighlightingResult({
      cellCharacter: diffCellByte === undefined ? undefined : String.fromCodePoint(diffCellByte),
      isEnabled: isDiffHighlightingEnabled,
      isReferenceRow: cellRow === diffHighlightingReferenceRow,
      referenceCharacter,
    });
  }

  private static getCellOverlayByte({
    aminoAcidCodonOverlay,
    cellCol,
    cellRow,
    meta,
  }: {
    aminoAcidCodonOverlay: Uint8Array | undefined;
    cellCol: number;
    cellRow: number;
    meta: EngineMeta;
  }): number | undefined {
    if (aminoAcidCodonOverlay && cellRow < meta.sequenceCount && cellCol < meta.alignmentWidth) {
      return aminoAcidCodonOverlay[cellRow * meta.alignmentWidth + cellCol];
    }

    return undefined;
  }

  private static getCellRenderConfig({
    aminoAcidCodonOverlay,
    aminoAcidPalette,
    diffHighlightingReferenceRow,
    diffHighlightingReferenceRowResult,
    isDiffHighlightingEnabled,
    meta,
    nucleotidePalette,
    readingFrame,
    readingMode,
  }: {
    aminoAcidCodonOverlay?: Uint8Array;
    aminoAcidPalette: AminoAcidPalette;
    diffHighlightingReferenceRow: number;
    diffHighlightingReferenceRowResult: EngineViewportResult | null;
    isDiffHighlightingEnabled: boolean;
    meta: EngineMeta;
    nucleotidePalette: NucleotidePalette;
    readingFrame?: number;
    readingMode?: READING_MODE;
  }): CellRenderConfig {
    const requestedReadingMode = readingMode ?? READING_MODE.NUCLEOTIDE;
    const effectiveReadingMode = (
      aminoAcidCodonOverlay
      || requestedReadingMode === READING_MODE.AMINO_ACIDS_CONDENSED
    ) && requestedReadingMode !== READING_MODE.NUCLEOTIDE
      ? requestedReadingMode
      : READING_MODE.NUCLEOTIDE;
    return {
      aminoAcidCodonOverlay,
      aminoAcidPalette,
      diffHighlightingReferenceRow,
      diffHighlightingReferenceRowResult,
      isDiffHighlightingEnabled,
      meta,
      nucleotidePalette,
      readingFrame: readingFrame ?? 1,
      readingMode: effectiveReadingMode,
    };
  }

  private static getCellRenderData({
    bytes,
    cellCol,
    cellRenderConfig,
    cellRow,
    col,
    cols,
    row,
  }: {
    bytes: Uint8Array;
    cellCol: number;
    cellRenderConfig: CellRenderConfig;
    cellRow: number;
    col: number;
    cols: number;
    row: number;
    startCol: number;
  }): { colorByte: number | undefined; colors: PaletteEntry; label: string } {
    const {
      aminoAcidCodonOverlay,
      aminoAcidPalette,
      diffHighlightingReferenceRow,
      diffHighlightingReferenceRowResult,
      isDiffHighlightingEnabled,
      meta,
      nucleotidePalette,
      readingFrame,
      readingMode,
    } = cellRenderConfig;
    const nucleotideByte = bytes[row * cols + col];
    const overlayByte = SequenceEditorUtil.getCellOverlayByte({
      aminoAcidCodonOverlay,
      cellCol,
      cellRow,
      meta,
    });
    const usesAminoAcidPalette = readingMode === READING_MODE.AMINO_ACIDS
      || readingMode === READING_MODE.NUCLEOTIDE_PLUS_AMINO_ACIDS
      || readingMode === READING_MODE.AMINO_ACIDS_CONDENSED;
    const backgroundByte = usesAminoAcidPalette && readingMode !== READING_MODE.AMINO_ACIDS_CONDENSED
      ? overlayByte
      : nucleotideByte;
    let labelByte: number | undefined = nucleotideByte;
    if (readingMode === READING_MODE.AMINO_ACIDS) {
      labelByte = overlayByte;
      if (
        overlayByte !== undefined
        && cellCol >= readingFrame - 1
        && (cellCol - (readingFrame - 1)) % 3 !== 1
      ) {
        labelByte = undefined;
      }
    }
    const diffCellByte = readingMode === READING_MODE.AMINO_ACIDS ? overlayByte : labelByte;
    let label = labelByte === undefined ? '' : String.fromCharCode(labelByte);
    let backgroundLabel = backgroundByte === undefined ? '' : String.fromCharCode(backgroundByte);
    let foregroundLabel = label;
    const backgroundPalette = usesAminoAcidPalette ? aminoAcidPalette : nucleotidePalette;
    const foregroundPalette = readingMode === READING_MODE.NUCLEOTIDE_PLUS_AMINO_ACIDS
      ? nucleotidePalette
      : backgroundPalette;
    let colorByte = backgroundByte;

    const diffHighlightingResult = SequenceEditorUtil.getCellDiffHighlightingResult({
      cellCol,
      cellRow,
      diffCellByte,
      diffHighlightingReferenceRow,
      diffHighlightingReferenceRowResult,
      isDiffHighlightingEnabled,
      meta,
      readingMode,
    });
    const diffCellRenderData = SequenceEditorUtil.getDiffCellRenderData({
      diffHighlightingResult,
      label,
      labelByte,
      readingMode,
    });
    if (diffCellRenderData) {
      label = diffCellRenderData.label;
      backgroundLabel = diffCellRenderData.backgroundLabel;
      foregroundLabel = diffCellRenderData.foregroundLabel;
      colorByte = diffCellRenderData.colorByte;
    }

    const backgroundColors = PaletteUtil.paletteEntryFor(backgroundPalette, backgroundLabel);
    const foregroundColors = PaletteUtil.paletteEntryFor(
      foregroundPalette,
      foregroundLabel,
    );
    const colors: PaletteEntry = {
      background: backgroundColors.background,
      backgroundSelected: backgroundColors.backgroundSelected,
      foreground: foregroundColors.foreground,
      foregroundSelected: foregroundColors.foregroundSelected,
    };

    return {
      colorByte,
      colors,
      label,
    };
  }

  private static getCodonAlignedColumnRange(
    startCol: number,
    endCol: number,
    readingFrame: number,
    alignmentWidth: number,
  ): { endCol: number; startCol: number } {
    const frameOffset = readingFrame - 1;
    const alignedStartCol = startCol < frameOffset
      ? 0
      : frameOffset + Math.floor((startCol - frameOffset) / AMINO_ACID_CODON_WIDTH) * AMINO_ACID_CODON_WIDTH;
    const alignedEndCol = endCol < frameOffset
      ? frameOffset + AMINO_ACID_CODON_WIDTH - 1
      : frameOffset + Math.floor((endCol - frameOffset) / AMINO_ACID_CODON_WIDTH) * AMINO_ACID_CODON_WIDTH + AMINO_ACID_CODON_WIDTH - 1;

    return {
      endCol: Math.min(alignedEndCol, alignmentWidth - 1),
      startCol: alignedStartCol,
    };
  }

  private static getDiffCellRenderData({
    diffHighlightingResult,
    label,
    labelByte,
    readingMode,
  }: {
    diffHighlightingResult: DiffHighlightingResult | null;
    label: string;
    labelByte: number | undefined;
    readingMode: READING_MODE;
  }): DiffCellRenderData | null {
    if (!diffHighlightingResult) {
      return null;
    }

    const isMissingReference = diffHighlightingResult.kind === 'missing';
    const marker = isMissingReference ? NucleotideSymbol.GAP : NucleotideSymbol.NO_DIFF;
    const markerByte = marker.charCodeAt(0);
    const shouldShowDiffLabel = isMissingReference
      || readingMode !== READING_MODE.AMINO_ACIDS
      || labelByte !== undefined;

    return {
      backgroundLabel: marker,
      colorByte: markerByte,
      foregroundLabel: marker,
      label: shouldShowDiffLabel ? diffHighlightingResult.label : label,
    };
  }

  private static getReferenceCharacter({
    cellCol,
    diffHighlightingReferenceRow,
    diffHighlightingReferenceRowResult,
    meta,
    readingMode,
  }: {
    cellCol: number;
    diffHighlightingReferenceRow: number;
    diffHighlightingReferenceRowResult: EngineViewportResult;
    meta: EngineMeta;
    readingMode: READING_MODE;
  }): string | undefined {
    const referenceRowOffset = diffHighlightingReferenceRow - diffHighlightingReferenceRowResult.startRow;
    const referenceColumnOffset = cellCol - diffHighlightingReferenceRowResult.startCol;
    const hasReferenceCell = referenceRowOffset >= 0
      && referenceRowOffset < diffHighlightingReferenceRowResult.rows
      && referenceColumnOffset >= 0
      && referenceColumnOffset < diffHighlightingReferenceRowResult.cols;
    const referenceNucleotideByte = hasReferenceCell
      ? diffHighlightingReferenceRowResult.bytes[referenceRowOffset * diffHighlightingReferenceRowResult.cols + referenceColumnOffset]
      : undefined;
    const referenceAminoAcidByte = diffHighlightingReferenceRowResult.aminoAcidCodonOverlay?.[
      diffHighlightingReferenceRow * meta.alignmentWidth + cellCol
    ];
    const referenceByte = readingMode === READING_MODE.AMINO_ACIDS
      ? referenceAminoAcidByte
      : referenceNucleotideByte;

    if (
      referenceNucleotideByte === undefined
      || referenceNucleotideByte === ' '.charCodeAt(0)
      || referenceByte === undefined
    ) {
      return undefined;
    }

    return String.fromCodePoint(referenceByte);
  }

  private static getSearchHitDisplayRange(
    hit: SearchMatch,
    query: string,
    readingMode: READING_MODE,
    readingFrame: number,
  ): { endCol: number; startCol: number } {
    const queryLength = Math.max(1, query.length);
    if (hit.matrix_type !== MATRIX_TYPE.AMINO_ACID || readingMode !== READING_MODE.AMINO_ACIDS) {
      return {
        endCol: hit.col + queryLength,
        startCol: hit.col,
      };
    }

    const frameOffset = readingFrame - 1;
    const leadingAminoAcidCount = Math.ceil(frameOffset / 3);
    const hitEndCol = hit.col + queryLength;
    return {
      endCol: hitEndCol <= leadingAminoAcidCount
        ? frameOffset
        : frameOffset + (hitEndCol - leadingAminoAcidCount) * 3,
      startCol: hit.col < leadingAminoAcidCount
        ? 0
        : frameOffset + (hit.col - leadingAminoAcidCount) * 3,
    };
  }

  private static searchHitAt(result: null | SearchResult, index: number): null | SearchMatch {
    return result?.positions[index] ?? null;
  }
}
