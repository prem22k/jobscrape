'use server';

import { connectDB } from '../lib/db';
import { JobListing } from '../lib/models/JobListing';

const USE_DATABASE = process.env.DASHBOARD_USE_DATABASE === 'true';

export interface SerializedJobListing {
  _id: string;
  title: string;
  company: string;
  location?: string;
  description?: string;
  direct_apply_link: string;
  source: string;
  salary?: string;
  isRemote?: boolean;
  skills_match_score: number;
  currency_tier: 'USD' | 'EUR' | 'GBP' | 'INR' | 'OTHER';
  applied: boolean;
  scrapedAt: string;
  
  // Extra fields:
  position: string;
  is_internship: boolean;
  location_type: 'Remote' | 'Hyderabad' | 'Other';
  postedAt?: string;
  applicant_count?: string;
  hr_email?: string;
  company_logo?: string;
}

type DatabaseJobListing = {
  _id: { toString(): string };
  title?: string;
  company?: string;
  location?: string;
  description?: string;
  direct_apply_link?: string;
  source?: string;
  salary?: string;
  isRemote?: boolean;
  skills_match_score?: number;
  currency_tier?: SerializedJobListing['currency_tier'];
  applied?: boolean;
  scrapedAt?: Date | string;
  position?: string;
  is_internship?: boolean;
  location_type?: SerializedJobListing['location_type'];
  postedAt?: Date | string;
  applicant_count?: string;
  hr_email?: string;
  company_logo?: string;
};

// Module-level persistent mock store for frontend interactivity without active DB connection
let mockListings: SerializedJobListing[] = [
  {
    _id: 'mock-1',
    title: 'Frontend Engineering Intern (Next.js)',
    company: 'Google',
    position: 'Frontend Engineering Intern (Next.js)',
    location: 'Hyderabad, India',
    description: 'Looking for a Next.js / React intern.',
    is_internship: true,
    location_type: 'Hyderabad',
    currency_tier: 'USD',
    skills_match_score: 95,
    direct_apply_link: 'https://careers.google.com/jobs/mock-google-1',
    source: 'YC',
    salary: '₹50,000/mo',
    isRemote: false,
    applied: false,
    scrapedAt: new Date().toISOString()
  },
  {
    _id: 'mock-2',
    title: 'React/TypeScript Developer Intern',
    company: 'Stripe',
    position: 'React/TypeScript Developer Intern',
    location: 'Remote',
    description: 'Looking for a React and TypeScript intern.',
    is_internship: true,
    location_type: 'Remote',
    currency_tier: 'USD',
    skills_match_score: 90,
    direct_apply_link: 'https://stripe.com/jobs/mock-stripe-1',
    source: 'YC',
    salary: '$3,000/mo',
    isRemote: true,
    applied: false,
    scrapedAt: new Date(Date.now() - 3600000).toISOString()
  },
  {
    _id: 'mock-3',
    title: 'Backend Development Intern (Node.js)',
    company: 'Razorpay',
    position: 'Backend Development Intern (Node.js)',
    location: 'Hyderabad, India',
    description: 'Looking for a Node.js intern.',
    is_internship: true,
    location_type: 'Hyderabad',
    currency_tier: 'INR',
    skills_match_score: 85,
    direct_apply_link: 'https://razorpay.com/jobs/mock-razorpay-1',
    source: 'Internshala',
    salary: '₹25,000/mo',
    isRemote: false,
    applied: false,
    scrapedAt: new Date(Date.now() - 7200000).toISOString()
  },
  {
    _id: 'mock-4',
    title: 'Full Stack Engineer Intern',
    company: 'Vercel',
    position: 'Full Stack Engineer Intern',
    location: 'Remote',
    description: 'Looking for a Next.js full stack intern.',
    is_internship: true,
    location_type: 'Remote',
    currency_tier: 'USD',
    skills_match_score: 80,
    direct_apply_link: 'https://vercel.com/jobs/mock-vercel-1',
    source: 'YC',
    salary: '$4,000/mo',
    isRemote: true,
    applied: false,
    scrapedAt: new Date(Date.now() - 86400000).toISOString()
  }
];

export interface JobFilters {
  searchQuery?: string;
  sources?: string[];
  locationType?: string;
  currencyTiers?: string[];
  minScore?: number;
  status?: string;
  jobType?: string;
  timeFilter?: string;
  sortBy?: string;
}

/**
 * Server Action to fetch paginated job listings with DB-side filtering
 */
export async function getJobsPaginated(
  page: number = 1,
  limit: number = 20,
  filters: JobFilters = {}
): Promise<{ jobs: SerializedJobListing[]; hasMore: boolean; total: number }> {
  if (!USE_DATABASE) {
    const start = (page - 1) * limit;
    const end = start + limit;
    return {
      jobs: mockListings.slice(start, end),
      hasMore: end < mockListings.length,
      total: mockListings.length,
    };
  }

  try {
    await connectDB();

    const query: any = {};

    if (filters.searchQuery) {
      const q = filters.searchQuery;
      // Also match our generated keywords if passed as a space-separated search query
      const words = q.split(' ').map(w => w.trim()).filter(Boolean);
      if (words.length > 0) {
        query.$and = words.map((w: string) => ({
          $or: [
            { title: { $regex: w, $options: 'i' } },
            { company: { $regex: w, $options: 'i' } },
            { description: { $regex: w, $options: 'i' } },
          ]
        }));
      }
    }

    if (filters.sources && filters.sources.length > 0 && !filters.sources.includes('All')) {
      query.source = { $in: filters.sources };
    }

    if (filters.locationType && filters.locationType !== 'All') {
      if (filters.locationType === 'Remote') {
        query.$or = [{ isRemote: true }, { location_type: 'Remote' }, { location: { $regex: 'remote', $options: 'i' } }];
      } else if (filters.locationType === 'Hyderabad') {
        query.$or = [{ location_type: 'Hyderabad' }, { location: { $regex: 'hyderabad', $options: 'i' } }];
      }
    }

    if (filters.currencyTiers && filters.currencyTiers.length > 0 && !filters.currencyTiers.includes('All')) {
      query.currency_tier = { $in: filters.currencyTiers };
    }

    if (filters.minScore && filters.minScore > 0) {
      query.skills_match_score = { $gte: filters.minScore };
    }

    if (filters.status === 'Applied') query.applied = true;
    if (filters.status === 'Pending') query.applied = { $ne: true };

    if (filters.jobType === 'Internship') query.is_internship = true;
    if (filters.jobType === 'Full-Time') query.is_internship = { $ne: true };

    if (filters.timeFilter && filters.timeFilter !== 'All') {
      const now = new Date();
      if (filters.timeFilter === 'Last Hour') {
        query.scrapedAt = { $gte: new Date(now.getTime() - 60 * 60 * 1000) };
      } else if (filters.timeFilter === 'Last 24 Hours') {
        query.scrapedAt = { $gte: new Date(now.getTime() - 24 * 60 * 60 * 1000) };
      } else if (filters.timeFilter === 'Last 7 Days') {
        query.scrapedAt = { $gte: new Date(now.getTime() - 7 * 24 * 60 * 60 * 1000) };
      }
    }

    let sort: any = { skills_match_score: -1, scrapedAt: -1 };
    if (filters.sortBy === 'Newest First') sort = { scrapedAt: -1 };
    if (filters.sortBy === 'Company A–Z') sort = { company: 1 };
    // Salary sort not perfectly supported at DB level due to string currencies

    const total = await JobListing.countDocuments(query);

    const listings = await JobListing.find(query)
      .sort(sort)
      .skip((page - 1) * limit)
      .limit(limit)
      .lean<DatabaseJobListing[]>();

    const formattedJobs = listings.map((item) => ({
      _id: item._id.toString(),
      title: item.title || item.position || '',
      company: item.company || '',
      location: item.location || '',
      description: item.description || '',
      position: item.position || '',
      is_internship: !!item.is_internship,
      location_type: item.location_type || 'Other',
      currency_tier: item.currency_tier || 'OTHER',
      skills_match_score: item.skills_match_score || 0,
      direct_apply_link: item.direct_apply_link || '',
      source: item.source || '',
      salary: item.salary || '',
      isRemote: item.isRemote ?? (item.location_type === 'Remote'),
      applied: !!item.applied,
      scrapedAt:
        item.scrapedAt instanceof Date
          ? item.scrapedAt.toISOString()
          : typeof item.scrapedAt === 'string'
            ? item.scrapedAt
            : new Date().toISOString(),
      postedAt: item.postedAt instanceof Date ? item.postedAt.toISOString() : (item.postedAt || undefined),
      applicant_count: item.applicant_count || undefined,
      hr_email: item.hr_email || undefined,
      company_logo: item.company_logo || undefined,
    }));

    return { jobs: formattedJobs, hasMore: (page * limit) < total, total };
  } catch (error) {
    console.warn('[Dashboard Server Action] Failed to fetch paginated from database.', error);
    return { jobs: [], hasMore: false, total: 0 };
  }
}

/**
 * Server Action to fetch all job listings.
 * Kept for SSR or backwards compatibility if ever needed.
 */
export async function getJobs(): Promise<SerializedJobListing[]> {
  const result = await getJobsPaginated(1, 20); // Only get first 20 for SSR to prevent huge hydration lag
  return result.jobs;
}

/**
 * Server Action to toggle the 'applied' status of a listing.
 */
export async function toggleApplied(id: string, current: boolean): Promise<void> {
  // Always update mock list in memory so local interactions work.
  mockListings = mockListings.map((listing) =>
    listing._id === id ? { ...listing, applied: !current } : listing
  );

  if (!USE_DATABASE) {
    return;
  }

  // Persist to MongoDB if it is a database ID
  if (!id.startsWith('mock-')) {
    try {
      await connectDB();
      await JobListing.findByIdAndUpdate(id, { applied: !current });
      console.log(`[Dashboard Server Action] Toggled applied for ${id} to ${!current}`);
    } catch (error) {
      console.warn(`[Dashboard Server Action] Failed to toggle applied for ${id} in DB:`, error);
    }
  }
}
