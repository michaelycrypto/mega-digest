'use strict';

/**
 * Participant weights for excerpt packing and Pass 1 prompts.
 *
 * Keys MUST match the `user=` field in packed lines exactly:
 * - GramJS ingest: numeric Telegram user id as string (see dry-run output).
 * - HTML export: display name from export `from_name`.
 *
 * Refresh admins from the digest chat:
 *   npm run sync-admin-weights
 */
module.exports = {
  "123456789": {
    role: "admin",
    weight: 3,
    note: "Example — replace key with real senderKey from npm run since-2h --dry-run",
  },
  "555444333": {
    role: "regular",
    weight: 1,
    note: "Explicit baseline (optional — omit entries to default weight 1)",
  },
  "715553006": {
    role: "admin",
    weight: 3,
    note: "Telegram supergroup admin — Heisenbruh | MegaETH — @heisenbruhhh",
  },
  "962019597": {
    role: "admin",
    weight: 3,
    note: "Telegram supergroup admin — da-bing MegaETH — @dabing_SK",
  },
  "964900185": {
    role: "admin",
    weight: 3,
    note: "Telegram supergroup admin — namik // mega-chef — @namikm",
  },
  "987654321": {
    role: "builder",
    weight: 2,
    note: "Elevated on-topic signal",
  },
  "1537555580": {
    role: "admin",
    weight: 3,
    note: "Telegram supergroup admin — jawz — @jawzinshallah",
  },
  "1975355288": {
    role: "admin",
    weight: 3,
    note: "Telegram supergroup admin — BREAD — @OxBreadguy",
  },
  "5373033171": {
    role: "admin",
    weight: 3,
    note: "Telegram supergroup admin — moonshot — @Moonshot21",
  },
  "6971209997": {
    role: "admin",
    weight: 3,
    note: "Telegram supergroup admin — Artemis | MegaETH — @mega_artemis",
  },
  "7171505193": {
    role: "admin",
    weight: 3,
    note: "Telegram supergroup admin — Alex|∑: — @alexjultz",
  },
  "Known Skeptic DisplayName": {
    role: "known_skeptic",
    weight: 2,
    note: "HTML export display-name key example",
  },
};
