import mongoose, { Schema, Document, Model } from 'mongoose';

export interface IJobListing extends Document {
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
  scrapedAt: Date;
  
  // Extra fields from backend:
  position: string;
  is_internship: boolean;
  location_type: 'Remote' | 'Hyderabad' | 'Other';
  postedAt?: Date;
  applicant_count?: string;
  hr_email?: string;
  company_logo?: string;
}

const jobListingSchema = new Schema<IJobListing>({
  title: { type: String, required: true },
  company: { type: String, required: true },
  location: { type: String },
  description: { type: String },
  direct_apply_link: { type: String, required: true, unique: true },
  source: { type: String, required: true },
  salary: { type: String },
  isRemote: { type: Boolean },
  skills_match_score: { type: Number, required: true, min: 0, max: 100 },
  currency_tier: { 
    type: String, 
    enum: ['USD', 'EUR', 'GBP', 'INR', 'OTHER'], 
    default: 'OTHER'
  },
  applied: { type: Boolean, default: false },
  scrapedAt: { type: Date, default: Date.now },
  
  // Extra fields from backend:
  position: { type: String, required: true },
  is_internship: { type: Boolean, required: true },
  location_type: { 
    type: String, 
    enum: ['Remote', 'Hyderabad', 'Other'], 
    required: true 
  },
  postedAt: { type: Date },
  applicant_count: { type: String },
  hr_email: { type: String },
  company_logo: { type: String }
});

// ─── Indexes ────────────────────────────────────────────────────────────────
// These cover the most common filter + sort combinations in getJobsPaginated.
// Without them every query does a full collection scan.
jobListingSchema.index({ skills_match_score: -1, scrapedAt: -1 }); // default sort
jobListingSchema.index({ source: 1, scrapedAt: -1 });               // source filter
jobListingSchema.index({ is_internship: 1, skills_match_score: -1 });// job-type filter
jobListingSchema.index({ location_type: 1, skills_match_score: -1 });// location filter
jobListingSchema.index({ applied: 1, scrapedAt: -1 });               // status filter
jobListingSchema.index({ currency_tier: 1 });                         // currency filter
jobListingSchema.index({ scrapedAt: -1 });                            // newest-first sort
// Text index for keyword search (title, company, description)
jobListingSchema.index(
  { title: 'text', company: 'text', description: 'text' },
  { weights: { title: 10, company: 5, description: 1 }, name: 'job_text_search' }
);

// Prevent Mongoose from compiling the model multiple times in Next.js development
export const JobListing: Model<IJobListing> = mongoose.models.JobListing || mongoose.model<IJobListing>('JobListing', jobListingSchema);

