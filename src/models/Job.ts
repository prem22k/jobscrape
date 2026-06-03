import { Schema, model, Document } from 'mongoose';

export interface IJob extends Document {
  title: string;
  company: string;
  location: string;
  description: string;
  jobType: string;
  url: string;
  source: string;
  postedAt?: Date;
  metadata?: Record<string, any>;
  isFiltered: boolean;
  createdAt: Date;
}

const jobSchema = new Schema<IJob>({
  title: { type: String, required: true },
  company: { type: String, required: true },
  location: { type: String, required: true },
  description: { type: String, required: true },
  jobType: { type: String, required: true },
  url: { type: String, required: true, unique: true },
  source: { type: String, required: true },
  postedAt: { type: Date },
  metadata: { type: Schema.Types.Mixed },
  isFiltered: { type: Boolean, default: false },
  createdAt: { type: Date, default: Date.now }
});

export const Job = model<IJob>('Job', jobSchema);
