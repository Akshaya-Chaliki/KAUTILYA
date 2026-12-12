import React, { useEffect, useMemo, useRef, useState } from "react";
import {
  AlertTriangle,
  ArrowLeft,
  Check,
  Eye,
  EyeOff,
  KeyRound,
  Link2,
  Loader2,
  Lock,
  ShieldCheck,
  Smartphone,
  WifiOff,
} from "lucide-react";
import {
  confirmTotpEnrollment,
  extractApiError,
  loginWithPassword,
  startTotpEnrollment,
  verifyTotpCode,
} from "../../api/client";
import type {
  AuthSessionResponse,
  EnrollmentStartResponse,
  Role,
} from "../../api/types";
import { Logo } from "../common/Logo";
import { ThemeSegmentedControl } from "../common/ThemeSegmentedControl";
import { SealEmblem } from "./SealEmblem";

export interface OperatorSession {
  username: string;
  operatorName: string;
  badgeId: string;
  role: Role;
  loggedInAt: string;
  expiresAt: string;
}

interface LoginPageProps {
  onLogin: (session: OperatorSession) => void;
  onBackToHero?: () => void;
  notice?: string | null;
}

type LoginStep = "password" | "enroll" | "totp";

function toOperatorSession(res: AuthSessionResponse): OperatorSession {
  return {
    username: res.username,
    operatorName: res.display_name || res.username,
    badgeId: res.badge_id,
    role: res.role,
    loggedInAt: new Date().toISOString(),
    expiresAt: res.expires_at,
  };
}

function generatePageNonce(): string {
  try {
    if (typeof crypto !== "undefined" && crypto.getRandomValues) {
      const bytes = new Uint8Array(6);
      crypto.getRandomValues(bytes);
      return Array.from(bytes, (b) => b.toString(16).padStart(2, "0"))
        .join("")
        .toUpperCase();
    }
  } catch {
    // Fallback below
  }
  return Math.floor(Math.random() * 0xffffffffffff)
    .toString(16)
    .padStart(12, "0")
    .toUpperCase();
}

export const LoginPage: React.FC<LoginPageProps> = ({
  onLogin,
  onBackToHero,
  notice = null,
}) => {
  const [step, setStep] = useState<LoginStep>("password");
  const [username, setUsername] = useState("");
  const [password, setPassword] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const [capsLockOn, setCapsLockOn] = useState(false);
  const [pendingToken, setPendingToken] = useState<string | null>(null);
  const [enrollData, setEnrollData] = useState<EnrollmentStartResponse | null>(
    null
  );
  const [showManualKey, setShowManualKey] = useState(false);
  const [totpCode, setTotpCode] = useState("");
  const [otpFocused, setOtpFocused] = useState(false);
  const [sealed, setSealed] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);
  const [shaking, setShaking] = useState(false);
  const [submitting, setSubmitting] = useState(false);

  const otpInputRef = useRef<HTMLInputElement | null>(null);
  const lastAutoSubmittedRef = useRef<string | null>(null);

  const nonce = useMemo(() => generatePageNonce(), []);
  const nonceLabel = `${nonce.slice(0, 4)}…${nonce.slice(-4)}`;

  const triggerError = (msg: string) => {
    setFormError(msg);
    setShaking(false);
    window.requestAnimationFrame(() => {
      setShaking(true);
    });
    window.setTimeout(() => setShaking(false), 220);
  };

  const resetToPasswordStep = () => {
    setStep("password");
    setPendingToken(null);
    setEnrollData(null);
    setShowManualKey(false);
    setTotpCode("");
    lastAutoSubmittedRef.current = null;
    setPassword("");
    setSealed(false);
    setFormError(null);
  };

  const handlePasswordSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const cleanUser = username.trim();
    if (!cleanUser || !password) {
      triggerError("Username and password are required.");
      return;
    }
    setSubmitting(true);
    setFormError(null);
    try {
      const res = await loginWithPassword(cleanUser, password);
      setPendingToken(res.pending_token);
      setPassword("");
      setTotpCode("");
      if (res.requires_enrollment) {
        const enroll = await startTotpEnrollment(res.pending_token);
        setEnrollData(enroll);
        setStep("enroll");
      } else {
        setEnrollData(null);
        setStep("totp");
      }
    } catch (err) {
      triggerError(extractApiError(err));
    } finally {
      setSubmitting(false);
    }
  };

  const submitTotpCode = async (rawCode: string) => {
    if (!pendingToken) {
      resetToPasswordStep();
      return;
    }
    const cleanCode = rawCode.trim();
    if (!/^\d{6}$/.test(cleanCode)) {
      triggerError("Enter the 6-digit authenticator code.");
      return;
    }
    setSubmitting(true);
    setFormError(null);
    try {
      const sessionRes =
        step === "enroll"
          ? await confirmTotpEnrollment(pendingToken, cleanCode)
          : await verifyTotpCode(pendingToken, cleanCode);
      setSealed(true);
      onLogin(toOperatorSession(sessionRes));
    } catch (err) {
      triggerError(extractApiError(err));
    } finally {
      setSubmitting(false);
    }
  };

  const handleTotpSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (lastAutoSubmittedRef.current === totpCode && totpCode.length === 6) {
      return;
    }
    await submitTotpCode(totpCode);
  };

  const handleTotpChange = (raw: string) => {
    const cleaned = raw.replace(/\D/g, "").slice(0, 6);
    setTotpCode(cleaned);
    if (cleaned.length < 6) {
      lastAutoSubmittedRef.current = null;
    }
    if (cleaned.length === 6 && !submitting) {
      lastAutoSubmittedRef.current = cleaned;
      void submitTotpCode(cleaned);
    }
  };

  const handlePasswordKeyEvent = (e: React.KeyboardEvent<HTMLInputElement>) => {
    if (typeof e.getModifierState === "function") {
      setCapsLockOn(e.getModifierState("CapsLock"));
    }
  };

  const isSecondStep = step === "enroll" || step === "totp";

  useEffect(() => {
    if (isSecondStep) {
      otpInputRef.current?.focus();
    }
  }, [isSecondStep]);

  const activeOtpIndex = Math.min(totpCode.length, 5);
  const sealStageText = sealed
    ? "Session sealed"
    : isSecondStep
      ? "Awaiting 2FA seal"
      : "Awaiting operator credentials";

  return (
    <div
      data-testid="login-page"
      className="relative min-h-screen w-full overflow-x-hidden bg-[var(--bg)] text-[var(--ink)] flex flex-col justify-between k-no-slashed-zero"
      style={{
        backgroundImage:
          "radial-gradient(760px 380px at 14% 12%, var(--violet-tint), transparent 68%), radial-gradient(640px 340px at 88% 84%, var(--verified-tint), transparent 72%)",
      }}
    >
      {/* Top Bar: Brand mark + optional back link + 3-way Theme Control */}
      <header className="relative z-20 w-full max-w-[1280px] mx-auto px-5 sm:px-8 pt-5 flex items-center justify-between gap-4">
        <div className="flex items-center gap-3">
          {onBackToHero ? (
            <button
              type="button"
              onClick={onBackToHero}
              className="group inline-flex items-center gap-2.5 rounded-[var(--r-input)] px-1.5 py-1 hover:bg-[var(--surface-subtle)] transition-colors"
            >
              <Logo variant="mark" size="sm" />
              <div className="flex flex-col text-left leading-none">
                <span className="text-[14px] font-semibold tracking-tight text-[var(--ink)] whitespace-nowrap">
                  Kautilya
                </span>
                <span className="text-[10px] font-medium text-[var(--ink-muted)] group-hover:text-[var(--violet)] transition-colors">
                  Overview
                </span>
              </div>
            </button>
          ) : (
            <div className="flex items-center gap-2.5">
              <Logo variant="mark" size="sm" />
              <span className="text-[14px] font-semibold tracking-tight text-[var(--ink)] whitespace-nowrap">
                Kautilya
              </span>
            </div>
          )}
        </div>
        <ThemeSegmentedControl compact />
      </header>

      {/* Main Two-Panel Seal Press Stage */}
      <div className="relative z-10 w-full max-w-[1280px] mx-auto px-5 sm:px-8 py-6 flex-1 flex flex-col min-[1100px]:flex-row items-center justify-center gap-8 min-[1100px]:gap-12">
        {/* LEFT PANEL (55% on >=1100px): Story + Framed Seal Emblem + Security Overview */}
        <section
          aria-label="Kautilya session seal overview"
          className="hidden min-[1100px]:flex relative w-[55%] flex-col justify-between self-stretch py-2 pr-4"
        >
          <div className="relative z-10 flex flex-col items-start gap-6 my-auto py-4">
            {/* Framed Seal Telemetry Card */}
            <div className="inline-flex items-center gap-5 rounded-[var(--r-float)] border border-[var(--hairline)] bg-[var(--surface)] px-5 py-4 shadow-[var(--card-shadow)]">
              <SealEmblem
                nonce={nonce}
                outerFilled={isSecondStep || sealed}
                innerFilled={sealed}
                sealed={sealed}
              />
              <div className="space-y-1.5">
                <div className="inline-flex items-center gap-1.5 rounded-full border border-[var(--hairline)] bg-[var(--surface-subtle)] px-2.5 py-0.5 text-[11px] font-medium text-[var(--ink)]">
                  <span
                    aria-hidden="true"
                    className={`h-1.5 w-1.5 rounded-full ${sealed
                      ? "bg-[var(--verified-text)]"
                      : isSecondStep
                        ? "bg-[var(--violet)]"
                        : "bg-[var(--high-text)]"
                      }`}
                  />
                  <span>{sealStageText}</span>
                </div>
                <p className="text-[12px] text-[var(--ink-muted)]">
                  Session seal nonce{" "}
                  <span className="font-mono font-medium text-[var(--ink)] k-no-slashed-zero">
                    {nonceLabel}
                  </span>
                </p>
                <p className="text-[11px] text-[var(--ink-muted)]">
                  Bound to local SHA-256 custody ledger
                </p>
              </div>
            </div>

            <div className="space-y-2.5">
              <h1 className="text-[32px] font-semibold leading-[1.15] tracking-[-0.02em] text-[var(--ink)]">
                Follow the money.
                <span className="block text-[var(--violet)]">
                  Prove every step.
                </span>
              </h1>
              <p className="text-[15px] text-[var(--ink-muted)] max-w-[50ch] leading-relaxed">
                Operators sign in with a local password and a one-time code.
                Every sign-in is written to a tamper-evident ledger.
              </p>
            </div>

            {/* 3 Security Pillars */}
            <ul className="grid grid-cols-1 sm:grid-cols-3 gap-2.5 w-full max-w-[540px] text-[12px]">
              <li className="rounded-[var(--r-panel)] border border-[var(--hairline)] bg-[var(--surface)] p-3 space-y-1.5 shadow-[var(--card-shadow)]">
                <WifiOff
                  className="w-4 h-4 text-[var(--violet)] shrink-0"
                  strokeWidth={1.75}
                />
                <span className="block font-medium text-[var(--ink)]">
                  Runs fully offline
                </span>
              </li>
              <li className="rounded-[var(--r-panel)] border border-[var(--hairline)] bg-[var(--surface)] p-3 space-y-1.5 shadow-[var(--card-shadow)]">
                <Smartphone
                  className="w-4 h-4 text-[var(--violet)] shrink-0"
                  strokeWidth={1.75}
                />
                <span className="block font-medium text-[var(--ink)]">
                  Two-factor with an authenticator app
                </span>
              </li>
              <li className="rounded-[var(--r-panel)] border border-[var(--hairline)] bg-[var(--surface)] p-3 space-y-1.5 shadow-[var(--card-shadow)]">
                <Link2
                  className="w-4 h-4 text-[var(--violet)] shrink-0"
                  strokeWidth={1.75}
                />
                <span className="block font-medium text-[var(--ink)]">
                  SHA-256 custody chain for every action
                </span>
              </li>
            </ul>

            {/* Role Separation Reference */}
            <div className="flex flex-wrap items-center gap-2 text-[11px] text-[var(--ink-muted)]">
              <span className="font-semibold uppercase tracking-[0.06em]">
                Separation of duties:
              </span>
              <span className="rounded-full border border-[var(--info-rule)] bg-[var(--info-tint)] px-2 py-0.5 font-medium text-[var(--info-text)]">
                Investigator · Maker
              </span>
              <span className="rounded-full border border-[var(--violet-border-30)] bg-[var(--violet-tint)] px-2 py-0.5 font-medium text-[var(--violet)]">
                Supervisor · Checker
              </span>
              <span className="rounded-full border border-[var(--hairline)] bg-[var(--surface-subtle)] px-2 py-0.5 font-medium text-[var(--ink-muted)]">
                Viewer · Masked
              </span>
            </div>
          </div>

          <p className="relative z-10 text-[12px] text-[var(--ink-muted)]">
            Synthetic demo data. No real persons or institutions.
          </p>
        </section>

        {/* RIGHT PANEL (45% on >=1100px): Elevated Sign-in Card */}
        <section className="w-full min-[1100px]:w-[45%] flex items-center justify-center">
          <main
            data-testid="login-card"
            className={`relative w-full max-w-[432px] overflow-hidden bg-[var(--surface)] border border-[var(--hairline)] rounded-[var(--r-float)] shadow-[var(--shadow-float)] p-6 sm:p-7 space-y-5 k-page-enter ${shaking ? "k-shake" : ""
              }`}
          >
            {/* Top accent hairline */}
            <div
              aria-hidden="true"
              className="absolute inset-x-0 top-0 h-[2px] bg-gradient-to-r from-[var(--violet)] via-[var(--info-text)] to-[var(--verified-text)]"
            />

            {/* Card Header */}
            <div className="space-y-1">
              <h2 className="text-[22px] font-semibold tracking-tight text-[var(--ink)]">
                Sign in
              </h2>
              <p className="text-[13px] text-[var(--ink-muted)]">
                {step === "password" && "Use your local operator credentials."}
                {step === "enroll" &&
                  "Set up your offline authenticator app to seal your account."}
                {step === "totp" &&
                  "Verify your identity with your authenticator app."}
              </p>
            </div>

            {/* Non-interactive 2-step Progress Indicator */}
            <div
              aria-label="Authentication steps"
              className="flex items-center gap-3 rounded-[var(--r-input)] border border-[var(--hairline)] bg-[var(--surface-subtle)] px-3 py-2 select-none"
            >
              <div className="flex items-center gap-2 shrink-0">
                <span
                  aria-hidden="true"
                  className={`w-5 h-5 rounded-full inline-flex items-center justify-center text-[11px] font-semibold transition-colors ${isSecondStep
                    ? "bg-[var(--verified-text)] text-[var(--on-primary)]"
                    : "bg-[var(--violet)] text-[var(--on-primary)]"
                    }`}
                >
                  {isSecondStep ? (
                    <Check className="w-3 h-3" strokeWidth={2.5} />
                  ) : (
                    "1"
                  )}
                </span>
                <span
                  className={`text-[12px] font-medium ${!isSecondStep
                    ? "text-[var(--ink)]"
                    : "text-[var(--ink-muted)]"
                    }`}
                >
                  Password
                </span>
              </div>

              <div
                aria-hidden="true"
                className={`flex-1 h-px transition-colors ${isSecondStep ? "bg-[var(--violet)]" : "bg-[var(--hairline-strong)]/40"
                  }`}
              />

              <div className="flex items-center gap-2 shrink-0">
                <span
                  aria-hidden="true"
                  className={`w-5 h-5 rounded-full inline-flex items-center justify-center text-[11px] font-semibold transition-colors ${sealed
                    ? "bg-[var(--verified-text)] text-[var(--on-primary)]"
                    : isSecondStep
                      ? "bg-[var(--violet)] text-[var(--on-primary)]"
                      : "border border-[var(--hairline-strong)] text-[var(--ink-muted)]"
                    }`}
                >
                  {sealed ? (
                    <Check className="w-3 h-3" strokeWidth={2.5} />
                  ) : (
                    "2"
                  )}
                </span>
                <span
                  className={`text-[12px] font-medium ${isSecondStep
                    ? "text-[var(--ink)]"
                    : "text-[var(--ink-muted)]"
                    }`}
                >
                  Authenticator code
                </span>
              </div>
            </div>

            {notice && !formError && step === "password" && (
              <div
                data-testid="login-notice-banner"
                className="rounded-[var(--r-input)] bg-[var(--high-tint)] border border-[var(--high-rule)] px-3.5 py-2.5 text-[12px] text-[var(--high-text)]"
              >
                {notice}
              </div>
            )}

            {/* STEP 1: Password */}
            {step === "password" && (
              <form
                onSubmit={handlePasswordSubmit}
                className="space-y-4 transition-opacity duration-200"
              >
                <div className="space-y-1.5">
                  <label
                    htmlFor="login-username"
                    className="block text-[13px] font-medium text-[var(--ink)]"
                  >
                    Username
                  </label>
                  <input
                    id="login-username"
                    data-testid="login-username-input"
                    type="text"
                    autoFocus
                    autoComplete="username"
                    value={username}
                    onChange={(e) => setUsername(e.target.value)}
                    placeholder="Enter username"
                    className="w-full h-10 px-3.5 rounded-[var(--r-input)] border border-[var(--hairline-strong)] bg-[var(--surface-subtle)]/50 text-[14px] text-[var(--ink)] font-sans k-login-field transition-colors focus:bg-[var(--surface)]"
                  />
                </div>

                <div className="space-y-1.5">
                  <label
                    htmlFor="login-password"
                    className="block text-[13px] font-medium text-[var(--ink)]"
                  >
                    Password
                  </label>
                  <div className="relative">
                    <input
                      id="login-password"
                      data-testid="login-password-input"
                      type={showPassword ? "text" : "password"}
                      autoComplete="current-password"
                      value={password}
                      onChange={(e) => setPassword(e.target.value)}
                      onKeyDown={handlePasswordKeyEvent}
                      onKeyUp={handlePasswordKeyEvent}
                      placeholder="Enter password"
                      className="w-full h-10 pl-3.5 pr-10 rounded-[var(--r-input)] border border-[var(--hairline-strong)] bg-[var(--surface-subtle)]/50 text-[14px] text-[var(--ink)] font-sans k-login-field transition-colors focus:bg-[var(--surface)]"
                    />
                    <button
                      type="button"
                      aria-label="Toggle password visibility"
                      onClick={() => setShowPassword((v) => !v)}
                      className="absolute right-2 top-1/2 -translate-y-1/2 p-1.5 text-[var(--ink-muted)] hover:text-[var(--ink)] rounded-lg focus:outline-none focus-visible:ring-2 focus-visible:ring-[var(--focus)]"
                    >
                      {showPassword ? (
                        <EyeOff className="w-4 h-4" />
                      ) : (
                        <Eye className="w-4 h-4" />
                      )}
                    </button>
                  </div>
                  {capsLockOn && (
                    <p
                      role="status"
                      className="flex items-center gap-1.5 text-[12px] text-[var(--high-text)] pt-0.5"
                    >
                      <AlertTriangle className="w-3.5 h-3.5 shrink-0" />
                      <span>Caps Lock is on</span>
                    </p>
                  )}
                </div>

                {formError && (
                  <div
                    role="alert"
                    data-testid="login-error-alert"
                    className="rounded-[var(--r-input)] bg-[var(--critical-tint)] border border-[var(--critical-rule)] px-3.5 py-2.5 text-[12px] text-[var(--critical-text)]"
                  >
                    {formError}
                  </div>
                )}

                <button
                  type="submit"
                  data-testid="login-password-submit"
                  disabled={submitting}
                  className="btn-glass-primary w-full h-10 text-[14px] font-semibold inline-flex items-center justify-center gap-2 disabled:opacity-60 focus:outline-none focus-visible:ring-2 focus-visible:ring-[var(--focus)] focus-visible:ring-offset-2 focus-visible:ring-offset-[var(--surface)]"
                >
                  {submitting && <Loader2 className="w-4 h-4 animate-spin" />}
                  <span>Continue</span>
                </button>
              </form>
            )}

            {/* STEP 2 / FIRST-TIME ENROLMENT */}
            {(step === "enroll" || step === "totp") && (
              <form
                onSubmit={handleTotpSubmit}
                className="space-y-4 transition-opacity duration-200"
              >
                {step === "enroll" && enrollData ? (
                  <div className="space-y-4">
                    <div className="space-y-2.5">
                      <div className="flex items-center gap-2 text-[13px] font-medium text-[var(--ink)]">
                        <span className="w-5 h-5 rounded-full bg-[var(--violet)] text-[var(--on-primary)] text-[11px] font-semibold inline-flex items-center justify-center shrink-0">
                          1
                        </span>
                        <span>Scan this QR code</span>
                      </div>
                      <div className="flex justify-center">
                        <div className="bg-white p-3 rounded-xl border border-[var(--hairline)] shadow-sm inline-flex">
                          <img
                            data-testid="totp-qr-image"
                            src={enrollData.qr_data_uri}
                            alt="Authenticator setup QR code"
                            className="w-[140px] h-[140px] object-contain"
                          />
                        </div>
                      </div>
                      <button
                        type="button"
                        data-testid="totp-manual-key-btn"
                        onClick={() => setShowManualKey((v) => !v)}
                        className="text-[12px] font-medium text-[var(--violet)] hover:underline inline-flex items-center gap-1.5"
                      >
                        <KeyRound className="w-3.5 h-3.5" />
                        <span>
                          {showManualKey
                            ? "Hide setup key"
                            : "Can't scan? Show setup key"}
                        </span>
                      </button>
                      {showManualKey && (
                        <p
                          data-testid="totp-manual-key"
                          className="text-[12px] font-mono k-no-slashed-zero text-[var(--ink)] bg-[var(--surface-subtle)] border border-[var(--hairline)] rounded-[var(--r-input)] px-3 py-2 break-all select-all"
                        >
                          {enrollData.manual_key}
                        </p>
                      )}
                      <p className="text-[11px] text-[var(--ink-muted)] leading-relaxed flex items-start gap-1.5">
                        <ShieldCheck className="w-3.5 h-3.5 text-[var(--verified-text)] shrink-0 mt-0.5" />
                        <span>
                          Make sure both devices show the correct time.
                        </span>
                      </p>
                    </div>

                    <div className="flex items-center gap-2 text-[13px] font-medium text-[var(--ink)]">
                      <span className="w-5 h-5 rounded-full bg-[var(--violet)] text-[var(--on-primary)] text-[11px] font-semibold inline-flex items-center justify-center shrink-0">
                        2
                      </span>
                      <label htmlFor="totp-code-input">
                        Enter the 6-digit code
                      </label>
                    </div>
                  </div>
                ) : (
                  <p className="text-[13px] text-[var(--ink-muted)]">
                    Enter the 6-digit code from your authenticator app.
                  </p>
                )}

                {/* 6-box OTP Input with overlaid accessible input */}
                <div
                  className="relative flex justify-center gap-2"
                  onClick={() => otpInputRef.current?.focus()}
                >
                  {Array.from({ length: 6 }, (_, idx) => {
                    const digit = totpCode[idx] ?? "";
                    const isActive = otpFocused && idx === activeOtpIndex;
                    return (
                      <div
                        key={idx}
                        aria-hidden="true"
                        className={`w-11 h-12 rounded-[var(--r-input)] border bg-[var(--surface-subtle)]/60 flex items-center justify-center font-mono text-[22px] font-semibold text-[var(--ink)] k-no-slashed-zero transition-all ${isActive
                          ? "border-[var(--focus)] bg-[var(--surface)] ring-[3px] ring-[var(--focus-ring-soft)]"
                          : digit
                            ? "border-[var(--violet)] bg-[var(--violet-tint)]"
                            : "border-[var(--hairline-strong)]"
                          }`}
                      >
                        {digit}
                      </div>
                    );
                  })}
                  <input
                    ref={otpInputRef}
                    id="totp-code-input"
                    data-testid="totp-code-input"
                    type="text"
                    inputMode="numeric"
                    pattern="\d{6}"
                    maxLength={6}
                    autoComplete="one-time-code"
                    aria-label="6-digit authenticator code"
                    value={totpCode}
                    onFocus={() => setOtpFocused(true)}
                    onBlur={() => setOtpFocused(false)}
                    onChange={(e) => handleTotpChange(e.target.value)}
                    onPaste={(e) => {
                      const pasted = e.clipboardData.getData("text");
                      if (pasted) {
                        e.preventDefault();
                        handleTotpChange(pasted);
                      }
                    }}
                    className="absolute inset-0 w-full h-full opacity-0 cursor-text"
                  />
                </div>

                {formError && (
                  <div
                    role="alert"
                    data-testid="login-error-alert"
                    className="rounded-[var(--r-input)] bg-[var(--critical-tint)] border border-[var(--critical-rule)] px-3.5 py-2.5 text-[12px] text-[var(--critical-text)]"
                  >
                    {formError}
                  </div>
                )}

                <button
                  type="submit"
                  data-testid="totp-submit-btn"
                  disabled={submitting}
                  className="btn-glass-primary w-full h-10 text-[14px] font-semibold inline-flex items-center justify-center gap-2 disabled:opacity-60 focus:outline-none focus-visible:ring-2 focus-visible:ring-[var(--focus)] focus-visible:ring-offset-2 focus-visible:ring-offset-[var(--surface)]"
                >
                  {submitting && <Loader2 className="w-4 h-4 animate-spin" />}
                  <span>
                    {step === "enroll"
                      ? "Activate & Sign in"
                      : "Verify & Sign in"}
                  </span>
                </button>

                <button
                  type="button"
                  data-testid="login-back-btn"
                  onClick={resetToPasswordStep}
                  className="w-full py-1 text-[13px] font-medium text-[var(--violet)] hover:underline inline-flex items-center justify-center gap-1.5"
                >
                  <ArrowLeft className="w-3.5 h-3.5" />
                  <span>Use a different account</span>
                </button>
              </form>
            )}

            <div
              data-testid="login-footer-line"
              className="pt-3.5 border-t border-[var(--hairline)] flex items-center justify-center gap-2 text-[12px] text-[var(--ink-muted)]"
            >
              <Lock className="w-3.5 h-3.5 text-[var(--verified-text)]" />
              <span>Offline, two-factor sign-in, synthetic demo data</span>
            </div>
          </main>
        </section>
      </div>
    </div>
  );
};