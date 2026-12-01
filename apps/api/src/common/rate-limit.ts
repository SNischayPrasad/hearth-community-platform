import rateLimit from 'express-rate-limit';

/** Global limiter: 120 requests / minute / IP (override with RATE_LIMIT_MAX). */
export const apiLimiter = rateLimit({
  windowMs: 60_000,
  max: Number(process.env.RATE_LIMIT_MAX ?? 120),
  standardHeaders: 'draft-7',
  legacyHeaders: false,
  message: { statusCode: 429, message: 'Too many requests, slow down.' },
});

/** Stricter limiter for credential endpoints: 20 attempts / 15 minutes / IP. */
export const authLimiter = rateLimit({
  windowMs: 15 * 60_000,
  max: Number(process.env.AUTH_RATE_LIMIT_MAX ?? 20),
  standardHeaders: 'draft-7',
  legacyHeaders: false,
  message: { statusCode: 429, message: 'Too many auth attempts, try again later.' },
});
