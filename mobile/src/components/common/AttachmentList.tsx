import '@material/web/iconbutton/icon-button.js';
import { getFileCapability } from '../../utils/fileType';

export interface Attachment {
  name: string;
  size?: string;
  fileId?: number | string | null;
}

interface AttachmentListProps {
  attachments: Attachment[];
  title?: string;
  className?: string;
  loadingFileId?: string | number | null;
  onPreview?: (file: Attachment) => void;
  onDownload?: (file: Attachment) => void;
  onDelete?: (file: Attachment) => void;
}

/**
 * Material Design 3 inspired Attachment List component.
 * Displays a list of file attachments with preview, download, and delete action handlers.
 */
export function AttachmentList({
  attachments,
  title = '附件',
  className = '',
  loadingFileId,
  onPreview,
  onDownload,
  onDelete,
}: AttachmentListProps) {
  if (!attachments || attachments.length === 0) return null;

  return (
    <div className={`flex flex-col gap-3 ${className}`}>
      <h4 className="text-xs font-bold text-[var(--md-sys-color-on-surface-variant)] uppercase tracking-widest px-1">
        {title} ({attachments.length})
      </h4>
      <div className="grid grid-cols-1 gap-3">
        {attachments.map((file, idx) => {
          const capability = getFileCapability(file.name);
          const isLoading = file.fileId != null && loadingFileId === file.fileId;
          const canPreview = Boolean(onPreview && capability.isPreviewable);
          const rowIsClickable = Boolean(canPreview || onDownload);
          const showActionButton = Boolean(onDelete || onDownload || canPreview);
          const actionIcon = onDelete ? 'delete' : onDownload ? 'download' : 'visibility';
          const actionLabel = onDelete
            ? `删除附件 ${file.name}`
            : onDownload
            ? `下载附件 ${file.name}`
            : `预览附件 ${file.name}`;

          return (
            <div
              key={file.fileId ?? idx}
              className={`p-4 rounded-xl border border-[var(--md-sys-color-outline-variant)] transition-all flex items-center justify-between ${
                rowIsClickable ? 'hover:bg-[var(--md-sys-color-surface-container-low)] group' : ''
              } ${
                isLoading
                  ? 'opacity-60 pointer-events-none'
                  : rowIsClickable
                  ? 'cursor-pointer'
                  : ''
              }`}
              onClick={
                rowIsClickable
                  ? () => {
                      if (canPreview && onPreview) {
                        onPreview(file);
                      } else if (onDownload) {
                        onDownload(file);
                      }
                    }
                  : undefined
              }
            >
              <div className="flex items-center gap-4 min-w-0">
                <div
                  className={`w-10 h-10 rounded-full bg-[var(--md-sys-color-surface-variant)] flex items-center justify-center text-[var(--md-sys-color-on-surface-variant)] transition-colors shrink-0 ${
                    rowIsClickable
                      ? 'group-hover:bg-[var(--md-sys-color-primary-container)] group-hover:text-[var(--md-sys-color-on-primary-container)]'
                      : ''
                  }`}
                >
                  <span className={`material-symbols-outlined text-[20px] ${isLoading ? 'animate-spin' : ''}`}>
                    {isLoading ? 'progress_activity' : capability.iconName}
                  </span>
                </div>
                <div className="flex flex-col min-w-0">
                  <span className="text-[14px] font-medium text-[var(--md-sys-color-on-surface)] truncate">
                    {file.name}
                  </span>
                  <span className="text-[11px] text-[var(--md-sys-color-on-surface-variant)] opacity-60 uppercase">
                    {file.size || ''} {canPreview && !onDelete && '· 点击预览'}
                  </span>
                </div>
              </div>
              {showActionButton && (
                <div className="flex items-center gap-1 shrink-0" onClick={(e) => e.stopPropagation()}>
                  <md-icon-button
                    disabled={isLoading}
                    aria-label={actionLabel}
                    onClick={() => {
                      if (onDelete) {
                        onDelete(file);
                      } else if (onDownload) {
                        onDownload(file);
                      } else if (canPreview && onPreview) {
                        onPreview(file);
                      }
                    }}
                  >
                    <md-icon>{actionIcon}</md-icon>
                  </md-icon-button>
                </div>
              )}
            </div>
          );
        })}
      </div>
    </div>
  );
}
