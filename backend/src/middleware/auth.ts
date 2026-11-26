import type { RequestHandler, Response } from 'express';
import jwt from 'jsonwebtoken';
import { config } from '../config.js';
import { User, type Role, type UserDocument } from '../models/index.js';
import { ApiError, asyncHandler } from '../utils/errors.js';

declare global {
  namespace Express { interface Request { currentUser?: UserDocument } }
}

const sessionSameSite = config.production ? ('none' as const) : ('lax' as const);
const cookieOptions = { httpOnly: true, secure: config.production, sameSite: sessionSameSite, path: '/' };
const jwtOptions = { issuer: 'shinrai-api', audience: 'shinrai-web', algorithms: ['HS256' as const] };

export function setSession(res: Response, user: UserDocument) {
  const token = jwt.sign({ version: user.sessionVersion ?? 0 }, config.jwtSecret, {
    algorithm: 'HS256', subject: user._id.toString(), issuer: jwtOptions.issuer,
    audience: jwtOptions.audience, expiresIn: '8h',
  });
  res.cookie(config.cookieName, token, { ...cookieOptions, maxAge: config.sessionDurationMs });
}

export function clearSession(res: Response) { res.clearCookie(config.cookieName, cookieOptions); }

export const authenticate = asyncHandler(async (req, _res, next) => {
  const raw = req.headers.cookie?.split(';').map(item => item.trim()).find(item => item.startsWith(`${config.cookieName}=`));
  if (!raw) throw new ApiError(401, 'Please sign in to continue.');
  let payload: jwt.JwtPayload;
  try {
    const decoded = jwt.verify(decodeURIComponent(raw.slice(config.cookieName.length + 1)), config.jwtSecret, jwtOptions);
    if (typeof decoded === 'string' || !decoded.sub || !/^[a-f0-9]{24}$/.test(decoded.sub)) throw new Error('Invalid session');
    payload = decoded;
  } catch { throw new ApiError(401, 'Your session has expired. Please sign in again.'); }
  const user = await User.findById(payload.sub).select('+sessionVersion');
  if (!user || !user.active || user.sessionVersion !== payload.version || (!config.demoMode && user.isDemo)) {
    throw new ApiError(401, 'Your session is no longer active. Please sign in again.');
  }
  req.currentUser = user;
  next();
});

export function authorize(...roles: Role[]): RequestHandler {
  return (req, _res, next) => {
    if (!req.currentUser) return next(new ApiError(401, 'Please sign in to continue.'));
    if (!roles.includes(req.currentUser.role as Role)) return next(new ApiError(403, 'This portal is not available for your account role.'));
    next();
  };
}
