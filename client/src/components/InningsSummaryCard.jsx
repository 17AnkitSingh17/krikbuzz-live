import { useState } from 'react';
import { Sparkles, CheckCircle2 } from 'lucide-react';

export default function InningsSummaryCard({ summaries = [] }) {
  const ordered = [...summaries].reverse();
  const [selectedIdx, setSelectedIdx] = useState(0);

  if (ordered.length === 0) {
    return (
      <section className="rounded-2xl border border-slate-800/80 bg-slate-900/50 p-4">
        <div className="flex items-center gap-2 text-xs font-bold uppercase tracking-wider text-violet-300">
          <Sparkles className="h-4 w-4" />
          AI Innings Highlights (G2)
        </div>
        <p className="mt-1.5 text-xs text-slate-400">
          Grounded 3-point AI summary automatically generates and broadcasts here at the end of each
          innings.
        </p>
      </section>
    );
  }

  const active = ordered[Math.min(selectedIdx, ordered.length - 1)];

  return (
    <section
      aria-label="AI Innings Summary"
      className="rounded-2xl border border-violet-500/30 bg-gradient-to-br from-slate-900 via-slate-900 to-violet-950/30 p-4 shadow-lg"
    >
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <span className="inline-flex items-center gap-1 rounded-full bg-violet-500/20 px-2.5 py-0.5 text-[10px] font-bold uppercase tracking-wider text-violet-200">
            <Sparkles className="h-3 w-3" />
            AI Innings Summary
          </span>
          <span className="font-mono text-xs font-bold text-white">
            Inn {active.innings} · {active.battingTeam} {active.runs}/{active.wickets} (
            {active.overs} ov)
          </span>
        </div>

        {ordered.length > 1 && (
          <div className="flex items-center gap-1">
            {ordered.slice(0, 3).map((s, idx) => (
              <button
                key={`${s.cycle}-${s.innings}-${idx}`}
                type="button"
                onClick={() => setSelectedIdx(idx)}
                className={`rounded-md px-2 py-0.5 font-mono text-[10px] font-bold transition ${
                  idx === selectedIdx
                    ? 'bg-violet-500 text-white'
                    : 'bg-slate-800 text-slate-400 hover:text-white'
                }`}
              >
                C{s.cycle}·I{s.innings}
              </button>
            ))}
          </div>
        )}
      </div>

      <p className="mt-2.5 text-sm font-medium leading-snug text-slate-100">{active.summary}</p>

      <ul className="mt-3 space-y-1.5">
        {(active.highlights || []).map((point, idx) => (
          <li
            key={idx}
            className="flex items-start gap-2 rounded-lg border border-slate-800/80 bg-slate-950/60 px-2.5 py-1.5 text-xs text-slate-300"
          >
            <CheckCircle2 className="mt-0.5 h-3.5 w-3.5 shrink-0 text-emerald-400" />
            <span>{point}</span>
          </li>
        ))}
      </ul>
    </section>
  );
}