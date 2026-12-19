"""Legal RAG: TF-IDF retrieval over Indian statute and regulatory texts.

Chunks source texts by section markers, indexes with scikit-learn TF-IDF,
and returns top-k results with full provenance citations (document, section,
chunk id, act, section_number, heading, source_file, amended_up_to, sha256,
source_url, publication_date, locator, original_document_sha256,
extraction_version, content_type, is_verbatim, summary, reviewer_status,
verified_for_drafting, verification_warning, matched_terms).

If no chunk scores above the threshold, returns an empty list — the
LegalAgent must NOT make claims without supporting text. Unverified files
(missing from manifest.json or marked reviewer_status='unverified') are
flagged clearly and excluded from authoritative drafting via verified_only=True.
"""

from __future__ import annotations

import hashlib
import json
import re
from dataclasses import dataclass
from pathlib import Path
from typing import Any, Dict, List, Optional

import numpy as np
from sklearn.feature_extraction.text import TfidfVectorizer
from sklearn.metrics.pairwise import cosine_similarity

from kautilya.config import DATA_DIR

LEGAL_DIR: Path = DATA_DIR / "legal"

# Section boundary patterns for chunking
_SECTION_RE = re.compile(
    r"^(Section\s+\d+[A-Za-z]?\..*|CHAPTER\s+[IVXLCDM]+.*|\d+\.\s+[A-Z].*)",
    re.MULTILINE,
)
_SECTION_PARSE_RE = re.compile(
    r"^(?:Section\s+(\d+[A-Za-z]?)\.\s*(.+)|(\d+)\.\s+([A-Z].+))$"
)

_ACT_TITLES: Dict[str, str] = {
    "pmla_2002": "Prevention of Money-Laundering Act, 2002",
    "bns_2023": "Bharatiya Nyaya Sanhita, 2023",
    "bnss_2023": "Bharatiya Nagarik Suraksha Sanhita, 2023",
    "it_act_2000": "Information Technology Act, 2000",
    "fiu_ind_guidance": "FIU-IND Reporting Guidelines",
}

_VERIFIED_STATUSES = frozenset({"verified_index", "verified_verbatim"})


def _parse_file_metadata(text: str, doc_name: str) -> tuple[str, str]:
    """Extract act title and 'as amended up to' / gazette date from header lines."""
    lines = [ln.strip() for ln in text.splitlines()[:8] if ln.strip()]
    act = _ACT_TITLES.get(doc_name, lines[0].title() if lines else doc_name)
    amended_up_to = ""
    for ln in lines:
        if ln.startswith("[") and ln.endswith("]") and not ln.lower().startswith("[content-type:"):
            amended_up_to = ln[1:-1].strip()
            break
    if not amended_up_to:
        amended_up_to = "As on file"
    return act, amended_up_to


def _parse_section_parts(header: str) -> tuple[str, str]:
    """Split a section header into (section_number, heading) without repetition."""
    m = _SECTION_PARSE_RE.match(header.strip())
    if m:
        if m.group(1):
            return m.group(1), m.group(2).rstrip(".")
        if m.group(3):
            return m.group(3), m.group(4).rstrip(".")
    return "", header.strip()


def _load_manifest(legal_dir: Path) -> Dict[str, Dict[str, Any]]:
    """Load optional data/legal/manifest.json keyed by document stem."""
    manifest_path = legal_dir / "manifest.json"
    if not manifest_path.exists():
        return {}
    try:
        raw = json.loads(manifest_path.read_text(encoding="utf-8"))
        docs = raw.get("documents", {})
        return docs if isinstance(docs, dict) else {}
    except (OSError, ValueError):
        return {}


@dataclass
class LegalChunk:
    """A single retrievable chunk of legal text with provenance metadata."""

    chunk_id: str
    document: str                   # filename without extension
    section: str                    # section heading / title
    text: str                       # chunk body (without repeated heading)
    start_line: int = 0
    end_line: int = 0
    act: str = ""
    section_number: str = ""
    heading: str = ""
    source_file: str = ""
    amended_up_to: str = ""
    sha256: str = ""
    source_url: str = ""
    publication_date: str = ""
    locator: str = ""
    original_document_sha256: str = ""
    extraction_version: str = ""
    content_type: str = "unverified_text"  # 'verbatim_extract' | 'reference_summary' | 'unverified_text'
    is_verbatim: bool = False
    summary: str = ""               # separate plain-language summary, distinct from text
    reviewer_status: str = "unverified"    # 'verified_verbatim' | 'verified_index' | 'unverified'
    verified_for_drafting: bool = False
    verification_warning: str = ""


@dataclass
class RetrievalResult:
    """A ranked retrieval hit."""

    chunk: LegalChunk
    score: float
    rank: int
    matched_terms: List[str]


class LegalRAG:
    """TF-IDF based legal text retrieval engine with source provenance tracking.

    Workflow:
        1. load_texts() — read .txt files and manifest.json from data/legal/
        2. build_index() — chunk and index with TF-IDF
        3. query() / query_for_drafting() — return top-k chunks above threshold
    """

    def __init__(self, legal_dir: Optional[Path] = None) -> None:
        self.legal_dir = legal_dir or LEGAL_DIR
        self.chunks: List[LegalChunk] = []
        self._manifest: Dict[str, Dict[str, Any]] = {}
        self._vectorizer: Optional[TfidfVectorizer] = None
        self._tfidf_matrix = None

    def load_texts(self) -> int:
        """Load and chunk all .txt files in legal_dir. Returns chunk count."""
        self.chunks = []
        if not self.legal_dir.exists():
            return 0

        self._manifest = _load_manifest(self.legal_dir)

        for txt_path in sorted(self.legal_dir.glob("*.txt")):
            doc_name = txt_path.stem
            raw_bytes = txt_path.read_bytes()
            file_sha256 = hashlib.sha256(raw_bytes).hexdigest()
            text = raw_bytes.decode("utf-8")
            doc_meta = self._manifest.get(doc_name, {})
            doc_chunks = self._chunk_by_section(
                text, doc_name, txt_path.name, file_sha256=file_sha256, doc_meta=doc_meta
            )
            self.chunks.extend(doc_chunks)

        return len(self.chunks)

    def _chunk_by_section(
        self,
        text: str,
        doc_name: str,
        source_file: str = "",
        file_sha256: str = "",
        doc_meta: Optional[Dict[str, Any]] = None,
    ) -> List[LegalChunk]:
        """Split text into chunks at section boundaries without repeating headings."""
        lines = text.split("\n")
        parsed_act, parsed_amended = _parse_file_metadata(text, doc_name)
        meta = doc_meta or {}
        act = str(meta.get("act") or parsed_act)
        amended_up_to = str(meta.get("amended_up_to") or parsed_amended)
        src_name = str(meta.get("source_file") or source_file or f"{doc_name}.txt")
        source_url = str(meta.get("source_url") or "")
        publication_date = str(meta.get("publication_date") or "")
        extraction_version = str(meta.get("extraction_version") or "unversioned")
        content_type = str(meta.get("content_type") or "unverified_text")
        is_verbatim = bool(meta.get("is_verbatim", False))
        reviewer_status = str(meta.get("reviewer_status") or "unverified")
        verified_for_drafting = reviewer_status in _VERIFIED_STATUSES
        section_summaries = meta.get("section_summaries") or {}
        orig_sha = file_sha256 or hashlib.sha256(text.encode("utf-8")).hexdigest()

        if not verified_for_drafting:
            warning = (
                "Unverified source — excluded from authoritative drafting until reviewed "
                "against the official publication."
            )
        elif not is_verbatim:
            warning = (
                "Reference extract audited against official section index — not a full "
                "verbatim Gazette reprint. Verify exact wording before filing."
            )
        else:
            warning = ""

        chunks: List[LegalChunk] = []
        current_section = "PREAMBLE"
        current_lines: List[str] = []
        current_start = 0

        def _flush(section_hdr: str, body_lines: List[str], start_ln: int, end_ln: int) -> None:
            if section_hdr == "PREAMBLE" or section_hdr.upper().startswith("CHAPTER "):
                return
            body = "\n".join(body_lines).strip()
            if not body or len(body) <= 20:
                return
            sec_num, heading = _parse_section_parts(section_hdr)
            chunk_id = f"{doc_name}::{section_hdr}::{start_ln}"
            digest = hashlib.sha256(body.encode("utf-8")).hexdigest()
            sec_label = f" (Section {sec_num})" if sec_num else ""
            locator = f"{src_name}#L{start_ln + 1}-L{end_ln}{sec_label}"
            summary = str(section_summaries.get(sec_num, "")) if isinstance(section_summaries, dict) else ""

            chunks.append(
                LegalChunk(
                    chunk_id=chunk_id,
                    document=doc_name,
                    section=section_hdr,
                    text=body,
                    start_line=start_ln,
                    end_line=end_ln,
                    act=act,
                    section_number=sec_num,
                    heading=heading,
                    source_file=src_name,
                    amended_up_to=amended_up_to,
                    sha256=digest,
                    source_url=source_url,
                    publication_date=publication_date,
                    locator=locator,
                    original_document_sha256=orig_sha,
                    extraction_version=extraction_version,
                    content_type=content_type,
                    is_verbatim=is_verbatim,
                    summary=summary,
                    reviewer_status=reviewer_status,
                    verified_for_drafting=verified_for_drafting,
                    verification_warning=warning,
                )
            )

        for i, line in enumerate(lines):
            stripped = line.strip()
            if _SECTION_RE.match(stripped):
                if current_lines:
                    _flush(current_section, current_lines, current_start, i)
                current_section = stripped
                current_lines = []
                current_start = i
            else:
                current_lines.append(line)

        if current_lines:
            _flush(current_section, current_lines, current_start, len(lines))

        return chunks

    def build_index(self) -> None:
        """Build TF-IDF index over loaded chunks."""
        if not self.chunks:
            raise ValueError("No chunks loaded. Call load_texts() first.")

        corpus = [f"{c.heading} {c.text}" for c in self.chunks]
        self._vectorizer = TfidfVectorizer(
            stop_words="english",
            max_features=10000,
            ngram_range=(1, 2),
            sublinear_tf=True,
        )
        self._tfidf_matrix = self._vectorizer.fit_transform(corpus)

    def _extract_matched_terms(self, query_text: str, chunk: LegalChunk) -> List[str]:
        """Return query tokens that actually appear in the chunk heading or body."""
        if self._vectorizer is None:
            return []
        analyzer = self._vectorizer.build_analyzer()
        q_tokens = analyzer(query_text)
        c_tokens = set(analyzer(f"{chunk.heading} {chunk.text}"))
        seen: set[str] = set()
        matched: List[str] = []
        for tok in q_tokens:
            if " " in tok:
                continue
            if tok in c_tokens and tok not in seen:
                seen.add(tok)
                matched.append(tok)
        return matched[:8]

    def query(
        self,
        query_text: str,
        top_k: int = 5,
        threshold: float = 0.1,
        verified_only: bool = False,
    ) -> List[RetrievalResult]:
        """Retrieve top-k legal chunks matching the query.

        Set verified_only=True to exclude unverified sources from authoritative drafting.
        """
        if self._vectorizer is None or self._tfidf_matrix is None:
            raise ValueError("Index not built. Call build_index() first.")

        query_vec = self._vectorizer.transform([query_text])
        similarities = cosine_similarity(query_vec, self._tfidf_matrix).flatten()

        above_threshold = np.where(similarities >= threshold)[0]
        if len(above_threshold) == 0:
            return []

        sorted_indices = above_threshold[np.argsort(-similarities[above_threshold])]
        if verified_only:
            sorted_indices = [
                idx for idx in sorted_indices if self.chunks[idx].verified_for_drafting
            ]

        top_indices = sorted_indices[:top_k]

        results: List[RetrievalResult] = []
        for rank, idx in enumerate(top_indices):
            chunk = self.chunks[idx]
            results.append(
                RetrievalResult(
                    chunk=chunk,
                    score=float(similarities[idx]),
                    rank=rank + 1,
                    matched_terms=self._extract_matched_terms(query_text, chunk),
                )
            )

        return results

    def query_with_citations(
        self,
        query_text: str,
        top_k: int = 5,
        threshold: float = 0.1,
        verified_only: bool = False,
    ) -> List[Dict[str, Any]]:
        """Return query results as plain dicts with full citation and provenance metadata."""
        results = self.query(
            query_text, top_k=top_k, threshold=threshold, verified_only=verified_only
        )
        return [
            {
                "rank": r.rank,
                "document": r.chunk.document,
                "section": r.chunk.section,
                "chunk_id": r.chunk.chunk_id,
                "score": round(r.score, 4),
                "text": r.chunk.text,
                "summary": r.chunk.summary,
                "act": r.chunk.act,
                "section_number": r.chunk.section_number,
                "heading": r.chunk.heading,
                "source_file": r.chunk.source_file,
                "source_url": r.chunk.source_url,
                "publication_date": r.chunk.publication_date,
                "locator": r.chunk.locator,
                "amended_up_to": r.chunk.amended_up_to,
                "sha256": r.chunk.sha256,
                "original_document_sha256": r.chunk.original_document_sha256,
                "extraction_version": r.chunk.extraction_version,
                "content_type": r.chunk.content_type,
                "is_verbatim": r.chunk.is_verbatim,
                "reviewer_status": r.chunk.reviewer_status,
                "verified_for_drafting": r.chunk.verified_for_drafting,
                "verification_warning": r.chunk.verification_warning,
                "matched_terms": r.matched_terms,
            }
            for r in results
        ]

    def query_for_drafting(
        self,
        query_text: str,
        top_k: int = 5,
        threshold: float = 0.1,
    ) -> List[Dict[str, Any]]:
        """Retrieve only reviewer-verified citations suitable for drafting notices."""
        return self.query_with_citations(
            query_text, top_k=top_k, threshold=threshold, verified_only=True
        )


# Module-level singleton
_rag_instance: Optional[LegalRAG] = None


def get_legal_rag(legal_dir: Optional[Path] = None) -> LegalRAG:
    """Get or create a module-level LegalRAG instance."""
    global _rag_instance
    if _rag_instance is None or (legal_dir is not None and legal_dir != _rag_instance.legal_dir):
        _rag_instance = LegalRAG(legal_dir)
        count = _rag_instance.load_texts()
        if count > 0:
            _rag_instance.build_index()
    return _rag_instance
