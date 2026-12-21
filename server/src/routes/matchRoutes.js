import { Router } from 'express';
import {
  listMatches,
  getMatchDetails,
  getMatchBalls,
  triggerSimulateBall,
} from '../controllers/matchController.js';
import { requireAuth, requireAdmin } from '../middleware/auth.js';

const router = Router();

router.get('/', listMatches);
router.get('/:id', getMatchDetails);
router.get('/:id/balls', getMatchBalls);
router.post('/:id/simulate', requireAuth, requireAdmin, triggerSimulateBall);

export default router;