import type { Browser, Page } from 'playwright';
import { chromium } from 'playwright-extra';
import stealth from 'puppeteer-extra-plugin-stealth';

chromium.use(stealth());

export class BrowserService {
  private browser: Browser | null = null;

  async init(): Promise<void> {
    if (!this.browser) {
      console.log('[BrowserService] Launching stealth browser...');
      this.browser = await chromium.launch({ headless: true });
    }
  }

  async getPage(): Promise<Page> {
    await this.init();
    if (!this.browser) {
      throw new Error('Browser failed to initialize');
    }
    const context = await this.browser.newContext({
      userAgent: 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/125.0.0.0 Safari/537.36',
    });
    return await context.newPage();
  }

  async close(): Promise<void> {
    if (this.browser) {
      console.log('[BrowserService] Closing browser...');
      await this.browser.close();
      this.browser = null;
    }
  }
}

export const browserService = new BrowserService();
