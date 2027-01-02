import mongoose from 'mongoose';
import { z } from 'zod';
import { PARTICIPANT_STATUSES, POOL_STATUSES } from '@cobuy/shared';
import { Pool, PoolMessage, PoolParticipant } from '../../models/index.js';
import { ApiError } from '../../utils/ApiError.js';
import { asyncHandler } from '../../utils/asyncHandler.js';
import { emitToPoolChat, SOCKET_EVENTS } from '../../sockets/index.js';

const sendMessageSchema = z.object({
  text: z.string().trim().min(1, 'Message cannot be empty').max(1000, 'Message cannot exceed 1000 characters'),
});

async function assertPoolChatAccess(poolId, userId) {
  if (!mongoose.isValidObjectId(poolId)) {
    throw ApiError.badRequest('Invalid pool id', null, 'INVALID_ID');
  }

  const pool = await Pool.findById(poolId).select('_id creatorId status title').lean();
  if (!pool) {
    throw ApiError.notFound('Pool not found', 'POOL_NOT_FOUND');
  }

  const isCreator = String(pool.creatorId) === String(userId);
  const participant = await PoolParticipant.findOne({
    poolId: pool._id,
    userId,
  })
    .select('_id status')
    .lean();

  const isActiveParticipant =
    participant && participant.status !== PARTICIPANT_STATUSES.CANCELLED;

  if (!isCreator && !isActiveParticipant) {
    throw ApiError.forbidden(
      'Pool chat is private to active participants sharing this split',
      'CHAT_FORBIDDEN'
    );
  }

  return pool;
}

export const listPoolMessages = asyncHandler(async (req, res) => {
  const pool = await assertPoolChatAccess(req.params.id, req.user._id);

  const messages = await PoolMessage.find({ poolId: pool._id })
    .sort({ createdAt: 1 })
    .limit(100)
    .lean();

  res.status(200).json({
    success: true,
    data: { messages },
  });
});

export const sendPoolMessage = asyncHandler(async (req, res) => {
  const pool = await assertPoolChatAccess(req.params.id, req.user._id);

  if ([POOL_STATUSES.CANCELLED, POOL_STATUSES.COMPLETED].includes(pool.status)) {
    throw ApiError.conflict(`Cannot send messages in a ${pool.status} pool`, 'CHAT_CLOSED');
  }

  const parsed = sendMessageSchema.safeParse(req.body);
  if (!parsed.success) {
    throw ApiError.badRequest(
      'Validation failed',
      parsed.error.issues.map((i) => ({ path: i.path.join('.'), message: i.message })),
      'VALIDATION_ERROR'
    );
  }

  const created = await PoolMessage.create({
    poolId: pool._id,
    senderId: req.user._id,
    senderName: req.user.name || 'Participant',
    text: parsed.data.text,
  });

  const message = {
    _id: String(created._id),
    poolId: String(created.poolId),
    senderId: String(created.senderId),
    senderName: created.senderName,
    text: created.text,
    createdAt: created.createdAt || new Date(),
  };

  emitToPoolChat(String(pool._id), SOCKET_EVENTS.CHAT_MESSAGE, message);

  res.status(201).json({
    success: true,
    data: { message },
  });
});
