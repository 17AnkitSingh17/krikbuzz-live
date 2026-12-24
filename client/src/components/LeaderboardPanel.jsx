import { Trophy, Medal, RefreshCw, Target } from 'lucide-react';
import { useAuth } from '../context/AuthContext';

function getRankBadge(rank) {
  if (rank === 1) {
    return 'bg-amber-400/20 text-amber-300 border-amber-400/40';
  }
  if (rank === 2) {
    return 'bg-slate-300/15 text-slate-200 border-slate-400/40';
  }
  if (rank === 3) {
    return 'bg-orange-500/20 text-orange-300 border-orange-500/40';
  }
  return 'bg-slate-900 text-slate-400 border-slate-800';
}

export default function LeaderboardPanel({ leaderboard = [], onRefresh }) {
  const { user } = useAuth();

  return (
    <div className="flex h-[480px] flex-col">
      <div className="mb-2.5 flex items-center justify-between text-[11px]">
        <span className="inline-flex items-center gap-1.5 font-semibold text-amber-300">
          <Trophy className="h-3.5 w-3.5" />
          Live Prediction Standings
        </span>
        {onRefresh && (
          <button
            type="button"
            onClick={onRefresh}
            className="inline-flex items-center gap-1 rounded-lg border border-slate-800 bg-slate-950 px-2 py-1 text-[10px] font-semibold text-slate-400 transition hover:border-emerald-500/40 hover:text-emerald-300"
          >
            <RefreshCw className="h-3 w-3" />
            Refresh
          </button>
        )}
      </div>

      <div className="flex-1 overflow-y-auto rounded-xl border border-slate-800 bg-slate-950/70 p-2.5">
        {leaderboard.length === 0 ? (
          <div className="flex h-full flex-col items-center justify-center px-4 text-center text-xs text-slate-500">
            <Target className="mb-2 h-6 w-6 text-slate-600" />
            <p className="font-semibold text-slate-300">No scored predictions yet</p>
            <p className="mt-1 text-[11px]">
              Lock a prediction for an upcoming over in the Predict tab. Points auto-score via
              WebSocket as soon as the over finishes.
            </p>
          </div>
        ) : (
          <div className="space-y-2">
            {leaderboard.map((entry, idx) => {
              const rank = entry.rank ?? idx + 1;
              const entryId = String(entry.userId || entry.id || idx);
              const isMe = user?.id && String(user.id) === entryId;
              const name = entry.userName || entry.name || 'Fan';
              const points = entry.points ?? entry.totalPoints ?? 0;
              const correct = entry.correctPredictions ?? entry.correct ?? entry.hits ?? null;
              const total = entry.totalPredictions ?? entry.total ?? entry.predictionsCount ?? null;

              return (
                <div
                  key={entryId}
                  className={`flex items-center justify-between gap-3 rounded-xl border px-3 py-2.5 transition ${
                    isMe
                      ? 'border-emerald-500/40 bg-emerald-500/10'
                      : 'border-slate-800/80 bg-slate-900/70'
                  }`}
                >
                  <div className="flex min-w-0 items-center gap-2.5">
                    <span
                      className={`flex h-7 w-7 shrink-0 items-center justify-center rounded-lg border font-mono text-xs font-black ${getRankBadge(
                        rank
                      )}`}
                    >
                      {rank <= 3 ? <Medal className="h-3.5 w-3.5" /> : `#${rank}`}
                    </span>
                    <div className="min-w-0">
                      <div className="flex items-center gap-1.5">
                        <span className="truncate text-xs font-bold text-white">{name}</span>
                        {isMe && (
                          <span className="rounded bg-emerald-500/20 px-1.5 py-0.5 text-[9px] font-bold uppercase text-emerald-300">
                            You
                          </span>
                        )}
                      </div>
                      {total !== null && (
                        <div className="font-mono text-[10px] text-slate-400">
                          {correct !== null ? `${correct}/${total} exact` : `${total} predictions`}
                        </div>
                      )}
                    </div>
                  </div>

                  <div className="text-right">
                    <div className="font-mono text-sm font-black text-emerald-300">{points}</div>
                    <div className="text-[9px] font-semibold uppercase tracking-wider text-slate-500">
                      pts
                    </div>
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </div>

      <div className="mt-2.5 rounded-xl border border-slate-800/80 bg-slate-950/60 px-3 py-2 text-[11px] text-slate-400">
        Standings update live over WebSocket (<code className="font-mono text-slate-300">leaderboard_update</code>) at the end of every over.
      </div>
    </div>
  );
}