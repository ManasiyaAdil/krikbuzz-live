import { Router, type RequestHandler } from 'express';
import { getAdminStatus } from '../controllers/admin.controller';
import { requireRole } from '../middleware/auth.middleware';

export function createAdminRouter(authenticate: RequestHandler): Router {
  const router = Router();
  // Admin-only verification endpoint for Phase 1 RBAC checks.
  router.get('/status', authenticate, requireRole('admin'), getAdminStatus);
  return router;
}
