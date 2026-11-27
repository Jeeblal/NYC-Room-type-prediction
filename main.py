# main.py
from contextlib import asynccontextmanager
from typing import List, Literal, Optional

import joblib
import pandas as pd
from fastapi import FastAPI, HTTPException
from pydantic import BaseModel, ConfigDict, Field
from fastapi.middleware.cors import CORSMiddleware

MODEL_PATH = "model_pipeline.pkl"
ml = {}


@asynccontextmanager
async def lifespan(app: FastAPI):
    ml["pipeline"] = joblib.load(MODEL_PATH)
    yield
    ml.clear()


app = FastAPI(
    title="NYC Airbnb Room Type Predictor",
    description="Predicts the Airbnb room type (Entire home/apt, Private room, Shared room).",
    version="1.0.0",
    lifespan=lifespan,
)
app.add_middleware(
    CORSMiddleware,
    allow_origins=["*"],
    allow_methods=["*"],
    allow_headers=["*"]
)

# ---------- Pydantic Schemas ----------
class ListingInput(BaseModel):
    model_config = ConfigDict(
        json_schema_extra={
            "example": {
                "neighbourhood_group": "Manhattan",
                "neighbourhood": "Midtown",
                "latitude": 40.75362,
                "longitude": -73.98377,
                "price": 225,
                "minimum_nights": 1,
                "number_of_reviews": 45,
                "reviews_per_month": 0.38,
                "calculated_host_listings_count": 2,
                "availability_365": 355,
            }
        }
    )

    neighbourhood_group: Literal[
        "Bronx", "Brooklyn", "Manhattan", "Queens", "Staten Island"
    ]
    neighbourhood: str = Field(..., min_length=1)
    latitude: float = Field(..., ge=40.4, le=41.0)
    longitude: float = Field(..., ge=-74.3, le=-73.6)
    price: float = Field(..., ge=0, description="Price per night in USD")
    minimum_nights: int = Field(..., ge=1)
    number_of_reviews: int = Field(..., ge=0)
    reviews_per_month: Optional[float] = Field(0.0, ge=0)
    calculated_host_listings_count: int = Field(..., ge=1)
    availability_365: int = Field(..., ge=0, le=365)


class PredictionOutput(BaseModel):
    predicted_room_type: str
    probabilities: dict[str, float]


class BatchInput(BaseModel):
    listings: List[ListingInput] = Field(..., min_length=1, max_length=1000)


class BatchOutput(BaseModel):
    predictions: List[PredictionOutput]


# ---------- Helpers ----------
FEATURE_ORDER = [
    "neighbourhood_group",
    "neighbourhood",
    "latitude",
    "longitude",
    "price",
    "minimum_nights",
    "number_of_reviews",
    "reviews_per_month",
    "calculated_host_listings_count",
    "availability_365",
]


def to_dataframe(items: List[ListingInput]) -> pd.DataFrame:
    rows = []
    for item in items:
        row = item.model_dump()
        if row["reviews_per_month"] is None:
            row["reviews_per_month"] = 0.0  # same as training (fillna(0))
        rows.append(row)
    return pd.DataFrame(rows)[FEATURE_ORDER]


def run_prediction(df: pd.DataFrame) -> List[PredictionOutput]:
    pipe = ml["pipeline"]
    preds = pipe.predict(df)
    probas = pipe.predict_proba(df)
    classes = pipe.classes_
    return [
        PredictionOutput(
            predicted_room_type=str(pred),
            probabilities={str(c): round(float(p), 4) for c, p in zip(classes, prob)},
        )
        for pred, prob in zip(preds, probas)
    ]


# ---------- Routes ----------
@app.get("/")
def root():
    return {"message": "NYC Airbnb Room Type Predictor API is running"}


@app.get("/health")
def health():
    return {"status": "ok", "model_loaded": "pipeline" in ml}


@app.post("/predict", response_model=PredictionOutput)
def predict(data: ListingInput):
    try:
        return run_prediction(to_dataframe([data]))[0]
    except Exception as e:
        raise HTTPException(status_code=500, detail=f"Prediction failed: {e}")


@app.post("/predict-batch", response_model=BatchOutput)
def predict_batch(data: BatchInput):
    try:
        return BatchOutput(predictions=run_prediction(to_dataframe(data.listings)))
    except Exception as e:
        raise HTTPException(status_code=500, detail=f"Prediction failed: {e}")