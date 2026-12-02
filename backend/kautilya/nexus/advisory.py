"""Joint Investigation Advisory generator for Kautilya Nexus."""

from __future__ import annotations

import hashlib
import json
from dataclasses import dataclass, field
from datetime import datetime, timezone
from typing import Dict, List

from kautilya.nexus.linker import NexusScanResult
from kautilya.reports.formatting import format_inr, format_ist_timestamp


@dataclass
class StateCaseReportEntry:
    """Detailed per-state case summary inside the Joint Investigation Advisory."""

    preset_id: str
    case_id: str
    case_name: str
    state_code: str
    state_name: str
    city: str
    fir_ref: str
    num_accounts: int
    num_transactions: int
    total_volume: int
    recoverable_amount: int
    bridge_account_ids: List[str] = field(default_factory=list)
    linked_peer_states: List[str] = field(default_factory=list)


@dataclass
class CrossStateLinkSummary:
    """One cross-state syndicate bridge summary connecting 2+ state FIRs."""

    match_id: str
    identifier_type: str
    token_preview: str
    display_value: str
    confidence: str
    states_chain: str
    accounts_chain: List[str] = field(default_factory=list)
    combined_inflow: int = 0


@dataclass
class JointAdvisory:
    advisory_id: str
    generated_at_utc: str
    generated_at_ist: str
    prepared_by: str
    classification: str
    participating_states: List[str]
    summary_headline: str
    total_combined_volume: int
    total_linked_exposure: int
    total_combined_recoverable: int
    linked_state_cases: List[StateCaseReportEntry] = field(default_factory=list)
    cross_state_links: List[CrossStateLinkSummary] = field(default_factory=list)
    key_findings: List[str] = field(default_factory=list)
    recommended_actions: List[str] = field(default_factory=list)
    advisory_hash: str = ""
    markdown_text: str = ""


def generate_joint_advisory(
    scan: NexusScanResult,
    *,
    actor: str,
    is_viewer: bool = False,
) -> JointAdvisory:
    """Build a detailed Joint Investigation Advisory for inter-state coordination."""
    now_utc = datetime.now(timezone.utc).isoformat()
    now_ist = format_ist_timestamp(now_utc)
    states = [f"{n.state_name} ({n.fir_ref})" for n in scan.state_nodes]

    seed = "|".join(
        [n.case_id for n in scan.state_nodes] + [m.token_hash[:12] for m in scan.matches]
    )
    advisory_id = f"KTY-JIA-2026-{hashlib.sha256(seed.encode('utf-8')).hexdigest()[:8].upper()}"
    total_combined_volume = sum(int(n.total_volume) for n in scan.state_nodes)

    if scan.shared_entities_count > 0:
        headline = (
            f"CONFIRMED INTER-STATE SYNDICATE LINK: {scan.shared_entities_count} shared "
            f"salted-SHA256 entity token(s) connect {scan.bridge_accounts_count} account(s) "
            f"across {scan.states_count} state cyber cells ({format_inr(scan.total_linked_exposure)} "
            f"linked bridge inflow; {format_inr(scan.total_combined_recoverable)} combined recoverable pool "
            f"out of {format_inr(total_combined_volume)} total ledger volume)."
        )
    else:
        headline = (
            f"NO CROSS-STATE ENTITY OVERLAP DETECTED across {scan.states_count} scanned state nodes "
            f"({format_inr(scan.total_combined_recoverable)} combined recoverable pool "
            f"out of {format_inr(total_combined_volume)} total ledger volume)."
        )

    # Map each case_id -> bridge accounts & linked peer state codes
    bridges_by_case: Dict[str, List[str]] = {}
    peers_by_case: Dict[str, List[str]] = {}
    for m in scan.matches:
        involved_codes = [a.state_code for a in m.accounts]
        for a in m.accounts:
            b_label = f"{a.account_id} ({a.role}, risk {a.risk_score:.1f})"
            b_list = bridges_by_case.setdefault(a.case_id, [])
            if b_label not in b_list:
                b_list.append(b_label)
            p_list = peers_by_case.setdefault(a.case_id, [])
            for code in involved_codes:
                if code != a.state_code and code not in p_list:
                    p_list.append(code)

    linked_state_cases: List[StateCaseReportEntry] = [
        StateCaseReportEntry(
            preset_id=n.preset_id,
            case_id=n.case_id,
            case_name=n.case_name,
            state_code=n.state_code,
            state_name=n.state_name,
            city=n.city,
            fir_ref=n.fir_ref,
            num_accounts=len(n.accounts),
            num_transactions=len(n.transactions),
            total_volume=int(n.total_volume),
            recoverable_amount=int(n.recoverable_amount),
            bridge_account_ids=bridges_by_case.get(n.case_id, []),
            linked_peer_states=peers_by_case.get(n.case_id, []),
        )
        for n in scan.state_nodes
    ]

    cross_state_links: List[CrossStateLinkSummary] = []
    findings: List[str] = []
    for m in scan.matches:
        accts_chain = [
            f"{a.state_code}:{a.account_id} ({a.role}, risk {a.risk_score:.1f}, inflow {format_inr(a.inflow)})"
            for a in m.accounts
        ]
        states_chain = " ↔ ".join(
            dict.fromkeys(f"{a.state_name} [{a.fir_ref}]" for a in m.accounts)
        )
        cross_state_links.append(
            CrossStateLinkSummary(
                match_id=m.match_id,
                identifier_type=m.identifier_type,
                token_preview=m.token_preview,
                display_value=m.display_value,
                confidence=m.confidence,
                states_chain=states_chain,
                accounts_chain=accts_chain,
                combined_inflow=m.combined_inflow,
            )
        )
        findings.append(
            f"[{m.confidence}] {m.match_id} — Shared {m.identifier_type.upper()} ({m.token_preview}) "
            f"links {', '.join(f'{a.state_code}:{a.account_id}' for a in m.accounts)} "
            f"across {states_chain} (combined bridge inflow {format_inr(m.combined_inflow)})."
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
        "combined_volume": total_combined_volume,
    }
    advisory_hash = hashlib.sha256(
        json.dumps(payload_for_hash, sort_keys=True).encode("utf-8")
    ).hexdigest()

    state_rows_md = [
        f"| {sc.state_name} ({sc.state_code}) | `{sc.fir_ref}` | {sc.case_name} | {sc.num_accounts} / {sc.num_transactions} | {format_inr(sc.total_volume)} | {format_inr(sc.recoverable_amount)} | {', '.join(sc.bridge_account_ids) or 'None'} |"
        for sc in linked_state_cases
    ]
    link_rows_md = [
        f"| `{lk.match_id}` | {lk.identifier_type.upper()} (`{lk.token_preview}`) | {lk.confidence} | {lk.states_chain} | {'; '.join(lk.accounts_chain)} | {format_inr(lk.combined_inflow)} |"
        for lk in cross_state_links
    ]

    md_lines = [
        f"# KAUTILYA NEXUS — JOINT INVESTIGATION ADVISORY ({advisory_id})",
        "",
        f"- **Generated:** {now_ist}",
        f"- **Prepared By:** {actor}",
        f"- **Classification:** {'SYNTHETIC DEMO DATA — VIEWER MASKED' if is_viewer else 'SYNTHETIC DEMO DATA — INTER-STATE COORDINATION'}",
        f"- **Privacy Protocol:** Federated Salted SHA-256 Correlation (`salt:{scan.salt_fingerprint}`)",
        f"- **Combined Ledger Volume:** {format_inr(total_combined_volume)}",
        f"- **Linked Bridge Exposure:** {format_inr(scan.total_linked_exposure)}",
        f"- **Combined Recoverable Pool:** {format_inr(scan.total_combined_recoverable)}",
        f"- **Advisory Integrity Hash:** `{advisory_hash}`",
        "",
        "## Executive Summary",
        headline,
        "",
        "## Cases Linked Across State Cyber Cells",
        "| State Cyber Cell | FIR Reference | Case Title | Accts / Txns | Total Volume | Recoverable Pool | Bridge Accounts |",
        "|---|---|---|---|---:|---:|---|",
        *state_rows_md,
        "",
        "## Cross-State Syndicate Entity Links",
        *(
            [
                "| Match ID | Identifier & Hash | Confidence | Linked States | Linked Accounts | Bridge Inflow |",
                "|---|---|---|---|---|---:|",
                *link_rows_md,
            ]
            if link_rows_md
            else ["No cross-state entity overlaps detected."]
        ),
        "",
        "## Key Investigation Findings",
        *[f"- {f}" for f in findings],
        "",
        "## Recommended Coordinated Enforcement Actions",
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
        total_combined_volume=total_combined_volume,
        total_linked_exposure=scan.total_linked_exposure,
        total_combined_recoverable=scan.total_combined_recoverable,
        linked_state_cases=linked_state_cases,
        cross_state_links=cross_state_links,
        key_findings=findings,
        recommended_actions=actions,
        advisory_hash=advisory_hash,
        markdown_text="\n".join(md_lines),
    )
