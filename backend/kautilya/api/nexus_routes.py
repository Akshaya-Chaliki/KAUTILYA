"""Kautilya Nexus — Multi-state federated correlation & Joint Advisory routes."""

from __future__ import annotations

from functools import partial

from datetime import datetime, timezone
from typing import Any, Callable, Dict, List, Tuple

from fastapi import APIRouter, Depends, HTTPException

from kautilya.api.ingestion_routes import (
    _get_preset_files_raw,
    _ingest_payload,
    _load_preset_catalog,
)
from kautilya.api.roles import Role, get_current_user, require_csrf
from kautilya.api.schemas import (
    CustomUploadRequest,
    NexusAdvisoryLinkSummaryOut,
    NexusAdvisoryStateCaseOut,
    NexusEntityMatchOut,
    NexusGraphEdgeOut,
    NexusGraphNodeOut,
    NexusJointAdvisoryOut,
    NexusMatchedAccountOut,
    NexusPresetNodeOut,
    NexusPresetsResponse,
    NexusScanRequest,
    NexusScanResponse,
    NexusStateSummaryOut,
)
from kautilya.audit.log import audit_log
from kautilya.auth.service import AuthenticatedUser
from kautilya.nexus.advisory import generate_joint_advisory
from kautilya.nexus.linker import (
    StateNodeCase,
    get_state_profile,
    run_federated_scan,
)

DEFAULT_FEDERATION_PRESETS = ["demo_case", "upi_digital_arrest", "upi_vpa_churn"]


def create_nexus_router(
    cases_store: Dict[str, Dict[str, Any]],
    register_case_fn: Callable[..., Tuple[str, Dict[str, Any]]],
) -> APIRouter:
    router = APIRouter(prefix="/nexus", tags=["nexus"])

    @router.get("/presets", response_model=NexusPresetsResponse)
    def list_nexus_state_nodes(
        user: AuthenticatedUser = Depends(get_current_user),
    ) -> NexusPresetsResponse:
        catalog = _load_preset_catalog()
        nodes: List[NexusPresetNodeOut] = []
        for item in catalog:
            if item.preset_id in ("pdf_clean_statement", "pdf_noisy_complaint"):
                continue
            prof = get_state_profile(item.preset_id)
            nodes.append(
                NexusPresetNodeOut(
                    preset_id=item.preset_id,
                    title=item.title,
                    state_code=prof["state_code"],
                    state_name=prof["state_name"],
                    city=prof["city"],
                    fir_ref=prof["fir_ref"],
                    num_accounts=item.num_accounts,
                    num_transactions=item.num_transactions,
                    recoverable_amount=item.recoverable_amount,
                )
            )
        available_ids = {n.preset_id for n in nodes}
        defaults = [pid for pid in DEFAULT_FEDERATION_PRESETS if pid in available_ids]
        return NexusPresetsResponse(nodes=nodes, default_selected=defaults)

    @router.post("/scan", response_model=NexusScanResponse)
    def run_nexus_federated_scan(
        req: NexusScanRequest,
        user: AuthenticatedUser = Depends(require_csrf),
    ) -> NexusScanResponse:
        unique_presets: List[str] = []
        for pid in req.preset_ids:
            if pid not in unique_presets:
                unique_presets.append(pid)

        if len(unique_presets) < 2 or len(unique_presets) > 4:
            raise HTTPException(
                status_code=422,
                detail="Select between 2 and 4 state preset cases for federated correlation.",
            )

        is_viewer = Role(user.role) == Role.VIEWER
        state_nodes: List[StateNodeCase] = []

        # A viewer can compare masked samples without persisting cases or source files.
        previews = {}

        def preview(accounts, txns, types, victims, offramps):
            from uuid import uuid4
            from kautilya.pipeline import run_case
            key = str(uuid4())
            previews[key] = dict(accounts=accounts, transactions=txns, account_types=types,
                                 result=run_case(txns, types, victims, offramps))
            return key, previews[key]

        for pid in unique_presets:
            files = _get_preset_files_raw(pid)
            upload_req = CustomUploadRequest(
                case_name=files.title,
                accounts_csv_text=files.accounts_csv,
                transactions_csv_text=files.transactions_csv or None,
                statement_pdf_base64=files.statement_pdf_base64,
                complaint_text=files.complaint_text,
                auto_generate_accounts=True,
            )
            upload_resp = _ingest_payload(upload_req, preview if is_viewer else partial(register_case_fn, owner=[user.id, user.username]),
                                          archive=not is_viewer)
            case_entry = (previews if is_viewer else cases_store)[upload_resp.case_id]
            res = case_entry["result"]
            prof = get_state_profile(pid)
            txns = case_entry["transactions"]
            state_nodes.append(
                StateNodeCase(
                    preset_id=pid,
                    case_id=upload_resp.case_id,
                    case_name=files.title,
                    state_code=prof["state_code"],
                    state_name=prof["state_name"],
                    city=prof["city"],
                    fir_ref=prof["fir_ref"],
                    accounts=case_entry["accounts"],
                    transactions=txns,
                    scores=res["scores"],
                    account_types=case_entry["account_types"],
                    features=res["features"],
                    recoverable_amount=int(upload_resp.recoverable_amount),
                    total_volume=sum(int(t.amount) for t in txns),
                )
            )

        scan = run_federated_scan(state_nodes, is_viewer=is_viewer, salt=req.salt)
        advisory = generate_joint_advisory(
            scan,
            actor=user.display_name or user.username,
            is_viewer=is_viewer,
        )

        audit_log.log_action(
            action="nexus_federated_scan",
            actor=user.display_name or user.username,
            case_id=",".join(n.case_id[:8] for n in state_nodes),
            model_version="nexus-v1",
            details={
                "presets": unique_presets,
                "states": [n.state_code for n in state_nodes],
                "shared_entities": scan.shared_entities_count,
                "advisory_id": advisory.advisory_id,
                "advisory_hash": advisory.advisory_hash,
            },
            timestamp=datetime.now(timezone.utc).isoformat(),
        )

        if not is_viewer:
            from kautilya.copilot.review import remember_scan
            remember_scan(user.session_jti, scan)
        return NexusScanResponse(
            salt_fingerprint=scan.salt_fingerprint,
            masked=is_viewer,
            states_count=scan.states_count,
            shared_entities_count=scan.shared_entities_count,
            bridge_accounts_count=scan.bridge_accounts_count,
            total_linked_exposure=scan.total_linked_exposure,
            total_combined_recoverable=scan.total_combined_recoverable,
            state_nodes=[
                NexusStateSummaryOut(
                    preset_id=n.preset_id,
                    case_id=n.case_id,
                    case_name=n.case_name,
                    state_code=n.state_code,
                    state_name=n.state_name,
                    city=n.city,
                    fir_ref=n.fir_ref,
                    num_accounts=len(n.accounts),
                    num_transactions=len(n.transactions),
                    recoverable_amount=n.recoverable_amount,
                    total_volume=n.total_volume,
                )
                for n in scan.state_nodes
            ],
            matches=[
                NexusEntityMatchOut(
                    match_id=m.match_id,
                    identifier_type=m.identifier_type,
                    token_hash=m.token_hash,
                    token_preview=m.token_preview,
                    display_value=m.display_value,
                    states_involved=m.states_involved,
                    accounts=[
                        NexusMatchedAccountOut(**a.__dict__) for a in m.accounts
                    ],
                    combined_inflow=m.combined_inflow,
                    confidence=m.confidence,
                )
                for m in scan.matches
            ],
            bridge_accounts=[
                NexusMatchedAccountOut(**b.__dict__) for b in scan.bridge_accounts
            ],
            graph_nodes=[NexusGraphNodeOut(**gn.__dict__) for gn in scan.graph_nodes],
            graph_edges=[NexusGraphEdgeOut(**ge.__dict__) for ge in scan.graph_edges],
            advisory=NexusJointAdvisoryOut(
                advisory_id=advisory.advisory_id,
                generated_at_utc=advisory.generated_at_utc,
                generated_at_ist=advisory.generated_at_ist,
                prepared_by=advisory.prepared_by,
                classification=advisory.classification,
                participating_states=advisory.participating_states,
                summary_headline=advisory.summary_headline,
                total_combined_volume=advisory.total_combined_volume,
                total_linked_exposure=advisory.total_linked_exposure,
                total_combined_recoverable=advisory.total_combined_recoverable,
                linked_state_cases=[
                    NexusAdvisoryStateCaseOut(**sc.__dict__)
                    for sc in advisory.linked_state_cases
                ],
                cross_state_links=[
                    NexusAdvisoryLinkSummaryOut(**lk.__dict__)
                    for lk in advisory.cross_state_links
                ],
                key_findings=advisory.key_findings,
                recommended_actions=advisory.recommended_actions,
                advisory_hash=advisory.advisory_hash,
                markdown_text=advisory.markdown_text,
            ),
        )

    return router
