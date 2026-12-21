import { z } from 'zod';

export const predictionBodySchema = z.object({
  innings: z
    .number({ required_error: 'innings is required', invalid_type_error: 'innings must be an integer' })
    .int('innings must be an integer')
    .min(1, 'innings must be 1 or 2')
    .max(2, 'innings must be 1 or 2'),
  over: z
    .number({ required_error: 'over is required', invalid_type_error: 'over must be an integer' })
    .int('over must be an integer')
    .min(1, 'over must be at least 1')
    .max(50, 'over is out of range'),
  bucket: z.enum(['0-5', '6-10', '11+'], {
    errorMap: () => ({ message: 'bucket must be one of "0-5", "6-10", or "11+"' })
  }),
  // Optional first-party frontend guard to detect stale cycle submissions; never required by external tests.
  expectedCycleNumber: z.number().int().min(1).optional()
});

export const leaderboardQuerySchema = z.object({
  cycle: z.enum(['all', 'current']).optional().default('all')
});

export type PredictionBodyInput = z.infer<typeof predictionBodySchema>;
export type LeaderboardQuery = z.infer<typeof leaderboardQuerySchema>;
