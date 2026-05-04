'use strict';

const { TelegramClient, Api } = require('telegram');
const { getPeerId } = require('telegram/Utils');
const { loadStringSession, persistSession } = require('./session.js');

function sumReactionCounts(reactions) {
  if (!reactions || !reactions.results) return 0;
  let n = 0;
  for (const r of reactions.results) {
    n += Number(r.count || 0);
  }
  return n;
}

function replyToMsgId(msg) {
  const rt = msg.replyTo;
  if (!rt) return null;
  const id = rt.replyToMsgId;
  if (id === undefined || id === null) return null;
  return Number(id);
}

/**
 * Telegram link-preview metadata (X/Telegram articles, etc.) when the client has fetched it.
 * @returns {undefined | { url?: string, siteName?: string, title?: string, description?: string, author?: string, pending?: boolean }}
 */
function extractLinkPreview(msg) {
  try {
    const media = msg.media;
    if (!media || media.className !== 'MessageMediaWebPage') return undefined;
    const wp = media.webpage;
    if (!wp) return undefined;
    if (wp.className === 'WebPageEmpty') return undefined;
    if (wp.className === 'WebPagePending') {
      const u = wp.url ? String(wp.url) : '';
      return u ? { url: u, pending: true } : undefined;
    }
    if (wp.className !== 'WebPage') return undefined;
    const out = {};
    if (wp.url) out.url = String(wp.url);
    if (wp.displayUrl) out.displayUrl = String(wp.displayUrl);
    if (wp.siteName) out.siteName = String(wp.siteName).trim();
    if (wp.title) out.title = String(wp.title).trim();
    if (wp.description) {
      out.description = String(wp.description)
        .replace(/\s+/g, ' ')
        .trim()
        .slice(0, 600);
    }
    if (wp.author) out.author = String(wp.author).trim();
    return Object.keys(out).length ? out : undefined;
  } catch {
    return undefined;
  }
}

function normalizeRawMessage(msg) {
  if (!msg || msg.id == null) return null;
  if (msg.action) return null;

  let text = typeof msg.message === 'string' ? msg.message.trim() : '';
  const linkPreview = extractLinkPreview(msg);

  if (!text) {
    if (linkPreview?.title) text = linkPreview.title;
    else if (linkPreview?.url) text = linkPreview.url;
    else return null;
  }

  const senderKey = msg.senderId != null ? msg.senderId.toString() : 'unknown';
  const reactions = sumReactionCounts(msg.reactions);
  const threadReplies = msg.replies?.replies != null ? Number(msg.replies.replies) : 0;

  const row = {
    id: Number(msg.id),
    date: Number(msg.date),
    text,
    senderKey,
    replyToMsgId: replyToMsgId(msg),
    reactionCount: reactions,
    threadReplyCount: threadReplies,
    forwarded: Boolean(msg.fwdFrom),
  };
  if (linkPreview) row.linkPreview = linkPreview;
  return row;
}

async function connectTelegram(config) {
  const session = loadStringSession(config.sessionFile);
  const client = new TelegramClient(session, config.apiId, config.apiHash, {
    connectionRetries: 5,
  });

  await client.connect();

  if (!(await client.checkAuthorization())) {
    throw new Error(
      'Telegram session not authorized. Use an existing session.json / SESSION_ID from riddlebot, or log in once interactively with GramJS.',
    );
  }

  persistSession(client, config.sessionFile);
  return client;
}

/** Accept `-2254209122`, `-1002254209122`, etc. for the same megagroup/channel peer. */
function expandConfiguredChatIdVariants(configured) {
  const s = String(configured).trim();
  const v = new Set([s]);
  const m100 = /^-100(\d+)$/.exec(s);
  if (m100) v.add(`-${m100[1]}`);
  const mNeg = /^-(\d+)$/.exec(s);
  if (mNeg && !s.startsWith('-100')) {
    v.add(`-100${mNeg[1]}`);
  }
  return v;
}

/**
 * Ensure DIGEST_CHAT_ID refers to the chat Telegram resolves — avoids silently digesting the wrong group.
 */
async function resolveDigestEntity(client, digestChatId) {
  const configured = String(digestChatId).trim();
  const entity = await client.getEntity(configured);
  const canonicalPeer = getPeerId(entity);
  const variants = expandConfiguredChatIdVariants(configured);
  if (!variants.has(canonicalPeer)) {
    throw new Error(
      `Digest chat guard: DIGEST_CHAT_ID=${configured} resolves to Telegram peer ${canonicalPeer}. ` +
        `That does not match the configured id (accepted aliases: ${[...variants].join(', ')}). ` +
        `Megagroups/channels normally use ${canonicalPeer} — set DIGEST_CHAT_ID to that value.`,
    );
  }
  return entity;
}

/**
 * Telegram admins / creators for `DIGEST_CHAT_ID` (supergroup/channel).
 * @param {{ skipBots?: boolean }} [opts]
 * @returns {Promise<Array<{ userId: string, username: string | null, displayName: string | null, bot: boolean }>>}
 */
async function fetchDigestChatAdmins(client, digestChatId, opts = {}) {
  const skipBots = opts.skipBots !== false;
  const entity = await resolveDigestEntity(client, digestChatId);
  const admins = [];
  for await (const user of client.iterParticipants(entity, {
    filter: Api.ChannelParticipantsAdmins,
  })) {
    if (skipBots && user.bot) continue;
    const userId = user.id != null ? String(user.id) : null;
    if (!userId) continue;
    const displayName = [user.firstName, user.lastName]
      .filter(Boolean)
      .join(' ')
      .trim();
    admins.push({
      userId,
      username: user.username || null,
      displayName: displayName || null,
      bot: Boolean(user.bot),
    });
  }
  admins.sort((a, b) =>
    a.userId.length !== b.userId.length
      ? a.userId.length - b.userId.length
      : a.userId.localeCompare(b.userId, undefined, { numeric: true }),
  );
  return admins;
}

/**
 * Messages with msg.date ≥ now − hours. Walks newest-first until cutoff or `fetchCap` iterations.
 * Ignores SQLite cursor (use for ad-hoc reruns).
 */
async function fetchMessagesSinceHours(client, digestChatId, hours, fetchCap) {
  const entity = await resolveDigestEntity(client, digestChatId);
  const cutoffUnix = Math.floor(Date.now() / 1000) - Math.ceil(hours * 3600);
  const batch = [];

  for await (const msg of client.iterMessages(entity, { limit: fetchCap })) {
    const row = normalizeRawMessage(msg);
    if (!row) continue;
    if (row.date < cutoffUnix) break;
    batch.push(row);
  }

  batch.sort((a, b) => a.id - b.id);
  return { entity, messages: batch };
}

async function fetchNewMessages(client, digestChatId, lastMessageId, limit) {
  const entity = await resolveDigestEntity(client, digestChatId);
  const batch = [];

  for await (const msg of client.iterMessages(entity, {
    minId: lastMessageId,
    limit,
  })) {
    const row = normalizeRawMessage(msg);
    if (row) batch.push(row);
  }

  batch.sort((a, b) => a.id - b.id);
  return { entity, messages: batch };
}

function splitTelegramChunks(text, maxLen) {
  if (text.length <= maxLen) return [text];
  const parts = [];
  let rest = text;
  while (rest.length > 0) {
    if (rest.length <= maxLen) {
      parts.push(rest);
      break;
    }
    let slice = rest.slice(0, maxLen);
    const breakAt = Math.max(
      slice.lastIndexOf('\n\n'),
      slice.lastIndexOf('\n'),
      slice.lastIndexOf(' '),
    );
    if (breakAt > maxLen * 0.6) {
      slice = rest.slice(0, breakAt);
    }
    parts.push(slice.trimEnd());
    rest = rest.slice(slice.length).trimStart();
  }
  return parts;
}

/** Greedy-pack atomic sections (each string stays intact); joins with \\n\\n between sections in each chunk. */
function packAtomicTelegramChunks(sections, maxLen) {
  const chunks = [];
  let buf = '';
  for (const s of sections) {
    const sep = buf ? '\n\n' : '';
    if (s.length > maxLen) {
      if (buf) {
        chunks.push(buf);
        buf = '';
      }
      chunks.push(s);
      continue;
    }
    if (buf.length + sep.length + s.length <= maxLen) {
      buf += sep + s;
    } else {
      if (buf) chunks.push(buf);
      buf = s;
    }
  }
  if (buf) chunks.push(buf);
  return chunks;
}

/**
 * @param {string | string[]} content Plain string, or atomic sections (kept whole when chunking).
 * @param {{ parseMode?: string }} [opts]
 */
async function sendTextChunks(client, target, content, opts = {}) {
  const maxLen = 4096;
  const parseMode = opts.parseMode;
  const chunks = Array.isArray(content)
    ? packAtomicTelegramChunks(content, maxLen)
    : splitTelegramChunks(content, maxLen);
  for (const chunk of chunks) {
    await client.sendMessage(target, { message: chunk, parseMode });
  }
}

module.exports = {
  connectTelegram,
  fetchDigestChatAdmins,
  fetchNewMessages,
  fetchMessagesSinceHours,
  sendTextChunks,
  splitTelegramChunks,
  packAtomicTelegramChunks,
  normalizeRawMessage,
  extractLinkPreview,
  resolveDigestEntity,
  expandConfiguredChatIdVariants,
};
