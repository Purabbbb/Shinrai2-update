import base64
import unittest
import sys
from pathlib import Path
sys.path.insert(0, str(Path(__file__).resolve().parents[1]))
from app.accident.engine import screen_video

def frame(time, values):
    return {'time': time, 'pixels': base64.b64encode(bytes(values)).decode()}

class VideoTests(unittest.TestCase):
    def test_static_and_uniform_fade_do_not_invent_an_accident(self):
        static = screen_video([frame(i, [80] * 576) for i in range(4)], 3)
        fade = screen_video([frame(i, [i * 60] * 576) for i in range(4)], 3)
        self.assertEqual(static['events'], [])
        self.assertEqual(fade['events'], [])
        self.assertFalse(static['trainedModel'])
        self.assertIn('does not establish', static['summary'])

    def test_spatial_motion_returns_actual_timestamps_and_bounded_scores(self):
        result = screen_video([frame(0, [0] * 576), frame(1, [0] * 576), frame(2, [255] * 240 + [0] * 336), frame(3, [255] * 240 + [0] * 336)], 3)
        self.assertTrue(result['events'])
        self.assertEqual(result['events'][0]['time'], 2)
        self.assertTrue(0 <= result['events'][0]['score'] <= 1)
        self.assertEqual(result['label'], 'Prototype Detection')
        self.assertIn('not accident probability', result['limitations'][0])

    def test_malformed_samples_and_timestamps_are_rejected(self):
        with self.assertRaises(ValueError):
            screen_video([frame(0, [0]), frame(1, [0]), frame(2, [0])], 2)
        with self.assertRaises(ValueError):
            screen_video([frame(0, [0] * 576), frame(1, [0] * 576), frame(1, [0] * 576)], 2)

if __name__ == '__main__':
    unittest.main()
