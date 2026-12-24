import { Ball } from '../models/Ball.js';
import { Match } from '../models/Match.js';
import { buildMatchScoreboard } from './scorecardService.js';
import { generateLLMText, hasConfiguredLLM } from './llmService.js';
import {
  broadcastEventLocal,
  updateBallCommentaryInCache,
  getConnectedClientsCount,
} from '../ws/wsHub.js';

// Quota protection: viewer-gated + throttled commentary so interactive AI stays fast
let commentaryInFlight = 0;
const MAX_CONCURRENT_COMMENTARY = 2;
const lastCommentaryAt = new Map();
const REGULAR_COOLDOWN_MS = 10_000;
const KEY_EVENT_COOLDOWN_MS = 3_500;

function sanitizeSingleLine(text, maxLen = 180) {
  if (!text) return '';
  return text
    .replace(/[\r\n]+/g, ' ')
    .replace(/^["']|["']$/g, '')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, maxLen);
}

// ============================================================
// M6(a): Non-blocking 1-line AI Commentary from ball data ONLY
// ============================================================
export async function generateAndBroadcastBallCommentary({ ball }) {
  if (!hasConfiguredLLM()) return null;
  if (commentaryInFlight >= MAX_CONCURRENT_COMMENTARY) return null;

  // Skip LLM call when nobody is watching live so free-tier quota stays safe
  if (getConnectedClientsCount(ball.matchId) === 0) return null;

  const isKeyEvent = ball.isWicket || ball.runsOffBat === 4 || ball.runsOffBat === 6;
  const minGap = isKeyEvent ? KEY_EVENT_COOLDOWN_MS : REGULAR_COOLDOWN_MS;
  const lastTs = lastCommentaryAt.get(ball.matchId) || 0;
  if (Date.now() - lastTs < minGap) return null;

  lastCommentaryAt.set(ball.matchId, Date.now());
  commentaryInFlight += 1;

  try {
    const ballFacts = {
      overBall: ball.overBallLabel,
      innings: ball.innings,
      battingTeam: ball.battingTeam,
      bowlingTeam: ball.bowlingTeam,
      batsman: ball.batsman,
      bowler: ball.bowler,
      runsOffBat: ball.runsOffBat,
      extras: ball.extras,
      totalRuns: ball.totalRuns,
      extraType: ball.extraType,
      isWicket: ball.isWicket,
      wicketType: ball.wicketType,
      dismissedBatter: ball.dismissedBatter,
      scoreAfterBall: ball.scoreAfterBall,
    };

    const systemPrompt = `You are a crisp live cricket commentator.
Write EXACTLY ONE energetic sentence (max 22 words) describing ONLY the ball data provided.
STRICT RULES:
- Use ONLY facts present in the JSON (player names, runs, extras, wicket type, score).
- NEVER invent shot locations, fielder names, speeds, stadium weather, or past history.
- No quotes, no markdown, no prefixes like "Commentary:".`;

    const { text, provider } = await generateLLMText({
      systemPrompt,
      userPrompt: `Ball data: ${JSON.stringify(ballFacts)}`,
      maxTokens: 90,
      temperature: 0.4,
      timeoutMs: 4000,
    });

    const line = sanitizeSingleLine(text);
    if (!line) return null;

    await Ball.updateOne(
      { matchId: ball.matchId, seq: ball.seq },
      { $set: { commentary: line } }
    );
    updateBallCommentaryInCache(ball.matchId, ball.seq, line);

    broadcastEventLocal(ball.matchId, {
      type: 'commentary_update',
      matchId: ball.matchId,
      seq: ball.seq,
      commentary: line,
      provider,
    });

    return { seq: ball.seq, commentary: line, provider };
  } catch (err) {
    console.warn(`AI commentary skipped for seq ${ball.seq}:`, err.message);
    return null;
  } finally {
    commentaryInFlight = Math.max(0, commentaryInFlight - 1);
  }
}

// ============================================================
// M6(b): Grounded "Ask the Match" with 3-Layer Anti-Hallucination
// ============================================================
function buildGroundedMatchFacts(match, cycleBalls, scoreboard) {
  const allBatters = [
    ...scoreboard.innings1.batters.map((b) => ({ ...b, innings: 1, team: match.teamA.shortName })),
    ...scoreboard.innings2.batters.map((b) => ({ ...b, innings: 2, team: match.teamB.shortName })),
  ];

  const allBowlers = [
    ...scoreboard.innings1.bowlers.map((b) => ({ ...b, innings: 1, team: match.teamB.shortName })),
    ...scoreboard.innings2.bowlers.map((b) => ({ ...b, innings: 2, team: match.teamA.shortName })),
  ];

  const sortedBatters = [...allBatters].sort(
    (a, b) => b.runs - a.runs || a.balls - b.balls
  );
  const sortedBowlers = [...allBowlers].sort(
    (a, b) => b.wickets - a.wickets || a.runsConceded - b.runsConceded
  );

  const topScorer = sortedBatters[0] || null;
  const topWicketTaker =
    sortedBowlers.length > 0 && sortedBowlers[0].wickets > 0 ? sortedBowlers[0] : null;

  const totalSixes = (scoreboard.innings1.sixes || 0) + (scoreboard.innings2.sixes || 0);
  const totalFours = (scoreboard.innings1.fours || 0) + (scoreboard.innings2.fours || 0);
  const totalExtras = (scoreboard.innings1.extras || 0) + (scoreboard.innings2.extras || 0);

  return {
    matchTitle: match.title,
    venue: match.venue,
    format: match.format,
    oversPerInnings: match.oversPerInnings,
    status: match.status,
    cycle: match.currentCycle,
    totalBallsBowledInCycle: cycleBalls.length,
    currentInnings: scoreboard.innings,
    currentBattingTeam: scoreboard.battingTeamName,
    currentBowlingTeam: scoreboard.bowlingTeamName,
    currentScore: `${scoreboard.runs}/${scoreboard.wickets} in ${scoreboard.overs} overs`,
    currentRuns: scoreboard.runs,
    currentWickets: scoreboard.wickets,
    currentOvers: scoreboard.overs,
    currentRunRate: scoreboard.runRate,
    target: scoreboard.target,
    runsNeeded: scoreboard.runsNeeded,
    ballsRemaining: scoreboard.ballsRemaining,
    requiredRunRate: scoreboard.requiredRunRate,
    resultText: scoreboard.resultText || null,
    striker: scoreboard.striker,
    nonStriker: scoreboard.nonStriker,
    currentBowler: scoreboard.currentBowler,
    topScorer,
    topWicketTaker,
    totals: {
      fours: totalFours,
      sixes: totalSixes,
      extras: totalExtras,
    },
    innings1: {
      team: match.teamA.name,
      shortName: match.teamA.shortName,
      runs: scoreboard.innings1.runs,
      wickets: scoreboard.innings1.wickets,
      overs: scoreboard.innings1.overs,
      runRate: scoreboard.innings1.runRate,
      fours: scoreboard.innings1.fours,
      sixes: scoreboard.innings1.sixes,
      extras: scoreboard.innings1.extras,
      overTotals: scoreboard.innings1.overTotals,
      batters: scoreboard.innings1.batters,
      bowlers: scoreboard.innings1.bowlers,
    },
    innings2: {
      team: match.teamB.name,
      shortName: match.teamB.shortName,
      runs: scoreboard.innings2.runs,
      wickets: scoreboard.innings2.wickets,
      overs: scoreboard.innings2.overs,
      runRate: scoreboard.innings2.runRate,
      fours: scoreboard.innings2.fours,
      sixes: scoreboard.innings2.sixes,
      extras: scoreboard.innings2.extras,
      overTotals: scoreboard.innings2.overTotals,
      batters: scoreboard.innings2.batters,
      bowlers: scoreboard.innings2.bowlers,
    },
    last5Balls: cycleBalls.slice(-5).map((b) => ({
      seq: b.seq,
      innings: b.innings,
      overBall: b.overBallLabel,
      batsman: b.batsman,
      bowler: b.bowler,
      runsOffBat: b.runsOffBat,
      extras: b.extras,
      totalRuns: b.totalRuns,
      extraType: b.extraType,
      isWicket: b.isWicket,
      wicketType: b.wicketType,
    })),
  };
}

function collectAllowedNumbers(value, numSet = new Set()) {
  if (value === null || value === undefined) return numSet;
  if (typeof value === 'number' && Number.isFinite(value)) {
    numSet.add(value);
    numSet.add(Math.round(value));
    return numSet;
  }
  if (typeof value === 'string') {
    const matches = value.match(/\d+(?:\.\d+)?/g);
    if (matches) {
      for (const m of matches) {
        const n = Number(m);
        if (Number.isFinite(n)) {
          numSet.add(n);
          if (m.includes('.')) {
            const [whole, frac] = m.split('.');
            numSet.add(Number(whole));
            numSet.add(Number(frac));
          }
        }
      }
    }
    return numSet;
  }
  if (Array.isArray(value)) {
    for (const item of value) collectAllowedNumbers(item, numSet);
    return numSet;
  }
  if (typeof value === 'object') {
    for (const [k, v] of Object.entries(value)) {
      collectAllowedNumbers(k, numSet);
      collectAllowedNumbers(v, numSet);
    }
  }
  return numSet;
}

export function verifyGroundedNumbers(answerText, matchFacts) {
  const allowed = collectAllowedNumbers(matchFacts);
  [0, 1, 2, 4, 6, 10].forEach((n) => allowed.add(n));

  const foundTokens = answerText.match(/\b\d+(?:\.\d+)?\b/g) || [];
  const ungrounded = [];

  for (const token of foundTokens) {
    const val = Number(token);
    if (!allowed.has(val)) {
      ungrounded.push(token);
    }
  }

  return {
    valid: ungrounded.length === 0,
    ungroundedNumbers: ungrounded,
  };
}

function isClearlyOutOfScope(question) {
  const q = question.toLowerCase();
  const outOfScopePatterns = [
    /\b(weather|rain|temperature|humidity|forecast)\b/,
    /\b(toss|who won the toss|umpire|referee|coach|captain|pitch report|crowd|attendance|ticket)\b/,
    /\b(career|world cup|ipl|test match|odi|ranking|icc|age|birthday|salary|net worth|wife|height)\b/,
    /\b(tomorrow|next match|yesterday|last year|2023|2024|2025|1983|2011)\b/,
    /\b(who will win|predict who|guarantee)\b/,
  ];
  return outOfScopePatterns.some((p) => p.test(q));
}

function buildDeterministicFallbackAnswer(question, facts) {
  const q = question.toLowerCase();

  if (facts.totalBallsBowledInCycle === 0) {
    return 'No balls have been bowled yet in the current match cycle, so live stats are not available yet.';
  }

  if (q.includes('top scorer') || q.includes('most runs') || q.includes('highest score')) {
    if (!facts.topScorer) {
      return 'No batter has recorded runs yet in the stored match data.';
    }
    const t = facts.topScorer;
    return `${t.name} (${t.team}) is currently the top scorer with ${t.runs} runs off ${t.balls} balls (SR ${t.strikeRate}, ${t.fours} fours, ${t.sixes} sixes).`;
  }

  if (q.includes('top bowler') || q.includes('most wickets') || q.includes('wicket taker')) {
    if (!facts.topWicketTaker) {
      return 'No wickets have fallen yet in the current match cycle.';
    }
    const b = facts.topWicketTaker;
    return `${b.name} (${b.team}) is the leading wicket-taker with ${b.wickets} wicket(s) for ${b.runsConceded} runs in ${b.overs} overs (Econ ${b.economy}).`;
  }

  if (q.includes('score') || q.includes('run rate') || q.includes('target')) {
    const chasePart =
      facts.target !== null
        ? ` Chasing ${facts.target}, they need ${facts.runsNeeded} runs off ${facts.ballsRemaining} balls (RRR ${facts.requiredRunRate}).`
        : '';
    return `${facts.currentBattingTeam} are ${facts.currentScore} with a current run rate of ${facts.currentRunRate}.${chasePart}`;
  }

  return "I don't have enough stored match data to answer that accurately. You can ask about the live score, top scorer, wicket-takers, run rate, or recent overs.";
}

export async function askTheMatch(matchId, question) {
  const match = await Match.findOne({ matchId }).lean();
  if (!match) {
    return { notFound: true };
  }

  const cycleBalls = await Ball.find({
    matchId,
    cycle: match.currentCycle,
  })
    .sort({ seq: 1 })
    .lean();

  const scoreboard = buildMatchScoreboard(match, cycleBalls);
  const facts = buildGroundedMatchFacts(match, cycleBalls, scoreboard);

  const evidence = {
    cycle: facts.cycle,
    score: `${facts.currentBattingTeam} ${facts.currentScore}`,
    runRate: facts.currentRunRate,
    topScorer: facts.topScorer
      ? `${facts.topScorer.name}: ${facts.topScorer.runs}(${facts.topScorer.balls})`
      : 'None yet',
    topBowler: facts.topWicketTaker
      ? `${facts.topWicketTaker.name}: ${facts.topWicketTaker.wickets}/${facts.topWicketTaker.runsConceded} (${facts.topWicketTaker.overs})`
      : 'No wickets yet',
    ballsAnalyzed: facts.totalBallsBowledInCycle,
  };

  if (isClearlyOutOfScope(question)) {
    return {
      answer:
        "I can't answer that because that information is not in the stored live match data. I can only answer questions about this match's score, players, overs, wickets, and run rates.",
      grounded: true,
      refused: true,
      provider: 'guardrail',
      evidence,
    };
  }

  if (!hasConfiguredLLM()) {
    return {
      answer: buildDeterministicFallbackAnswer(question, facts),
      grounded: true,
      refused: false,
      provider: 'deterministic',
      evidence,
    };
  }

  const systemPrompt = `You are "Ask the Match", a strictly grounded cricket match analyst.
Answer the user's question using ONLY the JSON match data provided below.

CRITICAL ANTI-HALLUCINATION RULES:
1. NEVER invent, guess, or estimate ANY number, player stat, weather detail, toss result, career stat, or historical fact.
2. If the question asks for information NOT present in the JSON (e.g., toss winner, weather, pitch conditions, career averages, players not in the JSON, or future outcomes), you MUST refuse clearly by saying: "I cannot answer that from the stored match data."
3. Keep the answer concise (1 to 3 sentences), natural, and cite exact numbers from the JSON only.`;

  const { text: llmAnswer, provider } = await generateLLMText({
    systemPrompt,
    userPrompt: `STORED MATCH DATA:\n${JSON.stringify(facts)}\n\nUSER QUESTION: ${question}`,
    maxTokens: 180,
    temperature: 0,
    timeoutMs: 6000,
  });

  if (!llmAnswer) {
    return {
      answer: buildDeterministicFallbackAnswer(question, facts),
      grounded: true,
      refused: false,
      provider: 'deterministic',
      evidence,
    };
  }

  const verification = verifyGroundedNumbers(llmAnswer, facts);
  if (!verification.valid) {
    console.warn(
      `Ask-the-Match guardrail caught ungrounded numbers [${verification.ungroundedNumbers.join(', ')}] — switching to deterministic grounded answer`
    );
    return {
      answer: buildDeterministicFallbackAnswer(question, facts),
      grounded: true,
      refused: false,
      guardrailTriggered: true,
      provider: 'guardrail-fallback',
      evidence,
    };
  }

  const refused = /cannot answer|don't have|not in the stored|not available in the stored/i.test(
    llmAnswer
  );

  return {
    answer: llmAnswer,
    grounded: true,
    refused,
    provider,
    evidence,
  };
}

// ============================================================
// G2 (Good-to-Have): AI Innings Summary with 3 Highlights
// ============================================================
function buildFallbackInningsSummary(innStats, battingTeamName, innings) {
  const topBatter = [...innStats.batters].sort((a, b) => b.runs - a.runs)[0];
  const topBowler = [...innStats.bowlers].sort(
    (a, b) => b.wickets - a.wickets || a.runsConceded - b.runsConceded
  )[0];

  const overEntries = Object.entries(innStats.overTotals || {});
  const biggestOver = overEntries.sort((a, b) => b[1] - a[1])[0];

  const highlights = [
    topBatter
      ? `${topBatter.name} led the batting with ${topBatter.runs} runs off ${topBatter.balls} balls (SR ${topBatter.strikeRate}).`
      : `${battingTeamName} posted ${innStats.runs}/${innStats.wickets} in ${innStats.overs} overs.`,
    topBowler && topBowler.wickets > 0
      ? `${topBowler.name} was the standout bowler with ${topBowler.wickets}/${topBowler.runsConceded} in ${topBowler.overs} overs.`
      : `The innings featured ${innStats.fours} fours and ${innStats.sixes} sixes at a run rate of ${innStats.runRate}.`,
    biggestOver
      ? `Over ${biggestOver[0]} was the most productive over of the innings, yielding ${biggestOver[1]} runs.`
      : `Total extras conceded in the innings: ${innStats.extras}.`,
  ];

  return {
    summary: `${battingTeamName} finished Innings ${innings} at ${innStats.runs}/${innStats.wickets} in ${innStats.overs} overs (RR ${innStats.runRate}).`,
    highlights,
  };
}

export async function generateAndBroadcastInningsSummary({ match, innings, scoreboard }) {
  try {
    const innStats = innings === 1 ? scoreboard.innings1 : scoreboard.innings2;
    const battingTeamName = innings === 1 ? match.teamA.name : match.teamB.name;
    const battingShort = innings === 1 ? match.teamA.shortName : match.teamB.shortName;

    const fallback = buildFallbackInningsSummary(innStats, battingTeamName, innings);
    let summary = fallback.summary;
    let highlights = fallback.highlights;

    if (hasConfiguredLLM() && getConnectedClientsCount(match.matchId) > 0) {
      const statsPayload = {
        innings,
        battingTeam: battingTeamName,
        runs: innStats.runs,
        wickets: innStats.wickets,
        overs: innStats.overs,
        runRate: innStats.runRate,
        fours: innStats.fours,
        sixes: innStats.sixes,
        extras: innStats.extras,
        overTotals: innStats.overTotals,
        batters: innStats.batters,
        bowlers: innStats.bowlers,
      };

      const systemPrompt = `You are a cricket broadcast summarizer.
Using ONLY the provided innings JSON stats, return valid JSON with:
- "summary": 1 concise sentence summarizing the innings.
- "highlights": an array of EXACTLY 3 short bullet strings highlighting key performances/overs.
STRICT RULE: NEVER invent any stat, number, or player not in the JSON. Return ONLY valid JSON.`;

      const { text } = await generateLLMText({
        systemPrompt,
        userPrompt: `Innings data: ${JSON.stringify(statsPayload)}`,
        maxTokens: 260,
        temperature: 0.2,
        timeoutMs: 6000,
      });

      if (text) {
        const cleaned = text.replace(/```json/gi, '').replace(/```/g, '').trim();
        const jsonMatch = cleaned.match(/\{[\s\S]*\}/);
        if (jsonMatch) {
          try {
            const parsed = JSON.parse(jsonMatch[0]);
            if (
              typeof parsed.summary === 'string' &&
              Array.isArray(parsed.highlights) &&
              parsed.highlights.length === 3
            ) {
              const combinedText = `${parsed.summary} ${parsed.highlights.join(' ')}`;
              const check = verifyGroundedNumbers(combinedText, statsPayload);
              if (check.valid) {
                summary = parsed.summary.trim();
                highlights = parsed.highlights.map((h) => String(h).trim());
              }
            }
          } catch {
            // Keep deterministic fallback
          }
        }
      }
    }

    const summaryDoc = {
      cycle: match.currentCycle,
      innings,
      battingTeam: battingShort,
      runs: innStats.runs,
      wickets: innStats.wickets,
      overs: innStats.overs,
      summary,
      highlights,
      createdAt: new Date(),
    };

    await Match.updateOne(
      { matchId: match.matchId },
      {
        $push: {
          inningsSummaries: {
            $each: [summaryDoc],
            $slice: -6,
          },
        },
      }
    );

    broadcastEventLocal(match.matchId, {
      type: 'innings_summary',
      matchId: match.matchId,
      summary: summaryDoc,
    });

    return summaryDoc;
  } catch (err) {
    console.warn('AI innings summary error:', err.message);
    return null;
  }
}