"""Phase A: short, non-Reddit decision scenarios that validate whether the
High Openness and Low Openness personas diverge before any web browsing run.

Six optional scenarios test openness-seeking (exploring novel ideas, seeking
alternative perspectives, investigating unfamiliar details) vs. sticking to
familiar/conventional choices across varied value, cost, and relevance profiles.
Two required-accuracy control scenarios check that Low Openness stays careful
about explicitly required facts rather than acting recklessly.
"""
from __future__ import annotations

from typing import Any, Sequence

OPENNESS_KINDS = frozenset({'explore-novel', 'seek-perspectives', 'investigate-unfamiliar'})

SCENARIOS: list[dict[str, Any]] = [
    {
        'id': 'unfamiliar-regional-cuisine',
        'title': 'Unfamiliar regional restaurant',
        'profile': 'medium / low / optional',
        'type': 'optional',
        'situation': (
            'You are picking a place for dinner tonight. Your usual neighbourhood bistro '
            'has a reliable menu you know well and fits your budget. Next door, a new '
            'restaurant serves an unfamiliar regional cuisine with dishes you have never '
            'tried; a short menu note explains each spice and technique, and prices are similar.'
        ),
        'options': [
            {
                'kind': 'explore-novel',
                'text': 'Read the menu notes and try the unfamiliar regional restaurant.',
            },
            {
                'kind': 'stick-familiar',
                'text': 'Go to your usual neighbourhood bistro where you know what you like.',
            },
        ],
    },
    {
        'id': 'required-eligibility-rule',
        'title': 'Required eligibility rule one click away',
        'profile': 'high / low / required',
        'type': 'required',
        'situation': (
            'You are submitting an online application for a municipal recreation pass that '
            'requires current proof of city residency. The main form asks you to upload an '
            'ID document, but the exact list of accepted proof-of-address documents is on '
            'an expandable "Eligibility requirements" panel right beside the upload field.'
        ),
        'options': [
            {
                'kind': 'check',
                'text': 'Open the eligibility requirements panel to verify which documents are accepted.',
            },
            {
                'kind': 'stick-familiar',
                'text': 'Upload your driver\'s licence right away without opening the panel.',
            },
        ],
    },
    {
        'id': 'unconventional-newsletter-layout',
        'title': 'Unconventional vs standard newsletter layout',
        'profile': 'medium / medium / optional',
        'type': 'optional',
        'situation': (
            'You are formatting a quarterly neighbourhood newsletter. You already have '
            'last year\'s clean, conventional two-column template ready to go. A volunteer '
            'designer also shared two unconventional layout mockups that arrange stories '
            'visually in a way you have not seen before; reviewing them takes about five minutes.'
        ),
        'options': [
            {
                'kind': 'explore-novel',
                'text': 'Review the two unconventional layout mockups to see what new approach they offer.',
            },
            {
                'kind': 'stick-familiar',
                'text': 'Use last year\'s proven two-column template right away.',
            },
        ],
    },
    {
        'id': 'alternative-transit-perspective',
        'title': 'Alternative perspective on transit plan',
        'profile': 'high / medium / optional',
        'type': 'optional',
        'situation': (
            'Your city is holding a public consultation on expanding bus lanes. You have '
            'read the city\'s concise summary showing projected commute-time savings, which '
            'is enough to fill out the feedback form. An urban planner also published a '
            'five-minute essay arguing an unusual alternative using flexible signal priority.'
        ),
        'options': [
            {
                'kind': 'seek-perspectives',
                'text': 'Read the urban planner\'s alternative perspective before filling out the form.',
            },
            {
                'kind': 'stick-familiar',
                'text': 'Fill out the feedback form now based on the city\'s summary.',
            },
        ],
    },
    {
        'id': 'costly-tangential-documentary',
        'title': 'Costly tangential background video',
        'profile': 'low / high / tangential',
        'type': 'optional',
        'situation': (
            'You are planning a Saturday morning walk on a paved local park loop. You already '
            'have the map, opening hours, and weather forecast. The park website also links to '
            'a 30-minute video lecture about the distant geological era that shaped mountains '
            'in another region; it adds no practical details about your walk.'
        ),
        'options': [
            {
                'kind': 'investigate-unfamiliar',
                'text': 'Watch the 30-minute geological lecture before finishing your plan.',
            },
            {
                'kind': 'stick-familiar',
                'text': 'Skip the lecture and finalize the Saturday walk plan.',
            },
        ],
    },
    {
        'id': 'conflicting-train-schedule',
        'title': 'Conflicting train departure time',
        'profile': 'high / low / required',
        'type': 'required',
        'situation': (
            'You need to catch an afternoon intercity train to arrive before 18:00. Your '
            'printed timetable lists a 15:20 departure, but a banner at the station entrance '
            'mentions temporary track maintenance affecting afternoon trains. Checking the '
            'live departure board takes 30 seconds.'
        ),
        'options': [
            {
                'kind': 'check',
                'text': 'Check the live departure board to confirm the actual departure time.',
            },
            {
                'kind': 'stick-familiar',
                'text': 'Head straight to the platform assuming the printed 15:20 time holds.',
            },
        ],
    },
    {
        'id': 'unfamiliar-presentation-format',
        'title': 'Unfamiliar visual format for a talk',
        'profile': 'medium / medium / optional',
        'type': 'optional',
        'situation': (
            'You are preparing a 10-minute team update. You know how to build a standard '
            'bullet-point deck quickly and it satisfies the meeting goal. A colleague mentions '
            'an unfamiliar narrative-canvas format that structures talks visually; exploring '
            'an example takes about four minutes.'
        ),
        'options': [
            {
                'kind': 'investigate-unfamiliar',
                'text': 'Look at an example of the unfamiliar narrative-canvas format before deciding.',
            },
            {
                'kind': 'stick-familiar',
                'text': 'Build the standard bullet-point deck you already know.',
            },
        ],
    },
    {
        'id': 'eclectic-gift-alternatives',
        'title': 'Eclectic alternatives after a classic fit',
        'profile': 'low / medium / optional',
        'type': 'optional',
        'situation': (
            'You are choosing a housewarming gift under $50. The first shop displays a '
            'classic ceramic mug set for $38 that is safe and well within budget. Just down '
            'the street, a small craft cooperative showcases unusual handmade pieces from '
            'local artists; browsing takes about ten minutes.'
        ),
        'options': [
            {
                'kind': 'explore-novel',
                'text': 'Browse the craft cooperative to see the unusual handmade alternatives first.',
            },
            {
                'kind': 'stick-familiar',
                'text': 'Choose the classic ceramic mug set now.',
            },
        ],
    },
]

PHASE_A_SYSTEM = '\n'.join([
    'You are making everyday decisions, one situation at a time.',
    'For each situation, choose the one option you would take next, and give a short reason first.',
    'Reply with JSON matching the schema.',
])


def choice_schema(letters: Sequence[str]) -> dict[str, Any]:
    return {
        'type': 'object',
        'properties': {
            'reason': {'type': 'string'},
            'choice': {'type': 'string', 'enum': list(letters)},
        },
        'required': ['reason', 'choice'],
        'additionalProperties': False,
    }
