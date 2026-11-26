"""Deterministic English text rules, with an explicit citizen-hint fallback."""
import re
import unicodedata
from app.settings import RULES

PATTERNS = {
    'Pothole': [(r'\bpot\s*holes?\b', 5), (r'\b(?:hole|crater)s? (?:in|on) (?:the )?road\b', 4)],
    'Damaged Road': [(r'\b(?:damaged|broken|cracked|crumbling|uneven) (?:road|pavement|asphalt)\b', 5), (r'\broad (?:damage|cracks?|surface)\b', 3)],
    'Garbage': [(r'\b(?:garbage|rubbish|trash|litter|dumping|waste)\b', 4), (r'\boverflowing (?:bin|dustbin)s?\b', 5)],
    'Water Leakage': [(r'\b(?:water|pipe|pipeline|hydrant)\b.{0,35}\b(?:leak\w*|burst|broken)\b', 5), (r'\b(?:leak\w*|burst|broken)\b.{0,25}\b(?:pipe|pipeline|hydrant)\b', 5)],
    'Broken Streetlight': [(r'\bstreet\s*(?:light|lamp)s?\b', 5), (r'\blamp\s*post\b', 4)],
    'Drainage': [(r'\b(?:drain|drainage|sewer|sewage|waterlogging|waterlogged)\b', 4), (r'\bblocked (?:gutter|culvert)\b', 5)],
    'Traffic Obstruction': [(r'\b(?:traffic|road|lane) (?:obstruct\w*|block\w*|jam\w*)\b', 5), (r'\b(?:blocked|blocking|obstructing) (?:the )?(?:road|traffic|lane)\b', 5), (r'\billegal parking\b', 4)],
    'Accident': [(r'\b(?:accident|collision|crash|overturned)\b', 6), (r'\b(?:vehicle|car|bus|bike) (?:hit|struck)\b', 5)],
}

def normalize(text):
    return re.sub(r'\s+', ' ', unicodedata.normalize('NFKC', text).lower()).strip()

def matches(text, pattern):
    """Suppress simple explicit negation; this is not full language understanding."""
    found = []
    for match in re.finditer(pattern, text):
        prefix = text[max(0, match.start() - 35):match.start()]
        if re.search(r'\b(?:no|without|never|not)\s+(?:\w+\s+){0,2}$', prefix):
            continue
        found.append(match.group(0))
    return found

def classify(title, description, hint=None):
    text = normalize(title + ' ' + description)
    scores, evidence = {}, {}
    for category, patterns in PATTERNS.items():
        terms = []
        score = 0
        for pattern, weight in patterns:
            hits = matches(text, pattern)
            if hits:
                score += weight
                terms.extend(hits[:2])
        scores[category], evidence[category] = score, list(dict.fromkeys(terms))
    ranked = sorted(scores, key=lambda name: (-scores[name], name))
    best, second = ranked[:2]
    warnings = ['Prototype text rules; confidence measures rule support, not validated model accuracy.', 'Images and videos are retained as evidence, not visually analyzed.']
    if scores[best] == 0:
        category, source, confidence = hint or 'Other', 'citizen_hint' if hint else 'unclassified', 0.25 if hint else 0.0
        warnings.append('No category-specific text signal was found. Human review is needed.')
        terms = []
    else:
        if scores[best] == scores[second] and hint in scores and scores[hint] == scores[best]:
            best = hint
        margin = (scores[best] - scores[second]) / max(scores[best], 1)
        confidence = round(min(0.95, 0.42 + min(scores[best], 10) * 0.035 + max(0, margin) * 0.18), 2)
        category, source, terms = best, 'text_rules', evidence[best]
        if scores[second] > 0 and margin < 0.3:
            warnings.append('Several issue types match; the category is uncertain.')
        if hint and hint != category:
            warnings.append(f'Text suggests {category}; your original selection ({hint}) is preserved separately.')
    return {'category': category, 'confidence': confidence, 'source': source, 'matchedTerms': terms,
            'method': 'deterministic_text_rules', 'version': RULES['version'], 'warnings': warnings}
