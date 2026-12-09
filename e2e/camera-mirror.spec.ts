import { test, expect } from '@playwright/test';
import { setupPageErrorHandler, loginAnonymously } from './test-utils';

test.describe('Camera Mirroring', () => {
  test.beforeEach(async ({ page }) => {
    setupPageErrorHandler(page);
    await page.goto('/');
    await loginAnonymously(page);
  });

  test('mirrors self-view by default, toggles from camera menu, and persists', async ({ page }) => {
    await page.getByRole('button', { name: 'Start Meeting' }).click();
    await expect(page.getByTitle('Leave meeting')).toBeVisible({ timeout: 15000 });
    const meetingUrl = page.url();

    await page.getByTitle('Turn on camera').click();
    await expect(page.getByTitle('Turn off camera')).toBeVisible();

    const localVideo = page.getByTestId('video-tile').first().locator('video');
    await expect(localVideo).toBeVisible();
    await expect(localVideo).toHaveCSS('transform', 'matrix(-1, 0, 0, 1, 0, 0)');

    await page.getByTitle('Camera settings').click();
    const mirrorToggle = page.getByRole('menuitemcheckbox', { name: 'Mirror video' });
    await expect(mirrorToggle).toBeVisible();
    await expect(mirrorToggle).toHaveAttribute('aria-checked', 'true');

    await mirrorToggle.click();
    await expect(mirrorToggle).toHaveAttribute('aria-checked', 'false');
    await expect(localVideo).toHaveCSS('transform', 'none');

    // Reload the same meeting and confirm the unmirrored preference persists.
    await page.goto(meetingUrl);
    await page.reload();
    await expect(page.getByTitle('Turn off camera')).toBeVisible({ timeout: 15000 });
    await expect(page.getByTestId('video-tile').first().locator('video')).toHaveCSS('transform', 'none');
  });

  test('auto-unmirrors rear camera and hides mirror toggle while active', async ({ browser }) => {
    const context = await browser.newContext({ permissions: ['camera', 'microphone'] });
    try {
      const page = await context.newPage();
      setupPageErrorHandler(page);
      await page.addInitScript(() => {
        const origGetUserMedia = navigator.mediaDevices.getUserMedia.bind(navigator.mediaDevices);
        navigator.mediaDevices.getUserMedia = async (constraints) => {
          const stream = await origGetUserMedia(constraints);
          for (const track of stream.getVideoTracks()) {
            const origGetSettings = track.getSettings.bind(track);
            track.getSettings = () => ({ ...origGetSettings(), facingMode: 'environment' });
          }
          return stream;
        };
      });
      await page.goto('/');
      await loginAnonymously(page);

      await page.getByRole('button', { name: 'Start Meeting' }).click();
      await expect(page.getByTitle('Leave meeting')).toBeVisible({ timeout: 15000 });

      await page.getByTitle('Turn on camera').click();
      await expect(page.getByTitle('Turn off camera')).toBeVisible();

      const localVideo = page.getByTestId('video-tile').first().locator('video');
      await expect(localVideo).toBeVisible();
      await expect(localVideo).toHaveCSS('transform', 'none');

      await page.getByTitle('Camera settings').click();
      await expect(page.getByRole('menuitemcheckbox', { name: 'Mirror video' })).toHaveCount(0);
    } finally {
      await context.close();
    }
  });
});
