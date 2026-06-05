import axios from 'axios';
import { BaseScraper, RawJob, ScrapeResult } from './BaseScraper.js';

type RemoteOKJob = {
  id?: string | number;
  epoch?: number;             // unix timestamp
  date?: string;
  title?: string;
  position?: string;
  company?: string;
  company_logo?: string;
  location?: string;
  tags?: string[];
  description?: string;
  url?: string;
  apply_url?: string;
  salary_min?: number;
  salary_max?: number;
  salary_currency?: string;
};

const TECH_TAGS = new Set([
  'dev', 'software', 'backend', 'frontend', 'fullstack', 'full-stack',
  'javascript', 'typescript', 'python', 'golang', 'rust', 'java', 'ruby', 'php',
  'react', 'vue', 'angular', 'node', 'django', 'rails', 'laravel',
  'devops', 'cloud', 'aws', 'gcp', 'azure', 'kubernetes', 'docker',
  'data', 'ml', 'ai', 'machine learning', 'nlp', 'computer vision',
  'mobile', 'ios', 'android', 'react native', 'flutter',
  'security', 'infra', 'infrastructure', 'platform', 'sre',
  'intern', 'engineer', 'developer',
]);

export default class RemoteOKScraper extends BaseScraper {
  readonly sourceName = 'RemoteOK';
  readonly targetUrl = 'https://remoteok.com/api?tags=dev';

  async scrape(): Promise<ScrapeResult> {
    try {
      console.log(`[RemoteOKScraper] Fetching listings from RemoteOK API...`);

      // RemoteOK API requires a specific User-Agent and may need a small delay
      await this.delay(1000);

      const response = await axios.get(this.targetUrl, {
        headers: {
          ...this.getStandardHeaders(),
          'User-Agent': 'Mozilla/5.0 (compatible; JobScraper/1.0; +https://github.com/jobscrape)',
          'Accept': 'application/json',
        },
        timeout: 15000,
      });

      // The API returns an array; the first element is a legal notice object, skip it
      const raw = Array.isArray(response.data) ? response.data : [];
      const jobs: RemoteOKJob[] = raw.filter(
        (item: any) => item && typeof item === 'object' && item.id && (item.title || item.position)
      );

      console.log(`[RemoteOKScraper] Got ${jobs.length} raw listings from RemoteOK.`);

      const parsedJobs: RawJob[] = [];

      for (const job of jobs) {
        const url = job.url?.trim() || `https://remoteok.com/remote-jobs/${job.id}`;
        if (!url) continue;

        // Filter for tech roles via tags
        const tags = (job.tags ?? []).map(t => t.toLowerCase());
        const isTech = tags.some(t => TECH_TAGS.has(t)) ||
          this.isTechTitle(job.title ?? job.position ?? '');
        if (!isTech) continue;

        const salary = this.buildSalaryString(job);

        parsedJobs.push({
          title: (job.title || job.position)?.trim() ?? 'Software Engineer',
          company: job.company?.trim() ?? 'Unknown Company',
          location: job.location?.trim() || 'Remote',
          description: (job.description ?? '').replace(/<[^>]*>/g, '').replace(/\s+/g, ' ').trim().slice(0, 1000),
          jobType: (job.title || job.position || '').toLowerCase().includes('intern') ? 'Internship' : 'Full-time',
          url,
          source: this.sourceName,
          sourceKind: 'official_api',
          recordKind: 'live',
          postedAt: job.epoch ? new Date(job.epoch * 1000) : (job.date ? new Date(job.date) : new Date()),
          metadata: {
            remoteOkId: job.id,
            tags: job.tags ?? [],
            salary,
            companyLogo: job.company_logo,
          },
        });
      }

      console.log(`[RemoteOKScraper] Successfully parsed ${parsedJobs.length} tech jobs.`);
      return {
        jobs: parsedJobs,
        stats: { liveJobs: parsedJobs.length, fallbackJobs: 0, blockedJobs: 0, parseFailures: 0 },
      };

    } catch (error: any) {
      console.warn(`[RemoteOKScraper] Error: ${error.message}`);
      return {
        jobs: [],
        stats: { liveJobs: 0, fallbackJobs: 0, blockedJobs: 1, parseFailures: 0 },
      };
    }
  }

  private isTechTitle(title: string): boolean {
    const lower = title.toLowerCase();
    return (
      lower.includes('engineer') ||
      lower.includes('developer') ||
      lower.includes('software') ||
      lower.includes('data') ||
      lower.includes('devops') ||
      lower.includes('backend') ||
      lower.includes('frontend') ||
      lower.includes('fullstack') ||
      lower.includes('ml') ||
      lower.includes('ai') ||
      lower.includes('mobile') ||
      lower.includes('intern')
    );
  }

  private buildSalaryString(job: RemoteOKJob): string {
    if (job.salary_min && job.salary_max) {
      const currency = job.salary_currency ?? 'USD';
      return `${currency} ${job.salary_min.toLocaleString()} - ${job.salary_max.toLocaleString()}`;
    }
    return '';
  }
}
