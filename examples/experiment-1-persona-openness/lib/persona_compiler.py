"""Stage 2 of the pipeline: compiles five-dimension persona definitions into a
fixed-template system-prompt instruction and one-sentence per-step reminder.
Enforces length-ratio balance and absence of task-specific terms, and assigns
a deterministic version hash to every compiled persona.
"""
from __future__ import annotations

import hashlib
import re
from typing import Any, Sequence

DIMENSIONS = ('trigger', 'tendency', 'informationPreference', 'stopping', 'tradeOff')
NO_PERSONA_ARMS = frozenset({'neutral', 'no-persona'})


def short_hash(text: str) -> str:
    return hashlib.sha256(str(text).encode('utf-8')).hexdigest()[:12]


def word_count(text: str) -> int:
    return len([part for part in str(text).strip().split() if part])


def compile_instruction(dimensions: dict[str, str]) -> str:
    return '\n'.join([
        'Behavioural profile. Apply it to every choice you make.',
        f"- What draws your attention: {dimensions['trigger']}.",
        f"- What you tend to do: {dimensions['tendency']}.",
        f"- Information you prefer: {dimensions['informationPreference']}.",
        f"- When you stop gathering information: when {dimensions['stopping']}.",
        f"- Your trade-off: {dimensions['tradeOff']}.",
        'Show this profile through what you do, not by describing it.',
    ])


def compile_reminder(dimensions: dict[str, str]) -> str:
    return (
        f"Reminder of your profile: {dimensions['tendency']}; "
        f"stop gathering information when {dimensions['stopping']}."
    )


def _find_forbidden(text: str, terms: Sequence[str]) -> list[str]:
    lower = text.lower()
    found: list[str] = []
    for term in terms:
        if not term:
            continue
        t = str(term).lower()
        # Whole-word boundary check for alphabetic words; substring for symbols.
        if t.isalpha():
            if re.search(rf'\b{re.escape(t)}\b', lower):
                found.append(str(term))
        elif t in lower:
            found.append(str(term))
    return found


def compile_personas(
    definitions: dict[str, Any],
    *,
    forbidden_terms: Sequence[str] = (),
    max_length_ratio: float = 1.5,
) -> dict[str, Any]:
    personas: dict[str, dict[str, Any]] = {}
    problems: list[str] = []

    for persona in definitions.get('personas', []):
        pid = persona['id']
        dims = persona.get('dimensions', {})
        missing = [name for name in DIMENSIONS if not str(dims.get(name, '')).strip()]
        if missing:
            problems.append(f"{pid}: missing dimension(s) {', '.join(missing)}")
            continue
        instruction = compile_instruction(dims)
        reminder = compile_reminder(dims)
        forbidden = _find_forbidden(f'{instruction}\n{reminder}', forbidden_terms)
        if forbidden:
            formatted = ', '.join(f'"{term}"' for term in forbidden)
            problems.append(f'{pid}: task-specific term(s) {formatted}')
        personas[pid] = {
            'id': pid,
            'label': persona['label'],
            'dimensions': dims,
            'instruction': instruction,
            'reminder': reminder,
            'instructionWords': word_count(instruction),
            'reminderWords': word_count(reminder),
            'version': short_hash(f'{instruction}\n---\n{reminder}'),
            'forbiddenTermsFound': forbidden,
        }

    lengths = [p['instructionWords'] for p in personas.values()]
    length_ratio = (max(lengths) / min(lengths)) if len(lengths) > 1 and min(lengths) > 0 else 1.0
    if length_ratio > max_length_ratio:
        problems.append(f'instruction length ratio {length_ratio:.2f} exceeds {max_length_ratio}')

    neutral_def = definitions.get('neutral') or {}
    return {
        'personas': personas,
        'neutral': {
            'id': neutral_def.get('id', 'neutral'),
            'label': neutral_def.get('label', 'Neutral'),
        },
        'checks': {
            'instructionWords': {p['id']: p['instructionWords'] for p in personas.values()},
            'lengthRatio': round(length_ratio, 2),
            'maxLengthRatio': max_length_ratio,
            'forbiddenTermsChecked': list(forbidden_terms),
            'problems': problems,
            'pass': len(problems) == 0,
        },
    }


def resolve_arm(compiled: dict[str, Any], arm_id: str) -> dict[str, Any]:
    if arm_id in NO_PERSONA_ARMS:
        label = compiled['neutral']['label'] if arm_id == 'neutral' else 'No persona'
        return {
            'id': arm_id,
            'label': label,
            'instruction': None,
            'reminder': None,
            'version': None,
        }
    persona = compiled['personas'].get(arm_id)
    if not persona:
        known = ', '.join([*compiled['personas'].keys(), *sorted(NO_PERSONA_ARMS)])
        raise ValueError(f'Unknown arm "{arm_id}". Known: {known}')
    return {
        'id': persona['id'],
        'label': persona['label'],
        'instruction': persona['instruction'],
        'reminder': persona['reminder'],
        'version': persona['version'],
    }
