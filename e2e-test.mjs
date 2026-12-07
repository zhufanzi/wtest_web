import { chromium } from 'playwright';
import fs from 'fs';

const ScreenshotDir = 'f:/wlw测试用例管理平台/TestCaseManagementPlatform';
const results = [];

const browser = await chromium.launch({ headless: false });
const context = await browser.newContext({ viewport: { width: 1440, height: 900 } });
const page = await context.newPage();

try {
  // Step 1: Navigate to app
  results.push('=== Step 1: Navigate ===');
  await page.goto('http://localhost:5173/', { waitUntil: 'networkidle', timeout: 30000 });
  results.push(`URL: ${page.url()}`);
  results.push(`Title: ${await page.title()}`);

  // Step 2: Wait for loading to finish
  results.push('\n=== Step 2: Wait for page load ===');
  try {
    await page.waitForFunction(() => {
      const body = document.body.innerText;
      return body && body.trim() !== '' && !body.includes('正在加载');
    }, { timeout: 15000 });
    results.push('Page loaded successfully');
  } catch (e) {
    results.push(`Wait timeout: page still loading or empty. Trying alternative...`);
  }

  // Take screenshot 1: current state
  await page.screenshot({ path: `${ScreenshotDir}/screenshot-01-initial.png`, fullPage: true });
  results.push('Screenshot saved: screenshot-01-initial.png');

  // Step 3: Check for login UI
  results.push('\n=== Step 3: Check login UI ===');
  const pageText = await page.evaluate(() => document.body.innerText.substring(0, 2000));
  results.push(`Page text: "${pageText.substring(0, 300)}"`);

  // Check for login/register toggle, username/password inputs
  const hasLoginText = await page.getByText('登录').count();
  const hasRegisterText = await page.getByText('注册').count();
  const hasUsernameLabel = await page.getByLabel('用户名').count();
  const hasPasswordLabel = await page.getByLabel('密码').count();
  const hasUsernameInput = await page.locator('input[type="text"], input[placeholder*="用户名"], input[name*="user"]').count();
  const hasPasswordInput = await page.locator('input[type="password"]').count();

  results.push(`Has "登录" text: ${hasLoginText > 0}`);
  results.push(`Has "注册" text: ${hasRegisterText > 0}`);
  results.push(`Has username input: ${hasUsernameInput > 0 || hasUsernameLabel > 0}`);
  results.push(`Has password input: ${hasPasswordInput > 0 || hasPasswordLabel > 0}`);

  // Step 4: Switch to register mode if available
  results.push('\n=== Step 4: Try register ===');
  try {
    // Look for register toggle button
    const registerBtn = page.getByText('注册').first();
    const registerCount = await registerBtn.count();
    if (registerCount > 0) {
      const btnText = await registerBtn.textContent();
      results.push(`Found register button text: "${btnText}"`);

      // If we're in login mode, switch to register mode
      // Check if button says "注册并登录" (we're in register mode) or something else
      if (btnText.includes('点此注册')) {
        results.push('Switching to register mode...');
        await registerBtn.click();
        await page.waitForTimeout(500);
      }

      await page.screenshot({ path: `${ScreenshotDir}/screenshot-02-before-register.png`, fullPage: true });
    }
  } catch (e) {
    results.push(`Toggle error: ${e.message}`);
  }

  // Step 5: Fill and submit register form
  results.push('\n=== Step 5: Fill register form ===');
  const usernameInput = page.locator('input[type="text"], input[placeholder*="用户名"]').first();
  const passwordInput = page.locator('input[type="password"]').first();

  if ((await usernameInput.count()) > 0 && (await passwordInput.count()) > 0) {
    await usernameInput.fill('devuser');
    await passwordInput.fill('devpass123456');
    results.push('Filled username and password');

    await page.screenshot({ path: `${ScreenshotDir}/screenshot-03-form-filled.png`, fullPage: true });

    // Click submit button
    const submitBtn = page.locator('button[type="submit"], button:has-text("注册"), button:has-text("登录")').first();
    const submitText = await submitBtn.textContent();
    results.push(`Submit button text: "${submitText}"`);

    await submitBtn.click();
    results.push('Clicked submit');

    // Wait for result
    await page.waitForTimeout(3000);
    await page.screenshot({ path: `${ScreenshotDir}/screenshot-04-after-submit.png`, fullPage: true });

    const currentText = await page.evaluate(() => document.body.innerText.substring(0, 2000));
    results.push(`After submit text: "${currentText.substring(0, 500)}"`);
    results.push(`Current URL: ${page.url()}`);

    // Check if we're logged in (no longer on login page)
    if (!currentText.includes('登录') || page.url() !== 'http://localhost:5173/') {
      results.push('SUCCESS: Form submitted, may be logged in');
    } else {
      // Check for error messages
      const errorText = await page.evaluate(() => {
        const alerts = document.querySelectorAll('[role="alert"], .login-error, .alert');
        return Array.from(alerts).map(a => a.textContent).join(', ');
      });
      if (errorText) {
        results.push(`Error messages: ${errorText}`);
      } else {
        results.push('Still on login page, checking status...');
      }
    }
  } else {
    results.push('ERROR: Could not find input fields');
  }

  // Final screenshot
  await page.waitForTimeout(2000);
  await page.screenshot({ path: `${ScreenshotDir}/screenshot-05-final.png`, fullPage: true });
  results.push('\nFinal URL: ' + page.url());
  results.push('All screenshots saved.');

} catch (e) {
  results.push(`\nFATAL ERROR: ${e.message}`);
  results.push(e.stack);
} finally {
  // Write results
  fs.writeFileSync(`${ScreenshotDir}/test-results.txt`, results.join('\n'));
  console.log(results.join('\n'));
  await browser.close();
}
