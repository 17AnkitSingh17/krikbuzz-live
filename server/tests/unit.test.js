import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { verifyGroundedNumbers } from '../src/services/aiMatchService.js';
import { ALLOWED_BUCKETS } from '../src/models/Prediction.js';
import { formatBallWsMessage } from '../src/ws/wsHub.js';

describe('Krikbuzz Live — Core Unit Tests', () => {
  it('Prediction buckets strictly match contract [0-5, 6-10, 11+]', () => {
    assert.deepEqual(ALLOWED_BUCKETS, ['0-5', '6-10', '11+']);
  });

  it('Anti-hallucination guardrail accepts answers grounded in live match facts', () => {
    const facts = {
      currentScore: '48/2 in 3.4 overs',
      currentRunRate: 13.09,
      topScorer: { name: 'Virat Kohli', runs: 25, balls: 12, strikeRate: 208.33 },
    };

    const res = verifyGroundedNumbers(
      'Virat Kohli is top scorer with 25 runs off 12 balls while the score is 48/2 in 3.4 overs.',
      facts
    );
    assert.equal(res.valid, true);
    assert.deepEqual(res.ungroundedNumbers, []);
  });

  it('Anti-hallucination guardrail flags invented/ungrounded statistics', () => {
    const facts = {
      currentScore: '48/2 in 3.4 overs',
      topScorer: { name: 'Virat Kohli', runs: 25, balls: 12 },
    };

    const res = verifyGroundedNumbers(
      'Virat Kohli has scored 87 runs in 39 balls at a strike rate of 223.',
      facts
    );
    assert.equal(res.valid, false);
    assert.ok(res.ungroundedNumbers.includes('87'));
    assert.ok(res.ungroundedNumbers.includes('39'));
  });

  it('formatBallWsMessage produces consistent WS contract with replay flag', () => {
    const sampleBall = {
      seq: 101,
      matchId: 'demo',
      cycle: 5,
      innings: 1,
      over: 2,
      ballInOver: 3,
      overBallLabel: '1.3',
      battingTeam: 'IND',
      bowlingTeam: 'AUS',
      batsman: 'Virat Kohli',
      bowler: 'Pat Cummins',
      runsOffBat: 4,
      extras: 0,
      totalRuns: 4,
      extraType: null,
      isLegal: true,
      isWicket: false,
      wicketType: null,
      dismissedBatter: null,
      commentary: 'Crisp boundary through covers.',
    };

    const msg = formatBallWsMessage(sampleBall, null, true);
    assert.equal(msg.type, 'ball');
    assert.equal(msg.seq, 101);
    assert.equal(msg.replayed, true);
    assert.equal(msg.runs, 4);
    assert.equal(msg.overBallLabel, '1.3');
  });
});