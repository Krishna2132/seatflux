import { expect, test } from '@playwright/test';

test.describe('SeatFlux E2E', () => {
  test('renders landing page, toggles theme, and redirects guests from /events', async ({
    page,
  }) => {
    await page.goto('/');
    await expect(page.getByRole('heading', { name: /life happens live\./i })).toBeVisible();

    const themeButton = page.getByRole('button', { name: /switch to (light|dark) theme/i });
    await themeButton.click();

    await page.goto('/events');
    await expect(page).toHaveURL(/\/login/);
    await expect(page.getByRole('heading', { name: /welcome back/i })).toBeVisible();
  });

  test('displays responsive layouts on mobile and desktop', async ({ page }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    await page.goto('/');
    await expect(page.getByRole('heading', { name: /life happens live\./i })).toBeVisible();

    await page.setViewportSize({ width: 1440, height: 900 });
    await expect(page.getByRole('button', { name: /explore events/i })).toBeVisible();
  });
});
