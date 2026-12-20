"""Pairwise weighted token cosine similarity for campus issues & Lost & Found (English, Hinglish, Devanagari)."""
import math
import re
from collections import Counter
from app.classifier.engine import normalize

STOP = set(
    'a an the is are was were be been being have has had this that these those it its there here '
    'to of at in on and or for from with by as my our your please report reported issue problem '
    'near outside inside since very also still after before hai raha nahi mein ka ki ke ko se par '
    'है हैं में का की के को से पर नहीं रहा रही हो गया गई गए'.split()
)
SYNONYMS = {
    'smartboard': 'smartboard', 'interactive': 'smartboard', 'panel': 'smartboard',
    'wifi': 'wifi', 'wi-fi': 'wifi', 'internet': 'wifi', 'network': 'wifi',
    'वाईफाई': 'wifi', 'वाई-फाई': 'wifi', 'इंटरनेट': 'wifi', 'नेटवर्क': 'wifi',
    'erp': 'erp', 'portal': 'erp', 'ईआरपी': 'erp', 'पोर्टल': 'erp',
    'idcard': 'idcard', 'identity': 'idcard',
    'washroom': 'washroom', 'toilet': 'washroom', 'restroom': 'washroom',
    'वॉशरूम': 'washroom', 'टॉयलेट': 'washroom', 'शौचालय': 'washroom',
    'leaking': 'leak', 'leakage': 'leak', 'leaks': 'leak', 'लीक': 'leak',
    'water': 'water', 'paani': 'water', 'pani': 'water', 'पानी': 'water',
    'bijli': 'electricity', 'बिजली': 'electricity',
    'broken': 'damage', 'damaged': 'damage', 'tuta': 'damage', 'toota': 'damage', 'टूटा': 'damage',
    'block': 'block', 'ब्लॉक': 'block',
    'kho': 'lost', 'gaya': 'lost', 'missing': 'lost', 'खो': 'lost', 'गुम': 'lost',
    'mila': 'found', 'मिला': 'found',
}


def tokens(text):
    text = (
        normalize(text)
        .replace('smart board', 'smartboard')
        .replace('id card', 'idcard')
        .replace('wi fi', 'wifi')
        .replace('आईडी कार्ड', 'idcard')
    )
    raw = re.findall(r'[\w\u0900-\u097F]+', text, re.UNICODE)
    return [SYNONYMS.get(word, word) for word in raw if len(word) > 1 and word not in STOP and not word.isdigit()]


def similarity(first, second):
    a, b = tokens(first), tokens(second)
    if len(set(a)) < 2 or len(set(b)) < 2:
        return 0.0

    def vector(words):
        result = Counter(words)
        return {key: 1 + math.log(value) for key, value in result.items()}

    va, vb = vector(a), vector(b)
    dot = sum(value * vb.get(key, 0) for key, value in va.items())
    cosine = dot / (math.sqrt(sum(v * v for v in va.values())) * math.sqrt(sum(v * v for v in vb.values())))
    ba, bb = set(zip(a, a[1:])), set(zip(b, b[1:]))
    dice = 2 * len(ba & bb) / (len(ba) + len(bb)) if ba or bb else 0
    return round(min(1, 0.85 * cosine + 0.15 * dice), 4)
