import { InternshalaScraper } from './src/scrapers/InternshalaScraper.js';

async function test() {
  const scraper = new InternshalaScraper();
  const result = await scraper.scrape();
  console.log('Result stats:', result.stats);
  console.log('Jobs:', result.jobs.length);
  if (result.jobs.length > 0) {
    console.log('First job:', result.jobs[0]);
  }
}
test();
