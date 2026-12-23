import { useState } from 'react';
import { ChevronDown, ChevronUp, MapPin, Flame, Trophy } from 'lucide-react';

function getBallBadgeStyle(ball) {
  if (ball.isWicket) return 'bg-rose-500 text-white border-rose-400';
  if (ball.runsOffBat === 6) return 'bg-amber-400 text-slate-950 border-amber-300';
  if (ball.runsOffBat === 4) return 'bg-emerald-400 text-slate-950 border-emerald-300';
  if (ball.extraType === 'wide' || ball.extraType === 'noball') {
    return 'bg-sky-500/20 text-sky-300 border-sky-500/40';
  }
  if (ball.runs === 0) return 'bg-slate-800 text-slate-400 border-slate-700';
  return 'bg-slate-800 text-white border-slate-600';
}

function getBallShortLabel(ball) {
  if (ball.isWicket) return 'W';
  if (ball.extraType === 'wide') return `${ball.runs}wd`;
  if (ball.extraType === 'noball') return `${ball.runs}nb`;
  return String(ball.runs ?? 0);
}

export default function ScoreboardCard({ match, scoreboard }) {
  const [showFullCard, setShowFullCard] = useState(false);
  const [cardInnings, setCardInnings] = useState(1);

  if (!match || !scoreboard) return null;

  const teamAShort = match.teamA?.shortName || 'IND';
  const teamBShort = match.teamB?.shortName || 'AUS';
  const winProbA = scoreboard.winProbability?.[teamAShort] ?? 50;
  const winProbB = scoreboard.winProbability?.[teamBShort] ?? 50;

  const activeInningsObj = scoreboard.innings === 1 ? scoreboard.innings1 : scoreboard.innings2;
  const strikerStats = activeInningsObj?.batters?.find((b) => b.name === scoreboard.striker);
  const nonStrikerStats = activeInningsObj?.batters?.find((b) => b.name === scoreboard.nonStriker);
  const bowlerStats = activeInningsObj?.bowlers?.find((b) => b.name === scoreboard.currentBowler);

  // Over-by-over Manhattan chart data
  const totalOvers = scoreboard.oversPerInnings || 5;
  const overTotals = activeInningsObj?.overTotals || {};
  const overBars = Array.from({ length: totalOvers }, (_, idx) => {
    const overNum = idx + 1;
    const runs = Number(overTotals[String(overNum)] || 0);
    return { overNum, runs, isCurrent: overNum === scoreboard.currentOver };
  });
  const maxOverRuns = Math.max(12, ...overBars.map((o) => o.runs));

  const inspectedInnings = cardInnings === 1 ? scoreboard.innings1 : scoreboard.innings2;

  return (
    <section
      aria-label="Live match scoreboard"
      className="overflow-hidden rounded-2xl border border-slate-800 bg-gradient-to-b from-slate-900 to-slate-950 shadow-2xl"
    >
      {/* Top Match Meta Strip */}
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-800/80 bg-slate-900/70 px-4 py-2.5 text-xs">
        <div className="flex flex-wrap items-center gap-2">
          <span className="inline-flex items-center gap-1 rounded-full bg-rose-500/20 px-2 py-0.5 font-bold uppercase tracking-wider text-rose-300">
            <span className="h-1.5 w-1.5 rounded-full bg-rose-400 animate-pulse" />
            {scoreboard.status === 'completed'
              ? 'Result'
              : scoreboard.status === 'innings_break'
                ? 'Innings Break'
                : `Innings ${scoreboard.innings}`}
          </span>
          <span className="font-semibold text-white">{match.title}</span>
          <span className="hidden text-slate-500 sm:inline">•</span>
          <span className="hidden items-center gap-1 text-slate-400 sm:inline-flex">
            <MapPin className="h-3 w-3" />
            {match.venue}
          </span>
        </div>
        <span className="font-mono text-[11px] text-slate-400">
          Cycle #{scoreboard.cycle} · {scoreboard.oversPerInnings}-Over Format
        </span>
      </div>

      {/* Main Score Display */}
      <div className="p-4 sm:p-5">
        <div className="grid gap-4 md:grid-cols-12 md:items-center">
          {/* Score Block */}
          <div className="md:col-span-7" aria-live="polite">
            <div className="flex items-baseline gap-3">
              <span className="rounded-lg bg-emerald-500/15 px-2.5 py-1 text-sm font-extrabold tracking-wide text-emerald-300">
                {scoreboard.battingTeam}
              </span>
              <div className="font-mono text-4xl font-black tracking-tight text-white sm:text-5xl">
                {scoreboard.runs}
                <span className="text-slate-500">/</span>
                {scoreboard.wickets}
              </div>
              <span className="font-mono text-lg font-semibold text-slate-300">
                ({scoreboard.overs} ov)
              </span>
            </div>

            {/* Sub-line: Previous innings / Chase equation / Result */}
            <div className="mt-2.5 flex flex-wrap items-center gap-x-4 gap-y-1 text-xs sm:text-sm">
              <span className="text-slate-300">
                CRR: <strong className="font-mono text-white">{scoreboard.runRate}</strong>
              </span>

              {scoreboard.innings === 2 && scoreboard.target !== null && (
                <>
                  <span className="text-slate-300">
                    Target: <strong className="font-mono text-amber-300">{scoreboard.target}</strong>
                  </span>
                  {scoreboard.status !== 'completed' && (
                    <span className="font-semibold text-emerald-300">
                      Need {scoreboard.runsNeeded} off {scoreboard.ballsRemaining} balls (RRR{' '}
                      <span className="font-mono">{scoreboard.requiredRunRate}</span>)
                    </span>
                  )}
                </>
              )}

              {scoreboard.innings === 1 && (
                <span className="text-slate-400">
                  {teamBShort} yet to bat · {scoreboard.ballsRemaining} balls left in innings
                </span>
              )}
            </div>

            {scoreboard.resultText && (
              <div className="mt-3 inline-flex items-center gap-2 rounded-xl border border-amber-400/40 bg-amber-400/10 px-3 py-1.5 text-xs font-bold text-amber-300">
                <Trophy className="h-4 w-4" />
                {scoreboard.resultText} — next live match cycle starts automatically!
              </div>
            )}
          </div>

          {/* Live Over-by-Over Manhattan Chart */}
          <div className="rounded-xl border border-slate-800/90 bg-slate-950/70 p-3 md:col-span-5">
            <div className="mb-2 flex items-center justify-between text-[11px] font-semibold text-slate-400">
              <span>OVER-BY-OVER RUNS (INN {scoreboard.innings})</span>
              <span className="font-mono text-slate-300">
                4s: {activeInningsObj?.fours || 0} · 6s: {activeInningsObj?.sixes || 0}
              </span>
            </div>
            <div className="flex h-20 items-end justify-between gap-2 pt-2">
              {overBars.map((bar) => {
                const heightPct = Math.max(10, Math.round((bar.runs / maxOverRuns) * 100));
                return (
                  <div key={bar.overNum} className="flex flex-1 flex-col items-center gap-1">
                    <span className="font-mono text-[10px] font-bold text-slate-300">
                      {bar.runs > 0 ? bar.runs : ''}
                    </span>
                    <div className="flex h-12 w-full items-end justify-center rounded-t bg-slate-900/80 px-1">
                      <div
                        style={{ height: `${bar.runs > 0 ? heightPct : 6}%` }}
                        className={`w-full rounded-t transition-all duration-300 ${
                          bar.isCurrent
                            ? 'bg-gradient-to-t from-emerald-600 to-emerald-400'
                            : bar.runs >= 11
                              ? 'bg-amber-400/80'
                              : 'bg-slate-600/80'
                        }`}
                      />
                    </div>
                    <span
                      className={`font-mono text-[10px] ${
                        bar.isCurrent ? 'font-bold text-emerald-400' : 'text-slate-500'
                      }`}
                    >
                      Ov {bar.overNum}
                    </span>
                  </div>
                );
              })}
            </div>
          </div>
        </div>

        {/* Live Win Probability Bar */}
        <div className="mt-4 rounded-xl border border-slate-800/80 bg-slate-900/50 p-3">
          <div className="mb-1.5 flex items-center justify-between text-xs font-bold">
            <span className="text-emerald-300">
              {teamAShort} {winProbA}%
            </span>
            <span className="flex items-center gap-1 text-[10px] font-semibold uppercase tracking-wider text-slate-400">
              <Flame className="h-3 w-3 text-amber-400" />
              Live Win Probability
            </span>
            <span className="text-sky-300">
              {teamBShort} {winProbB}%
            </span>
          </div>
          <div className="flex h-2.5 overflow-hidden rounded-full bg-slate-800">
            <div
              style={{ width: `${winProbA}%` }}
              className="bg-gradient-to-r from-emerald-600 to-emerald-400 transition-all duration-500"
            />
            <div
              style={{ width: `${winProbB}%` }}
              className="bg-gradient-to-r from-sky-400 to-blue-600 transition-all duration-500"
            />
          </div>
        </div>

        {/* On-Field Players Strip */}
        <div className="mt-4 grid gap-2 sm:grid-cols-3">
          <div className="rounded-xl border border-slate-800 bg-slate-900/60 px-3 py-2">
            <div className="text-[10px] font-semibold uppercase tracking-wider text-emerald-400">
              Striker *
            </div>
            <div className="mt-0.5 flex items-baseline justify-between">
              <span className="truncate text-sm font-bold text-white">{scoreboard.striker}</span>
              <span className="font-mono text-xs font-semibold text-slate-200">
                {strikerStats ? `${strikerStats.runs} (${strikerStats.balls})` : '0 (0)'}
              </span>
            </div>
          </div>

          <div className="rounded-xl border border-slate-800 bg-slate-900/60 px-3 py-2">
            <div className="text-[10px] font-semibold uppercase tracking-wider text-slate-400">
              Non-Striker
            </div>
            <div className="mt-0.5 flex items-baseline justify-between">
              <span className="truncate text-sm font-semibold text-slate-200">
                {scoreboard.nonStriker}
              </span>
              <span className="font-mono text-xs text-slate-400">
                {nonStrikerStats ? `${nonStrikerStats.runs} (${nonStrikerStats.balls})` : '0 (0)'}
              </span>
            </div>
          </div>

          <div className="rounded-xl border border-slate-800 bg-slate-900/60 px-3 py-2">
            <div className="text-[10px] font-semibold uppercase tracking-wider text-amber-400">
              Bowler
            </div>
            <div className="mt-0.5 flex items-baseline justify-between">
              <span className="truncate text-sm font-bold text-white">
                {scoreboard.currentBowler}
              </span>
              <span className="font-mono text-xs font-semibold text-slate-200">
                {bowlerStats
                  ? `${bowlerStats.wickets}/${bowlerStats.runsConceded} (${bowlerStats.overs})`
                  : '0/0 (0.0)'}
              </span>
            </div>
          </div>
        </div>

        {/* Recent Balls Ticker + Full Scorecard Toggle */}
        <div className="mt-4 flex flex-wrap items-center justify-between gap-3 border-t border-slate-800/80 pt-3">
          <div className="flex flex-wrap items-center gap-1.5">
            <span className="mr-1 text-[11px] font-semibold uppercase tracking-wider text-slate-400">
              Recent:
            </span>
            {(scoreboard.recentBalls || []).length === 0 ? (
              <span className="text-xs text-slate-500">Waiting for first ball...</span>
            ) : (
              scoreboard.recentBalls.map((b) => (
                <span
                  key={b.seq}
                  title={`Over ${b.overBallLabel}`}
                  className={`inline-flex h-7 min-w-[28px] items-center justify-center rounded-full border px-1.5 font-mono text-xs font-bold ${getBallBadgeStyle(
                    b
                  )}`}
                >
                  {getBallShortLabel(b)}
                </span>
              ))
            )}
          </div>

          <button
            type="button"
            onClick={() => {
              setCardInnings(scoreboard.innings);
              setShowFullCard((v) => !v);
            }}
            className="inline-flex items-center gap-1 rounded-lg border border-slate-700 bg-slate-900 px-3 py-1.5 text-xs font-semibold text-slate-200 transition hover:border-emerald-500/40 hover:text-emerald-300"
          >
            {showFullCard ? 'Hide Scorecard' : 'Full Scorecard'}
            {showFullCard ? <ChevronUp className="h-3.5 w-3.5" /> : <ChevronDown className="h-3.5 w-3.5" />}
          </button>
        </div>

        {/* Expandable Full Batting & Bowling Scorecard */}
        {showFullCard && (
          <div className="mt-4 rounded-xl border border-slate-800 bg-slate-950/90 p-3">
            <div className="mb-3 flex items-center gap-2">
              {[1, 2].map((inn) => {
                const label =
                  inn === 1
                    ? `${scoreboard.innings1.team} (${scoreboard.innings1.runs}/${scoreboard.innings1.wickets})`
                    : `${scoreboard.innings2.team} (${scoreboard.innings2.runs}/${scoreboard.innings2.wickets})`;
                return (
                  <button
                    key={inn}
                    type="button"
                    onClick={() => setCardInnings(inn)}
                    className={`rounded-lg px-3 py-1.5 text-xs font-bold transition ${
                      cardInnings === inn
                        ? 'bg-emerald-500 text-slate-950'
                        : 'bg-slate-900 text-slate-400 hover:text-white'
                    }`}
                  >
                    Inn {inn}: {label}
                  </button>
                );
              })}
            </div>

            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead className="border-b border-slate-800 text-[10px] uppercase text-slate-400">
                  <tr>
                    <th className="py-1.5 pr-2">Batter</th>
                    <th className="py-1.5 text-right">R</th>
                    <th className="py-1.5 text-right">B</th>
                    <th className="py-1.5 text-right">4s</th>
                    <th className="py-1.5 text-right">6s</th>
                    <th className="py-1.5 text-right">SR</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-800/60">
                  {(inspectedInnings?.batters || []).length === 0 ? (
                    <tr>
                      <td colSpan={6} className="py-3 text-center text-slate-500">
                        Innings not started yet
                      </td>
                    </tr>
                  ) : (
                    inspectedInnings.batters.map((bat) => (
                      <tr key={bat.name}>
                        <td className="py-1.5 pr-2">
                          <div className="font-semibold text-white">{bat.name}</div>
                          <div className="text-[10px] text-slate-400">{bat.dismissal}</div>
                        </td>
                        <td className="py-1.5 text-right font-mono font-bold text-white">
                          {bat.runs}
                        </td>
                        <td className="py-1.5 text-right font-mono text-slate-300">{bat.balls}</td>
                        <td className="py-1.5 text-right font-mono text-slate-300">{bat.fours}</td>
                        <td className="py-1.5 text-right font-mono text-slate-300">{bat.sixes}</td>
                        <td className="py-1.5 text-right font-mono text-emerald-300">
                          {bat.strikeRate}
                        </td>
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            </div>

            {(inspectedInnings?.bowlers || []).length > 0 && (
              <div className="mt-4 overflow-x-auto border-t border-slate-800 pt-3">
                <table className="w-full text-left text-xs">
                  <thead className="border-b border-slate-800 text-[10px] uppercase text-slate-400">
                    <tr>
                      <th className="py-1.5 pr-2">Bowler</th>
                      <th className="py-1.5 text-right">O</th>
                      <th className="py-1.5 text-right">R</th>
                      <th className="py-1.5 text-right">W</th>
                      <th className="py-1.5 text-right">Econ</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-800/60">
                    {inspectedInnings.bowlers.map((bowl) => (
                      <tr key={bowl.name}>
                        <td className="py-1.5 pr-2 font-semibold text-white">{bowl.name}</td>
                        <td className="py-1.5 text-right font-mono text-slate-300">{bowl.overs}</td>
                        <td className="py-1.5 text-right font-mono text-slate-300">
                          {bowl.runsConceded}
                        </td>
                        <td className="py-1.5 text-right font-mono font-bold text-amber-300">
                          {bowl.wickets}
                        </td>
                        <td className="py-1.5 text-right font-mono text-slate-300">
                          {bowl.economy}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        )}
      </div>
    </section>
  );
}