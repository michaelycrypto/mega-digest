'use strict';

require('dotenv').config();

const { loadConfig } = require('./config.js');
const { openState, getLastMessageId, setLastMessageId } = require('./state.js');
const {
  connectTelegram,
  fetchNewMessages,
  fetchMessagesSinceHours,
  sendTextChunks,
} = require('./telegram.js');
const { rankAndPackClustered } = require('./pipeline.js');
const {
  buildTopicCardSystemPrompt,
  buildTopicCardUserPrompt,
} = require('./prompts.js');
const { parseDigestJson } = require('./schema.js');
const { renderHeuristicFallbackDigest, renderTopicCardDigest } = require('./render.js');
const { summarize } = require('./summarizers/index.js');
const { writeDigestArchive } = require('./writeDigestArchive.js');

function parseSinceHours(argv) {
  for (const a of argv) {
    if (a.startsWith('--since-hours=')) {
      const hours = parseFloat(a.slice('--since-hours='.length), 10);
      if (Number.isFinite(hours) && hours > 0) return hours;
      throw new Error(`Invalid --since-hours in ${a}`);
    }
  }
  const idx = argv.indexOf('--since-hours');
  if (idx === -1) return null;
  const hours = parseFloat(argv[idx + 1], 10);
  if (!Number.isFinite(hours) || hours <= 0) {
    throw new Error(
      'Usage: node src/cli.js run --since-hours <hours>   e.g. --since-hours 2',
    );
  }
  return hours;
}

function validateProviderConfig(config) {
  const p = config.summarizerProvider;
  if (p === 'anthropic') {
    if (!config.anthropicApiKey) throw new Error('ANTHROPIC_API_KEY required for anthropic provider');
  } else if (p === 'cursor') {
    if (!config.cursorApiKey) {
      throw new Error('CURSOR_API_KEY required for cursor provider');
    }
  } else if (!config.openaiApiKey) {
    throw new Error(
      'OPENAI_API_KEY (or ZAI_API_KEY / ZHIPU_API_KEY) required for openai_compat provider',
    );
  }
}

function heuristicAllowed() {
  return String(process.env.DIGEST_HEURISTIC_FALLBACK_ON_ERROR ?? '1') !== '0';
}

async function finalizeAfterSend(db, ids, markdownBodyForArchive, extras) {
  const { shouldPersistCursor, config, meta, stats, digestKind, backbone } =
    extras;

  writeDigestArchive({
    config,
    meta,
    stats,
    digestKind,
    backbone: digestKind === 'full' ? backbone : null,
    markdownBody:
      markdownBodyForArchive ??
      '(archive body missing — inspect Telegram send payload)',
    firstMsgId: ids.first,
    lastMsgId: ids.last,
  });

  if (shouldPersistCursor) {
    setLastMessageId(db, chatKey, ids.last);
    console.log('Done. Advanced cursor to message id', ids.last);
  } else {
    console.log(
      'Done. SQLite cursor unchanged (rerun was --since-hours only). Use --advance-cursor to sync cursor to',
      ids.last,
    );
  }
}

async function runDigest(argv) {
  const dryRun = argv.includes('--dry-run');
  const sinceHours = parseSinceHours(argv);
  const advanceCursor =
    argv.includes('--advance-cursor') && sinceHours != null;
  const shouldPersistCursor = sinceHours == null || advanceCursor;

  const config = loadConfig();

  if (!dryRun) {
    validateProviderConfig(config);
  }

  const db = openState(config.stateDb);
  const chatKey = String(config.digestChatId);
  const lastId =
    sinceHours != null ? 0 : getLastMessageId(db, chatKey);

  let client;
  try {
    client = await connectTelegram(config);
    let messages;
    if (sinceHours != null) {
      const out = await fetchMessagesSinceHours(
        client,
        config.digestChatId,
        sinceHours,
        config.fetchLimit,
      );
      messages = out.messages;
    } else {
      const out = await fetchNewMessages(
        client,
        config.digestChatId,
        lastId,
        config.fetchLimit,
      );
      messages = out.messages;
    }

    if (messages.length === 0) {
      console.log(
        sinceHours != null
          ? `No text messages in the last ~${sinceHours} hour(s).`
          : 'No new messages since last run.',
      );
      return;
    }

    const msgRange = `${messages[0].id}–${messages[messages.length - 1].id}`;
    const meta = {
      chatLabel: chatKey,
      windowLabel:
        sinceHours != null ? `~${sinceHours}h` : `after id ${lastId}`,
      msgRange,
      digestBanner:
        sinceHours != null
          ? `MEGA Digest ${msgRange} (~${sinceHours}h)`
          : `MEGA Digest ${msgRange}`,
    };

    const packOut = rankAndPackClustered(messages, {
      topN: config.topN,
      maxPackChars: config.maxPackChars,
      packMaxMsgChars: config.packMaxMsgChars,
      threadDepth: config.threadDepth,
      packScoreFloor: config.packScoreFloor,
      packOrder: config.packOrder,
      packReplyGroups: config.packReplyGroups,
      packLinkPreview: config.digestLinkPreview,
      userWeights: config.userWeights,
      maxTopicClusters: config.maxTopicClusters,
      topicPackFloorChars: config.topicPackFloorChars,
      headerReserveChars: config.topicHeaderReserveChars,
    });

    const {
      packedContext,
      stats,
      topSamples,
      clusterSummaries = [],
    } = packOut;

    stats.digestTopicCardCap = config.digestTopicCardCount;

    console.log(JSON.stringify({ stats, meta }, null, 2));

    if (dryRun) {
      if (clusterSummaries.length > 0) {
        console.log('\n--- Topic clusters ---');
        console.log(JSON.stringify(clusterSummaries, null, 2));
      }
      console.log('\n--- Top ranked (preview) ---');
      for (const t of topSamples) {
        console.log(`[score=${t._score}] ${t.text.slice(0, 220)}`);
      }
      console.log('\n--- Packed context preview ---');
      console.log(packedContext.slice(0, 6000));
      return;
    }

    const system = buildTopicCardSystemPrompt(
      config.domainContextText,
      config.digestTopicCardCount,
    );
    const user = buildTopicCardUserPrompt(
      meta,
      packedContext,
      JSON.stringify(clusterSummaries, null, 2),
      config.digestTopicCardCount,
    );

    const ids = {
      first: messages[0].id,
      last: messages[messages.length - 1].id,
    };

    const archiveExtrasBase = {
      shouldPersistCursor,
      config,
      meta,
      stats,
    };

    let rawText;
    try {
      const out = await summarize(config, system, user, { jsonObject: true });
      rawText = out.rawText;
    } catch (llmErr) {
      console.error('Summarizer failed:', llmErr.message);
      if (!heuristicAllowed()) {
        process.exitCode = 1;
        return;
      }
      const md = renderHeuristicFallbackDigest(meta, stats, topSamples);
      const telegramBody =
        `LLM error during backbone pass — excerpt fallback.\n\n${md}`;
      await sendTextChunks(client, config.outputChat, telegramBody);
      await finalizeAfterSend(db, ids, telegramBody, {
        ...archiveExtrasBase,
        digestKind: 'heuristic_fallback',
        backbone: null,
      });
      return;
    }

    let parsed;
    try {
      parsed = parseDigestJson(rawText, {
        maxTopicCards: config.digestTopicCardCount,
      });
    } catch (firstParseErr) {
      let recoverErr = firstParseErr;
      if (String(process.env.DIGEST_JSON_RETRY ?? '1') !== '0') {
        console.warn(
          `[mega-digest] Backbone JSON failed (${firstParseErr.message}); one repair LLM call (DIGEST_JSON_RETRY=0 to disable).`,
        );
        const snippet = String(rawText).slice(0, 1500);
        const repairUser = `${user}\n\n---\nPARSER ERROR: ${firstParseErr.message}\nOutput ONE corrected JSON object only—valid schema, double-quoted strings. **Repair syntax and schema compliance only** unless fixing an obvious excerpt contradiction.\n\n**Attribution repair**: Do **not** use **identified**, **confirmed**, **named the trader**, or equivalent certainty about wallet/trader ownership unless the chat excerpts above clearly substantiate it. Short "\`It's @user\`" replies to personal accusations are **not** sufficient—prefer "**replied** citing @handle" or hedged language. Do **not** merge deployer-scan chatter with a ping unless excerpts explicitly tie **that** wallet story to **that** handle. Never swap **who scanned / who traded** vs excerpt speakers.\n\nPrevious output began:\n${snippet}`;
        try {
          const outRepair = await summarize(config, system, repairUser, {
            jsonObject: true,
          });
          rawText = outRepair.rawText;
          parsed = parseDigestJson(rawText, {
            maxTopicCards: config.digestTopicCardCount,
          });
          recoverErr = null;
        } catch (secondErr) {
          recoverErr = secondErr;
        }
      }
      if (recoverErr) {
        console.error('JSON validation failed:', recoverErr.message);
        if (config.debugLogBodies) {
          console.error(rawText);
        } else {
          console.error(String(rawText).slice(0, 2500));
        }
        if (!heuristicAllowed()) {
          process.exitCode = 2;
          return;
        }
        const md = renderHeuristicFallbackDigest(meta, stats, topSamples);
        const telegramBody = `Backbone JSON invalid — excerpt fallback.\n\n${md}`;
        await sendTextChunks(client, config.outputChat, telegramBody);
        await finalizeAfterSend(db, ids, telegramBody, {
          ...archiveExtrasBase,
          digestKind: 'heuristic_fallback',
          backbone: null,
        });
        return;
      }
    }

    const hasCards =
      Array.isArray(parsed.topic_cards) && parsed.topic_cards.length > 0;

    if (!hasCards) {
      console.warn(
        '[mega-digest] Pass 1 returned no topic_cards — excerpt fallback.',
      );
      if (!heuristicAllowed()) {
        process.exitCode = 2;
        return;
      }
      const md = renderHeuristicFallbackDigest(meta, stats, topSamples);
      const telegramBody =
        `Pass 1 returned no topic_cards — excerpt fallback.\n\n${md}`;
      await sendTextChunks(client, config.outputChat, telegramBody);
      await finalizeAfterSend(db, ids, telegramBody, {
        ...archiveExtrasBase,
        digestKind: 'heuristic_fallback',
        backbone: null,
      });
      return;
    }

    const topicDigest = renderTopicCardDigest(meta, parsed, {
      expandableTopicDetails: config.topicExpandableHtml,
    });

    const markdownArchive = renderTopicCardDigest(meta, parsed, {
      expandableTopicDetails: false,
    }).text;

    if (topicDigest.format === 'html') {
      await sendTextChunks(client, config.outputChat, topicDigest.sections, {
        parseMode: 'html',
      });
    } else {
      await sendTextChunks(client, config.outputChat, topicDigest.text);
    }

    await finalizeAfterSend(db, ids, markdownArchive, {
      ...archiveExtrasBase,
      digestKind: 'full',
      backbone: parsed,
    });
  } finally {
    if (client) {
      await client.disconnect();
    }
    try {
      db.close();
    } catch (_) {
      /* noop */
    }
  }
}

module.exports = { runDigest, validateProviderConfig };
