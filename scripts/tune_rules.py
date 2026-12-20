#!/usr/bin/env python3
"""Propose lexicon.json and rules.json updates from exported AiOverride records.

This tool ONLY prints a unified diff proposal and NEVER auto-applies changes.
"""
import argparse
from collections import Counter
import difflib
import json
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
RULES_PATH = ROOT / 'ai-service' / 'app' / 'rules.json'
LEXICON_PATH = ROOT / 'ai-service' / 'app' / 'classifier' / 'lexicon.json'


def load_overrides(path: Path) -> list[dict]:
    raw = path.read_text(encoding='utf-8').strip()
    if not raw:
        return []
    if raw.startswith('['):
        return json.loads(raw)
    return [json.loads(line) for line in raw.splitlines() if line.strip()]


def propose_diffs(overrides: list[dict]) -> str:
    rules_raw = RULES_PATH.read_text(encoding='utf-8')
    rules = json.loads(rules_raw)
    proposed_rules = json.loads(rules_raw)

    prio_counts = Counter()
    cat_confusions = Counter()
    for row in overrides:
        ai_u = row.get('aiUrgency')
        fin_u = row.get('finalPriority')
        if ai_u and fin_u and ai_u != fin_u:
            prio_counts[(row.get('finalCategory') or row.get('aiCategory'), ai_u, fin_u)] += 1
        ai_c = row.get('aiCategory')
        fin_c = row.get('finalCategory')
        if ai_c and fin_c and ai_c != fin_c:
            cat_confusions[(ai_c, fin_c)] += 1

    for (cat, ai_u, fin_u), count in prio_counts.items():
        if count >= 3 and cat in proposed_rules.get('baseUrgency', {}):
            cur = float(proposed_rules['baseUrgency'][cat])
            delta = 0.05 if fin_u == 'HIGH' else -0.04 if fin_u == 'LOW' else 0.0
            proposed_rules['baseUrgency'][cat] = round(min(0.95, max(0.1, cur + delta)), 2)

    proposed_raw = json.dumps(proposed_rules, indent=2) + '\n'
    diff = list(difflib.unified_diff(
        rules_raw.splitlines(keepends=True),
        proposed_raw.splitlines(keepends=True),
        fromfile='a/ai-service/app/rules.json',
        tofile='b/ai-service/app/rules.json',
    ))

    report = []
    if cat_confusions:
        report.append('# Top Category Confusion Pairs (manual lexicon review recommended):')
        for (ai_c, fin_c), count in cat_confusions.most_common(10):
            report.append(f'#   {ai_c} -> {fin_c}: {count} overrides')
        report.append('')
    if diff:
        report.extend(line.rstrip('\n') for line in diff)
    else:
        report.append('# No baseUrgency threshold adjustments proposed (need >= 3 consistent priority overrides per category).')
    return '\n'.join(report)


def main():
    parser = argparse.ArgumentParser(description='Propose rules/lexicon diff from AI overrides (never auto-applies).')
    parser.add_argument('--input', required=True, help='Path to exported overrides JSON or JSONL file.')
    args = parser.parse_args()
    overrides = load_overrides(Path(args.input))
    print(propose_diffs(overrides))


if __name__ == '__main__':
    main()
