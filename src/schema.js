'use strict';

const { z } = require('zod');

const topicCardRowSchema = z.object({
  title: z.string(),
  room_read: z.enum([
    'mixed',
    'leaning_negative',
    'leaning_positive',
    'rough_alignment',
    'unclear',
    'admin_framing_visible',
  ]),
  room_read_note: z.string().optional(),
  editor_blurb: z.string().max(520).optional(),
  evidence: z
    .array(
      z.object({
        claim: z.string(),
        attribution: z.string(),
      }),
    )
    .max(3),
  dissent: z
    .array(
      z.object({
        claim: z.string(),
        attribution: z.string(),
      }),
    )
    .max(2)
    .optional(),
  status: z.enum(['open', 'cooling', 'procedural', 'unclear']),
  msg_span: z.string().optional(),
});

function digestBackboneSchema(maxTopicCards) {
  const n = Math.max(1, Math.min(12, maxTopicCards));
  return z.object({
    lede_spine: z.string().optional(),
    topic_cards: z.array(topicCardRowSchema).min(1).max(n),
  });
}

function stripJsonFence(s) {
  let t = String(s).trim();
  if (t.startsWith('```')) {
    t = t.replace(/^```[a-zA-Z0-9]*\n?/, '').replace(/\n?```\s*$/, '');
  }
  return t.trim();
}

function normalizeBackbone(obj, maxTopicCards = 8) {
  const cap = Math.max(1, Math.min(12, maxTopicCards));
  const o = obj && typeof obj === 'object' ? obj : {};
  const arr = (v) => (Array.isArray(v) ? v : []);
  const slice = (v, n) => arr(v).slice(0, n);

  let lede_spine =
    typeof o.lede_spine === 'string' && o.lede_spine.trim()
      ? o.lede_spine.trim().replace(/\s+/g, ' ')
      : undefined;

  const topic_cards =
    o.topic_cards == null
      ? []
      :           slice(
          arr(o.topic_cards)
            .filter((row) => row && typeof row === 'object')
            .filter((row) => row.worth_including !== false),
          cap,
        )
          .map((row) => {
            const { worth_including: _wi, ...rest } = row;
            void _wi;
            if (!rest || typeof rest !== 'object') return null;
            const title = typeof rest.title === 'string' ? rest.title.trim() : '';
            const room_read = rest.room_read;
            const status = rest.status;
            const allowedRoom = new Set([
              'mixed',
              'leaning_negative',
              'leaning_positive',
              'rough_alignment',
              'unclear',
              'admin_framing_visible',
            ]);
            const allowedStatus = new Set([
              'open',
              'cooling',
              'procedural',
              'unclear',
            ]);
            if (!title || !allowedRoom.has(room_read) || !allowedStatus.has(status)) {
              return null;
            }
            const room_read_note =
              typeof rest.room_read_note === 'string' && rest.room_read_note.trim()
                ? rest.room_read_note.trim()
                : undefined;
            let editor_blurb =
              typeof rest.editor_blurb === 'string' && rest.editor_blurb.trim()
                ? rest.editor_blurb.trim().replace(/\s+/g, ' ')
                : undefined;
            if (editor_blurb && editor_blurb.length > 520) {
              editor_blurb = editor_blurb.slice(0, 517).trimEnd() + '…';
            }
            const msg_span =
              typeof rest.msg_span === 'string' && rest.msg_span.trim()
                ? rest.msg_span.trim()
                : undefined;
            const evidence = slice(rest.evidence, 3)
              .map((e) => {
                if (!e || typeof e !== 'object') return null;
                const claim = typeof e.claim === 'string' ? e.claim.trim() : '';
                const attribution =
                  typeof e.attribution === 'string' ? e.attribution.trim() : '';
                if (!claim || !attribution) return null;
                return { claim, attribution };
              })
              .filter(Boolean);
            const dissentRaw = rest.dissent == null ? [] : slice(rest.dissent, 2);
            const dissent = dissentRaw
              .map((e) => {
                if (!e || typeof e !== 'object') return null;
                const claim = typeof e.claim === 'string' ? e.claim.trim() : '';
                const attribution =
                  typeof e.attribution === 'string' ? e.attribution.trim() : '';
                if (!claim || !attribution) return null;
                return { claim, attribution };
              })
              .filter(Boolean);
            const out = {
              title,
              room_read,
              status,
              evidence,
            };
            if (room_read_note !== undefined) out.room_read_note = room_read_note;
            if (editor_blurb !== undefined) out.editor_blurb = editor_blurb;
            if (msg_span !== undefined) out.msg_span = msg_span;
            if (dissent.length > 0) out.dissent = dissent;
            return out;
          })
          .filter(Boolean);

  const next = { topic_cards };
  if (lede_spine !== undefined) next.lede_spine = lede_spine;
  return next;
}

function parseDigestJson(rawText, opts = {}) {
  const maxTopicCards = opts.maxTopicCards ?? 8;
  const cleaned = stripJsonFence(rawText);
  const obj = JSON.parse(cleaned);
  const normalized = normalizeBackbone(obj, maxTopicCards);
  return digestBackboneSchema(maxTopicCards).parse(normalized);
}

module.exports = {
  digestBackboneSchema,
  DigestBackboneSchema: digestBackboneSchema(8),
  DigestSchema: digestBackboneSchema(8),
  stripJsonFence,
  parseDigestJson,
};
