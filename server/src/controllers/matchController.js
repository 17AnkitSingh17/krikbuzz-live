import { Match } from '../models/Match.js';
import { Ball } from '../models/Ball.js';
import { buildMatchScoreboard } from '../services/scorecardService.js';
import { simulateOneBall } from '../services/ballSimulator.js';
import { getConnectedClientsCount } from '../ws/wsHub.js';

export async function listMatches(req, res) {
  const matches = await Match.find().sort({ createdAt: 1 }).lean();

  const results = await Promise.all(
    matches.map(async (match) => {
      const cycleBalls = await Ball.find({
        matchId: match.matchId,
        cycle: match.currentCycle,
      })
        .sort({ seq: 1 })
        .lean();

      const scoreboard = buildMatchScoreboard(match, cycleBalls);
      return {
        id: match.matchId,
        matchId: match.matchId,
        title: match.title,
        venue: match.venue,
        format: match.format,
        status: match.status,
        teamA: match.teamA.shortName,
        teamB: match.teamB.shortName,
        liveViewers: getConnectedClientsCount(match.matchId),
        scoreboard,
        inningsSummaries: match.inningsSummaries?.slice(-4) || [],
      };
    })
  );

  return res.status(200).json({ matches: results });
}

export async function getMatchDetails(req, res) {
  const { id } = req.params;
  const match = await Match.findOne({ matchId: id }).lean();
  if (!match) {
    return res.status(404).json({ error: 'Match not found' });
  }

  const cycleBalls = await Ball.find({
    matchId: match.matchId,
    cycle: match.currentCycle,
  })
    .sort({ seq: 1 })
    .lean();

  const scoreboard = buildMatchScoreboard(match, cycleBalls);

  return res.status(200).json({
    id: match.matchId,
    matchId: match.matchId,
    title: match.title,
    venue: match.venue,
    format: match.format,
    status: match.status,
    teamA: match.teamA,
    teamB: match.teamB,
    liveViewers: getConnectedClientsCount(match.matchId),
    scoreboard,
    balls: cycleBalls.slice(-40),
    inningsSummaries: match.inningsSummaries?.slice(-4) || [],
  });
}

// Required contract: GET /api/matches/:id/balls?since=<seq> -> { "balls": [...] }
export async function getMatchBalls(req, res) {
  const { id } = req.params;
  const match = await Match.findOne({ matchId: id }).lean();
  if (!match) {
    return res.status(404).json({ error: 'Match not found' });
  }

  const sinceRaw = req.query.since;
  const since =
    sinceRaw !== undefined && sinceRaw !== '' && !Number.isNaN(Number(sinceRaw))
      ? Number(sinceRaw)
      : 0;

  const balls = await Ball.find({
    matchId: id,
    seq: { $gt: since },
  })
    .sort({ seq: 1 })
    .lean();

  return res.status(200).json({ balls });
}

// Required contract: POST /api/matches/:id/simulate (admin only)
export async function triggerSimulateBall(req, res) {
  const { id } = req.params;
  const match = await Match.findOne({ matchId: id });
  if (!match) {
    return res.status(404).json({ error: 'Match not found' });
  }

  const result = await simulateOneBall(id, req.body || {});
  return res.status(201).json(result);
}