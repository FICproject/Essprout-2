import type { Request, Response, NextFunction } from 'express';
import { ZodError } from 'zod';

export class HttpError extends Error {
  statusCode: number;
  constructor(statusCode: number, message: string) {
    super(message);
    this.statusCode = statusCode;
  }
}

export function errorHandler(err: unknown, _req: Request, res: Response, _next: NextFunction): void {
  if (err instanceof ZodError) {
    res.status(400).json({
      success: false,
      message: 'Validation failed',
      errors: err.flatten().fieldErrors,
    });
    return;
  }

  if (err instanceof HttpError) {
    res.status(err.statusCode).json({
      success: false,
      message: err.message,
    });
    return;
  }

  // Handle MongoDB duplicate key error cleanly without exposing DB internals
  if (typeof err === 'object' && err !== null && 'code' in err && (err as { code?: number }).code === 11000) {
    res.status(409).json({
      success: false,
      message: 'A record with these details already exists',
    });
    return;
  }

  // Handle offline MongoDB errors gracefully
  if (
    err instanceof Error &&
    (err.name === 'MongooseError' ||
      err.name === 'MongoNetworkError' ||
      err.name === 'MongoServerSelectionError' ||
      err.message.includes('buffering timed out'))
  ) {
    console.warn('[AI Studio] Database offline — returning mock empty response');
    if (_req.method === 'GET') {
      res.json(_req.path.endsWith('s') || _req.path.endsWith('s/') ? [] : {});
      return;
    }
    res.status(503).json({ error: 'Service temporarily unavailable (database offline)' });
    return;
  }

  const message = err instanceof Error ? err.message : 'Internal server error';
  res.status(500).json({ success: false, message });
}
