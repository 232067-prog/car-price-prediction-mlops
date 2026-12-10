# Used Car Price Predictor and Deal Analyzer

Full-stack machine learning web application for predicting used vehicle market prices and evaluating seller asking prices (Good Deal, Fair Price, or Overpriced) using the Craigslist Used Vehicles dataset.

## Architecture

- `backend/`: Flask REST API (`app.py`), model training pipeline (`train.py`), unit tests (`tests/test_api.py`), `Dockerfile`, and trained artifacts in `backend/model/`.
- `frontend/`: Responsive static web UI (`index.html`, `style.css`, `script.js`) using DM Sans, Nginx reverse-proxy configuration (`nginx.conf`), and `Dockerfile`.
- `docker-compose.yml`: Orchestrates `backend` (port `5000`) and `frontend` (port `8080`).
- `.github/workflows/`:
  - `docker-build.yml`: Runs `pytest` and builds both Docker images on push/PR.
  - `deploy-pages.yml`: Deploys `frontend/` to GitHub Pages.
- `paper/research_paper.md`: Publishable research paper documenting methodology, feature engineering, 5-model benchmark, ablation study, and deployment.

## Machine Learning Pipeline

1. **Data Cleaning & Sampling**: Filters realistic price (`$500`–`$100,000`), odometer (`1`–`300,000` miles), and year (`1991`–`2026`), and samples 100,000 records.
2. **Feature Engineering**:
   - `car_age = 2026 - year`
   - `mileage_per_year = odometer / (car_age + 1)`
3. **5-Model Benchmark (80/20 and 60/40 splits)**:
   - Linear Regression (baseline)
   - Decision Tree Regressor
   - Random Forest Regressor
   - Gradient Boosting Regressor
   - HistGradient Boosting Regressor
4. **Ablation Study**: Compares Random Forest with and without `mileage_per_year`.
5. **Decision Support**: Computes expected price range and Deal Rating (`Good Deal`, `Fair Price`, `Overpriced`) when an asking price is provided.

## Run with Docker Compose

```bash
docker compose up --build
```

- Frontend UI: `http://localhost:8080`
- Backend API: `http://localhost:5000/health`

## Run Locally Without Docker

Train/re-export model artifacts (requires `vehicles.csv` in project root):

```bash
python backend/train.py
```

Start backend:

```bash
cd backend
pip install -r requirements.txt
python app.py
```

Open `frontend/index.html` via a local static server (or `python -m http.server 8080 --directory frontend`) and visit `http://localhost:8080`.

Run tests:

```bash
pytest backend/tests -v
```
