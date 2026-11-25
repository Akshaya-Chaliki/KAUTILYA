"""Narrative drafting interface.

Defines the Drafter protocol and two implementations:
  - TemplateDrafter: deterministic Jinja-style string formatting (current behaviour)
  - OllamaDrafter: stub that raises NotConfigured (for Dec 18)

Includes an OutputValidator that rejects any numeric token outside an
explicit allowed set, preventing LLM hallucinated numbers from reaching outputs.
"""

from __future__ import annotations

import re
from abc import ABC, abstractmethod
from dataclasses import dataclass, field
from typing import Any, Dict, List, Optional, Set


class NotConfigured(Exception):
    """Raised when an LLM backend is not available or configured."""
    pass


class NumericViolation(Exception):
    """Raised when a draft contains a number not in the allowed set."""
    def __init__(self, offending_numbers: List[str], allowed: Set[str]):
        self.offending = offending_numbers
        self.allowed = allowed
        super().__init__(
            f"Draft contains numbers not in allowed set: {offending_numbers}. "
            f"Allowed: {sorted(allowed)}"
        )


# ── Output validator ─────────────────────────────────────────────────

# Pattern matching numbers: integers, decimals, amounts with commas
_NUMBER_RE = re.compile(r'\b\d[\d,]*\.?\d*\b')


def validate_output(text: str, allowed_numbers: Set[str]) -> Optional[NumericViolation]:
    """Check that all numeric tokens in text are in the allowed set.

    Args:
        text: The drafted output text.
        allowed_numbers: Set of string representations of numbers that are
                        permitted (from database / deterministic computation).

    Returns:
        None if valid; NumericViolation if any number is not allowed.
    """
    found_numbers = _NUMBER_RE.findall(text)
    offending = []
    for num_str in found_numbers:
        # Normalise: strip commas for comparison
        normalised = num_str.replace(",", "")
        if normalised not in allowed_numbers and num_str not in allowed_numbers:
            offending.append(num_str)

    if offending:
        return NumericViolation(offending, allowed_numbers)
    return None


# ── Drafter interface ────────────────────────────────────────────────

class Drafter(ABC):
    """Abstract base for narrative drafting backends."""

    @abstractmethod
    def draft(
        self,
        template_name: str,
        context: Dict[str, Any],
        allowed_numbers: Set[str],
    ) -> str:
        """Generate a narrative draft.

        Args:
            template_name: Which template to use (e.g., "freeze_notice", "str_report").
            context: Key-value pairs injected into the template. All numbers
                     must come from this context (database values).
            allowed_numbers: Set of number strings that are permitted in output.

        Returns:
            The drafted text.

        Raises:
            NumericViolation: If the output contains numbers outside allowed_numbers.
        """
        ...


# ── Template drafter (deterministic, no LLM) ────────────────────────

_TEMPLATES: Dict[str, str] = {
    "freeze_notice": (
        "URGENT: Freeze Notice under Section {section} {act}\n"
        "Case Reference: {case_id}\n"
        "Account: {account_id}\n"
        "Bank: {bank_name}\n"
        "Amount to be frozen: Rs {amount}\n"
        "Risk Score: {risk_score}\n"
        "Reason: {reason}\n"
        "This notice is issued based on investigation findings. "
        "The account holder may represent before the Adjudicating Authority."
    ),
    "str_report": (
        "SUSPICIOUS TRANSACTION REPORT (STR)\n"
        "Filed by: {filing_entity}\n"
        "Case: {case_id}\n"
        "Subject Account: {account_id}\n"
        "Transaction Amount: Rs {amount}\n"
        "Suspicion Grounds: {grounds}\n"
        "Summary: {summary}"
    ),
    "case_summary": (
        "INVESTIGATION SUMMARY — Case {case_id}\n"
        "Total victim loss: Rs {victim_loss}\n"
        "Recoverable amount: Rs {recoverable}\n"
        "Recovery share: {recovery_share}\n"
        "Top collector node: {top_collector}\n"
        "Accounts flagged: {flagged_count}\n"
        "Freeze recommendations: {freeze_count}\n"
        "{additional_notes}"
    ),
}


class TemplateDrafter(Drafter):
    """Deterministic template-based drafter. No LLM involved."""

    def draft(
        self,
        template_name: str,
        context: Dict[str, Any],
        allowed_numbers: Set[str],
    ) -> str:
        template = _TEMPLATES.get(template_name)
        if template is None:
            raise ValueError(f"Unknown template: {template_name}. "
                           f"Available: {list(_TEMPLATES.keys())}")

        # Format template with context
        try:
            text = template.format(**context)
        except KeyError as e:
            raise ValueError(f"Missing template variable: {e}")

        # Validate output
        violation = validate_output(text, allowed_numbers)
        if violation is not None:
            raise violation

        return text


# ── Ollama drafter (stub) ────────────────────────────────────────────

class OllamaDrafter(Drafter):
    """Stub for local Ollama LLM drafting. Raises NotConfigured.

    Scheduled for Dec 18 release with Mistral-7B integration.
    The LLM will ONLY draft narrative text; all numbers will be
    injected from verified database records via the template context.
    """

    def __init__(self, host: str = "http://localhost:11434", model: str = "mistral") -> None:
        self.host = host
        self.model = model

    def draft(
        self,
        template_name: str,
        context: Dict[str, Any],
        allowed_numbers: Set[str],
    ) -> str:
        raise NotConfigured(
            f"OllamaDrafter is not configured. Local LLM inference at "
            f"{self.host} with model '{self.model}' is scheduled for the "
            f"Dec 18 release. Use TemplateDrafter for deterministic output."
        )
