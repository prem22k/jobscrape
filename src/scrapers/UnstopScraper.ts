import axios from 'axios';
import { BaseScraper, RawJob, ScrapeResult } from './BaseScraper.js';

type UnstopOpportunity = {
  id?: number;
  title?: string;
  slug?: string;
  type?: string;            // "job" or "internship"
  opportunity_type?: string;
  location?: string;
  tags?: string[];
  created_at?: string;
  updated_at?: string;
  end_date?: string;
  reward?: string;          // "3-8 LPA" for jobs, "₹10,000/month" for internships
  duration?: string;
  status?: string;
  organisation?: {
    name?: string;
    slug?: string;
    logo?: string;
  };
  meta?: {
    total_applications?: number;
    views?: number;
  };
};

type UnstopApiData = {
  data?: UnstopOpportunity[];
  total?: number;
  per_page?: number;
  current_page?: number;
  last_page?: number;
};

type UnstopApiResponse = {
  success?: boolean;
  data?: UnstopApiData;
};

// Tech-related keywords to filter relevant listings
const TECH_KEYWORDS = [
  'software', 'engineer', 'developer', 'web', 'mobile', 'backend', 'frontend',
  'fullstack', 'full stack', 'data', 'machine learning', 'ai', 'ml', 'artificial',
  'deep learning', 'python', 'javascript', 'java', 'react', 'node', 'devops',
  'cloud', 'aws', 'gcp', 'azure', 'kubernetes', 'docker', 'android', 'ios',
  'flutter', 'security', 'cyber', 'blockchain', 'database', 'sql', 'api',
  'sre', 'site reliability', 'platform', 'infrastructure', 'tech', 'computer',
  'coding', 'programming', 'intern', 'it ', 'information technology',
];

export default class UnstopScraper extends BaseScraper {
  readonly sourceName = 'Unstop';
  readonly targetUrl = 'https://unstop.com/api/public/opportunity/search-new';
  readonly targetUrls = [
    'https://unstop.com/jobs',
    'https://unstop.com/internships',
  ];

  private readonly opportunityTypes = ['jobs', 'internship'] as const;
  private readonly maxPagesPerType = 15; // 15 pages × 20 = 300 per type → ~600 total
  private readonly pageSize = 20;

  async scrape(): Promise<ScrapeResult> {
    const dedupedJobs = new Map<string, RawJob>();

    for (const oppType of this.opportunityTypes) {
      console.log(`[UnstopScraper] Fetching ${oppType} listings via internal API...`);

      let pagesScraped = 0;
      let totalPages = this.maxPagesPerType;

      for (let page = 1; page <= totalPages; page++) {
        try {
          const response = await axios.get<UnstopApiResponse>(this.targetUrl, {
            params: {
              opportunity: oppType,
              filters: 'All,Open,All',
              page,
              size: this.pageSize,
            },
            headers: {
              'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/125.0.0.0 Safari/537.36',
              'Accept': 'application/json, text/plain, */*',
              'Accept-Language': 'en-US,en;q=0.9',
              'Referer': oppType === 'jobs' ? 'https://unstop.com/jobs' : 'https://unstop.com/internships',
              'Origin': 'https://unstop.com',
            },
            timeout: 15000,
          });

          const apiData = response.data?.data;
          if (!apiData) {
            console.warn(`[UnstopScraper] Unexpected response format on page ${page} for ${oppType}.`);
            break;
          }

          const listings = apiData.data ?? [];
          if (listings.length === 0) {
            console.log(`[UnstopScraper] No more ${oppType} listings at page ${page}. Stopping.`);
            break;
          }

          // Update totalPages from the response on the first page
          if (page === 1 && apiData.last_page) {
            totalPages = Math.min(apiData.last_page, this.maxPagesPerType);
            console.log(`[UnstopScraper] ${oppType}: ${apiData.total ?? '?'} total listings across ${apiData.last_page} pages. Will scrape up to ${totalPages}.`);
          }

          let techCount = 0;
          for (const item of listings) {
            if (!item.id || !item.title) continue;

            // Filter for tech-relevant roles only
            if (!this.isTechListing(item)) continue;

            const slug = item.slug ?? '';
            const typeSegment = oppType === 'internship' ? 'internship' : 'jobs';
            const jobUrl = `https://unstop.com/${typeSegment}/${slug}-${item.id}`;

            if (dedupedJobs.has(jobUrl)) continue;

            const isRemote = (item.location ?? '').toLowerCase().includes('work from home')
              || (item.tags ?? []).some(t => /remote|wfh|work from home/i.test(t));

            dedupedJobs.set(jobUrl, {
              title: item.title.trim(),
              company: item.organisation?.name?.trim() ?? 'Unknown Company',
              location: isRemote ? 'Remote' : (item.location?.trim() ?? 'Unknown'),
              description: [
                item.tags?.join(', '),
                item.reward ? `Reward: ${item.reward}` : '',
                item.duration ? `Duration: ${item.duration}` : '',
              ].filter(Boolean).join(' | ').slice(0, 500),
              jobType: oppType === 'internship' ? 'Internship' : 'Full-time',
              url: jobUrl,
              source: this.sourceName,
              sourceKind: 'official_api',
              recordKind: 'live',
              postedAt: item.created_at ? new Date(item.created_at) : new Date(),
              metadata: {
                unstopId: item.id,
                slug,
                deadline: item.end_date,
                reward: item.reward,
                duration: item.duration,
                totalApplications: item.meta?.total_applications,
                tags: item.tags ?? [],
                status: item.status,
              },
            });
            techCount++;
          }

          pagesScraped++;
          console.log(`[UnstopScraper] ${oppType} page ${page}/${totalPages}: ${listings.length} listings, ${techCount} tech matches (total: ${dedupedJobs.size}).`);

          // Polite delay between pages
          await this.delay(1000);

        } catch (error: any) {
          console.warn(`[UnstopScraper] Error on ${oppType} page ${page}: ${error.message}`);
          // If we get a 429 or 403, back off and stop this type
          if (error.response?.status === 429 || error.response?.status === 403) {
            console.warn(`[UnstopScraper] Rate-limited or blocked for ${oppType}. Stopping this type.`);
            break;
          }
          break;
        }
      }

      console.log(`[UnstopScraper] Finished ${oppType}: scraped ${pagesScraped} pages.`);

      // Delay between the jobs and internships requests
      await this.delay(2000);
    }

    const jobs = [...dedupedJobs.values()];
    console.log(`[UnstopScraper] Total tech listings collected: ${jobs.length}`);
    return {
      jobs,
      stats: {
        liveJobs: jobs.length,
        fallbackJobs: 0,
        blockedJobs: 0,
        parseFailures: jobs.length === 0 ? 1 : 0,
      },
    };
  }

  private isTechListing(item: UnstopOpportunity): boolean {
    const searchText = [
      item.title ?? '',
      ...(item.tags ?? []),
      item.organisation?.name ?? '',
    ].join(' ').toLowerCase();

    return TECH_KEYWORDS.some(kw => searchText.includes(kw));
  }
}
