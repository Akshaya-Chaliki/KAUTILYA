import React, { useState } from "react";
import {
  ArrowRight,
  Check,
  Cpu,
  Eye,
  KeyRound,
  Lock,
  ShieldAlert,
  ShieldCheck,
  UserCheck,
} from "lucide-react";
import type { Role } from "../../api/types";
import { Tooltip } from "../common/Tooltip";

export interface OperatorSession {
  operatorName: string;
  badgeId: string;
  role: Role;
  loggedInAt: string;
}

interface LoginPageProps {
  onLogin: (session: OperatorSession) => void;
}

const ROLE_CARDS: {
  role: Role;
  title: string;
  badgePrefix: string;
  defaultName: string;
  description: string;
  permissions: [string, string, string];
  icon: React.FC<{ className?: string }>;
}[] = [
  {
    role: "supervisor",
    title: "Command Supervisor",
    badgePrefix: "SUP-IN-01",
    defaultName: "SP. Arjun Verma",
    description: "Full forensic tracing and legal authority to approve fund freezes.",
    permissions: [
      "View unmasked account IDs",
      "Authorize Golden-Hour freezes",
      "Seal SHA-256 audit records",
    ],
    icon: ShieldCheck,
  },
  {
    role: "investigator",
    title: "Forensic Investigator",
    badgePrefix: "INV-CYB-14",
    defaultName: "Insp. Priya Nair",
    description: "Full graph analysis and statutory lookups without freeze approval.",
    permissions: [
      "View unmasked account IDs",
      "Run read-only Copilot & RAG",
      "Stage freeze recommendations",
    ],
    icon: UserCheck,
  },
  {
    role: "viewer",
    title: "Audit Observer",
    badgePrefix: "AUD-EXT-09",
    defaultName: "Observer Audit Desk",
    description: "Privacy-masked read-only oversight for external compliance review.",
    permissions: [
      "Mask account IDs (****XXXX)",
      "Verify Hash Chain & Merkle QR",
      "Freeze actions locked",
    ],
    icon: Eye,
  },
];

const FEATURE_CHIPS = [
  { icon: Lock, label: "100% Air-Gapped" },
  { icon: Cpu, label: "Integer INR Math" },
  { icon: ShieldAlert, label: "SHA-256 Audit Chain" },
  { icon: ShieldCheck, label: "Human Freeze Gate" },
];

export const LoginPage: React.FC<LoginPageProps> = ({ onLogin }) => {
  const [selectedRole, setSelectedRole] = useState<Role>("supervisor");
  const [operatorName, setOperatorName] = useState<string>("SP. Arjun Verma");
  const [badgeId, setBadgeId] = useState<string>("SUP-IN-01");
  const [passkey, setPasskey] = useState<string>("KAUTILYA-2026");
  const [formError, setFormError] = useState<string | null>(null);

  const handleSelectRole = (nextRole: Role) => {
    setSelectedRole(nextRole);
    const meta = ROLE_CARDS.find((c) => c.role === nextRole);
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
      setFormError("Operator name and badge ID are required for audit logging.");
      return;
    }
    if (passkey.trim().length < 4) {
      setFormError("Offline token passkey must be at least 4 characters.");
      return;
    }
    onLogin({
      operatorName: cleanName,
      badgeId: cleanBadge,
      role: selectedRole,
      loggedInAt: new Date().toISOString(),
    });
  };

  const handleQuickDemoLogin = (card: (typeof ROLE_CARDS)[number]) => {
    setSelectedRole(card.role);
    setOperatorName(card.defaultName);
    setBadgeId(card.badgePrefix);
    setPasskey("KAUTILYA-2026");
    onLogin({
      operatorName: card.defaultName,
      badgeId: card.badgePrefix,
      role: card.role,
      loggedInAt: new Date().toISOString(),
    });
  };

  return (
    <div
      data-testid="login-page"
      className="min-h-screen bg-[#0B0F17] text-[#F1F5F9] flex items-center justify-center p-6"
    >
      <div className="w-full max-w-[1160px] grid grid-cols-1 lg:grid-cols-12 gap-6 items-stretch">
        {/* Left: Compact Brand Headline + 4 Feature Chips */}
        <section className="lg:col-span-5 rounded-2xl bg-[#121826] border border-[#263045] p-6 flex flex-col justify-between gap-6">
          <div className="space-y-6">
            <div className="flex items-center gap-3">
              <div className="h-10 w-10 rounded-xl bg-[#22D3EE]/15 border border-[#22D3EE]/50 flex items-center justify-center font-bold text-lg text-[#22D3EE]">
                K
              </div>
              <div>
                <h1 className="text-lg font-bold text-[#F1F5F9]">Kautilya</h1>
                <p className="text-xs text-[#94A3B8]">
                  RBI / CERT-In Cyber-Cell War Room
                </p>
              </div>
            </div>

            <div className="space-y-3">
              <h2 className="text-2xl sm:text-3xl font-bold text-[#F1F5F9] leading-tight">
                Follow the money.{" "}
                <span className="text-[#22D3EE]">Freeze before exit.</span>
              </h2>
              <p className="text-sm text-[#94A3B8] leading-relaxed">
                Trace multi-hop mule layering networks and authorize Golden-Hour
                fund freezes completely offline.
              </p>
            </div>

            <div className="grid grid-cols-2 gap-3">
              {FEATURE_CHIPS.map((chip) => {
                const Icon = chip.icon;
                return (
                  <div
                    key={chip.label}
                    className="flex items-center gap-2.5 rounded-xl bg-[#1A2233] border border-[#263045] px-3 py-2.5 text-sm font-medium text-[#E2E8F0]"
                  >
                    <Icon className="w-4 h-4 text-[#22D3EE] shrink-0" />
                    <span>{chip.label}</span>
                  </div>
                );
              })}
            </div>
          </div>

          <div className="pt-4 border-t border-[#263045] text-xs text-[#94A3B8] space-y-1">
            <div>
              Air-gapped sign-in sets{" "}
              <code className="font-mono text-[#22D3EE]">
                X-Kautilya-Role
              </code>{" "}
              locally with zero external network calls.
            </div>
            <div className="text-[#CBD5E1]">
              Synthetic demo data - no real persons or institutions
            </div>
          </div>
        </section>

        {/* Right: RBAC Operator Login Form */}
        <section className="lg:col-span-7 rounded-2xl bg-[#121826] border border-[#263045] p-6 space-y-6">
          <div className="flex flex-wrap items-center justify-between gap-2 pb-4 border-b border-[#263045]">
            <div>
              <h3 className="text-lg font-bold text-[#F1F5F9] flex items-center gap-2">
                <span>Operator Clearance Sign-In</span>
                <Tooltip term="RBAC" />
              </h3>
              <p className="text-sm text-[#94A3B8]">
                Choose a statutory role or use Quick Demo Login to enter.
              </p>
            </div>
            <span className="inline-flex items-center gap-1.5 rounded-full bg-[#10B981]/15 border border-[#10B981]/40 px-3 py-1 text-xs font-medium text-[#10B981]">
              Local Node Ready
            </span>
          </div>

          {/* Quick Demo Login Row */}
          <div className="space-y-2">
            <div className="text-xs font-medium text-[#94A3B8]">
              Quick demo login (auto-fills and signs in)
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
              {ROLE_CARDS.map((card) => (
                <button
                  key={card.role}
                  type="button"
                  data-testid={`quick-login-${card.role}`}
                  onClick={() => handleQuickDemoLogin(card)}
                  className="k-btn-secondary !h-10 !justify-between !px-3.5 text-sm capitalize"
                >
                  <span>Demo {card.role}</span>
                  <span className="font-mono text-xs text-[#22D3EE]">
                    {card.badgePrefix}
                  </span>
                </button>
              ))}
            </div>
          </div>

          <form onSubmit={handleSubmit} className="space-y-5">
            {/* Role Selection Cards */}
            <div className="space-y-2">
              <div className="text-sm font-medium text-[#CBD5E1]">
                Select Clearance Role
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                {ROLE_CARDS.map((card) => {
                  const Icon = card.icon;
                  const active = selectedRole === card.role;
                  return (
                    <button
                      key={card.role}
                      type="button"
                      data-testid={`role-card-${card.role}`}
                      onClick={() => handleSelectRole(card.role)}
                      className={`text-left rounded-2xl p-4 border transition-all duration-150 ${
                        active
                          ? "bg-[#1A2233] border-[#22D3EE] ring-1 ring-[#22D3EE]/50"
                          : "bg-[#0B0F17] border-[#263045] hover:border-[#22D3EE]/50"
                      }`}
                    >
                      <div className="flex items-center justify-between mb-2">
                        <Icon
                          className={`w-4 h-4 ${
                            active ? "text-[#22D3EE]" : "text-[#94A3B8]"
                          }`}
                        />
                        {active && (
                          <span className="h-5 w-5 rounded-full bg-[#22D3EE] text-[#0B0F17] flex items-center justify-center">
                            <Check className="w-3.5 h-3.5" />
                          </span>
                        )}
                      </div>
                      <div className="text-sm font-bold text-[#F1F5F9]">
                        {card.title}
                      </div>
                      <p className="text-xs text-[#94A3B8] mt-1 leading-snug">
                        {card.description}
                      </p>
                      <ul className="mt-3 pt-2.5 border-t border-[#263045] space-y-1.5">
                        {card.permissions.map((perm) => (
                          <li
                            key={perm}
                            className="text-xs text-[#CBD5E1] flex items-start gap-2"
                          >
                            <span className="w-1.5 h-1.5 rounded-full bg-[#22D3EE] mt-1.5 shrink-0" />
                            <span>{perm}</span>
                          </li>
                        ))}
                      </ul>
                    </button>
                  );
                })}
              </div>
            </div>

            {/* Dark Form Inputs */}
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
              <div className="space-y-1.5">
                <label
                  htmlFor="login-operator-name"
                  className="block text-sm font-medium text-[#CBD5E1]"
                >
                  Operator Name
                </label>
                <input
                  id="login-operator-name"
                  type="text"
                  value={operatorName}
                  onChange={(e) => setOperatorName(e.target.value)}
                  placeholder="Enter full name"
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
                  Offline Passkey
                </label>
                <div className="relative">
                  <KeyRound className="w-4 h-4 text-[#94A3B8] absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                  <input
                    id="login-passkey"
                    type="password"
                    value={passkey}
                    onChange={(e) => setPasskey(e.target.value)}
                    placeholder="Enter passkey"
                    className="w-full h-10 pl-9 pr-3 font-mono"
                  />
                </div>
              </div>
            </div>

            {formError && (
              <div
                role="alert"
                className="rounded-xl bg-[#EF4444]/15 border border-[#EF4444]/45 px-4 py-2.5 text-sm text-[#FCA5A5]"
              >
                {formError}
              </div>
            )}

            <div className="flex flex-wrap items-center justify-between gap-3 pt-1">
              <span className="text-xs text-[#94A3B8]">
                Active header:{" "}
                <code className="font-mono text-[#22D3EE]">
                  X-Kautilya-Role: {selectedRole}
                </code>
              </span>
              <button type="submit" className="k-btn-primary px-6">
                <span>Sign In to War Room</span>
                <ArrowRight className="w-4 h-4" />
              </button>
            </div>
          </form>
        </section>
      </div>
    </div>
  );
};
