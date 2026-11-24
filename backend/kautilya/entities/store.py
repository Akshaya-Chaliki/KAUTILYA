"""Cross-case memory for tracking entities across multiple investigations.

Identifies reused mule accounts, shared devices, IP subnets, or shell directors
across seemingly unrelated fraud cases.
"""

from __future__ import annotations

from collections import defaultdict
from typing import Any, Dict, List, Optional, Set

from kautilya.ingestion.validator import Account


class EntityMemoryStore:
    """In-memory store recording known accounts and identifiers across cases."""

    def __init__(self) -> None:
        self.cases: Dict[str, List[Account]] = {}
        # Identifier -> {case_id: set(account_ids)}
        self._account_index: Dict[str, Dict[str, Set[str]]] = defaultdict(lambda: defaultdict(set))
        self._device_index: Dict[str, Dict[str, Set[str]]] = defaultdict(lambda: defaultdict(set))
        self._phone_index: Dict[str, Dict[str, Set[str]]] = defaultdict(lambda: defaultdict(set))
        self._ip_index: Dict[str, Dict[str, Set[str]]] = defaultdict(lambda: defaultdict(set))
        self._director_index: Dict[str, Dict[str, Set[str]]] = defaultdict(lambda: defaultdict(set))

    def record_case(self, case_id: str, accounts: List[Account]) -> None:
        """Record and index all accounts belonging to a case."""
        self.cases[case_id] = accounts
        for a in accounts:
            self._account_index[a.account_id][case_id].add(a.account_id)
            if a.device_id:
                self._device_index[a.device_id.strip().lower()][case_id].add(a.account_id)
            if a.phone:
                self._phone_index[a.phone.strip().lower()][case_id].add(a.account_id)
            if a.ip:
                self._ip_index[a.ip.strip().lower()][case_id].add(a.account_id)
            if a.director:
                self._director_index[a.director.strip().lower()][case_id].add(a.account_id)

    def check_cross_case(self, account: Account, current_case_id: str) -> Dict[str, Any]:
        """Check whether an account or any of its identifiers appeared in prior/other cases."""
        matched_cases: Set[str] = set()
        reused_details: Dict[str, List[Dict[str, Any]]] = defaultdict(list)

        # 1. Exact account_id reuse
        acct_cases = self._account_index.get(account.account_id, {})
        for cid, aids in acct_cases.items():
            if cid != current_case_id:
                matched_cases.add(cid)
                reused_details["account_id"].append({"case_id": cid, "accounts": sorted(list(aids))})

        # 2. Device reuse
        if account.device_id:
            dev_cases = self._device_index.get(account.device_id.strip().lower(), {})
            for cid, aids in dev_cases.items():
                if cid != current_case_id:
                    matched_cases.add(cid)
                    reused_details["device_id"].append({"case_id": cid, "accounts": sorted(list(aids))})

        # 3. Phone reuse
        if account.phone:
            ph_cases = self._phone_index.get(account.phone.strip().lower(), {})
            for cid, aids in ph_cases.items():
                if cid != current_case_id:
                    matched_cases.add(cid)
                    reused_details["phone"].append({"case_id": cid, "accounts": sorted(list(aids))})

        # 4. IP reuse
        if account.ip:
            ip_cases = self._ip_index.get(account.ip.strip().lower(), {})
            for cid, aids in ip_cases.items():
                if cid != current_case_id:
                    matched_cases.add(cid)
                    reused_details["ip"].append({"case_id": cid, "accounts": sorted(list(aids))})

        # 5. Director reuse
        if account.director:
            dir_cases = self._director_index.get(account.director.strip().lower(), {})
            for cid, aids in dir_cases.items():
                if cid != current_case_id:
                    matched_cases.add(cid)
                    reused_details["director"].append({"case_id": cid, "accounts": sorted(list(aids))})

        has_match = len(matched_cases) > 0
        sorted_cases = sorted(list(matched_cases))

        reasons: List[str] = []
        for field, details in reused_details.items():
            cids = sorted(list({d["case_id"] for d in details}))
            reasons.append(f"Reused {field} across {len(cids)} case(s): {', '.join(cids)}")

        return {
            "account_id": account.account_id,
            "has_cross_case_match": has_match,
            "matched_cases": sorted_cases,
            "reused_identifiers": dict(reused_details),
            "reason": "; ".join(reasons) if reasons else "No cross-case links found",
        }

    def query_reused_identifiers(self) -> List[Dict[str, Any]]:
        """Return all identifiers that appear in more than one distinct case."""
        results: List[Dict[str, Any]] = []

        indexes = [
            ("device_id", self._device_index),
            ("phone", self._phone_index),
            ("ip", self._ip_index),
            ("director", self._director_index),
            ("account_id", self._account_index),
        ]

        for field_name, index in indexes:
            for val, cases_map in index.items():
                if len(cases_map) > 1:
                    results.append({
                        "field": field_name,
                        "value": val,
                        "num_cases": len(cases_map),
                        "cases": sorted(list(cases_map.keys())),
                    })

        results.sort(key=lambda r: (-r["num_cases"], r["field"], r["value"]))
        return results
