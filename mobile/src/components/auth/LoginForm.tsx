import React from 'react';
import { getEventTargetValue } from '../../utils/errorMessage';
import { PrimaryButton, SegmentedButton, TextButton } from '../common/Buttons';
import { LOGIN_MODE_ITEMS } from './authErrors';
import type { LoginMode } from './authErrors';

export interface LoginFormProps {
  loginMode: LoginMode;
  onLoginModeChange: (mode: LoginMode) => void;
  loading: boolean;
  fieldErrors: Record<string, string>;
  clearFieldError: (field: string) => void;

  loginStudentNumber: string;
  onStudentNumberChange: (value: string) => void;
  loginPassword: string;
  onPasswordChange: (value: string) => void;
  showLoginPassword: boolean;
  onToggleShowPassword: () => void;

  loginPhone: string;
  onPhoneChange: (value: string) => void;
  loginSmsCode: string;
  onSmsCodeChange: (value: string) => void;
  loginCountdown: number;
  onSendLoginCode: () => void;

  onForgotPassword: () => void;
  onCreateAccount: () => void;
  onSubmit: (e?: React.FormEvent) => void;
}

export const LoginForm: React.FC<LoginFormProps> = ({
  loginMode,
  onLoginModeChange,
  loading,
  fieldErrors,
  clearFieldError,
  loginStudentNumber,
  onStudentNumberChange,
  loginPassword,
  onPasswordChange,
  showLoginPassword,
  onToggleShowPassword,
  loginPhone,
  onPhoneChange,
  loginSmsCode,
  onSmsCodeChange,
  loginCountdown,
  onSendLoginCode,
  onForgotPassword,
  onCreateAccount,
  onSubmit,
}) => (
  <>
    <h1 className="text-[32px] sm:text-[36px] font-normal leading-[40px] sm:leading-[44px] text-[var(--md-sys-color-on-surface)] tracking-tight">
      登录
    </h1>
    <p className="text-[15px] sm:text-[16px] leading-[24px] text-[var(--md-sys-color-on-surface-variant)] mt-3 mb-6 font-normal">
      {loginMode === 'password'
        ? '使用您的学号以继续心理测评与训练'
        : '输入已登记手机号码及短信验证码快捷登录'}
    </p>

    {/* Segmented Button: Tab Switcher between Password and SMS Login */}
    <div className="mb-6 flex">
      <SegmentedButton
        items={LOGIN_MODE_ITEMS}
        selectedValue={loginMode}
        onChange={(val) => {
          if (loading) return;
          onLoginModeChange(val as LoginMode);
        }}
      />
    </div>

    <form onSubmit={onSubmit} className="space-y-6">
      <div className="min-h-[216px] space-y-6">
        {loginMode === 'password' ? (
          <>
            <div>
              <md-outlined-text-field
                label="学号 / 工号"
                value={loginStudentNumber}
                required
                disabled={loading}
                className="w-full"
                error={!!fieldErrors.loginStudentNumber}
                error-text={fieldErrors.loginStudentNumber}
                onInput={(e: Event) => {
                  onStudentNumberChange(getEventTargetValue(e));
                  clearFieldError('loginStudentNumber');
                }}
              />
            </div>

            <div>
              <md-outlined-text-field
                label="登录密码"
                type={showLoginPassword ? 'text' : 'password'}
                value={loginPassword}
                required
                disabled={loading}
                className="w-full"
                error={!!fieldErrors.loginPassword}
                error-text={fieldErrors.loginPassword}
                onInput={(e: Event) => {
                  onPasswordChange(getEventTargetValue(e));
                  clearFieldError('loginPassword');
                }}
              >
                <md-icon-button
                  type="button"
                  slot="trailing-icon"
                  disabled={loading}
                  onClick={onToggleShowPassword}
                  aria-label={showLoginPassword ? '隐藏密码' : '显示密码'}
                >
                  <md-icon>{showLoginPassword ? 'visibility_off' : 'visibility'}</md-icon>
                </md-icon-button>
              </md-outlined-text-field>
            </div>

            <div className="pt-1">
              <button
                type="button"
                disabled={loading}
                onClick={onForgotPassword}
                className="min-h-[44px] inline-flex items-center text-[14px] font-medium text-[var(--md-sys-color-primary)] hover:underline disabled:opacity-40 disabled:pointer-events-none cursor-pointer"
              >
                忘记了学号或密码？
              </button>
            </div>
          </>
        ) : (
          <>
            <div>
              <md-outlined-text-field
                type="tel"
                label="手机号码"
                value={loginPhone}
                required
                disabled={loading}
                className="w-full"
                error={!!fieldErrors.loginPhone}
                error-text={fieldErrors.loginPhone}
                supporting-text="请输入已注册的 11 位手机号码"
                onInput={(e: Event) => {
                  onPhoneChange(getEventTargetValue(e));
                  clearFieldError('loginPhone');
                }}
              />
            </div>

            <div>
              <md-outlined-text-field
                type="tel"
                inputmode="numeric"
                label="6 位验证码"
                value={loginSmsCode}
                maxLength={6}
                required
                disabled={loading}
                className="w-full"
                style={{
                  '--md-outlined-text-field-with-trailing-icon-trailing-space': '6px',
                  '--md-outlined-field-with-trailing-content-trailing-space': '6px',
                } as React.CSSProperties}
                error={!!fieldErrors.loginSmsCode}
                error-text={fieldErrors.loginSmsCode}
                onInput={(e: Event) => {
                  onSmsCodeChange(getEventTargetValue(e));
                  clearFieldError('loginSmsCode');
                }}
              >
                <button
                  type="button"
                  slot="trailing-icon"
                  disabled={loginCountdown > 0 || loading}
                  onClick={(e) => {
                    e.stopPropagation();
                    onSendLoginCode();
                  }}
                  className="h-10 min-h-[40px] px-2.5 text-xs font-semibold text-[var(--md-sys-color-primary)] hover:bg-[var(--md-sys-color-primary)]/10 rounded-full transition-colors whitespace-nowrap disabled:opacity-40 disabled:cursor-not-allowed cursor-pointer flex items-center justify-center shrink-0"
                  style={{ right: 0, position: 'absolute' }}
                >
                  {loginCountdown > 0 ? `${loginCountdown}s` : '获取验证码'}
                </button>
              </md-outlined-text-field>
            </div>
          </>
        )}
      </div>

      {/* Action Row: Left: Create account, Right: Next */}
      <div className="flex items-center justify-between mt-10 pt-4">
        <TextButton
          label="创建账号"
          disabled={loading}
          onClick={onCreateAccount}
          className="min-h-[44px] px-4 text-[14px] font-medium"
        />

        <PrimaryButton
          label="下一步"
          disabled={loading}
          onClick={() => onSubmit()}
          className="min-h-[44px] px-6 text-[14px] font-medium rounded-full"
        />
      </div>
    </form>
  </>
);
