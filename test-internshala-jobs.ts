import axios from 'axios';
import * as cheerio from 'cheerio';

async function test() {
  const response = await axios.get('https://internshala.com/jobs/computer-science-jobs', {
    headers: {
      'User-Agent': 'Mozilla/5.0'
    },
    validateStatus: () => true
  });
  console.log('Status:', response.status);
  const $ = cheerio.load(response.data);
  const cards = $('.individual_internship, .individual_job, .job_card');
  console.log('Cards found:', cards.length);
  if (cards.length > 0) {
    console.log('First card HTML:', cards.first().html());
  }
}
test();
