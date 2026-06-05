import mongoose from 'mongoose';
import { JobListing } from './src/models/JobListing.js';

async function check() {
  await mongoose.connect('mongodb://localhost:27017/jobscrape');
  const result = await JobListing.aggregate([
    { $group: { _id: "$source", count: { $sum: 1 } } },
    { $sort: { count: -1 } }
  ]);
  console.log("Database counts by Source:");
  result.forEach(r => console.log(`${r._id}: ${r.count} jobs`));
  
  const total = await JobListing.countDocuments();
  console.log(`\nTotal jobs in database: ${total}`);
  process.exit(0);
}
check();
