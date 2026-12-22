import { Match } from '../models/Match.js';
import { Ball } from '../models/Ball.js';
import { Prediction, ALLOWED_BUCKETS } from '../models/Prediction.js';
import { getMatchLeaderboard } from '../services/predictionService.js';

// Required contract: POST /api/matches/:id/predictions { innings, over, bucket }
export async function submitPrediction(req, res) {
  const { id: matchId } = req.params;
  const { innings, over, bucket } = req.body || {};

  const match = await Match.findOne({ matchId }).lean();
  if (!match) {
    return res.status(404).json({ error: 'Match not found' });
  }

  const parsedInnings = Number(innings);
  const parsedOver = Number(over);
  const normalizedBucket = typeof bucket === 'string' ? bucket.trim() : '';

  if (!Number.isInteger(parsedInnings) || (parsedInnings !== 1 && parsedInnings !== 2)) {
    return res.status(400).json({ error: 'innings must be 1 or 2' });
  }

  if (
    !Number.isInteger(parsedOver) ||
    parsedOver < 1 ||
    parsedOver > match.oversPerInnings
  ) {
    return res.status(400).json({
      error: `over must be an integer between 1 and ${match.oversPerInnings}`,
    });
  }

  if (!ALLOWED_BUCKETS.includes(normalizedBucket)) {
    return res.status(400).json({
      error: `bucket must be one of: ${ALLOWED_BUCKETS.join(', ')}`,
    });
  }

  if (match.status === 'completed') {
    return res.status(409).json({
      error: 'Current match cycle is completed; predictions open on next cycle',
    });
  }

  // Lock check 1: past innings cannot be predicted
  if (parsedInnings < match.currentInnings) {
    return res.status(409).json({ error: 'Predictions are locked for completed innings' });
  }

  // Lock check 2: if innings_break, innings 1 is finished
  if (match.status === 'innings_break' && parsedInnings === 1) {
    return res.status(409).json({ error: 'Predictions are locked for completed innings 1' });
  }

  // Lock check 3: if ANY ball has already been bowled in this over, the over has started -> LOCKED
  const overAlreadyStarted = await Ball.exists({
    matchId,
    cycle: match.currentCycle,
    innings: parsedInnings,
    over: parsedOver,
  });

  if (overAlreadyStarted) {
    return res.status(409).json({
      error: `Predictions are locked: Innings ${parsedInnings}, Over ${parsedOver} has already started`,
    });
  }

  try {
    const prediction = await Prediction.create({
      matchId,
      cycle: match.currentCycle,
      userId: req.user._id,
      userName: req.user.name,
      innings: parsedInnings,
      over: parsedOver,
      bucket: normalizedBucket,
      status: 'pending',
    });

    return res.status(201).json({
      prediction: {
        id: prediction._id.toString(),
        matchId: prediction.matchId,
        cycle: prediction.cycle,
        innings: prediction.innings,
        over: prediction.over,
        bucket: prediction.bucket,
        status: prediction.status,
        pointsAwarded: prediction.pointsAwarded,
        createdAt: prediction.createdAt,
      },
    });
  } catch (err) {
    // Atomic duplicate protection (one prediction per fan per over)
    if (err.code === 11000) {
      return res.status(409).json({
        error: `You have already submitted a prediction for Innings ${parsedInnings}, Over ${parsedOver}`,
      });
    }
    throw err;
  }
}

// Required contract: GET /api/matches/:id/leaderboard
export async function getLeaderboard(req, res) {
  const { id: matchId } = req.params;
  const match = await Match.findOne({ matchId }).lean();
  if (!match) {
    return res.status(404).json({ error: 'Match not found' });
  }

  const leaderboard = await getMatchLeaderboard(matchId);
  return res.status(200).json({
    matchId,
    leaderboard,
  });
}

// Helper for frontend UI to display the logged-in fan's pending & scored predictions
export async function getMyPredictions(req, res) {
  const { id: matchId } = req.params;
  const match = await Match.findOne({ matchId }).lean();
  if (!match) {
    return res.status(404).json({ error: 'Match not found' });
  }

  const predictions = await Prediction.find({
    matchId,
    userId: req.user._id,
  })
    .sort({ createdAt: -1 })
    .limit(30)
    .lean();

  const totalPoints = predictions
    .filter((p) => p.status === 'scored')
    .reduce((sum, p) => sum + (p.pointsAwarded || 0), 0);

  return res.status(200).json({
    matchId,
    currentCycle: match.currentCycle,
    totalPoints,
    predictions: predictions.map((p) => ({
      id: p._id.toString(),
      cycle: p.cycle,
      innings: p.innings,
      over: p.over,
      bucket: p.bucket,
      status: p.status,
      actualRuns: p.actualRuns,
      actualBucket: p.actualBucket,
      pointsAwarded: p.pointsAwarded,
      createdAt: p.createdAt,
    })),
  });
}