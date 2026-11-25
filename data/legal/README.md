# Kautilya Legal Source Texts

This directory contains authoritative Indian statute and regulatory guidance
texts used by the Legal RAG (Retrieval-Augmented Generation) system.

## Source Placement

Place plain-text (.txt) files here with the following naming convention:

- `pmla_2002.txt` — Prevention of Money Laundering Act, 2002
- `bns_2023.txt` — Bharatiya Nyaya Sanhita, 2023 (replaces IPC)
- `bnss_2023.txt` — Bharatiya Nagarik Suraksha Sanhita, 2023 (replaces CrPC)
- `it_act_2000.txt` — Information Technology Act, 2000
- `fiu_ind_guidance.txt` — FIU-IND reporting guidelines
- `rbi_master_directions.txt` — RBI Master Directions on KYC/AML

## Important

- **Do NOT invent statute text.** Only place actual gazette/official texts.
- Each file is chunked by section markers (e.g., "Section 3.", "Chapter IV").
- The RAG system indexes chunks with TF-IDF and returns top-k with citations.
- If no chunk scores above the retrieval threshold, the system makes no claim.
