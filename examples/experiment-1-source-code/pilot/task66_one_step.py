import json
import re
from pathlib import Path
from urllib.parse import urlparse

import gymnasium as gym
import browsergym.webarena_verified
from browsergym.utils.obs import flatten_axtree_to_str
from openai import OpenAI

TASK_ID = "browsergym/webarena_verified.17.66.2"
OUTPUT = Path(r"D:\bitirme\results\task66_one_step.json")

client = OpenAI(timeout=60.0, max_retries=0)
env = None

try:
    print("Task 66 aciliyor...")
    env = gym.make(TASK_ID, headless=True)
    obs, info = env.reset(seed=42)

    initial_url = str(obs["url"])
    tree = flatten_axtree_to_str(obs["axtree_object"])
    visible_ids = set(re.findall(r"\[([A-Za-z0-9_-]+)\]", tree))

    print("Baslangic URL:", initial_url)
    print("LLM'den ilk eylem isteniyor...")

    prompt = f"""
Task:
Among the top 10 hottest posts in the Books forum,
get the post titles from those that recommend exactly one book.

Current URL: {initial_url}

Accessibility Tree:
{tree[:12000]}

Choose ONE next browser action.

Return ONLY a JSON object using one of these formats:
{{"action":"click","bid":"123"}}
{{"action":"goto","url":"http://localhost:9999/..."}}
{{"action":"scroll","dy":600}}
{{"action":"noop"}}

Rules:
- For click, use an element ID visible in the tree.
- For goto, use only the local Reddit website.
- Do not produce Python code.
- Do not claim the task is completed.
"""

    response = client.responses.create(
        model="gpt-6-luna",
        instructions=(
            "You are a neutral web browsing agent. "
            "Select the next action based on the observation. "
            "Return only valid JSON."
        ),
        input=prompt,
        max_output_tokens=200,
        store=False
    )

    decision = json.loads(response.output_text.strip())
    kind = decision["action"]

    if kind == "click":
        bid = str(decision["bid"])
        if bid not in visible_ids:
            raise ValueError(f"Invalid element ID: {bid}")
        action = f"click({bid!r})"

    elif kind == "goto":
        url = str(decision["url"])
        parsed = urlparse(url)
        if (
            parsed.scheme != "http"
            or parsed.hostname != "localhost"
            or parsed.port != 9999
        ):
            raise ValueError("URL is not allowed")
        action = f"goto({url!r})"

    elif kind == "scroll":
        dy = int(decision["dy"])
        if not -1000 <= dy <= 1000:
            raise ValueError("Scroll amount is not allowed")
        action = f"scroll(0, {dy})"

    elif kind == "noop":
        action = "noop()"

    else:
        raise ValueError(f"Unknown action: {kind}")

    print("LLM karari:", decision)
    print("BrowserGym eylemi:", action)

    new_obs, reward, terminated, truncated, info = env.step(action)

    result = {
        "task_id": TASK_ID,
        "model": response.model,
        "persona": "neutral",
        "initial_url": initial_url,
        "model_decision": decision,
        "browsergym_action": action,
        "new_url": str(new_obs["url"]),
        "last_action_error": str(new_obs.get("last_action_error", "")),
        "reward": float(reward),
        "terminated": bool(terminated),
        "truncated": bool(truncated),
        "input_tokens": response.usage.input_tokens,
        "output_tokens": response.usage.output_tokens
    }

    OUTPUT.write_text(
        json.dumps(result, ensure_ascii=False, indent=2),
        encoding="utf-8"
    )

    print("Yeni URL:", result["new_url"])
    print("Eylem hatasi:", result["last_action_error"])
    print("Reward:", result["reward"])
    print("Input tokens:", result["input_tokens"])
    print("Output tokens:", result["output_tokens"])
    print("Kaydedildi:", OUTPUT)

finally:
    if env is not None:
        env.close()
