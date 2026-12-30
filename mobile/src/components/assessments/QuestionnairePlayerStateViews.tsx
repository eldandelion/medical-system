import React from 'react';
import { m } from 'motion/react';
import '@material/web/iconbutton/icon-button.js';
import type { ScaleDetail } from '../../api/intakeApi';
import { PrimaryButton } from '../common/Buttons';
import { SuccessScreen } from '../common/SuccessScreen';

export interface PlayerLoadingViewProps {
  disableExit: boolean;
  onExit: () => void;
}

export const PlayerLoadingView: React.FC<PlayerLoadingViewProps> = ({ disableExit, onExit }) => (
  <m.div
    key="loading"
    initial={{ opacity: 0 }}
    animate={{ opacity: 1 }}
    exit={{ opacity: 0 }}
    transition={{ duration: 0.15 }}
    className="w-full h-full flex flex-col justify-between overflow-hidden"
  >
    <header className="shrink-0 w-full bg-[var(--md-sys-color-surface)]">
      <div className="w-full px-4 sm:px-8 py-2.5 flex items-center">
        <div className="flex items-center gap-2 min-w-0">
          {!disableExit && (
            <md-icon-button onClick={onExit} aria-label="返回测评列表">
              <md-icon>arrow_back</md-icon>
            </md-icon-button>
          )}
          <span className="text-sm font-semibold text-[var(--md-sys-color-on-surface-variant)] truncate">
            正在加载测评...
          </span>
        </div>
      </div>
    </header>

    <main className="flex-1 w-full flex flex-col items-center justify-center p-6 text-center">
      <md-circular-progress indeterminate></md-circular-progress>
      <p className="mt-4 text-sm font-medium text-[var(--md-sys-color-on-surface-variant)]">
        正在加载测评问卷...
      </p>
    </main>
  </m.div>
);

export interface PlayerErrorViewProps {
  error: string | null;
  disableExit: boolean;
  isAlreadyCompletedError: boolean;
  onRetry: () => void;
  onClose: (completed: boolean) => void;
}

export const PlayerErrorView: React.FC<PlayerErrorViewProps> = ({
  error,
  disableExit,
  isAlreadyCompletedError,
  onRetry,
  onClose,
}) => (
  <m.div
    key="error"
    initial={{ opacity: 0 }}
    animate={{ opacity: 1 }}
    exit={{ opacity: 0 }}
    transition={{ duration: 0.15 }}
    className="w-full h-full flex flex-col justify-between overflow-hidden"
  >
    <header className="shrink-0 w-full bg-[var(--md-sys-color-surface)]">
      <div className="w-full px-4 sm:px-8 py-2.5 flex items-center">
        <div className="flex items-center gap-2 min-w-0">
          {!disableExit && (
            <md-icon-button onClick={() => onClose(false)} aria-label="返回测评列表">
              <md-icon>arrow_back</md-icon>
            </md-icon-button>
          )}
          <span className="text-sm font-semibold text-[var(--md-sys-color-on-surface-variant)] truncate">
            问卷加载失败
          </span>
        </div>
      </div>
    </header>

    <main className="flex-1 w-full flex flex-col items-center justify-center p-6 text-center">
      <div className="w-16 h-16 rounded-full bg-[var(--md-sys-color-error-container)] text-[var(--md-sys-color-on-error-container)] flex items-center justify-center mb-4 shadow-sm">
        <md-icon
          style={{
            '--md-icon-size': '32px',
            fontSize: '32px',
            width: '32px',
            height: '32px',
            overflow: 'visible',
          } as React.CSSProperties}
        >
          error
        </md-icon>
      </div>
      <h3 className="text-lg font-bold text-[var(--md-sys-color-on-surface)]">问卷加载失败</h3>
      <p className="text-sm text-[var(--md-sys-color-on-surface-variant)] mt-1 max-w-xs">
        {error || '无法获取测评数据'}
      </p>
      <div className="mt-6">
        {disableExit ? (
          isAlreadyCompletedError ? (
            <PrimaryButton label="继续" icon="arrow_forward" trailingIcon onClick={() => onClose(true)} />
          ) : (
            <PrimaryButton label="重新加载" icon="refresh" onClick={onRetry} />
          )
        ) : (
          <PrimaryButton label="返回测评列表" icon="arrow_back" onClick={() => onClose(false)} />
        )}
      </div>
    </main>
  </m.div>
);

export interface PlayerCompletedViewProps {
  scale: ScaleDetail;
  trialTimepoint?: string;
  onContinue: () => void;
}

export const PlayerCompletedView: React.FC<PlayerCompletedViewProps> = ({
  scale,
  trialTimepoint,
  onContinue,
}) => (
  <m.div
    key="completed"
    initial={{ opacity: 0, scale: 0.97 }}
    animate={{ opacity: 1, scale: 1 }}
    exit={{ opacity: 0 }}
    transition={{ duration: 0.22, ease: 'easeOut' }}
    className="w-full h-full flex justify-center items-center overflow-hidden"
  >
    <div className="w-full max-w-md h-full bg-[var(--md-sys-color-surface)] flex flex-col">
      <SuccessScreen
        title="作答已提交！"
        subtitle={`《${scale?.title || ''}》`}
        description="您的测评数据已安全加密保存在数据库中，后续将由研究与系统管理员进行综合评估。"
        continueLabel={trialTimepoint ? '完成并继续' : '返回测评列表'}
        continueIcon={trialTimepoint ? 'arrow_forward' : 'arrow_back'}
        trailingIcon={Boolean(trialTimepoint)}
        onContinue={onContinue}
      />
    </div>
  </m.div>
);
