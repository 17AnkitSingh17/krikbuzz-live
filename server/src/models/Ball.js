import mongoose from 'mongoose';

const ballSchema = new mongoose.Schema(
  {
    matchId: { type: String, required: true, index: true },
    cycle: { type: Number, required: true, index: true },
    seq: { type: Number, required: true },
    innings: { type: Number, required: true },
    over: { type: Number, required: true }, // 1-indexed over (1..oversPerInnings)
    ballInOver: { type: Number, required: true }, // 1..6
    overBallLabel: { type: String, required: true }, // e.g., "0.1", "0.6", "1.1"
    battingTeam: { type: String, required: true },
    bowlingTeam: { type: String, required: true },
    batsman: { type: String, required: true },
    nonStriker: { type: String, required: true },
    bowler: { type: String, required: true },
    runsOffBat: { type: Number, default: 0 },
    extras: { type: Number, default: 0 },
    totalRuns: { type: Number, default: 0 },
    extraType: {
      type: String,
      enum: ['none', 'wide', 'noball', 'bye', 'legbye'],
      default: 'none',
    },
    isLegal: { type: Boolean, default: true },
    isWicket: { type: Boolean, default: false },
    wicketType: { type: String, default: null },
    dismissedBatter: { type: String, default: null },
    commentary: { type: String, default: '' },
    scoreAfterBall: {
      runs: Number,
      wickets: Number,
      overs: String,
      runRate: Number,
    },
  },
  { timestamps: true }
);

ballSchema.index({ matchId: 1, seq: 1 }, { unique: true });
ballSchema.index({ matchId: 1, cycle: 1, innings: 1, seq: 1 });

export const Ball = mongoose.model('Ball', ballSchema);