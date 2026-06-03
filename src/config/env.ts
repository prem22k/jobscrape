import dotenv from 'dotenv';

// Load environment variables from .env file
dotenv.config();

function parseCsv(value: string | undefined): string[] {
  return (value || '')
    .split(',')
    .map((item) => item.trim())
    .filter(Boolean);
}

function parsePositiveInt(value: string | undefined, fallback: number): number {
  const parsed = Number(value);
  if (!Number.isFinite(parsed) || parsed <= 0) {
    return fallback;
  }
  return Math.floor(parsed);
}

export const config = {
  port: process.env.PORT || '3000',
  mongodbUri: process.env.MONGODB_URI || 'mongodb://localhost:27017/jobscrape',
  greenhouseBoardTokens: parseCsv(process.env.GREENHOUSE_BOARD_TOKENS),
  arbeitnowMaxPages: parsePositiveInt(process.env.ARBEITNOW_MAX_PAGES, 10),
  yc: {
    enabled: (process.env.YC_ENABLED || 'true') !== 'false',
    cookie: process.env.YC_COOKIE || '',
  },
  wellfoundCookie: process.env.WELLFOUND_COOKIE || '',
  jobber: {
    ashbySlugs: parseCsv(process.env.JOBBER_ASHBY_SLUGS),
    leverSlugs: parseCsv(process.env.JOBBER_LEVER_SLUGS),
    bambooHrSlugs: parseCsv(process.env.JOBBER_BAMBOOHR_SLUGS),
    workableSlugs: parseCsv(process.env.JOBBER_WORKABLE_SLUGS),
  },
  remoteOkEnabled: (process.env.REMOTEOK_ENABLED || 'true') !== 'false',
  weworkremotelyEnabled: (process.env.WEWORKREMOTELY_ENABLED || 'true') !== 'false',
};

