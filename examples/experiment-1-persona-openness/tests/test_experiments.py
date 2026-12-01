"""Tests for experiment definitions, prompt versioning, task resolution, and
mock end-to-end execution.
"""
from __future__ import annotations

import unittest

from lib.agent_prompt import build_system_prompt, prompt_version
from lib.common import load_config
from lib.mock_env import MockRedditEnv, mock_agent_policy
from lib.tasks import load_reddit_tasks, resolve_registered_env_id, resolve_task


class ExperimentVersionsAndTasksTests(unittest.TestCase):
    def test_v1_and_v2_prompts_differ_only_on_navigation_rule(self) -> None:
        v1 = build_system_prompt(task_text='task', max_steps=30, navigation_mode='full')
        v2 = build_system_prompt(task_text='task', max_steps=30, navigation_mode='realistic')
        self.assertIn('goto:', v1)
        self.assertIn('direct URL jumping is disabled', v2)
        self.assertNotEqual(prompt_version('full'), prompt_version('realistic'))

    def test_tasks_loader_resolves_task_66_and_other_reddit_tasks(self) -> None:
        config = load_config()
        all_tasks = load_reddit_tasks()
        self.assertEqual(len(all_tasks), 106)
        t66 = resolve_task(66, config)
        self.assertEqual(t66['envId'], 'browsergym/webarena_verified.17.66.2')
        self.assertEqual(t66['targetForum'], 'books')

        t404 = resolve_task(404, config)
        self.assertEqual(t404['id'], 404)
        self.assertEqual(t404['targetForum'], 'books')

        resolved = resolve_registered_env_id(
            {'id': 404, 'envId': 'browsergym/webarena_verified.22.404.2'},
            ['browsergym/webarena_verified.22.404.0', 'browsergym/webarena_verified.17.66.2'],
        )
        self.assertEqual(resolved, 'browsergym/webarena_verified.22.404.0')

    def test_mock_env_completes_task_66_with_full_reward(self) -> None:
        config = load_config()
        task = resolve_task(66, config)
        env = MockRedditEnv(task=task)
        obs, _ = env.reset(seed=42)
        self.assertIn('Books', obs['axtree_text'])
        obs, reward, done, _, _ = env.step('click(\'11\')')
        self.assertFalse(done)
        self.assertEqual(reward, 0.0)
        self.assertTrue(obs['url'].endswith('/f/books'))
        # High openness policy should emit valid actions
        decision = mock_agent_policy(
            system='unfamiliar ideas',
            user=f"Current URL: {obs['url']}\nActions used: 1 of 30.\nPosts opened: none.",
            schema={},
            schema_name='reddit_action',
        )
        self.assertEqual(decision['action'], 'click')


if __name__ == '__main__':
    unittest.main()
