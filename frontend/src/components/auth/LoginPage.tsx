import React, { useEffect, useState } from "react";
import { Eye, EyeOff, Loader2 } from "lucide-react";
import type { Role } from "../../api/types";
import { GlassBackdrop } from "../common/GlassBackdrop";
import { Logo } from "../common/Logo";

export interface OperatorSession {
  operatorName: string;
  badgeId: string;
  role: Role;
  loggedInAt: string;
}

interface LoginPageProps {
  onLogin: (session: OperatorSession) => void;
  onBackToHero?: () => void;
}

const ROLE_OPTIONS: {
  role: Role;
  label: string;
  badgePrefix: string;
  defaultName: string;
  hint: string;
}[] = [
  {
    role: "supervisor",
    label: "Supervisor",
    badgePrefix: "SUP-IN-01",
    defaultName: "SP. Arjun Verma",
    hint: "Unmasked PII, full forensics, and legal authority to approve debit freezes.",
  },
  {
    role: "investigator",
    label: "Investigator",
    badgePrefix: "INV-CYB-14",
    defaultName: "Insp. Priya Nair",
    hint: "Full account tracing, SHAP, and Legal RAG; supervisor required for freezes.",
  },
  {
    role: "viewer",
    label: "Viewer",
    badgePrefix: "AUD-EXT-09",
    defaultName: "Observer Audit Desk",
    hint: "Account IDs and customer names masked to initials and last 4 digits only.",
  },
];

export const LoginPage: React.FC<LoginPageProps> = ({
  onLogin,
  onBackToHero,
}) => {
  const [selectedRole, setSelectedRole] = useState<Role>("supervisor");
  const [operatorName, setOperatorName] = useState<string>("SP. Arjun Verma");
  const [badgeId, setBadgeId] = useState<string>("SUP-IN-01");
  const [passkey, setPasskey] = useState<string>("KAUTILYA-2026");
  const [showPasskey, setShowPasskey] = useState(false);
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

  const currentRoleMeta =
    ROLE_OPTIONS.find((r) => r.role === selectedRole) ?? ROLE_OPTIONS[0];

  const triggerError = (msg: string) => {
    setFormError(msg);
    setShaking(false);
    window.requestAnimationFrame(() => {
      setShaking(true);
    });
    window.setTimeout(() => setShaking(false), 220);
  };

  const handleSelectRole = (nextRole: Role) => {
    setSelectedRole(nextRole);
    const meta = ROLE_OPTIONS.find((c) => c.role === nextRole);
    if (meta) {
      setOperatorName(meta.defaultName);
      setBadgeId(meta.badgePrefix);
    }
    setFormError(null);
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const cleanName = operatorName.trim();
    const cleanBadge = badgeId.trim();
    if (!cleanName || !cleanBadge) {
      triggerError(
        "Operator name and badge ID are required for audit logging."
      );
      return;
    }
    if (passkey.trim().length < 4) {
      triggerError("Token key must be at least 4 characters.");
      return;
    }
    setSubmitting(true);
    onLogin({
      operatorName: cleanName,
      badgeId: cleanBadge,
      role: selectedRole,
      loggedInAt: new Date().toISOString(),
    });
  };

  const handleQuickDemoLogin = (opt: (typeof ROLE_OPTIONS)[number]) => {
    setSelectedRole(opt.role);
    setOperatorName(opt.defaultName);
    setBadgeId(opt.badgePrefix);
    setPasskey("KAUTILYA-2026");
    onLogin({
      operatorName: opt.defaultName,
      badgeId: opt.badgePrefix,
      role: opt.role,
      loggedInAt: new Date().toISOString(),
    });
  };

  return (
    <div
      data-testid="login-page"
      className="relative min-h-screen overflow-hidden bg-[#0B0F17] text-[#E8EEF7] flex items-center justify-center p-6"
    >
      <GlassBackdrop paused={tabHidden} />
      {/* Faint Drifting Network SVG Background (opacity <= 0.14, paused when tab hidden) */}
      <svg
        aria-hidden="true"
        viewBox="0 0 1200 800"
        preserveAspectRatio="xMidYMid slice"
        className="pointer-events-none fixed inset-0 w-full h-full opacity-[0.12]"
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
          stroke="#94A3B8"
          strokeWidth="0.9"
          fill="#94A3B8"
        >
          <line x1="180" y1="390" x2="360" y2="280" strokeDasharray="4 8" />
          <line x1="760" y1="440" x2="940" y2="300" strokeDasharray="4 8" />
          <line x1="760" y1="440" x2="1060" y2="520" strokeDasharray="4 8" />
          <circle cx="180" cy="390" r="2.5" />
          <circle cx="760" cy="440" r="3.5" />
          <circle cx="1060" cy="520" r="2.5" />
        </g>
      </svg>

      {/* Centered 400px Glass-3 Minimal Login Card */}
      <main
        data-testid="login-card"
        className={`relative z-10 w-full max-w-[400px] k-glass-3 p-6 space-y-5 k-page-enter ${
          shaking ? "k-shake" : ""
        }`}
      >
        <div className="flex items-start justify-between gap-2">
          <div className="space-y-2">
            <Logo variant="lockup" size="md" />
            <p className="text-sm text-[#94A3B8]">Sign in to the war room</p>
          </div>
          {onBackToHero && (
            <button
              type="button"
              onClick={onBackToHero}
              className="text-xs text-[#94A3B8] hover:text-[#22D3EE] transition-colors pt-1 focus:outline-none focus-visible:ring-2 focus-visible:ring-[#22D3EE] rounded"
            >
              Overview
            </button>
          )}
        </div>

        <form onSubmit={handleSubmit} className="space-y-4">
          {/* 3-Option Segmented Role Control */}
          <div className="space-y-1.5">
            <span className="block text-xs font-medium text-[#CBD5E1]">
              Role clearance
            </span>
            <div
              role="radiogroup"
              aria-label="Operator clearance role"
              data-testid="role-segmented-control"
              className="grid grid-cols-3 rounded-xl bg-[#0B0F17] border border-white/[0.06] p-1 gap-1"
            >
              {ROLE_OPTIONS.map((opt) => {
                const active = selectedRole === opt.role;
                return (
                  <button
                    key={opt.role}
                    type="button"
                    role="radio"
                    aria-checked={active}
                    data-testid={`role-segment-${opt.role}`}
                    onClick={() => handleSelectRole(opt.role)}
                    className={`h-9 rounded-lg text-xs font-semibold transition-all duration-150 focus:outline-none focus-visible:ring-2 focus-visible:ring-[#22D3EE] ${
                      active
                        ? "bg-[#22D3EE]/15 text-[#22D3EE] border border-[#22D3EE]/50"
                        : "text-[#94A3B8] hover:text-[#F1F5F9] border border-transparent"
                    }`}
                  >
                    {opt.label}
                  </button>
                );
              })}
            </div>
            <p
              data-testid="role-permission-hint"
              className="text-xs text-[#94A3B8] leading-snug pt-0.5"
            >
              {currentRoleMeta.hint}
            </p>
          </div>

          <div className="space-y-1.5">
            <label
              htmlFor="login-operator-name"
              className="block text-sm font-medium text-[#CBD5E1]"
            >
              Operator name
            </label>
            <input
              id="login-operator-name"
              type="text"
              value={operatorName}
              onChange={(e) => setOperatorName(e.target.value)}
              placeholder="Enter operator name"
              className="w-full h-10 px-3"
            />
          </div>

          <div className="space-y-1.5">
            <label
              htmlFor="login-badge-id"
              className="block text-sm font-medium text-[#CBD5E1]"
            >
              Badge ID
            </label>
            <input
              id="login-badge-id"
              type="text"
              value={badgeId}
              onChange={(e) => setBadgeId(e.target.value)}
              placeholder="e.g. SUP-IN-01"
              className="w-full h-10 px-3 font-mono"
            />
          </div>

          <div className="space-y-1.5">
            <label
              htmlFor="login-passkey"
              className="block text-sm font-medium text-[#CBD5E1]"
            >
              Token key
            </label>
            <div className="relative">
              <input
                id="login-passkey"
                type={showPasskey ? "text" : "password"}
                value={passkey}
                onChange={(e) => setPasskey(e.target.value)}
                placeholder="Enter offline token key"
                className="w-full h-10 pl-3 pr-10 font-mono"
              />
              <button
                type="button"
                aria-label="Toggle token key visibility"
                onClick={() => setShowPasskey((v) => !v)}
                className="absolute right-2 top-1/2 -translate-y-1/2 p-1.5 text-[#94A3B8] hover:text-[#22D3EE] rounded-lg focus:outline-none focus-visible:ring-2 focus-visible:ring-[#22D3EE]"
              >
                {showPasskey ? (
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
              className="rounded-xl bg-[#EF4444]/15 border border-[#EF4444]/45 px-3.5 py-2.5 text-xs text-[#FCA5A5]"
            >
              {formError}
            </div>
          )}

          <button
            type="submit"
            disabled={submitting}
            className="w-full k-btn-primary"
          >
            {submitting && <Loader2 className="w-4 h-4 animate-spin" />}
            <span>Sign in</span>
          </button>
        </form>

        {/* Small Text-Link Quick Demo Login Row */}
        <div className="pt-1 text-center space-y-2">
          <div className="text-xs text-[#94A3B8]">
            Quick demo login:{" "}
            {ROLE_OPTIONS.map((opt, idx) => (
              <React.Fragment key={opt.role}>
                {idx > 0 && <span className="text-[#64748B] mx-1.5">·</span>}
                <button
                  type="button"
                  data-testid={`quick-login-${opt.role}`}
                  onClick={() => handleQuickDemoLogin(opt)}
                  className="text-xs font-medium text-[#22D3EE] hover:underline focus:outline-none focus-visible:ring-2 focus-visible:ring-[#22D3EE] rounded"
                >
                  {opt.label}
                </button>
              </React.Fragment>
            ))}
          </div>

          <div
            data-testid="login-footer-line"
            className="pt-3 border-t border-white/[0.06] text-xs text-[#94A3B8]"
          >
            Offline · Air-gapped · Synthetic demo data
          </div>
        </div>
      </main>
    </div>
  );
};
