import { randomBytes } from 'node:crypto';
import { expect, test } from '@playwright/test';
import { signInToDashboard } from './helpers.mjs';

// A throwaway account for this run. Its membership is removed again at the end;
// the account itself stays behind in the local database.
const suffix = randomBytes(4).toString('hex');
const invitee = {
  name: `E2E Invitee ${suffix}`,
  username: `e2e-${suffix}`,
  email: `e2e-${suffix}@example.test`,
  password: randomBytes(12).toString('hex')
};

test('an owner invites someone, who registers, joins, and loses access when removed', async ({ page, browser }) => {
  // The owner creates a single-use invitation link.
  await signInToDashboard(page);
  await expect(page).toHaveURL(/\/app\/p\/demo-shop$/);
  await page.getByRole('link', { name: 'Members' }).click();
  await page.getByRole('button', { name: 'Create invitation link' }).click();
  const linkField = page.getByLabel(/Link for one member/);
  await expect(linkField).toHaveValue(/\/app\/invite\/.+/);
  const invitationUrl = await linkField.inputValue();

  // Someone with no account opens it, registers, and joins on purpose.
  const context = await browser.newContext();
  const visitor = await context.newPage();
  try {
    await visitor.goto(invitationUrl);
    // The link opens the register form, naming the project, who sent it and the role.
    await expect(visitor.getByRole('heading', { name: 'Join Demo Shop' })).toBeVisible();
    await expect(visitor.getByRole('note')).toHaveText(/Demo Reviewer invited you to Demo Shop as a member$/);
    await visitor.getByLabel('Name', { exact: true }).fill(invitee.name);
    await visitor.getByLabel('Username', { exact: true }).fill(invitee.username);
    await visitor.getByLabel('Email', { exact: true }).fill(invitee.email);
    await visitor.getByLabel('Password', { exact: true }).fill(invitee.password);
    // Creating the account from the link is the choice to join: no second Join press.
    await visitor.getByRole('button', { name: 'Create account and join' }).click();
    await expect(visitor).toHaveURL(/\/app\/p\/demo-shop$/);
    await expect(visitor.getByRole('heading', { name: 'Sessions', exact: true })).toBeVisible();
    await expect(visitor.locator('.standalone-user')).toHaveText(invitee.name);

    // Members see settings read-only and cannot invite.
    await visitor.getByRole('link', { name: 'Project Settings' }).click();
    await expect(visitor.getByTestId('project-snippet')).toContainText('data-project-key');
    await expect(visitor.getByRole('button', { name: 'Save settings' })).toHaveCount(0);
    await visitor.getByRole('link', { name: 'Members' }).click();
    await expect(visitor.getByTestId(`project-member-${invitee.username}`)).toBeVisible();
    await expect(visitor.getByRole('button', { name: 'Create invitation link' })).toHaveCount(0);

    // The link is spent: a second visit cannot use it.
    await visitor.goto(invitationUrl);
    await expect(visitor.getByRole('heading', { name: /not valid any more/i })).toBeVisible();

    // The owner removes the new member, who then cannot open the project.
    await page.reload();
    const row = page.getByTestId(`project-member-${invitee.username}`);
    await expect(row).toBeVisible();
    await row.getByRole('button', { name: `Remove ${invitee.name}` }).click();
    await page.getByRole('dialog').getByRole('button', { name: 'Remove member' }).click();
    await expect(row).toHaveCount(0);

    await visitor.goto(new URL('/app/p/demo-shop', invitationUrl).href);
    await expect(visitor.getByRole('heading', { name: 'Project not found' })).toBeVisible();
  } finally {
    await context.close();
  }
});

test('signed-out visitors see only the sign-in form', async ({ page }) => {
  await page.goto('/app/p/demo-shop/settings');
  await expect(page.getByRole('heading', { name: 'Welcome back' })).toBeVisible();
  await expect(page.getByTestId('project-snippet')).toHaveCount(0);
  const response = await page.request.get('/api/v1/projects/demo-shop/sessions');
  expect(response.status()).toBe(401);
});
