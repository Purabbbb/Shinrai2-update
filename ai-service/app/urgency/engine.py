from app.classifier.engine import normalize, matches
from app.context.engine import evaluate_time_context
from app.settings import RULES


def urgency(category, text, nearby_count, similar_count, created_at=None, location_type=None):
    text = normalize(text)
    safety = matches(text, r'\b(?:danger\w*|unsafe|fire|smoke|spark\w*|short\s*circuit|electric\s*shock|harass\w*|ragging|medical|emergency|urgent)\b')
    water_leak = matches(text, r'\b(?:water|paani|pani|leak\w*|seepage|overflow\w*|flood\w*)\b|(?<![\w\u0900-\u097F])(?:पानी|लीक)(?![\w\u0900-\u097F])')
    electrical_near = matches(text, r'\b(?:switch|socket|plug|wiring|wire|mcb|electric\w*|panel|power|bijli|taar)\b|(?<![\w\u0900-\u097F])(?:बिजली|स्विच|सॉकेट|तार)(?![\w\u0900-\u097F])')
    if water_leak and electrical_near:
        safety = list(dict.fromkeys([*safety, 'water near electrical equipment']))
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
    rows.extend(evaluate_time_context(category, text, created_at=created_at, location_type=location_type))
    factors = [{'name': name, 'contribution': round(value, 4), 'reason': reason} for name, value, reason in rows]
    score = round(min(1, sum(row['contribution'] for row in factors)), 2)
    level = 'HIGH' if score >= RULES['highThreshold'] else 'MEDIUM' if score >= RULES['mediumThreshold'] else 'LOW'
    return {
        'score': score,
        'level': level,
        'factors': factors,
        'thresholds': {'medium': RULES['mediumThreshold'], 'high': RULES['highThreshold']},
        'method': 'rules',
        'model': None,
        'version': RULES['version'],
    }


SAFETY_CATEGORIES = {
    'Harassment / Ragging (Confidential)',
    'Safety / Security / Fire Hazard',
    'Emergency / Crisis',
    'Academic Grievance / Counselling (Confidential)',
}


def merge_urgency_with_llm(
    rules_result: dict,
    category: str,
    llm_result: dict | None,
    llm_model: str | None,
    emergency_detected: bool = False,
) -> dict:
    if not llm_result:
        return rules_result

    factors = list(rules_result['factors'])
    has_safety_signal = any(
        f['name'] in ('Safety signals', 'Critical hazard indicators') and f['contribution'] > 0
        for f in factors
    )
    has_safety_floor = has_safety_signal or (category in SAFETY_CATEGORIES) or emergency_detected

    llm_score = float(llm_result.get('urgencyScore', rules_result['score']))
    rules_score = float(rules_result['score'])

    if has_safety_floor:
        merged_score = max(rules_score, llm_score)
        blend_note = 'Safety floor preserved: max(rules, LLM).'
    else:
        merged_score = 0.4 * rules_score + 0.6 * llm_score
        blend_note = 'Weighted blend: 0.4*rules + 0.6*LLM.'

    suspected = bool(llm_result.get('suspectedEmergency', False))
    if suspected and not emergency_detected:
        merged_score = max(merged_score, float(RULES['highThreshold']))

    merged_score = round(min(1.0, max(0.0, merged_score)), 2)
    level = 'HIGH' if merged_score >= RULES['highThreshold'] else 'MEDIUM' if merged_score >= RULES['mediumThreshold'] else 'LOW'

    reasons = llm_result.get('reasons') or []
    reason_text = '; '.join(reasons[:2]) if reasons else blend_note
    factors.append({
        'name': 'LLM assessment',
        'contribution': round(llm_score, 4),
        'reason': f'{blend_note} {reason_text}'.strip(),
    })
    if suspected and not emergency_detected:
        factors.append({
            'name': 'LLM suspected emergency',
            'contribution': round(float(RULES['highThreshold']), 4),
            'reason': 'Flagged for human review (not auto-CRITICAL).',
        })

    return {
        'score': merged_score,
        'level': level,
        'factors': factors,
        'thresholds': rules_result['thresholds'],
        'method': 'llm+rules',
        'model': llm_model,
        'version': rules_result['version'],
    }
