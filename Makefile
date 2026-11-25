# Kautilya — Project Automation Makefile

.PHONY: setup data train api frontend dashboard test eval demo

setup:
	cd backend && pip install -r requirements.txt
	cd frontend && npm install

data:
	cd backend && python -m kautilya.datagen.generator --seed 42 --accounts 2000

train:
	cd backend && python scripts/train_models.py

api:
	cd backend && uvicorn kautilya.api.main:app --reload --port 8000

frontend:
	cd frontend && npm run dev

dashboard:
	cd streamlit_fallback && streamlit run app.py

test:
	cd backend && pytest tests/ -v

eval:
	cd backend && python -m evaluation.evaluate

demo:
	cd backend && python -m kautilya.datagen.generator --seed 42 --accounts 2000
	cd backend && python scripts/train_models.py
	cd backend && python -m evaluation.evaluate
	cd backend && python scripts/generate_sample_pdfs.py
	cd backend && pytest tests/ -v
	cd streamlit_fallback && streamlit run app.py
