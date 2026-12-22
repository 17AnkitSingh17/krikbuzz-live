import mongoose from 'mongoose';

export const ALLOWED_BUCKETS = ['0-5', '6-10', '11+'];

const predictionSchema = new mongoose.Schema(
  {
    matchId: { type: String, required: true, index: true },
    cycle: { type: Number, required: true, index: true },
    userId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
      required: true,
      index: true,
    },
    userName: { type: String, required: true },
    innings: { type: Number, required: true, enum: [1, 2] },
    over: { type: Number, required: true, min: 1 },
    bucket: {
      type: String,
      required: true,
      enum: ALLOWED_BUCKETS,
    },
    status: {
      type: String,
      enum: ['pending', 'scored'],
      default: 'pending',
      index: true,
    },
    actualRuns: { type: Number, default: null },
    actualBucket: { type: String, default: null },
    pointsAwarded: { type: Number, default: 0 },
  },
  { timestamps: true }
);

// Atomic DB-level lock: strictly 1 prediction per fan per over (per match cycle)
predictionSchema.index(
  { matchId: 1, cycle: 1, userId: 1, innings: 1, over: 1 },
  { unique: true }
);

export const Prediction = mongoose.model('Prediction', predictionSchema);