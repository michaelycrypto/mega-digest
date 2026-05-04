'use strict';

const fs = require('fs');
const path = require('path');

require('dotenv').config();

const { loadConfig } = require('./config.js');
const { connectTelegram, fetchDigestChatAdmins } = require('./telegram.js');
const { validateUserWeights, DEFAULT_WEIGHTS_PATH } = require('./userWeightsLoad.js');

function resolveWeightsFilePath() {
  const envPath = process.env.DIGEST_USER_WEIGHTS_PATH;
  if (envPath) {
    const abs = path.resolve(process.cwd(), envPath);
    if (fs.existsSync(abs)) return abs;
  }
  return DEFAULT_WEIGHTS_PATH;
}

function displayAsFromAdmin(a) {
  const un = a.username && String(a.username).trim();
  if (un) {
    const u = un.replace(/^@+/, '').replace(/[\r\n:]+/g, '');
    if (u) return `@${u}`.slice(0, 80);
  }
  if (a.displayName && String(a.displayName).trim()) {
    return String(a.displayName).trim().replace(/[\r\n:]+/g, ' ').slice(0, 80);
  }
  return undefined;
}

function adminNote(a) {
  const parts = ['Telegram supergroup admin'];
  if (a.displayName) parts.push(a.displayName);
  if (a.username) parts.push(`@${a.username}`);
  return parts.join(' — ');
}

function formatWeightsModule(weights) {
  const keys = Object.keys(weights).sort((a, b) =>
    a.localeCompare(b, undefined, { numeric: true }),
  );
  const lines = keys.map((k) => {
    const v = weights[k];
    const keyLit = JSON.stringify(k);
    const role = JSON.stringify(v.role);
    const weight = Number(v.weight);
    const noteLine =
      typeof v.note === 'string' && v.note.trim()
        ? `\n    note: ${JSON.stringify(v.note.trim())},`
        : '';
    const displayLine =
      typeof v.displayAs === 'string' && v.displayAs.trim()
        ? `\n    displayAs: ${JSON.stringify(v.displayAs.trim())},`
        : '';
    return `  ${keyLit}: {\n    role: ${role},\n    weight: ${weight},${noteLine}${displayLine}\n  },`;
  });

  return `'use strict';

/**
 * Participant weights for excerpt packing and Pass 1 prompts.
 *
 * Keys MUST match the \`user=\` field in packed lines exactly:
 * - GramJS ingest: numeric Telegram user id as string (see dry-run output).
 * - HTML export: display name from export \`from_name\`.
 *
 * Refresh admins from the digest chat:
 *   npm run sync-admin-weights
 */
module.exports = {
${lines.join('\n')}
};
`;
}

function parseArgv(argv) {
  return {
    dryRun: argv.includes('--dry-run'),
    includeBots: argv.includes('--include-bots'),
  };
}

async function syncAdminWeights(argv) {
  const { dryRun, includeBots } = parseArgv(argv);
  const config = loadConfig();
  const weightsPath = resolveWeightsFilePath();

  const resolvedWeights = path.resolve(weightsPath);
  delete require.cache[resolvedWeights];
  let rawExisting;
  try {
    rawExisting = require(resolvedWeights);
  } catch (e) {
    console.error(`Failed to load ${weightsPath}:`, e.message);
    process.exit(1);
  }
  const existing = validateUserWeights(rawExisting);

  const client = await connectTelegram(config);
  try {
    const admins = await fetchDigestChatAdmins(client, config.digestChatId, {
      skipBots: !includeBots,
    });
    if (admins.length === 0) {
      console.warn(
        'No admins returned (check DIGEST_CHAT_ID, permissions, or try --include-bots).',
      );
      return;
    }

    const merged = { ...existing };
    for (const a of admins) {
      const row = {
        role: 'admin',
        weight: 3,
        note: adminNote(a),
      };
      const da = displayAsFromAdmin(a);
      if (da) row.displayAs = da;
      merged[a.userId] = row;
    }

    console.log(
      JSON.stringify(
        {
          weightsFile: weightsPath,
          adminsSynced: admins.length,
          dryRun,
          userIds: admins.map((x) => x.userId),
        },
        null,
        2,
      ),
    );

    if (dryRun) {
      console.log('\n--dry-run: not writing. Drop flag to update the weights file.');
      return;
    }

    fs.writeFileSync(weightsPath, formatWeightsModule(merged), 'utf8');
    console.log(`\nUpdated ${weightsPath} (${Object.keys(merged).length} entries).`);
  } finally {
    await client.disconnect();
  }
}

module.exports = { syncAdminWeights, resolveWeightsFilePath };
