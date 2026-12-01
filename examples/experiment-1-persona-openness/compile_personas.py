#!/usr/bin/env python3
"""Stage 2 CLI: compiles personas.json and runs length/forbidden-term checks.

Usage:
    python compile_personas.py
"""
from __future__ import annotations

import sys

from lib.common import load_compiled_personas, load_config


def main() -> int:
    config = load_config()
    compiled = load_compiled_personas(config)

    for persona in compiled['personas'].values():
        print(f"=== {persona['label']} ({persona['id']}) · version {persona['version']} ===")
        print(f"Instruction ({persona['instructionWords']} words):")
        print(persona['instruction'])
        print(f"\nReminder ({persona['reminderWords']} words):")
        print(persona['reminder'])
        print()

    checks = compiled['checks']
    print('Compiler checks:')
    print(f"  Word counts:   {checks['instructionWords']}")
    print(f"  Length ratio:  {checks['lengthRatio']} (max {checks['maxLengthRatio']})")
    print(f"  Verdict:       {'PASS' if checks['pass'] else 'FAIL'}")
    if checks['problems']:
        for problem in checks['problems']:
            print(f'  - {problem}')
        return 1
    return 0


if __name__ == '__main__':
    sys.exit(main())
