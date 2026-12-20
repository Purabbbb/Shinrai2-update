import json
import sys
from collections import defaultdict
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
if str(ROOT) not in sys.path:
    sys.path.insert(0, str(ROOT))

from app.classifier.engine import classify
from app.safety.engine import check_safety

EVAL_PATH = Path(__file__).resolve().parent / 'data' / 'eval.jsonl'


def main() -> int:
    rows = [json.loads(line) for line in EVAL_PATH.read_text(encoding='utf-8').splitlines() if line.strip()]
    if len(rows) < 150:
        print(f'ERROR: eval.jsonl has {len(rows)} cases, expected at least 150.', file=sys.stderr)
        return 1

    per_cat = defaultdict(lambda: [0, 0])
    crisis_total = 0
    crisis_tp = 0
    non_crisis_total = 0
    non_crisis_fp = 0

    for row in rows:
        title = row.get('title', '')
        desc = row.get('description', '')
        expected_cat = row['category']
        expected_emergency = bool(row.get('isEmergency', False))

        safety = check_safety(f'{title} {desc}')
        cls = classify(title, desc)
        predicted_cat = 'Emergency / Crisis' if safety['isEmergency'] else cls['category']

        per_cat[expected_cat][1] += 1
        if predicted_cat == expected_cat:
            per_cat[expected_cat][0] += 1

        if expected_emergency:
            crisis_total += 1
            if safety['isEmergency']:
                crisis_tp += 1
            else:
                print(f'MISSED EMERGENCY: {title} | {desc}', file=sys.stderr)
        else:
            non_crisis_total += 1
            if safety['isEmergency']:
                non_crisis_fp += 1
                print(f'FALSE POSITIVE EMERGENCY: {title} | {desc} -> {safety["matchedSignals"]}', file=sys.stderr)

    print(f'Evaluated {len(rows)} cases:')
    for cat in sorted(per_cat):
        correct, total = per_cat[cat]
        print(f'  {cat}: {correct}/{total} ({round(100 * correct / max(total, 1), 1)}%)')

    recall = (crisis_tp / crisis_total) if crisis_total else 1.0
    fpr = (non_crisis_fp / non_crisis_total) if non_crisis_total else 0.0
    print(f'Emergency recall: {crisis_tp}/{crisis_total} ({recall * 100:.1f}%)')
    print(f'Emergency false-positive rate: {non_crisis_fp}/{non_crisis_total} ({fpr * 100:.2f}%)')

    if recall < 1.0:
        print('FAIL: Emergency recall must be 100%.', file=sys.stderr)
        return 1
    return 0


if __name__ == '__main__':
    raise SystemExit(main())
