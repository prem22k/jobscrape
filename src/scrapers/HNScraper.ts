import axios from 'axios';
import { BaseScraper, RawJob, ScrapeResult } from './BaseScraper.js';

export interface HNRawJob extends RawJob {
  salary: string;
  isRemote: boolean;
}

export default class HNScraper extends BaseScraper {
  readonly sourceName = 'HackerNews';
  readonly targetUrl = 'https://hn.algolia.com/api/v1/search_by_date';

  /**
   * Helper utility to strip HTML tags from a string.
   */
  private stripHtml(html: string): string {
    return html.replace(/<[^>]*>/g, '');
  }

  /**
   * Dynamically finds the latest "Ask HN: Who is hiring?" story ID using the Algolia API.
   * Falls back to a known recent ID if the lookup fails.
   */
  private async getLatestHiringStoryId(): Promise<string> {
    const FALLBACK_STORY_ID = '48357725';
    try {
      console.log('[HNScraper] Looking up the latest "Who is Hiring" story on HN...');
      const searchUrl = 'https://hn.algolia.com/api/v1/search?query=Ask%20HN%3A%20Who%20is%20hiring&tags=story,ask_hn&hitsPerPage=5';
      const res = await axios.get(searchUrl, { headers: this.getHeaders(), timeout: 8000 });
      const hits = res.data?.hits || [];
      // Pick the most recent one authored by whoishiring (the official HN hiring bot)
      const official = hits.find((h: any) =>
        h.author === 'whoishiring' || (h.title || '').toLowerCase().includes('who is hiring')
      );
      if (official?.objectID) {
        console.log(`[HNScraper] Found latest story ID: ${official.objectID} — "${official.title}"`);
        return official.objectID;
      }
    } catch (err: any) {
      console.warn(`[HNScraper] Failed to auto-detect story ID: ${err.message}. Using fallback.`);
    }
    console.warn(`[HNScraper] Falling back to hardcoded story ID: ${FALLBACK_STORY_ID}`);
    return FALLBACK_STORY_ID;
  }

  /**
   * Scrapes job listings from the Hacker News "Who is Hiring" thread using the Algolia API.
   * The story ID is resolved dynamically each run so the scraper never goes stale.
   */
  async scrape(): Promise<ScrapeResult> {
    try {
      const storyId = await this.getLatestHiringStoryId();
      const url = `${this.targetUrl}?tags=comment,story_${storyId}&hitsPerPage=500`;
      console.log(`[HNScraper] Fetching listings from story ${storyId}...`);

      const response = await axios.get(url, {
        headers: this.getHeaders(),
        timeout: 15000,
      });

      if (!response.data || !Array.isArray(response.data.hits)) {
        console.warn('[HNScraper] Received invalid response structure from HN Algolia API.');
        return {
          jobs: [],
          stats: { liveJobs: 0, fallbackJobs: 0, blockedJobs: 0, parseFailures: 1 },
        };
      }

      const hits = response.data.hits;
      const parsedJobs: HNRawJob[] = [];

      for (const hit of hits) {
        if (!hit.comment_text) continue;

        const cleanText = this.stripHtml(hit.comment_text);
        const lowerText = cleanText.toLowerCase();

        // Only include tech-relevant roles
        const isTechRole =
          lowerText.includes('engineer') ||
          lowerText.includes('developer') ||
          lowerText.includes('software') ||
          lowerText.includes('data scientist') ||
          lowerText.includes('machine learning') ||
          lowerText.includes('devops') ||
          lowerText.includes('backend') ||
          lowerText.includes('frontend') ||
          lowerText.includes('fullstack') ||
          lowerText.includes('intern');
        if (!isTechRole) continue;

        const isRemote = lowerText.includes('remote');

        // Title: first non-empty line, capped at 150 chars
        const lines = cleanText.split('\n').map(l => l.trim()).filter(l => l.length > 0);
        let title = 'Software Engineer';
        const firstLine = lines[0] ?? '';
        if (firstLine.length > 5 && firstLine.length < 150) {
          title = firstLine.replace(/<[^>]+>/g, '').trim();
        }

        // Company: text before the first | or — or -
        let company = 'Unknown';
        const parts = firstLine.split(/[|—\-]/);
        if (parts[0]?.trim().length > 0) {
          company = parts[0].trim();
        }

        const location = isRemote ? 'Remote' : 'Unknown';
        const description = cleanText.slice(0, 500);
        const jobUrl = `https://news.ycombinator.com/item?id=${hit.objectID}`;
        const postedAt = hit.created_at ? new Date(hit.created_at) : new Date();

        parsedJobs.push({
          title,
          company,
          location,
          description,
          jobType: lowerText.includes('intern') ? 'Internship' : 'Full-time',
          url: jobUrl,
          source: this.sourceName,
          sourceKind: 'official_api',
          recordKind: 'live',
          postedAt,
          salary: '',
          isRemote,
          metadata: {
            hnAuthor: hit.author,
            hnObjectId: hit.objectID,
            hnStoryId: storyId,
            scrapedAt: new Date().toISOString(),
          },
        });
      }

      console.log(`[HNScraper] Successfully parsed ${parsedJobs.length} tech jobs from HN thread.`);
      return {
        jobs: parsedJobs,
        stats: { liveJobs: parsedJobs.length, fallbackJobs: 0, blockedJobs: 0, parseFailures: 0 },
      };

    } catch (error: any) {
      console.error(`[HNScraper] Error fetching from HackerNews Algolia API:`, error.message);
      return {
        jobs: [],
        stats: { liveJobs: 0, fallbackJobs: 0, blockedJobs: 0, parseFailures: 1 },
      };
    }
  }
}
