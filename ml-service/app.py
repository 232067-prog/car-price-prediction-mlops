"""Flask REST API for used car price prediction and Deal Rating."""

import json
import os
from pathlib import Path

import joblib
import numpy as np
import pandas as pd
from flask import Flask, jsonify, request
from flask_cors import CORS

BASE_DIR = Path(__file__).resolve().parent
MODEL_DIR = BASE_DIR / "model"

app = Flask(__name__)
app.config["JSON_SORT_KEYS"] = False
CORS(app)

MODEL = None
LABEL_ENCODERS = {}
MODEL_COLUMNS = []
MODEL_META = {}

CATEGORICAL_FIELDS = [
    "manufacturer",
    "model",
    "condition",
    "cylinders",
    "fuel",
    "title_status",
    "transmission",
    "drive",
    "size",
    "type",
    "paint_color",
    "state",
]

REQUIRED_FIELDS = [
    "year",
    "manufacturer",
    "model",
    "condition",
    "cylinders",
    "fuel",
    "odometer",
    "title_status",
    "transmission",
    "drive",
    "size",
    "type",
    "paint_color",
    "state",
]


def load_model_artifacts():
    """Load trained model, label encoders, feature column order, and metadata."""
    global MODEL, LABEL_ENCODERS, MODEL_COLUMNS, MODEL_META

    model_path = MODEL_DIR / "car_price_model.pkl"
    encoders_path = MODEL_DIR / "label_encoders.pkl"
    columns_path = MODEL_DIR / "model_columns.pkl"
    meta_path = MODEL_DIR / "model_meta.json"

    missing_files = [
        str(path)
        for path in [model_path, encoders_path, columns_path]
        if not path.exists()
    ]
    if missing_files:
        raise FileNotFoundError("Missing model artifacts: " + ", ".join(missing_files))

    MODEL = joblib.load(model_path)
    LABEL_ENCODERS = joblib.load(encoders_path)
    MODEL_COLUMNS = joblib.load(columns_path)
    if meta_path.exists():
        MODEL_META = json.loads(meta_path.read_text(encoding="utf-8"))


try:
    load_model_artifacts()
    app.config["ARTIFACTS_LOADED"] = True
    app.config["ARTIFACTS_ERROR"] = None
except Exception as exc:  # pragma: no cover
    app.config["ARTIFACTS_LOADED"] = False
    app.config["ARTIFACTS_ERROR"] = str(exc)


def safe_float(value, default=0.0):
    try:
        return float(value)
    except (TypeError, ValueError):
        return float(default)


def normalize_cylinders(value) -> str:
    """Normalize numeric or short cylinder inputs to dataset format (e.g. '4 cylinders')."""
    text = str(value).strip().lower()
    if text in {"", "none", "nan"}:
        return "unknown"
    if text.isdigit():
        return f"{text} cylinders"
    return text


def encode_category(value, encoder) -> int:
    """Encode a categorical string using the saved LabelEncoder with safe fallback."""
    if encoder is None or not hasattr(encoder, "classes_") or not len(encoder.classes_):
        return 0

    raw_value = "unknown" if value is None else str(value).strip().lower()
    if raw_value == "":
        raw_value = "unknown"

    classes = set(encoder.classes_)
    if raw_value in classes:
        return int(encoder.transform([raw_value])[0])
    if "unknown" in classes:
        return int(encoder.transform(["unknown"])[0])
    return 0


def build_feature_row(payload: dict) -> tuple[dict, int, float]:
    """Construct the ordered feature dictionary expected by the trained model."""
    ref_year = int(MODEL_META.get("dataset", {}).get("ref_year", 2026))
    year = int(safe_float(payload.get("year"), default=ref_year))
    odometer = max(0.0, safe_float(payload.get("odometer"), default=0.0))

    car_age = max(0, ref_year - year)
    mileage_per_year = round(odometer / (car_age + 1), 2)

    row = {
        "year": float(year),
        "odometer": float(odometer),
        "car_age": float(car_age),
        "mileage_per_year": float(mileage_per_year),
    }

    for field in CATEGORICAL_FIELDS:
        val = payload.get(field, "unknown")
        if field == "cylinders":
            val = normalize_cylinders(val)
        encoder = LABEL_ENCODERS.get(field) if isinstance(LABEL_ENCODERS, dict) else None
        row[field] = encode_category(val, encoder)

    feature_row = {col: row.get(col, 0) for col in MODEL_COLUMNS}
    return feature_row, car_age, mileage_per_year


def compute_price_range(features: pd.DataFrame, prediction: float) -> tuple[float, float]:
    """Estimate a lower and upper price bound."""
    if hasattr(MODEL, "estimators_"):
        features_arr = features.to_numpy()
        tree_preds = np.array([tree.predict(features_arr)[0] for tree in MODEL.estimators_])
        low = float(np.percentile(tree_preds, 20))
        high = float(np.percentile(tree_preds, 80))
        return max(0.0, round(low, 2)), max(0.0, round(high, 2))

    mae = float(MODEL_META.get("best_metrics_80_20", {}).get("mae", 2500.0))
    return max(0.0, round(prediction - mae, 2)), round(prediction + mae, 2)


def compute_deal_rating(asking_price: float, predicted_price: float) -> dict:
    """Compare seller asking price against predicted fair market price."""
    if predicted_price <= 0:
        return {"label": "Fair Price", "difference": 0.0, "difference_pct": 0.0}

    diff = asking_price - predicted_price
    diff_pct = (diff / predicted_price) * 100.0

    if diff_pct < -15.0:
        label = "Good Deal"
    elif diff_pct > 15.0:
        label = "Overpriced"
    else:
        label = "Fair Price"

    return {
        "label": label,
        "asking_price": round(asking_price, 2),
        "difference": round(diff, 2),
        "difference_pct": round(diff_pct, 1),
    }


@app.route("/", methods=["GET"])
def root():
    return jsonify(
        {
            "service": "Used Car Price Predictor API",
            "status": "ok" if app.config.get("ARTIFACTS_LOADED") else "error",
            "endpoints": {
                "health": "/health",
                "meta": "/meta",
                "predict": "/predict (POST)",
            },
        }
    )


@app.route("/health", methods=["GET"])
def health():
    return jsonify(
        {
            "status": "ok" if app.config.get("ARTIFACTS_LOADED") else "error",
            "artifacts_loaded": bool(app.config.get("ARTIFACTS_LOADED")),
            "best_model": MODEL_META.get("best_model"),
            "error": app.config.get("ARTIFACTS_ERROR"),
        }
    )


@app.route("/meta", methods=["GET"])
def meta():
    if not app.config.get("ARTIFACTS_LOADED"):
        return jsonify({"error": app.config.get("ARTIFACTS_ERROR", "Model not loaded.")}), 500
    return jsonify(MODEL_META)


@app.route("/predict", methods=["POST"])
def predict():
    if not app.config.get("ARTIFACTS_LOADED"):
        return jsonify({"error": app.config.get("ARTIFACTS_ERROR", "Model artifacts not loaded.")}), 500

    payload = request.get_json(silent=True)
    if not isinstance(payload, dict):
        return jsonify({"error": "Request body must be a JSON object."}), 400

    missing = [
        field
        for field in REQUIRED_FIELDS
        if field not in payload or payload.get(field) in (None, "")
    ]
    if missing:
        return jsonify({"error": "Missing required fields: " + ", ".join(missing)}), 400

    year = safe_float(payload.get("year"), default=0)
    if year <= 1900:
        return jsonify({"error": "Year must be greater than 1900."}), 400

    feature_row, car_age, mileage_per_year = build_feature_row(payload)
    features = pd.DataFrame([feature_row], columns=MODEL_COLUMNS)
    prediction = max(0.0, float(MODEL.predict(features)[0]))
    price_low, price_high = compute_price_range(features, prediction)

    response = {
        "predicted_price": round(prediction, 2),
        "price_low": price_low,
        "price_high": price_high,
        "car_age": car_age,
        "mileage_per_year": mileage_per_year,
        "model_name": MODEL_META.get("best_model", type(MODEL).__name__),
    }

    asking_raw = payload.get("asking_price")
    if asking_raw not in (None, ""):
        asking_price = safe_float(asking_raw, default=-1)
        if asking_price > 0:
            response["deal_rating"] = compute_deal_rating(asking_price, prediction)

    return jsonify(response)


if __name__ == "__main__":
    port = int(os.environ.get("PORT", 5000))
    app.run(debug=False, host="0.0.0.0", port=port)
