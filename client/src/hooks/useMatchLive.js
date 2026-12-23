import { useEffect, useRef, useState, useCallback } from 'react';
import { apiRequest, getWsUrl } from '../lib/api';

const MAX_FEED_BALLS = 60;
const MAX_CHAT_MESSAGES = 80;
const OFFLINE_CACHE_KEY = 'krikbuzz_last_snapshot_v1';

export function useMatchLive(matchId = 'demo') {
  const [match, setMatch] = useState(null);
  const [scoreboard, setScoreboard] = useState(null);
  const [balls, setBalls] = useState([]);
  const [chatMessages, setChatMessages] = useState([]);
  const [leaderboard, setLeaderboard] = useState([]);
  const [inningsSummaries, setInningsSummaries] = useState([]);

  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [wsStatus, setWsStatus] = useState('connecting'); // connecting | live | reconnecting | simulated_offline | offline
  const [offlineCountdown, setOfflineCountdown] = useState(0);
  const [lastSeq, setLastSeq] = useState(0);
  const [replayBanner, setReplayBanner] = useState(null);
  const [latestWicketEvent, setLatestWicketEvent] = useState(null);

  const wsRef = useRef(null);
  const lastSeqRef = useRef(0);
  const reconnectTimerRef = useRef(null);
  const reconnectAttemptRef = useRef(0);
  const manualOfflineRef = useRef(false);
  const replayBatchCountRef = useRef(0);
  const replayFlushTimerRef = useRef(null);
  const mountedRef = useRef(true);

  const saveOfflineSnapshot = useCallback((nextMatch, nextScoreboard, nextBalls) => {
    try {
      localStorage.setItem(
        OFFLINE_CACHE_KEY,
        JSON.stringify({
          savedAt: Date.now(),
          match: nextMatch,
          scoreboard: nextScoreboard,
          balls: (nextBalls || []).slice(-25),
        })
      );
    } catch {
      // Ignore storage quota issues
    }
  }, []);

  const fetchSnapshot = useCallback(async () => {
    try {
      const [matchData, lbData, chatData] = await Promise.all([
        apiRequest(`/api/matches/${matchId}`),
        apiRequest(`/api/matches/${matchId}/leaderboard`).catch(() => ({ leaderboard: [] })),
        apiRequest(`/api/matches/${matchId}/chat`).catch(() => ({ messages: [] })),
      ]);

      if (!mountedRef.current) return null;

      setMatch(matchData);
      setScoreboard(matchData.scoreboard);
      setInningsSummaries(matchData.inningsSummaries || []);

      const initialBalls = (matchData.balls || []).slice(-MAX_FEED_BALLS);
      setBalls(initialBalls);

      const seq = matchData.scoreboard?.lastSeq || initialBalls[initialBalls.length - 1]?.seq || 0;
      lastSeqRef.current = seq;
      setLastSeq(seq);

      setLeaderboard(lbData.leaderboard || []);
      setChatMessages((chatData.messages || []).slice(-MAX_CHAT_MESSAGES));
      setError('');
      setLoading(false);

      saveOfflineSnapshot(matchData, matchData.scoreboard, initialBalls);
      return seq;
    } catch (err) {
      if (!mountedRef.current) return null;

      // Fallback to last cached snapshot if offline
      try {
        const raw = localStorage.getItem(OFFLINE_CACHE_KEY);
        if (raw) {
          const cached = JSON.parse(raw);
          setMatch(cached.match);
          setScoreboard(cached.scoreboard);
          setBalls(cached.balls || []);
          setWsStatus('offline');
        }
      } catch {
        // Ignore parse error
      }

      setError(err.message || 'Unable to connect to Krikbuzz Live server');
      setLoading(false);
      return null;
    }
  }, [matchId, saveOfflineSnapshot]);

  const refreshScoreboardOnly = useCallback(async () => {
    try {
      const data = await apiRequest(`/api/matches/${matchId}`);
      if (!mountedRef.current) return;
      setMatch(data);
      setScoreboard(data.scoreboard);
      setInningsSummaries(data.inningsSummaries || []);
    } catch {
      // Ignore transient refresh failure
    }
  }, [matchId]);

  const connectWebSocket = useCallback(
    (sinceSeqOverride = null) => {
      if (!mountedRef.current || manualOfflineRef.current) return;

      if (wsRef.current) {
        try {
          wsRef.current.onclose = null;
          wsRef.current.close();
        } catch {
          // Ignore close error
        }
      }

      const since = sinceSeqOverride !== null ? sinceSeqOverride : lastSeqRef.current;
      const url = getWsUrl(matchId, since > 0 ? since : null);

      setWsStatus(reconnectAttemptRef.current > 0 ? 'reconnecting' : 'connecting');
      const ws = new WebSocket(url);
      wsRef.current = ws;

      ws.onopen = () => {
        if (!mountedRef.current) return;
        reconnectAttemptRef.current = 0;
        setWsStatus('live');
      };

      ws.onmessage = (event) => {
        if (!mountedRef.current) return;
        let msg;
        try {
          msg = JSON.parse(event.data);
        } catch {
          return;
        }

        if (msg.type === 'ball') {
          const incomingBall = {
            ...(msg.ball || msg),
            seq: msg.seq,
            replayed: Boolean(msg.replayed),
            aiEnhanced: false,
          };

          if (msg.seq > lastSeqRef.current) {
            lastSeqRef.current = msg.seq;
            setLastSeq(msg.seq);
          }

          setBalls((prev) => {
            if (prev.some((b) => b.seq === incomingBall.seq)) return prev;
            const next = [...prev, incomingBall].sort((a, b) => a.seq - b.seq);
            return next.slice(-MAX_FEED_BALLS);
          });

          if (msg.scoreboard) {
            setScoreboard(msg.scoreboard);
          }

          if (msg.isWicket && !msg.replayed) {
            setLatestWicketEvent({
              seq: msg.seq,
              dismissedBatter: msg.dismissedBatter || msg.batsman,
              bowler: msg.bowler,
              wicketType: msg.wicketType || 'out',
              overBallLabel: msg.overBallLabel,
              score: msg.scoreAfterBall,
            });
          }

          if (msg.replayed) {
            replayBatchCountRef.current += 1;
            if (replayFlushTimerRef.current) clearTimeout(replayFlushTimerRef.current);
            replayFlushTimerRef.current = setTimeout(() => {
              const count = replayBatchCountRef.current;
              replayBatchCountRef.current = 0;
              if (count > 0 && mountedRef.current) {
                setReplayBanner({
                  count,
                  latestSeq: lastSeqRef.current,
                  at: Date.now(),
                });
                refreshScoreboardOnly();
                setTimeout(() => {
                  if (mountedRef.current) setReplayBanner(null);
                }, 5500);
              }
            }, 450);
          }
          return;
        }

        if (msg.type === 'commentary_update') {
          setBalls((prev) =>
            prev.map((b) =>
              b.seq === msg.seq
                ? { ...b, commentary: msg.commentary, aiEnhanced: true, aiProvider: msg.provider }
                : b
            )
          );
          return;
        }

        if (msg.type === 'chat') {
          const chatObj = msg.message || msg;
          setChatMessages((prev) => {
            if (chatObj.id && prev.some((m) => m.id === chatObj.id)) return prev;
            return [...prev, chatObj].slice(-MAX_CHAT_MESSAGES);
          });
          return;
        }

        if (msg.type === 'leaderboard_update') {
          if (Array.isArray(msg.leaderboard)) {
            setLeaderboard(msg.leaderboard);
          }
          return;
        }

        if (msg.type === 'innings_summary' && msg.summary) {
          setInningsSummaries((prev) => [...prev, msg.summary].slice(-6));
          return;
        }

        if (msg.type === 'match_reset') {
          setBalls([]);
          refreshScoreboardOnly();
        }
      };

      ws.onerror = () => {
        // onclose handles reconnect
      };

      ws.onclose = () => {
        if (!mountedRef.current || manualOfflineRef.current) return;
        setWsStatus('reconnecting');
        const delay = Math.min(1000 * 2 ** reconnectAttemptRef.current, 8000);
        reconnectAttemptRef.current += 1;
        reconnectTimerRef.current = setTimeout(() => {
          connectWebSocket(lastSeqRef.current);
        }, delay);
      };
    },
    [matchId, refreshScoreboardOnly]
  );

  // 1-Click Reconnect Replay Demo: pauses WS for 6s, then reconnects with ?since=<lastSeq>
  const simulateOfflineDrop = useCallback(
    (seconds = 6) => {
      if (manualOfflineRef.current) return;
      manualOfflineRef.current = true;
      setWsStatus('simulated_offline');
      setOfflineCountdown(seconds);

      if (wsRef.current) {
        try {
          wsRef.current.onclose = null;
          wsRef.current.close();
        } catch {
          // Ignore
        }
      }

      let remaining = seconds;
      const interval = setInterval(() => {
        remaining -= 1;
        if (!mountedRef.current) {
          clearInterval(interval);
          return;
        }
        setOfflineCountdown(remaining);
        if (remaining <= 0) {
          clearInterval(interval);
          manualOfflineRef.current = false;
          connectWebSocket(lastSeqRef.current);
        }
      }, 1000);
    },
    [connectWebSocket]
  );

  useEffect(() => {
    mountedRef.current = true;

    fetchSnapshot().then((seq) => {
      if (mountedRef.current) {
        connectWebSocket(seq);
      }
    });

    const handleOnline = () => {
      if (!manualOfflineRef.current) {
        connectWebSocket(lastSeqRef.current);
      }
    };
    const handleOffline = () => {
      setWsStatus('offline');
    };

    window.addEventListener('online', handleOnline);
    window.addEventListener('offline', handleOffline);

    return () => {
      mountedRef.current = false;
      window.removeEventListener('online', handleOnline);
      window.removeEventListener('offline', handleOffline);
      if (reconnectTimerRef.current) clearTimeout(reconnectTimerRef.current);
      if (replayFlushTimerRef.current) clearTimeout(replayFlushTimerRef.current);
      if (wsRef.current) {
        try {
          wsRef.current.onclose = null;
          wsRef.current.close();
        } catch {
          // Ignore
        }
      }
    };
  }, [fetchSnapshot, connectWebSocket]);

  // Persist fresh snapshot periodically for offline fallback
  useEffect(() => {
    if (match && scoreboard) {
      saveOfflineSnapshot(match, scoreboard, balls);
    }
  }, [match, scoreboard, balls, saveOfflineSnapshot]);

  return {
    match,
    scoreboard,
    balls,
    chatMessages,
    leaderboard,
    inningsSummaries,
    loading,
    error,
    wsStatus,
    offlineCountdown,
    lastSeq,
    replayBanner,
    latestWicketEvent,
    simulateOfflineDrop,
    refreshSnapshot: fetchSnapshot,
  };
}