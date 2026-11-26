"""Deterministic English + basic Hinglish text rules for university campus issues."""
import re
import unicodedata
from app.settings import RULES

PATTERNS = {
    'Switch / Socket / Electrical': [
        (r'\b(?:switch|socket|plug|wiring|wire|mcb|power\s*outage|bijli|light\s*chali)\b', 5),
        (r'\b(?:spark\w*|short\s*circuit|electric\w*)\b', 5),
    ],
    'Fan / Light / AC / HVAC': [
        (r'\b(?:fan|ceiling\s*fan|tube\s*light|bulb|ac|air\s*condition\w*|cooling|pankha)\b', 5),
        (r'\b(?:ac\s*not\s*working|no\s*cooling|hot\s*classroom)\b', 6),
    ],
    'Furniture / Door / Window / Civil': [
        (r'\b(?:chair|table|desk|bench|seat|window|door|lock|latch|hinge|wall|ceiling|leakage|seepage)\b', 5),
        (r'\b(?:kursi|darwaza|khidki|tuta|broken\s*(?:chair|bench|table|door|window))\b', 5),
    ],
    'Smart Board / Projector / AV': [
        (r'\b(?:smart\s*board|interactive\s*panel|projector|speaker|mic|microphone|hdmi|display)\b', 6),
        (r'\b(?:audio\s*visual|av\s*system|screen\s*not\s*working)\b', 5),
    ],
    'Wi-Fi / Network': [
        (r'\b(?:wi-?fi|wifi|internet|network|lan|ethernet|hotspot|router)\b', 6),
        (r'\b(?:wifi\s*nahi\s*chal\s*raha|net\s*slow|no\s*internet|disconnect\w*)\b', 6),
    ],
    'Computer Lab Equipment': [
        (r'\b(?:lab\s*(?:pc|computer|system)|monitor|keyboard|mouse|printer|scanner)\b', 5),
        (r'\b(?:software\s*not\s*installed|boot\s*error|pc\s*not\s*turning\s*on)\b', 5),
    ],
    'Email / Workspace / LMS Login': [
        (r'\b(?:google\s*workspace|university\s*email|lms|moodle|classroom\s*login|2fa|otp)\b', 6),
    ],
    'ERP Portal / Password / Attendance / Marks': [
        (r'\b(?:erp|portal|password\s*reset|attendance|marks|timetable|course\s*registration)\b', 6),
        (r'\b(?:erp\s*not\s*opening|login\s*problem|forgot\s*password|attendance\s*not\s*updated)\b', 6),
    ],
    'Fee Payment / Receipt / Scholarship': [
        (r'\b(?:fee|fees|payment|receipt|challan|scholarship|refund|transaction)\b', 6),
        (r'\b(?:fee\s*not\s*reflected|payment\s*stuck)\b', 6),
    ],
    'Exam Hall Ticket / Result / Marksheet': [
        (r'\b(?:exam|hall\s*ticket|admit\s*card|result|marksheet|grade\s*card|revaluation)\b', 6),
    ],
    'ID Card Lost / Damaged / Reissue': [
        (r'\b(?:id\s*card|identity\s*card|smart\s*card)\b', 6),
        (r'\b(?:id\s*card\s*kho\s*gaya|lost\s*id|damaged\s*id|reissue\s*id)\b', 7),
    ],
    'Bonafide / Certificate / Transcript': [
        (r'\b(?:bonafide|certificate|transcript|migration|character\s*certificate|data\s*correction|name\s*correction)\b', 6),
    ],
    'Washroom / Housekeeping / Water': [
        (r'\b(?:washroom|toilet|restroom|flush|tap|dustbin|cleaning|housekeeping|sweeping)\b', 5),
        (r'\b(?:drinking\s*water|ro\s*water|water\s*cooler|paani|ganda|dirty)\b', 5),
    ],
    'Hostel / Mess / Warden': [
        (r'\b(?:hostel|mess|food\s*quality|laundry|warden|roommate|hostel\s*room)\b', 6),
        (r'\b(?:khana|mess\s*food)\b', 5),
    ],
    'Library / Canteen / Transport / Sports / Medical': [
        (r'\b(?:library|book\s*issue|canteen|cafeteria|bus|transport|parking|sports|gym|medical|first\s*aid|infirmary)\b', 5),
    ],
    'Harassment / Ragging (Confidential)': [
        (r'\b(?:harass\w*|ragging|bully\w*|stalk\w*|threat\w*|abuse|misconduct)\b', 8),
    ],
    'Safety / Security / Fire Hazard': [
        (r'\b(?:theft|stolen|chori|suspicious|fire|smoke|hazard|security|guard|cctv|gate)\b', 6),
    ],
    'Academic Grievance / Counselling (Confidential)': [
        (r'\b(?:grievance|counselling|counseling|mental\s*health|stress|course\s*feedback|faculty\s*feedback)\b', 6),
    ],
}


def normalize(text):
    return re.sub(r'\s+', ' ', unicodedata.normalize('NFKC', text).lower()).strip()


def matches(text, pattern):
    """Suppress simple explicit negation."""
    found = []
    for match in re.finditer(pattern, text):
        prefix = text[max(0, match.start() - 35):match.start()]
        if re.search(r'\b(?:no|without|never|not|nahi)\s+(?:\w+\s+){0,2}$', prefix):
            # Allow Hinglish phrases like "wifi nahi chal raha" to still match
            if 'nahi chal' not in text[match.start():match.start() + 30]:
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
    warnings = ['Deterministic campus text rules; mentor or admin has final routing authority.']
    if scores[best] == 0:
        category = hint or 'Other / General Query'
        source = 'reporter_hint' if hint else 'unclassified'
        confidence = 0.25 if hint else 0.0
        terms = []
    else:
        if scores[best] == scores[second] and hint in scores and scores[hint] == scores[best]:
            best = hint
        margin = (scores[best] - scores[second]) / max(scores[best], 1)
        confidence = round(min(0.95, 0.45 + min(scores[best], 10) * 0.035 + max(0, margin) * 0.15), 2)
        category, source, terms = best, 'text_rules', evidence[best]
        if hint and hint != category:
            warnings.append(f'Text suggests {category}; your selected type ({hint}) is preserved.')
    return {
        'category': category,
        'confidence': confidence,
        'source': source,
        'matchedTerms': terms,
        'method': 'deterministic_text_rules',
        'version': RULES['version'],
        'warnings': warnings,
    }
