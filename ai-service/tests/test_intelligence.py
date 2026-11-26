import unittest
import sys
from pathlib import Path
sys.path.insert(0, str(Path(__file__).resolve().parents[1]))
from app.classifier.engine import classify
from app.duplicate.engine import similarity
from app.urgency.engine import urgency

class IntelligenceTests(unittest.TestCase):
    def test_all_categories(self):
        cases = {'Pothole': 'Large pothole on road', 'Damaged Road': 'Cracked road surface',
                 'Garbage': 'Garbage overflowing near market', 'Water Leakage': 'Water pipe is leaking',
                 'Broken Streetlight': 'Street light not working', 'Drainage': 'Blocked drain near park',
                 'Traffic Obstruction': 'Illegal parking blocking the road', 'Accident': 'A bus collision at the junction'}
        for expected, title in cases.items():
            with self.subTest(category=expected):
                result = classify(title, 'The problem has been observed and needs attention.')
                self.assertEqual(result['category'], expected)
                self.assertEqual(result['source'], 'text_rules')
                self.assertGreater(result['confidence'], 0)
                self.assertLess(result['confidence'], 1)

    def test_unrecognized_and_hint_are_honest(self):
        self.assertEqual(classify('Something unusual', 'I noticed an unexplained condition nearby.')['confidence'], 0)
        hint = classify('Something unusual', 'I noticed an unexplained condition nearby.', 'Other')
        self.assertEqual(hint['source'], 'citizen_hint')
        self.assertEqual(hint['confidence'], 0.25)
        mismatch = classify('Garbage in the park', 'Rubbish bags have been dumped outside the entrance.', 'Pothole')
        self.assertEqual(mismatch['category'], 'Garbage')
        self.assertTrue(any('preserved' in warning for warning in mismatch['warnings']))

    def test_negated_accidents_do_not_create_accident_priority(self):
        result = classify('Pothole outside park', 'There is no accident and no injury. A small pothole is visible.')
        self.assertEqual(result['category'], 'Pothole')
        score = urgency('Pothole', 'Small pothole. No accident and no injuries.', 0, 0)
        self.assertEqual(score['level'], 'LOW')
        self.assertEqual(score['factors'][-1]['contribution'], 0)

    def test_urgency_is_variable_and_bounded(self):
        low = urgency('Garbage', 'A few garbage bags next to a quiet lane.', 0, 0)
        high = urgency('Accident', 'Major collision; people trapped and injured at a busy school junction.', 30, 10)
        self.assertEqual(low['level'], 'LOW')
        self.assertEqual(high['level'], 'HIGH')
        self.assertEqual(high['score'], 1)
        self.assertGreater(high['score'], low['score'])
        base = urgency('Pothole', 'Pothole at road', 0, 0)
        crowd = urgency('Pothole', 'Pothole at road', 10, 5)
        self.assertGreater(crowd['score'], base['score'])
        self.assertIn('Not measured population density', crowd['factors'][3]['reason'])

    def test_similarity_is_normalized_and_pairwise(self):
        first = 'Garbage bags overflowing outside the market entrance'
        self.assertEqual(similarity(first, first.upper() + '!!!'), 1)
        self.assertGreater(similarity(first, 'Rubbish bags overflow outside market entrance'), 0.64)
        self.assertLess(similarity(first, 'Broken streetlight beside a school on an empty road'), 0.3)
        self.assertEqual(similarity('please report issue', 'please report issue'), 0)
        self.assertEqual(similarity('water pipe leaking', 'water pipe leaking'), 1)

if __name__ == '__main__':
    unittest.main()
