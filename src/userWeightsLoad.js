'use strict';

const path = require('path');
const fs = require('fs');

const DEFAULT_RELATIVE = path.join(__dirname, '..', 'userWeights.js');

/**
 * Last @handle in an admin note (e.g. "... — @OxBreadguy") when displayAs is omitted.
 * Telegram usernames: letter-first, 5–32 of [A-Za-z0-9_].
 */
function inferAdminDisplayFromNote(note) {
  if (!note || typeof note !== 'string') return undefined;
  const re = /@([a-zA-Z][a-zA-Z0-9_]{4,31})\b/g;
  let last;
  let m;
  while ((m = re.exec(note)) !== null) last = m[1];
  return last ? `@${last}` : undefined;
}

/**
 * @param {string} senderKey
 * @param {Record<string, { role: string, weight: number, note?: string, displayAs?: string }>} userWeights
 * @returns {{ role: string, weight: number, displayAs?: string }}
 */
function getUserStamp(senderKey, userWeights) {
  const key = String(senderKey ?? '').trim();
  if (!key || !userWeights || typeof userWeights !== 'object') {
    return { role: 'regular', weight: 1 };
  }
  const row = userWeights[key];
  if (!row || typeof row !== 'object') {
    return { role: 'regular', weight: 1 };
  }
  const w = Number(row.weight);
  const weight =
    Number.isFinite(w) ? Math.min(3, Math.max(1, Math.round(w))) : 1;
  const role =
    typeof row.role === 'string' && row.role.trim()
      ? row.role.trim()
      : 'regular';
  let displayAs;
  if (typeof row.displayAs === 'string' && row.displayAs.trim()) {
    displayAs = row.displayAs
      .trim()
      .replace(/[\r\n:]+/g, ' ')
      .replace(/\s+/g, ' ')
      .slice(0, 80);
  }
  if (/^admin$/i.test(role)) {
    const fromNote =
      typeof row.note === 'string' ? inferAdminDisplayFromNote(row.note) : undefined;
    const explicitAt =
      displayAs &&
      /^@[a-zA-Z][a-zA-Z0-9_]{4,31}$/.test(displayAs.replace(/\s/g, ''));
    if (!explicitAt && fromNote) displayAs = fromNote.slice(0, 80);
  }
  const out = { role, weight };
  if (displayAs) out.displayAs = displayAs;
  return out;
}

/**
 * Validate and normalize a raw weights map from require().
 * @param {unknown} raw
 * @returns {Record<string, { role: string, weight: number, note?: string, displayAs?: string }>}
 */
function validateUserWeights(raw) {
  if (raw == null || typeof raw !== 'object' || Array.isArray(raw)) {
    console.warn('[mega-digest] userWeights: invalid export; using empty map');
    return {};
  }
  const out = {};
  for (const [k, v] of Object.entries(raw)) {
    if (typeof k !== 'string' || !k.trim()) continue;
    if (v == null || typeof v !== 'object') {
      console.warn(`[mega-digest] userWeights: skip invalid entry "${k}"`);
      continue;
    }
    const weightRaw = Number(v.weight);
    const weight = Number.isFinite(weightRaw)
      ? Math.min(3, Math.max(1, Math.round(weightRaw)))
      : 1;
    const role =
      typeof v.role === 'string' && v.role.trim()
        ? v.role.trim()
        : 'regular';
    const note =
      typeof v.note === 'string' && v.note.trim() ? v.note.trim() : undefined;
    let displayAs;
    if (typeof v.displayAs === 'string' && v.displayAs.trim()) {
      displayAs = v.displayAs
        .trim()
        .replace(/[\r\n:]+/g, ' ')
        .replace(/\s+/g, ' ')
        .slice(0, 80);
    }
    const base = { role, weight };
    if (note !== undefined) base.note = note;
    if (displayAs) base.displayAs = displayAs;
    out[k.trim()] = base;
  }
  return out;
}

/**
 * Load weights module from disk (clears require cache for custom paths).
 * @param {string | null | undefined} resolvedPath absolute path to userWeights.js
 */
function loadUserWeights(resolvedPath) {
  const usePath =
    resolvedPath && fs.existsSync(resolvedPath)
      ? resolvedPath
      : DEFAULT_RELATIVE;
  if (!fs.existsSync(usePath)) {
    console.warn(`[mega-digest] userWeights file missing: ${usePath}; using {}`);
    return {};
  }
  try {
    delete require.cache[require.resolve(usePath)];
  } catch {
    /* ignore */
  }
  let raw;
  try {
    raw = require(usePath);
  } catch (e) {
    console.error('[mega-digest] userWeights failed to load:', e.message);
    throw e;
  }
  return validateUserWeights(raw);
}

module.exports = {
  getUserStamp,
  validateUserWeights,
  loadUserWeights,
  DEFAULT_WEIGHTS_PATH: DEFAULT_RELATIVE,
};
