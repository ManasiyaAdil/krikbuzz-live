import { Router } from 'express';
import { z } from 'zod';
import { validate } from '../middleware/validate.middleware';
import type { PushNotificationService } from '../services/push.service';

const subscribeSchema = z.object({
  subscription: z.object({
    endpoint: z.string().url().max(1500),
    keys: z.object({
      p256dh: z.string().min(10).max(300),
      auth: z.string().min(6).max(150)
    })
  }),
  matchId: z.string().min(1).max(64).optional().default('demo')
});

const unsubscribeSchema = z.object({
  endpoint: z.string().url().max(1500)
});

export function createPushRouter(pushService: PushNotificationService | null): Router {
  const router = Router();

  router.get('/vapid-public-key', (_req, res) => {
    const publicKey = pushService?.getPublicKey() ?? null;
    res.status(200).json({
      enabled: Boolean(publicKey),
      publicKey
    });
  });

  router.post('/subscribe', validate({ body: subscribeSchema }), async (req, res, next) => {
    try {
      if (!pushService) {
        res.status(503).json({ error: 'Push notifications unavailable', code: 'PUSH_UNAVAILABLE' });
        return;
      }
      const { subscription, matchId } = req.body as z.infer<typeof subscribeSchema>;
      const saved = await pushService.subscribe({
        endpoint: subscription.endpoint,
        keys: subscription.keys,
        matchId,
        userId: req.user?.id ?? null,
        userAgent: req.headers['user-agent'] ?? null
      });
      res.status(201).json({ subscribed: true, id: saved.id, matchId: saved.matchId });
    } catch (error) {
      next(error);
    }
  });

  router.delete('/unsubscribe', validate({ body: unsubscribeSchema }), async (req, res, next) => {
    try {
      if (!pushService) {
        res.status(200).json({ unsubscribed: false });
        return;
      }
      const { endpoint } = req.body as z.infer<typeof unsubscribeSchema>;
      const removed = await pushService.unsubscribeByEndpoint(endpoint);
      res.status(200).json({ unsubscribed: removed });
    } catch (error) {
      next(error);
    }
  });

  return router;
}
