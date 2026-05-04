'use strict';

const fs = require('fs');
const path = require('path');

require('dotenv').config();

const { loadUserWeights } = require('./userWeightsLoad.js');

function readSecretFile(filePath) {
  if (!filePath) return undefined;
  try {
    return fs.readFileSync(filePath, 'utf8').trim();
  } catch {
    return undefined;
  }
}

/** Optional Markdown/text injected into Pass 1 system prompts (excerpt-grounded rules still apply). */
function loadDomainContextText(cwd, envPath, maxChars) {
  const raw = envPath != null && String(envPath).trim() ? String(envPath).trim() : '';
  const resolved = raw
    ? path.resolve(cwd, raw)
    : path.join(cwd, 'context', 'domain-context.md');
  try {
    if (!fs.existsSync(resolved)) {
      if (raw) {
        console.warn(`[mega-digest] DIGEST_DOMAIN_CONTEXT_PATH missing: ${resolved}`);
      }
      return '';
    }
    let t = fs.readFileSync(resolved, 'utf8').trim();
    if (maxChars > 0 && t.length > maxChars) {
      console.warn(
        `[mega-digest] Domain context truncated ${t.length} → ${maxChars} chars (DIGEST_DOMAIN_CONTEXT_MAX_CHARS)`,
      );
      t = t.slice(0, maxChars);
    }
    return t;
  } catch (e) {
    console.warn('[mega-digest] Domain context load error:', e.message);
    return '';
  }
}

function req(name, fallback = undefined) {
  const v = process.env[name];
  if (v === undefined || v === '') return fallback;
  return v;
}

function reqInt(name, fallback) {
  const v = req(name);
  if (v === undefined) return fallback;
  const n = parseInt(v, 10);
  return Number.isFinite(n) ? n : fallback;
}

function loadConfig(opts = {}) {
  const pipelineOnly = opts.pipelineOnly === true;

  const apiId = reqInt('API_ID');
  const apiHash = req('API_HASH');
  const digestChatId = req('DIGEST_CHAT_ID');
  const outputChat = req('DIGEST_OUTPUT_CHAT', 'me');

  if (!pipelineOnly) {
    if (!apiId || !apiHash) {
      throw new Error('Missing API_ID or API_HASH');
    }
    if (!digestChatId) {
      throw new Error('Missing DIGEST_CHAT_ID (group username or numeric id)');
    }
  }

  const summarizerProvider = (
    req('SUMMARIZER_PROVIDER', 'openai_compat') || 'openai_compat'
  ).toLowerCase();

  const allowedProviders = ['openai_compat', 'anthropic', 'cursor'];
  if (!allowedProviders.includes(summarizerProvider)) {
    throw new Error(
      `Invalid SUMMARIZER_PROVIDER "${summarizerProvider}". Use one of: ${allowedProviders.join(', ')}`,
    );
  }

  const sessionFile =
    req('SESSION_FILE', require('path').join(process.cwd(), 'session.json')) ||
    require('path').join(process.cwd(), 'session.json');

  const stateDb =
    req('DIGEST_STATE_DB', require('path').join(process.cwd(), 'mega-digest-state.db')) ||
    require('path').join(process.cwd(), 'mega-digest-state.db');

  const fetchLimit = reqInt('DIGEST_FETCH_LIMIT', 5000);
  const topN = reqInt('DIGEST_TOP_N', 120);
  const maxPackChars = reqInt('DIGEST_MAX_PACK_CHARS', 120000);
  const packMaxMsgChars = reqInt('DIGEST_PACK_MAX_MSG_CHARS', 480);
  const threadDepth = reqInt('DIGEST_THREAD_DEPTH', 6);
  const packScoreFloorRaw = req('DIGEST_PACK_SCORE_FLOOR');
  const packScoreFloor =
    packScoreFloorRaw === undefined || packScoreFloorRaw === ''
      ? null
      : (() => {
          const n = parseInt(packScoreFloorRaw, 10);
          return Number.isFinite(n) ? n : null;
        })();
  const packOrder = (req('DIGEST_PACK_ORDER', 'priority') || 'priority').toLowerCase();
  const packReplyGroups = req('DIGEST_PACK_REPLY_GROUPS', '1') !== '0';
  const digestLinkPreview = req('DIGEST_LINK_PREVIEW', '1') !== '0';
  const cursorCwd = req('CURSOR_DIGEST_CWD', process.cwd());

  const archiveRaw = process.env.DIGEST_ARCHIVE_DIR;
  let digestArchiveDir;
  if (archiveRaw === undefined) {
    digestArchiveDir = 'digests';
  } else {
    const t = String(archiveRaw).trim();
    if (t === '' || /^(?:0|off|none|false)$/i.test(t)) digestArchiveDir = '';
    else digestArchiveDir = t;
  }

  const digestArchiveWriteBackbone =
    req('DIGEST_ARCHIVE_WRITE_BACKBONE', '1') !== '0';

  const maxTopicClusters = Math.max(
    2,
    Math.min(12, reqInt('DIGEST_MAX_TOPIC_CLUSTERS', 10)),
  );
  /** Pass 1: max distinct subjects in digest (importance-ranked); not tied to cluster count. */
  const digestTopicCardCount = Math.max(
    1,
    Math.min(12, reqInt('DIGEST_TOPIC_CARD_COUNT', 8)),
  );
  const topicPackFloorChars = Math.max(
    400,
    reqInt('DIGEST_TOPIC_PACK_FLOOR_CHARS', 2500),
  );
  const topicHeaderReserveChars = Math.max(
    200,
    reqInt('DIGEST_TOPIC_HEADER_RESERVE_CHARS', 900),
  );

  const topicExpandableHtml =
    req('DIGEST_TOPIC_EXPANDABLE_HTML', '1') !== '0';

  const openaiDirectKey = req('OPENAI_API_KEY');
  const zaiKey = req('ZAI_API_KEY') || req('ZHIPU_API_KEY');
  const openaiBaseURL = req('OPENAI_BASE_URL', undefined);
  const usesZaiEndpoint = Boolean(
    openaiBaseURL && openaiBaseURL.includes('z.ai'),
  );
  const openaiApiKey = usesZaiEndpoint
    ? zaiKey || openaiDirectKey
    : openaiDirectKey || zaiKey;
  const openaiDirectFallbackKey =
    usesZaiEndpoint && openaiDirectKey ? openaiDirectKey : undefined;
  const openaiModel = req(
    'OPENAI_MODEL',
    usesZaiEndpoint ? 'glm-5.1' : 'gpt-4o-mini',
  );
  const openaiFallbackModel = req('OPENAI_FALLBACK_MODEL', 'gpt-4o-mini');
  const openaiMaxTokens = reqInt('OPENAI_MAX_TOKENS', 32768);
  const openaiTemperatureRaw = req('OPENAI_TEMPERATURE');
  let openaiTemperature = 0.25;
  if (openaiTemperatureRaw !== undefined && openaiTemperatureRaw !== '') {
    const t = parseFloat(openaiTemperatureRaw);
    if (Number.isFinite(t)) openaiTemperature = Math.min(2, Math.max(0, t));
  }

  const anthropicApiKey = req('ANTHROPIC_API_KEY');
  const anthropicModel = req('ANTHROPIC_MODEL', 'claude-3-haiku-20240307');

  const cursorApiKey =
    req('CURSOR_API_KEY') || readSecretFile(req('CURSOR_API_KEY_FILE'));
  const cursorModelId = req('CURSOR_MODEL_ID', 'auto');

  const phoneNumber = req('PHONE_NUMBER', '');

  let userWeights;
  const weightsEnv = req('DIGEST_USER_WEIGHTS_PATH');
  let weightsResolved = null;
  if (weightsEnv) {
    weightsResolved = path.resolve(process.cwd(), weightsEnv);
    if (!fs.existsSync(weightsResolved)) {
      console.warn(
        `[mega-digest] DIGEST_USER_WEIGHTS_PATH not found (${weightsResolved}); using default userWeights.js`,
      );
      weightsResolved = null;
    }
  }
  try {
    userWeights = loadUserWeights(weightsResolved);
  } catch (e) {
    console.error('[mega-digest] userWeights load error:', e.message);
    throw e;
  }

  const cwd = process.cwd();
  const domainContextMaxChars = Math.max(0, reqInt('DIGEST_DOMAIN_CONTEXT_MAX_CHARS', 80000));
  const domainContextText = loadDomainContextText(
    cwd,
    req('DIGEST_DOMAIN_CONTEXT_PATH'),
    domainContextMaxChars,
  );

  return {
    apiId: apiId || 0,
    apiHash: apiHash || '',
    phoneNumber,
    digestChatId: digestChatId || 'html-export',
    outputChat,
    sessionFile,
    stateDb,
    fetchLimit,
    topN,
    maxPackChars,
    packMaxMsgChars,
    threadDepth,
    packScoreFloor,
    packOrder,
    packReplyGroups,
    digestLinkPreview,
    summarizerProvider,
    openaiApiKey,
    openaiBaseURL,
    openaiModel,
    openaiTemperature,
    openaiDirectFallbackKey,
    openaiFallbackModel,
    openaiMaxTokens,
    anthropicApiKey,
    anthropicModel,
    cursorApiKey,
    cursorModelId,
    cursorCwd,
    debugLogBodies: req('DIGEST_DEBUG_LOG_BODIES', '0') === '1',
    userWeights,
    digestArchiveDir,
    digestArchiveWriteBackbone,
    maxTopicClusters,
    digestTopicCardCount,
    topicPackFloorChars,
    topicHeaderReserveChars,
    topicExpandableHtml,
    domainContextText,
  };
}

module.exports = { loadConfig };
