"""Cross-state federated entity linker and syndicate graph builder."""

from __future__ import annotations

from dataclasses import dataclass
from typing import Any, Dict, List, Optional, Set, Tuple

from kautilya.api.roles import mask_account
from kautilya.ingestion.validator import Account, Transaction
from kautilya.nexus.hasher import extract_account_tokens, mask_identifier, hash_entity_token


# Synthetic state-node jurisdiction & telemetry profiles for preset demos.
# Only salted SHA-256 tokens cross the federation boundary; overlapping
# synthetic identifiers link Telangana, Karnataka, and Maharashtra presets
# to demonstrate cross-state mule/device syndicate detection.
STATE_NODE_PROFILES: Dict[str, Dict[str, Any]] = {
    "demo_case": {
        "state_code": "TG",
        "state_name": "Telangana Cyber Cell",
        "city": "Hyderabad",
        "fir_ref": "TS-CYB-2026-0419",
        "account_meta": {
            "A1": {
                "phone": "+91-9849011223",
                "vpa": "rohit.yadav77@psfb",
                "sim_id": "SIM-IND-8991-4401",
                "device_id": "IMEI-864209051122334",
            },
            "A2": {
                "phone": "+91-9849055667",
                "vpa": "faizan.ali21@kcob",
                "sim_id": "SIM-IND-8991-4402",
                "device_id": "IMEI-864209051122999",
            },
            "CO_X": {
                "phone": "+91-9000112233",
                "vpa": "srivenkata.traders@psfb",
                "sim_id": "SIM-IND-8991-7700",
                "device_id": "IMEI-359011098877661",
            },
            "Z": {
                "phone": "+91-9820099887",
                "vpa": "bluepeak.ent@bngb",
                "sim_id": "SIM-IND-8991-9901",
                "device_id": "IMEI-359011098877000",
            },
        },
    },
    "upi_digital_arrest": {
        "state_code": "KA",
        "state_name": "Karnataka Cyber Cell",
        "city": "Bengaluru",
        "fir_ref": "KA-BLR-2026-1182",
        "account_meta": {
            # Shares phone, VPA, and SIM with Telangana A1 + collector device with Z
            "UPI_ARR_M_107": {
                "phone": "+91-9849011223",
                "vpa": "rohit.yadav77@psfb",
                "sim_id": "SIM-IND-8991-4401",
                "device_id": "IMEI-864209051122334",
            },
            "UPI_ARR_OFF_107": {
                "phone": "+91-9820099887",
                "device_id": "IMEI-359011098877000",
            },
        },
    },
    "upi_vpa_churn": {
        "state_code": "MH",
        "state_name": "Maharashtra Cyber Cell",
        "city": "Mumbai",
        "fir_ref": "MH-MUM-2026-0834",
        "account_meta": {
            # Shares SIM + device with Telangana CO_X and phone with Karnataka/Telangana
            "UPI_CHR_M_108_1": {
                "phone": "+91-9849011223",
                "sim_id": "SIM-IND-8991-4401",
                "device_id": "IMEI-864209051122334",
            },
            "UPI_CHR_COL_108": {
                "phone": "+91-9000112233",
                "vpa": "bluepeak.ent@bngb",
                "sim_id": "SIM-IND-8991-9901",
                "device_id": "IMEI-359011098877661",
            },
        },
    },
    "upi_collect_extortion": {
        "state_code": "TN",
        "state_name": "Tamil Nadu Cyber Cell",
        "city": "Chennai",
        "fir_ref": "TN-CHN-2026-0521",
        "account_meta": {
            "UPI_COL_M_106_1": {
                "phone": "+91-9849055667",
                "sim_id": "SIM-IND-8991-4402",
                "device_id": "IMEI-864209051122999",
            },
        },
    },
    "layering_syndicate": {
        "state_code": "DL",
        "state_name": "Delhi NCR Cyber Cell",
        "city": "New Delhi",
        "fir_ref": "DL-IFSO-2026-0309",
        "account_meta": {
            "LAY_COL_101": {
                "phone": "+91-9820099887",
                "vpa": "bluepeak.ent@bngb",
                "device_id": "IMEI-359011098877000",
            },
        },
    },
    "fan_in_aggregator": {
        "state_code": "GJ",
        "state_name": "Gujarat Cyber Cell",
        "city": "Ahmedabad",
        "fir_ref": "GJ-CID-2026-0614",
        "account_meta": {},
    },
    "circular_wash_ring": {
        "state_code": "RJ",
        "state_name": "Rajasthan Cyber Cell",
        "city": "Jaipur",
        "fir_ref": "RJ-CYB-2026-0218",
        "account_meta": {},
    },
    "smurfing_structuring": {
        "state_code": "UP",
        "state_name": "Uttar Pradesh Cyber Cell",
        "city": "Lucknow",
        "fir_ref": "UP-STF-2026-0745",
        "account_meta": {},
    },
    "dormant_burst": {
        "state_code": "WB",
        "state_name": "West Bengal Cyber Cell",
        "city": "Kolkata",
        "fir_ref": "WB-CID-2026-0193",
        "account_meta": {},
    },
}


@dataclass
class StateNodeCase:
    """Loaded investigation held at one state cyber-cell node."""

    preset_id: str
    case_id: str
    case_name: str
    state_code: str
    state_name: str
    city: str
    fir_ref: str
    accounts: List[Account]
    transactions: List[Transaction]
    scores: Dict[str, float]
    account_types: Dict[str, str]
    features: Dict[str, Any]
    recoverable_amount: int
    total_volume: int


@dataclass
class MatchedAccountRef:
    """One account in a state node that matched a federated SHA-256 token."""

    preset_id: str
    case_id: str
    state_code: str
    state_name: str
    fir_ref: str
    account_id: str
    role: str
    risk_score: float
    inflow: int
    outflow: int


@dataclass
class NexusEntityMatch:
    """A salted SHA-256 identifier linked across 2+ state cyber-cell cases."""

    match_id: str
    identifier_type: str
    token_hash: str
    token_preview: str
    display_value: str
    states_involved: List[str]
    accounts: List[MatchedAccountRef]
    combined_inflow: int
    confidence: str


@dataclass
class NexusGraphNode:
    id: str
    label: str
    case_id: str
    preset_id: str
    state_code: str
    state_name: str
    account_id: str
    role: str
    risk_score: float
    inflow: int
    outflow: int
    is_bridge: bool


@dataclass
class NexusGraphEdge:
    id: str
    source: str
    target: str
    edge_kind: str  # "money_flow" | "cross_state_link"
    amount: int = 0
    channel: str = ""
    identifier_type: Optional[str] = None
    token_preview: Optional[str] = None


@dataclass
class NexusScanResult:
    salt_fingerprint: str
    state_nodes: List[StateNodeCase]
    matches: List[NexusEntityMatch]
    bridge_accounts: List[MatchedAccountRef]
    graph_nodes: List[NexusGraphNode]
    graph_edges: List[NexusGraphEdge]
    total_linked_exposure: int
    total_combined_recoverable: int
    states_count: int
    shared_entities_count: int
    bridge_accounts_count: int


def get_state_profile(preset_id: str) -> Dict[str, Any]:
    """Return state cyber-cell profile for a preset (with fallback)."""
    if preset_id in STATE_NODE_PROFILES:
        return STATE_NODE_PROFILES[preset_id]
    return {
        "state_code": "IN",
        "state_name": f"State Cyber Cell ({preset_id})",
        "city": "Regional HQ",
        "fir_ref": f"IN-CYB-2026-{abs(hash(preset_id)) % 9000 + 1000}",
        "account_meta": {},
    }


def run_federated_scan(
    nodes: List[StateNodeCase],
    *,
    is_viewer: bool = False,
    salt: Optional[str] = None,
) -> NexusScanResult:
    """Compare salted SHA-256 entity tokens across state cases without sharing raw PII."""
    import hashlib
    from kautilya.nexus.hasher import get_nexus_salt

    active_salt = get_nexus_salt(salt)
    salt_fp = hashlib.sha256(active_salt.encode("utf-8")).hexdigest()[:12]

    # token_key = (identifier_type, token_hash) -> list of (StateNodeCase, Account, raw_value, masked_value)
    bucket: Dict[Tuple[str, str], List[Tuple[StateNodeCase, Account, str, str]]] = {}

    for node in nodes:
        profile = get_state_profile(node.preset_id)
        acct_meta: Dict[str, Dict[str, str]] = profile.get("account_meta", {})
        for acct in node.accounts:
            overrides = acct_meta.get(acct.account_id)
            tokens = extract_account_tokens(acct, overrides=overrides, salt=active_salt)
            for tok in tokens:
                key = (tok.identifier_type, tok.token_hash)
                bucket.setdefault(key, []).append(
                    (node, acct, tok.raw_value, tok.masked_value)
                )

    matches: List[NexusEntityMatch] = []
    bridge_keys: Set[Tuple[str, str]] = set()  # (case_id, raw_account_id)
    bridge_refs: Dict[Tuple[str, str], MatchedAccountRef] = {}
    link_edges: List[NexusGraphEdge] = []

    match_seq = 0
    for (id_type, tok_hash), hits in sorted(
        bucket.items(), key=lambda kv: (-len({h[0].case_id for h in kv[1]}), kv[0][0])
    ):
        distinct_cases = {h[0].case_id for h in hits}
        if len(distinct_cases) < 2:
            continue

        match_seq += 1
        seen_case_acct: Set[Tuple[str, str]] = set()
        acct_refs: List[MatchedAccountRef] = []
        states_set: List[str] = []
        combined_inflow = 0

        for node, acct, _raw_val, _masked_val in hits:
            ca_key = (node.case_id, acct.account_id)
            if ca_key in seen_case_acct:
                continue
            seen_case_acct.add(ca_key)
            feat = node.features.get(acct.account_id)
            inflow = int(feat.inflow) if feat else 0
            outflow = int(feat.outflow) if feat else 0
            combined_inflow += inflow
            score = round(float(node.scores.get(acct.account_id, 0.0)), 2)
            display_aid = mask_account(acct.account_id) if is_viewer else acct.account_id
            ref = MatchedAccountRef(
                preset_id=node.preset_id,
                case_id=node.case_id,
                state_code=node.state_code,
                state_name=node.state_name,
                fir_ref=node.fir_ref,
                account_id=display_aid,
                role=acct.account_type,
                risk_score=score,
                inflow=inflow,
                outflow=outflow,
            )
            acct_refs.append(ref)
            bridge_keys.add(ca_key)
            bridge_refs[ca_key] = ref
            if node.state_name not in states_set:
                states_set.append(node.state_name)

        sample_raw = hits[0][2]
        sample_masked = hits[0][3]
        display_val = sample_masked
        if is_viewer:
            display_val = mask_identifier(id_type, sample_raw)

        confidence = (
            "HIGH"
            if id_type in ("sim_id", "device_id", "phone")
            else "MEDIUM"
        )
        matches.append(
            NexusEntityMatch(
                match_id=f"NXM-{match_seq:03d}",
                identifier_type=id_type,
                token_hash=tok_hash,
                token_preview=f"hmac-sha256:{tok_hash[:12]}…",
                display_value=display_val,
                states_involved=states_set,
                accounts=acct_refs,
                combined_inflow=combined_inflow,
                confidence=confidence,
            )
        )

        # Create cross-state link edges between consecutive matched accounts
        ordered_hits = []
        seen_link: Set[Tuple[str, str]] = set()
        for node, acct, _, _ in hits:
            k = (node.case_id, acct.account_id)
            if k not in seen_link:
                seen_link.add(k)
                ordered_hits.append(k)
        for idx in range(len(ordered_hits) - 1):
            c1, a1 = ordered_hits[idx]
            c2, a2 = ordered_hits[idx + 1]
            link_edges.append(
                NexusGraphEdge(
                    id=f"nxlink-{match_seq}-{idx}",
                    source=hash_entity_token("graph_node", f"{c1}:{a1}"),
                    target=hash_entity_token("graph_node", f"{c2}:{a2}"),
                    edge_kind="cross_state_link",
                    identifier_type=id_type,
                    token_preview=tok_hash[:12],
                )
            )

    # Build combined cross-state syndicate graph
    graph_nodes: List[NexusGraphNode] = []
    graph_edges: List[NexusGraphEdge] = []
    for node in nodes:
        for acct in node.accounts:
            feat = node.features.get(acct.account_id)
            inflow = int(feat.inflow) if feat else 0
            outflow = int(feat.outflow) if feat else 0
            score = round(float(node.scores.get(acct.account_id, 0.0)), 2)
            disp_aid = mask_account(acct.account_id) if is_viewer else acct.account_id
            is_bridge = (node.case_id, acct.account_id) in bridge_keys
            graph_nodes.append(
                NexusGraphNode(
                    id=hash_entity_token("graph_node", f"{node.case_id}:{acct.account_id}"),
                    label=f"[{node.state_code}] {disp_aid}",
                    case_id=node.case_id,
                    preset_id=node.preset_id,
                    state_code=node.state_code,
                    state_name=node.state_name,
                    account_id=disp_aid,
                    role=acct.account_type,
                    risk_score=score,
                    inflow=inflow,
                    outflow=outflow,
                    is_bridge=is_bridge,
                )
            )
        for t in node.transactions:
            graph_edges.append(
                NexusGraphEdge(
                    id=f"{node.case_id}:{t.txn_id}",
                    source=hash_entity_token("graph_node", f"{node.case_id}:{t.from_account}"),
                    target=hash_entity_token("graph_node", f"{node.case_id}:{t.to_account}"),
                    edge_kind="money_flow",
                    amount=int(t.amount),
                    channel=t.channel,
                )
            )

    graph_edges.extend(link_edges)

    total_linked_exposure = sum(ref.inflow for ref in bridge_refs.values())
    total_combined_recoverable = sum(n.recoverable_amount for n in nodes)

    return NexusScanResult(
        salt_fingerprint=salt_fp,
        state_nodes=nodes,
        matches=matches,
        bridge_accounts=list(bridge_refs.values()),
        graph_nodes=graph_nodes,
        graph_edges=graph_edges,
        total_linked_exposure=total_linked_exposure,
        total_combined_recoverable=total_combined_recoverable,
        states_count=len(nodes),
        shared_entities_count=len(matches),
        bridge_accounts_count=len(bridge_refs),
    )
