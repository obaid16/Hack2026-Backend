import { Counter } from '../models/Counter.js';

/**
 * Generates an atomic, company-scoped sequential business number such as ENQ-2026-00001.
 *
 * @param {{ companyId: string, prefix: string, session?: import('mongoose').ClientSession | null }} params
 * @returns {Promise<string>}
 */
export async function generateBusinessNumber({ companyId, prefix, session = null }) {
  const year = new Date().getUTCFullYear();
  const sequenceKey = `${prefix}_${year}`;

  const options = {
    new: true,
    upsert: true,
    setDefaultsOnInsert: true
  };
  if (session) {
    options.session = session;
  }

  const counter = await Counter.findOneAndUpdate(
    { companyId, sequenceKey },
    { $inc: { seq: 1 } },
    options
  ).exec();

  const padded = String(counter.seq).padStart(5, '0');
  return `${prefix}-${year}-${padded}`;
}
