'use strict';

const fs = require('fs');
const path = require('path');
const YAML = require('yaml');

function utcDateParts(d) {
  const y = String(d.getUTCFullYear());
  const m = String(d.getUTCMonth() + 1).padStart(2, '0');
  const day = String(d.getUTCDate()).padStart(2, '0');
  const hh = String(d.getUTCHours()).padStart(2, '0');
  const mm = String(d.getUTCMinutes()).padStart(2, '0');
  const ss = String(d.getUTCSeconds()).padStart(2, '0');
  return { y, m, day, hh, mm, ss, iso: d.toISOString() };
}

function summarizerModelLabel(config) {
  const p = config.summarizerProvider;
  if (p === 'anthropic') return config.anthropicModel;
  if (p === 'cursor') return config.cursorModelId;
  return config.openaiModel;
}

function writeDigestArchive(args) {
  const {
    config,
    meta,
    stats,
    digestKind,
    backbone,
    markdownBody,
    firstMsgId,
    lastMsgId,
  } = args;

  const dirRaw = config.digestArchiveDir;
  if (!dirRaw || String(dirRaw).trim() === '') return;

  try {
    const base = path.resolve(process.cwd(), String(dirRaw).trim());
    const d = new Date();
    const { y, m, day, hh, mm, ss, iso } = utcDateParts(d);
    const sub = path.join(base, y, m, day);
    fs.mkdirSync(sub, { recursive: true });

    const stem = `digest-${hh}${mm}${ss}Z_${firstMsgId}-${lastMsgId}`;
    const mdPath = path.join(sub, `${stem}.md`);

    /** @type {Record<string, unknown>} */
    const fm = {
      mega_digest_archive: '1',
      run_at_utc: iso,
      source: 'telegram',
      digest_kind: digestKind,
      chat_label: meta.chatLabel,
      window_label: meta.windowLabel,
      msg_range: meta.msgRange,
      max_message_id: lastMsgId,
      summarizer_provider: config.summarizerProvider,
      summarizer_model: summarizerModelLabel(config),
      stats,
    };

    const yamlStr = YAML.stringify(fm).trimEnd();
    const md = `---\n${yamlStr}\n---\n\n${String(markdownBody || '').trim()}\n`;

    fs.writeFileSync(mdPath, md, 'utf8');

    const writeBb =
      digestKind === 'full' &&
      backbone != null &&
      config.digestArchiveWriteBackbone !== false;

    if (writeBb) {
      const jp = path.join(sub, `${stem}.backbone.json`);
      fs.writeFileSync(jp, JSON.stringify(backbone, null, 2), 'utf8');
    }

    console.log(`[mega-digest] archived digest ${mdPath}`);
  } catch (e) {
    console.warn('[mega-digest] archive write failed:', e.message);
  }
}

module.exports = { writeDigestArchive };
