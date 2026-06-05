import mongoose from 'mongoose';
import dotenv from 'dotenv';
dotenv.config();

const uri = process.env.MONGODB_URI || 'mongodb://localhost:27017/jobscrape';
await mongoose.connect(uri);

const JobListing = mongoose.models.JobListing || mongoose.model('JobListing', new mongoose.Schema({ source: String }));

const counts = await JobListing.aggregate([
  { $group: { _id: "$source", count: { $sum: 1 } } },
  { $sort: { count: -1 } }
]);

console.log("Jobs per source:");
counts.forEach(c => console.log(`${c._id}: ${c.count}`));
await mongoose.disconnect();
