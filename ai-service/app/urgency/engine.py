from app.classifier.engine import normalize, matches
from app.settings import RULES


def urgency(category, text, nearby_count, similar_count):
    text = normalize(text)
    safety = matches(text, r'\b(?:danger\w*|unsafe|fire|smoke|spark\w*|short\s*circuit|electric\s*shock|harass\w*|ragging|medical|emergency|urgent)\b')
    severity = matches(text, r'\b(?:broken|completely\s*down|not\s*working|severe|major|overflow\w*|flood\w*|exam\s*tomorrow|deadline|blocked)\b')
    accident = matches(text, r'\b(?:injur\w*|bleeding|fainted|unconscious|fire\s*hazard)\b')
    density_hints = matches(text, r'\b(?:exam|auditorium|lecture\s*hall|lab|hostel|library|main\s*gate|canteen)\b')
    base = RULES['baseUrgency'].get(category, 0.14)

    rows = [
        ('Issue type', base, f'Configured base urgency for {category}.'),
        ('Safety signals', RULES['safetyWeight'] if safety else 0, ', '.join(dict.fromkeys(safety)) or 'No safety keyword matched.'),
        ('Severity signals', RULES['severityWeight'] if severity else 0, ', '.join(dict.fromkeys(severity)) or 'No severity keyword matched.'),
        ('Campus activity proxy', RULES['densityWeight'] * max(min(nearby_count / 10, 1), 0.5 if density_hints else 0),
         f'{nearby_count} open issues in this block; location hints: ' + (', '.join(dict.fromkeys(density_hints)) or 'none') + '.'),
        ('Similar reports', RULES['similarReportsWeight'] * min(similar_count / 5, 1), f'{similar_count} similar reports in same block.'),
        ('Critical hazard indicators', RULES['accidentWeight'] if accident else 0, ', '.join(dict.fromkeys(accident)) or 'No critical hazard matched.'),
    ]
    factors = [{'name': name, 'contribution': round(value, 4), 'reason': reason} for name, value, reason in rows]
    score = round(min(1, sum(row['contribution'] for row in factors)), 2)
    level = 'HIGH' if score >= RULES['highThreshold'] else 'MEDIUM' if score >= RULES['mediumThreshold'] else 'LOW'
    return {
        'score': score,
        'level': level,
        'factors': factors,
        'thresholds': {'medium': RULES['mediumThreshold'], 'high': RULES['highThreshold']},
        'version': RULES['version'],
    }
