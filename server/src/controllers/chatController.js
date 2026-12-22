import { Match } from '../models/Match.js';
import { ChatMessage } from '../models/ChatMessage.js';
import { moderateChatMessage } from '../services/moderationService.js';
import { broadcastEventLocal } from '../ws/wsHub.js';

export async function getMatchChat(req, res) {
  const { id: matchId } = req.params;
  const match = await Match.findOne({ matchId }).lean();
  if (!match) {
    return res.status(404).json({ error: 'Match not found' });
  }

  const limit = Math.min(Math.max(Number(req.query.limit) || 50, 1), 100);
  const docs = await ChatMessage.find({ matchId })
    .sort({ createdAt: -1 })
    .limit(limit)
    .lean();

  docs.reverse();

  return res.status(200).json({
    matchId,
    messages: docs.map((m) => ({
      id: m._id.toString(),
      matchId: m.matchId,
      userId: m.userId.toString(),
      userName: m.userName,
      userRole: m.userRole,
      text: m.text,
      createdAt: m.createdAt,
    })),
  });
}

// Required contract: POST /api/matches/:id/chat { text }
// Rate limit: 5 msgs / 10s (429), AI moderation blocks abuse (422)
export async function postMatchChat(req, res) {
  const { id: matchId } = req.params;
  const rawText = req.body?.text;

  const match = await Match.findOne({ matchId }).lean();
  if (!match) {
    return res.status(404).json({ error: 'Match not found' });
  }

  if (typeof rawText !== 'string' || rawText.trim().length === 0) {
    return res.status(400).json({ error: 'text is required and cannot be empty' });
  }

  const text = rawText.trim();
  if (text.length > 500) {
    return res.status(400).json({ error: 'Message cannot exceed 500 characters' });
  }

  // AI moderation check -> HTTP 422 on abuse
  const moderation = await moderateChatMessage(text);
  if (!moderation.allowed) {
    return res.status(422).json({
      error: moderation.reason || 'Message blocked by AI moderation',
      moderated: true,
    });
  }

  const saved = await ChatMessage.create({
    matchId,
    userId: req.user._id,
    userName: req.user.name,
    userRole: req.user.role,
    text,
  });

  const payload = {
    id: saved._id.toString(),
    matchId: saved.matchId,
    userId: saved.userId.toString(),
    userName: saved.userName,
    userRole: saved.userRole,
    text: saved.text,
    createdAt: saved.createdAt,
  };

  // Realtime fan-out to all connected clients in this match room
  broadcastEventLocal(matchId, {
    type: 'chat',
    ...payload,
    message: payload,
  });

  return res.status(201).json({
    message: payload,
  });
}