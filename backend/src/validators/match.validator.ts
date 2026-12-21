import { z } from 'zod';

export const matchIdParamsSchema = z.object({
  id: z
    .string()
    .trim()
    .min(1, 'Match ID is required')
    .max(64, 'Match ID is too long')
    .regex(/^[a-zA-Z0-9_-]+$/, 'Match ID contains invalid characters')
});

export const ballsQuerySchema = z.object({
  since: z
    .string()
    .optional()
    .default('0')
    .transform((raw, ctx) => {
      const trimmed = raw.trim();
      if (!/^\d+$/.test(trimmed)) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          message: 'Query parameter "since" must be a non-negative integer'
        });
        return z.NEVER;
      }
      const num = Number(trimmed);
      if (!Number.isSafeInteger(num) || num < 0) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          message: 'Query parameter "since" must be a valid non-negative integer'
        });
        return z.NEVER;
      }
      return num;
    })
});

export type MatchIdParams = z.infer<typeof matchIdParamsSchema>;
export type BallsQuery = z.infer<typeof ballsQuerySchema>;
