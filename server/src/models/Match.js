import mongoose from 'mongoose';

const teamSchema = new mongoose.Schema(
  {
    name: { type: String, required: true },
    shortName: { type: String, required: true },
    players: [{ type: String }],
    bowlers: [{ type: String }],
  },
  { _id: false }
);

const inningsSummarySchema = new mongoose.Schema(
  {
    cycle: Number,
    innings: Number,
    battingTeam: String,
    runs: Number,
    wickets: Number,
    overs: String,
    summary: String,
    highlights: [String],
    createdAt: { type: Date, default: Date.now },
  },
  { _id: false }
);

const matchSchema = new mongoose.Schema(
  {
    matchId: {
      type: String,
      required: true,
      unique: true,
      index: true,
    },
    title: { type: String, required: true },
    venue: { type: String, default: 'Wankhede Stadium, Mumbai' },
    format: { type: String, default: 'T5 Live' },
    oversPerInnings: { type: Number, default: 5 },
    status: {
      type: String,
      enum: ['live', 'innings_break', 'completed'],
      default: 'live',
    },
    teamA: { type: teamSchema, required: true },
    teamB: { type: teamSchema, required: true },
    currentCycle: { type: Number, default: 1 },
    currentInnings: { type: Number, default: 1 },
    lastSeq: { type: Number, default: 0 },
    target: { type: Number, default: null },
    resultText: { type: String, default: '' },
    simState: {
      strikerIndex: { type: Number, default: 0 },
      nonStrikerIndex: { type: Number, default: 1 },
      nextBatterIndex: { type: Number, default: 2 },
      bowlerIndex: { type: Number, default: 0 },
    },
    inningsSummaries: [inningsSummarySchema],
  },
  { timestamps: true }
);

export const Match = mongoose.model('Match', matchSchema);