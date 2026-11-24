# Kautilya — project automation

.PHONY: setup data train api frontend dashboard test eval

setup:
	cd backend && pip install -r requirements.txt
	cd frontend && npm install

data:
	python -m kautilya.datagen.generator

train:
	python -m kautilya.scoring.ml_models

api:
	uvicorn kautilya.api.main:app --reload --port 8000

frontend:
	cd frontend && npm run dev

dashboard:
	cd streamlit_fallback && streamlit run app.py

test:
	cd backend && pytest tests/

eval:
	cd backend && python -m evaluation.evaluate
