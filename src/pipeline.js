'use strict';

const { getUserStamp } = require('./userWeightsLoad.js');
const { assignTopicClusters } = require('./topicClusters.js');

const SHORT_DENY = new Set([
  'gm',
  'gn',
  'lol',
  'ok',
  'same',
  'yes',
  'no',
  'nice',
  'cool',
  'thanks',
  'thank you',
  'lfg',
  'wagmi',
  'facts',
  'true',
  'this',
  '👍',
  '🚀',
]);

const KEYWORDS = [
  'fud',
  'scam',
  'rug',
  'worried',
  'concern',
  'delay',
  'bearish',
  'bullish',
  'debate',
  'wrong',
  'actually',
  'however',
  'problem',
  'issue',
  'risk',
  'centralized',
  'dump',
  'pump',
  'tge',
  'token',
  'mainnet',
  'megaeth',
  'sequencer',
  'validator',
  'chain',
  'eth',
  'solana',
  'vc',
  'foundation',
  'kpi',
  'vest',
  'launch',
];

/** Boost packing priority for mechanism / thesis-heavy crypto discourse (caps apply). */
const ALPHA_SIGNAL_KEYWORDS = [
  'mechanism',
  'incentive',
  'tokenomics',
  'unlock',
  'vesting',
  'emissions',
  'dilution',
  'fdv',
  'tvl',
  'liquidity',
  'bridge',
  'upgrade',
  'audit',
  'exploit',
  'hack',
  'proposal',
  'governance',
  'censorship',
  'smart contract',
  'counterpoint',
  'pushback',
  'thesis',
  'haircut',
  'fee structure',
];

/** Bonus per weight step above 1 (weight 2 → +6, weight 3 → +12). */
const WEIGHT_SCORE_BONUS = 6;

function normalizeForDedupe(text) {
  return text
    .toLowerCase()
    .replace(/\s+/g, ' ')
    .replace(/https?:\/\/\S+/g, '<url>')
    .trim();
}

/** Drop lines that carry almost no textual signal for an LLM (URLs-only, emoji walls, etc.). */
function isLowSignalBody(t) {
  const s = t.trim();
  if (s.length < 2) return true;
  if (/^https?:\/\/\S+$/i.test(s)) return true;
  if (/^(.)\1{14,}$/.test(s)) return true;
  const letters = (s.match(/\p{L}/gu) || []).length;
  const digits = (s.match(/\d/g) || []).length;
  if (s.length <= 36) return letters < 1 && digits < 2;
  if (letters < 10 && digits < 3 && s.length > 48) return true;
  return false;
}

function passesFilters(m) {
  const t = m.text.trim();
  const low = t.toLowerCase();
  const w = m._weight ?? 1;

  if (t.length < 2) return false;

  if (w >= 3) {
    return true;
  }

  if (isLowSignalBody(t)) return false;

  const shortOk =
    m.replyToMsgId != null ||
    m.reactionCount > 0 ||
    m.threadReplyCount > 0 ||
    t.length >= 24;

  if (t.length < 15 && !shortOk) return false;

  if (SHORT_DENY.has(low) && !m.replyToMsgId && m.reactionCount === 0) {
    return false;
  }

  return true;
}

function scoreMessage(m) {
  let s = 0;
  const w = m._weight ?? 1;
  s += Math.max(0, w - 1) * WEIGHT_SCORE_BONUS;

  s += Math.min(m.reactionCount, 12) * 3;
  s += Math.min(m.threadReplyCount, 20) * 2;
  if (m.replyToMsgId != null) s += 5;
  if (m.text.length > 200) s += 4;
  else if (m.text.length > 120) s += 3;
  else if (m.text.length > 60) s += 1;

  const low = m.text.toLowerCase();
  for (const kw of KEYWORDS) {
    if (low.includes(kw)) s += 2;
  }

  let alphaHits = 0;
  for (const kw of ALPHA_SIGNAL_KEYWORDS) {
    if (low.includes(kw)) alphaHits += 1;
  }
  s += Math.min(alphaHits * 2, 12);

  if (/\?/.test(m.text)) s += 1;
  if (m.forwarded) s -= 1;

  const stripped = m.text.trim().toLowerCase();
  if (SHORT_DENY.has(stripped)) s -= 8;

  return s;
}

function dedupeMessages(messages) {
  const counts = new Map();
  for (const m of messages) {
    const key = normalizeForDedupe(m.text);
    if (!key) continue;
    counts.set(key, (counts.get(key) || 0) + 1);
  }

  const seen = new Set();
  const out = [];
  for (const m of messages) {
    const w = m._weight ?? 1;
    if (w >= 3) {
      out.push({ ...m });
      continue;
    }

    const key = normalizeForDedupe(m.text);
    const dupCount = counts.get(key) || 1;
    if (dupCount >= 4 && !m.replyToMsgId && m.reactionCount === 0) {
      continue;
    }
    if (seen.has(key) && m.reactionCount === 0 && !m.replyToMsgId) {
      continue;
    }
    seen.add(key);
    out.push({ ...m, copypastaApprox: dupCount > 1 ? dupCount : undefined });
  }
  return out;
}

/** Walk reply chains upward from each seed, capped per-branch (avoids huge ancestor floods). */
function collectAncestorIdsBounded(seedMsgIds, byId, maxDepth) {
  const acc = new Set();
  const depthCap = Math.max(0, Number(maxDepth) || 0);
  for (const sid of seedMsgIds) {
    let cur = sid;
    let depth = 0;
    while (depth < depthCap) {
      const m = byId.get(cur);
      if (!m?.replyToMsgId) break;
      const p = m.replyToMsgId;
      if (!byId.has(p)) break;
      acc.add(p);
      cur = p;
      depth++;
    }
  }
  return acc;
}

/** Reply-chain walk restricted to ids inside the cluster (topic-card packs). */
function collectAncestorIdsBoundedCluster(seedMsgIds, byId, maxDepth, allowedIds) {
  const acc = new Set();
  const depthCap = Math.max(0, Number(maxDepth) || 0);
  for (const sid of seedMsgIds) {
    let cur = sid;
    let depth = 0;
    while (depth < depthCap) {
      const m = byId.get(cur);
      if (!m?.replyToMsgId) break;
      const p = m.replyToMsgId;
      if (!allowedIds.has(p) || !byId.has(p)) break;
      acc.add(p);
      cur = p;
      depth++;
    }
  }
  return acc;
}

/** Reply-connected components within packedIdsSet (edges = replyTo when parent id is also packed). */
function buildReplyComponents(packedIdsSet, byId) {
  const ids = [...packedIdsSet].filter((id) => byId.has(id));
  if (ids.length === 0) return [];
  const idToIdx = new Map(ids.map((id, i) => [id, i]));
  const parent = ids.map((_, i) => i);
  function find(a) {
    if (parent[a] !== a) parent[a] = find(parent[a]);
    return parent[a];
  }
  function union(ai, bi) {
    const ra = find(ai);
    const rb = find(bi);
    if (ra !== rb) parent[rb] = ra;
  }
  for (const id of ids) {
    const m = byId.get(id);
    const rt = m?.replyToMsgId;
    if (rt != null && idToIdx.has(rt)) union(idToIdx.get(id), idToIdx.get(rt));
  }
  const buckets = new Map();
  for (let i = 0; i < ids.length; i++) {
    const r = find(i);
    if (!buckets.has(r)) buckets.set(r, []);
    buckets.get(r).push(byId.get(ids[i]));
  }
  return [...buckets.values()];
}

/** Threads ordered by strongest packed seed (score), then earliest min id; msgs id-asc inside each. */
function orderedReplyThreads(packedIdsSet, seedIdsSet, byId, resolveScore) {
  const components = buildReplyComponents(packedIdsSet, byId);
  const ranked = components.map((msgs) => {
    let pri = 0;
    for (const m of msgs) {
      if (seedIdsSet.has(m.id)) pri = Math.max(pri, resolveScore(m.id, m));
    }
    const sorted = [...msgs].sort((a, b) => a.id - b.id);
    const sid = sorted.map((m) => m.id);
    return {
      msgs: sorted,
      pri,
      minId: Math.min(...sid),
      maxId: Math.max(...sid),
    };
  });
  ranked.sort((a, b) => b.pri - a.pri || a.minId - b.minId);
  return ranked;
}

function truncatePackText(text, maxChars) {
  const collapsed = String(text || '').replace(/\s+/g, ' ').trim();
  if (!maxChars || collapsed.length <= maxChars) return collapsed;
  return `${collapsed.slice(0, Math.max(0, maxChars - 1)).trimEnd()}…`;
}

/** Telegram-fetched link snippet for packed excerpts (LLM grounding). */
function formatLinkPreviewStamp(lp) {
  if (!lp || typeof lp !== 'object') return '';
  if (lp.pending === true && lp.url) {
    return ` linkPreview_pending=${JSON.stringify(String(lp.url).slice(0, 300))}`;
  }
  const parts = [];
  if (lp.siteName) parts.push(lp.siteName);
  if (lp.title) parts.push(lp.title);
  if (lp.description) parts.push(lp.description);
  if (lp.author) parts.push(lp.author);
  let s = parts.join(' — ').trim();
  if (!s && lp.url) s = lp.url;
  if (!s) return '';
  const maxLen = 420;
  const clipped = s.length > maxLen ? `${s.slice(0, maxLen - 1)}…` : s;
  return ` linkPreview=${JSON.stringify(clipped)}`;
}

function formatPackLine(m, score, packedText, packOpts = {}) {
  const includeLinkPreview = packOpts.includeLinkPreview !== false;
  const role = m._role ?? 'regular';
  const weight = m._weight ?? 1;
  const disp =
    m._displayAs && String(m._displayAs).trim()
      ? ` displayAs=${JSON.stringify(String(m._displayAs).trim())}`
      : '';
  let lp = '';
  if (includeLinkPreview && m.linkPreview) lp = formatLinkPreviewStamp(m.linkPreview);
  return `- id=${m.id} user=${m.senderKey}${disp} role=${role} weight=${weight} replyTo=${m.replyToMsgId ?? ''} reacts=${m.reactionCount} thr=${m.threadReplyCount} score=${score} :: ${packedText}${lp}`;
}

function stampMessages(messages, userWeights) {
  const uw = userWeights && typeof userWeights === 'object' ? userWeights : {};
  return messages.map((m) => {
    const stamp = getUserStamp(m.senderKey, uw);
    const row = { ...m, _role: stamp.role, _weight: stamp.weight };
    if (stamp.displayAs) row._displayAs = stamp.displayAs;
    return row;
  });
}

function comparePriority(a, b) {
  const wa = (b._weight ?? 1) - (a._weight ?? 1);
  if (wa !== 0) return wa;
  const sb = (b._score ?? 0) - (a._score ?? 0);
  if (sb !== 0) return sb;
  return a.id - b.id;
}

function allocateClusterBudgets(clusterSummaries, totalAvail, floorEach) {
  const k = clusterSummaries.length;
  if (k === 0) return [];
  const safeFloor = Math.max(400, Math.min(floorEach, Math.floor(totalAvail / k)));
  const bases = clusterSummaries.map(() => safeFloor);
  let used = bases.reduce((a, b) => a + b, 0);
  if (used > totalAvail) {
    const scale = totalAvail / used;
    for (let i = 0; i < k; i++) {
      bases[i] = Math.max(400, Math.floor(bases[i] * scale));
    }
    used = bases.reduce((a, b) => a + b, 0);
  }
  let spare = Math.max(0, totalAvail - used);
  const counts = clusterSummaries.map((c) => Math.max(1, c.msgCount));
  const sum = counts.reduce((a, b) => a + b, 0);
  const extra = counts.map((c) => Math.floor((spare * c) / sum));
  const shares = bases.map((b, i) => b + extra[i]);
  let drift = totalAvail - shares.reduce((a, b) => a + b, 0);
  let idx = 0;
  while (drift !== 0 && shares.length > 0) {
    const step = drift > 0 ? 1 : -1;
    if (shares[idx % shares.length] + step >= 400) {
      shares[idx % shares.length] += step;
      drift -= step;
    }
    idx++;
    if (idx > shares.length * 10000) break;
  }
  return shares;
}

/**
 * Pack one topic cluster; ancestors only inside allowedIds.
 */
function rankAndPackClusterSegment(clusterAllMsgs, globalById, opts, maxCharsForSegment) {
  const {
    topN,
    packMaxMsgChars = 480,
    threadDepth = 6,
    packScoreFloor = null,
    packOrder = 'priority',
    packReplyGroups,
    packLinkPreview,
  } = opts || {};
  const includeLinkPreview = packLinkPreview !== false;

  const allowedIds = new Set(clusterAllMsgs.map((m) => m.id));
  const filtered = dedupeMessages(clusterAllMsgs.filter(passesFilters));
  let scored = filtered
    .map((m) => ({ ...m, _score: scoreMessage(m) }))
    .sort((a, b) => b._score - a._score);

  if (packScoreFloor != null && Number.isFinite(packScoreFloor)) {
    scored = scored.filter(
      (m) => m._score >= packScoreFloor || (m._weight ?? 1) >= 3,
    );
  }

  const lead = scored[0]?._score ?? 0;
  let cutoff = null;
  if (lead >= 32) cutoff = Math.max(6, Math.floor(lead * 0.14));
  else if (lead >= 22) cutoff = Math.max(4, Math.floor(lead * 0.12));

  let top =
    cutoff != null
      ? scored
          .filter((m) => m._score >= cutoff || (m._weight ?? 1) >= 3)
          .slice(0, Math.max(0, topN))
      : scored.slice(0, Math.max(0, topN));

  const minPadTarget = Math.min(topN, Math.min(12, Math.max(4, Math.ceil(topN * 0.2))));
  if (top.length < minPadTarget && scored.length > top.length && cutoff === null) {
    const seen = new Set(top.map((t) => t.id));
    for (const m of scored) {
      if (top.length >= Math.min(topN, 28)) break;
      if (!seen.has(m.id)) {
        top.push(m);
        seen.add(m.id);
      }
    }
  }

  if (top.length === 0 && scored.length > 0) {
    top = scored.slice(0, Math.min(topN, 12));
  }

  let topIds = new Set(top.map((t) => t.id));
  for (const m of clusterAllMsgs) {
    if ((m._weight ?? 1) >= 3 && !topIds.has(m.id)) {
      const mm = globalById.get(m.id);
      if (mm && String(mm.text || '').trim().length >= 2) {
        top.push({
          ...mm,
          _score: scoreMessage(mm),
        });
        topIds.add(m.id);
      }
    }
  }

  top.sort(comparePriority);

  const ancestors = collectAncestorIdsBoundedCluster(
    [...topIds],
    globalById,
    threadDepth,
    allowedIds,
  );

  const packedIds = new Set([...topIds, ...ancestors]);
  const scoreById = new Map(scored.map((m) => [m.id, m._score]));

  const resolveScore = (id, m) =>
    scoreById.has(id) ? scoreById.get(id) : scoreMessage(m);

  let body = '';
  let truncatedCount = 0;
  let emittedLines = 0;

  function emitLine(m, score) {
    const collapsed = m.text.replace(/\s+/g, ' ');
    if (packMaxMsgChars && collapsed.length > packMaxMsgChars) truncatedCount++;
    const packedText = truncatePackText(m.text, packMaxMsgChars);
    const line = `${formatPackLine(m, score, packedText, { includeLinkPreview })}\n`;
    if (body.length + line.length > maxCharsForSegment) return false;
    body += line;
    emittedLines++;
    return true;
  }

  const usePriority = String(packOrder).toLowerCase() !== 'chrono';
  const groupReplies = packReplyGroups !== false && usePriority;

  if (groupReplies) {
    body +=
      '--- reply threads (replyTo-linked messages stay in one block; id order inside each block) ---\n';
    const threads = orderedReplyThreads(packedIds, topIds, globalById, resolveScore);
    outer: for (const { msgs, minId, maxId } of threads) {
      const hdr = `\n=== thread ids ${minId}–${maxId} (${msgs.length} msgs) ===\n`;
      if (body.length + hdr.length > maxCharsForSegment) break;
      body += hdr;
      for (const m of msgs) {
        if (!passesFilters(m)) continue;
        if (!emitLine(m, resolveScore(m.id, m))) break outer;
      }
    }
  } else if (usePriority) {
    const priorityMsgs = [...top].sort(comparePriority);

    const contextIds = [...ancestors].filter((id) => !topIds.has(id));
    const contextMsgs = contextIds
      .map((id) => globalById.get(id))
      .filter((m) => m && passesFilters(m))
      .sort((a, b) => a.id - b.id);

    body += '--- ranked excerpts (signal-first) ---\n';
    for (const m of priorityMsgs) {
      if (!emitLine(m, resolveScore(m.id, m))) break;
    }

    if (contextMsgs.length && body.length < maxCharsForSegment) {
      body += '\n--- thread context (chronological) ---\n';
      for (const m of contextMsgs) {
        if (!emitLine(m, resolveScore(m.id, m))) break;
      }
    }
  } else {
    const packed = [...packedIds]
      .map((id) => globalById.get(id))
      .filter((m) => m && passesFilters(m))
      .sort((a, b) => a.id - b.id);
    for (const m of packed) {
      if (!emitLine(m, resolveScore(m.id, m))) break;
    }
  }

  return {
    fragment: body.trimEnd(),
    emittedLines,
    truncatedMsgs: truncatedCount,
    packedIdsSize: packedIds.size,
    topScoreMax: top[0]?._score ?? 0,
    scoreCutoff: cutoff,
    afterFilter: filtered.length,
    candidatePool: scored.length,
  };
}

/**
 * Topic-clustered pack (deterministic clusters + per-topic char budget).
 */
function rankAndPackClustered(messages, opts) {
  const {
    topN,
    maxPackChars,
    packMaxMsgChars = 480,
    threadDepth = 6,
    packScoreFloor = null,
    packOrder = 'priority',
    packReplyGroups,
    packLinkPreview,
    userWeights = {},
    maxTopicClusters = 8,
    topicPackFloorChars = 2500,
    headerReserveChars = 900,
  } = opts || {};

  const stamped = stampMessages(messages, userWeights);
  const forcedWeight3Count = stamped.filter((m) => m._weight >= 3).length;
  const stampedWeight2Count = stamped.filter((m) => m._weight === 2).length;

  const { messages: clustered, clusterSummaries } = assignTopicClusters(stamped, {
    maxTopicClusters,
  });

  const globalById = new Map(clustered.map((m) => [m.id, m]));

  const byCluster = new Map();
  for (const m of clustered) {
    const cid = m._clusterId;
    if (!byCluster.has(cid)) byCluster.set(cid, []);
    byCluster.get(cid).push(m);
  }

  const sortedSummaries = [...clusterSummaries].sort(
    (a, b) => a.clusterIndex - b.clusterIndex,
  );

  const totalAvail = Math.max(2000, maxPackChars - headerReserveChars);
  const budgets = allocateClusterBudgets(sortedSummaries, totalAvail, topicPackFloorChars);

  let body = '';
  body += '--- topics index ---\n';
  sortedSummaries.forEach((s, i) => {
    body += `${i + 1}. ${s.labelHint} (msgs ${s.minId}–${s.maxId}, n=${s.msgCount})\n`;
  });
  body += '\n';

  let totalEmitted = 0;
  let totalTruncated = 0;
  let totalPackedIds = 0;
  let maxTopScore = 0;
  let sumAfterFilter = 0;
  let maxCandidatePool = 0;
  let lastCutoff = null;

  const packOpts = {
    topN,
    maxPackChars,
    packMaxMsgChars,
    threadDepth,
    packScoreFloor,
    packOrder,
    packReplyGroups,
    packLinkPreview,
    userWeights,
  };

  sortedSummaries.forEach((s, i) => {
    const clusterMsgs = byCluster.get(s.clusterIndex) || [];
    const budget = budgets[i] ?? 4000;
    body += `--- topic ${i + 1} / cluster=${s.clusterIndex} ---\n`;
    const seg = rankAndPackClusterSegment(clusterMsgs, globalById, packOpts, budget);
    body += `${seg.fragment}\n\n`;
    totalEmitted += seg.emittedLines;
    totalTruncated += seg.truncatedMsgs;
    totalPackedIds += seg.packedIdsSize;
    maxTopScore = Math.max(maxTopScore, seg.topScoreMax);
    sumAfterFilter += seg.afterFilter;
    maxCandidatePool = Math.max(maxCandidatePool, seg.candidatePool);
    lastCutoff = seg.scoreCutoff;
  });

  const filteredAll = dedupeMessages(clustered.filter(passesFilters));
  const topSamples = filteredAll
    .map((m) => ({ ...m, _score: scoreMessage(m) }))
    .sort(comparePriority)
    .slice(0, 15);

  const stats = {
    rawCount: messages.length,
    afterFilter: sumAfterFilter,
    candidatePool: maxCandidatePool,
    scoreCutoff: lastCutoff,
    packedIds: totalPackedIds,
    emittedLines: totalEmitted,
    truncatedMsgs: totalTruncated,
    topScoreMax: maxTopScore,
    packOrder: String(packOrder).toLowerCase() !== 'chrono' ? 'priority' : 'chrono',
    packReplyGrouped:
      packReplyGroups !== false &&
      String(packOrder).toLowerCase() !== 'chrono',
    threadDepth,
    packMaxMsgChars,
    forcedWeight3Count,
    stampedWeight2Count,
    topicClusterCount: sortedSummaries.length,
    layout: 'topic_cards',
  };

  return {
    packedContext: body.trim(),
    stats,
    topSamples,
    clusterSummaries: sortedSummaries,
  };
}

module.exports = {
  rankAndPackClustered,
  passesFilters,
  scoreMessage,
  dedupeMessages,
  stampMessages,
  formatPackLine,
};
