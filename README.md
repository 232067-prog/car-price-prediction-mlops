# AutoValuate: End-to-End Multi-Technology Used Car Price Prediction & Deal Intelligence

**Author:** Muhammad Haris Shahzad (Registration ID: `232067`)  
**Stack:** PHP 8.2 (Composer + PHPUnit + PHPStan) | Next.js 15 (TypeScript + ESLint) | Python ML Microservice (Scikit-Learn + Flask) | Docker Compose | GitHub Actions | AWS EC2 | Ansible

---

## 1. Research Contribution & Dataset

- **Research Title:** Fair-Value Estimation and Deal Intelligence for Used Vehicles Using Ensemble Regression, Feature Ablation, and Containerized Microservices
- **Dataset:** Craigslist Used Vehicles Dataset (`vehicles.csv`, 295,451 raw rows, 41 columns; cleaned to 263,169 rows; deterministic 100,000-row sample). A 200-row sample and data dictionary are provided in `dataset/`.
- **Novel Contributions:**
  1. **Feature Engineering:** Derived `car_age = 2026 - year` and `mileage_per_year = odometer / (car_age + 1)` with an ablation study.
  2. **5-Model Benchmark (80/20 & 60/40 Splits):** Linear Regression, Decision Tree, Random Forest, Gradient Boosting, and HistGradient Boosting. Random Forest achieved the highest accuracy (**R² = 0.8715**, **MAE = $3,020.92**, **RMSE = $5,454.16** on 80/20).
  3. **Deal Rating Decision Support:** Computes 20th–80th percentile ensemble spread and classifies optional seller asking price into `Good Deal`, `Fair Price`, or `Overpriced`.
  4. **Multi-Technology Production Architecture:** Decoupled PHP 8.2 orchestration API, Python ML inference microservice, and Next.js frontend.

---

## 2. Multi-Technology Architecture

```text
+-------------------+       REST/JSON        +---------------------+       Docker Network       +----------------------+
|   Next.js 15 UI   | ---------------------> |  PHP 8.2 REST API   | -------------------------> | Python ML Service    |
|  (Port 3000)      |   /api/predict, auth   |  (Port 8000)        |   http://ml-service:5000   | (Flask + .pkl, 5000) |
+-------------------+                        +---------------------+                            +----------------------+
```

- **`backend-php/`:** Mandatory PHP 8.2 + Apache REST API managing user registration/login (`/api/auth/register`, `/api/auth/login`), valuation catalog persistence (`/api/valuations`), health checks (`/health`), and ML orchestration (`/api/predict`, `/api/meta`).
- **`ml-service/`:** Python 3.12 + Flask + Gunicorn microservice serving `car_price_model.pkl`, `label_encoders.pkl`, `model_columns.pkl`, and `model_meta.json`.
- **`frontend/`:** Next.js 15 TypeScript application (`DM Sans`, Deal Rating, Quick Fill presets, 5-Model Benchmark table, Feature Importance chart, and Valuation History).

---

## 3. Local & Docker Compose Guide

### Run Everything with Docker Compose (Recommended)

```bash
cp .env.example .env
docker compose up -d --build
```

Verify running containers and semantically tagged images (`v1.0.0` + `latest`):

```bash
docker compose ps
docker images --filter "reference=autovaluate-*"
```

- **Frontend (Next.js):** `http://localhost:3000`
- **PHP Backend API:** `http://localhost:8000/health`
- **Python ML Service:** `http://localhost:5000/health`

### Local Development & Testing

**PHP Backend:**
```bash
cd backend-php
composer install
composer lint
composer analyse
composer test
```

No local PHP? Run the same checks inside a throwaway Composer container:
```bash
cd backend-php
docker run --rm -v "$(pwd):/app" -w /app composer:2 sh -c "composer install && vendor/bin/phpunit --testdox && vendor/bin/phpstan analyse"
```

**Next.js Frontend:**
```bash
cd frontend
npm ci
npm run lint
npm test
npm run build
```

**ML Microservice:**
```bash
pytest ml-service/tests -v
```

---

## 4. Decoupled & Combined CI/CD Pipelines

1. **`.github/workflows/backend-ci.yml`** — Triggers exclusively on `backend-php/**`. Runs `composer install`, `php -l`, `phpstan analyse`, and `phpunit`.
2. **`.github/workflows/frontend-ci.yml`** — Triggers exclusively on `frontend/**`. Runs `npm ci`, `npm run lint`, `npm test`, and `npm run build`.
3. **`.github/workflows/integration-e2e.yml`** — Combined E2E quality gate launching all 3 containers via `docker compose up -d --build` and asserting user registration, `/api/predict` PHP-to-ML orchestration, valuation catalog persistence, and frontend HTTP availability.

---

## 5. AWS EC2 & Ansible Proof-of-Work

### AWS EC2 Deployment

**Live deployment:** Frontend **http://54.206.92.22** · PHP API **http://54.206.92.22:8000/health**

| Setting | Value |
|---|---|
| Region | Asia Pacific (Sydney) `ap-southeast-2` |
| AMI | Ubuntu Server 24.04.5 LTS (x86_64) |
| Instance type | t3.micro (2 vCPU, 1 GiB RAM) + 2 GB swap |
| Storage | 20 GiB gp3 |
| Key pair | RSA `.pem` key for SSH |
| Full-stack build time on EC2 | ~3 minutes (`docker compose up -d --build`) |

**Security Group inbound rules (least privilege):**

| Port | Protocol | Source | Purpose |
|---|---|---|---|
| 22 | TCP | My IP | SSH administration |
| 80 | TCP | 0.0.0.0/0 | Next.js frontend (public web UI) |
| 8000 | TCP | 0.0.0.0/0 | PHP REST API (called by the browser) |

Port 5000 (ML service) is deliberately **not** exposed: only the PHP backend reaches it over the internal Docker bridge network.

**Provisioning:** paste [`deploy/ec2-user-data.sh`](deploy/ec2-user-data.sh) into *Advanced details → User data* when launching the instance. It installs Docker Engine + the Compose plugin, clones this repo, sets `NEXT_PUBLIC_API_URL` to the instance's public IP and runs `docker compose up -d --build`. Progress: `sudo tail -f /var/log/autovaluate-setup.log`.

**Live verification (from the public internet):** the website returns HTTP 200; `/health` reports `php_version 8.2.37` and `ml_service_connected: true`; register, login, `/api/predict` (with `orchestrated_by: php-backend`) and catalog persistence all succeed; port 5000 is unreachable from outside. `docker compose ps` and the Ansible run on the EC2 host are recorded in [`deploy/ec2_proof_output.log`](deploy/ec2_proof_output.log).

### Ansible Container Configuration

- `ansible/inventory.ini` targets `autovaluate-ml-service`, `autovaluate-backend-php` and `autovaluate-frontend` through the `community.docker.docker` connection plugin.
- `ansible/install_monitoring.yml` installs `curl` only where it is missing (apt on Debian images, apk on Alpine) and verifies it on every container. A second run reports `changed=0`.

```bash
# With Ansible installed on the control node:
ansible-playbook -i ansible/inventory.ini ansible/install_monitoring.yml
# Or without installing Ansible (throwaway control container):
sh ansible/run-in-docker.sh
```

Execution output (first run installs, second run proves idempotency): [`ansible/ansible_output.log`](ansible/ansible_output.log).

---

## 6. Research Manuscript

- **Compiled PDF (IEEE journal template, two-column, 21 pages):** [`paper/Journal_Manuscript.pdf`](paper/Journal_Manuscript.pdf)
- **LaTeX source:** [`paper/main.tex`](paper/main.tex) with one file per section in [`paper/sections/`](paper/sections/) and figures in [`paper/figures/`](paper/figures/). Upload the `paper/` folder to Overleaf and compile `main.tex` with pdfLaTeX.
- **Reproducible experiments:** every number, table and figure comes from two scripts:
  ```bash
  python paper/analysis/compute.py   # re-runs cleaning, sampling and 70+ model fits on vehicles.csv (~14 min)
  python paper/analysis/plots.py     # draws paper/figures/*.pdf from paper/analysis/out/
  ```
  The re-run reproduces the stored model metrics exactly (R² = 0.8715, MAE = $3,020.92).
- **Four experimental stages:** E1 hold-out benchmark (80/20, 60/40), E2 5-fold cross-validation, E3 feature ablation, E4 sensitivity (training size, trees, depth) with error, interval-coverage and deal-rating analysis.
