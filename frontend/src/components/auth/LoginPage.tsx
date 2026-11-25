import React, { useState } from "react";
import {
  ArrowRight,
  Cpu,
  Eye,
  KeyRound,
  Lock,
  ShieldAlert,
  ShieldCheck,
  UserCheck,
} from "lucide-react";
import type { Role } from "../../api/types";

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
  clearance: string;
  badgePrefix: string;
  defaultName: string;
  description: string;
  permissions: string[];
  icon: React.FC<{ className?: string }>;
}[] = [
  {
    role: "supervisor",
    title: "Command Supervisor",
    clearance: "LEVEL 3 • APPROVAL GATE",
    badgePrefix: "SUP-IN-01",
    defaultName: "SP. Arjun Verma",
    description:
      "Full forensic visibility, custom ingestion, and statutory authority to freeze accounts.",
    permissions: [
      "Unmasked PII & Ledgers",
      "Authorize Golden-Hour Freezes",
      "Sign SHA-256 Audit Blocks",
    ],
    icon: ShieldCheck,
  },
  {
    role: "investigator",
    title: "Forensic Investigator",
    clearance: "LEVEL 2 • TRIAGE ANALYST",
    badgePrefix: "INV-CYB-14",
    defaultName: "Insp. Priya Nair",
    description:
      "Full money-flow tracing, SHAP explainability, Copilot queries, and Legal RAG lookup.",
    permissions: [
      "Unmasked Account Graph",
      "Run Read-Only Copilot & RAG",
      "Stage Freeze Recommendations",
    ],
    icon: UserCheck,
  },
  {
    role: "viewer",
    title: "Audit Observer",
    clearance: "LEVEL 1 • MASKED READ-ONLY",
    badgePrefix: "AUD-EXT-09",
    defaultName: "Observer Audit Desk",
    description:
      "Privacy-preserving oversight mode with account masking (last 4 digits) and read-only lock.",
    permissions: [
      "Account IDs Masked (****XXXX)",
      "Hash-Chain & Merkle Verification",
      "Freeze Actions Blocked",
    ],
    icon: Eye,
  },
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
      setFormError("Offline hardware passkey must be at least 4 characters.");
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
      className="min-h-screen hackathon-grid-bg text-chrome-100 flex items-center justify-center p-4 sm:p-8"
    >
      <div className="w-full max-w-6xl grid grid-cols-1 lg:grid-cols-12 gap-6 items-stretch">
        {/* Left: Brand & Air-Gapped Security Posture */}
        <section className="lg:col-span-5 rounded-2xl obsidian-glass border border-chrome-600/40 p-7 flex flex-col justify-between space-y-6">
          <div className="space-y-5">
            <div className="flex items-center gap-3.5">
              <div className="relative h-12 w-12 rounded-xl bg-gradient-to-br from-crimson-500/45 via-obsidian-850 to-obsidian-950 border border-crimson-500/80 flex items-center justify-center text-white font-black text-2xl shadow-laser">
                K
                <span className="absolute -top-1 -right-1 w-3 h-3 rounded-full bg-crimson-500 border-2 border-obsidian-950" />
              </div>
              <div>
                <div className="flex items-center gap-2">
                  <h1 className="text-xl font-black tracking-[0.2em] text-white">
                    KAUTILYA
                  </h1>
                  <span className="text-[10px] font-mono font-bold px-2 py-0.5 rounded bg-crimson-500/20 text-crimson-300 border border-crimson-500/50">
                    WAR ROOM
                  </span>
                </div>
                <p className="text-xs text-chrome-400">
                  Air-Gapped Financial Cyber-Forensics & Golden-Hour Recovery
                </p>
              </div>
            </div>

            <div className="space-y-2">
              <h2 className="text-2xl sm:text-3xl font-black text-white tracking-tight leading-tight">
                Follow the Money.{" "}
                <span className="text-crimson-400">Freeze Before Exit.</span>
              </h2>
              <p className="text-xs sm:text-sm text-chrome-300 leading-relaxed">
                Authenticate into the on-premise RBI/CERT-In cyber-cell console.
                Every session role enforces strict RBAC PII masking and
                cryptographically signed human-approval gates.
              </p>
            </div>

            <div className="grid grid-cols-2 gap-2.5 text-xs">
              {[
                {
                  icon: Lock,
                  label: "100% Air-Gapped",
                  sub: "Zero external telemetry",
                },
                {
                  icon: Cpu,
                  label: "Integer Rupee Math",
                  sub: "Exact conservation invariants",
                },
                {
                  icon: ShieldAlert,
                  label: "SHA-256 Hash Chain",
                  sub: "Tamper-evident custody",
                },
                {
                  icon: ShieldCheck,
                  label: "Human Freeze Gate",
                  sub: "Supervisor-only execution",
                },
              ].map((item) => {
                const Icon = item.icon;
                return (
                  <div
                    key={item.label}
                    className="rounded-xl bg-obsidian-950/90 border border-chrome-600/35 p-3 space-y-1"
                  >
                    <Icon className="w-4 h-4 text-crimson-400" />
                    <div className="font-bold text-chrome-100">{item.label}</div>
                    <div className="text-[11px] text-chrome-400">{item.sub}</div>
                  </div>
                );
              })}
            </div>
          </div>

          <div className="pt-4 border-t border-chrome-600/30 space-y-2.5">
            <div className="text-[10px] font-mono uppercase tracking-[0.16em] text-chrome-400">
              1-Click Hackathon Demo Credentials
            </div>
            <div className="grid grid-cols-3 gap-2">
              {ROLE_CARDS.map((card) => (
                <button
                  key={card.role}
                  type="button"
                  data-testid={`quick-login-${card.role}`}
                  onClick={() => handleQuickDemoLogin(card)}
                  className="rounded-lg bg-obsidian-900/90 hover:bg-obsidian-800 border border-chrome-600/45 hover:border-crimson-500/70 px-2.5 py-2 text-left transition-colors"
                >
                  <div className="text-[11px] font-bold text-white capitalize">
                    {card.role}
                  </div>
                  <div className="text-[10px] font-mono text-chrome-400 truncate">
                    {card.badgePrefix}
                  </div>
                </button>
              ))}
            </div>
          </div>
        </section>

        {/* Right: RBAC Operator Login Form */}
        <section className="lg:col-span-7 rounded-2xl chrome-card border border-chrome-600/45 p-7 flex flex-col justify-between">
          <form onSubmit={handleSubmit} className="space-y-5">
            <div className="flex flex-wrap items-center justify-between gap-2 border-b border-chrome-600/30 pb-4">
              <div>
                <span className="text-[10px] font-mono uppercase tracking-[0.16em] text-crimson-400 font-bold">
                  OPERATOR CLEARANCE GATE
                </span>
                <h3 className="text-lg font-extrabold text-white">
                  Sign In with Role-Based Clearance (X-Kautilya-Role)
                </h3>
              </div>
              <span className="text-[11px] font-mono px-2.5 py-1 rounded-full bg-emerald-500/15 text-emerald-300 border border-emerald-500/40">
                LOCAL NODE READY
              </span>
            </div>

            {/* Clearance Tier Cards */}
            <div className="space-y-2">
              <label className="block text-[11px] font-bold uppercase tracking-wider text-chrome-300">
                Select Statutory Clearance Role
              </label>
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
                      className={`text-left rounded-xl p-3.5 border transition-all ${
                        active
                          ? "bg-crimson-500/15 border-crimson-500 shadow-laser text-white"
                          : "bg-obsidian-950/85 border-chrome-600/40 hover:border-chrome-400/60 text-chrome-300"
                      }`}
                    >
                      <div className="flex items-center justify-between mb-1.5">
                        <Icon
                          className={`w-4 h-4 ${
                            active ? "text-crimson-400" : "text-chrome-400"
                          }`}
                        />
                        <span className="text-[9px] font-mono uppercase px-1.5 py-0.5 rounded bg-obsidian-900 border border-chrome-600/40 text-chrome-300">
                          {card.role}
                        </span>
                      </div>
                      <div className="text-xs font-bold text-white">
                        {card.title}
                      </div>
                      <div className="text-[10px] text-chrome-400 mt-1 leading-snug">
                        {card.description}
                      </div>
                      <ul className="mt-2.5 pt-2 border-t border-chrome-600/25 space-y-1">
                        {card.permissions.map((perm) => (
                          <li
                            key={perm}
                            className="text-[10px] font-mono text-chrome-300 flex items-center gap-1"
                          >
                            <span className="w-1 h-1 rounded-full bg-crimson-400 shrink-0" />
                            <span>{perm}</span>
                          </li>
                        ))}
                      </ul>
                    </button>
                  );
                })}
              </div>
            </div>

            {/* Credentials */}
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
              <div>
                <label
                  htmlFor="login-operator-name"
                  className="block text-[11px] font-bold uppercase tracking-wider text-chrome-400 mb-1.5"
                >
                  Operator Name
                </label>
                <input
                  id="login-operator-name"
                  type="text"
                  value={operatorName}
                  onChange={(e) => setOperatorName(e.target.value)}
                  className="w-full rounded-lg bg-obsidian-950 border border-chrome-600/55 px-3 py-2.5 text-xs text-white focus:outline-none focus:ring-2 focus:ring-crimson-500"
                  placeholder="Inspector Name"
                />
              </div>
              <div>
                <label
                  htmlFor="login-badge-id"
                  className="block text-[11px] font-bold uppercase tracking-wider text-chrome-400 mb-1.5"
                >
                  Unit / Badge ID
                </label>
                <input
                  id="login-badge-id"
                  type="text"
                  value={badgeId}
                  onChange={(e) => setBadgeId(e.target.value)}
                  className="w-full rounded-lg bg-obsidian-950 border border-chrome-600/55 px-3 py-2.5 text-xs font-mono text-white focus:outline-none focus:ring-2 focus:ring-crimson-500"
                  placeholder="SUP-IN-01"
                />
              </div>
              <div>
                <label
                  htmlFor="login-passkey"
                  className="block text-[11px] font-bold uppercase tracking-wider text-chrome-400 mb-1.5"
                >
                  Offline Token Key
                </label>
                <div className="relative">
                  <KeyRound className="w-3.5 h-3.5 text-chrome-500 absolute left-3 top-1/2 -translate-y-1/2" />
                  <input
                    id="login-passkey"
                    type="password"
                    value={passkey}
                    onChange={(e) => setPasskey(e.target.value)}
                    className="w-full rounded-lg bg-obsidian-950 border border-chrome-600/55 pl-8 pr-3 py-2.5 text-xs font-mono text-white focus:outline-none focus:ring-2 focus:ring-crimson-500"
                  />
                </div>
              </div>
            </div>

            {formError && (
              <div
                role="alert"
                className="rounded-lg bg-crimson-500/15 border border-crimson-500/50 px-3 py-2 text-xs text-red-200"
              >
                {formError}
              </div>
            )}

            <div className="flex flex-wrap items-center justify-between gap-3 pt-2">
              <div className="text-[11px] text-chrome-400 font-mono">
                Enforces RBAC header{" "}
                <code className="text-crimson-300">
                  X-Kautilya-Role: {selectedRole}
                </code>
              </div>
              <button
                type="submit"
                className="inline-flex items-center gap-2 rounded-xl bg-gradient-to-r from-crimson-600 via-crimson-500 to-crimson-400 hover:brightness-110 text-white font-extrabold text-sm px-6 py-3 shadow-laser transition-all focus:outline-none focus:ring-2 focus:ring-crimson-400"
              >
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
