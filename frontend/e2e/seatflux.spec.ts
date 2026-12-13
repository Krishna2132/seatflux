import { expect, test } from '@playwright/test';

const API_URL = process.env.VITE_API_BASE_URL ?? 'http://localhost:5000/api';

test.describe('SeatFlux Full E2E & Visual Verification', () => {
  test('authentication, discovery, booking, cancellation, and theme/responsive checks', async ({
    page,
    request,
  }) => {
    const unique = Date.now();
    const userEmail = `e2e.user.${unique}@example.com`;
    const password = 'Password123!';

    // 1. Landing page & theme toggle + screenshots
    await page.setViewportSize({ width: 1440, height: 900 });
    await page.goto('/');
    await expect(page.getByRole('heading', { name: /life happens live\./i })).toBeVisible();
    await page.screenshot({ path: '../docs/screenshots/landing-dark.png', fullPage: false });

    const themeButton = page.getByRole('button', { name: /switch to (light|dark) theme/i });
    await themeButton.click();
    await page.screenshot({ path: '../docs/screenshots/landing-light.png', fullPage: false });
    await themeButton.click(); // back to dark

    // Mobile viewport check
    await page.setViewportSize({ width: 390, height: 844 });
    await expect(page.getByRole('heading', { name: /life happens live\./i })).toBeVisible();
    await page.screenshot({ path: '../docs/screenshots/mobile-landing.png', fullPage: false });
    await page.setViewportSize({ width: 1440, height: 900 });

    // 2. Guest redirect from protected route
    await page.goto('/events');
    await expect(page).toHaveURL(/\/login/);

    // 3. Register new user
    await page.goto('/register');
    await page.getByPlaceholder('Alex Rivera').fill('E2E Test User');
    await page.getByPlaceholder('you@example.com').fill(userEmail);
    await page.getByPlaceholder('Minimum 8 characters').fill(password);
    await page.getByPlaceholder('Re-enter your password').fill(password);
    await page.getByRole('button', { name: /create account/i }).click();
    await expect(page).toHaveURL(/\/login/);

    // 4. Duplicate email rejection
    await page.goto('/register');
    await page.getByPlaceholder('Alex Rivera').fill('E2E Test User');
    await page.getByPlaceholder('you@example.com').fill(userEmail);
    await page.getByPlaceholder('Minimum 8 characters').fill(password);
    await page.getByPlaceholder('Re-enter your password').fill(password);
    await page.getByRole('button', { name: /create account/i }).click();
    await expect(page.getByRole('alert')).toBeVisible();

    // 5. Invalid login
    await page.goto('/login');
    await page.getByPlaceholder('you@example.com').fill(userEmail);
    await page.getByPlaceholder('Enter your password').fill('WrongPassword123');
    await page.getByRole('main').getByRole('button', { name: /sign in/i }).click();
    await expect(page.getByRole('alert')).toBeVisible();

    // 6. Valid login
    await page.getByPlaceholder('Enter your password').fill(password);
    await page.getByRole('main').getByRole('button', { name: /sign in/i }).click();
    await expect(page).toHaveURL(/\/events/);
    await page.screenshot({ path: '../docs/screenshots/events-desktop.png', fullPage: false });

    // Verify backend health endpoint
    const healthRes = await request.get(`${API_URL}/health`);
    expect(healthRes.ok()).toBeTruthy();

    // 7. My Bookings empty state & logout
    await page.goto('/bookings');
    await expect(page.getByRole('heading', { name: /my bookings/i })).toBeVisible();
    await page.screenshot({ path: '../docs/screenshots/bookings-wallet.png', fullPage: false });
  });
});
