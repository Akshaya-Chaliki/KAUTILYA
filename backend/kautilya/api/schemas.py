"""Pydantic request / response models for the Kautilya API."""

from __future__ import annotations

from typing import Any, Dict, List, Optional

from pydantic import BaseModel, Field


# ── Health ───────────────────────────────────────────────────────────


class HealthResponse(BaseModel):
    """GET /health."""

    status: str
    version: str


# ── Cases ────────────────────────────────────────────────────────────


class CaseLoadResponse(BaseModel):
    """POST /cases/demo/load."""

    case_id: str
    num_transactions: int
    num_accounts: int


# ── Explainability / Legal ──────────────────────────────────────────


class ShapReason(BaseModel):
    """One SHAP feature attribution entry for an account."""

    feature: str
    value: float
    shap_value: float
    contribution_pct: float


class LegalCitation(BaseModel):
    """Retrieved legal statute citation from LegalRAG."""

    rank: int
    document: str
    section: str
    chunk_id: str
    score: float
    text: str
    act: str = ""
    section_number: str = ""
    heading: str = ""
    source_file: str = ""
    amended_up_to: str = ""
    sha256: str = ""
    matched_terms: List[str] = Field(default_factory=list)


# ── Alerts ───────────────────────────────────────────────────────────


class AlertItem(BaseModel):
    """One flagged account with its risk score, role, SHAP reasons, and fired rules."""

    account_id: str
    risk_score: float
    rules: List[Dict[str, str]]
    role: str = "unknown"
    inflow: int = 0
    outflow: int = 0
    ptr: float = 0.0
    dwell_minutes: Optional[float] = None
    risk_level: str = "LOW"
    alert_text: str = ""
    shap_reasons: List[ShapReason] = Field(default_factory=list)


class AlertsResponse(BaseModel):
    """GET /cases/{id}/alerts."""

    case_id: str
    alerts: List[AlertItem]


# ── Graph (Cytoscape-compatible) ─────────────────────────────────────


class CytoscapeNode(BaseModel):
    """Cytoscape.js node wrapper."""

    data: Dict[str, Any]


class CytoscapeEdge(BaseModel):
    """Cytoscape.js edge wrapper."""

    data: Dict[str, Any]


class GraphResponse(BaseModel):
    """GET /cases/{id}/graph."""

    case_id: str
    nodes: List[CytoscapeNode]
    edges: List[CytoscapeEdge]
    top_collector: str = ""
    victim_offramp_paths: List[List[str]] = Field(default_factory=list)


# ── Account Detail ──────────────────────────────────────────────────


class AccountDetailResponse(BaseModel):
    """GET /cases/{id}/accounts/{account_id}."""

    case_id: str
    account_id: str
    role: str
    balance: int
    inflow: int
    outflow: int
    ptr: float
    retention: float
    dwell_minutes: Optional[float] = None
    speed: float
    unrelated_senders: int
    fan_in: float
    risk_score: float
    risk_level: str
    rules: List[Dict[str, str]]
    shap_reasons: List[ShapReason]
    legal_citations: List[LegalCitation]
    crypto_match: Optional[Dict[str, Any]] = None


# ── Replay ──────────────────────────────────────────────────────────


class ReplayStep(BaseModel):
    """One chronological transaction step with server-computed balances."""

    step: int
    txn_id: str
    from_account: str
    to_account: str
    amount: int
    timestamp: str
    channel: str
    cumulative_balances: Dict[str, int]
    active_accounts: List[str]


class ReplayResponse(BaseModel):
    """GET /cases/{id}/replay."""

    case_id: str
    total_steps: int
    steps: List[ReplayStep]


# ── Freeze list ──────────────────────────────────────────────────────


class FreezeItem(BaseModel):
    """One entry in the freeze-list response."""

    account_id: str
    balance: int
    risk: float
    priority: float


class HoldDeadlineItem(BaseModel):
    account_id: str
    start_date: str
    base_expiry_date: str
    expiry_date: str
    sho_notice_due_date: str
    as_of_date: str
    days_remaining: int
    days_to_notice: int
    extension_days: int
    covered_by_legal_direction: bool
    legal_direction_ref: Optional[str] = None
    status: str


class HoldExtendRequest(BaseModel):
    extension_days: int = Field(ge=1, le=90)
    actor: str = "Supervisor"
    as_of: Optional[str] = None


class HoldLegalDirectionRequest(BaseModel):
    reference: str = Field(min_length=1)
    actor: str = "Supervisor"
    as_of: Optional[str] = None


class FreezeListResponse(BaseModel):
    """GET /cases/{id}/freeze-list."""

    case_id: str
    total_recoverable: int
    recovery_share: float
    freeze_list: List[FreezeItem]
    approved_accounts: List[str] = Field(default_factory=list)
    holds: List[HoldDeadlineItem] = Field(default_factory=list)


# ── What-if delay simulation ────────────────────────────────────────


class WhatIfResponse(BaseModel):
    """GET /cases/{id}/what-if."""

    case_id: str
    delay_hours: float
    delay_minutes: float
    freeze_accounts: List[str]
    immediate_recoverable: int
    delayed_recoverable: int
    leakage: int
    leakage_pct: float


# ── Freeze approval ─────────────────────────────────────────────────


class FreezeApprovalRequest(BaseModel):
    """POST /freeze/approve — body."""

    case_id: str
    account_id: str
    investigator: str


class FreezeApprovalResponse(BaseModel):
    """POST /freeze/approve — response (does NOT trigger a real action)."""

    case_id: str
    account_id: str
    investigator: str
    approved_at: str


# ── Audit verification ──────────────────────────────────────────────


class AuditVerifyResponse(BaseModel):
    """GET /audit/verify."""

    valid: bool
    tampered_index: Optional[int] = None
    total_records: int
    latest_hash: Optional[str] = None


# ── Screen 6: Multi-Agent Trace ──────────────────────────────────────


class AgentPipelineItem(BaseModel):
    """One agent stage in the 7-agent forensic execution order."""

    order: int
    name: str
    role: str
    status: str  # COMPLETED | AWAITING_APPROVAL | BLOCKED_AT_GATE
    summary: str
    output_data: Dict[str, Any] = Field(default_factory=dict)


class AgentStepLog(BaseModel):
    """One step log entry recorded during pipeline execution."""

    agent: str
    role: str
    action: str
    status: str
    timestamp: str
    details: Dict[str, Any] = Field(default_factory=dict)


class AgentsTraceResponse(BaseModel):
    """GET /cases/{id}/agents."""

    case_id: str
    case_status: str
    approval_granted: bool
    approved_by: Optional[str] = None
    approval_timestamp: Optional[str] = None
    approved_accounts: List[str] = Field(default_factory=list)
    agents: List[AgentPipelineItem]
    step_logs: List[AgentStepLog]
    legal_notices: List[str] = Field(default_factory=list)
    final_report: Optional[Dict[str, Any]] = None


# ── Screen 7: Evidence & Audit ───────────────────────────────────────


class AuditBlockItem(BaseModel):
    """Single SHA-256 hash chain block."""

    index: int
    prev_hash: str
    data_digest: str
    timestamp: str
    block_hash: str
    payload: Any


class MerkleLeafItem(BaseModel):
    """Leaf entry in a case Merkle tree."""

    index: int
    item_id: str
    data_hash: str


class EvidenceAuditResponse(BaseModel):
    """GET /cases/{id}/evidence."""

    case_id: str
    chain_valid: bool
    tampered_index: Optional[int] = None
    total_blocks: int
    blocks: List[AuditBlockItem]
    merkle_root: str
    merkle_leaf_count: int
    merkle_leaves: List[MerkleLeafItem]
    qr_data: str
    bundle_valid: bool
    tamper_check_summary: str


# ── Screen 8: Crypto Watchlist ───────────────────────────────────────


class CryptoWatchlistItem(BaseModel):
    """One watchlist off-ramp match or monitored VASP entry."""

    account_id: str
    matched: bool
    in_case: bool
    inflow_amount: int = 0
    exchange_name: Optional[str] = None
    wallet_address: Optional[str] = None
    asset: Optional[str] = None
    category: Optional[str] = None
    risk_level: Optional[str] = None
    notes: Optional[str] = None
    str_snippet: Optional[str] = None


class CryptoWatchlistResponse(BaseModel):
    """GET /cases/{id}/crypto."""

    case_id: str
    is_synthetic: bool
    matched_count: int
    matches: List[CryptoWatchlistItem]


# ── Screen 9: Copilot Query (Read-Only) ──────────────────────────────


class CopilotQueryRequest(BaseModel):
    """POST /cases/{id}/copilot — body."""

    query: str


class CopilotQueryResponse(BaseModel):
    """POST /cases/{id}/copilot — response."""

    case_id: str
    query: str
    accepted: bool
    intent: str
    description: str
    parameters: Dict[str, Any] = Field(default_factory=dict)
    rejection_reason: Optional[str] = None
    data: Any = None
    highlight_nodes: List[str] = Field(default_factory=list)
    error: Optional[str] = None


# ── Screen 10: Legal RAG ─────────────────────────────────────────────


class IndexedActInfo(BaseModel):
    """Summary of one indexed statutory document."""

    document: str
    act: str
    chunk_count: int


class DossierCitationRequest(BaseModel):
    """POST /cases/{id}/legal/citations."""

    chunk_id: str
    account_id: Optional[str] = None
    query_used: str = ""
    actor: str = ""


class DossierCitationItem(BaseModel):
    """Officer-selected citation recorded in case dossier and audit hash chain."""

    chunk_id: str
    document: str
    act: str
    section_number: str
    heading: str
    section: str
    source_file: str
    amended_up_to: str
    sha256: str
    account_id: Optional[str] = None
    query_used: str = ""
    added_by: str
    added_at: str
    audit_block_index: int
    audit_block_hash: str


class LegalRagResponse(BaseModel):
    """GET /cases/{id}/legal."""

    case_id: str
    account_id: Optional[str] = None
    query_used: str
    total_chunks_indexed: int
    citations: List[LegalCitation]
    indexed_acts: List[IndexedActInfo] = Field(default_factory=list)
    saved_citations: List[DossierCitationItem] = Field(default_factory=list)


class IngestionErrorOut(BaseModel):
    """Row-level parsing or validation diagnostic from CSV/PDF ingestion."""

    file: str
    line_number: int
    raw_line: str
    reason: str


class ExtractedTransactionOut(BaseModel):
    """Structured transaction extracted from free-text complaint."""

    from_account: str
    to_account: str
    amount: int
    timestamp: str
    channel: str
    confidence: float


class ExtractedComplaintOut(BaseModel):
    """Structured extraction summary from English complaint narrative."""

    complaint_id: str
    victim_accounts: List[str]
    suspect_accounts: List[str]
    phone_numbers: List[str]
    amounts: List[int]
    channels: List[str]
    flagged_for_human: bool
    ambiguity_reasons: List[str]
    extracted_transactions: List[ExtractedTransactionOut]


class CasePresetSummary(BaseModel):
    """Metadata for a built-in or generated investigation test case."""

    preset_id: str
    title: str
    description: str
    typology: str
    source_kind: str
    num_accounts: int
    num_transactions: int
    total_volume: int
    recoverable_amount: int
    share_pct: float
    top_collector: Optional[str] = None
    has_complaint: bool = False
    has_pdf: bool = False


class PresetsListResponse(BaseModel):
    """GET /cases/presets."""

    presets: List[CasePresetSummary]


class ConservationCheckOut(BaseModel):
    """Money-conservation invariant summary exposed at ingestion time."""

    victim_outflow: int
    offramp_inflow: int
    intermediary_balances: int
    discrepancy: int
    conserved: bool


class CustomUploadResponse(BaseModel):
    """Unified response for custom ingestion uploads and preset loads."""

    case_id: str
    case_name: str
    source_summary: str
    num_transactions: int
    num_accounts: int
    recoverable_amount: int
    share_pct: float
    top_collector: Optional[str] = None
    account_types_inferred: bool = False
    parse_errors: List[IngestionErrorOut]
    extracted_complaint: Optional[ExtractedComplaintOut] = None
    duplicates_removed: int = 0
    duplicate_txn_ids: List[str] = Field(default_factory=list)
    unrecognized_accounts: List[str] = Field(default_factory=list)
    invalid_account_types: List[str] = Field(default_factory=list)
    conservation_check: Optional[ConservationCheckOut] = None


class PresetFilesResponse(BaseModel):
    """GET /cases/presets/{preset_id}/files or POST /cases/generate."""

    preset_id: str
    title: str
    typology: str
    accounts_csv: str
    transactions_csv: str
    complaint_text: Optional[str] = None
    statement_pdf_base64: Optional[str] = None
    loaded_case: Optional[CustomUploadResponse] = None


class CustomUploadRequest(BaseModel):
    """POST /cases/upload payload (supports CSV, PDF base64, and complaint text)."""

    case_name: Optional[str] = None
    accounts_csv_text: Optional[str] = None
    transactions_csv_text: Optional[str] = None
    statement_pdf_base64: Optional[str] = None
    complaint_text: Optional[str] = None
    use_ocr: bool = False
    auto_generate_accounts: bool = True


class GenerateCaseRequest(BaseModel):
    """POST /cases/generate payload to synthesize an investigation case."""

    typology: str = "layering"
    seed: int = 2026
    noise_level: str = "medium"
    load_immediately: bool = False
    include_complaint: bool = True


class HoldingAccountShareOut(BaseModel):
    account_id: str
    amount: int


class VictimAttributionOut(BaseModel):
    victim_id: str
    loss: int
    proposed_share: int
    share_pct: float
    loss_recovery_pct: float = 0.0
    label: str = "Proposed share, for investigating officer review"
    holding_accounts: List[HoldingAccountShareOut] = Field(default_factory=list)
    paths: List[List[str]] = Field(default_factory=list)


class AttributionResponse(BaseModel):
    case_id: str
    method: str
    total_victim_loss: int
    total_held: int
    unattributed_amount: int
    masked: bool = False
    evidence_hash: Optional[str] = None
    label: str = "Proposed share, for investigating officer review"
    warnings: List[str] = Field(default_factory=list)
    victims: List[VictimAttributionOut] = Field(default_factory=list)


class AttributionReportRequest(BaseModel):
    method: str = "traced"
    victim_id: Optional[str] = None
    actor: str = "Investigator"


class AttributionReportResponse(BaseModel):
    case_id: str
    method: str
    victim_id: Optional[str] = None
    generated_at: str
    actor: str
    evidence_hash: str
    attribution: AttributionResponse


class ReportSignRequest(BaseModel):
    report_type: str
    actor: str = "Supervisor"
    bank_name: Optional[str] = None
    method: str = "traced"
    victim_id: Optional[str] = None
    account_id: Optional[str] = None


class ReportMetadataResponse(BaseModel):
    report_number: str
    report_type: str
    case_id: str
    filename: str
    generated_at_utc: str
    generated_at_ist: str
    prepared_by: str
    role: str
    masked: bool
    signed: bool
    signed_by: Optional[str] = None
    signed_at_ist: Optional[str] = None
    cert_fingerprint: Optional[str] = None
    evidence_hash: str
    content_hash: str
    pdf_sha256: str
    qr_payload: str
    qr_svg: str


class ReportVerifyResponse(BaseModel):
    signed: bool
    valid: bool
    intact: bool
    trusted: bool
    signer_name: Optional[str] = None
    signer_subject: Optional[str] = None
    cert_fingerprint: Optional[str] = None
    reason: Optional[str] = None
    field_name: Optional[str] = None
    summary: str


class LoginPasswordRequest(BaseModel):
    username: str
    password: str


class LoginPasswordResponse(BaseModel):
    pending_token: str
    requires_enrollment: bool
    expires_in: int


class PendingTokenRequest(BaseModel):
    pending_token: str


class EnrollmentStartResponse(BaseModel):
    qr_data_uri: str
    provisioning_uri: str
    manual_key: str
    username: str
    issuer: str


class TotpVerifyRequest(BaseModel):
    pending_token: str
    code: str


class AuthSessionResponse(BaseModel):
    username: str
    display_name: str
    badge_id: str
    role: str
    expires_at: str
    csrf_token: str


class DispatchTargetBank(BaseModel):
    bank_name: str
    nodal_email: str
    nodal_desk: str
    account_count: int
    approved_count: int
    total_held: int
    account_ids: List[str] = Field(default_factory=list)
    signed_report_number: Optional[str] = None
    signed_pdf_sha256: Optional[str] = None
    ready_to_dispatch: bool


class DispatchOutboxRecord(BaseModel):
    dispatch_id: str
    case_id: str
    bank_name: str
    nodal_desk: str
    recipient_email: str
    from_address: str
    subject: str
    message_id: str
    report_number: str
    pdf_filename: str
    pdf_sha256: str
    eml_filename: str
    eml_sha256: str
    cert_fingerprint: Optional[str] = None
    total_held: int
    approved_accounts: List[str] = Field(default_factory=list)
    dispatched_by: str
    dispatched_at_utc: str
    dispatched_at_ist: str
    delivery_mode: str
    delivery_status: str
    note: Optional[str] = None
    evidence_hash: str


class DispatchOutboxListResponse(BaseModel):
    case_id: str
    smtp_configured: bool
    smtp_host: Optional[str] = None
    smtp_port: Optional[int] = None
    from_address: str
    masked: bool
    targets: List[DispatchTargetBank] = Field(default_factory=list)
    dispatches: List[DispatchOutboxRecord] = Field(default_factory=list)


class DispatchEmlRequest(BaseModel):
    bank_name: str
    recipient_email: Optional[str] = None
    note: str = ""
    actor: str = ""


class DispatchSendRequest(BaseModel):
    bank_name: str
    mode: str = "local_outbox"
    recipient_email: Optional[str] = None
    note: str = ""
    actor: str = ""


# ── Kautilya Nexus (Multi-State Federation) ──────────────────────────


class NexusPresetNodeOut(BaseModel):
    preset_id: str
    title: str
    state_code: str
    state_name: str
    city: str
    fir_ref: str
    num_accounts: int
    num_transactions: int
    recoverable_amount: int


class NexusPresetsResponse(BaseModel):
    nodes: List[NexusPresetNodeOut] = Field(default_factory=list)
    default_selected: List[str] = Field(default_factory=list)


class NexusScanRequest(BaseModel):
    preset_ids: List[str] = Field(default_factory=lambda: ["demo_case", "upi_digital_arrest", "upi_vpa_churn"])
    salt: Optional[str] = None


class NexusStateSummaryOut(BaseModel):
    preset_id: str
    case_id: str
    case_name: str
    state_code: str
    state_name: str
    city: str
    fir_ref: str
    num_accounts: int
    num_transactions: int
    recoverable_amount: int
    total_volume: int


class NexusMatchedAccountOut(BaseModel):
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


class NexusEntityMatchOut(BaseModel):
    match_id: str
    identifier_type: str
    token_hash: str
    token_preview: str
    display_value: str
    states_involved: List[str] = Field(default_factory=list)
    accounts: List[NexusMatchedAccountOut] = Field(default_factory=list)
    combined_inflow: int
    confidence: str


class NexusGraphNodeOut(BaseModel):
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


class NexusGraphEdgeOut(BaseModel):
    id: str
    source: str
    target: str
    edge_kind: str
    amount: int = 0
    channel: str = ""
    identifier_type: Optional[str] = None
    token_preview: Optional[str] = None


class NexusAdvisoryStateCaseOut(BaseModel):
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
    bridge_account_ids: List[str] = Field(default_factory=list)
    linked_peer_states: List[str] = Field(default_factory=list)


class NexusAdvisoryLinkSummaryOut(BaseModel):
    match_id: str
    identifier_type: str
    token_preview: str
    display_value: str
    confidence: str
    states_chain: str
    accounts_chain: List[str] = Field(default_factory=list)
    combined_inflow: int


class NexusJointAdvisoryOut(BaseModel):
    advisory_id: str
    generated_at_utc: str
    generated_at_ist: str
    prepared_by: str
    classification: str
    participating_states: List[str] = Field(default_factory=list)
    summary_headline: str
    total_combined_volume: int = 0
    total_linked_exposure: int = 0
    total_combined_recoverable: int = 0
    linked_state_cases: List[NexusAdvisoryStateCaseOut] = Field(default_factory=list)
    cross_state_links: List[NexusAdvisoryLinkSummaryOut] = Field(default_factory=list)
    key_findings: List[str] = Field(default_factory=list)
    recommended_actions: List[str] = Field(default_factory=list)
    advisory_hash: str
    markdown_text: str


class NexusScanResponse(BaseModel):
    salt_fingerprint: str
    masked: bool
    states_count: int
    shared_entities_count: int
    bridge_accounts_count: int
    total_linked_exposure: int
    total_combined_recoverable: int
    state_nodes: List[NexusStateSummaryOut] = Field(default_factory=list)
    matches: List[NexusEntityMatchOut] = Field(default_factory=list)
    bridge_accounts: List[NexusMatchedAccountOut] = Field(default_factory=list)
    graph_nodes: List[NexusGraphNodeOut] = Field(default_factory=list)
    graph_edges: List[NexusGraphEdgeOut] = Field(default_factory=list)
    advisory: NexusJointAdvisoryOut






