"""Stateless campus AI service: issue classification, duplicate matching, urgency scoring, and RAG."""
from fastapi import FastAPI
from pydantic import BaseModel, ConfigDict, Field
from app.classifier.engine import classify
from app.duplicate.engine import similarity
from app.llm.groq_client import CONFIDENTIAL_CATEGORIES, classify_and_score_with_groq
from app.safety.engine import check_safety
from app.urgency.engine import merge_urgency_with_llm, urgency
from app.rag.engine import embed_texts, generate_grounded_answer
from app.settings import CATEGORIES, RULES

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
    isConfidential: bool = Field(default=False)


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
    isConfidential: bool = Field(default=False)
    llmAssessment: dict | None = Field(default=None)
    createdAt: str | None = Field(default=None, max_length=64)
    locationType: str | None = Field(default=None, max_length=40)


class TextSimilarityInput(StrictInput):
    text: str = Field(max_length=5200)
    candidates: list[Candidate] = Field(max_length=200)
    threshold: float = Field(default=0.25, ge=0.05, le=1)


class EmbedInput(StrictInput):
    texts: list[str] = Field(max_length=50)


class RagChunk(StrictInput):
    title: str = Field(max_length=200)
    body: str = Field(max_length=4000)


class RagHistoryItem(StrictInput):
    role: str = Field(pattern=r'^(user|assistant)$')
    content: str = Field(max_length=1500)


class RagAnswerInput(StrictInput):
    question: str = Field(min_length=2, max_length=1000)
    universityName: str = Field(default='Manav Rachna University', max_length=120)
    chunks: list[RagChunk] = Field(max_length=10)
    history: list[RagHistoryItem] = Field(default_factory=list, max_length=8)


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
    result['secondaryCategories'] = []
    result['detectedLanguage'] = 'unknown'
    result['suspectedEmergency'] = False
    result['model'] = None
    result['llmAssessment'] = None

    if safety['isEmergency']:
        result['category'] = 'Emergency / Crisis'
        result['confidence'] = 0.99
        result['source'] = 'text_rules'
        result['matchedTerms'] = safety['matchedSignals']
        result['method'] = 'rules'
    else:
        is_conf = body.isConfidential or (result['category'] in CONFIDENTIAL_CATEGORIES)
        llm_res, llm_model = classify_and_score_with_groq(
            body.title,
            body.description,
            list(CATEGORIES),
            hint=body.hint,
            is_confidential=is_conf,
        )
        if llm_res:
            result['llmAssessment'] = llm_res
            result['model'] = llm_model
            result['method'] = 'llm+rules'
            result['secondaryCategories'] = llm_res.get('secondaryCategories', [])
            result['detectedLanguage'] = llm_res.get('detectedLanguage', 'unknown')
            result['suspectedEmergency'] = bool(llm_res.get('suspectedEmergency', False))
            if llm_res['confidence'] >= 0.55 and result['category'] not in CONFIDENTIAL_CATEGORIES:
                result['category'] = llm_res['category']
                result['confidence'] = llm_res['confidence']
                result['source'] = 'llm'
        else:
            result['method'] = 'rules'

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
    safety = check_safety(body.text)
    rules_res = urgency(
        body.category,
        body.text,
        body.nearbyCount,
        body.similarCount,
        created_at=body.createdAt,
        location_type=body.locationType,
    )
    if safety['isEmergency']:
        return rules_res
    llm_res = body.llmAssessment
    llm_model = None
    if llm_res is None:
        is_conf = body.isConfidential or (body.category in CONFIDENTIAL_CATEGORIES)
        llm_res, llm_model = classify_and_score_with_groq(
            body.text[:160],
            body.text,
            list(CATEGORIES),
            hint=body.category,
            is_confidential=is_conf,
        )
    else:
        from app.llm.groq_client import get_groq_config
        llm_model = get_groq_config().get('model') or None
    return merge_urgency_with_llm(rules_res, body.category, llm_res, llm_model, emergency_detected=False)


@app.post('/rag/embed')
def rag_embed(body: EmbedInput):
    return {'embeddings': embed_texts(body.texts)}


@app.post('/rag/answer')
def rag_answer(body: RagAnswerInput):
    return generate_grounded_answer(
        body.question,
        [c.model_dump() for c in body.chunks],
        body.universityName,
        [h.model_dump() for h in body.history],
    )
