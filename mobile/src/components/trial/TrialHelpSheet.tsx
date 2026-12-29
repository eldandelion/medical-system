import React from 'react';
import { ModalBottomSheet } from '../common/ModalBottomSheet';

export interface TrialHelpSheetProps {
  open: boolean;
  onClose: () => void;
  topic?: React.ReactNode;
  checklist?: React.ReactNode;
}

export const TrialHelpSheet: React.FC<TrialHelpSheetProps> = ({
  open,
  onClose,
  topic,
  checklist,
}) => (
  <ModalBottomSheet
    open={open}
    onClose={onClose}
    ariaLabel="帮助"
    title="帮助"
    maxHeightClassName="max-h-[85%]"
    headerClassName="px-4"
    bodyClassName="p-4 pt-2 space-y-3"
    scrimKey="help-scrim"
    sheetKey="help-sheet"
  >
    {topic}
    {checklist}
  </ModalBottomSheet>
);
