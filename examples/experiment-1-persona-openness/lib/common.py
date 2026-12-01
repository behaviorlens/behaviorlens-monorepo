"""Shared filesystem, hashing, concurrency, and formatting helpers."""
from __future__ import annotations

import hashlib
import json
import math
import random
from concurrent.futures import ThreadPoolExecutor
from datetime import datetime, timezone
from pathlib import Path
from typing import Any, Callable, Iterable, TypeVar

from .persona_compiler import compile_personas

EXPERIMENT_ROOT = Path(__file__).resolve().parent.parent
RESULTS_DIR = EXPERIMENT_ROOT / 'results'

T = TypeVar('T')
R = TypeVar('R')


def read_json(path: Path | str) -> Any:
    return json.loads(Path(path).read_text(encoding='utf-8'))


def write_json(path: Path | str, data: Any) -> None:
    target = Path(path)
    target.parent.mkdir(parents=True, exist_ok=True)
    target.write_text(json.dumps(data, ensure_ascii=False, indent=2) + '\n', encoding='utf-8')


def load_config() -> dict[str, Any]:
    return read_json(EXPERIMENT_ROOT / 'experiment_config.json')


def load_compiled_personas(config: dict[str, Any] | None = None) -> dict[str, Any]:
    cfg = config or load_config()
    definitions = read_json(EXPERIMENT_ROOT / 'personas.json')
    compiler_cfg = cfg.get('compiler', {})
    return compile_personas(
        definitions,
        forbidden_terms=compiler_cfg.get('forbiddenTerms', []),
        max_length_ratio=float(compiler_cfg.get('maxLengthRatio', 1.5)),
    )


def assert_compiler_checks(compiled: dict[str, Any]) -> None:
    checks = compiled['checks']
    if not checks['pass']:
        problems = '; '.join(checks['problems'])
        raise ValueError(f'Persona compiler check failed: {problems}')


def stamp() -> str:
    now = datetime.now(timezone.utc)
    ms = now.microsecond // 1000
    return now.strftime('%Y-%m-%dT%H-%M-%S-') + f'{ms:03d}Z'


def make_output_dir(kind: str, name: str) -> Path:
    out_dir = RESULTS_DIR / kind / name
    out_dir.mkdir(parents=True, exist_ok=True)
    return out_dir


def resolve_result_dir(explicit: str | None, kind: str) -> Path:
    if explicit:
        path = Path(explicit)
        if not path.is_absolute():
            # Allow relative to cwd or relative to EXPERIMENT_ROOT
            if not path.exists() and (EXPERIMENT_ROOT / path).exists():
                path = EXPERIMENT_ROOT / path
        if not path.exists():
            raise FileNotFoundError(f'Result directory not found: {explicit}')
        return path.resolve()
    base = RESULTS_DIR / kind
    if not base.exists():
        raise FileNotFoundError(f'No results yet under {base}')
    folders = sorted([p for p in base.iterdir() if p.is_dir()], key=lambda p: p.name, reverse=True)
    if not folders:
        raise FileNotFoundError(f'No run folders found under {base}')
    return folders[0].resolve()


def seed_from(key: str) -> int:
    digest = hashlib.sha256(str(key).encode('utf-8')).digest()
    return int.from_bytes(digest[:4], 'big')


def seeded_rng(key: str) -> random.Random:
    return random.Random(seed_from(key))


def run_pool(items: Iterable[T], concurrency: int, worker: Callable[[T, int], R]) -> list[R]:
    seq = list(items)
    if concurrency <= 1 or len(seq) <= 1:
        return [worker(item, idx) for idx, item in enumerate(seq)]
    results: list[R | None] = [None] * len(seq)
    with ThreadPoolExecutor(max_workers=concurrency) as executor:
        futures = [executor.submit(worker, item, idx) for idx, item in enumerate(seq)]
        for idx, future in enumerate(futures):
            results[idx] = future.result()
    return results  # type: ignore[return-value]


def pct(value: float | None, digits: int = 0) -> str:
    if value is None or not math.isfinite(value):
        return 'n/a'
    return f'{value * 100:.{digits}f}%'
