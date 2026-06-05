import { chromium } from 'playwright-extra';
import stealth from 'puppeteer-extra-plugin-stealth';

chromium.use(stealth());

async function test() {
  const browser = await chromium.launch({ headless: true });
  const context = await browser.newContext({
    userAgent: 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36'
  });
  const page = await context.newPage();
  
  const { config } = await import('./src/config/env.js');
  if (config.wellfoundCookie) {
    const cookies = config.wellfoundCookie.split(';').map(c => {
      const [name, ...rest] = c.trim().split('=');
      return {
        name,
        value: rest.join('='),
        domain: '.wellfound.com',
        path: '/',
      };
    });
    await context.addCookies(cookies);
  }
  
  console.log("Navigating to Wellfound...");
  await page.goto('https://wellfound.com/jobs', { waitUntil: 'domcontentloaded', timeout: 30000 });
  await page.waitForTimeout(5000);
  
  const title = await page.title();
  console.log("Page title:", title);
  
  // Try scrolling to load more
  let previousHeight = 0;
  let currentHeight = await page.evaluate(() => document.body.scrollHeight);
  let scrollAttempts = 0;
  
  console.log("Starting to scroll...");
  while (previousHeight !== currentHeight && scrollAttempts < 5) {
    previousHeight = currentHeight;
    await page.evaluate('window.scrollTo(0, document.body.scrollHeight)');
    await page.waitForTimeout(3000); // wait for load
    currentHeight = await page.evaluate(() => document.body.scrollHeight);
    scrollAttempts++;
    console.log(`Scroll attempt ${scrollAttempts}, height: ${currentHeight}`);
  }
  
  const cards = await page.$$eval('div[data-test="JobCard"], div[class*="styles_component"]', els => els.length);
  console.log("Found cards:", cards);
  
  await page.screenshot({ path: 'wellfound-test.png' });
  console.log("Screenshot saved to wellfound-test.png");
  
  await browser.close();
}
test();
