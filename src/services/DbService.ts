import { IJobListing, JobListing } from '../models/JobListing.js';
import { isMockDb } from '../config/db.js';
import { RawJob } from '../scrapers/BaseScraper.js';

type CurrencyTier = IJobListing['currency_tier'];
type LocationType = IJobListing['location_type'];

type JobListingRecord = {
  _id?: string;
  title: string;
  company: string;
  location?: string;
  description?: string;
  direct_apply_link: string;
  source: string;
  sourceKind: IJobListing['sourceKind'];
  recordKind: IJobListing['recordKind'];
  salary?: string;
  isRemote?: boolean;
  skills_match_score: number;
  currency_tier: CurrencyTier;
  applied: boolean;
  scrapedAt: Date;
  position: string;
  is_internship: boolean;
  location_type: LocationType;
  postedAt?: Date;
  applicant_count?: string;
  hr_email?: string;
  company_logo?: string;
};

export class DbService {
  private mockStore: JobListingRecord[] = [];

  /**
   * Checks if a job listing already exists in the database by its direct apply link.
   */
  async exists(url: string): Promise<boolean> {
    if (isMockDb) {
      return this.mockStore.some((job) => job.direct_apply_link === url);
    }

    const count = await JobListing.countDocuments({ direct_apply_link: url });
    return count > 0;
  }

  /**
   * Save a single raw job listing after lightweight local normalization.
   */
  async saveJobListing(rawJob: RawJob): Promise<IJobListing | JobListingRecord | null> {
    if (rawJob.recordKind === 'fallback_sample') {
      console.log(
        `[DbService] Skipping fallback sample from ${rawJob.source} (${rawJob.url}).`
      );
      return null;
    }

    const normalized = this.normalizeJobListing(rawJob);

    if (isMockDb) {
      const exists = this.mockStore.some(
        (job) => job.direct_apply_link === normalized.direct_apply_link
      );
      if (exists) {
        return null;
      }

      const mockListing: JobListingRecord = {
        ...normalized,
        _id: `mock-listing-id-${Math.random().toString(36).slice(2, 11)}`,
      };
      this.mockStore.push(mockListing);
      return mockListing;
    }

    try {
      const existing = await JobListing.findOne({
        direct_apply_link: normalized.direct_apply_link,
      });
      if (existing) {
        return null;
      }

      const listing = new JobListing(normalized);
      return await listing.save();
    } catch (error) {
      console.error(
        `[DbService] Error saving job listing ${normalized.position} at ${normalized.company}:`,
        error
      );
      return null;
    }
  }

  /**
   * Fetch all saved job listings.
   */
  async getAllListings(filterOpts: {
    source?: string;
    location_type?: string;
  } = {}): Promise<JobListingRecord[] | IJobListing[]> {
    if (isMockDb) {
      let filtered = [...this.mockStore];
      if (filterOpts.source) {
        filtered = filtered.filter((job) => job.source === filterOpts.source);
      }
      if (filterOpts.location_type) {
        filtered = filtered.filter(
          (job) => job.location_type === filterOpts.location_type
        );
      }
      return filtered;
    }

    return await JobListing.find(filterOpts).sort({ scrapedAt: -1 });
  }

  private normalizeJobListing(rawJob: RawJob): JobListingRecord {
    const locationType = this.inferLocationType(rawJob);
    const salary = this.extractSalary(rawJob);
    const description = rawJob.description.trim();
    const hr_email = this.extractEmail(description);

    return {
      title: rawJob.title.trim(),
      company: rawJob.company.trim(),
      location: rawJob.location.trim(),
      description,
      direct_apply_link: rawJob.url,
      source: rawJob.source,
      sourceKind: rawJob.sourceKind,
      recordKind: rawJob.recordKind || 'live',
      salary,
      isRemote: this.inferIsRemote(rawJob),
      skills_match_score: this.calculateSkillsMatchScore(rawJob),
      currency_tier: this.inferCurrencyTier(rawJob, salary),
      applied: false,
      scrapedAt: new Date(),
      position: rawJob.title.trim(),
      is_internship: this.inferIsInternship(rawJob),
      location_type: locationType,
      postedAt: rawJob.postedAt,
      applicant_count: rawJob.metadata?.applicant_count?.toString(),
      hr_email,
      company_logo: rawJob.metadata?.company_logo,
    };
  }

  private extractEmail(text: string): string | undefined {
    const match = text.match(/[a-zA-Z0-9._%+-]+@[a-zA-Z0-9.-]+\.[a-zA-Z]{2,}/);
    return match ? match[0] : undefined;
  }

  private inferIsInternship(rawJob: RawJob): boolean {
    const haystack = `${rawJob.title} ${rawJob.jobType} ${rawJob.description}`.toLowerCase();
    return [
      'intern',
      'internship',
      'trainee',
      'apprentice',
      'co-op',
      'coop',
      'fellowship',
    ].some((keyword) => haystack.includes(keyword));
  }

  private inferLocationType(rawJob: RawJob): LocationType {
    const location = rawJob.location.toLowerCase();
    if (
      location.includes('remote') ||
      location.includes('work from home') ||
      location.includes('wfh')
    ) {
      return 'Remote';
    }

    if (
      location.includes('hyderabad') ||
      location.includes('secunderabad') ||
      location.includes('telangana')
    ) {
      return 'Hyderabad';
    }

    return 'Other';
  }

  private inferIsRemote(rawJob: RawJob): boolean {
    const location = rawJob.location.toLowerCase();
    const metadataText = JSON.stringify(rawJob.metadata || {}).toLowerCase();
    return (
      location.includes('remote') ||
      location.includes('work from home') ||
      location.includes('wfh') ||
      metadataText.includes('"remote":true') ||
      metadataText.includes('remote')
    );
  }

  private inferCurrencyTier(rawJob: RawJob, salary: string): CurrencyTier {
    const text = `${rawJob.title} ${rawJob.location} ${rawJob.description} ${salary}`.toLowerCase();

    if (/[₹]|inr|rs\.?/.test(text)) {
      return 'INR';
    }
    if (/[€]|eur|euro/.test(text)) {
      return 'EUR';
    }
    if (/[£]|gbp|pound/.test(text)) {
      return 'GBP';
    }
    if (/[$]|usd|dollar/.test(text)) {
      return 'USD';
    }
    if (
      text.includes('india') ||
      text.includes('hyderabad') ||
      text.includes('bengaluru') ||
      text.includes('mumbai')
    ) {
      return 'INR';
    }
    if (
      text.includes('germany') ||
      text.includes('france') ||
      text.includes('spain') ||
      text.includes('netherlands') ||
      text.includes('europe')
    ) {
      return 'EUR';
    }
    if (text.includes('united kingdom') || text.includes('london') || text.includes('uk')) {
      return 'GBP';
    }
    if (
      text.includes('united states') ||
      text.includes('usa') ||
      text.includes('san francisco') ||
      text.includes('new york')
    ) {
      return 'USD';
    }

    return 'OTHER';
  }

  private calculateSkillsMatchScore(rawJob: RawJob): number {
    const text = `${rawJob.title} ${rawJob.description}`.toLowerCase();
    let score = 0;

    if (text.includes('react')) score += 20;
    if (text.includes('next.js') || text.includes('nextjs')) score += 20;
    if (text.includes('typescript')) score += 15;
    if (text.includes('node') || text.includes('express')) score += 15;
    if (text.includes('javascript')) score += 10;
    if (text.includes('frontend')) score += 10;
    if (text.includes('backend') || text.includes('full stack') || text.includes('fullstack')) {
      score += 10;
    }

    if (
      score === 0 &&
      (text.includes('software engineer') ||
        text.includes('software developer') ||
        text.includes('web developer'))
    ) {
      score = 35;
    }

    return Math.min(score, 100);
  }

  private extractSalary(rawJob: RawJob): string {
    const metadata = rawJob.metadata || {};
    const candidateFields = [
      metadata.salary,
      metadata.stipend,
      metadata.compensation,
      metadata.salaryRange,
    ];

    for (const value of candidateFields) {
      if (typeof value === 'string' && value.trim()) {
        return value.trim();
      }
    }

    const match = rawJob.description.match(
      /(?:₹|Rs\.?\s*|INR\s*|€|EUR\s*|£|GBP\s*|\$|USD\s*)(?:\d[\d,]*(?:\.\d+)?)\s*(?:-\s*(?:₹|Rs\.?\s*|INR\s*|€|EUR\s*|£|GBP\s*|\$|USD\s*)?\d[\d,]*(?:\.\d+)?)?(?:\s*\/\s*(?:month|mo|year|yr|hour|hr))?/i
    );

    return match ? match[0].trim() : '';
  }
}

export const dbService = new DbService();
