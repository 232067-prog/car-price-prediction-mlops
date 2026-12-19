"""Train and evaluate 5 regression models for used car price prediction.

Compares Linear Regression, Decision Tree, Random Forest, Gradient Boosting,
and HistGradientBoosting across 80/20 and 60/40 train-test splits, runs an
ablation check for the engineered `mileage_per_year` feature, and exports the
best model and metadata to `backend/model/`.
"""

import json
from pathlib import Path

import joblib
import numpy as np
import pandas as pd
from sklearn.ensemble import (
    GradientBoostingRegressor,
    HistGradientBoostingRegressor,
    RandomForestRegressor,
)
from sklearn.linear_model import LinearRegression
from sklearn.metrics import mean_absolute_error, r2_score, root_mean_squared_error
from sklearn.model_selection import train_test_split
from sklearn.preprocessing import LabelEncoder
from sklearn.tree import DecisionTreeRegressor

BASE_DIR = Path(__file__).resolve().parent
ROOT_DIR = BASE_DIR.parent
DATA_PATH = ROOT_DIR / "vehicles.csv"
MODEL_DIR = BASE_DIR / "model"

REF_YEAR = 2026
SAMPLE_SIZE = 100_000
RANDOM_STATE = 42

SELECTED_COLS = [
    "price",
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

CATEGORICAL_COLS = [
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


def load_and_clean_data(csv_path: Path) -> tuple[pd.DataFrame, dict]:
    """Load vehicles.csv, clean outliers, sample 100k rows, and engineer features."""
    df = pd.read_csv(
        csv_path,
        usecols=SELECTED_COLS,
        on_bad_lines="skip",
        low_memory=False,
    )
    raw_rows = len(df)

    for num_col in ["price", "year", "odometer"]:
        df[num_col] = pd.to_numeric(df[num_col], errors="coerce")

    df = df.dropna(subset=["price", "year", "odometer"]).copy()
    df = df[(df["price"] > 500) & (df["price"] < 100_000)]
    df = df[(df["odometer"] > 0) & (df["odometer"] < 300_000)]
    df = df[(df["year"] > 1990) & (df["year"] <= REF_YEAR)]
    cleaned_rows = len(df)

    if len(df) > SAMPLE_SIZE:
        df = df.sample(n=SAMPLE_SIZE, random_state=RANDOM_STATE).copy()

    df["car_age"] = REF_YEAR - df["year"]
    df["mileage_per_year"] = df["odometer"] / (df["car_age"] + 1)

    for col in CATEGORICAL_COLS:
        df[col] = (
            df[col]
            .fillna("unknown")
            .astype(str)
            .str.strip()
            .str.lower()
            .replace("", "unknown")
        )

    stats = {
        "raw_rows": int(raw_rows),
        "cleaned_rows": int(cleaned_rows),
        "sampled_rows": int(len(df)),
        "ref_year": REF_YEAR,
    }
    return df, stats


def build_models() -> dict:
    """Return the 5 regression models to benchmark."""
    return {
        "Linear Regression": LinearRegression(),
        "Decision Tree": DecisionTreeRegressor(max_depth=16, random_state=RANDOM_STATE),
        "Random Forest": RandomForestRegressor(
            n_estimators=80, max_depth=20, random_state=RANDOM_STATE, n_jobs=-1
        ),
        "Gradient Boosting": GradientBoostingRegressor(
            n_estimators=100, max_depth=5, random_state=RANDOM_STATE
        ),
        "HistGradient Boosting": HistGradientBoostingRegressor(
            max_iter=200, max_depth=10, random_state=RANDOM_STATE
        ),
    }


def evaluate_models(X: pd.DataFrame, y: pd.Series) -> list[dict]:
    """Evaluate all 5 models on 80/20 and 60/40 splits."""
    results = []
    for split_name, test_size in [("80/20", 0.2), ("60/40", 0.4)]:
        X_train, X_test, y_train, y_test = train_test_split(
            X, y, test_size=test_size, random_state=RANDOM_STATE
        )
        for model_name, model in build_models().items():
            model.fit(X_train, y_train)
            preds = model.predict(X_test)
            mae = float(mean_absolute_error(y_test, preds))
            rmse = float(root_mean_squared_error(y_test, preds))
            r2 = float(r2_score(y_test, preds))
            results.append(
                {
                    "split": split_name,
                    "model": model_name,
                    "mae": round(mae, 2),
                    "rmse": round(rmse, 2),
                    "r2": round(r2, 4),
                }
            )
            print(
                f"[{split_name}] {model_name:22s} | MAE: ${mae:8.2f} | RMSE: ${rmse:8.2f} | R2: {r2:.4f}"
            )
    return results


def run_ablation(X: pd.DataFrame, y: pd.Series) -> dict:
    """Measure 80/20 Random Forest performance with and without mileage_per_year."""
    X_no_mpy = X.drop(columns=["mileage_per_year"])
    ablation = {}

    for label, features in [("without_mileage_per_year", X_no_mpy), ("with_mileage_per_year", X)]:
        X_train, X_test, y_train, y_test = train_test_split(
            features, y, test_size=0.2, random_state=RANDOM_STATE
        )
        rf = RandomForestRegressor(
            n_estimators=80, max_depth=20, random_state=RANDOM_STATE, n_jobs=-1
        )
        rf.fit(X_train, y_train)
        preds = rf.predict(X_test)
        ablation[label] = {
            "mae": round(float(mean_absolute_error(y_test, preds)), 2),
            "rmse": round(float(root_mean_squared_error(y_test, preds)), 2),
            "r2": round(float(r2_score(y_test, preds)), 4),
        }

    print("\nAblation Study (Random Forest 80/20):")
    print("  Without mileage_per_year:", ablation["without_mileage_per_year"])
    print("  With mileage_per_year   :", ablation["with_mileage_per_year"])
    return ablation


def main():
    MODEL_DIR.mkdir(parents=True, exist_ok=True)
    print(f"Loading dataset from {DATA_PATH}...")
    df, stats = load_and_clean_data(DATA_PATH)
    print(f"Dataset stats: {stats}")

    dropdown_options = {
        col: sorted(df[col].value_counts().head(40).index.tolist())
        for col in ["manufacturer", "condition", "cylinders", "fuel", "title_status", "transmission", "drive", "size", "type", "paint_color", "state"]
    }

    label_encoders = {}
    for col in CATEGORICAL_COLS:
        le = LabelEncoder()
        df[col] = le.fit_transform(df[col])
        label_encoders[col] = le

    X = df.drop(columns=["price"])
    y = df["price"]

    print("\nEvaluating 5 models on 80/20 and 60/40 splits...")
    results = evaluate_models(X, y)
    results_df = pd.DataFrame(results)
    results_df.to_csv(MODEL_DIR / "metrics_results.csv", index=False)

    ablation = run_ablation(X, y)

    split_80 = [r for r in results if r["split"] == "80/20"]
    best_entry = max(split_80, key=lambda r: r["r2"])
    best_model_name = best_entry["model"]
    print(f"\nBest model (80/20 R2): {best_model_name} (R2={best_entry['r2']}, MAE=${best_entry['mae']})")

    final_model = build_models()[best_model_name]
    final_model.fit(X, y)

    feature_importances = {}
    if hasattr(final_model, "feature_importances_"):
        importances = final_model.feature_importances_
        feature_importances = {
            col: round(float(val), 4)
            for col, val in sorted(zip(X.columns, importances), key=lambda x: x[1], reverse=True)
        }

    joblib.dump(final_model, MODEL_DIR / "car_price_model.pkl", compress=3)
    joblib.dump(label_encoders, MODEL_DIR / "label_encoders.pkl", compress=3)
    joblib.dump(list(X.columns), MODEL_DIR / "model_columns.pkl")

    meta = {
        "dataset": stats,
        "best_model": best_model_name,
        "best_metrics_80_20": best_entry,
        "ablation": ablation,
        "feature_importances": feature_importances,
        "metrics_table": results,
        "dropdown_options": dropdown_options,
    }
    (MODEL_DIR / "model_meta.json").write_text(json.dumps(meta, indent=2), encoding="utf-8")
    print(f"\nSaved all artifacts to {MODEL_DIR}")


if __name__ == "__main__":
    main()
