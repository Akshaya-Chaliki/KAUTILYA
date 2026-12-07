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

  return (
    <div
      data-testid="login-page"
      className="relative min-h-screen w-full overflow-x-hidden bg-[var(--bg)] text-[var(--text)] flex flex-col justify-between k-no-slashed-zero"
    >
      {/* Ambient static lights */}
      <div
        aria-hidden="true"
        className="pointer-events-none fixed inset-0 overflow-hidden"
      >
        <div
          className="absolute -top-[180px] -left-[160px] w-[600px] h-[600px] rounded-full"
          style={{
            background:
              "radial-gradient(circle, var(--seal-glow-1) 0%, transparent 70%)",
          }}
        />
        <div
          className="absolute -bottom-[160px] -right-[140px] w-[500px] h-[500px] rounded-full"
          style={{
            background:
              "radial-gradient(circle, var(--seal-glow-2) 0%, transparent 70%)",
          }}
        />
        {/* Faint static SVG film grain */}
        <svg
          className="w-full h-full opacity-[var(--grain-opacity)]"
        >
          <filter id="seal-grain">
            <feTurbulence
              type="fractalNoise"
              baseFrequency="0.8"
              numOctaves="3"
              stitchTiles="stitch"
            />
          </filter>
          <rect width="100%" height="100%" filter="url(#seal-grain)" />
        </svg>
      </div>

      {/* Top Bar: Brand mark + 3-way Theme Control */}
      <header className="relative z-20 w-full max-w-[1280px] mx-auto px-5 sm:px-8 pt-5 flex items-center justify-between gap-4">
        <div className="flex items-center gap-2.5">
          <Logo variant="mark" size="sm" />
          <span className="text-[14px] font-semibold tracking-tight text-[var(--text)] whitespace-nowrap">
            Kautilya
          </span>
        </div>
        <ThemeSegmentedControl compact />
      </header>

      {/* Main Two-Panel Seal Press Stage */}
      <div className="relative z-10 w-full max-w-[1280px] mx-auto px-5 sm:px-8 py-4 flex-1 flex flex-col min-[1100px]:flex-row items-center justify-center gap-8 min-[1100px]:gap-10">
        {/* LEFT PANEL (55% on >=1100px): Story + Seal Emblem + Money-Flow Ribbon */}
        <section
          aria-label="Kautilya session seal overview"
          className="hidden min-[1100px]:flex relative w-[55%] flex-col justify-between self-stretch py-2 pr-4"
        >
          {/* Faint Money-Flow Ribbon Silhouette behind Left Panel */}
          <svg
            aria-hidden="true"
            viewBox="0 0 640 520"
            fill="none"
            className="pointer-events-none absolute inset-0 w-full h-full opacity-[var(--ribbon-opacity)]"
          >
            {/* Five victim-palette curved ribbons merging into one critical off-ramp */}
            <path
              d="M 48 80 C 220 80, 340 260, 560 260"
              stroke="var(--victim-1)"
              strokeWidth="16"
              strokeLinecap="round"
            />
            <path
              d="M 48 170 C 220 170, 340 260, 560 260"
              stroke="var(--victim-2)"
              strokeWidth="14"
              strokeLinecap="round"
            />
            <path
              d="M 48 260 C 220 260, 340 260, 560 260"
              stroke="var(--victim-3)"
              strokeWidth="18"
              strokeLinecap="round"
            />
            <path
              d="M 48 350 C 220 350, 340 260, 560 260"
              stroke="var(--victim-4)"
              strokeWidth="14"
              strokeLinecap="round"
            />
            <path
              d="M 48 440 C 220 440, 340 260, 560 260"
              stroke="var(--victim-5)"
              strokeWidth="16"
              strokeLinecap="round"
            />
            {/* Single slow 8s CSS pulse along one ribbon */}
            <path
              d="M 48 170 C 220 170, 340 260, 560 260"
              stroke="var(--link)"
              strokeWidth="4"
              strokeLinecap="round"
              className="k-ribbon-pulse"
            />
            {/* Five source column nodes */}
            <circle cx="48" cy="80" r="10" fill="var(--victim-1)" />
            <circle cx="48" cy="170" r="10" fill="var(--victim-2)" />
            <circle cx="48" cy="260" r="10" fill="var(--victim-3)" />
            <circle cx="48" cy="350" r="10" fill="var(--victim-4)" />
            <circle cx="48" cy="440" r="10" fill="var(--victim-5)" />
            {/* Critical off-ramp node */}
            <circle cx="560" cy="260" r="16" fill="var(--critical)" />
          </svg>

          {/* Center: Seal Emblem + Caption + Story Copy */}
          <div className="relative z-10 flex flex-col items-start gap-5 my-auto py-4">
            <div className="flex flex-col items-center gap-2">
              <SealEmblem
                nonce={nonce}
                outerFilled={isSecondStep || sealed}
                innerFilled={sealed}
                sealed={sealed}
              />
              <p className="text-[13px] text-[var(--text-secondary)]">
                Session seal · nonce{" "}
                <span className="font-mono text-[12px] k-no-slashed-zero">
                  {nonceLabel}
                </span>
              </p>
            </div>

            <div className="space-y-3">
              <h1 className="text-[38px] font-light leading-[1.1] tracking-tight text-[var(--text)]">
                Follow the money.
                <span className="block text-[var(--link)]">
                  Prove every step.
                </span>
              </h1>
              <p className="text-[15px] text-[var(--text-secondary)] max-w-[50ch] leading-relaxed">
                Operators sign in with a local password and a one-time code.
                Every sign-in is written to a tamper-evident ledger.
              </p>
            </div>

            <ul className="space-y-2 text-[13px] text-[var(--text-secondary)]">
              <li className="flex items-center gap-2.5">
                <WifiOff
                  className="w-4 h-4 text-[var(--link)] shrink-0"
                  strokeWidth={1.75}
                />
                <span>Runs fully offline</span>
              </li>
              <li className="flex items-center gap-2.5">
                <Smartphone
                  className="w-4 h-4 text-[var(--link)] shrink-0"
                  strokeWidth={1.75}
                />
                <span>Two-factor with an authenticator app</span>
              </li>
              <li className="flex items-center gap-2.5">
                <Link2
                  className="w-4 h-4 text-[var(--link)] shrink-0"
                  strokeWidth={1.75}
                />
                <span>SHA-256 custody chain for every action</span>
              </li>
            </ul>
          </div>

          {/* Bottom-left disclaimer */}
          <p className="relative z-10 text-[12px] text-[var(--text-tertiary)]">
            Synthetic demo data. No real persons or institutions.
          </p>
        </section>

        {/* RIGHT PANEL (45% on >=1100px): Sign-in Card */}
        <section className="w-full min-[1100px]:w-[45%] flex items-center justify-center">
          <main
            data-testid="login-card"
            className={`w-full max-w-[420px] bg-[var(--surface)] border border-[var(--border)] rounded-[16px] p-8 shadow-[var(--card-shadow)] space-y-6 k-page-enter ${
              shaking ? "k-shake" : ""
            }`}
          >
            {/* Card Header */}
            <div className="space-y-1">
              <h2 className="text-[22px] font-semibold tracking-tight text-[var(--text)]">
                Sign in
              </h2>
              <p className="text-[13px] text-[var(--text-secondary)]">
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
              className="flex items-center gap-3 select-none"
            >
              <div className="flex items-center gap-2 shrink-0">
                <span
                  aria-hidden="true"
                  className={`w-5 h-5 rounded-full inline-flex items-center justify-center text-[11px] font-semibold transition-colors ${
                    isSecondStep
                      ? "bg-[var(--safe)] text-[var(--on-primary)]"
                      : "bg-[var(--primary)] text-[var(--on-primary)]"
                  }`}
                >
                  {isSecondStep ? (
                    <Check className="w-3 h-3" strokeWidth={2.5} />
                  ) : (
                    "1"
                  )}
                </span>
                <span
                  className={`text-[12px] font-medium ${
                    !isSecondStep
                      ? "text-[var(--text)]"
                      : "text-[var(--text-secondary)]"
                  }`}
                >
                  Password
                </span>
              </div>

              <div
                aria-hidden="true"
                className={`flex-1 h-px transition-colors ${
                  isSecondStep ? "bg-[var(--primary)]" : "bg-[var(--border)]"
                }`}
              />

              <div className="flex items-center gap-2 shrink-0">
                <span
                  aria-hidden="true"
                  className={`w-5 h-5 rounded-full inline-flex items-center justify-center text-[11px] font-semibold transition-colors ${
                    sealed
                      ? "bg-[var(--safe)] text-[var(--on-primary)]"
                      : isSecondStep
                      ? "bg-[var(--primary)] text-[var(--on-primary)]"
                      : "border border-[var(--border-control)] text-[var(--text-secondary)]"
                  }`}
                >
                  {sealed ? (
                    <Check className="w-3 h-3" strokeWidth={2.5} />
                  ) : (
                    "2"
                  )}
                </span>
                <span
                  className={`text-[12px] font-medium ${
                    isSecondStep
                      ? "text-[var(--text)]"
                      : "text-[var(--text-secondary)]"
                  }`}
                >
                  Authenticator code
                </span>
              </div>
            </div>

            {notice && !formError && step === "password" && (
              <div
                data-testid="login-notice-banner"
                className="rounded-[10px] bg-[var(--high-soft)] border border-[var(--high-border)] px-3.5 py-2.5 text-[12px] text-[var(--high-text)]"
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
                    className="block text-[13px] font-medium text-[var(--text)]"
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
                    className="w-full h-[44px] px-3.5 rounded-[10px] border border-[var(--border-control)] bg-[var(--surface)] text-[14px] text-[var(--text)] font-sans k-login-field"
                  />
                </div>

                <div className="space-y-1.5">
                  <label
                    htmlFor="login-password"
                    className="block text-[13px] font-medium text-[var(--text)]"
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
                      className="w-full h-[44px] pl-3.5 pr-10 rounded-[10px] border border-[var(--border-control)] bg-[var(--surface)] text-[14px] text-[var(--text)] font-sans k-login-field"
                    />
                    <button
                      type="button"
                      aria-label="Toggle password visibility"
                      onClick={() => setShowPassword((v) => !v)}
                      className="absolute right-2 top-1/2 -translate-y-1/2 p-1.5 text-[var(--text-secondary)] hover:text-[var(--text)] rounded-lg focus:outline-none focus-visible:ring-2 focus-visible:ring-[var(--focus)]"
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
                    className="rounded-[10px] bg-[var(--critical-soft)] border border-[var(--critical-border)] px-3.5 py-2.5 text-[12px] text-[var(--critical-text)]"
                  >
                    {formError}
                  </div>
                )}

                <button
                  type="submit"
                  data-testid="login-password-submit"
                  disabled={submitting}
                  className="w-full h-[44px] rounded-[10px] bg-[var(--primary)] hover:bg-[var(--accent-hover)] text-[var(--on-primary)] text-[14px] font-semibold inline-flex items-center justify-center gap-2 transition-colors disabled:opacity-60 focus:outline-none focus-visible:ring-2 focus-visible:ring-[var(--focus)] focus-visible:ring-offset-2 focus-visible:ring-offset-[var(--surface)]"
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
                    {/* Enrolment Step 1: QR Code */}
                    <div className="space-y-2.5 rounded-[12px] bg-[var(--surface-muted)] border border-[var(--border)] p-4">
                      <div className="flex items-center gap-2 text-[13px] font-medium text-[var(--text)]">
                        <span className="w-5 h-5 rounded-full bg-[var(--primary)] text-[var(--on-primary)] text-[11px] font-semibold inline-flex items-center justify-center shrink-0">
                          1
                        </span>
                        <span>Scan this QR code</span>
                      </div>
                      <div className="flex justify-center">
                        <div className="bg-white p-3 rounded-xl border border-[var(--border)] inline-flex">
                          <img
                            data-testid="totp-qr-image"
                            src={enrollData.qr_data_uri}
                            alt="Authenticator setup QR code"
                            className="w-[168px] h-[168px] object-contain"
                          />
                        </div>
                      </div>
                      <button
                        type="button"
                        data-testid="totp-manual-key-btn"
                        onClick={() => setShowManualKey((v) => !v)}
                        className="text-[12px] text-[var(--link)] hover:underline inline-flex items-center gap-1.5"
                      >
                        <KeyRound className="w-3.5 h-3.5" />
                        <span>
                          {showManualKey
                            ? "Hide setup key"
                            : "Can't scan? Show setup key once"}
                        </span>
                      </button>
                      {showManualKey && (
                        <p
                          data-testid="totp-manual-key"
                          className="text-[12px] font-mono k-no-slashed-zero text-[var(--text)] bg-[var(--surface)] border border-[var(--border)] rounded-[8px] px-2.5 py-2 break-all select-all"
                        >
                          {enrollData.manual_key}
                        </p>
                      )}
                      <p className="text-[11px] text-[var(--text-secondary)] leading-relaxed flex items-start gap-1.5">
                        <ShieldCheck className="w-3.5 h-3.5 text-[var(--safe)] shrink-0 mt-0.5" />
                        <span>
                          Shown once. Ensure both devices use accurate local
                          time.
                        </span>
                      </p>
                    </div>

                    {/* Enrolment Step 2 label */}
                    <div className="flex items-center gap-2 text-[13px] font-medium text-[var(--text)]">
                      <span className="w-5 h-5 rounded-full bg-[var(--primary)] text-[var(--on-primary)] text-[11px] font-semibold inline-flex items-center justify-center shrink-0">
                        2
                      </span>
                      <label htmlFor="totp-code-input">
                        Enter the 6-digit code
                      </label>
                    </div>
                  </div>
                ) : (
                  <p className="text-[13px] text-[var(--text-secondary)]">
                    Enter the 6-digit code from your authenticator app.
                  </p>
                )}

                {/* 6-box OTP Input with overlaid accessible input */}
                <div
                  className="relative flex justify-between gap-1.5"
                  onClick={() => otpInputRef.current?.focus()}
                >
                  {Array.from({ length: 6 }, (_, idx) => {
                    const digit = totpCode[idx] ?? "";
                    const isActive = otpFocused && idx === activeOtpIndex;
                    return (
                      <div
                        key={idx}
                        aria-hidden="true"
                        className={`w-[52px] h-[56px] rounded-[10px] border bg-[var(--surface)] flex items-center justify-center font-mono text-[22px] font-semibold text-[var(--text)] k-no-slashed-zero transition-all ${
                          isActive
                            ? "border-[var(--focus)] ring-[3px] ring-[var(--focus-ring-soft)]"
                            : digit
                            ? "border-[var(--primary)]"
                            : "border-[var(--border-control)]"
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
                    className="rounded-[10px] bg-[var(--critical-soft)] border border-[var(--critical-border)] px-3.5 py-2.5 text-[12px] text-[var(--critical-text)]"
                  >
                    {formError}
                  </div>
                )}

                <button
                  type="submit"
                  data-testid="totp-submit-btn"
                  disabled={submitting}
                  className="w-full h-[44px] rounded-[10px] bg-[var(--primary)] hover:bg-[var(--accent-hover)] text-[var(--on-primary)] text-[14px] font-semibold inline-flex items-center justify-center gap-2 transition-colors disabled:opacity-60 focus:outline-none focus-visible:ring-2 focus-visible:ring-[var(--focus)] focus-visible:ring-offset-2 focus-visible:ring-offset-[var(--surface)]"
                >
                  {step === "enroll" && (
                    <span className="w-5 h-5 rounded-full bg-white/20 text-[11px] font-semibold inline-flex items-center justify-center">
                      3
                    </span>
                  )}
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
                  className="w-full py-1 text-[13px] font-medium text-[var(--link)] hover:underline inline-flex items-center justify-center gap-1.5"
                >
                  <ArrowLeft className="w-3.5 h-3.5" />
                  <span>Use a different account</span>
                </button>
              </form>
            )}

            <div
              data-testid="login-footer-line"
              className="pt-3 border-t border-[var(--border)] flex items-center justify-center gap-2 text-[12px] text-[var(--text-secondary)]"
            >
              <Lock className="w-3.5 h-3.5 text-[var(--safe)]" />
              <span>Offline · TOTP 2FA · Synthetic demo data</span>
            </div>
          </main>
        </section>
      </div>
    </div>
  );
};
