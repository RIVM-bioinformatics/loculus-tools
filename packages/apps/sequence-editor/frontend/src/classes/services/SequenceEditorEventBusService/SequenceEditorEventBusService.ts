import { EventBusAbstract } from '@gen-epix/ui-core/classes/abstracts/EventBusAbstract';
import { singleton } from 'tsyringe';

import type { EDITOR_DIRECTION } from '../../../models/editor.models';

export type SequenceEditorEventBusServiceEvent = {
  onCancelRealign: void;
  onCopySelection: void;
  onDeleteBackward: void;
  onDeleteRows: void;
  onDeselect: void;
  onExpandSelection: EDITOR_DIRECTION;
  onExportGappedFasta: void;
  onExportToLoculus: void;
  onExportUngappedFasta: void;
  onGotoPosition: void;
  onInsert: void;
  onMoveCells: EDITOR_DIRECTION;
  onMoveRows: EDITOR_DIRECTION;
  onMoveRowsEnd: EDITOR_DIRECTION;
  onMoveSelection: EDITOR_DIRECTION;
  onMutateSelection: string;
  onOpenInPhylogenyViewer: void;
  onPasteFasta: void;
  onRealign: void;
  onRedo: void;
  onScrollPageDown: void;
  onScrollPageUp: void;
  onScrollToLineEnd: void;
  onScrollToLineStart: void;
  onSearch: string;
  onUndo: void;
};

@singleton()
export class SequenceEditorEventBusService extends EventBusAbstract<SequenceEditorEventBusServiceEvent> {
  public constructor() {
    super();
  }
}
