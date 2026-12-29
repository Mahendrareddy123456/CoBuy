import mongoose from 'mongoose';

/**
 * Executes a callback inside a MongoDB multi-document transaction when supported
 * (replica set / Atlas). Falls back cleanly without throwing on test doubles or
 * standalone dev servers that do not support sessions.
 */
export async function runInTransaction(work) {
  if (mongoose.connection.readyState !== 1) {
    return work(null);
  }

  let session = null;
  try {
    session = await mongoose.startSession();
    let result;
    await session.withTransaction(async () => {
      result = await work(session);
    });
    return result;
  } catch (err) {
    const unsupported =
      err?.code === 20 ||
      /Transaction numbers are only allowed on a replica set/i.test(err?.message || '');
    if (unsupported) {
      return work(null);
    }
    throw err;
  } finally {
    if (session) {
      await session.endSession().catch(() => {});
    }
  }
}

export function withSession(query, session) {
  if (session && typeof query?.session === 'function') {
    return query.session(session);
  }
  return query;
}
