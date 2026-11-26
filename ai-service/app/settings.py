"""Versioned prototype rules; changes apply after restarting the AI service."""
import json
import os
from pathlib import Path

CONFIG_PATH = Path(os.environ.get('SHINRAI_AI_RULES') or Path(__file__).with_name('rules.json'))
RULES = json.loads(CONFIG_PATH.read_text(encoding='utf-8'))
CATEGORIES = tuple(RULES['baseUrgency'])
if not 0 <= RULES['mediumThreshold'] < RULES['highThreshold'] <= 1:
    raise ValueError('Invalid urgency thresholds')
if any(not 0 <= value <= 1 for value in RULES['baseUrgency'].values()):
    raise ValueError('Invalid category urgency weight')
for key in ('safetyWeight', 'severityWeight', 'densityWeight', 'similarReportsWeight', 'accidentWeight'):
    if not 0 <= RULES[key] <= 1:
        raise ValueError(f'Invalid {key}')
