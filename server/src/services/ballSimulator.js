import { Match } from '../models/Match.js';
import { Ball } from '../models/Ball.js';
import { buildMatchScoreboard, formatOvers, calculateRunRate } from './scorecardService.js';
import { broadcastBallLocal, broadcastEventLocal } from '../ws/wsHub.js';

const DEMO_MATCH_TEMPLATE = {
  matchId: 'demo',
  title: 'India vs Australia — Live T5 Thriller',
  venue: 'Wankhede Stadium, Mumbai',
  format: 'T5 Live',
  oversPerInnings: 5,
  teamA: {
    name: 'India',
    shortName: 'IND',
    players: [
      'Rohit Sharma',
      'Virat Kohli',
      'Suryakumar Yadav',
      'Rishabh Pant',
      'Hardik Pandya',
      'Ravindra Jadeja',
      'Axar Patel',
      'Kuldeep Yadav',
      'Jasprit Bumrah',
      'Arshdeep Singh',
      'Mohammed Siraj',
    ],
    bowlers: [
      'Jasprit Bumrah',
      'Arshdeep Singh',
      'Mohammed Siraj',
      'Hardik Pandya',
      'Kuldeep Yadav',
    ],
  },
  teamB: {
    name: 'Australia',
    shortName: 'AUS',
    players: [
      'Travis Head',
      'Mitchell Marsh',
      'Glenn Maxwell',
      'Marcus Stoinis',
      'Tim David',
      'Josh Inglis',
      'Pat Cummins',
      'Mitchell Starc',
      'Adam Zampa',
      'Josh Hazlewood',
      'Nathan Ellis',
    ],
    bowlers: [
      'Mitchell Starc',
      'Pat Cummins',
      'Josh Hazlewood',
      'Adam Zampa',
      'Glenn Maxwell',
    ],
  },
};

// Per-match mutex so auto-loop and admin /simulate never collide on seq
const matchLocks = new Map();
let simulatorTimer = null;
let simulatorRunning = false;

// Hooks for Day 3 (Predictions) & Day 4 (AI Commentary + Innings Summary)
const hooks = {
  onBallCreated: null,
  onOverCompleted: null,
  onInningsEnded: null,
};

export function registerSimulatorHooks(newHooks = {}) {
  Object.assign(hooks, newHooks);
}

function withMatchLock(matchId, task) {
  const prev = matchLocks.get(matchId) || Promise.resolve();
  const next = prev.then(task, task);
  matchLocks.set(matchId, next.catch(() => {}));
  return next;
}

export async function ensureDemoMatch() {
  let match = await Match.findOne({ matchId: 'demo' });
  if (!match) {
    match = await Match.create({
      ...DEMO_MATCH_TEMPLATE,
      status: 'live',
      currentCycle: 1,
      currentInnings: 1,
      lastSeq: 0,
    });
    console.log('Seeded always-live demo match (id: demo)');
    return match;
  }

  // Self-heal lastSeq if server restarted between Ball.create and match.save
  const latestBall = await Ball.findOne({ matchId: 'demo' })
    .sort({ seq: -1 })
    .select('seq')
    .lean();

  if (latestBall && latestBall.seq > (match.lastSeq || 0)) {
    match.lastSeq = latestBall.seq;
    await match.save();
    console.log(`Synced demo match lastSeq to ${match.lastSeq}`);
  }

  return match;
}

function pickRandomOutcome() {
  const r = Math.random();
  if (r < 0.24) return { runsOffBat: 0, extras: 0, extraType: 'none', isLegal: true, isWicket: false };
  if (r < 0.56) return { runsOffBat: 1, extras: 0, extraType: 'none', isLegal: true, isWicket: false };
  if (r < 0.70) return { runsOffBat: 2, extras: 0, extraType: 'none', isLegal: true, isWicket: false };
  if (r < 0.83) return { runsOffBat: 4, extras: 0, extraType: 'none', isLegal: true, isWicket: false };
  if (r < 0.90) return { runsOffBat: 6, extras: 0, extraType: 'none', isLegal: true, isWicket: false };
  if (r < 0.94) return { runsOffBat: 0, extras: 1, extraType: 'wide', isLegal: false, isWicket: false };
  if (r < 0.96) return { runsOffBat: 1, extras: 1, extraType: 'noball', isLegal: false, isWicket: false };

  const wicketTypes = ['caught', 'bowled', 'lbw', 'caught behind'];
  const wicketType = wicketTypes[Math.floor(Math.random() * wicketTypes.length)];
  return {
    runsOffBat: 0,
    extras: 0,
    extraType: 'none',
    isLegal: true,
    isWicket: true,
    wicketType,
  };
}

function resolveDeliveryOutcome(override = {}) {
  const hasExplicitOverride =
    override.runsOffBat !== undefined ||
    override.runs !== undefined ||
    override.extraType !== undefined ||
    override.isWicket !== undefined ||
    override.wicket !== undefined;

  if (!hasExplicitOverride) {
    return pickRandomOutcome();
  }

  const isWicket = Boolean(override.isWicket ?? override.wicket ?? false);
  const extraType = override.extraType || 'none';
  const isLegal =
    override.isLegal !== undefined
      ? Boolean(override.isLegal)
      : extraType !== 'wide' && extraType !== 'noball';

  let runsOffBat = 0;
  if (override.runsOffBat !== undefined) {
    runsOffBat = Math.max(0, Number(override.runsOffBat) || 0);
  } else if (override.runs !== undefined) {
    runsOffBat = Math.max(0, Number(override.runs) || 0);
  }

  let extras = 0;
  if (override.extras !== undefined) {
    extras = Math.max(0, Number(override.extras) || 0);
  } else if (extraType === 'wide' || extraType === 'noball') {
    extras = 1;
  }

  if (extraType === 'wide') {
    runsOffBat = 0;
  }

  const wicketType = isWicket ? override.wicketType || 'caught' : null;

  return { runsOffBat, extras, extraType, isLegal, isWicket, wicketType };
}

function buildFallbackCommentary(ball) {
  if (ball.isWicket) {
    return `WICKET! ${ball.dismissedBatter} is ${ball.wicketType} off ${ball.bowler}!`;
  }
  if (ball.extraType === 'wide') {
    return `Wide down the leg side from ${ball.bowler}, extra run added.`;
  }
  if (ball.extraType === 'noball') {
    return `No-ball by ${ball.bowler}! ${ball.batsman} picks up ${ball.runsOffBat} off the bat plus the extra.`;
  }
  if (ball.runsOffBat === 6) {
    return `MASSIVE SIX! ${ball.batsman} launches ${ball.bowler} high into the stands!`;
  }
  if (ball.runsOffBat === 4) {
    return `CRACKING FOUR! ${ball.batsman} pierces the gap off ${ball.bowler}.`;
  }
  if (ball.runsOffBat === 0) {
    return `Dot ball — tight line and length from ${ball.bowler} to ${ball.batsman}.`;
  }
  return `${ball.batsman} works ${ball.bowler} for ${ball.runsOffBat} run${ball.runsOffBat > 1 ? 's' : ''}.`;
}

export async function simulateOneBall(matchId = 'demo', override = {}) {
  return withMatchLock(matchId, async () => {
    const match = await Match.findOne({ matchId });
    if (!match) {
      throw new Error(`Match not found: ${matchId}`);
    }

    // If previous match cycle completed, start a fresh cycle (looping forever)
    if (match.status === 'completed') {
      match.currentCycle += 1;
      match.currentInnings = 1;
      match.status = 'live';
      match.target = null;
      match.resultText = '';
      match.simState = {
        strikerIndex: 0,
        nonStrikerIndex: 1,
        nextBatterIndex: 2,
        bowlerIndex: 0,
      };
      await match.save();

      // Keep MongoDB Atlas free tier lean: prune cycles older than currentCycle - 2
      if (match.currentCycle > 3) {
        await Ball.deleteMany({
          matchId,
          cycle: { $lt: match.currentCycle - 2 },
        });
      }

      broadcastEventLocal(matchId, {
        type: 'match_reset',
        matchId,
        cycle: match.currentCycle,
      });
    }

    // Transition immediately from innings_break to 2nd innings so ball cadence never stalls
    if (match.status === 'innings_break') {
      match.currentInnings = 2;
      match.status = 'live';
      match.simState = {
        strikerIndex: 0,
        nonStrikerIndex: 1,
        nextBatterIndex: 2,
        bowlerIndex: 0,
      };
      await match.save();
    }

    const cycleBalls = await Ball.find({ matchId, cycle: match.currentCycle })
      .sort({ seq: 1 })
      .lean();

    const currentInningsBalls = cycleBalls.filter((b) => b.innings === match.currentInnings);
    const prevLegalBalls = currentInningsBalls.filter((b) => b.isLegal).length;
    const prevRuns = currentInningsBalls.reduce((sum, b) => sum + (b.totalRuns || 0), 0);
    const prevWickets = currentInningsBalls.filter((b) => b.isWicket).length;

    const battingTeam = match.currentInnings === 1 ? match.teamA : match.teamB;
    const bowlingTeam = match.currentInnings === 1 ? match.teamB : match.teamA;

    const striker = battingTeam.players[match.simState.strikerIndex] || battingTeam.players[0];
    const nonStriker =
      battingTeam.players[match.simState.nonStrikerIndex] || battingTeam.players[1];
    const bowler =
      bowlingTeam.bowlers[match.simState.bowlerIndex % bowlingTeam.bowlers.length] ||
      bowlingTeam.bowlers[0];

    const outcome = resolveDeliveryOutcome(override);
    const { runsOffBat, extras, extraType, isLegal, isWicket, wicketType } = outcome;
    const totalRuns = runsOffBat + extras;

    const newLegalBalls = prevLegalBalls + (isLegal ? 1 : 0);
    const newRuns = prevRuns + totalRuns;
    const newWickets = prevWickets + (isWicket ? 1 : 0);

    const overNumber = Math.floor(prevLegalBalls / 6) + 1;
    const ballInOver = (prevLegalBalls % 6) + 1;
    const overBallLabel = `${Math.floor(prevLegalBalls / 6)}.${ballInOver}`;

    const latestStoredBall = await Ball.findOne({ matchId })
      .sort({ seq: -1 })
      .select('seq')
      .lean();
    const nextSeq = Math.max(match.lastSeq || 0, latestStoredBall?.seq || 0) + 1;

    const ballDocData = {
      matchId,
      cycle: match.currentCycle,
      seq: nextSeq,
      innings: match.currentInnings,
      over: overNumber,
      ballInOver,
      overBallLabel,
      battingTeam: battingTeam.shortName,
      bowlingTeam: bowlingTeam.shortName,
      batsman: override.batsman || striker,
      nonStriker,
      bowler: override.bowler || bowler,
      runsOffBat,
      extras,
      totalRuns,
      extraType,
      isLegal,
      isWicket,
      wicketType,
      dismissedBatter: isWicket ? override.batsman || striker : null,
      scoreAfterBall: {
        runs: newRuns,
        wickets: newWickets,
        overs: formatOvers(newLegalBalls),
        runRate: calculateRunRate(newRuns, newLegalBalls),
      },
    };
    ballDocData.commentary = buildFallbackCommentary(ballDocData);

    const createdBall = await Ball.create(ballDocData);
    match.lastSeq = nextSeq;

    // Update strike & batter rotation
    if (isWicket) {
      match.simState.strikerIndex = Math.min(
        match.simState.nextBatterIndex,
        battingTeam.players.length - 1
      );
      match.simState.nextBatterIndex += 1;
    } else if (runsOffBat % 2 === 1) {
      const tmp = match.simState.strikerIndex;
      match.simState.strikerIndex = match.simState.nonStrikerIndex;
      match.simState.nonStrikerIndex = tmp;
    }

    const overJustCompleted = isLegal && newLegalBalls % 6 === 0;
    if (overJustCompleted) {
      const tmp = match.simState.strikerIndex;
      match.simState.strikerIndex = match.simState.nonStrikerIndex;
      match.simState.nonStrikerIndex = tmp;
      match.simState.bowlerIndex = (match.simState.bowlerIndex + 1) % bowlingTeam.bowlers.length;
    }

    // Check innings / match completion
    const maxLegalBalls = match.oversPerInnings * 6;
    const allOut = newWickets >= 10;
    const oversDone = newLegalBalls >= maxLegalBalls;
    const targetChased =
      match.currentInnings === 2 && match.target !== null && newRuns >= match.target;

    let inningsJustEnded = false;
    const endedInningsNumber = match.currentInnings;

    if (match.currentInnings === 1 && (allOut || oversDone)) {
      inningsJustEnded = true;
      match.target = newRuns + 1;
      match.status = 'innings_break';
    } else if (match.currentInnings === 2 && (targetChased || allOut || oversDone)) {
      inningsJustEnded = true;
      match.status = 'completed';
      if (targetChased) {
        match.resultText = `${match.teamB.shortName} won by ${10 - newWickets} wickets`;
      } else if (newRuns === match.target - 1) {
        match.resultText = 'Match Tied!';
      } else {
        match.resultText = `${match.teamA.shortName} won by ${match.target - 1 - newRuns} runs`;
      }
    }

    await match.save();

    const updatedCycleBalls = [...cycleBalls, createdBall.toObject()];
    const scoreboard = buildMatchScoreboard(match, updatedCycleBalls);

    // Broadcast immediately (< 1s fan-out, NEVER blocked by LLM)
    broadcastBallLocal(matchId, createdBall, scoreboard);

    // Fire non-blocking hooks
    if (hooks.onBallCreated) {
      Promise.resolve(hooks.onBallCreated({ match, ball: createdBall, scoreboard })).catch((e) =>
        console.error('onBallCreated hook error:', e.message)
      );
    }

    if (overJustCompleted && hooks.onOverCompleted) {
      const overBalls = updatedCycleBalls.filter(
        (b) => b.innings === endedInningsNumber && b.over === overNumber
      );
      const overTotalRuns = overBalls.reduce((sum, b) => sum + (b.totalRuns || 0), 0);
      Promise.resolve(
        hooks.onOverCompleted({
          matchId,
          cycle: match.currentCycle,
          innings: endedInningsNumber,
          over: overNumber,
          overTotalRuns,
        })
      ).catch((e) => console.error('onOverCompleted hook error:', e.message));
    }

    if (inningsJustEnded && hooks.onInningsEnded) {
      Promise.resolve(
        hooks.onInningsEnded({
          match,
          innings: endedInningsNumber,
          cycleBalls: updatedCycleBalls,
          scoreboard,
        })
      ).catch((e) => console.error('onInningsEnded hook error:', e.message));
    }

    return { ball: createdBall.toObject(), scoreboard };
  });
}

export function startDemoSimulator() {
  if (simulatorRunning) return;
  simulatorRunning = true;

  const intervalMs = Math.min(
    Math.max(Number(process.env.DEMO_BALL_INTERVAL_MS) || 2500, 1000),
    2900
  );

  const tick = async () => {
    if (!simulatorRunning) return;
    try {
      await simulateOneBall('demo');
    } catch (err) {
      console.error('Demo simulator tick error:', err.message);
    } finally {
      if (simulatorRunning) {
        simulatorTimer = setTimeout(tick, intervalMs);
      }
    }
  };

  console.log(`Always-live demo simulator started (1 ball every ${intervalMs}ms)`);
  simulatorTimer = setTimeout(tick, 1500);
}

export function stopDemoSimulator() {
  simulatorRunning = false;
  if (simulatorTimer) {
    clearTimeout(simulatorTimer);
    simulatorTimer = null;
  }
}