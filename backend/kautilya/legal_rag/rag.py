"""Legal RAG: TF-IDF retrieval over Indian statute and regulatory texts.

Chunks source texts by section markers, indexes with scikit-learn TF-IDF,
and returns top-k results with citations (document, section, chunk id).
If no chunk scores above the threshold, returns an empty list — the
LegalAgent must NOT make claims without supporting text.
"""

from __future__ import annotations

import re
from dataclasses import dataclass, field
from pathlib import Path
from typing import Dict, List, Optional, Tuple

import numpy as np
from sklearn.feature_extraction.text import TfidfVectorizer
from sklearn.metrics.pairwise import cosine_similarity

from kautilya.config import DATA_DIR

LEGAL_DIR: Path = DATA_DIR / "legal"

# Section boundary patterns for chunking
_SECTION_RE = re.compile(
    r"^(Section\s+\d+[A-Za-z]?\..*|CHAPTER\s+[IVXLCDM]+.*|\d+\.\s+[A-Z])",
    re.MULTILINE,
)


@dataclass
class LegalChunk:
    """A single retrievable chunk of legal text."""

    chunk_id: str
    document: str       # filename without extension
    section: str        # section heading / title
    text: str           # full chunk text
    start_line: int = 0


@dataclass
class RetrievalResult:
    """A ranked retrieval hit."""

    chunk: LegalChunk
    score: float
    rank: int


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
            doc_chunks = self._chunk_by_section(text, doc_name)
            self.chunks.extend(doc_chunks)

        return len(self.chunks)

    def _chunk_by_section(self, text: str, doc_name: str) -> List[LegalChunk]:
        """Split text into chunks at section boundaries."""
        lines = text.split("\n")
        chunks: List[LegalChunk] = []
        current_section = "PREAMBLE"
        current_lines: List[str] = []
        current_start = 0

        for i, line in enumerate(lines):
            if _SECTION_RE.match(line.strip()) and current_lines:
                # Save current chunk
                chunk_text = "\n".join(current_lines).strip()
                if chunk_text and len(chunk_text) > 20:
                    chunk_id = f"{doc_name}::{current_section}::{current_start}"
                    chunks.append(LegalChunk(
                        chunk_id=chunk_id,
                        document=doc_name,
                        section=current_section,
                        text=chunk_text,
                        start_line=current_start,
                    ))
                current_section = line.strip()
                current_lines = [line]
                current_start = i
            else:
                current_lines.append(line)

        # Final chunk
        if current_lines:
            chunk_text = "\n".join(current_lines).strip()
            if chunk_text and len(chunk_text) > 20:
                chunk_id = f"{doc_name}::{current_section}::{current_start}"
                chunks.append(LegalChunk(
                    chunk_id=chunk_id,
                    document=doc_name,
                    section=current_section,
                    text=chunk_text,
                    start_line=current_start,
                ))

        return chunks

    def build_index(self) -> None:
        """Build TF-IDF index over loaded chunks."""
        if not self.chunks:
            raise ValueError("No chunks loaded. Call load_texts() first.")

        corpus = [c.text for c in self.chunks]
        self._vectorizer = TfidfVectorizer(
            stop_words="english",
            max_features=10000,
            ngram_range=(1, 2),
            sublinear_tf=True,
        )
        self._tfidf_matrix = self._vectorizer.fit_transform(corpus)

    def query(
        self,
        query_text: str,
        top_k: int = 5,
        threshold: float = 0.1,
    ) -> List[RetrievalResult]:
        """Retrieve top-k legal chunks matching the query.

        Args:
            query_text: Natural language query.
            top_k: Maximum number of results.
            threshold: Minimum cosine similarity score. If no chunk meets
                       this threshold, returns an empty list.

        Returns:
            List of RetrievalResult sorted by descending score.
        """
        if self._vectorizer is None or self._tfidf_matrix is None:
            raise ValueError("Index not built. Call build_index() first.")

        query_vec = self._vectorizer.transform([query_text])
        similarities = cosine_similarity(query_vec, self._tfidf_matrix).flatten()

        # Get top-k indices above threshold
        above_threshold = np.where(similarities >= threshold)[0]
        if len(above_threshold) == 0:
            return []

        # Sort by score descending
        sorted_indices = above_threshold[np.argsort(-similarities[above_threshold])]
        top_indices = sorted_indices[:top_k]

        results = []
        for rank, idx in enumerate(top_indices):
            results.append(RetrievalResult(
                chunk=self.chunks[idx],
                score=float(similarities[idx]),
                rank=rank + 1,
            ))

        return results

    def query_with_citations(
        self,
        query_text: str,
        top_k: int = 5,
        threshold: float = 0.1,
    ) -> List[Dict]:
        """Return query results as plain dicts with citation info."""
        results = self.query(query_text, top_k=top_k, threshold=threshold)
        return [
            {
                "rank": r.rank,
                "document": r.chunk.document,
                "section": r.chunk.section,
                "chunk_id": r.chunk.chunk_id,
                "score": round(r.score, 4),
                "text": r.chunk.text[:500],  # truncate for display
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
