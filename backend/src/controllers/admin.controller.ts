import type { Request, Response } from 'express';

export function getAdminStatus(req: Request, res: Response): void {
  res.status(200).json({
    status: 'authorized',
    phase: 1,
    simulationEngine: 'planned_phase_2',
    actor: req.user
      ? {
          id: req.user.id,
          email: req.user.email,
          name: req.user.name,
          role: req.user.role
        }
      : null
  });
}
