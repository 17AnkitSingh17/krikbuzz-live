import { Router } from 'express';
import {
  listMatches,
  getMatchDetails,
  getMatchBalls,
  triggerSimulateBall,
} from '../controllers/matchController.js';
import {
  submitPrediction,
  getLeaderboard,
  getMyPredictions,
} from '../controllers/predictionController.js';
import { getMatchChat, postMatchChat } from '../controllers/chatController.js';
import { handleAskMatch } from '../controllers/askController.js';
import { requireAuth, requireAdmin } from '../middleware/auth.js';
import { chatRateLimit } from '../middleware/chatRateLimit.js';

const router = Router();

router.get('/', listMatches);
router.get('/:id', getMatchDetails);
router.get('/:id/balls', getMatchBalls);
router.post('/:id/simulate', requireAuth, requireAdmin, triggerSimulateBall);

// M4 Predictions & Leaderboard
router.post('/:id/predictions', requireAuth, submitPrediction);
router.get('/:id/predictions/me', requireAuth, getMyPredictions);
router.get('/:id/leaderboard', getLeaderboard);

// M5 Realtime Fan Chat (rate limit + AI moderation)
router.get('/:id/chat', getMatchChat);
router.post('/:id/chat', requireAuth, chatRateLimit, postMatchChat);

// M6 Grounded AI "Ask the match"
router.post('/:id/ask', handleAskMatch);

export default router;