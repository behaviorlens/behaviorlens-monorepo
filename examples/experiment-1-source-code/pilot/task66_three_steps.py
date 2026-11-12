import json
import re
import traceback
from pathlib import Path

import gymnasium as gym
import browsergym.webarena_verified
from browsergym.utils.obs import flatten_axtree_to_str
from openai import OpenAI

TASK = "browsergym/webarena_verified.17.66.2"
MODEL = "gpt-6-luna"
MAX_STEPS = 3

OUTPUT = Path(r"D:\bitirme\results\task66_neutral_pilot.json")
client = OpenAI(timeout=60.0, max_retries=0)

trace = {
    "task_id": TASK,
    "model": MODEL,
    "persona": "neutral",
    "seed": 42,
    "max_steps": MAX_STEPS,
    "steps": [],
    "total_input_tokens": 0,
    "total_output_tokens": 0,
    "status": "running"
}

env = None

try:
    env = gym.make(TASK, headless=True)
    obs, info = env.reset(seed=42)

    for step_number in range(1, MAX_STEPS + 1):
        tree = flatten_axtree_to_str(obs["axtree_object"])
        url_before = str(obs["url"])
        visible_ids = set(
            re.findall(r"\[([A-Za-z0-9_-]+)\]", tree)
        )

        history = [
            {
                "action": s["action"],
                "url_after": s["url_after"],
                "action_error": s["action_error"][:200]
            }
            for s in trace["steps"]
        ]

        prompt = f"""
Task:
Among the top 10 hottest posts in the Books forum,
get the post titles from those that recommend exactly one book.

Current URL: {url_before}

Previous actions:
{json.dumps(history, ensure_ascii=False)}

Current Accessibility Tree:
{tree[:15000]}

Choose exactly ONE next browser action. Always include action, bid, and dy. For click use dy=0. For scroll or noop use bid="".

Allowed JSON formats:
{{"action":"click","bid":"42"}}
{{"action":"scroll","dy":600}}
{{"action":"noop"}}

Rules:
- Use only element IDs visible in the current tree.
- Do not invent URLs.
- Use the updated page state even if a previous click
  produced a timeout warning.
- Do not answer the task yet.
- Return ONLY valid JSON.
"""

        print(f"\n--- STEP {step_number} ---")
        print("Current URL:", url_before)

        response = client.responses.create(
            model=MODEL,
            instructions=(
                "You are a neutral web agent. "
                "Choose one permitted browser action. "
                "Output only valid JSON."
            ),
            input=prompt,
            reasoning={"effort": "none"},
            text={
    "format": {
        "type": "json_schema",
        "name": "browser_action",
        "strict": True,
        "schema": {
            "type": "object",
            "properties": {
                "action": {
                    "type": "string",
                    "enum": ["click", "scroll", "noop"]
                },
                "bid": {"type": "string"},
                "dy": {"type": "integer"}
            },
            "required": ["action", "bid", "dy"],
            "additionalProperties": False
        }
    }
},
            max_output_tokens=600,
            store=False
        )

        trace["total_input_tokens"] += response.usage.input_tokens
        trace["total_output_tokens"] += response.usage.output_tokens

        print("Response status:", response.status)
        print("Raw response:", repr(response.output_text))
        if not (response.output_text or "").strip():
            trace["status"] = "empty_model_response"
            break
        raw = (response.output_text or "").lstrip()
        decision, end_pos = json.JSONDecoder().raw_decode(raw)
        extra = raw[end_pos:].strip()
        if extra:
            print("Warning: Extra text after JSON:", repr(extra[:120]))
        kind = decision["action"]

        if kind == "click":
            bid = str(decision["bid"])
            if bid not in visible_ids:
                raise ValueError(f"Invalid element ID: {bid}")
            action = f"click({bid!r})"

        elif kind == "scroll":
            dy = int(decision["dy"])
            if not -900 <= dy <= 900:
                raise ValueError("Invalid scroll distance")
            action = f"scroll(0, {dy})"

        elif kind == "noop":
            action = "noop()"

        else:
            raise ValueError(f"Invalid action: {kind}")

        print("LLM decision:", decision)

        new_obs, reward, terminated, truncated, info = env.step(action)

        error = str(new_obs.get("last_action_error", ""))
        new_url = str(new_obs["url"])

        trace["steps"].append({
            "step": step_number,
            "url_before": url_before,
            "observation_before": tree[:15000],
            "decision": decision,
            "action": action,
            "url_after": new_url,
            "observation_after": flatten_axtree_to_str(
                new_obs["axtree_object"]
            )[:15000],
            "action_error": error,
            "reward": float(reward),
            "terminated": bool(terminated),
            "truncated": bool(truncated)
        })

        OUTPUT.write_text(
            json.dumps(trace, ensure_ascii=False, indent=2),
            encoding="utf-8"
        )

        print("New URL:", new_url)
        print("Action error:", error[:180] if error else "None")
        print("Reward:", reward)

        obs = new_obs

        if terminated or truncated:
            trace["status"] = "environment_stopped"
            break
    else:
        trace["status"] = "pilot_step_limit_reached"

except Exception as exc:
    trace["status"] = "error"
    trace["exception"] = str(exc)
    traceback.print_exc()

finally:
    OUTPUT.parent.mkdir(parents=True, exist_ok=True)
    OUTPUT.write_text(
        json.dumps(trace, ensure_ascii=False, indent=2),
        encoding="utf-8"
    )
    if env is not None:
        env.close()

    print("\nStatus:", trace["status"])
    print("Total input tokens:", trace["total_input_tokens"])
    print("Total output tokens:", trace["total_output_tokens"])
    print("Saved:", OUTPUT)




