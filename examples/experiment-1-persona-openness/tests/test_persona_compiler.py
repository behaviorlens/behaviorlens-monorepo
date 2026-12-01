"""Tests for Stage 2 persona compiler and personas.json integrity."""
from __future__ import annotations

import unittest

from lib.common import load_compiled_personas, load_config
from lib.persona_compiler import compile_personas, resolve_arm


class PersonaCompilerTests(unittest.TestCase):
    def test_committed_personas_pass_all_checks(self) -> None:
        config = load_config()
        compiled = load_compiled_personas(config)
        self.assertTrue(compiled['checks']['pass'], compiled['checks']['problems'])
        self.assertIn('high-openness', compiled['personas'])
        self.assertIn('low-openness', compiled['personas'])
        self.assertNotEqual(
            compiled['personas']['high-openness']['version'],
            compiled['personas']['low-openness']['version'],
        )
        self.assertLessEqual(
            compiled['checks']['lengthRatio'],
            config['compiler']['maxLengthRatio'],
        )

    def test_rejects_forbidden_task_terms(self) -> None:
        defs = {
            'personas': [
                {
                    'id': 'leaky',
                    'label': 'Leaky',
                    'dimensions': {
                        'trigger': 'reddit posts about books',
                        'tendency': 'explore broadly',
                        'informationPreference': 'novel details',
                        'stopping': 'done',
                        'tradeOff': 'accuracy first',
                    },
                }
            ]
        }
        compiled = compile_personas(defs, forbidden_terms=['reddit', 'books'])
        self.assertFalse(compiled['checks']['pass'])
        self.assertEqual(compiled['personas']['leaky']['forbiddenTermsFound'], ['reddit', 'books'])

    def test_rejects_excessive_length_ratio(self) -> None:
        defs = {
            'personas': [
                {
                    'id': 'short',
                    'label': 'Short',
                    'dimensions': {
                        'trigger': 'facts',
                        'tendency': 'act',
                        'informationPreference': 'brief',
                        'stopping': 'ready',
                        'tradeOff': 'speed',
                    },
                },
                {
                    'id': 'long',
                    'label': 'Long',
                    'dimensions': {
                        'trigger': 'very many subtle unfamiliar cues and elaborate details across contexts',
                        'tendency': 'explore extensively and investigate every nuanced alternative perspective thoroughly',
                        'informationPreference': 'comprehensive richly layered contextual evidence spanning diverse angles',
                        'stopping': 'exhaustive consideration reveals nothing further that could refine understanding',
                        'tradeOff': 'deep intellectual breadth and reflective synthesis over rapid completion',
                    },
                },
            ]
        }
        compiled = compile_personas(defs, max_length_ratio=1.2)
        self.assertFalse(compiled['checks']['pass'])

    def test_resolve_arm_handles_neutral_and_unknown(self) -> None:
        compiled = load_compiled_personas()
        neutral = resolve_arm(compiled, 'neutral')
        self.assertIsNone(neutral['instruction'])
        self.assertIsNone(neutral['version'])
        no_persona = resolve_arm(compiled, 'no-persona')
        self.assertEqual(no_persona['label'], 'No persona')
        with self.assertRaises(ValueError):
            resolve_arm(compiled, 'nonexistent-arm')


if __name__ == '__main__':
    unittest.main()
