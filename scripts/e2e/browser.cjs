// Browser walk-through against a running server (best with FAHEEM_FAKE_GOOGLE=1) through a Chrome started with
// --remote-debugging-port and a fake mic (--use-fake-ui-for-media-stream --use-fake-device-for-media-stream).
// usage: CDP=http://127.0.0.1:9341 W=1920 H=1080 node scripts/e2e/browser.cjs <screenshot-dir>
const { chromium } = require('playwright-core');
(async () => {
  const dir = process.argv[2];
  const b = await chromium.connectOverCDP(process.env.CDP || 'http://127.0.0.1:9341');
  const page = b.contexts()[0].pages()[0] || await b.contexts()[0].newPage();
  await page.setViewportSize({ width: +(process.env.W||1920), height: +(process.env.H||1080) });
  await page.goto('http://127.0.0.1:4700/'); await page.waitForTimeout(1200);
  await page.screenshot({ path: dir + '/01-idle.png' });
  await page.locator('button.mic').click(); await page.waitForTimeout(1200); await page.getByText('اقفل المايك').click();
  await page.waitForTimeout(16000);
  await page.screenshot({ path: dir + '/02-morning-briefing.png' });
  await page.locator('.controls input').fill('رد على أحمد إن بكرة الساعة خمسة ونص تمام، واحجز المعاد معاه نص ساعة، وفكرني بيه قبلها بربع ساعة');
  await page.keyboard.press('Enter');
  await page.locator('.approval').first().waitFor({ timeout: 45000 }); await page.waitForTimeout(6000);
  await page.screenshot({ path: dir + '/03-approval.png' });
  await page.locator('.controls input').fill('تمام ابعته واحجزه'); await page.keyboard.press('Enter');
  await page.waitForTimeout(14000);
  await page.screenshot({ path: dir + '/04-receipts.png' });
  await page.locator('.controls input').fill('يا فهيم، إحنا وصلنا لفين في تطويرك؟'); await page.keyboard.press('Enter');
  await page.waitForTimeout(16000);
  await page.screenshot({ path: dir + '/05-development-status.png' });
  console.log(await page.evaluate(() => document.querySelector('.talk')?.innerText));
  await page.getByText('خلاص').click().catch(() => {});
  await b.close();
})().catch(e => { console.error(e.message); process.exit(1); });
