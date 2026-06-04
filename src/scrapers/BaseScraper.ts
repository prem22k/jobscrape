export interface RawJob {
  title: string;
  company: string;
  location: string;
  description: string;
  jobType: string;
  url: string;
  source: string;
  postedAt?: Date;
  metadata?: Record<string, any>;
  sourceKind: SourceKind;
  recordKind?: RecordKind;
}

export type SourceKind = 'official_api' | 'ats_feed' | 'browser_scrape' | 'mock_disabled';

export type RecordKind = 'live' | 'fallback_sample';

export type ScrapeStats = {
  liveJobs: number;
  fallbackJobs: number;
  blockedJobs: number;
  parseFailures: number;
};

export type ScrapeResult = {
  jobs: RawJob[];
  stats: ScrapeStats;
};

export abstract class BaseScraper {
  abstract readonly sourceName: string;
  abstract readonly targetUrl: string;

  /**
   * Run the scraper and return a list of parsed raw jobs.
   */
  abstract scrape(): Promise<ScrapeResult>;

  /**
   * Standardized request headers mimicking standard browser traffic.
   */
  protected getStandardHeaders(): Record<string, string> {
    return {
      'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/125.0.0.0 Safari/537.36',
      'Accept': 'application/json, text/plain, */*',
      'Accept-Language': 'en-US,en;q=0.9',
      'Referer': 'https://google.com',
      'Cache-Control': 'no-cache',
    };
  }

  /**
   * Returns browser-like headers including a randomised User-Agent.
   */
  protected getHeaders(): Record<string, string> {
    const userAgents = [
      'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/125.0.0.0 Safari/537.36',
      'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0.0.0 Safari/537.36',
      'Mozilla/5.0 (Windows NT 10.0; Win64; x64; rv:126.0) Gecko/20100101 Firefox/126.0',
      'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.5 Safari/605.1.15'
    ];
    const randomAgent = userAgents[Math.floor(Math.random() * userAgents.length)];
    return {
      ...this.getStandardHeaders(),
      'User-Agent': randomAgent,
      'Accept': 'text/html,application/xhtml+xml,application/xml;q=0.9,image/webp,*/*;q=0.8',
      'Upgrade-Insecure-Requests': '1'
    };
  }

  /**
   * Helper utility to delay execution (rate-limiting).
   */
  protected delay(ms: number): Promise<void> {
    return new Promise((resolve) => setTimeout(resolve, ms));
  }
}
