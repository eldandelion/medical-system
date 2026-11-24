import React from 'react';
import { motion } from 'motion/react';
import { AttachmentList } from '../common/AttachmentList';
import { ReferralDetails } from '../../types';
import { useDetails } from '../../contexts/DetailsContext';
import { useAttachmentActions } from '../../hooks/useAttachmentActions';

interface ReferralFeedbackTabProps {
  referralDetails: ReferralDetails;
}

export function ReferralFeedbackTab({ referralDetails }: ReferralFeedbackTabProps) {
  const { isFullScreen } = useDetails();
  const { previewAttachment, downloadAttachment, loadingFileId } = useAttachmentActions();

  return (
    <motion.div
      key="feedback"
      initial={{ opacity: 0, x: isFullScreen ? 0 : 10, y: isFullScreen ? 10 : 0 }}
      animate={{ opacity: 1, x: 0, y: 0 }}
      exit={{ opacity: 0, x: isFullScreen ? 0 : -10, y: isFullScreen ? -10 : 0 }}
      transition={{ duration: 0.2 }}
      className="flex flex-col gap-8"
    >
      <div className="flex flex-col gap-6">
        <div className="flex flex-col gap-2">
          <h4 className="text-sm font-bold text-[var(--md-sys-color-primary)] uppercase tracking-widest">医院诊断结果</h4>
          <p className="text-[15px] leading-relaxed text-[var(--md-sys-color-on-surface)] font-normal z-10 pr-6">
            {referralDetails.feedback?.summary || '暂无反馈数据'}
          </p>
        </div>
      </div>

      <AttachmentList
        attachments={referralDetails.feedback?.attachments ?? []}
        title="附件"
        loadingFileId={loadingFileId}
        onPreview={(file) => {
          if (file.fileId && referralDetails.baseInfo?.id) {
            previewAttachment({
              referralId: referralDetails.baseInfo.id,
              fileId: file.fileId,
              name: file.name,
            });
          }
        }}
        onDownload={(file) => {
          if (file.fileId && referralDetails.baseInfo?.id) {
            downloadAttachment({
              referralId: referralDetails.baseInfo.id,
              fileId: file.fileId,
              name: file.name,
            });
          }
        }}
      />
    </motion.div>
  );
}

