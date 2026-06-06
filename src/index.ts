import cron from 'node-cron';
import { connectDatabase, disconnectDatabase } from './config/db.js';
import { config } from './config/env.js';
import { dbService } from './services/DbService.js';
import ArbeitnowScraper from './scrapers/ArbeitnowScraper.js';
import BambooHRScraper from './scrapers/BambooHRScraper.js';
import { BaseScraper, ScrapeStats } from './scrapers/BaseScraper.js';
import GreenhouseScraper from './scrapers/GreenhouseScraper.js';
import HNScraper from './scrapers/HNScraper.js';
import { InternshalaScraper } from './scrapers/InternshalaScraper.js';
import JobberScraper from './scrapers/JobberScraper.js';
import LeverScraper from './scrapers/LeverScraper.js';
import RemoteOKScraper from './scrapers/RemoteOKScraper.js';
import UnstopScraper from './scrapers/UnstopScraper.js';
import WeWorkRemotelyScraper from './scrapers/WeWorkRemotelyScraper.js';
import WellfoundScraper from './scrapers/WellfoundScraper.js';
import { YCScraper } from './scrapers/YCScraper.js';

function buildScrapers(): BaseScraper[] {
  return [
    new YCScraper(),
    new InternshalaScraper(),
    new WellfoundScraper(),
    new HNScraper(),
    new UnstopScraper(),
    new GreenhouseScraper(config.greenhouseBoardTokens),
    new ArbeitnowScraper(config.arbeitnowMaxPages),
    // ATS scrapers via Jobber proxy (Ashby, Workable)
    new JobberScraper('Ashby', 'ashby', config.jobber.ashbySlugs),
    new JobberScraper('Workable', 'workable', config.jobber.workableSlugs),
    // ATS scrapers via direct public APIs
    new LeverScraper(config.jobber.leverSlugs),
    new BambooHRScraper(config.jobber.bambooHrSlugs),
    // Free public job board APIs
    ...(config.remoteOkEnabled ? [new RemoteOKScraper()] : []),
    ...(config.weworkremotelyEnabled ? [new WeWorkRemotelyScraper()] : []),
  ];
}

type PlatformStats = {
  sourceName: string;
  scraped: number;
  live: number;
  fallback: number;
  blocked: number;
  parseFailures: number;
  saved: number;
  duplicates: number;
};

async function runPipeline() {
  console.log('\n==================================================');
  console.log(
    `[Orchestrator] Starting job scraping pipeline at: ${new Date().toISOString()}`
  );
  console.log('==================================================\n');

  const scrapers = buildScrapers();

  let totalRawJobs = 0;
  let totalSaved = 0;
  let totalDuplicatesSkipped = 0;
  const aggregateStats: ScrapeStats = {
    liveJobs: 0,
    fallbackJobs: 0,
    blockedJobs: 0,
    parseFailures: 0,
  };
  
  const platformStatsList: PlatformStats[] = [];

  // Suppress standard logs during scraper execution so only failures (errors) 
  // and the final summary appear in the terminal.
  const originalConsoleLog = console.log;
  console.log = () => {};

  for (const scraper of scrapers) {
    let scraperSaved = 0;
    let scraperDuplicates = 0;

    try {
      const { jobs: rawJobs, stats } = await scraper.scrape();
      
      totalRawJobs += rawJobs.length;
      aggregateStats.liveJobs += stats.liveJobs;
      aggregateStats.fallbackJobs += stats.fallbackJobs;
      aggregateStats.blockedJobs += stats.blockedJobs;
      aggregateStats.parseFailures += stats.parseFailures;

      for (const rawJob of rawJobs) {
        if (rawJob.recordKind === 'fallback_sample') {
          continue;
        }

        const isDuplicate = await dbService.exists(rawJob.url);
        if (isDuplicate) {
          totalDuplicatesSkipped++;
          scraperDuplicates++;
          continue;
        }

        try {
          const savedDoc = await dbService.saveJobListing(rawJob);
          if (savedDoc) {
            totalSaved++;
            scraperSaved++;
          }
        } catch (dbError: any) {
          console.error(`[Pipeline] Failed to save job from ${scraper.sourceName}: ${dbError.message}`);
        }
      }

      platformStatsList.push({
        sourceName: scraper.sourceName,
        scraped: rawJobs.length,
        live: stats.liveJobs,
        fallback: stats.fallbackJobs,
        blocked: stats.blockedJobs,
        parseFailures: stats.parseFailures,
        saved: scraperSaved,
        duplicates: scraperDuplicates,
      });

    } catch (error: unknown) {
      const message = error instanceof Error ? error.message : String(error);
      console.error(
        `[Pipeline] ERROR: Scraper "${scraper.sourceName}" failed:`,
        message
      );
      platformStatsList.push({
        sourceName: scraper.sourceName,
        scraped: 0,
        live: 0,
        fallback: 0,
        blocked: 1,
        parseFailures: 0,
        saved: 0,
        duplicates: 0,
      });
    }
  }

  // Restore console logs
  console.log = originalConsoleLog;

  console.log('\n==================================================');
  console.log('[Orchestrator] Job Scraping Pipeline Run Summary:');
  console.log('==================================================');
  
  // Format the table to be clear which platform provided how many listings
  const tableData = platformStatsList.map(p => ({
    'Platform': p.sourceName,
    'Scraped': p.scraped,
    'Saved (New)': p.saved,
    'Duplicates': p.duplicates,
    'Live/Found': p.live,
    'Blocked': p.blocked,
    'Parse Fails': p.parseFailures
  }));
  
  console.table(tableData);
  
  console.log('\n--- Aggregate Totals ---');
  console.log(`- Total Listings Scraped:       ${totalRawJobs}`);
  console.log(`- Live Listings:                ${aggregateStats.liveJobs}`);
  console.log(`- Fallback Listings:            ${aggregateStats.fallbackJobs}`);
  console.log(`- Blocked Sources:              ${aggregateStats.blockedJobs}`);
  console.log(`- Parse Failures:               ${aggregateStats.parseFailures}`);
  console.log(`- Duplicate Listings Skipped:   ${totalDuplicatesSkipped}`);
  console.log(`- New Listings Saved:           ${totalSaved}`);
  console.log('==================================================\n');
}


async function main() {
  await connectDatabase();

  console.log(`[${new Date().toISOString()}] Starting scrape run...`);
  try {
    await runPipeline();
  } catch (error) {
    console.error('[Runner] Startup pipeline run encountered an error:', error);
  }

  if (process.env.RUN_ONCE === 'true' || process.argv.includes('--once')) {
    console.log('[Runner] Single-run mode activated. Disconnecting and exiting...');
    await disconnectDatabase();
    process.exit(0);
  }

  console.log(
    '[Runner] Scheduling job scraping pipeline to run every 6 hours ("0 */6 * * *")...'
  );
  cron.schedule('0 */6 * * *', async () => {
    console.log(`[${new Date().toISOString()}] Starting scrape run...`);
    try {
      await runPipeline();
    } catch (error) {
      console.error('[Runner] Scheduled pipeline run encountered an error:', error);
    }
  });
}

main();
