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
import { requireAuth, requireAdmin } from '../middleware/auth.js';

const router = Router();

router.get('/', listMatches);
router.get('/:id', getMatchDetails);
router.get('/:id/balls', getMatchBalls);
router.post('/:id/simulate', requireAuth, requireAdmin, triggerSimulateBall);

// M4 Predictions & Leaderboard
router.post('/:id/predictions', requireAuth, submitPrediction);
router.get('/:id/predictions/me', requireAuth, getMyPredictions);
router.get('/:id/leaderboard', getLeaderboard);

export default router;