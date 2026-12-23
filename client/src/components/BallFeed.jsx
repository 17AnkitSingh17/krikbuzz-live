import { Sparkles, History } from 'lucide-react';

function getOutcomeBadge(ball) {
  if (ball.isWicket) {
    return { text: 'W', cls: 'bg-rose-500 text-white shadow-rose-500/30' };
  }
  if (ball.runsOffBat === 6) {
    return { text: '6', cls: 'bg-amber-400 text-slate-950 shadow-amber-400/20' };
  }
  if (ball.runsOffBat === 4) {
    return { text: '4', cls: 'bg-emerald-400 text-slate-950 shadow-emerald-400/20' };
  }
  if (ball.extraType === 'wide') {
    return { text: `${ball.totalRuns}WD`, cls: 'bg-sky-500/20 text-sky-300 border border-sky-500/40' };
  }
  if (ball.extraType === 'noball') {
    return { text: `${ball.totalRuns}NB`, cls: 'bg-sky-500/20 text-sky-300 border border-sky-500/40' };
  }
  return {
    text: String(ball.totalRuns ?? ball.runs ?? 0),
    cls: 'bg-slate-800 text-slate-200 border border-slate-700',
  };
}

export default function BallFeed({ balls }) {
  const orderedLatestFirst = [...(balls || [])].sort((a, b) => b.seq - a.seq);

  return (
    <section
      aria-label="Ball by ball live commentary"
      className="rounded-2xl border border-slate-800 bg-slate-900/70 p-4"
    >
      <div className="mb-3 flex items-center justify-between">
        <div>
          <h2 className="text-sm font-bold uppercase tracking-wider text-white">
            Live Ball-by-Ball Commentary
          </h2>
          <p className="text-[11px] text-slate-400">
            Instant WebSocket delivery · AI broadcast line updates asynchronously
          </p>
        </div>
        <span className="rounded-full bg-slate-800 px-2.5 py-1 font-mono text-[11px] text-slate-300">
          {orderedLatestFirst.length} balls
        </span>
      </div>

      {orderedLatestFirst.length === 0 ? (
        <div className="rounded-xl border border-dashed border-slate-800 py-10 text-center text-sm text-slate-500">
          Waiting for the next delivery...
        </div>
      ) : (
        <div className="max-h-[460px] space-y-2.5 overflow-y-auto pr-1">
          {orderedLatestFirst.map((ball, idx) => {
            const badge = getOutcomeBadge(ball);
            const isNewest = idx === 0;

            return (
              <article
                key={ball.seq}
                className={`flex items-start gap-3 rounded-xl border p-3 transition ${
                  isNewest
                    ? 'border-emerald-500/40 bg-emerald-500/5'
                    : 'border-slate-800/80 bg-slate-950/60'
                }`}
              >
                <div className="flex flex-col items-center gap-1 pt-0.5">
                  <span
                    className={`flex h-9 w-9 items-center justify-center rounded-xl font-mono text-xs font-black shadow-sm ${badge.cls}`}
                  >
                    {badge.text}
                  </span>
                  <span className="font-mono text-[10px] font-semibold text-slate-400">
                    {ball.overBallLabel}
                  </span>
                </div>

                <div className="min-w-0 flex-1">
                  <div className="flex flex-wrap items-center gap-1.5 text-xs">
                    <span className="font-bold text-white">{ball.bowler}</span>
                    <span className="text-slate-500">to</span>
                    <span className="font-bold text-emerald-300">{ball.batsman}</span>
                    <span className="font-mono text-[10px] text-slate-500">#{ball.seq}</span>

                    {ball.aiEnhanced && (
                      <span className="inline-flex items-center gap-1 rounded-full bg-violet-500/15 px-2 py-0.5 text-[10px] font-semibold text-violet-300">
                        <Sparkles className="h-2.5 w-2.5" />
                        AI Live
                      </span>
                    )}

                    {ball.replayed && (
                      <span className="inline-flex items-center gap-1 rounded-full bg-sky-500/15 px-2 py-0.5 text-[10px] font-semibold text-sky-300">
                        <History className="h-2.5 w-2.5" />
                        Replayed
                      </span>
                    )}
                  </div>

                  <p className="mt-1 text-sm leading-snug text-slate-200">{ball.commentary}</p>

                  {ball.scoreAfterBall && (
                    <div className="mt-1.5 font-mono text-[11px] text-slate-400">
                      {ball.battingTeam}: {ball.scoreAfterBall.runs}/{ball.scoreAfterBall.wickets} (
                      {ball.scoreAfterBall.overs} ov · RR {ball.scoreAfterBall.runRate})
                    </div>
                  )}
                </div>
              </article>
            );
          })}
        </div>
      )}
    </section>
  );
}