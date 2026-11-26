"""Local, stateless prototype inference. Express owns data and authorization."""
from typing import Literal
from fastapi import FastAPI, HTTPException
from pydantic import BaseModel, ConfigDict, Field
from app.classifier.engine import classify
from app.duplicate.engine import similarity
from app.urgency.engine import urgency
from app.settings import RULES
from app.accident.engine import screen_video

Category = Literal['Pothole', 'Damaged Road', 'Garbage', 'Water Leakage', 'Broken Streetlight', 'Drainage', 'Traffic Obstruction', 'Accident', 'Other']
app = FastAPI(title='SHINRAI AI Service', version='0.9.0', description='Development fallback: deterministic English text rules and weighted token similarity. No trained model accuracy or image recognition is claimed.')

class StrictInput(BaseModel):
    model_config = ConfigDict(extra='forbid', allow_inf_nan=False)

class ClassificationInput(StrictInput):
    title: str = Field(min_length=5, max_length=120)
    description: str = Field(min_length=20, max_length=5000)
    hint: Category | None = None

class Candidate(StrictInput):
    id: str = Field(pattern=r'^[a-f0-9]{24}$')
    text: str = Field(max_length=5200)
    category: Category | None = None
    distanceMeters: float = Field(ge=0, le=10000)

class DuplicateInput(StrictInput):
    text: str = Field(max_length=5200)
    category: Category
    threshold: float = Field(ge=0.1, le=1)
    radiusMeters: float = Field(gt=0, le=2000)
    candidates: list[Candidate] = Field(max_length=200)

class UrgencyInput(StrictInput):
    category: Category
    text: str = Field(max_length=5400)
    nearbyCount: int = Field(ge=0, le=1000000)
    similarCount: int = Field(ge=0, le=200)

@app.get('/health')
def health():
    return {'service': 'shinrai-ai', 'status': 'ok', 'phase': 9, 'predictions_available': True,
            'mode': 'development_fallback', 'trained_model': False, 'version': RULES['version'], 'video_screening': 'grayscale_motion_heuristic'}

@app.post('/classify')
def classification(body: ClassificationInput):
    return classify(body.title, body.description, body.hint)

@app.post('/duplicates')
def duplicates(body: DuplicateInput):
    results = []
    for candidate in body.candidates:
        category = candidate.category or classify('', candidate.text)['category']
        if category != body.category or candidate.distanceMeters > body.radiusMeters:
            continue
        score = similarity(body.text, candidate.text)
        if score >= body.threshold:
            results.append({'id': candidate.id, 'similarity': score, 'distanceMeters': round(candidate.distanceMeters, 1)})
    return {'method': 'weighted_token_cosine', 'matches': sorted(results, key=lambda row: (-row['similarity'], row['distanceMeters'], row['id']))}

@app.post('/urgency')
def scoring(body: UrgencyInput):
    return urgency(body.category, body.text, body.nearbyCount, body.similarCount)

class VideoFrame(StrictInput):
    time: float = Field(ge=0, le=60)
    pixels: str = Field(min_length=768, max_length=768, pattern=r'^[A-Za-z0-9+/]+$')

class VideoInput(StrictInput):
    duration: float = Field(gt=0, le=60)
    frames: list[VideoFrame] = Field(min_length=3, max_length=121)

@app.post('/accident/screen')
def accident_screen(body: VideoInput):
    try:
        return screen_video([frame.model_dump() for frame in body.frames], body.duration)
    except ValueError as error:
        raise HTTPException(status_code=422, detail=str(error)) from error
