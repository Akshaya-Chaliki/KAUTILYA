"""Legal RAG: TF-IDF retrieval over Indian statute and regulatory texts.

Chunks source texts by section markers, indexes with scikit-learn TF-IDF,
and returns top-k results with citations (document, section, chunk id,
act, section_number, heading, source_file, amended_up_to, sha256, matched_terms).
If no chunk scores above the threshold, returns an empty list — the
LegalAgent must NOT make claims without supporting text.
"""

from __future__ import annotations

import hashlib
import re
from dataclasses import dataclass
from pathlib import Path
from typing import Dict, List, Optional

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
    "pmla_2002": "Prevention of Money Laundering Act, 2002",
    "bns_2023": "Bharatiya Nyaya Sanhita, 2023",
    "bnss_2023": "Bharatiya Nagarik Suraksha Sanhita, 2023",
    "it_act_2000": "Information Technology Act, 2000",
    "fiu_ind_guidance": "FIU-IND Reporting Guidelines",
}


def _parse_file_metadata(text: str, doc_name: str) -> tuple[str, str]:
    """Extract act title and 'as amended up to' / gazette date from header lines."""
    lines = [ln.strip() for ln in text.splitlines()[:8] if ln.strip()]
    act = _ACT_TITLES.get(doc_name, lines[0].title() if lines else doc_name)
    amended_up_to = ""
    for ln in lines:
        if ln.startswith("[") and ln.endswith("]"):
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


@dataclass
class LegalChunk:
    """A single retrievable chunk of legal text."""

    chunk_id: str
    document: str       # filename without extension
    section: str        # section heading / title
    text: str           # full chunk body (without repeated heading)
    start_line: int = 0
    act: str = ""
    section_number: str = ""
    heading: str = ""
    source_file: str = ""
    amended_up_to: str = ""
    sha256: str = ""


@dataclass
class RetrievalResult:
    """A ranked retrieval hit."""

    chunk: LegalChunk
    score: float
    rank: int
    matched_terms: List[str]


class LegalRAG:
    """TF-IDF based legal text retrieval engine.

    Workflow:
        1. load_texts() — read .txt files from data/legal/
        2. build_index() — chunk and index with TF-IDF
        3. query() — return top-k chunks above threshold
    """

    def __init__(self, legal_dir: Optional[Path] = None) -> None:
        self.legal_dir = legal_dir or LEGAL_DIR
        self.chunks: List[LegalChunk] = []
        self._vectorizer: Optional[TfidfVectorizer] = None
        self._tfidf_matrix = None

    def load_texts(self) -> int:
        """Load and chunk all .txt files in legal_dir. Returns chunk count."""
        self.chunks = []
        if not self.legal_dir.exists():
            return 0

        for txt_path in sorted(self.legal_dir.glob("*.txt")):
            doc_name = txt_path.stem
            text = txt_path.read_text(encoding="utf-8")
            doc_chunks = self._chunk_by_section(text, doc_name, txt_path.name)
            self.chunks.extend(doc_chunks)

        return len(self.chunks)

    def _chunk_by_section(
        self, text: str, doc_name: str, source_file: str = ""
    ) -> List[LegalChunk]:
        """Split text into chunks at section boundaries without repeating headings."""
        lines = text.split("\n")
        act, amended_up_to = _parse_file_metadata(text, doc_name)
        src_name = source_file or f"{doc_name}.txt"
        chunks: List[LegalChunk] = []
        current_section = "PREAMBLE"
        current_lines: List[str] = []
        current_start = 0

        def _flush(section_hdr: str, body_lines: List[str], start_ln: int) -> None:
            if section_hdr == "PREAMBLE" or section_hdr.upper().startswith("CHAPTER "):
                return
            body = "\n".join(body_lines).strip()
            if not body or len(body) <= 20:
                return
            sec_num, heading = _parse_section_parts(section_hdr)
            chunk_id = f"{doc_name}::{section_hdr}::{start_ln}"
            digest = hashlib.sha256(body.encode("utf-8")).hexdigest()
            chunks.append(
                LegalChunk(
                    chunk_id=chunk_id,
                    document=doc_name,
                    section=section_hdr,
                    text=body,
                    start_line=start_ln,
                    act=act,
                    section_number=sec_num,
                    heading=heading,
                    source_file=src_name,
                    amended_up_to=amended_up_to,
                    sha256=digest,
                )
            )

        for i, line in enumerate(lines):
            stripped = line.strip()
            if _SECTION_RE.match(stripped):
                if current_lines:
                    _flush(current_section, current_lines, current_start)
                current_section = stripped
                current_lines = []
                current_start = i
            else:
                current_lines.append(line)

        if current_lines:
            _flush(current_section, current_lines, current_start)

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
    ) -> List[RetrievalResult]:
        """Retrieve top-k legal chunks matching the query."""
        if self._vectorizer is None or self._tfidf_matrix is None:
            raise ValueError("Index not built. Call build_index() first.")

        query_vec = self._vectorizer.transform([query_text])
        similarities = cosine_similarity(query_vec, self._tfidf_matrix).flatten()

        above_threshold = np.where(similarities >= threshold)[0]
        if len(above_threshold) == 0:
            return []

        sorted_indices = above_threshold[np.argsort(-similarities[above_threshold])]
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
    ) -> List[Dict]:
        """Return query results as plain dicts with full citation metadata."""
        results = self.query(query_text, top_k=top_k, threshold=threshold)
        return [
            {
                "rank": r.rank,
                "document": r.chunk.document,
                "section": r.chunk.section,
                "chunk_id": r.chunk.chunk_id,
                "score": round(r.score, 4),
                "text": r.chunk.text,
                "act": r.chunk.act,
                "section_number": r.chunk.section_number,
                "heading": r.chunk.heading,
                "source_file": r.chunk.source_file,
                "amended_up_to": r.chunk.amended_up_to,
                "sha256": r.chunk.sha256,
                "matched_terms": r.matched_terms,
            }
            for r in results
        ]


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
