import React, { useEffect, useState } from "react";
import {
  ArrowLeft,
  Check,
  Eye,
  EyeOff,
  KeyRound,
  Loader2,
  Lock,
  ShieldCheck,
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
import { GlassBackdrop } from "../common/GlassBackdrop";
import { Logo } from "../common/Logo";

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

export const LoginPage: React.FC<LoginPageProps> = ({
  onLogin,
  onBackToHero,
  notice = null,
}) => {
  const [step, setStep] = useState<LoginStep>("password");
  const [username, setUsername] = useState("");
  const [password, setPassword] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const [pendingToken, setPendingToken] = useState<string | null>(null);
  const [enrollData, setEnrollData] = useState<EnrollmentStartResponse | null>(
    null
  );
  const [showManualKey, setShowManualKey] = useState(false);
  const [totpCode, setTotpCode] = useState("");
  const [formError, setFormError] = useState<string | null>(null);
  const [shaking, setShaking] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [tabHidden, setTabHidden] = useState<boolean>(
    typeof document !== "undefined" ? document.hidden : false
  );

  useEffect(() => {
    const onVisibility = () => setTabHidden(document.hidden);
    document.addEventListener("visibilitychange", onVisibility);
    return () => document.removeEventListener("visibilitychange", onVisibility);
  }, []);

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
    setPassword("");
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

  const handleTotpSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!pendingToken) {
      resetToPasswordStep();
      return;
    }
    const cleanCode = totpCode.trim();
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
      onLogin(toOperatorSession(sessionRes));
    } catch (err) {
      triggerError(extractApiError(err));
    } finally {
      setSubmitting(false);
    }
  };

  const isSecondStep = step === "enroll" || step === "totp";

  return (
    <div
      data-testid="login-page"
      className="relative min-h-screen overflow-hidden bg-[#080C14] text-[#F1F5F9] flex items-center justify-center p-4 sm:p-6"
    >
      <GlassBackdrop paused={tabHidden} />
      <svg
        aria-hidden="true"
        viewBox="0 0 1200 800"
        preserveAspectRatio="xMidYMid slice"
        className="pointer-events-none fixed inset-0 w-full h-full opacity-[0.14]"
      >
        <g
          className={`k-network-drift-a ${tabHidden ? "k-paused" : ""}`}
          stroke="#22D3EE"
          strokeWidth="1"
          fill="#22D3EE"
        >
          <line x1="120" y1="160" x2="360" y2="280" strokeDasharray="6 6" />
          <line x1="360" y1="280" x2="620" y2="180" strokeDasharray="6 6" />
          <line x1="620" y1="180" x2="940" y2="300" strokeDasharray="6 6" />
          <line x1="220" y1="620" x2="480" y2="490" strokeDasharray="6 6" />
          <line x1="480" y1="490" x2="860" y2="610" strokeDasharray="6 6" />
          <circle cx="120" cy="160" r="3" />
          <circle cx="360" cy="280" r="4" />
          <circle cx="620" cy="180" r="3" />
          <circle cx="940" cy="300" r="4" />
          <circle cx="220" cy="620" r="3" />
          <circle cx="480" cy="490" r="4" />
          <circle cx="860" cy="610" r="3" />
        </g>
        <g
          className={`k-network-drift-b ${tabHidden ? "k-paused" : ""}`}
          stroke="#8A9BB3"
          strokeWidth="0.9"
          fill="#8A9BB3"
        >
          <line x1="180" y1="390" x2="360" y2="280" strokeDasharray="4 8" />
          <line x1="760" y1="440" x2="940" y2="300" strokeDasharray="4 8" />
          <line x1="760" y1="440" x2="1060" y2="520" strokeDasharray="4 8" />
          <circle cx="180" cy="390" r="2.5" />
          <circle cx="760" cy="440" r="3.5" />
          <circle cx="1060" cy="520" r="2.5" />
        </g>
      </svg>

      <main
        data-testid="login-card"
        className={`relative z-10 w-full max-w-[430px] k-glass-3 p-6 sm:p-7 space-y-5 k-page-enter ${
          shaking ? "k-shake" : ""
        }`}
      >
        <div className="flex items-start justify-between gap-2">
          <div className="space-y-2">
            <Logo variant="lockup" size="md" />
            <p className="text-sm text-[#B6C4D8]">
              {step === "password" &&
                "Sign in with local operator credentials"}
              {step === "enroll" &&
                "Set up offline authenticator app (shown once)"}
              {step === "totp" &&
                "Enter 6-digit authenticator verification code"}
            </p>
          </div>
          {onBackToHero && step === "password" && (
            <button
              type="button"
              onClick={onBackToHero}
              className="text-xs font-medium text-[#8A9BB3] hover:text-[#22D3EE] transition-colors pt-1 focus:outline-none focus-visible:ring-2 focus-visible:ring-[#22D3EE] rounded px-1.5 py-0.5"
            >
              Overview
            </button>
          )}
        </div>

        {/* 2-Step Verification Progress Indicator */}
        <div
          aria-label="Authentication steps"
          className="grid grid-cols-2 gap-2 p-1 rounded-xl bg-[#080C14]/80 border border-white/[0.07] text-xs"
        >
          <div
            className={`flex items-center justify-center gap-1.5 py-1.5 px-2 rounded-lg font-medium transition-colors ${
              !isSecondStep
                ? "bg-[#22D3EE]/15 text-[#22D3EE] border border-[#22D3EE]/35"
                : "text-[#6EE7B7]"
            }`}
          >
            {isSecondStep ? (
              <Check className="w-3.5 h-3.5" />
            ) : (
              <span className="font-mono text-[11px]">1.</span>
            )}
            <span>Credentials</span>
          </div>
          <div
            className={`flex items-center justify-center gap-1.5 py-1.5 px-2 rounded-lg font-medium transition-colors ${
              isSecondStep
                ? "bg-[#22D3EE]/15 text-[#22D3EE] border border-[#22D3EE]/35"
                : "text-[#8A9BB3]"
            }`}
          >
            <span className="font-mono text-[11px]">2.</span>
            <span>{step === "enroll" ? "TOTP Setup" : "TOTP 2FA"}</span>
          </div>
        </div>

        {notice && !formError && step === "password" && (
          <div
            data-testid="login-notice-banner"
            className="rounded-xl bg-[#F59E0B]/15 border border-[#F59E0B]/40 px-3.5 py-2.5 text-xs text-[#FDE68A]"
          >
            {notice}
          </div>
        )}

        {step === "password" && (
          <form onSubmit={handlePasswordSubmit} className="space-y-4">
            <div className="space-y-1.5">
              <label
                htmlFor="login-username"
                className="block text-sm font-medium text-[#CBD5E1]"
              >
                Username
              </label>
              <input
                id="login-username"
                data-testid="login-username-input"
                type="text"
                autoComplete="username"
                value={username}
                onChange={(e) => setUsername(e.target.value)}
                placeholder="Enter username"
                className="w-full h-10 px-3.5 font-mono"
              />
            </div>

            <div className="space-y-1.5">
              <label
                htmlFor="login-password"
                className="block text-sm font-medium text-[#CBD5E1]"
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
                  placeholder="Enter password"
                  className="w-full h-10 pl-3.5 pr-10"
                />
                <button
                  type="button"
                  aria-label="Toggle password visibility"
                  onClick={() => setShowPassword((v) => !v)}
                  className="absolute right-2 top-1/2 -translate-y-1/2 p-1.5 text-[#8A9BB3] hover:text-[#22D3EE] rounded-lg focus:outline-none focus-visible:ring-2 focus-visible:ring-[#22D3EE]"
                >
                  {showPassword ? (
                    <EyeOff className="w-4 h-4" />
                  ) : (
                    <Eye className="w-4 h-4" />
                  )}
                </button>
              </div>
            </div>

            {formError && (
              <div
                role="alert"
                data-testid="login-error-alert"
                className="rounded-xl bg-[#EF4444]/15 border border-[#EF4444]/45 px-3.5 py-2.5 text-xs text-[#FCA5A5]"
              >
                {formError}
              </div>
            )}

            <button
              type="submit"
              data-testid="login-password-submit"
              disabled={submitting}
              className="w-full k-btn-primary h-11"
            >
              {submitting && <Loader2 className="w-4 h-4 animate-spin" />}
              <span>Continue</span>
            </button>
          </form>
        )}

        {(step === "enroll" || step === "totp") && (
          <form onSubmit={handleTotpSubmit} className="space-y-4">
            {step === "enroll" && enrollData && (
              <div className="space-y-3 rounded-xl bg-[#080C14]/90 border border-white/[0.08] p-4">
                <div className="flex items-center gap-2 text-xs text-[#6EE7B7] font-medium">
                  <ShieldCheck className="w-4 h-4 shrink-0" />
                  <span>Scan once with your offline authenticator app</span>
                </div>
                <div className="flex justify-center bg-white p-3 rounded-xl shadow-inner">
                  <img
                    data-testid="totp-qr-image"
                    src={enrollData.qr_data_uri}
                    alt="Authenticator setup QR code"
                    className="w-40 h-40 object-contain"
                  />
                </div>
                <button
                  type="button"
                  data-testid="totp-manual-key-btn"
                  onClick={() => setShowManualKey((v) => !v)}
                  className="text-xs text-[#22D3EE] hover:underline flex items-center gap-1.5"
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
                    className="text-xs font-mono text-[#F1F5F9] bg-white/[0.05] border border-white/[0.1] rounded-lg px-2.5 py-2 break-all select-all"
                  >
                    {enrollData.manual_key}
                  </p>
                )}
                <p className="text-[11px] text-[#8A9BB3] leading-relaxed">
                  Ensure both this machine and your phone use accurate local
                  time. This QR will not be shown again after activation.
                </p>
              </div>
            )}

            <div className="space-y-1.5">
              <label
                htmlFor="totp-code-input"
                className="block text-sm font-medium text-[#CBD5E1]"
              >
                6-digit authenticator code
              </label>
              <input
                id="totp-code-input"
                data-testid="totp-code-input"
                type="text"
                inputMode="numeric"
                pattern="\d{6}"
                maxLength={6}
                autoComplete="one-time-code"
                value={totpCode}
                onChange={(e) =>
                  setTotpCode(e.target.value.replace(/\D/g, "").slice(0, 6))
                }
                placeholder="000000"
                className="w-full h-11 px-3 font-mono text-lg tracking-[0.35em] text-center"
              />
            </div>

            {formError && (
              <div
                role="alert"
                data-testid="login-error-alert"
                className="rounded-xl bg-[#EF4444]/15 border border-[#EF4444]/45 px-3.5 py-2.5 text-xs text-[#FCA5A5]"
              >
                {formError}
              </div>
            )}

            <button
              type="submit"
              data-testid="totp-submit-btn"
              disabled={submitting}
              className="w-full k-btn-primary h-11"
            >
              {submitting && <Loader2 className="w-4 h-4 animate-spin" />}
              <span>
                {step === "enroll" ? "Activate & Sign in" : "Verify & Sign in"}
              </span>
            </button>

            <button
              type="button"
              data-testid="login-back-btn"
              onClick={resetToPasswordStep}
              className="w-full k-btn-ghost text-xs text-[#8A9BB3] flex items-center justify-center gap-1.5"
            >
              <ArrowLeft className="w-3.5 h-3.5" />
              <span>Use a different account</span>
            </button>
          </form>
        )}

        <div
          data-testid="login-footer-line"
          className="pt-3 border-t border-white/[0.07] flex items-center justify-center gap-2 text-xs text-[#8A9BB3]"
        >
          <Lock className="w-3.5 h-3.5 text-[#10B981]" />
          <span>Offline · TOTP 2FA · Synthetic demo data</span>
        </div>
      </main>
    </div>
  );
};
