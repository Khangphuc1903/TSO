import { expect, test } from '@playwright/test';

test('user can create, inspect, and delete a campus event', async ({ page }) => {
  const uniqueTitle = `E2E Robotics Fair ${Date.now()}`;

  await page.goto('/');
  await expect(page.getByRole('heading', { name: 'Campus Event Board' })).toBeVisible();

  await page.getByLabel('Title *').fill(uniqueTitle);
  await page.getByLabel('Category *').selectOption('Club');
  await page.getByLabel('Date & Time *').fill('2026-12-28T15:30');
  await page.getByLabel('Location *').fill('Engineering Hall');
  await page.getByLabel('Description').fill('End-to-end test event');

  await page.getByRole('button', { name: 'Create Event' }).click();

  const cardTitle = page.getByRole('button', { name: uniqueTitle });
  await expect(cardTitle).toBeVisible();

  await cardTitle.click();
  const dialog = page.getByRole('dialog');
  await expect(dialog).toBeVisible();
  await expect(dialog.getByText('End-to-end test event')).toBeVisible();
  await dialog.getByRole('button', { name: 'Close event details' }).click();
  await expect(dialog).toBeHidden();

  page.once('dialog', (confirmDialog) => confirmDialog.accept());
  const card = page.locator('article', { hasText: uniqueTitle });
  await card.getByRole('button', { name: 'Delete' }).click();

  await expect(page.getByRole('button', { name: uniqueTitle })).toBeHidden();
});
