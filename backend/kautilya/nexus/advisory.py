"""Joint Investigation Advisory generator for Kautilya Nexus."""

from __future__ import annotations

import hashlib
import json
from dataclasses import dataclass
from datetime import datetime, timezone
from typing import List

from kautilya.nexus.linker import NexusScanResult
from kautilya.reports.formatting import format_inr, format_ist_timestamp


@dataclass
class JointAdvisory:
    advisory_id: str
    generated_at_utc: str
    generated_at_ist: str
    prepared_by: str
    classification: str
    participating_states: List[str]
    summary_headline: str
    key_findings: List[str]
    recommended_actions: List[str]
    advisory_hash: str
    markdown_text: str


def generate_joint_advisory(
    scan: NexusScanResult,
    *,
    actor: str,
    is_viewer: bool = False,
) -> JointAdvisory:
    """Build a deterministic Joint Investigation Advisory for inter-state coordination."""
    now_utc = datetime.now(timezone.utc).isoformat()
    now_ist = format_ist_timestamp(now_utc)
    states = [f"{n.state_name} ({n.fir_ref})" for n in scan.state_nodes]

    seed = "|".join(
        [n.case_id for n in scan.state_nodes] + [m.token_hash[:12] for m in scan.matches]
    )
    advisory_id = f"KTY-JIA-2026-{hashlib.sha256(seed.encode('utf-8')).hexdigest()[:8].upper()}"

    if scan.shared_entities_count > 0:
        headline = (
            f"CONFIRMED INTER-STATE SYNDICATE LINK: {scan.shared_entities_count} shared "
            f"salted-SHA256 entity token(s) connect {scan.bridge_accounts_count} account(s) "
            f"across {scan.states_count} state cyber cells ({format_inr(scan.total_linked_exposure)} "
            f"linked bridge inflow; {format_inr(scan.total_combined_recoverable)} combined recoverable pool)."
        )
    else:
        headline = (
            f"NO CROSS-STATE ENTITY OVERLAP DETECTED across {scan.states_count} scanned state nodes "
            f"({format_inr(scan.total_combined_recoverable)} combined recoverable pool)."
        )

    findings: List[str] = []
    for m in scan.matches:
        accts_desc = ", ".join(
            f"{a.state_code}:{a.account_id} ({a.role}, risk {a.risk_score:.1f})"
            for a in m.accounts
        )
        findings.append(
            f"[{m.confidence}] Shared {m.identifier_type.upper()} ({m.token_preview}) "
            f"links {accts_desc} — combined bridge inflow {format_inr(m.combined_inflow)}."
        )

    if not findings:
        findings.append(
            "Zero matching salted SHA-256 phone, VPA, SIM, or device tokens observed across selected state cases."
        )

    actions = [
        "1. Coordinate simultaneous debit freeze / lien marking under BNSS Section 106 across all linked state FIRs before Golden-Hour dissipation.",
        "2. Issue joint Section 94 BNSS KYC & device-telemetry requisition to nodal banks and NPCI/PSP desks for all bridge mule accounts.",
        "3. Escalate shared SIM/IMEI tokens to DoT / I4C CFCFRMS for nationwide telecom & VPA blocklisting.",
        "4. Preserve per-state SHA-256 audit chains independently; no raw PII crossed state nodes during federated correlation.",
    ]

    payload_for_hash = {
        "advisory_id": advisory_id,
        "salt_fingerprint": scan.salt_fingerprint,
        "states": states,
        "matches": [
            {
                "id": m.match_id,
                "type": m.identifier_type,
                "hash": m.token_hash,
                "states": m.states_involved,
            }
            for m in scan.matches
        ],
        "linked_exposure": scan.total_linked_exposure,
    }
    advisory_hash = hashlib.sha256(
        json.dumps(payload_for_hash, sort_keys=True).encode("utf-8")
    ).hexdigest()

    md_lines = [
        f"# KAUTILYA NEXUS — JOINT INVESTIGATION ADVISORY ({advisory_id})",
        "",
        f"- **Generated:** {now_ist}",
        f"- **Prepared By:** {actor}",
        f"- **Classification:** {'SYNTHETIC DEMO DATA — VIEWER MASKED' if is_viewer else 'SYNTHETIC DEMO DATA — INTER-STATE COORDINATION'}",
        f"- **Privacy Protocol:** Federated Salted SHA-256 Correlation (`salt:{scan.salt_fingerprint}`)",
        f"- **Advisory Integrity Hash:** `{advisory_hash}`",
        "",
        "## Participating State Cyber Cells",
        *[f"- {s}" for s in states],
        "",
        "## Executive Summary",
        headline,
        "",
        "## Cross-State Syndicate Findings",
        *[f"- {f}" for f in findings],
        "",
        "## Recommended Coordinated Actions",
        *actions,
        "",
    ]

    return JointAdvisory(
        advisory_id=advisory_id,
        generated_at_utc=now_utc,
        generated_at_ist=now_ist,
        prepared_by=actor,
        classification="SYNTHETIC DEMO DATA — VIEWER MASKED"
        if is_viewer
        else "SYNTHETIC DEMO DATA — INTER-STATE COORDINATION",
        participating_states=states,
        summary_headline=headline,
        key_findings=findings,
        recommended_actions=actions,
        advisory_hash=advisory_hash,
        markdown_text="\n".join(md_lines),
    )
