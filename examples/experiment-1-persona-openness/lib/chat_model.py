"""Thin OpenAI Chat Completions client over Python's stdlib urllib (no SDK
required), with strict JSON-schema outputs, retry on transient 429/5xx errors,
and a mock factory for zero-cost offline dry runs.
"""
from __future__ import annotations

import json
import os
import time
import urllib.error
import urllib.request
from typing import Any, Callable


def create_chat_model(
    *,
    model: str,
    temperature: float = 0.7,
    api_key: str | None = None,
    base_url: str | None = None,
    timeout: float = 90.0,
    max_retries: int = 4,
) -> Callable[..., dict[str, Any]]:
    key = api_key or os.environ.get('OPENAI_API_KEY')
    if not key:
        raise RuntimeError('OPENAI_API_KEY is not set. Set it in your terminal or pass --mock for a dry run.')
    endpoint = (base_url or os.environ.get('OPENAI_BASE_URL') or 'https://api.openai.com/v1').rstrip('/')
    url = f'{endpoint}/chat/completions'

    def call(
        *,
        system: str,
        user: str,
        schema: dict[str, Any],
        schema_name: str,
        max_tokens: int = 1500,
    ) -> dict[str, Any]:
        payload = {
            'model': model,
            'temperature': temperature,
            'max_tokens': max_tokens,
            'messages': [
                {'role': 'system', 'content': system},
                {'role': 'user', 'content': user},
            ],
            'response_format': {
                'type': 'json_schema',
                'json_schema': {
                    'name': schema_name,
                    'strict': True,
                    'schema': schema,
                },
            },
        }
        body = json.dumps(payload).encode('utf-8')
        headers = {
            'Content-Type': 'application/json',
            'Authorization': f'Bearer {key}',
        }

        last_err: Exception | None = None
        for attempt in range(max_retries + 1):
            req = urllib.request.Request(url, data=body, method='POST', headers=headers)
            try:
                with urllib.request.urlopen(req, timeout=timeout) as resp:
                    data = json.loads(resp.read().decode('utf-8'))
                choice = data['choices'][0]
                raw = (choice.get('message', {}).get('content') or '').strip()
                if not raw:
                    raise ValueError('Model returned an empty response.')
                parsed, end_idx = json.JSONDecoder().raw_decode(raw)
                extra = raw[end_idx:].strip()
                usage = data.get('usage') or {}
                prompt_tokens = int(usage.get('prompt_tokens') or 0)
                completion_tokens = int(usage.get('completion_tokens') or 0)
                total_tokens = int(usage.get('total_tokens') or (prompt_tokens + completion_tokens))
                return {
                    'raw': raw,
                    'parsed': parsed,
                    'extraText': extra,
                    'usage': {
                        'input': prompt_tokens,
                        'output': completion_tokens,
                        'total': total_tokens,
                    },
                    'model': data.get('model') or model,
                }
            except urllib.error.HTTPError as exc:
                err_body = ''
                try:
                    err_body = exc.read().decode('utf-8', errors='replace')[:400]
                except Exception:
                    pass
                last_err = RuntimeError(f'OpenAI HTTP {exc.code}: {err_body}')
                if exc.code in (429, 500, 502, 503, 504) and attempt < max_retries:
                    time.sleep(min(2.0 ** attempt, 16.0))
                    continue
                raise last_err from exc
            except (urllib.error.URLError, TimeoutError, OSError) as exc:
                last_err = exc
                if attempt < max_retries:
                    time.sleep(min(2.0 ** attempt, 16.0))
                    continue
                raise
        assert last_err is not None
        raise last_err

    return call


def create_mock_model(policy: Callable[..., dict[str, Any]]) -> Callable[..., dict[str, Any]]:
    def call(
        *,
        system: str,
        user: str,
        schema: dict[str, Any],
        schema_name: str,
        max_tokens: int = 1500,
    ) -> dict[str, Any]:
        parsed = policy(system=system, user=user, schema=schema, schema_name=schema_name)
        raw = json.dumps(parsed, ensure_ascii=False)
        return {
            'raw': raw,
            'parsed': parsed,
            'extraText': '',
            'usage': {'input': 0, 'output': 0, 'total': 0},
            'model': 'mock',
        }

    return call
