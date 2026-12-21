import type { Request, Response } from 'express';

export function getHealth(_req: Request, res: Response): void {
  // Exact mandated API contract: HTTP 200 {"status":"ok"}
  res.status(200).json({ status: 'ok' });
}
