export function formatOvers(legalBalls) {
  const safeBalls = Math.max(0, Number(legalBalls) || 0);
  const completedOvers = Math.floor(safeBalls / 6);
  const remBalls = safeBalls % 6;
  return `${completedOvers}.${remBalls}`;
}

export function calculateRunRate(runs, legalBalls) {
  if (!legalBalls || legalBalls <= 0) return 0;
  return Number(((runs / legalBalls) * 6).toFixed(2));
}

export function computeWinProbability({
  innings,
  runs,
  wickets,
  legalBalls,
  oversPerInnings,
  target,
  status,
  teamAShort,
  teamBShort,
}) {
  const maxBalls = oversPerInnings * 6;

  if (status === 'completed' && target !== null) {
    if (runs >= target) return { [teamAShort]: 0, [teamBShort]: 100 };
    if (runs === target - 1) return { [teamAShort]: 50, [teamBShort]: 50 };
    return { [teamAShort]: 100, [teamBShort]: 0 };
  }

  let teamAProb = 50;

  if (innings === 1) {
    const parRate = 9.5; // T5 par scoring rate
    const currentRR = calculateRunRate(runs, Math.max(legalBalls, 1));
    const rrDiff = legalBalls >= 3 ? (currentRR - parRate) * 3.5 : 0;
    const wicketPenalty = wickets * 4.5;
    teamAProb = 50 + rrDiff - wicketPenalty;
  } else if (target !== null) {
    const runsNeeded = Math.max(0, target - runs);
    const ballsRemaining = Math.max(0, maxBalls - legalBalls);

    if (runsNeeded === 0) {
      teamAProb = 0;
    } else if (ballsRemaining === 0 || wickets >= 10) {
      teamAProb = 100;
    } else {
      const rrr = (runsNeeded / ballsRemaining) * 6;
      const wicketsInHand = Math.max(0, 10 - wickets);
      // Higher RRR & fewer wickets favor Team A (defending)
      const chaseEase = (10.5 - rrr) * 5.2 + (wicketsInHand - 6) * 3.2;
      const teamBProb = 50 + chaseEase;
      teamAProb = 100 - teamBProb;
    }
  }

  const clampedA = Math.round(Math.min(96, Math.max(4, teamAProb)));
  return {
    [teamAShort]: clampedA,
    [teamBShort]: 100 - clampedA,
  };
}

export function computeInningsStats(balls, oversPerInnings = 5) {
  let runs = 0;
  let wickets = 0;
  let legalBalls = 0;
  let extrasTotal = 0;
  let fours = 0;
  let sixes = 0;

  const battersMap = new Map();
  const bowlersMap = new Map();
  const overRunsMap = new Map();

  for (const b of balls) {
    runs += b.totalRuns || 0;
    extrasTotal += b.extras || 0;
    if (b.isLegal) legalBalls += 1;
    if (b.isWicket) wickets += 1;
    if (b.runsOffBat === 4) fours += 1;
    if (b.runsOffBat === 6) sixes += 1;

    // Over totals for Manhattan chart & prediction verification
    overRunsMap.set(b.over, (overRunsMap.get(b.over) || 0) + (b.totalRuns || 0));

    // Batter stats
    if (!battersMap.has(b.batsman)) {
      battersMap.set(b.batsman, {
        name: b.batsman,
        runs: 0,
        balls: 0,
        fours: 0,
        sixes: 0,
        strikeRate: 0,
        isOut: false,
        dismissal: 'not out',
      });
    }
    const batter = battersMap.get(b.batsman);
    batter.runs += b.runsOffBat || 0;
    if (b.extraType !== 'wide') {
      batter.balls += 1;
    }
    if (b.runsOffBat === 4) batter.fours += 1;
    if (b.runsOffBat === 6) batter.sixes += 1;
    batter.strikeRate =
      batter.balls > 0 ? Number(((batter.runs / batter.balls) * 100).toFixed(1)) : 0;

    if (b.isWicket && b.dismissedBatter) {
      if (!battersMap.has(b.dismissedBatter)) {
        battersMap.set(b.dismissedBatter, {
          name: b.dismissedBatter,
          runs: 0,
          balls: 0,
          fours: 0,
          sixes: 0,
          strikeRate: 0,
          isOut: true,
          dismissal: `${b.wicketType || 'out'} b ${b.bowler}`,
        });
      } else {
        const outBatter = battersMap.get(b.dismissedBatter);
        outBatter.isOut = true;
        outBatter.dismissal = `${b.wicketType || 'out'} b ${b.bowler}`;
      }
    }

    // Bowler stats
    if (!bowlersMap.has(b.bowler)) {
      bowlersMap.set(b.bowler, {
        name: b.bowler,
        legalBalls: 0,
        overs: '0.0',
        runsConceded: 0,
        wickets: 0,
        economy: 0,
      });
    }
    const bowler = bowlersMap.get(b.bowler);
    if (b.isLegal) bowler.legalBalls += 1;
    if (b.extraType !== 'bye' && b.extraType !== 'legbye') {
      bowler.runsConceded += b.totalRuns || 0;
    }
    if (b.isWicket && b.wicketType !== 'run out') {
      bowler.wickets += 1;
    }
    bowler.overs = formatOvers(bowler.legalBalls);
    bowler.economy =
      bowler.legalBalls > 0
        ? Number(((bowler.runsConceded / bowler.legalBalls) * 6).toFixed(2))
        : 0;
  }

  const completedOvers = Math.floor(legalBalls / 6);
  const currentOverNumber = Math.min(completedOvers + 1, oversPerInnings);
  const ballsInCurrentOver = legalBalls % 6;

  return {
    runs,
    wickets,
    legalBalls,
    overs: formatOvers(legalBalls),
    runRate: calculateRunRate(runs, legalBalls),
    extras: extrasTotal,
    fours,
    sixes,
    completedOvers,
    currentOver: currentOverNumber,
    ballsInCurrentOver,
    batters: Array.from(battersMap.values()),
    bowlers: Array.from(bowlersMap.values()),
    overTotals: Object.fromEntries(overRunsMap),
  };
}

export function buildMatchScoreboard(match, cycleBalls) {
  const innings1Balls = cycleBalls.filter((b) => b.innings === 1);
  const innings2Balls = cycleBalls.filter((b) => b.innings === 2);

  const inn1 = computeInningsStats(innings1Balls, match.oversPerInnings);
  const inn2 = computeInningsStats(innings2Balls, match.oversPerInnings);

  const activeStats = match.currentInnings === 1 ? inn1 : inn2;
  const battingTeam = match.currentInnings === 1 ? match.teamA : match.teamB;
  const bowlingTeam = match.currentInnings === 1 ? match.teamB : match.teamA;

  const target = match.currentInnings === 2 ? match.target ?? inn1.runs + 1 : null;
  const totalLegalBallsAllowed = match.oversPerInnings * 6;
  const ballsRemaining = Math.max(0, totalLegalBallsAllowed - activeStats.legalBalls);
  const runsNeeded = target !== null ? Math.max(0, target - activeStats.runs) : null;
  const requiredRunRate =
    target !== null && ballsRemaining > 0
      ? Number(((runsNeeded / ballsRemaining) * 6).toFixed(2))
      : 0;

  const activeBalls = match.currentInnings === 1 ? innings1Balls : innings2Balls;
  const recentBalls = activeBalls.slice(-12).map((b) => ({
    seq: b.seq,
    over: b.over,
    overBallLabel: b.overBallLabel,
    runs: b.totalRuns,
    runsOffBat: b.runsOffBat,
    extraType: b.extraType,
    isWicket: b.isWicket,
    isLegal: b.isLegal,
  }));

  const strikerName =
    battingTeam.players[match.simState?.strikerIndex ?? 0] || battingTeam.players[0];
  const nonStrikerName =
    battingTeam.players[match.simState?.nonStrikerIndex ?? 1] || battingTeam.players[1];
  const currentBowlerName =
    bowlingTeam.bowlers[(match.simState?.bowlerIndex ?? 0) % bowlingTeam.bowlers.length] ||
    bowlingTeam.bowlers[0];

  const winProbability = computeWinProbability({
    innings: match.currentInnings,
    runs: activeStats.runs,
    wickets: activeStats.wickets,
    legalBalls: activeStats.legalBalls,
    oversPerInnings: match.oversPerInnings,
    target,
    status: match.status,
    teamAShort: match.teamA.shortName,
    teamBShort: match.teamB.shortName,
  });

  return {
    matchId: match.matchId,
    cycle: match.currentCycle,
    status: match.status,
    innings: match.currentInnings,
    oversPerInnings: match.oversPerInnings,
    battingTeam: battingTeam.shortName,
    battingTeamName: battingTeam.name,
    bowlingTeam: bowlingTeam.shortName,
    bowlingTeamName: bowlingTeam.name,
    runs: activeStats.runs,
    wickets: activeStats.wickets,
    overs: activeStats.overs,
    legalBalls: activeStats.legalBalls,
    runRate: activeStats.runRate,
    completedOvers: activeStats.completedOvers,
    currentOver: activeStats.currentOver,
    ballsInCurrentOver: activeStats.ballsInCurrentOver,
    target,
    runsNeeded,
    ballsRemaining,
    requiredRunRate,
    resultText: match.resultText || '',
    striker: strikerName,
    nonStriker: nonStrikerName,
    currentBowler: currentBowlerName,
    lastSeq: match.lastSeq,
    winProbability,
    recentBalls,
    innings1: {
      team: match.teamA.shortName,
      teamName: match.teamA.name,
      ...inn1,
    },
    innings2: {
      team: match.teamB.shortName,
      teamName: match.teamB.name,
      ...inn2,
    },
  };
}