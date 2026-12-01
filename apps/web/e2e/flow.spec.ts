import { expect, test } from '@playwright/test';

/** Golden path: sign in -> create post -> comment -> vote -> DM in real time (two browsers). */
const login = async (page: import('@playwright/test').Page, email: string) => {
  await page.goto('/login');
  await page.getByLabel(/email or username/i).fill(email);
  await page.getByLabel(/password/i).fill('password123');
  await page.getByRole('button', { name: /sign in/i }).click();
  await expect(page.getByRole('heading', { name: /welcome back/i })).toBeVisible();
};

test('create post → comment → vote → DM', async ({ browser }) => {
  const stamp = Date.now().toString(36);
  const ava = await (await browser.newContext()).newPage();
  await login(ava, 'ava@hearth.dev');

  // Create a post
  await ava.getByRole('link', { name: /new thread/i }).click();
  await ava.getByPlaceholder("What's on your mind?").fill(`Playwright thread ${stamp}`);
  await ava.locator('textarea').fill('Created by an **automated** e2e test.');
  await ava.getByRole('button', { name: /publish thread/i }).click();
  await expect(ava.getByRole('heading', { name: `Playwright thread ${stamp}` })).toBeVisible();

  // Comment
  await ava.getByPlaceholder(/share your thoughts/i).fill('First!');
  await ava.getByRole('button', { name: /^comment$/i }).click();
  await expect(ava.getByText('First!')).toBeVisible();

  // Vote (score goes 0 -> 1)
  await ava.getByRole('button', { name: 'Upvote' }).first().click();
  await expect(ava.locator('article').getByText('1', { exact: true })).toBeVisible();

  // DM: priya receives ava's message live
  const priya = await (await browser.newContext()).newPage();
  await login(priya, 'priya@hearth.dev');
  await priya.goto('/chat');
  await priya.getByRole('button', { name: /ava chen/i }).first().click();

  await ava.goto('/chat');
  await ava.getByRole('button', { name: /priya natarajan/i }).first().click();
  await ava.getByPlaceholder(/message @priya/i).fill(`hello from e2e ${stamp}`);
  await ava.keyboard.press('Enter');

  await expect(priya.getByText(`hello from e2e ${stamp}`)).toBeVisible({ timeout: 10_000 });
});
