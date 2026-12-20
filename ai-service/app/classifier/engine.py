"""Data-driven multilingual (English, romanized Hinglish, Devanagari) text rules."""
import json
import re
import unicodedata
from pathlib import Path
from app.settings import RULES

_LEXICON_PATH = Path(__file__).resolve().with_name('lexicon.json')
with _LEXICON_PATH.open(encoding='utf-8') as f:
    LEXICON = json.load(f)

_COMPILED_PATTERNS: dict[str, list[tuple[re.Pattern, int, re.Pattern | None]]] = {}
for _cat, _rules in LEXICON['categories'].items():
    _compiled = []
    for _rule in _rules:
        _pat = re.compile(_rule['pattern'], re.IGNORECASE | re.UNICODE)
        _ctx = re.compile(_rule['requiresContext'], re.IGNORECASE | re.UNICODE) if _rule.get('requiresContext') else None
        _compiled.append((_pat, int(_rule['weight']), _ctx))
    _COMPILED_PATTERNS[_cat] = _compiled

_NEG_BEFORE_RE = re.compile(
    r'(?:^|\s)(?:no|not|never|without|neither|nahi|nahin|mat|नहीं|मत)\s+(?:[\w\u0900-\u097F]+\s+){0,2}$',
    re.IGNORECASE | re.UNICODE,
)
_NEG_AFTER_RE = re.compile(
    r'^\s+(?:nahi|nahin|mat|band|नहीं|मत|बंद)(?:\s|$|[.,!?])',
    re.IGNORECASE | re.UNICODE,
)
_FAULT_PHRASE_RE = re.compile(
    r'\b(?:nahi\s+chal|nahi\s+aa|nahi\s+khul|nahi\s+ho|not\s+working|not\s+cooling|not\s+opening|not\s+turning|not\s+updated|not\s+reflected|not\s+installed)\b'
    r'|(?:नहीं\s+चल|नहीं\s+आ|नहीं\s+खुल|बंद\s+है)',
    re.IGNORECASE | re.UNICODE,
)


def normalize(text):
    return re.sub(r'\s+', ' ', unicodedata.normalize('NFKC', text or '').lower()).strip()


def matches(text, pattern):
    """Find matches while suppressing true negations (preserving Hinglish/Hindi fault phrases)."""
    compiled = pattern if isinstance(pattern, re.Pattern) else re.compile(pattern, re.IGNORECASE | re.UNICODE)
    found = []
    for match in compiled.finditer(text):
        prefix = text[max(0, match.start() - 35):match.start()]
        suffix = text[match.end():min(len(text), match.end() + 30)]
        window = text[max(0, match.start() - 10):min(len(text), match.end() + 35)]
        if _FAULT_PHRASE_RE.search(window):
            found.append(match.group(0))
            continue
        if _NEG_BEFORE_RE.search(prefix) or _NEG_AFTER_RE.search(suffix):
            continue
        found.append(match.group(0))
    return found


def classify(title, description, hint=None):
    text = normalize(f'{title} {description}')
    scores, evidence = {}, {}
    for category, rules in _COMPILED_PATTERNS.items():
        terms = []
        score = 0
        for pattern, weight, ctx_re in rules:
            if ctx_re and not ctx_re.search(text):
                continue
            hits = matches(text, pattern)
            if hits:
                score += weight
                terms.extend(hits[:2])
        scores[category], evidence[category] = score, list(dict.fromkeys(terms))

    ranked = sorted(scores, key=lambda name: (-scores[name], name))
    best, second = ranked[:2]
    warnings = ['Deterministic campus text rules; mentor or admin has final routing authority.']
    if scores[best] == 0:
        category = hint or 'Other / General Query'
        source = 'reporter_hint' if hint else 'unclassified'
        confidence = 0.25 if hint else 0.0
        terms = []
        secondary = []
    else:
        if scores[best] == scores[second] and hint in scores and scores[hint] == scores[best]:
            best = hint
        margin = (scores[best] - scores[second]) / max(scores[best], 1)
        confidence = round(min(0.95, 0.45 + min(scores[best], 10) * 0.035 + max(0, margin) * 0.15), 2)
        category, source, terms = best, 'text_rules', evidence[best]
        secondary = [
            name for name in ranked
            if name != category and scores[name] >= 5 and scores[name] >= scores[best] * 0.5
        ][:2]
        if hint and hint != category:
            warnings.append(f'Text suggests {category}; your selected type ({hint}) is preserved.')
    return {
        'category': category,
        'secondaryCategories': secondary,
        'confidence': confidence,
        'source': source,
        'matchedTerms': terms,
        'method': 'rules',
        'version': RULES['version'],
        'warnings': warnings,
    }
