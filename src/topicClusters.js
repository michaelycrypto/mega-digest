'use strict';

/**
 * Keywords for dumb cluster label hints (overlap with pipeline discourse signals).
 */
const LABEL_HINT_KEYWORDS = [
  'token',
  'tge',
  'mainnet',
  'megaeth',
  'blackhaven',
  'binance',
  'dexscreener',
  'incentive',
  'terminal',
  'flux',
  'usdm',
  'twap',
  'kpi',
  'gambling',
  'farm',
  'bridge',
  'vest',
  'liquidity',
  'governance',
  'delay',
  'fud',
  'bullish',
  'bearish',
  'dump',
  'pump',
  'risk',
  'audit',
  'exploit',
];

/**
 * Substrings that strongly suggest a **different** narrative thread. Used only to
 * avoid blindly merging adjacent clusters when we cap cluster count—e.g. Binance
 * listing chatter vs Blackhaven wallet drama should stay separate when possible.
 */
const MERGE_SEPARATION_TAGS = [
  'blackhaven',
  'binance',
  'coinbase',
  'kraken',
  'okx',
  'bybit',
  'dexscreener',
];

function clusterSeparationTags(msgs) {
  const blob = msgs.map((m) => String(m.text || '').toLowerCase()).join('\n');
  /** @type {Set<string>} */
  const tags = new Set();
  for (const tag of MERGE_SEPARATION_TAGS) {
    if (blob.includes(tag)) tags.add(tag);
  }
  return tags;
}

/**
 * Lower is better. Penalize merges when both sides carry disjoint separation tags.
 */
function adjacentMergePenalty(leftMsgs, rightMsgs) {
  const a = clusterSeparationTags(leftMsgs);
  const b = clusterSeparationTags(rightMsgs);
  if (a.size === 0 || b.size === 0) return 0;
  for (const t of a) {
    if (b.has(t)) return 0;
  }
  return 10000;
}

class UnionFind {
  constructor(n) {
    this.parent = Array.from({ length: n }, (_, i) => i);
    this.rank = Array(n).fill(0);
  }

  find(i) {
    if (this.parent[i] !== i) this.parent[i] = this.find(this.parent[i]);
    return this.parent[i];
  }

  union(a, b) {
    let ra = this.find(a);
    let rb = this.find(b);
    if (ra === rb) return false;
    if (this.rank[ra] < this.rank[rb]) [ra, rb] = [rb, ra];
    this.parent[rb] = ra;
    if (this.rank[ra] === this.rank[rb]) this.rank[ra] += 1;
    return true;
  }
}

function labelHintForMessages(msgs) {
  const blob = msgs
    .map((m) => String(m.text || '').toLowerCase())
    .join(' ')
    .slice(0, 8000);
  for (const kw of LABEL_HINT_KEYWORDS) {
    if (blob.includes(kw)) return kw;
  }
  return 'discussion';
}

/**
 * Merge adjacent clusters (by min message id) until count <= maxClusters.
 * Each merge picks the adjacent pair with minimum combined size.
 */
function mergeClustersUntilCap(clusterGroups, maxClusters) {
  if (clusterGroups.length <= maxClusters) return clusterGroups;

  /** @type {{ msgs: object[], minId: number, maxId: number }[]} */
  let clusters = clusterGroups.map((msgs) => {
    const ids = msgs.map((m) => m.id);
    return {
      msgs,
      minId: Math.min(...ids),
      maxId: Math.max(...ids),
    };
  });

  clusters.sort((a, b) => a.minId - b.minId);

  while (clusters.length > maxClusters) {
    let bestI = 0;
    let bestScore = Infinity;
    for (let i = 0; i < clusters.length - 1; i++) {
      const left = clusters[i].msgs;
      const right = clusters[i + 1].msgs;
      const sum = left.length + right.length;
      const score = sum + adjacentMergePenalty(left, right);
      if (score < bestScore) {
        bestScore = score;
        bestI = i;
      }
    }
    const left = clusters[bestI];
    const right = clusters[bestI + 1];
    const merged = {
      msgs: [...left.msgs, ...right.msgs],
      minId: Math.min(left.minId, right.minId),
      maxId: Math.max(left.maxId, right.maxId),
    };
    clusters.splice(bestI, 2, merged);
    clusters.sort((a, b) => a.minId - b.minId);
  }

  return clusters.map((c) => c.msgs);
}

/**
 * @param {object[]} messages stamped rows (same window), must have id, replyToMsgId
 * @param {{ maxTopicClusters?: number }} [opts]
 * @returns {{ messages: object[], clusterSummaries: object[] }}
 */
function assignTopicClusters(messages, opts = {}) {
  const maxTopicClusters = Math.max(2, Math.min(12, opts.maxTopicClusters ?? 10));

  const sorted = [...messages].sort((a, b) => a.id - b.id);
  const idToIdx = new Map(sorted.map((m, i) => [m.id, i]));
  const n = sorted.length;
  const uf = new UnionFind(n);

  for (let i = 0; i < n; i++) {
    const m = sorted[i];
    const rt = m.replyToMsgId;
    if (rt != null && idToIdx.has(rt)) {
      uf.union(i, idToIdx.get(rt));
    }
  }

  const rootToMsgs = new Map();
  for (let i = 0; i < n; i++) {
    const r = uf.find(i);
    if (!rootToMsgs.has(r)) rootToMsgs.set(r, []);
    rootToMsgs.get(r).push(sorted[i]);
  }

  let groups = [...rootToMsgs.values()].map((g) =>
    g.sort((a, b) => a.id - b.id),
  );

  groups.sort((a, b) => Math.min(...a.map((m) => m.id)) - Math.min(...b.map((m) => m.id)));

  groups = mergeClustersUntilCap(groups, maxTopicClusters);

  const clusterSummaries = [];
  const out = [];

  groups.forEach((grp, clusterIndex) => {
    const ids = grp.map((m) => m.id);
    const hint = labelHintForMessages(grp);
    clusterSummaries.push({
      clusterIndex,
      labelHint: hint,
      minId: Math.min(...ids),
      maxId: Math.max(...ids),
      msgCount: grp.length,
    });

    for (const m of grp) {
      out.push({
        ...m,
        _clusterId: clusterIndex,
        _clusterLabelHint: hint,
      });
    }
  });

  out.sort((a, b) => a.id - b.id);

  return { messages: out, clusterSummaries };
}

module.exports = {
  assignTopicClusters,
  LABEL_HINT_KEYWORDS,
  MERGE_SEPARATION_TAGS,
};
