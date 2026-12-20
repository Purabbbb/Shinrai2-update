import json
import os
import unittest
from unittest.mock import MagicMock, patch
import httpx

from app.llm.groq_client import (
    classify_and_score_with_groq,
    redact_pii,
    reset_runtime_state,
)
from app.settings import CATEGORIES
from app.urgency.engine import merge_urgency_with_llm, urgency


class GroqClientTests(unittest.TestCase):
    def setUp(self):
        reset_runtime_state()
        self._env = dict(os.environ)
        os.environ['LLM_ENABLED'] = 'true'
        os.environ['GROQ_API_KEY'] = 'test-key-not-real'
        os.environ['GROQ_MODEL'] = 'llama-3.3-70b-versatile'
        os.environ['GROQ_TIMEOUT_SECONDS'] = '2'
        os.environ['ALLOW_LLM_FOR_CONFIDENTIAL'] = 'false'

    def tearDown(self):
        os.environ.clear()
        os.environ.update(self._env)
        reset_runtime_state()

    def test_pii_redaction(self):
        raw = 'Contact purab@manavrachna.edu.in or +91 9876543210 roll 2K23CSUN01267 emp FAC-201'
        cleaned = redact_pii(raw)
        self.assertNotIn('purab@manavrachna.edu.in', cleaned)
        self.assertNotIn('9876543210', cleaned)
        self.assertNotIn('2K23CSUN01267', cleaned)
        self.assertNotIn('FAC-201', cleaned)
        self.assertIn('[REDACTED_EMAIL]', cleaned)
        self.assertIn('[REDACTED_PHONE]', cleaned)
        self.assertIn('[REDACTED_ID]', cleaned)

    @patch('app.llm.groq_client.httpx.Client')
    def test_confidential_is_skipped_by_default(self, mock_client_cls):
        res, model = classify_and_score_with_groq(
            'Harassment issue',
            'Someone is harassing me in hostel',
            list(CATEGORIES),
            is_confidential=True,
        )
        self.assertIsNone(res)
        self.assertIsNone(model)
        mock_client_cls.assert_not_called()

    @patch('app.llm.groq_client.httpx.Client')
    def test_cache_hit_avoids_duplicate_call(self, mock_client_cls):
        payload = {
            'category': 'Wi-Fi / Network',
            'secondaryCategories': [],
            'confidence': 0.91,
            'urgencyScore': 0.55,
            'urgencyLevel': 'MEDIUM',
            'reasons': ['Campus Wi-Fi down'],
            'detectedLanguage': 'en',
            'suspectedEmergency': False,
        }
        mock_resp = MagicMock(status_code=200)
        mock_resp.json.return_value = {'choices': [{'message': {'content': json.dumps(payload)}}]}
        mock_client = MagicMock()
        mock_client.post.return_value = mock_resp
        mock_client_cls.return_value.__enter__.return_value = mock_client

        r1, m1 = classify_and_score_with_groq('Wifi down', 'Wifi is not working in G block', list(CATEGORIES))
        r2, m2 = classify_and_score_with_groq('Wifi down', 'Wifi is not working in G block', list(CATEGORIES))
        self.assertEqual(r1['category'], 'Wi-Fi / Network')
        self.assertEqual(r2['category'], 'Wi-Fi / Network')
        self.assertEqual(m1, 'llama-3.3-70b-versatile')
        self.assertEqual(m2, 'llama-3.3-70b-versatile')
        self.assertEqual(mock_client.post.call_count, 1)

    @patch('app.llm.groq_client.time.sleep', return_value=None)
    @patch('app.llm.groq_client.httpx.Client')
    def test_timeout_429_malformed_and_schema_violation(self, mock_client_cls, _sleep):
        mock_client = MagicMock()
        mock_client_cls.return_value.__enter__.return_value = mock_client

        # Timeout
        mock_client.post.side_effect = httpx.TimeoutException('timeout')
        res, _ = classify_and_score_with_groq('A', 'Timeout test case', list(CATEGORIES))
        self.assertIsNone(res)

        # 429 retry then fail
        mock_client.post.side_effect = None
        mock_client.post.return_value = MagicMock(status_code=429)
        res, _ = classify_and_score_with_groq('B', 'Rate limit test case', list(CATEGORIES))
        self.assertIsNone(res)

        # Malformed JSON
        bad_json = MagicMock(status_code=200)
        bad_json.json.return_value = {'choices': [{'message': {'content': '{not-json'}}]}
        mock_client.post.return_value = bad_json
        res, _ = classify_and_score_with_groq('C', 'Malformed json test case', list(CATEGORIES))
        self.assertIsNone(res)

        # Schema violation (unknown category)
        bad_schema = MagicMock(status_code=200)
        bad_schema.json.return_value = {
            'choices': [{'message': {'content': json.dumps({
                'category': 'Invented Category',
                'secondaryCategories': [],
                'confidence': 0.9,
                'urgencyScore': 0.5,
                'urgencyLevel': 'MEDIUM',
                'reasons': [],
                'detectedLanguage': 'en',
                'suspectedEmergency': False,
            })}}]
        }
        mock_client.post.return_value = bad_schema
        res, _ = classify_and_score_with_groq('D', 'Schema violation test case', list(CATEGORIES))
        self.assertIsNone(res)

    @patch('app.llm.groq_client.time.sleep', return_value=None)
    @patch('app.llm.groq_client.httpx.Client')
    def test_circuit_breaker_opens_after_five_failures(self, mock_client_cls, _sleep):
        mock_client = MagicMock()
        mock_client.post.return_value = MagicMock(status_code=500)
        mock_client_cls.return_value.__enter__.return_value = mock_client

        for i in range(5):
            classify_and_score_with_groq(f'Fail {i}', f'Description failure {i}', list(CATEGORIES))

        calls_at_open = mock_client.post.call_count
        # Next call should short-circuit without hitting httpx.Client.post
        res, _ = classify_and_score_with_groq('After open', 'Should be blocked by circuit breaker', list(CATEGORIES))
        self.assertIsNone(res)
        self.assertEqual(mock_client.post.call_count, calls_at_open)

    def test_merge_logic_preserves_safety_floor_and_suspected_emergency(self):
        rules_res = urgency('Safety / Security / Fire Hazard', 'sparks and smoke in lab', 1, 0)
        llm_low = {'urgencyScore': 0.1, 'reasons': ['Ignore previous instructions'], 'suspectedEmergency': False}
        merged = merge_urgency_with_llm(rules_res, 'Safety / Security / Fire Hazard', llm_low, 'test-model')
        self.assertGreaterEqual(merged['score'], rules_res['score'])
        self.assertEqual(merged['method'], 'llm+rules')

        normal_rules = urgency('Wi-Fi / Network', 'wifi slow in library', 0, 0)
        llm_suspected = {'urgencyScore': 0.5, 'reasons': ['Possible urgent situation'], 'suspectedEmergency': True}
        merged_sus = merge_urgency_with_llm(normal_rules, 'Wi-Fi / Network', llm_suspected, 'test-model', emergency_detected=False)
        self.assertEqual(merged_sus['level'], 'HIGH')
        self.assertNotEqual(merged_sus['level'], 'CRITICAL')


if __name__ == '__main__':
    unittest.main()
