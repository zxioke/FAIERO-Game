const { test, expect } = require('@playwright/test');

const BASE_URL = process.env.PLAYWRIGHT_BASE_URL || 'http://localhost:3001';

function logBrowserConsole(page) {
  page.on('console', (msg) => {
    const type = msg.type();
    const text = msg.text();
    console.log(`[browser:${type}] ${text}`);
  });
  page.on('pageerror', (err) => {
    console.log(`[pageerror] ${err.message}`);
  });
}

test('hero flow: write story, upload image, trigger generation', async ({ page }) => {
  test.setTimeout(240000);
  logBrowserConsole(page);

  const roomId = `pw-${Date.now()}`;

  await page.goto(BASE_URL, { waitUntil: 'domcontentloaded' });

  await page.selectOption('#characterSelect', '3');
  await page.fill('#roomNumber', roomId);
  await page.click('#enterRoom');

  await page.waitForSelector('#mainPage:not(.hidden)', { timeout: 15000 });

  await page.click('#hero3');
  await page.waitForSelector('#heroModal3:not(.hidden)', { timeout: 10000 });

  await page.fill('#heroStory3', 'Automated test hero story, verifying upload and generation flow.');

  const fileInput = await page.$('#fileInput3');
  await fileInput.setInputFiles('tests/sample-hero.png');

  await page.waitForTimeout(1000);

  await page.click('#generateHeroImage3');

  try {
    await page.waitForSelector('#generatedImage3:not(.hidden)', { timeout: 210000 });
  } catch (err) {
    console.log('[test] Image was not generated within the time limit.');
    throw err;
  }

  const previewVisible = await page.locator('#generatedImage3').isVisible();
  expect(previewVisible).toBeTruthy();
});
