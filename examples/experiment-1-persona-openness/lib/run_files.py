"""Loads a Phase B run folder (summary.json + all run trace JSON files)."""
from __future__ import annotations

from pathlib import Path
from typing import Any

from .common import read_json


def load_run_folder(folder: Path | str) -> dict[str, Any]:
    path = Path(folder)
    summary = read_json(path / 'summary.json')
    runs = []
    for entry in summary.get('runs', []):
        run_file = path / entry['file']
        if not run_file.exists():
            continue
        data = read_json(run_file)
        data['file'] = entry['file']
        runs.append(data)
    return {'summary': summary, 'runs': runs}
