const createRateLimiter = ({ windowMs, max, message, keyGenerator }) => {
  const hits = new Map();

  return (req, res, next) => {
    const key = keyGenerator
      ? keyGenerator(req)
      : req.ip || req.connection?.remoteAddress || 'unknown';
    const now = Date.now();

    if (hits.size > 1000) {
      for (const [k, v] of hits.entries()) {
        if (now > v.resetAt) hits.delete(k);
      }
    }

    const entry = hits.get(key);

    if (!entry || now > entry.resetAt) {
      hits.set(key, { count: 1, resetAt: now + windowMs });
      return next();
    }

    if (entry.count >= max) {
      const retryAfterSec = Math.ceil((entry.resetAt - now) / 1000);
      res.setHeader('Retry-After', String(retryAfterSec));
      return res.status(429).json({ message });
    }

    entry.count += 1;
    return next();
  };
};

module.exports = { createRateLimiter };
