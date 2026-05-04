# mega-digest

Scheduled digest of a high-volume Telegram group: pulls **new** messages with GramJS (same stack and session pattern as a local **riddlebot** install), ranks and packs excerpts into **deterministic topic clusters**, runs one **topic-cards JSON** LLM pass, validates with Zod, renders **topic cards** for Telegram (optional expandable HTML blocks), and mirrors each posted run under **`digests/`** by default (Markdown + YAML frontmatter; optional backbone JSON). Override **`DIGEST_ARCHIVE_DIR`** or set it to **`off`** to disable.

## Setup

```bash
cd mega-digest
cp .env.example .env
# Edit .env — minimum: API_ID, API_HASH, DIGEST_CHAT_ID, session + one provider key
npm install
```

**Session:** reuse riddlebot authorization:

- Copy `SESSION_ID` into `.env`, or
- Symlink/copy `session.json` from `~/riddlebot/session.json`, or set `SESSION_FILE=/home/riddlebot/session.json`.

First connection must already be authorized (log in once via riddlebot or another GramJS tool).

## Commands

```bash
# Full run: fetch → cluster+pack → summarize (topic_cards JSON) → send → advance SQLite cursor (+ optional archive)
npm run run

# Rolling window: summarize roughly the last N hours only (SQLite cursor unchanged unless you pass --advance-cursor)
npm run run -- --since-hours 2
npm run since-2h

# No LLM; prints stats + ranked preview + packed context
npm run dry-run
npm run run -- --dry-run --since-hours 2

# Models available to your Cursor API key (Ultra / team key)
npm run list-cursor-models
```

CLI equivalents: `node src/cli.js --dry-run`, `node src/cli.js run`, `node src/cli.js run --since-hours 3`, `node src/cli.js run --since-hours=3 --advance-cursor`, `node src/cli.js list-cursor-models`.

**Cursor Ultra:** set `SUMMARIZER_PROVIDER=cursor` and add `CURSOR_API_KEY` from [Cursor Dashboard](https://cursor.com/dashboard) (Cloud Agents / API). Usage is billed through your Cursor subscription. Use `npm run list-cursor-models` to see model IDs; `CURSOR_MODEL_ID=auto` is usually fine.

## Summarizer providers

| `SUMMARIZER_PROVIDER` | Credentials | Notes |
|----------------------|-------------|--------|
| `openai_compat` (default) | `OPENAI_API_KEY` (+ optional `OPENAI_BASE_URL`, `OPENAI_MODEL`) | Native OpenAI **or** Z.AI GLM via OpenAI-compatible endpoint ([Z.AI docs](https://docs.z.ai/guides/develop/openai/python)). **GLM Coding Pro** uses `OPENAI_BASE_URL=https://api.z.ai/api/coding/paas/v4/` (not `/api/paas/v4/`). Models such as `glm-4.7` need a generous **`OPENAI_MAX_TOKENS`** (e.g. `65536`) because reasoning can consume tokens before visible `content`. Set `FORCE_JSON_MODE=0` if the provider rejects `json_object` mode. |
| `anthropic` | `ANTHROPIC_API_KEY`, optional `ANTHROPIC_MODEL` | Claude Messages API. |
| `cursor` | `CURSOR_API_KEY`, optional `CURSOR_MODEL_ID` (`auto` or id from `list-cursor-models`) | Uses `@cursor/sdk` `Agent.prompt` against `CURSOR_DIGEST_CWD` (defaults to this repo). Heavier than plain chat APIs; best when you explicitly want Composer-class models. |

Recommendation: use **GLM or OpenAI-compatible chat** for hourly/daily digest volume; use **Cursor** selectively.

## Cron (Linux / server)

Set the app directory to match your deploy path (clone + `npm install` there, copy `.env` and session state outside git):

```bash
export MEGA_DIGEST_ROOT=/opt/mega-digest   # example; use your real path
```

Hourly:

```cron
0 * * * * cd /opt/mega-digest && /usr/bin/node src/cli.js >> /var/log/mega-digest.log 2>&1
```

Daily at 08:00:

```cron
0 8 * * * cd /opt/mega-digest && /usr/bin/node src/cli.js >> /var/log/mega-digest.log 2>&1
```

Replace `/opt/mega-digest` and the log file path with your server layout. Use `npm run run` if you prefer npm as the entrypoint.

## Behavior

- **`DIGEST_CHAT_ID` guard:** After Telegram resolves the peer, the run checks that your configured id matches GramJS’s canonical peer id (e.g. `-2254209122` vs `-1002254209122` for the same megagroup). If they don’t match, the process exits with an error instead of digesting the wrong chat.
- **`--since-hours` reruns:** `run --since-hours 2` summarizes roughly the last 2 hours of Telegram traffic **without** updating `mega-digest-state.db` (unless you add **`--advance-cursor`**).
- State file [`mega-digest-state.db`](./mega-digest-state.db) stores `last_message_id` per `DIGEST_CHAT_ID` so each run only processes **new** traffic (up to `DIGEST_FETCH_LIMIT` messages).
- Deterministic pipeline: noise gates, scoring, reply-graph **topic clustering**, per-cluster excerpt packing within a character budget, then Pass 1 returns **`topic_cards`** (+ optional **`lede_spine`**).
- Empty or invalid **`topic_cards`** after parse (when heuristic fallback stays enabled) posts a ranked **excerpt fallback** instead of cards.
- **Archive (default `./digests` at repo root):** Writes `digests/YYYY/MM/DD/digest-<utc-time>Z_<first>-<last>.md` after each posted run. Omit **`DIGEST_ARCHIVE_DIR`** to use that folder; set **`DIGEST_ARCHIVE_DIR=off`** (or `none` / `0` / `false`) to disable. **`DIGEST_ARCHIVE_WRITE_BACKBONE=0`** skips sibling `.backbone.json`. Dry runs do not write files.
- Model output is validated with Zod; Telegram delivery is chunked under the MTProto character limit (~4096 per message block).

## Security

Do not commit `.env`, `session.json`, or `mega-digest-state.db`. Use `DIGEST_DEBUG_LOG_BODIES=1` only locally—logs include chat excerpts.
