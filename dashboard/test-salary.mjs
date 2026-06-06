import mongoose from "mongoose";
import * as dotenv from "dotenv";

dotenv.config({ path: "/home/premsaik/Desktop/Projects/jobscrape/dashboard/.env.local" });

const extractSalaryValue = (salaryStr, fallbackCurrency) => {
    if (!salaryStr) return { usd: 0, raw: 0 };
    const str = salaryStr.toLowerCase().replace(/,/g, '');
    const match = str.match(/\d+(\.\d+)?/);
    if (!match) return { usd: 0, raw: 0 };
    let val = parseFloat(match[0]);

    if (str.match(/\b(lpa|lakh|lakhs)\b/)) {
      val *= 100000;
    } else if (str.match(/\d+k\b/)) {
      val *= 1000;
    } else if (str.match(/\d+m\b/)) {
      val *= 1000000;
    }

    let multiplier = 1;
    const isINR = str.match(/₹|inr|lpa|lakh/i) || fallbackCurrency === 'INR';
    const isEUR = str.match(/€|eur/i) || fallbackCurrency === 'EUR';
    const isGBP = str.match(/£|gbp/i) || fallbackCurrency === 'GBP';

    if (isINR) multiplier = 1 / 80;
    else if (isEUR) multiplier = 1.1;
    else if (isGBP) multiplier = 1.25;

    if (str.match(/\/mo|\bper month\b|\bmonthly\b|\bpm\b/)) val *= 12;
    else if (str.match(/\/hr|\bper hour\b|\bhourly\b/)) val *= 2080;
    else if (str.match(/\/wk|\bper week\b|\bweekly\b/)) val *= 52;

    return {
      usd: val * multiplier,
      raw: val 
    };
  };

async function check() {
  await mongoose.connect(process.env.MONGODB_URI);
  const jobs = await mongoose.connection.collection('joblistings').find({}).toArray();
  const validSalaries = jobs.map(j => extractSalaryValue(j.salary, j.currency_tier))
    .filter(s => s.raw > 0 && s.usd < 2000000); 

  const usds = validSalaries.map(s => s.usd);
  if (usds.length === 0) {
      console.log("No valid salaries.");
      process.exit(0);
  }
  const min = Math.min(...usds);
  const max = Math.max(...usds);
  console.log("Min USD:", min);
  console.log("Max USD:", max);
  
  process.exit(0);
}

check();
