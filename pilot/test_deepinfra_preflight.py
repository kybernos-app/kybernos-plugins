"""No network: check the pricing units and that no quote can authorize a run."""
from decimal import Decimal
import unittest
from unittest.mock import patch, call

import deepinfra_preflight as check


class Preflight(unittest.TestCase):
    def setUp(self):
        self.plans = {'plans': [dict(key='team', kind='team', components=[dict(features=['byok'])])]}
        self.price = dict(type='tokens', cents_per_input_token=Decimal('0.00002'),
                          cents_per_output_token=Decimal('0.00006'), discount=Decimal('0.30'),
                          rate_per_input_token_cached=Decimal('0.03'),
                          rate_per_input_token_cache_write=None, rate_per_explicit_cache_write_token=None)
        self.card = dict(model_name=check.MODEL, type='text-generation', deprecated=None,
                         replaced_by=None, tags=['tools', 'openai'], max_output_tokens=512,
                         max_tokens=16384, pricing=self.price)

    def test_entire_run_excludes_discount(self):
        self.assertEqual(check.quote(self.card, self.plans), Decimal('0.0045056'))
        self.price['cents_per_input_token'] = Decimal('0.00006')
        with self.assertRaises(ValueError):
            check.quote(self.card, self.plans)

    def test_full_context_stress_guard_is_independent(self):
        self.card['max_tokens'] = 1048576
        self.assertEqual(check.full_context(self.card), Decimal('0.8400896'))
        self.assertEqual(check.quote(self.card, self.plans), Decimal('0.0045056'))
        self.card['max_tokens'] *= 2
        with self.assertRaises(ValueError):
            check.quote(self.card, self.plans)

    def test_unknown_or_ineligible(self):
        for change in (dict(model_name='auto'), dict(replaced_by='other'), dict(tags=['openai']),
                       dict(max_output_tokens=511), dict(pricing=dict(self.price, type='seconds')),
                       dict(pricing=dict(self.price, cents_per_input_token=False)),
                       dict(pricing=dict(self.price, rate_per_input_token_cache_write=1))):
            with self.assertRaises(ValueError):
                check.quote(dict(self.card, **change), self.plans)
        with self.assertRaises(ValueError):
            check.quote(self.card, {'plans': []})
        self.plans['plans'][0]['components'][0]['features'] = ['computers']
        with self.assertRaises(ValueError):
            check.quote(self.card, self.plans)

    def test_read_only_even_when_quote_fits(self):
        with patch.object(check, 'public_json', side_effect=[self.card, self.plans]) as get, patch('builtins.print'):
            self.assertEqual(check.main(), 3)
            self.assertEqual(get.call_args_list, [call(check.CARD), call(check.PLANS)])
        with patch.object(check.subprocess, 'run') as run, self.assertRaises(ValueError):
            check.public_json('https://api.deepinfra.com/v1/openai/chat/completions')
        run.assert_not_called()

    def test_never_follow_redirects(self):
        with patch.object(check.subprocess, 'run') as run, patch('builtins.print'):
            run.return_value.stdout = b'{}\n302'
            self.assertEqual(check.main(), 2)
            self.assertEqual(run.call_count, 1)
            self.assertNotIn('--location', run.call_args.args[0])
