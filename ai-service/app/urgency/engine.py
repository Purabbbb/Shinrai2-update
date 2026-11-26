import re
from app.classifier.engine import normalize, matches
from app.settings import RULES

def urgency(category, text, nearby_count, similar_count):
    text = normalize(text)
    safety = matches(text, r'\b(?:danger\w*|unsafe|injur\w*|children|school|hospital|electric shock|exposed wire\w*)\b')
    severity = matches(text, r'\b(?:large|deep|severe|major|overflow\w*|flood\w*|burst|impassable|collapsed|urgent)\b')
    accident = matches(text, r'\b(?:accident|collision|crash|bleeding|trapped|unconscious|overturned)\b')
    density_hints = matches(text, r'\b(?:market|school|hospital|junction|station|crowded|busy)\b')
    rows = [
        ('Issue type', RULES['baseUrgency'][category], f'Configured base for {category}.'),
        ('Safety signals', RULES['safetyWeight'] if safety else 0, ', '.join(dict.fromkeys(safety)) or 'No safety keyword matched.'),
        ('Severity signals', RULES['severityWeight'] if severity else 0, ', '.join(dict.fromkeys(severity)) or 'No severity keyword matched.'),
        ('Location activity proxy', RULES['densityWeight'] * max(min(nearby_count / 10, 1), 0.5 if density_hints else 0), f'{nearby_count} nearby open reports; place hints: ' + (', '.join(dict.fromkeys(density_hints)) or 'none') + '. Not measured population density.'),
        ('Similar reports', RULES['similarReportsWeight'] * min(similar_count / 5, 1), f'{similar_count} text-and-distance matches.'),
        ('Accident indicators', RULES['accidentWeight'] if accident else 0, ', '.join(dict.fromkeys(accident)) or 'No accident keyword matched.'),
    ]
    factors = [{'name': name, 'contribution': round(value, 4), 'reason': reason} for name, value, reason in rows]
    score = round(min(1, sum(row['contribution'] for row in factors)), 2)
    level = 'HIGH' if score >= RULES['highThreshold'] else 'MEDIUM' if score >= RULES['mediumThreshold'] else 'LOW'
    return {'score': score, 'level': level, 'factors': factors, 'thresholds': {'medium': RULES['mediumThreshold'], 'high': RULES['highThreshold']}, 'version': RULES['version']}
