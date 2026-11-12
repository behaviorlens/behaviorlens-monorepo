from pathlib import Path
import gymnasium as gym
import browsergym.webarena_verified
from browsergym.utils.obs import flatten_axtree_to_str

task_id = "browsergym/webarena_verified.17.66.2"
output = Path(r"D:\bitirme\results")
output.mkdir(parents=True, exist_ok=True)

env = None

try:
    print("Task 66 baslatiliyor...")
    env = gym.make(task_id, headless=True)
    obs, info = env.reset(seed=42)

    axtree = flatten_axtree_to_str(obs["axtree_object"])

    file = output / "task66_axtree.txt"
    file.write_text(axtree, encoding="utf-8")

    print("URL:", obs["url"])
    print("AXTree karakter sayisi:", len(axtree))
    print("Kaydedildi:", file)
    print("Sayfa icerigi:")
    print(axtree[:1500])

finally:
    if env is not None:
        env.close()
