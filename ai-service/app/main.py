"""Stateless campus AI service: issue classification, duplicate matching, urgency scoring, and RAG."""
from fastapi import FastAPI
from pydantic import BaseModel, ConfigDict, Field
from app.classifier.engine import classify
from app.duplicate.engine import similarity
from app.safety.engine import check_safety
from app.urgency.engine import urgency
from app.rag.engine import embed_texts, generate_grounded_answer
from app.settings import RULES

app = FastAPI(
    title='Manavratna Campus AI Service',
    version='1.0.0',
    description='Campus issue classifier, duplicate detector, urgency scorer, and RAG engine.',
)


class StrictInput(BaseModel):
    model_config = ConfigDict(extra='forbid', allow_inf_nan=False)


class SafetyInput(StrictInput):
    title: str = Field(default='', max_length=200)
    description: str = Field(default='', max_length=5000)
    text: str = Field(default='', max_length=5400)


class ClassificationInput(StrictInput):
    title: str = Field(min_length=3, max_length=200)
    description: str = Field(min_length=5, max_length=5000)
    hint: str | None = Field(default=None, max_length=120)


class Candidate(StrictInput):
    id: str = Field(pattern=r'^[a-f0-9]{24}$')
    text: str = Field(max_length=5200)
    category: str | None = Field(default=None, max_length=120)


class DuplicateInput(StrictInput):
    text: str = Field(max_length=5200)
    category: str = Field(max_length=120)
    threshold: float = Field(ge=0.1, le=1)
    candidates: list[Candidate] = Field(max_length=200)


class UrgencyInput(StrictInput):
    category: str = Field(max_length=120)
    text: str = Field(max_length=5400)
    nearbyCount: int = Field(ge=0, le=1000000)
    similarCount: int = Field(ge=0, le=200)


class TextSimilarityInput(StrictInput):
    text: str = Field(max_length=5200)
    candidates: list[Candidate] = Field(max_length=200)
    threshold: float = Field(default=0.25, ge=0.05, le=1)


class EmbedInput(StrictInput):
    texts: list[str] = Field(max_length=50)


class RagChunk(StrictInput):
    title: str = Field(max_length=200)
    body: str = Field(max_length=4000)


class RagAnswerInput(StrictInput):
    question: str = Field(min_length=2, max_length=1000)
    universityName: str = Field(default='Manavratna University', max_length=120)
    chunks: list[RagChunk] = Field(max_length=10)


@app.get('/health')
def health():
    return {
        'service': 'manavratna-ai',
        'status': 'ok',
        'predictions_available': True,
        'version': RULES['version'],
    }


@app.post('/safety/check')
def safety_check(body: SafetyInput):
    combined = body.text.strip() or f'{body.title} {body.description}'.strip()
    return check_safety(combined)


@app.post('/classify')
def classification(body: ClassificationInput):
    safety = check_safety(f'{body.title} {body.description}')
    result = classify(body.title, body.description, body.hint)
    if safety['isEmergency']:
        result['category'] = 'Emergency / Crisis'
        result['confidence'] = 0.99
        result['source'] = 'text_rules'
        result['matchedTerms'] = safety['matchedSignals']
    result['isEmergency'] = safety['isEmergency']
    result['emergencyType'] = safety['emergencyType']
    result['matchedSignals'] = safety['matchedSignals']
    result['severity'] = safety['severity']
    return result


@app.post('/duplicates')
def duplicates(body: DuplicateInput):
    results = []
    for candidate in body.candidates:
        category = candidate.category or classify('', candidate.text)['category']
        if category != body.category:
            continue
        score = similarity(body.text, candidate.text)
        if score >= body.threshold:
            results.append({'id': candidate.id, 'similarity': score})
    return {'method': 'weighted_token_cosine', 'matches': sorted(results, key=lambda row: (-row['similarity'], row['id']))}


@app.post('/similarity')
def text_similarity(body: TextSimilarityInput):
    results = []
    for candidate in body.candidates:
        score = similarity(body.text, candidate.text)
        if score >= body.threshold:
            results.append({'id': candidate.id, 'similarity': score})
    return {'matches': sorted(results, key=lambda row: (-row['similarity'], row['id']))}


@app.post('/urgency')
def scoring(body: UrgencyInput):
    return urgency(body.category, body.text, body.nearbyCount, body.similarCount)


@app.post('/rag/embed')
def rag_embed(body: EmbedInput):
    return {'embeddings': embed_texts(body.texts)}


@app.post('/rag/answer')
def rag_answer(body: RagAnswerInput):
    return generate_grounded_answer(body.question, [c.model_dump() for c in body.chunks], body.universityName)
