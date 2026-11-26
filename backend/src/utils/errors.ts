import type { NextFunction, Request, RequestHandler, Response } from 'express';
import { ZodError } from 'zod';

export class ApiError extends Error {
  constructor(public status: number, message: string) { super(message); }
}

export function asyncHandler(handler: (req: Request, res: Response, next: NextFunction) => Promise<unknown>): RequestHandler {
  return (req, res, next) => { Promise.resolve(handler(req, res, next)).catch(next); };
}

export function errorHandler(error: unknown, _req: Request, res: Response, _next: NextFunction) {
  if (res.headersSent) { _next(error); return; }
  if (error instanceof ZodError) {
    res.status(400).json({ message: 'Please check your input.', errors: error.issues.map(issue => ({ field: issue.path.join('.'), message: issue.message })) });
    return;
  }
  if (error instanceof ApiError) { res.status(error.status).json({ message: error.message }); return; }
  if ((error as { code?: number })?.code === 11000) {
    res.status(409).json({ message: 'An account with this email already exists.' }); return;
  }
  const bodyError = error as { type?: string };
  if (bodyError?.type === 'entity.too.large') { res.status(413).json({ message: 'The request is too large.' }); return; }
  if (bodyError?.type === 'entity.parse.failed') { res.status(400).json({ message: 'Invalid JSON body.' }); return; }
  console.error('API error:', error instanceof Error ? error.message : 'Unknown error');
  res.status(500).json({ message: 'Something went wrong. Please try again.' });
}
