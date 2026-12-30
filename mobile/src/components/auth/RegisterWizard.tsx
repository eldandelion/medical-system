import React from 'react';
import { getEventTargetValue } from '../../utils/errorMessage';
import { PrimaryButton, TextButton } from '../common/Buttons';

export interface RegisterStep1FormProps {
  regFullName: string;
  onFullNameChange: (value: string) => void;
  regStudentNumber: string;
  onStudentNumberChange: (value: string) => void;
  regPhone: string;
  onPhoneChange: (value: string) => void;
  loading: boolean;
  fieldErrors: Record<string, string>;
  clearFieldError: (field: string) => void;
  onSwitchToLogin: () => void;
  onNext: () => void;
}

export const RegisterStep1Form: React.FC<RegisterStep1FormProps> = ({
  regFullName,
  onFullNameChange,
  regStudentNumber,
  onStudentNumberChange,
  regPhone,
  onPhoneChange,
  loading,
  fieldErrors,
  clearFieldError,
  onSwitchToLogin,
  onNext,
}) => (
  <>
    <h1 className="text-[32px] sm:text-[36px] font-normal leading-[40px] sm:leading-[44px] text-[var(--md-sys-color-on-surface)] tracking-tight">
      创建账号
    </h1>
    <p className="text-[15px] sm:text-[16px] leading-[24px] text-[var(--md-sys-color-on-surface-variant)] mt-3 mb-8 font-normal">
      输入您的基本信息以建立新生档案
    </p>

    <form
      onSubmit={(e) => {
        e.preventDefault();
        onNext();
      }}
      className="space-y-6"
    >
      <div>
        <md-outlined-text-field
          label="真实姓名"
          value={regFullName}
          required
          disabled={loading}
          className="w-full"
          error={!!fieldErrors.regFullName}
          error-text={fieldErrors.regFullName}
          onInput={(e: Event) => {
            onFullNameChange(getEventTargetValue(e));
            clearFieldError('regFullName');
          }}
        />
      </div>

      <div>
        <md-outlined-text-field
          label="学号"
          value={regStudentNumber}
          required
          disabled={loading}
          className="w-full"
          error={!!fieldErrors.regStudentNumber}
          error-text={fieldErrors.regStudentNumber}
          supporting-text="校方分配的个人学号"
          onInput={(e: Event) => {
            onStudentNumberChange(getEventTargetValue(e));
            clearFieldError('regStudentNumber');
          }}
        />
      </div>

      <div>
        <md-outlined-text-field
          type="tel"
          label="手机号码"
          value={regPhone}
          required
          disabled={loading}
          className="w-full"
          error={!!fieldErrors.regPhone}
          error-text={fieldErrors.regPhone}
          supporting-text="用于接收短信验证码"
          onInput={(e: Event) => {
            onPhoneChange(getEventTargetValue(e));
            clearFieldError('regPhone');
          }}
        />
      </div>

      {/* Action Row */}
      <div className="flex items-center justify-between mt-10 pt-4">
        <TextButton
          label="改为登录"
          disabled={loading}
          onClick={onSwitchToLogin}
          className="min-h-[44px] px-4 text-[14px] font-medium"
        />

        <PrimaryButton
          label="下一步"
          disabled={loading}
          onClick={onNext}
          className="min-h-[44px] px-6 text-[14px] font-medium rounded-full"
        />
      </div>
    </form>
  </>
);

export interface RegisterStep2FormProps {
  regPhone: string;
  verificationCode: string;
  onVerificationCodeChange: (value: string) => void;
  countdown: number;
  loading: boolean;
  fieldErrors: Record<string, string>;
  clearFieldError: (field: string) => void;
  onEditPhone: () => void;
  onResendCode: () => void;
  onBack: () => void;
  onNext: () => void;
}

export const RegisterStep2Form: React.FC<RegisterStep2FormProps> = ({
  regPhone,
  verificationCode,
  onVerificationCodeChange,
  countdown,
  loading,
  fieldErrors,
  clearFieldError,
  onEditPhone,
  onResendCode,
  onBack,
  onNext,
}) => (
  <>
    <h1 className="text-[32px] sm:text-[36px] font-normal leading-[40px] sm:leading-[44px] text-[var(--md-sys-color-on-surface)] tracking-tight">
      验证手机号码
    </h1>

    <div className="mt-3 mb-8 text-[15px] sm:text-[16px] leading-[24px] text-[var(--md-sys-color-on-surface-variant)] font-normal">
      <span>系统已向以下号码发送了一条包含 6 位验证码的短信：</span>
      <div className="mt-2 flex items-center gap-2">
        <span className="font-mono font-semibold text-[var(--md-sys-color-on-surface)] text-[16px]">{regPhone}</span>
        <button
          type="button"
          disabled={loading}
          onClick={onEditPhone}
          className="min-h-[44px] inline-flex items-center px-1 text-[13px] text-[var(--md-sys-color-primary)] hover:underline font-medium disabled:opacity-40 disabled:pointer-events-none cursor-pointer"
        >
          修改号码
        </button>
      </div>
    </div>

    <form
      onSubmit={(e) => {
        e.preventDefault();
        onNext();
      }}
      className="space-y-6"
    >
      <div>
        <md-outlined-text-field
          type="tel"
          inputmode="numeric"
          label="6 位短信验证码"
          value={verificationCode}
          maxLength={6}
          required
          disabled={loading}
          className="w-full"
          style={{
            '--md-outlined-text-field-with-trailing-icon-trailing-space': '6px',
            '--md-outlined-field-with-trailing-content-trailing-space': '6px',
          } as React.CSSProperties}
          error={!!fieldErrors.verificationCode}
          error-text={fieldErrors.verificationCode}
          supporting-text="请输入短信中收到的 6 位验证码"
          onInput={(e: Event) => {
            onVerificationCodeChange(getEventTargetValue(e));
            clearFieldError('verificationCode');
          }}
        >
          <button
            type="button"
            slot="trailing-icon"
            disabled={countdown > 0 || loading}
            onClick={(e) => {
              e.stopPropagation();
              onResendCode();
            }}
            className="h-10 min-h-[40px] px-2.5 text-xs font-semibold text-[var(--md-sys-color-primary)] hover:bg-[var(--md-sys-color-primary)]/10 rounded-full transition-colors whitespace-nowrap disabled:opacity-40 disabled:cursor-not-allowed cursor-pointer flex items-center justify-center shrink-0"
            style={{ right: 0, position: 'absolute' }}
          >
            {countdown > 0 ? `${countdown}s` : '重新获取'}
          </button>
        </md-outlined-text-field>
      </div>

      {/* Action Row */}
      <div className="flex items-center justify-between mt-10 pt-4">
        <TextButton
          label="上一步"
          disabled={loading}
          onClick={onBack}
          className="min-h-[44px] px-4 text-[14px] font-medium"
        />

        <PrimaryButton
          label="下一步"
          disabled={loading}
          onClick={onNext}
          className="min-h-[44px] px-6 text-[14px] font-medium rounded-full"
        />
      </div>
    </form>
  </>
);

export interface RegisterStep3FormProps {
  regPassword: string;
  onPasswordChange: (value: string) => void;
  showRegPassword: boolean;
  onToggleShowPassword: () => void;
  regConfirmPassword: string;
  onConfirmPasswordChange: (value: string) => void;
  showRegConfirmPassword: boolean;
  onToggleShowConfirmPassword: () => void;
  loading: boolean;
  fieldErrors: Record<string, string>;
  clearFieldError: (field: string) => void;
  onBack: () => void;
  onSubmit: () => void;
}

export const RegisterStep3Form: React.FC<RegisterStep3FormProps> = ({
  regPassword,
  onPasswordChange,
  showRegPassword,
  onToggleShowPassword,
  regConfirmPassword,
  onConfirmPasswordChange,
  showRegConfirmPassword,
  onToggleShowConfirmPassword,
  loading,
  fieldErrors,
  clearFieldError,
  onBack,
  onSubmit,
}) => (
  <>
    <h1 className="text-[32px] sm:text-[36px] font-normal leading-[40px] sm:leading-[44px] text-[var(--md-sys-color-on-surface)] tracking-tight">
      创建安全密码
    </h1>
    <p className="text-[15px] sm:text-[16px] leading-[24px] text-[var(--md-sys-color-on-surface-variant)] mt-3 mb-8 font-normal">
      设置至少 6 位字符的密码以保护您的心理档案安全
    </p>

    <form
      onSubmit={(e) => {
        e.preventDefault();
        onSubmit();
      }}
      className="space-y-6"
    >
      <div>
        <md-outlined-text-field
          label="登录密码"
          type={showRegPassword ? 'text' : 'password'}
          value={regPassword}
          required
          disabled={loading}
          className="w-full"
          error={!!fieldErrors.regPassword}
          error-text={fieldErrors.regPassword}
          supporting-text="至少 6 位字符"
          onInput={(e: Event) => {
            onPasswordChange(getEventTargetValue(e));
            clearFieldError('regPassword');
          }}
        >
          <md-icon-button
            type="button"
            slot="trailing-icon"
            disabled={loading}
            onClick={onToggleShowPassword}
            aria-label={showRegPassword ? '隐藏密码' : '显示密码'}
          >
            <md-icon>{showRegPassword ? 'visibility_off' : 'visibility'}</md-icon>
          </md-icon-button>
        </md-outlined-text-field>
      </div>

      <div>
        <md-outlined-text-field
          label="确认密码"
          type={showRegConfirmPassword ? 'text' : 'password'}
          value={regConfirmPassword}
          required
          disabled={loading}
          className="w-full"
          error={!!fieldErrors.regConfirmPassword}
          error-text={fieldErrors.regConfirmPassword}
          supporting-text="请再次输入新密码"
          onInput={(e: Event) => {
            onConfirmPasswordChange(getEventTargetValue(e));
            clearFieldError('regConfirmPassword');
          }}
        >
          <md-icon-button
            type="button"
            slot="trailing-icon"
            disabled={loading}
            onClick={onToggleShowConfirmPassword}
            aria-label={showRegConfirmPassword ? '隐藏密码' : '显示密码'}
          >
            <md-icon>{showRegConfirmPassword ? 'visibility_off' : 'visibility'}</md-icon>
          </md-icon-button>
        </md-outlined-text-field>
      </div>

      {/* Action Row */}
      <div className="flex items-center justify-between mt-10 pt-4">
        <TextButton
          label="上一步"
          disabled={loading}
          onClick={onBack}
          className="min-h-[44px] px-4 text-[14px] font-medium"
        />

        <PrimaryButton
          label="完成"
          disabled={loading}
          onClick={onSubmit}
          className="min-h-[44px] px-6 text-[14px] font-medium rounded-full"
        />
      </div>
    </form>
  </>
);
