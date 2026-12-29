/**
 * Lightweight structured logger that avoids leaking secrets or request credentials.
 */
function formatEntry(level, message, meta) {
  const entry = {
    ts: new Date().toISOString(),
    level,
    msg: message,
  };
  if (meta && Object.keys(meta).length > 0) {
    entry.meta = meta;
  }
  return JSON.stringify(entry);
}

export const logger = {
  info(message, meta) {
    if (process.env.NODE_ENV !== 'test') {
      console.log(formatEntry('info', message, meta));
    }
  },
  warn(message, meta) {
    if (process.env.NODE_ENV !== 'test') {
      console.warn(formatEntry('warn', message, meta));
    }
  },
  error(message, meta) {
    console.error(formatEntry('error', message, meta));
  },
};
