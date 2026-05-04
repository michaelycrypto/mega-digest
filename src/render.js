'use strict';

/** Escape text for Telegram HTML parse mode (&lt; &gt; &amp; only). */
function escapeTelegramHtml(s) {
  return String(s || '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;');
}

/** Strip emoji VS16 for consistent ⚡ on iOS/Telegram */
function normalizeEmojiText(s) {
  return String(s || '').replace(/\uFE0F/g, '');
}

/** Strip accidental code fences / markdown headings from LLM copy */
function sanitizeNarrativeText(s) {
  let t = String(s || '').trim();
  if (t.startsWith('```')) {
    t = t.replace(/^```[a-zA-Z]*\n?/, '').replace(/\n?```\s*$/, '');
  }
  return t.replace(/^#{1,6}\s+/gm, '').trim();
}

function clampNarrativeDispatch(text, maxWords = 220) {
  const t = String(text || '').trim();
  if (!t) return t;
  const words = t.split(/\s+/);
  if (words.length <= maxWords) return t;
  let cut = words.slice(0, maxWords).join(' ');
  const lastPeriod = cut.lastIndexOf('.');
  if (lastPeriod > Math.floor(cut.length * 0.45)) {
    cut = cut.slice(0, lastPeriod + 1).trim();
  } else {
    cut = `${cut.trim()}…`;
  }
  return cut;
}

function roomReadLabel(code) {
  const m = {
    mixed: 'Mixed read',
    leaning_negative: 'Lean negative',
    leaning_positive: 'Lean positive',
    rough_alignment: 'Rough alignment',
    unclear: 'Unclear read',
    admin_framing_visible: 'Admin-visible framing',
  };
  return m[code] || String(code || '');
}

function stripBareTelegramUserIds(s) {
  let t = String(s || '').trim();
  if (!t) return '';
  t = t
    .replace(/\b\d{8,}\b/g, '')
    .replace(/\(\s*\)/g, '')
    .replace(/\[\s*\]/g, '')
    .replace(/\s{2,}/g, ' ')
    .trim();
  return t.replace(/^[,·•\-\s]+|[,·•\-\s]+$/g, '').trim();
}

/** Drop raw Telegram numeric user IDs from attributions at render time (keep @handles). */
function sanitizeTopicAttribution(attr) {
  return stripBareTelegramUserIds(attr);
}

function statusLabel(code) {
  const m = {
    open: 'Open',
    cooling: 'Cooling',
    procedural: 'Procedural',
    unclear: 'Unclear',
  };
  return m[code] || String(code || '');
}

/** Reader-facing title line for topic-card digests (bold in HTML). */
function formatTopicDigestHeader(meta) {
  if (typeof meta.digestBanner === 'string' && meta.digestBanner.trim()) {
    return meta.digestBanner.trim();
  }
  const idSpan = meta.msgRange ? `${meta.msgRange} · ` : '';
  return `${idSpan}${meta.windowLabel || 'digest'}`;
}

/** Visible editorial beat — what the thread is about (not duplicated inside expandable details). */
function topicCardEditorialBeat(card) {
  if (!card.editor_blurb) return '';
  return clampNarrativeDispatch(
    sanitizeNarrativeText(card.editor_blurb),
    85,
  );
}

/** Single receipt line: short claim + compact parenthetical attribution. */
function formatTopicReceiptLine(row, claimMaxWords, attrMaxWords) {
  const claim = clampNarrativeDispatch(sanitizeNarrativeText(row.claim), claimMaxWords);
  const attrRaw = row.attribution
    ? sanitizeTopicAttribution(sanitizeNarrativeText(row.attribution))
    : '';
  const attr = attrRaw ? clampNarrativeDispatch(attrRaw, attrMaxWords) : '';
  return attr ? `• ${claim} (${attr})` : `• ${claim}`;
}

/** Meta line + optional note + evidence + pushback (no trailing blank line). No editor_blurb—shown above. */
function topicCardDetailLines(card) {
  const lines = [];
  const span = card.msg_span ? ` · ${card.msg_span}` : '';
  lines.push(
    `${roomReadLabel(card.room_read)} · ${statusLabel(card.status)}${span}`,
  );
  if (card.room_read_note) {
    lines.push(
      clampNarrativeDispatch(sanitizeNarrativeText(card.room_read_note), 28),
    );
  }

  const ev = card.evidence || [];
  for (const row of ev) {
    lines.push(formatTopicReceiptLine(row, 10, 6));
  }

  const dis = card.dissent || [];
  if (dis.length > 0) {
    lines.push('Else:');
    for (const row of dis) {
      lines.push(formatTopicReceiptLine(row, 10, 6));
    }
  }
  return lines;
}

/** Evidence + dissent — compact for one Telegram bubble. */
function appendTopicCardStructured(lines, card) {
  lines.push(...topicCardDetailLines(card));
  lines.push('');
}

/**
 * Topic-card digest opening block (HTML): bold header + bold ⚡ lede. No watchlist.
 */
function topicCardDigestIntroHtml(meta, backbone) {
  const parts = [];
  parts.push(
    `<b>${escapeTelegramHtml(formatTopicDigestHeader(meta))}</b>`,
  );
  if (backbone.lede_spine) {
    const lede = clampNarrativeDispatch(
      sanitizeNarrativeText(backbone.lede_spine),
      28,
    );
    const bolt = normalizeEmojiText(`⚡ ${lede}`);
    parts.push(`<b>${escapeTelegramHtml(bolt)}</b>`);
  }
  return parts.join('\n\n');
}

/**
 * Topic-card layout (plain text).
 * @param {{ windowLabel?: string, msgRange?: string, chatLabel?: string }} meta
 * @param {object} backbone parsed Pass 1 with topic_cards
 */
function renderTopicCardDigestPlain(meta, backbone) {
  const cards = backbone.topic_cards || [];
  const lines = [];

  lines.push(formatTopicDigestHeader(meta));
  lines.push('');

  if (backbone.lede_spine) {
    lines.push(
      normalizeEmojiText(
        `⚡ ${clampNarrativeDispatch(sanitizeNarrativeText(backbone.lede_spine), 28)}`,
      ),
    );
    lines.push('');
  }

  cards.forEach((c, i) => {
    lines.push(`${i + 1}. ${c.title}`);
    const beat = topicCardEditorialBeat(c);
    if (beat) lines.push(beat);
    lines.push('');
    appendTopicCardStructured(lines, c);
  });

  lines.push('Not advice · unverified.');

  return lines.join('\n').trim();
}

const TELEGRAM_MESSAGE_CHAR_LIMIT = 4096;

/**
 * Atomic HTML sections: Telegram collapsible blockquotes (`blockquote expandable`) hide topic details until expanded.
 * @returns {{ format: 'plain', text: string } | { format: 'html', sections: string[] }}
 */
function renderTopicCardDigest(meta, backbone, opts = {}) {
  const plainOut = () => ({ format: 'plain', text: renderTopicCardDigestPlain(meta, backbone) });

  if (!opts.expandableTopicDetails) {
    return plainOut();
  }

  const cards = backbone.topic_cards || [];
  const sections = [];

  sections.push(topicCardDigestIntroHtml(meta, backbone));

  cards.forEach((c, i) => {
    const num = `${i + 1}.`;
    const titleBold = `<b>${escapeTelegramHtml(String(c.title || '').trim())}</b>`;
    let head = `${num} ${titleBold}`;
    const beat = topicCardEditorialBeat(c);
    if (beat) head += `\n${escapeTelegramHtml(beat)}`;
    const inner = escapeTelegramHtml(topicCardDetailLines(c).join('\n'));
    const atom = `${head}\n<blockquote expandable>${inner}</blockquote>`;
    sections.push(atom);
  });

  const tailLines = ['Not advice · unverified.'];
  sections.push(escapeTelegramHtml(tailLines.join('\n')));

  if (sections.some((s) => s.length > TELEGRAM_MESSAGE_CHAR_LIMIT)) {
    console.warn(
      '[mega-digest] Topic digest has a block larger than Telegram\'s 4096-char limit; sending plain text (disable expandable with DIGEST_TOPIC_EXPANDABLE_HTML=0).',
    );
    return plainOut();
  }

  return { format: 'html', sections };
}

function renderHeuristicFallbackDigest(_meta, stats, topSamples) {
  void _meta;
  const lines = ['⚠️ No AI summary — ranked lines only.', '', '🔥 Top lines'];
  for (const t of topSamples.slice(0, 12)) {
    const excerpt = t.text.length > 160 ? `${t.text.slice(0, 157)}…` : t.text;
    lines.push(`• [${t._score}] ${excerpt}`);
  }
  lines.push('', '📎 Heuristic run — not themed.');
  void stats;
  return lines.join('\n');
}

module.exports = {
  normalizeEmojiText,
  sanitizeNarrativeText,
  clampNarrativeDispatch,
  renderTopicCardDigest,
  formatTopicDigestHeader,
  escapeTelegramHtml,
  renderHeuristicFallbackDigest,
};
