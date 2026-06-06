import mongoose from 'mongoose';

const MONGODB_URI = process.env.MONGODB_URI?.trim() ?? '';
const SERVER_SELECTION_TIMEOUT_MS = Number(process.env.MONGODB_SERVER_SELECTION_TIMEOUT_MS || 2000);
const RETRY_COOLDOWN_MS = Number(process.env.MONGODB_RETRY_COOLDOWN_MS || 30000);

type MongooseCache = {
  conn: typeof mongoose | null;
  promise: Promise<typeof mongoose> | null;
  lastFailureAt: number | null;
  lastError: Error | null;
};

declare global {
  var __jobscrapeMongooseCache__: MongooseCache | undefined;
}

const mongooseCache =
  global.__jobscrapeMongooseCache__ ??
  (global.__jobscrapeMongooseCache__ = {
    conn: null,
    promise: null,
    lastFailureAt: null,
    lastError: null,
  });

export async function connectDB() {
  if (!MONGODB_URI) {
    throw new Error('[Dashboard] MONGODB_URI is not configured. Set it to enable MongoDB access.');
  }

  if (mongooseCache.conn || mongoose.connection.readyState === 1) {
    mongooseCache.conn = mongoose;
    return mongoose;
  }

  if (
    mongooseCache.lastFailureAt &&
    Date.now() - mongooseCache.lastFailureAt < RETRY_COOLDOWN_MS
  ) {
    throw (
      mongooseCache.lastError ??
      new Error('[Dashboard] MongoDB is temporarily unavailable.')
    );
  }

  if (!mongooseCache.promise) {
    mongoose.set('strictQuery', true);
    mongoose.set('bufferCommands', false);

    mongooseCache.promise = mongoose
      .connect(MONGODB_URI, {
        serverSelectionTimeoutMS: SERVER_SELECTION_TIMEOUT_MS,
      })
      .then((mongooseInstance) => {
        mongooseCache.conn = mongooseInstance;
        mongooseCache.lastFailureAt = null;
        mongooseCache.lastError = null;
        console.log('[Dashboard] MongoDB connected successfully.');
        return mongooseInstance;
      })
      .catch((error: unknown) => {
        const normalizedError =
          error instanceof Error ? error : new Error(String(error));

        mongooseCache.lastFailureAt = Date.now();
        mongooseCache.lastError = normalizedError;
        console.error('[Dashboard] MongoDB connection error:', normalizedError);
        throw normalizedError;
      })
      .finally(() => {
        mongooseCache.promise = null;
      });
  }

  return mongooseCache.promise;
}
