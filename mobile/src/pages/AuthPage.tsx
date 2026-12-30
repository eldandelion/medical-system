import React, { useState } from 'react';
import '@material/web/iconbutton/icon-button.js';
import '@material/web/textfield/outlined-text-field.js';
import '@material/web/menu/menu.js';
import '@material/web/menu/menu-item.js';
import { m, AnimatePresence } from 'motion/react';
import { useAuth } from '../contexts/AuthContext';
import { useTheme } from '../contexts/ThemeContext';
import { intakeApi } from '../api/intakeApi';
import { getErrorMessage } from '../utils/errorMessage';
import { AppDialog } from '../components/common/AppDialog';
import { TextButton } from '../components/common/Buttons';
import { Snackbar } from '../components/common/Snackbar';
import { useMdMenu } from '../hooks/useMdMenu';
import { useCountdown } from '../hooks/useCountdown';
import {
  validateStudentNumber,
  validateChineseMobile,
  validatePersonName,
} from '../domain/validators';
import {
  getTransition,
  pageVariants,
  translateAuthError,
  VIEW_INDEXES,
} from '../components/auth/authErrors';
import type { AuthView, LoginMode } from '../components/auth/authErrors';
import { LoginForm } from '../components/auth/LoginForm';
import {
  RegisterStep1Form,
  RegisterStep2Form,
  RegisterStep3Form,
} from '../components/auth/RegisterWizard';

export type { LoginMode };

export const AuthPage: React.FC = () => {
  const { login, loginWithSms, register } = useAuth();
  const { theme, setTheme } = useTheme();
  const [view, setView] = useState<AuthView>('login');
  const [direction, setDirection] = useState<number>(1);
  const [isStepSlide, setIsStepSlide] = useState<boolean>(false);
  const [loginMode, setLoginMode] = useState<LoginMode>('password');
  const [forgotDialogOpen, setForgotDialogOpen] = useState(false);
  const {
    menuRef: themeMenuRef,
    anchorRef: themeMenuAnchorRef,
    isOpen: isThemeMenuOpen,
    toggle: toggleThemeMenu,
    close: closeThemeMenu,
  } = useMdMenu<HTMLButtonElement>();

  const navigateTo = (nextView: AuthView) => {
    const isRegStepChange = view.startsWith('register_') && nextView.startsWith('register_');
    setIsStepSlide(isRegStepChange);
    const fromIdx = VIEW_INDEXES[view];
    const toIdx = VIEW_INDEXES[nextView];
    setDirection(toIdx >= fromIdx ? 1 : -1);
    setView(nextView);
  };

  // Password Login form state
  const [loginStudentNumber, setLoginStudentNumber] = useState('');
  const [loginPassword, setLoginPassword] = useState('');
  const [showLoginPassword, setShowLoginPassword] = useState(false);

  // SMS Login form state
  const [loginPhone, setLoginPhone] = useState('');
  const [loginSmsCode, setLoginSmsCode] = useState('');
  const { seconds: loginCountdown, start: startLoginCountdown } = useCountdown(60);

  // Registration wizard state (preserved across back and forward steps)
  const [regFullName, setRegFullName] = useState('');
  const [regStudentNumber, setRegStudentNumber] = useState('');
  const [regPhone, setRegPhone] = useState('');
  const [verificationCode, setVerificationCode] = useState('');
  const [regPassword, setRegPassword] = useState('');
  const [regConfirmPassword, setRegConfirmPassword] = useState('');
  const [showRegPassword, setShowRegPassword] = useState(false);
  const [showRegConfirmPassword, setShowRegConfirmPassword] = useState(false);

  // SMS countdown timer for registration
  const { seconds: countdown, start: startCountdown } = useCountdown(60);

  // UI state
  const [loading, setLoading] = useState(false);
  const [snackbarOpen, setSnackbarOpen] = useState(false);
  const [snackbarMessage, setSnackbarMessage] = useState('');
  const [snackbarVariant, setSnackbarVariant] = useState<'default' | 'error'>('error');
  const [snackbarActionLabel, setSnackbarActionLabel] = useState('关闭');
  const [snackbarAction, setSnackbarAction] = useState<(() => void) | undefined>(undefined);
  const [fieldErrors, setFieldErrors] = useState<Record<string, string>>({});

  const showAuthError = (rawError?: string, defaultMsg = '操作失败，请重试') => {
    const translated = translateAuthError(rawError || defaultMsg);
    setSnackbarMessage(translated);
    setSnackbarVariant('error');
    if (translated.includes('学号已被注册') || translated.includes('学号已存在')) {
      setSnackbarActionLabel('前往登录');
      setSnackbarAction(() => () => {
        setLoginStudentNumber(regStudentNumber);
        setLoginMode('password');
        navigateTo('login');
        setSnackbarOpen(false);
      });
    } else if (translated.includes('手机号码已被注册') || translated.includes('手机号已存在')) {
      setSnackbarActionLabel('前往登录');
      setSnackbarAction(() => () => {
        setLoginPhone(regPhone);
        setLoginMode('sms');
        navigateTo('login');
        setSnackbarOpen(false);
      });
    } else {
      setSnackbarActionLabel('关闭');
      setSnackbarAction(undefined);
    }
    setSnackbarOpen(true);
  };

  const clearFieldError = (field: string) => {
    if (fieldErrors[field]) {
      setFieldErrors((prev) => {
        const next = { ...prev };
        delete next[field];
        return next;
      });
    }
  };

  const handleSendLoginCode = async () => {
    if (loginCountdown > 0 || loading) return;
    setSnackbarOpen(false);
    const phoneValidation = validateChineseMobile(loginPhone);
    if (!phoneValidation.isValid) {
      setFieldErrors((prev) => ({ ...prev, loginPhone: phoneValidation.error! }));
      return;
    }

    setLoading(true);
    try {
      const res = await intakeApi.sendCode(phoneValidation.normalized || loginPhone.trim(), 'LOGIN');
      startLoginCountdown();
      if (import.meta.env.DEV && res?.devCode) {
        setSnackbarMessage(`[开发环境] 验证码: ${res.devCode}`);
        setSnackbarOpen(true);
      }
    } catch (err: unknown) {
      console.error('Send login code error:', err);
      showAuthError(getErrorMessage(err, '获取验证码失败，请重试'), '获取验证码失败，请重试');
    } finally {
      setLoading(false);
    }
  };

  const handleLoginSubmit = async (e?: React.FormEvent) => {
    e?.preventDefault();
    setSnackbarOpen(false);
    const errors: Record<string, string> = {};

    if (loginMode === 'password') {
      const trimmedNum = loginStudentNumber.trim();
      const isLegacySeedNum = /^[Ss]\d{7}$|^\d{7}$/.test(trimmedNum);
      const isStaffEmployeeNumber = /^[A-Za-z]{2,4}-\d{3,8}$/.test(trimmedNum);
      const numValidation = isLegacySeedNum || isStaffEmployeeNumber
        ? { isValid: true, normalized: trimmedNum.toUpperCase() }
        : validateStudentNumber(loginStudentNumber);
      if (!numValidation.isValid) {
        errors.loginStudentNumber = numValidation.error!;
      }
      if (!loginPassword) {
        errors.loginPassword = '请输入密码';
      }

      if (Object.keys(errors).length > 0) {
        setFieldErrors(errors);
        return;
      }

      setLoading(true);
      try {
        const cleanNum = numValidation.normalized || loginStudentNumber.trim();
        await login({
          identifier: cleanNum,
          studentNumber: cleanNum,
          password: loginPassword,
        });
      } catch (err: unknown) {
        console.error('Login error:', err);
        showAuthError(getErrorMessage(err, '学号或密码错误，请重新输入'), '学号或密码错误，请重新输入');
      } finally {
        setLoading(false);
      }
    } else {
      const phoneValidation = validateChineseMobile(loginPhone);
      if (!phoneValidation.isValid) {
        errors.loginPhone = phoneValidation.error!;
      }
      const cleanCode = loginSmsCode.trim();
      if (!cleanCode || cleanCode.length !== 6 || !/^\d{6}$/.test(cleanCode)) {
        errors.loginSmsCode = '请输入 6 位数字验证码';
      }

      if (Object.keys(errors).length > 0) {
        setFieldErrors(errors);
        return;
      }

      setLoading(true);
      try {
        await loginWithSms(phoneValidation.normalized || loginPhone.trim(), cleanCode);
      } catch (err: unknown) {
        console.error('SMS Login error:', err);
        showAuthError(getErrorMessage(err, '验证码错误或已失效，请重新输入'), '验证码错误或已失效，请重新输入');
      } finally {
        setLoading(false);
      }
    }
  };

  const handleStep1Next = async () => {
    setSnackbarOpen(false);
    const errors: Record<string, string> = {};

    const nameValidation = validatePersonName(regFullName);
    if (!nameValidation.isValid) {
      errors.regFullName = nameValidation.error!;
    }

    const numValidation = validateStudentNumber(regStudentNumber);
    if (!numValidation.isValid) {
      errors.regStudentNumber = numValidation.error!;
    }

    const phoneValidation = validateChineseMobile(regPhone);
    if (!phoneValidation.isValid) {
      errors.regPhone = phoneValidation.error!;
    }

    if (Object.keys(errors).length > 0) {
      setFieldErrors(errors);
      return;
    }

    setLoading(true);
    try {
      await intakeApi.sendCode(
        phoneValidation.normalized || regPhone.trim(),
        'REGISTRATION',
        numValidation.normalized || regStudentNumber.trim()
      );
      startCountdown();
      navigateTo('register_step2');
    } catch (err: unknown) {
      console.error('Send code error:', err);
      showAuthError(getErrorMessage(err, '发送验证码失败，请重试'), '发送验证码失败，请重试');
    } finally {
      setLoading(false);
    }
  };

  const handleResendCode = async () => {
    if (countdown > 0 || loading) return;
    setLoading(true);
    setSnackbarOpen(false);
    try {
      await intakeApi.sendCode(regPhone.trim(), 'REGISTRATION', regStudentNumber.trim());
      startCountdown();
    } catch (err: unknown) {
      console.error('Resend code error:', err);
      showAuthError(getErrorMessage(err, '重新获取验证码失败'), '重新获取验证码失败');
    } finally {
      setLoading(false);
    }
  };

  const handleStep2Next = async () => {
    setSnackbarOpen(false);
    const cleanCode = verificationCode.trim();
    if (!cleanCode || cleanCode.length < 4) {
      setFieldErrors({ verificationCode: '请输入收到的验证码' });
      return;
    }

    setLoading(true);
    try {
      const res = await intakeApi.verifyCode(regPhone.trim(), cleanCode, 'REGISTRATION');
      if (!res.valid) {
        setFieldErrors({ verificationCode: '验证码不正确，请重新核对' });
        setLoading(false);
        return;
      }
      navigateTo('register_step3');
    } catch (err: unknown) {
      console.error('Verify code error:', err);
      showAuthError(getErrorMessage(err, '验证码校验失败'), '验证码校验失败');
    } finally {
      setLoading(false);
    }
  };

  const handleStep3Submit = async () => {
    setSnackbarOpen(false);
    const errors: Record<string, string> = {};

    if (!regPassword || regPassword.length < 6) {
      errors.regPassword = '密码至少需要 6 位字符';
    } else if (regPassword.length > 64) {
      errors.regPassword = '密码长度不能超过 64 个字符';
    }
    if (regPassword !== regConfirmPassword) {
      errors.regConfirmPassword = '两次输入的密码不一致';
    }

    if (Object.keys(errors).length > 0) {
      setFieldErrors(errors);
      return;
    }

    setLoading(true);
    try {
      await register({
        studentNumber: validateStudentNumber(regStudentNumber).normalized || regStudentNumber.trim(),
        fullName: validatePersonName(regFullName).normalized || regFullName.trim(),
        phone: validateChineseMobile(regPhone).normalized || regPhone.trim(),
        password: regPassword,
        verificationCode: verificationCode.trim(),
      });
    } catch (err: unknown) {
      console.error('Register error:', err);
      showAuthError(getErrorMessage(err, '登记建档失败，请重试'), '登记建档失败，请重试');
    } finally {
      setLoading(false);
    }
  };

  return (
    <div
      className="w-full min-h-[100dvh] bg-[var(--md-sys-color-surface)] text-[var(--md-sys-color-on-surface)] flex flex-col items-center px-6 py-8 sm:py-12"
      style={{
        paddingTop: 'calc(2rem + var(--md-sys-safe-area-top))',
        paddingBottom: 'calc(2rem + var(--md-sys-safe-area-bottom))',
      }}
    >
      {/* Top indeterminate progress bar during network requests */}
      <div className="h-1 w-full fixed top-0 left-0 z-50">
        {loading && (
          <md-linear-progress
            indeterminate
            style={{ width: '100%', '--md-linear-progress-track-height': '3px' } as React.CSSProperties}
          />
        )}
      </div>

      <div className="w-full max-w-[440px] flex-1 flex flex-col">
        <div className="mb-6 select-none">
          <span className="text-[34px] font-extrabold text-[var(--md-sys-color-primary)] tracking-tight font-sans">
            MIST
          </span>
        </div>

        <div className="w-full relative overflow-hidden flex-1 flex flex-col">
          <AnimatePresence mode="wait" custom={{ direction, isStepSlide }} initial={false}>
            {view === 'login' && (
              <m.div
                key="login"
                custom={{ direction, isStepSlide }}
                variants={pageVariants}
                initial="enter"
                animate="center"
                exit="exit"
                transition={getTransition(isStepSlide)}
                className="w-full flex flex-col"
              >
                <LoginForm
                  loginMode={loginMode}
                  onLoginModeChange={(mode) => {
                    setLoginMode(mode);
                    setFieldErrors({});
                  }}
                  loading={loading}
                  fieldErrors={fieldErrors}
                  clearFieldError={clearFieldError}
                  loginStudentNumber={loginStudentNumber}
                  onStudentNumberChange={setLoginStudentNumber}
                  loginPassword={loginPassword}
                  onPasswordChange={setLoginPassword}
                  showLoginPassword={showLoginPassword}
                  onToggleShowPassword={() => setShowLoginPassword(!showLoginPassword)}
                  loginPhone={loginPhone}
                  onPhoneChange={setLoginPhone}
                  loginSmsCode={loginSmsCode}
                  onSmsCodeChange={setLoginSmsCode}
                  loginCountdown={loginCountdown}
                  onSendLoginCode={() => void handleSendLoginCode()}
                  onForgotPassword={() => setForgotDialogOpen(true)}
                  onCreateAccount={() => {
                    setSnackbarOpen(false);
                    setFieldErrors({});
                    navigateTo('register_step1');
                  }}
                  onSubmit={(e) => void handleLoginSubmit(e)}
                />
              </m.div>
            )}

            {view === 'register_step1' && (
              <m.div
                key="register_step1"
                custom={{ direction, isStepSlide }}
                variants={pageVariants}
                initial="enter"
                animate="center"
                exit="exit"
                transition={getTransition(isStepSlide)}
                className="w-full flex flex-col"
              >
                <RegisterStep1Form
                  regFullName={regFullName}
                  onFullNameChange={setRegFullName}
                  regStudentNumber={regStudentNumber}
                  onStudentNumberChange={setRegStudentNumber}
                  regPhone={regPhone}
                  onPhoneChange={setRegPhone}
                  loading={loading}
                  fieldErrors={fieldErrors}
                  clearFieldError={clearFieldError}
                  onSwitchToLogin={() => {
                    setSnackbarOpen(false);
                    setFieldErrors({});
                    navigateTo('login');
                  }}
                  onNext={() => void handleStep1Next()}
                />
              </m.div>
            )}

            {view === 'register_step2' && (
              <m.div
                key="register_step2"
                custom={{ direction, isStepSlide }}
                variants={pageVariants}
                initial="enter"
                animate="center"
                exit="exit"
                transition={getTransition(isStepSlide)}
                className="w-full flex flex-col"
              >
                <RegisterStep2Form
                  regPhone={regPhone}
                  verificationCode={verificationCode}
                  onVerificationCodeChange={setVerificationCode}
                  countdown={countdown}
                  loading={loading}
                  fieldErrors={fieldErrors}
                  clearFieldError={clearFieldError}
                  onEditPhone={() => navigateTo('register_step1')}
                  onResendCode={() => void handleResendCode()}
                  onBack={() => {
                    setSnackbarOpen(false);
                    setFieldErrors({});
                    navigateTo('register_step1');
                  }}
                  onNext={() => void handleStep2Next()}
                />
              </m.div>
            )}

            {view === 'register_step3' && (
              <m.div
                key="register_step3"
                custom={{ direction, isStepSlide }}
                variants={pageVariants}
                initial="enter"
                animate="center"
                exit="exit"
                transition={getTransition(isStepSlide)}
                className="w-full flex flex-col"
              >
                <RegisterStep3Form
                  regPassword={regPassword}
                  onPasswordChange={setRegPassword}
                  showRegPassword={showRegPassword}
                  onToggleShowPassword={() => setShowRegPassword(!showRegPassword)}
                  regConfirmPassword={regConfirmPassword}
                  onConfirmPasswordChange={setRegConfirmPassword}
                  showRegConfirmPassword={showRegConfirmPassword}
                  onToggleShowConfirmPassword={() => setShowRegConfirmPassword(!showRegConfirmPassword)}
                  loading={loading}
                  fieldErrors={fieldErrors}
                  clearFieldError={clearFieldError}
                  onBack={() => {
                    setSnackbarOpen(false);
                    setFieldErrors({});
                    navigateTo('register_step2');
                  }}
                  onSubmit={() => void handleStep3Submit()}
                />
              </m.div>
            )}
          </AnimatePresence>
        </div>

        {/* Google-style bottom theme switcher and university footer on the same line */}
        <div className="w-full mt-auto pt-10 pb-4 flex items-center justify-between text-xs text-[var(--md-sys-color-on-surface-variant)]">
          <div className="relative inline-flex items-center">
            <button
              ref={themeMenuAnchorRef}
              id="theme-menu-anchor"
              type="button"
              onClick={toggleThemeMenu}
              aria-label="选择界面外观主题"
              aria-haspopup="menu"
              aria-expanded={isThemeMenuOpen}
              className="min-h-[44px] inline-flex items-center gap-0.5 bg-transparent py-1 text-xs font-normal text-[var(--md-sys-color-on-surface-variant)] hover:text-[var(--md-sys-color-on-surface)] cursor-pointer focus:outline-none focus:underline rounded-md select-none"
            >
              <span>{theme === 'dark' ? '深色模式' : '浅色模式'}</span>
              <md-icon className="text-[18px] text-[var(--md-sys-color-on-surface-variant)] pointer-events-none">
                arrow_drop_down
              </md-icon>
            </button>

            <md-menu
              ref={themeMenuRef}
              id="theme-menu"
              anchor="theme-menu-anchor"
              open={isThemeMenuOpen}
              anchor-corner="start-start"
              menu-corner="end-start"
              style={{
                minWidth: '200px',
                '--md-menu-container-shape': '12px',
              } as React.CSSProperties}
            >
              <md-menu-item
                selected={theme === 'light'}
                onClick={() => {
                  setTheme('light');
                  closeThemeMenu();
                }}
              >
                <md-icon slot="start">light_mode</md-icon>
                <div slot="headline" className="whitespace-nowrap">浅色模式</div>
                {theme === 'light' && <md-icon slot="end">check</md-icon>}
              </md-menu-item>
              <md-menu-item
                selected={theme === 'dark'}
                onClick={() => {
                  setTheme('dark');
                  closeThemeMenu();
                }}
              >
                <md-icon slot="start">dark_mode</md-icon>
                <div slot="headline" className="whitespace-nowrap">深色模式</div>
                {theme === 'dark' && <md-icon slot="end">check</md-icon>}
              </md-menu-item>
            </md-menu>
          </div>
          <div className="flex items-center gap-4 text-[11px] text-[var(--md-sys-color-outline)]">
            <span>MIST 沟通训练研究</span>
            <span>心理测评与训练</span>
          </div>
        </div>
      </div>

      {/* Forgot Password Dialog */}
      <AppDialog
        open={forgotDialogOpen}
        onClose={() => setForgotDialogOpen(false)}
        headline="找回学号或密码"
        actions={
          <TextButton
            label="知道了"
            onClick={() => setForgotDialogOpen(false)}
            className="min-h-[44px] px-4 text-sm font-medium"
          />
        }
      >
        请联系校区辅导员或心理健康中心管理员协助找回学号与密码。
      </AppDialog>

      {/* MD3 Bottom Error / Notification Snackbar */}
      <Snackbar
        open={snackbarOpen}
        message={snackbarMessage}
        variant={snackbarVariant}
        icon="error"
        actionLabel={snackbarActionLabel}
        onAction={snackbarAction}
        onClose={() => setSnackbarOpen(false)}
        duration={snackbarAction ? 7000 : 4000}
      />
    </div>
  );
};
