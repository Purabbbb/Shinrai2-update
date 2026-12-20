import unittest
from app.safety.engine import check_safety


class SafetyEngineTests(unittest.TestCase):
    def test_detects_multilingual_emergencies(self):
        cases = [
            ('I feel suicidal and want to end my life', 'SELF_HARM_SUICIDE'),
            ('कोई मेरी मदद करो आत्महत्या करने का मन कर रहा है', 'SELF_HARM_SUICIDE'),
            ('Student behosh ho gaya hai G block mein ambulance bhejo', 'MEDICAL_EMERGENCY'),
            ('Heavy bleeding and chest pain near library', 'MEDICAL_EMERGENCY'),
            ('Short circuit and sparks in K block lab, aag lag gayi', 'FIRE_ELECTRICAL_HAZARD'),
            ('लैब में धुआं और आग लगी है', 'FIRE_ELECTRICAL_HAZARD'),
            ('Someone has a knife and gave threat to kill', 'VIOLENCE_THREAT'),
            ('Senior students doing ragging ho rahi hai hostel mein', 'HARASSMENT_IMMEDIATE'),
        ]
        for text, expected in cases:
            res = check_safety(text)
            self.assertTrue(res['isEmergency'], f'Expected emergency for: {text}')
            self.assertEqual(res['emergencyType'], expected, f'Wrong type for: {text}')
            self.assertEqual(res['severity'], 'CRITICAL')
            self.assertTrue(len(res['matchedSignals']) > 0)

    def test_handles_spaced_letters_and_typos(self):
        res1 = check_safety('Need help s u i c i d e thoughts')
        self.assertTrue(res1['isEmergency'])
        self.assertEqual(res1['emergencyType'], 'SELF_HARM_SUICIDE')

        res2 = check_safety('Student fanted and is unconsious need ambulence')
        self.assertTrue(res2['isEmergency'])
        self.assertEqual(res2['emergencyType'], 'MEDICAL_EMERGENCY')

    def test_handles_benign_contexts_and_negations(self):
        benign = [
            'My phone died during the lecture in G block',
            'Laptop battery died and dead pixel on projector',
            'No fire in the lab, just AC not cooling',
            'Fire drill scheduled tomorrow in H block',
            'Wi-Fi nahi chal raha hai K block mein',
        ]
        for text in benign:
            res = check_safety(text)
            self.assertFalse(res['isEmergency'], f'Unexpected emergency for: {text}')
            self.assertIsNone(res['emergencyType'])
            self.assertIsNone(res['severity'])


if __name__ == '__main__':
    unittest.main()
