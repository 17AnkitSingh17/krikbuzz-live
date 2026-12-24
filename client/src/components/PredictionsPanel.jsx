import { useCallback, useEffect, useMemo, useState } from 'react';
import {
  Target,
  Lock,
  CheckCircle2,
  XCircle,
  Clock,
  Loader2,
  AlertCircle,
  Sparkles,
} from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { apiRequest } from '../lib/api';

const BUCKETS = [
  { id: '0-5', label: '0–5 Runs', sub: 'Tight over / Wickets' },
  { id: '6-10', label: '6–10 Runs', sub: 'Balanced scoring' },
  { id: '11+', label: '11+ Runs', sub: 'Big boundaries over' },
];

function isOverLocked(innings, over, scoreboard, balls) {
  if (!scoreboard) return true;
  if (scoreboard.status === 'completed') return true;
  if (innings < scoreboard.innings) return true;
  if (scoreboard.status === 'innings_break' && innings === 1) return true;

  if (innings === scoreboard.innings) {
    const [completedOvers = 0, ballsInOver = 0] = String(scoreboard.overs || '0.0')
      .split('.')
      .map((n) => Number(n) || 0);

    if (over <= completedOvers) return true;
    if (over === completedOvers + 1 && ballsInOver > 0) return true;
  }

  // Also catch wide/no-ball bowled before the first legal delivery of an over
  const startedInFeed = (balls || []).some(
    (b) =>
      (b.cycle === undefined || b.cycle === scoreboard.cycle) &&
      b.innings === innings &&
      b.over === over
  );
  return startedInFeed;
}

export default function PredictionsPanel({
  matchId = 'demo',
  scoreboard,
  balls = [],
  leaderboard = [],
  onOpenAuth,
}) {
  const { isAuthenticated, token } = useAuth();

  const totalOvers = scoreboard?.oversPerInnings || 5;
  const currentCycle = scoreboard?.cycle;

  const [selectedInnings, setSelectedInnings] = useState(1);
  const [selectedOver, setSelectedOver] = useState(2);
  const [selectedBucket, setSelectedBucket] = useState('6-10');
  const [submitting, setSubmitting] = useState(false);
  const [feedback, setFeedback] = useState(null); // { type: 'success' | 'error', text }

  const [myPredictions, setMyPredictions] = useState([]);
  const [myTotalPoints, setMyTotalPoints] = useState(0);
  const [loadingMine, setLoadingMine] = useState(false);

  // Compute all slots & find the earliest open over automatically
  const nextOpenSlot = useMemo(() => {
    if (!scoreboard) return null;
    for (const inn of [1, 2]) {
      for (let ov = 1; ov <= totalOvers; ov += 1) {
        if (!isOverLocked(inn, ov, scoreboard, balls)) {
          return { innings: inn, over: ov };
        }
      }
    }
    return null;
  }, [scoreboard, balls, totalOvers]);

  // Keep default selector pointed to an open over whenever current selection gets locked
  useEffect(() => {
    if (!scoreboard || !nextOpenSlot) return;
    const currentlyLocked = isOverLocked(selectedInnings, selectedOver, scoreboard, balls);
    if (currentlyLocked) {
      setSelectedInnings(nextOpenSlot.innings);
      setSelectedOver(nextOpenSlot.over);
    }
  }, [scoreboard, balls, nextOpenSlot, selectedInnings, selectedOver]);

  const fetchMyPredictions = useCallback(async () => {
    if (!isAuthenticated || !token) {
      setMyPredictions([]);
      setMyTotalPoints(0);
      return;
    }
    setLoadingMine(true);
    try {
      const data = await apiRequest(`/api/matches/${matchId}/predictions/me`, { token });
      setMyPredictions(data.predictions || []);
      setMyTotalPoints(data.totalPoints || 0);
    } catch {
      // Keep previous list on transient error
    } finally {
      setLoadingMine(false);
    }
  }, [isAuthenticated, token, matchId]);

  // Refresh personal predictions on login, over change, or live leaderboard update
  useEffect(() => {
    fetchMyPredictions();
  }, [fetchMyPredictions, scoreboard?.currentOver, scoreboard?.innings, scoreboard?.cycle, leaderboard.length]);

  const predictedSet = useMemo(() => {
    const s = new Set();
    myPredictions.forEach((p) => {
      if (p.cycle === currentCycle) {
        s.add(`${p.innings}-${p.over}`);
      }
    });
    return s;
  }, [myPredictions, currentCycle]);

  const selectedLocked = isOverLocked(selectedInnings, selectedOver, scoreboard, balls);
  const alreadyPredictedSelected = predictedSet.has(`${selectedInnings}-${selectedOver}`);

  const handleSubmit = async (e) => {
    e.preventDefault();
    if (!isAuthenticated || submitting) return;

    setSubmitting(true);
    setFeedback(null);

    try {
      await apiRequest(`/api/matches/${matchId}/predictions`, {
        method: 'POST',
        token,
        body: {
          innings: selectedInnings,
          over: selectedOver,
          bucket: selectedBucket,
        },
      });

      setFeedback({
        type: 'success',
        text: `Locked! Inn ${selectedInnings}, Over ${selectedOver} -> ${selectedBucket} runs.`,
      });
      await fetchMyPredictions();
    } catch (err) {
      setFeedback({
        type: 'error',
        text: err.message || 'Prediction could not be saved.',
      });
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="flex h-[480px] flex-col">
      {/* Top Status Strip */}
      <div className="mb-2.5 flex items-center justify-between text-[11px]">
        <span className="inline-flex items-center gap-1.5 font-semibold text-emerald-300">
          <Target className="h-3.5 w-3.5" />
          Over Runs Predictor
        </span>
        <span className="rounded-full bg-slate-800 px-2.5 py-0.5 font-mono text-[10px] font-bold text-amber-300">
          Your Points: {myTotalPoints}
        </span>
      </div>

      {/* Prediction Form Box */}
      <div className="rounded-xl border border-slate-800 bg-slate-950/80 p-3">
        {!isAuthenticated ? (
          <div className="flex flex-col items-center gap-2 py-4 text-center text-xs">
            <Lock className="h-5 w-5 text-slate-500" />
            <p className="text-slate-300">Sign in to lock over predictions and earn points</p>
            <button
              type="button"
              onClick={onOpenAuth}
              className="mt-1 rounded-lg bg-emerald-500 px-4 py-1.5 font-bold text-slate-950 transition hover:bg-emerald-400"
            >
              Sign In (1-Click Fan)
            </button>
          </div>
        ) : (
          <form onSubmit={handleSubmit} className="space-y-3">
            {/* Innings & Over Selectors */}
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-1 rounded-lg bg-slate-900 p-0.5 text-[11px] font-bold">
                {[1, 2].map((inn) => (
                  <button
                    key={inn}
                    type="button"
                    onClick={() => setSelectedInnings(inn)}
                    className={`rounded-md px-2.5 py-1 transition ${
                      selectedInnings === inn
                        ? 'bg-emerald-500 text-slate-950'
                        : 'text-slate-400 hover:text-white'
                    }`}
                  >
                    Inn {inn}
                  </button>
                ))}
              </div>

              <div className="flex flex-wrap items-center gap-1">
                {Array.from({ length: totalOvers }, (_, idx) => {
                  const ov = idx + 1;
                  const locked = isOverLocked(selectedInnings, ov, scoreboard, balls);
                  const picked = predictedSet.has(`${selectedInnings}-${ov}`);
                  const isSelected = selectedOver === ov;

                  return (
                    <button
                      key={ov}
                      type="button"
                      onClick={() => setSelectedOver(ov)}
                      title={
                        picked
                          ? `Already predicted Over ${ov}`
                          : locked
                            ? `Over ${ov} started/completed (Locked)`
                            : `Over ${ov} open for prediction`
                      }
                      className={`inline-flex items-center gap-1 rounded-lg border px-2 py-1 font-mono text-[11px] font-bold transition ${
                        isSelected
                          ? 'border-emerald-400 bg-emerald-500/20 text-emerald-200'
                          : picked
                            ? 'border-amber-500/40 bg-amber-500/10 text-amber-300'
                            : locked
                              ? 'border-slate-800 bg-slate-900/60 text-slate-500'
                              : 'border-slate-700 bg-slate-900 text-slate-200 hover:border-emerald-500/40'
                      }`}
                    >
                      {locked && <Lock className="h-2.5 w-2.5" />}
                      O{ov}
                    </button>
                  );
                })}
              </div>
            </div>

            {/* Bucket Picker */}
            <div className="grid grid-cols-3 gap-2">
              {BUCKETS.map((b) => {
                const active = selectedBucket === b.id;
                return (
                  <button
                    key={b.id}
                    type="button"
                    onClick={() => setSelectedBucket(b.id)}
                    className={`rounded-xl border px-2 py-2 text-center transition ${
                      active
                        ? 'border-emerald-400 bg-emerald-500/15 text-white shadow-sm shadow-emerald-500/20'
                        : 'border-slate-800 bg-slate-900/70 text-slate-300 hover:border-slate-700'
                    }`}
                  >
                    <div className="font-mono text-xs font-black">{b.label}</div>
                    <div className="mt-0.5 text-[9px] text-slate-400">{b.sub}</div>
                  </button>
                );
              })}
            </div>

            {/* Submit Row */}
            <button
              type="submit"
              disabled={submitting || selectedLocked || alreadyPredictedSelected}
              className="flex w-full items-center justify-center gap-2 rounded-xl bg-emerald-500 py-2 text-xs font-bold text-slate-950 transition hover:bg-emerald-400 disabled:cursor-not-allowed disabled:bg-slate-800 disabled:text-slate-400"
            >
              {submitting ? (
                <Loader2 className="h-3.5 w-3.5 animate-spin" />
              ) : alreadyPredictedSelected ? (
                <>
                  <CheckCircle2 className="h-3.5 w-3.5 text-amber-400" />
                  Already Predicted Inn {selectedInnings} · Over {selectedOver}
                </>
              ) : selectedLocked ? (
                <>
                  <Lock className="h-3.5 w-3.5" />
                  Inn {selectedInnings} · Over {selectedOver} Locked (Select Open Over)
                </>
              ) : (
                <>
                  <Sparkles className="h-3.5 w-3.5" />
                  Lock Pick: Inn {selectedInnings} Over {selectedOver} ({selectedBucket})
                </>
              )}
            </button>

            {feedback && (
              <div
                role="status"
                className={`flex items-center gap-1.5 rounded-lg border px-2.5 py-1.5 text-[11px] ${
                  feedback.type === 'success'
                    ? 'border-emerald-500/40 bg-emerald-500/10 text-emerald-200'
                    : 'border-rose-500/40 bg-rose-500/10 text-rose-200'
                }`}
              >
                {feedback.type === 'success' ? (
                  <CheckCircle2 className="h-3.5 w-3.5 shrink-0 text-emerald-400" />
                ) : (
                  <AlertCircle className="h-3.5 w-3.5 shrink-0 text-rose-400" />
                )}
                <span>{feedback.text}</span>
              </div>
            )}
          </form>
        )}
      </div>

      {/* Personal Prediction History */}
      <div className="mt-3 flex min-h-0 flex-1 flex-col">
        <div className="mb-1.5 flex items-center justify-between text-[11px] font-semibold text-slate-400">
          <span>Your Predictions</span>
          {loadingMine && <Loader2 className="h-3 w-3 animate-spin text-emerald-400" />}
        </div>

        <div className="flex-1 space-y-1.5 overflow-y-auto rounded-xl border border-slate-800 bg-slate-950/60 p-2">
          {myPredictions.length === 0 ? (
            <div className="flex h-full items-center justify-center px-3 text-center text-[11px] text-slate-500">
              No predictions submitted yet. Pick an upcoming over above — points auto-score when the
              6th legal ball completes!
            </div>
          ) : (
            myPredictions.map((p) => {
              const isScored = p.status === 'scored';
              const won = isScored && p.pointsAwarded > 0;

              return (
                <div
                  key={p.id}
                  className="flex items-center justify-between gap-2 rounded-lg border border-slate-800/80 bg-slate-900/70 px-2.5 py-2 text-xs"
                >
                  <div>
                    <div className="flex items-center gap-1.5">
                      <span className="font-mono text-[10px] font-bold text-slate-400">
                        C{p.cycle} · Inn {p.innings} · O{p.over}
                      </span>
                      <span className="rounded bg-slate-800 px-1.5 py-0.5 font-mono text-[10px] font-bold text-white">
                        Pick: {p.bucket}
                      </span>
                    </div>
                    {isScored && (
                      <div className="mt-0.5 font-mono text-[10px] text-slate-400">
                        Actual: {p.actualRuns} runs ({p.actualBucket})
                      </div>
                    )}
                  </div>

                  <div className="text-right">
                    {!isScored ? (
                      <span className="inline-flex items-center gap-1 rounded-full bg-amber-500/15 px-2 py-0.5 text-[10px] font-semibold text-amber-300">
                        <Clock className="h-2.5 w-2.5" />
                        Pending
                      </span>
                    ) : won ? (
                      <span className="inline-flex items-center gap-1 rounded-full bg-emerald-500/15 px-2 py-0.5 font-mono text-[10px] font-bold text-emerald-300">
                        <CheckCircle2 className="h-3 w-3" />+{p.pointsAwarded} pts
                      </span>
                    ) : (
                      <span className="inline-flex items-center gap-1 rounded-full bg-slate-800 px-2 py-0.5 font-mono text-[10px] font-semibold text-slate-400">
                        <XCircle className="h-3 w-3 text-rose-400" />0 pts
                      </span>
                    )}
                  </div>
                </div>
              );
            })
          )}
        </div>
      </div>
    </div>
  );
}