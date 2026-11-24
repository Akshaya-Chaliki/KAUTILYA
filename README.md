# Kautilya

> **Follow the money. Explain every step.**

AI-powered financial-crime investigation platform — synthetic data generation, ML risk scoring with explainability, money-flow graph analysis, and human-in-the-loop freeze-list management.

---

## Status

🚧 **Project scaffolding complete — no logic implemented yet.**

---

## Setup & Run

### Prerequisites

- Python 3.11+
- Node.js 20+ and npm
- [Ollama](https://ollama.com) running locally (for LLM drafting features)

### 1. Clone & configure

```bash
git clone <repo-url> && cd Kautilya
cp .env.example .env          # edit if needed
```

### 2. Backend (FastAPI)

```bash
cd backend
python -m venv venv
source venv/bin/activate      # Windows: venv\Scripts\activate
pip install -r requirements.txt
cd ..
uvicorn kautilya.api.main:app --reload --port 8000
```

The API will be available at `http://localhost:8000`.

### 3. Frontend (React + Vite)

```bash
cd frontend
npm install
npm run dev
```

Open `http://localhost:5173` in your browser.

### 4. Streamlit fallback (if React is not ready)

```bash
cd streamlit_fallback
pip install -r requirements.txt
streamlit run app.py
```

### 5. Docker (optional)

```bash
docker compose up --build
```

### 6. Run tests

```bash
cd backend && pytest tests/
```

### 7. Generate synthetic data

```bash
python -m kautilya.datagen.generator
```

### 8. Evaluate models

```bash
cd backend && python -m evaluation.evaluate
```

---

## Not Built Yet

- [ ] Synthetic data generator with ground-truth labels
- [ ] CSV / PDF ingestion and LLM field extraction
- [ ] Behavioural feature engineering (pass-through ratio, dwell time, etc.)
- [ ] Rule-based + ML risk scoring (Logistic, XGBoost, Isolation Forest)
- [ ] SHAP explanations per account
- [ ] Money-flow graph (NetworkX) — PageRank, betweenness, communities, cycles
- [ ] Freeze-list prioritisation (balance × risk) and what-if simulator
- [ ] LLM alert/STR drafting via Ollama (numbers from DB, never from LLM)
- [ ] FastAPI endpoints for cases, alerts, graph, freeze
- [ ] React dashboard — case list, investigation screen, Cytoscape.js graph
- [ ] Human approval gate for freeze actions
- [ ] Model evaluation pipeline (precision, recall, F1, FPR)
- [ ] SHA-256 evidence hash chain *(stretch)*
- [ ] PMLA / BNS / IT Act legal RAG *(stretch)*
- [ ] "Ask Kautilya" read-only copilot *(stretch)*
- [ ] Multi-agent orchestration *(planned)*

---

## License

MIT — see [LICENSE](./LICENSE).
