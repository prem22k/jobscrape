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
  if (config.yc.cookie) {
    const cookieVal = config.yc.cookie.includes('=') ? config.yc.cookie.split('=')[1] : config.yc.cookie;
    await context.addCookies([{
      name: '_bf_session_key',
      value: cookieVal,
      domain: 'www.workatastartup.com',
      path: '/'
    }]);
  }
  
  console.log("Navigating to YC...");
  await page.goto('https://www.workatastartup.com/companies', { waitUntil: 'domcontentloaded', timeout: 30000 });
  await page.waitForTimeout(5000);
  
  // scroll a few times
  for (let i = 0; i < 5; i++) {
    await page.evaluate(() => window.scrollTo(0, document.body.scrollHeight));
    await page.waitForTimeout(2000);
  }
  
  const startups = await page.evaluate(() => {
    const results: any[] = [];
    const companyLinks = document.querySelectorAll('a[href^="/companies/"]');
    // filter to only those that might be titles
    companyLinks.forEach(link => {
      const href = link.getAttribute('href');
      const text = link.textContent?.trim() || '';
      // avoid sub-links, usually the title is a prominent link
      if (text.length > 2 && !results.find(r => r.url === href)) {
        const card = link.closest('div, li, article');
        results.push({
          company: text,
          url: href,
          text: card ? card.textContent?.slice(0, 100) : ''
        });
      }
    });
    return results;
  });
  
  console.log(`Found ${startups.length} startups.`);
  console.log(startups.slice(0, 5));
  
  await browser.close();
}
test();
