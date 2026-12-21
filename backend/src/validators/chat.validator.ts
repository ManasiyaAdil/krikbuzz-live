import { z } from 'zod';
import { normalizeChatText } from '../ai/deterministic-moderation';

export const CHAT_MAX_LENGTH = 500;

export const chatBodySchema = z.object({
  text: z
    .string({
      required_error: 'Message text is required',
      invalid_type_error: 'Message text must be a string'
    })
    .transform((raw) => normalizeChatText(raw))
    .refine((val) => val.length >= 1, {
      message: 'Message cannot be empty or whitespace only'
    })
    .refine((val) => val.length <= CHAT_MAX_LENGTH, {
      message: `Message must be ${CHAT_MAX_LENGTH} characters or fewer`
    })
});

export const chatHistoryQuerySchema = z.object({
  limit: z.coerce.number().int().min(1).max(100).optional().default(50),
  before: z
    .string()
    .optional()
    .transform((val) => (val && val.trim().length > 0 ? val.trim() : undefined))
});

export type ChatBodyInput = z.infer<typeof chatBodySchema>;
export type ChatHistoryQuery = z.infer<typeof chatHistoryQuerySchema>;
