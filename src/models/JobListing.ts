import { Schema, model, Document } from 'mongoose';

export type SourceKind = 'official_api' | 'ats_feed' | 'browser_scrape' | 'mock_disabled';
export type RecordKind = 'live' | 'fallback_sample';

export interface IJobListing extends Document {
  title: string;
  company: string;
  location?: string;
  description?: string;
  direct_apply_link: string;
  source: string;
  sourceKind: SourceKind;
  recordKind: RecordKind;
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
  sourceKind: { type: String, enum: ['official_api', 'ats_feed', 'browser_scrape', 'mock_disabled'], required: true },
  recordKind: { type: String, enum: ['live', 'fallback_sample'], required: true, default: 'live' },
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

export const JobListing = model<IJobListing>('JobListing', jobListingSchema);
