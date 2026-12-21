import { z } from 'zod';
import { normalizeChatText } from '../ai/deterministic-moderation';

export const ASK_MAX_LENGTH = 300;

export const askBodySchema = z.object({
  question: z
    .string({
      required_error: 'Question is required',
      invalid_type_error: 'Question must be a string'
    })
    .transform((raw) => normalizeChatText(raw))
    .refine((val) => val.length >= 2, {
      message: 'Please enter a complete question'
    })
    .refine((val) => val.length <= ASK_MAX_LENGTH, {
      message: `Question must be ${ASK_MAX_LENGTH} characters or fewer`
    })
});

export type AskBodyInput = z.infer<typeof askBodySchema>;
