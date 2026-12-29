/**
 * Recursively strips MongoDB operator keys (starting with "$" or containing ".")
 * from objects in place to mitigate NoSQL injection.
 */
function stripDangerousKeys(value) {
  if (!value || typeof value !== 'object') {
    return;
  }
  if (Array.isArray(value)) {
    value.forEach(stripDangerousKeys);
    return;
  }
  for (const key of Object.keys(value)) {
    if (
      key.startsWith('$') ||
      key.includes('.') ||
      key === '__proto__' ||
      key === 'constructor' ||
      key === 'prototype'
    ) {
      delete value[key];
      continue;
    }
    stripDangerousKeys(value[key]);
  }
}

export function sanitizeRequest(req, _res, next) {
  if (req.body) stripDangerousKeys(req.body);
  if (req.params) stripDangerousKeys(req.params);
  if (req.query) stripDangerousKeys(req.query);
  next();
}
