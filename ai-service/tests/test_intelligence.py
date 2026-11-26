import unittest
from app.classifier.engine import classify
from app.duplicate.engine import similarity
from app.urgency.engine import urgency
from app.rag.engine import generate_grounded_answer


class CampusIntelligenceTests(unittest.TestCase):
    def test_classifier_campus_and_hinglish(self):
        res1 = classify('Wi-Fi nahi chal raha', 'Hostel 1 room 204 me wifi nahi chal raha since morning')
        self.assertEqual(res1['category'], 'Wi-Fi / Network')

        res2 = classify('ID card kho gaya', 'My university id card kho gaya near library')
        self.assertEqual(res2['category'], 'ID Card Lost / Damaged / Reissue')

        res3 = classify('Smartboard issue', 'Interactive panel in room A-101 has no HDMI display')
        self.assertEqual(res3['category'], 'Smart Board / Projector / AV')

        res4 = classify('ERP not opening', 'ERP portal login problem after password reset')
        self.assertEqual(res4['category'], 'ERP Portal / Password / Attendance / Marks')

    def test_duplicate_similarity_with_synonyms(self):
        score = similarity(
            'Smartboard interactive panel not working in room 101',
            'Smart board display not working in room 101',
        )
        self.assertGreater(score, 0.5)

    def test_urgency_high_for_ragging_or_hazard(self):
        res = urgency('Harassment / Ragging (Confidential)', 'Urgent ragging complaint in hostel', 1, 0)
        self.assertEqual(res['level'], 'HIGH')

    def test_rag_fallback_and_unanswered(self):
        no_hit = generate_grounded_answer('What is the moon distance?', [], 'Manavratna University')
        self.assertFalse(no_hit['found'])

        hit = generate_grounded_answer(
            'How to reset ERP password?',
            [{'title': 'ERP Login Guide', 'body': 'Click Forgot Password on the ERP portal.'}],
            'Manavratna University',
        )
        self.assertTrue(hit['found'])
        self.assertIn('ERP Login Guide', hit['answer'])


if __name__ == '__main__':
    unittest.main()
