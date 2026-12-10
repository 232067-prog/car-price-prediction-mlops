import sys
from pathlib import Path

import pytest

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))
from app import app, compute_deal_rating, normalize_cylinders


@pytest.fixture
def client():
    app.config["TESTING"] = True
    with app.test_client() as test_client:
        yield test_client


def test_normalize_cylinders():
    assert normalize_cylinders(4) == "4 cylinders"
    assert normalize_cylinders("6") == "6 cylinders"
    assert normalize_cylinders("8 cylinders") == "8 cylinders"
    assert normalize_cylinders("") == "unknown"


def test_compute_deal_rating():
    good = compute_deal_rating(12000, 16000)
    assert good["label"] == "Good Deal"

    fair = compute_deal_rating(15500, 16000)
    assert fair["label"] == "Fair Price"

    over = compute_deal_rating(20000, 16000)
    assert over["label"] == "Overpriced"


def test_health_endpoint(client):
    res = client.get("/health")
    assert res.status_code == 200
    data = res.get_json()
    assert "artifacts_loaded" in data


def test_predict_missing_fields(client):
    res = client.post("/predict", json={"year": 2019})
    assert res.status_code in (400, 500)


def test_predict_valid_payload_with_deal_rating(client):
    if not app.config.get("ARTIFACTS_LOADED"):
        pytest.skip("Model artifacts not present")

    payload = {
        "year": 2019,
        "manufacturer": "toyota",
        "model": "camry",
        "condition": "good",
        "cylinders": "4 cylinders",
        "fuel": "gas",
        "odometer": 65000,
        "title_status": "clean",
        "transmission": "automatic",
        "drive": "fwd",
        "size": "mid-size",
        "type": "sedan",
        "paint_color": "silver",
        "state": "ca",
        "asking_price": 15000,
    }
    res = client.post("/predict", json=payload)
    assert res.status_code == 200
    data = res.get_json()
    assert data["predicted_price"] > 0
    assert data["car_age"] == 7
    assert data["mileage_per_year"] > 0
    assert "deal_rating" in data
    assert data["deal_rating"]["label"] in {"Good Deal", "Fair Price", "Overpriced"}
