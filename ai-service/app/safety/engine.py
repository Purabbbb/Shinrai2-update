import json
import re
import unicodedata
from pathlib import Path

_LEXICON_PATH = Path(__file__).resolve().with_name('lexicon.json')
with _LEXICON_PATH.open(encoding='utf-8') as f:
    SAFETY_LEXICON = json.load(f)

PRIORITY_ORDER = [
    'SELF_HARM_SUICIDE',
    'MEDICAL_EMERGENCY',
    'FIRE_ELECTRICAL_HAZARD',
    'VIOLENCE_THREAT',
    'HARASSMENT_IMMEDIATE',
]

_BENIGN_RES = [re.compile(p, re.IGNORECASE) for p in SAFETY_LEXICON.get('benignContexts', [])]
_NEGATIONS = set(SAFETY_LEXICON.get('negationWords', []))


def _collapse_spaced_letters(text: str) -> str:
    """Collapse spaced-out single ASCII letters like 's u i c i d e' -> 'suicide'."""
    def repl(match: re.Match) -> str:
        return re.sub(r'\s+', '', match.group(0))
    return re.sub(r'(?<![a-z0-9])(?:[a-z]\s+){2,}[a-z](?![a-z0-9])', repl, text, flags=re.IGNORECASE)


def _normalize_for_safety(text: str) -> str:
    cleaned = unicodedata.normalize('NFKC', text or '').lower()
    cleaned = re.sub(r'\s+', ' ', cleaned).strip()
    collapsed = _collapse_spaced_letters(cleaned)
    return collapsed


def _strip_benign_contexts(text: str) -> str:
    masked = text
    for pattern in _BENIGN_RES:
        masked = pattern.sub(' ', masked)
    return re.sub(r'\s+', ' ', masked).strip()


def _is_negated(text: str, start_idx: int, end_idx: int) -> bool:
    before = text[max(0, start_idx - 35):start_idx]
    before_tokens = re.findall(r'[\w\u0900-\u097F]+', before)
    if any(tok in _NEGATIONS for tok in before_tokens[-3:]):
        return True
    after = text[end_idx:min(len(text), end_idx + 25)]
    after_tokens = re.findall(r'[\w\u0900-\u097F]+', after)
    if after_tokens and after_tokens[0] in {'nahi', 'nahin', 'नहीं'}:
        return True
    return False


def _compile_phrase_regex(phrase: str) -> re.Pattern:
    escaped = re.escape(phrase.lower())
    # Allow flexible whitespace inside multi-word phrases
    escaped = escaped.replace(r'\ ', r'\s+')
    # Word boundaries for ASCII; Unicode-safe boundaries for Devanagari
    if re.search(r'[\u0900-\u097F]', phrase):
        return re.compile(rf'(?<![\w\u0900-\u097F]){escaped}(?![\w\u0900-\u097F])', re.UNICODE)
    return re.compile(rf'\b{escaped}\b', re.IGNORECASE)


_COMPILED_CATEGORIES: dict[str, list[tuple[str, re.Pattern]]] = {
    cat: [(phrase, _compile_phrase_regex(phrase)) for phrase in cfg['phrases']]
    for cat, cfg in SAFETY_LEXICON['categories'].items()
}


def check_safety(text: str) -> dict:
    normalized = _normalize_for_safety(text)
    masked = _strip_benign_contexts(normalized)
    if not masked:
        return {
            'isEmergency': False,
            'emergencyType': None,
            'matchedSignals': [],
            'severity': None,
        }

    matched_by_cat: dict[str, list[str]] = {}
    for cat in PRIORITY_ORDER:
        hits: list[str] = []
        for phrase, regex in _COMPILED_CATEGORIES.get(cat, []):
            for match in regex.finditer(masked):
                if _is_negated(masked, match.start(), match.end()):
                    continue
                if phrase not in hits:
                    hits.append(phrase)
        if hits:
            matched_by_cat[cat] = hits

    if not matched_by_cat:
        return {
            'isEmergency': False,
            'emergencyType': None,
            'matchedSignals': [],
            'severity': None,
        }

    primary_type = next(cat for cat in PRIORITY_ORDER if cat in matched_by_cat)
    all_signals: list[str] = []
    for cat in PRIORITY_ORDER:
        for sig in matched_by_cat.get(cat, []):
            if sig not in all_signals:
                all_signals.append(sig)

    return {
        'isEmergency': True,
        'emergencyType': primary_type,
        'matchedSignals': all_signals[:15],
        'severity': 'CRITICAL',
    }
