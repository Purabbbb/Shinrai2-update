import unittest
from app.urgency.engine import urgency


class Phase4ContextTests(unittest.TestCase):
    def test_hostel_night_window_boosts_water_power_security(self):
        # 23:30 IST on a regular day (2026-11-10T23:30:00+05:30)
        night_res = urgency(
            'Hostel / Mess / Warden',
            'No water supply in Boys Hostel and Mess',
            0,
            0,
            created_at='2026-11-10T23:30:00+05:30',
            location_type='hostel',
        )
        day_res = urgency(
            'Hostel / Mess / Warden',
            'No water supply in Boys Hostel and Mess',
            0,
            0,
            created_at='2026-11-10T14:00:00+05:30',
            location_type='hostel',
        )
        self.assertGreater(night_res['score'], day_res['score'])
        self.assertTrue(any(f['name'] == 'Hostel night window' for f in night_res['factors']))

    def test_exam_week_and_lecture_hours_boosts(self):
        # 2026-12-15 10:30 IST is inside End-Semester Examinations AND lecture hours
        exam_res = urgency(
            'ERP Portal / Password / Attendance / Marks',
            'ERP hall ticket not downloading',
            0,
            0,
            created_at='2026-12-15T10:30:00+05:30',
            location_type='academic',
        )
        names = {f['name'] for f in exam_res['factors']}
        self.assertIn('Academic exam week', names)
        self.assertIn('Active lecture hours', names)


if __name__ == '__main__':
    unittest.main()
