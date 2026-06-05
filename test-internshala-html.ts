import axios from 'axios';
import * as cheerio from 'cheerio';

async function test() {
  const response = await axios.get('https://internshala.com/internships/work-from-home-computer-science-jobs', {
    headers: {
      'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/125.0.0.0 Safari/537.36'
    }
  });
  const $ = cheerio.load(response.data);
  const firstCard = $('.individual_internship').first();
  console.log(firstCard.html());
}
test();
