import { Prediction, ALLOWED_BUCKETS } from '../models/Prediction.js';
import { broadcastEventLocal } from '../ws/wsHub.js';

export function getBucketForRuns(runs) {
  const safeRuns = Number(runs) || 0;
  if (safeRuns <= 5) return '0-5';
  if (safeRuns <= 10) return '6-10';
  return '11+';
}

// 10 pts for exact bucket, 3 pts for adjacent ("next") bucket, 0 otherwise
export function calculatePredictionPoints(predictedBucket, actualRuns) {
  const actualBucket = getBucketForRuns(actualRuns);
  const predIdx = ALLOWED_BUCKETS.indexOf(predictedBucket);
  const actualIdx = ALLOWED_BUCKETS.indexOf(actualBucket);

  if (predIdx === -1 || actualIdx === -1) {
    return { points: 0, actualBucket };
  }

  const diff = Math.abs(predIdx - actualIdx);
  if (diff === 0) return { points: 10, actualBucket };
  if (diff === 1) return { points: 3, actualBucket };
  return { points: 0, actualBucket };
}

export async function getMatchLeaderboard(matchId) {
  const rows = await Prediction.aggregate([
    { $match: { matchId, status: 'scored' } },
    {
      $group: {
        _id: '$userId',
        name: { $last: '$userName' },
        points: { $sum: '$pointsAwarded' },
        total: { $sum: 1 },
        exactHits: {
          $sum: { $cond: [{ $eq: ['$pointsAwarded', 10] }, 1, 0] },
        },
        nearHits: {
          $sum: { $cond: [{ $eq: ['$pointsAwarded', 3] }, 1, 0] },
        },
      },
    },
    { $sort: { points: -1, exactHits: -1, total: 1, name: 1 } },
    { $limit: 50 },
  ]);

  return rows.map((row, idx) => ({
    rank: idx + 1,
    userId: row._id.toString(),
    name: row.name,
    points: row.points,
    exactHits: row.exactHits,
    nearHits: row.nearHits,
    totalPredictions: row.total,
    accuracy: row.total > 0 ? Math.round((row.exactHits / row.total) * 100) : 0,
  }));
}

export async function scorePredictionsForOver({
  matchId,
  cycle,
  innings,
  over,
  overTotalRuns,
}) {
  const pending = await Prediction.find({
    matchId,
    cycle,
    innings,
    over,
    status: 'pending',
  });

  if (pending.length === 0) {
    return { scoredCount: 0 };
  }

  const actualBucket = getBucketForRuns(overTotalRuns);

  const bulkOps = pending.map((pred) => {
    const { points } = calculatePredictionPoints(pred.bucket, overTotalRuns);
    return {
      updateOne: {
        filter: { _id: pred._id, status: 'pending' },
        update: {
          $set: {
            status: 'scored',
            actualRuns: overTotalRuns,
            actualBucket,
            pointsAwarded: points,
          },
        },
      },
    };
  });

  await Prediction.bulkWrite(bulkOps);

  const leaderboard = await getMatchLeaderboard(matchId);

  broadcastEventLocal(matchId, {
    type: 'leaderboard_update',
    matchId,
    cycle,
    innings,
    over,
    actualRuns: overTotalRuns,
    actualBucket,
    scoredCount: pending.length,
    leaderboard,
  });

  return { scoredCount: pending.length, actualBucket, leaderboard };
}

// Handles partial final over if an innings ends early (all-out or target chased mid-over)
export async function scoreRemainingInningsPredictions({
  matchId,
  cycle,
  innings,
  cycleBalls,
}) {
  const pending = await Prediction.find({
    matchId,
    cycle,
    innings,
    status: 'pending',
  }).lean();

  if (pending.length === 0) return;

  const uniqueOvers = [...new Set(pending.map((p) => p.over))];
  for (const over of uniqueOvers) {
    const overBalls = cycleBalls.filter((b) => b.innings === innings && b.over === over);
    if (overBalls.length === 0) continue; // Over never happened (e.g., chase ended earlier)

    const overTotalRuns = overBalls.reduce((sum, b) => sum + (b.totalRuns || 0), 0);
    await scorePredictionsForOver({
      matchId,
      cycle,
      innings,
      over,
      overTotalRuns,
    });
  }
}