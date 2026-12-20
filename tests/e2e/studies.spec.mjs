// Tasks and studies from the dashboard: a task is built from a recorded visit, two people
// take part through the study's link, and the results show how it went and why.
import { randomBytes } from 'node:crypto';
import { expect, test } from '@playwright/test';
import { fillCheckout } from '../../scripts/journeys.mjs';
import { DEFAULTS, waitForSession } from '../../scripts/run-journey.mjs';
import { signInToDashboard, watchConsoleErrors } from './helpers.mjs';
import {
  callProjects, panelText, pressInPanel, recordInto
} from './studyHelpers.mjs';

const orderTheLamp = async shop => {
  await shop.getByTestId('nav-category-desk').click();
  await shop.getByTestId('product-link-p9').click();
  await shop.getByTestId('add-to-cart').click();
  await shop.getByTestId('nav-cart').click();
  await shop.getByTestId('checkout-button').click();
  await fillCheckout(shop);
  await shop.getByTestId('place-order').click();
  await shop.waitForURL(/\/order\//);
};

test('a task and a study made in the dashboard show how each attempt went', async ({ browser, page }) => {
  // The worker looks for attempts to grade again once a minute.
  test.setTimeout(300_000);
  const errors = watchConsoleErrors(page);
  const name = `E2E pages ${randomBytes(4).toString('hex')}`;
  const project = await callProjects('POST', '', { name, site_url: DEFAULTS.site });
  const app = `/app/p/${project.slug}`;
  const visitors = [];
  const newVisitor = async () => {
    const context = await browser.newContext();
    visitors.push(context);
    await recordInto(context, project.ingest_key);
    return context;
  };
  try {
    // A visit to take the success rule from.
    const example = await (await newVisitor()).newPage();
    await example.goto(`${DEFAULTS.site}/?defect=none`);
    await example.waitForFunction(() => window.BehaviorLens?.getSessionId());
    await example.evaluate(() => window.BehaviorLens.identify('Example visitor'));
    await orderTheLamp(example);
    const exampleId = await example.evaluate(() => window.BehaviorLens.getSessionId());
    await example.evaluate(() => window.BehaviorLens.stop());
    await waitForSession(exampleId, { project: project.slug });

    // The task, with its rule chosen from that visit and tried on it.
    await signInToDashboard(page);
    await page.goto(`${app}/tasks`);
    await page.getByRole('link', { name: 'New task' }).click();
    await page.getByRole('textbox', { name: 'Title' }).fill('Buy the desk lamp');
    await page.getByRole('textbox', { name: 'Instructions' }).fill('Find a desk lamp and order it.');
    await page.getByRole('button', { name: 'Create task' }).click();
    await expect(page.getByRole('alert')).toContainText('Add at least one success rule.');
    await page.getByRole('button', { name: '+ Add rule' }).first().click();
    await page.getByRole('combobox', { name: 'Kind of rule' }).click();
    await page.getByRole('option', { name: 'Element' }).click();
    await page.getByRole('button', { name: 'Choose from a session' }).first().click();
    const picker = page.getByRole('dialog', { name: 'Choose an element' });
    await page.getByRole('option', { name: /^Example visitor/ }).click();
    await expect(picker.getByTestId('recorded-rule').filter({ hasText: 'Clicked “Add to cart”' })).toBeVisible();
    await picker.getByRole('button', { name: 'Close' }).click();
    await expect(picker).toBeHidden();
    await page.getByRole('combobox', { name: 'Kind of rule' }).click();
    await page.getByRole('option', { name: 'Site event' }).click();
    await page.getByRole('textbox', { name: 'Event name' }).fill('order_placed');
    await page.getByRole('button', { name: '+ Add event property' }).click();
    await page.getByRole('textbox', { name: 'Property', exact: true }).fill('product_ids');
    await page.getByRole('combobox', { name: 'How the property matches' }).click();
    await page.getByRole('option', { name: 'contains' }).click();
    await page.getByRole('textbox', { name: 'Property value' }).fill('p9');
    await page.getByRole('button', { name: 'Test rules' }).click();
    const tester = page.getByRole('dialog', { name: 'Test rules on a session' });
    await page.getByRole('option', { name: /^Example visitor/ }).click();
    await expect(tester.getByTestId('criteria-trial')).toContainText('Success');
    await tester.getByRole('button', { name: 'Close' }).click();
    await expect(tester).toBeHidden();
    await page.getByRole('button', { name: 'Create task' }).click();
    // Back on the list.
    await expect(page.getByRole('link', { name: 'Buy the desk lamp' })).toBeVisible();

    // The study.
    await page.goto(`${app}/studies`);
    await page.getByRole('link', { name: 'New study' }).click();
    await page.getByRole('textbox', { name: 'Name' }).fill('Lamp study');
    await page.getByRole('textbox', { name: 'Consent text' }).fill('Your visit is recorded for this study.');
    await page.getByRole('button', { name: '+ Add task' }).click();
    await expect(page.getByRole('combobox', { name: 'Task 1' })).toContainText('Buy the desk lamp');
    await page.getByRole('button', { name: 'Open study' }).click();
    await page.getByRole('dialog', { name: 'Open this study?' }).getByRole('button', { name: 'Open study' }).click();
    await expect(page).toHaveURL(/\/studies\/[0-9a-f]{36}$/);
    const link = await page.getByLabel('Participant link').last().inputValue();
    expect(link).toMatch(/\/study\/.+/);
    const studyUrl = page.url();

    // One participant orders the lamp, the other clicks in vain and gives up.
    const takePart = async act => {
      const context = await newVisitor();
      const study = await context.newPage();
      await study.goto(link);
      await study.getByRole('button', { name: 'I agree and want to take part' }).click();
      const [shop] = await Promise.all([
        context.waitForEvent('page'), study.getByRole('button', { name: 'Start task' }).click()
      ]);
      await expect.poll(() => panelText(shop)).toContain('Find a desk lamp and order it.');
      await act(shop);
      await expect.poll(() => panelText(shop)).toContain('your recording is saved');
    };
    await takePart(async shop => {
      await orderTheLamp(shop);
      await pressInPanel(shop, 'I’m done');
    });
    await takePart(async shop => {
      await shop.getByTestId('nav-category-desk').click();
      const box = await shop.locator('h1').first().boundingBox();
      for (let index = 0; index < 5; index += 1) {
        await shop.mouse.click(box.x + 10, box.y + 10);
      }
      await pressInPanel(shop, 'Give up');
    });

    // The study page counts them and refreshes by itself.
    const results = page.getByRole('table', { name: 'Attempts' });
    const rowOf = outcome => results.getByRole('row').filter({ has: page.locator(`[data-outcome="${outcome}"]`) });
    await page.reload();
    await expect(rowOf('success')).toContainText('Participant 1', { timeout: 60_000 });
    await expect(rowOf('failure')).toContainText('Participant 2', { timeout: 60_000 });
    await expect(rowOf('failure')).toContainText('1 rage click', { timeout: 60_000 });
    // A study can only be read.
    await expect(page.getByRole('textbox', { name: 'Consent text' })).toHaveCount(0);

    // The failure: the rule that was not met, and the signal in the Activity Log.
    await rowOf('failure').getByRole('link', { name: 'Open session' }).click();
    const panel = page.getByTestId('task-evaluation-panel');
    await expect(panel.getByTestId('outcome-badge')).toHaveText('Failure');
    await expect(panel.getByTestId('evaluation-check')).toHaveAttribute('data-met', 'false');
    await page.getByRole('tab', { name: 'Activity Log' }).click();
    await expect(page.getByTestId('behaviorlens-activity-event').filter({ hasText: 'Rage clicked' }).first())
      .toBeVisible();

    // The success: its evidence moves the replay to that moment.
    await page.goto(studyUrl);
    await rowOf('success').getByRole('link', { name: 'Open session' }).click();
    const check = panel.getByTestId('evaluation-check');
    await expect(check).toHaveAttribute('data-met', 'true');
    const evidence = check.getByRole('button', { name: /^Jump replay to/ });
    // The player writes 0:11 where the evidence says 00:11.
    const clock = (await evidence.locator('time').textContent()).trim().replace(/^0/, '');
    const position = page.getByTestId('behaviorlens-control-time');
    await expect(position).not.toHaveText(new RegExp(`^${clock} /`));
    await evidence.click();
    await expect(position).toHaveText(new RegExp(`^${clock} /`));

    // The session list names the study and filters by outcome.
    await page.goto(app);
    await expect(page.getByTestId('session-study')).toHaveCount(2);
    await page.goto(`${app}?outcome=success`);
    await expect(page.getByTestId('session-study')).toHaveCount(1);

    // A stricter task grades both attempts again, and keeps the earlier results.
    await page.goto(`${app}/tasks`);
    await page.getByRole('link', { name: 'Buy the desk lamp' }).click();
    await page.getByRole('textbox', { name: 'Property value' }).fill('p1');
    await page.getByRole('button', { name: 'Save task' }).click();
    await expect(page.getByText(/ · Version 2$/)).toBeVisible();
    await page.getByRole('link', { name: 'Buy the desk lamp' }).click();
    await expect(page.getByTestId('task-version-1')).toBeVisible();
    await expect.poll(async () => (await callProjects('GET', `/${project.slug}/attempts`)).items
      .map(item => item.evaluation?.task_version), { timeout: 120_000 }).toEqual([2, 2]);
    await page.goto(studyUrl);
    await rowOf('failure').filter({ hasText: 'Participant 1' }).getByRole('link', { name: 'Open session' }).click();
    await expect(panel).toContainText('Was Success under version 1. The rules have changed since.');

    expect(errors).toEqual([]);
  } finally {
    await Promise.all(visitors.map(context => context.close()));
    await callProjects('DELETE', `/${project.slug}`, { name });
  }
});
