import json
from pathlib import Path

import gymnasium as gym
import browsergym.webarena_verified

task_id = "browsergym/webarena_verified.17.66.2"
output = Path(r"D:\bitirme\results")
output.mkdir(parents=True, exist_ok=True)

env = None

try:
    print("Task 66 ortami aciliyor...")

    env = gym.make(task_id, headless=True)
    obs, info = env.reset(seed=42)

    data = {
        "task_id": task_id,
        "goal": str(obs.get("goal", "")),
        "url": str(obs.get("url", "")),
        "axtree_txt": str(obs.get("axtree_txt", "")),
        "observation_keys": list(obs.keys())
    }

    destination = output / "task66_initial.json"
    destination.write_text(
        json.dumps(data, ensure_ascii=False, indent=2),
        encoding="utf-8"
    )

    print("TASK:", data["goal"][:500])
    print("URL:", data["url"])
    print("OBSERVATION KEYS:", data["observation_keys"])
    print("Kaydedildi:", destination)
    print("Ilk sayfa gozlemi:", data["axtree_txt"][:700])

finally:
    if env is not None:
        env.close()
