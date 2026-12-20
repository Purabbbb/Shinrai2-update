import unittest
from app.classifier.engine import classify
from app.duplicate.engine import similarity
from app.urgency.engine import urgency


class Phase3RulesTests(unittest.TestCase):
    def test_hinglish_and_devanagari_classification(self):
        r1 = classify('Paani bhar gaya', 'G block corridor mein pani bhar gaya hai aur paani leak ho raha hai')
        self.assertEqual(r1['category'], 'Washroom / Housekeeping / Water')

        r2 = classify('वाईफाई नहीं चल रहा', 'के ब्लॉक में वाई-फाई और इंटरनेट बिल्कुल नहीं चल रहा है')
        self.assertEqual(r2['category'], 'Wi-Fi / Network')

        r3 = classify('आईडी कार्ड खो गया', 'मेरा आईडी कार्ड एल ब्लॉक लिफ्ट के पास गुम हो गया है')
        self.assertEqual(r3['category'], 'ID Card Lost / Damaged / Reissue')

    def test_generic_word_traps_require_context(self):
        r_res = classify('As a result of delay', 'As a result, the bench is broken in room 102')
        self.assertNotEqual(r_res['category'], 'Exam Hall Ticket / Result / Marksheet')

        r_disp = classify('Notice display', 'The notice display board on the wall has fallen down')
        self.assertNotEqual(r_disp['category'], 'Smart Board / Projector / AV')

        r_sec = classify('Security deposit refund', 'My hostel security deposit refund has not arrived')
        self.assertNotEqual(r_sec['category'], 'Safety / Security / Fire Hazard')

    def test_water_near_electrical_adds_safety_signal(self):
        u_plain = urgency('Washroom / Housekeeping / Water', 'Water leaking from tap in washroom', 0, 0)
        u_elec = urgency('Washroom / Housekeeping / Water', 'Paani leak ho raha hai electrical switch board ke paas', 0, 0)
        self.assertGreater(u_elec['score'], u_plain['score'])
        safety_factor = next(f for f in u_elec['factors'] if f['name'] == 'Safety signals')
        self.assertGreater(safety_factor['contribution'], 0)

    def test_devanagari_duplicate_similarity(self):
        s = similarity(
            'के ब्लॉक में वाईफाई नहीं चल रहा है',
            'K block mein wifi nahi chal raha hai',
        )
        self.assertGreater(s, 0.35)


if __name__ == '__main__':
    unittest.main()
