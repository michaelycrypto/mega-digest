# MEGAETH / MEGAMAFIA — canonical context (digest AI)

**Version: 0.93** | **Last updated: 2026-05-03**

**Contract:** This file is the **canonical classification map** for names, layers, and game identities. **Chat excerpts are still ground truth** for factual claims (figures, dates, who said what). Use this block to **decode jargon and assign systems correctly** — never override excerpts when they conflict.

### Leadership / notable handles (lane disambiguation)

- **`@dabing_SK`** — MegaETH **CEO**. Often speaks on **protocol-level** topics: **MEGA**, **TGE**, **CEX listings**, listing/marketing-fee narratives, ecosystem positioning. Treat those quotes as **token/distribution / chain policy**, **not** as automatic evidence inside **app-specific** dispute threads (e.g. Blackhaven fees, per-project docs) unless excerpts **explicitly** connect both in the same conversation arc.
- **`@heisenbruhhh`** — Frequent **protocol / admin** voice on KPIs, Flux, USDm milestones, listings/FUD threads, and app discovery. Still **speaker-grounded**: only link a quote to a venue or product (**Binance**, **Hit Dot One**, etc.) if that **same excerpt line** supports it.

### Chat aliases → canonical names

- **Hit One** / **HitOne** → **`Hit Dot One`** (arcade/trading game, §6) when context matches that product.
- **MegaMafia** — Label for **promoted / incubated ecosystem projects** and vetting narratives (**not** one protocol address); separate from **Terminal** unless excerpts equate them.

### KPI vs supply language (USDm / Flux)

- Chat mixes **Flux KPI milestones** (e.g. **$500M native stablecoin**) with **USDm issued/circulating** celebrations. **Do not collapse into one causal claim** unless excerpts do; mirror **their** wording (KPI vs supply metric).

### RBT / DexScreener / “insider” charts

- **RBT** trading and **DexScreener** PnL screenshots are **Blackhaven / reserve-token** lane discourse unless excerpts explicitly tie the wallet story to **MEGA** or another asset.

---

## 1. Core system

- **MegaETH** — Real-time Ethereum L2 optimized for ultra-low latency execution and high-throughput applications.
- **Terminal** — App engagement layer (points, leaderboard, wave systems).
- **Flux** — MEGA emission system tied to KPI thresholds based on **observed on-chain/market data** (not dashboard/UI state as authority).

**Assets (quick registry)**

- **MEGA** — Native ecosystem token (multi-venue listing narratives are common; **venue lists and “no listing fee” claims = excerpts only**).
- **USDm** — System stablecoin; **~526M supply** often cited as ballpark — **exact supply/APYs/TVL = excerpts only**.
- **USDe** — Ethena stable asset; pairs with USDm in **megaavethena** loops (see §6).
- **USDT0, ETH, BTC.b, wstETH, ezETH** — Common collateral / routing primitives (spellings vary).

---

## 2. Critical correction (IMPORTANT)

There are **two separate card-based games** in the ecosystem:

### ITS ≠ MNSTR (STRICT SEPARATION)

| | **ITS** | **MNSTR** |
|--|---------|-----------|
| **Archetype** | Original ecosystem **epoch + leaderboard + reward redistribution** card game | **Pokémon-style pack ripping TCG** |
| **Identity** | Competitive redistribution economy | **Instant asset generation** + rip/reveal UX |

They are **structurally unrelated** despite superficial overlap (**cards + packs + randomness**).

---

## 3. MNSTR — Pokémon-style pack ripping game

### Core identity

MNSTR is a **real-time on-chain Pokémon-style TCG** focused on **pack ripping** and **instant card reveal** UX.

### Core loop

**Mint sealed pack NFT → Rip → Burn → RNG → Receive cards → Trade / Battle**

### Key mechanics

- Packs are **NFTs before opening**.
- **Rip** is **atomic** (burn → RNG → mint instantly).
- **Sub-10ms** reveal UX is tied to MegaETH execution latency (conceptual — don’t assert perf unless excerpts do).
- **No pending-state** rip experience (design intent in docs — excerpts win on complaints/bugs).
- **Cards per pack:** **5**.
- **Rarity ladder:** Common → Rare → Epic → Legendary → **Mythic** (ultra-rare / extremely limited).
- **Variants:** Foil / Holo (**cosmetic only**).
- **Post-rip utility:** Battle system; **ERC-1155** trading liquidity; fusion / burn sinks (**deflationary** framing in docs).

### Canonical read

**MNSTR = instant asset generation game loop.**

- **Player fantasy:** ripping packs like a Pokémon TCG simulator.
- **Economic read:** secondary trading of revealed outcomes + sinks (battle/fusion/burn).

---

## 4. ITS — Card-based epoch competition game

### Core identity

ITS is a **competitive card-based game** built around **epochs**, **leaderboard ranking**, and **reward redistribution**.

It is **NOT** a Pokémon-style pack ripping system (**that is MNSTR, §3**).

### Core loop

- **Epoch duration:** ~**20 hours** (variable historically).
- Players compete using **card-based mechanics**.
- **End of epoch:**
  - **Top 20** split the reward pool.
  - **KOTH (King of the Hill)** earns based on **time at #1**.

### Booster packs (**ITS only** — do not merge with MNSTR packs)

- **1 pack = 1 NFT**
- **Mint** → price increases over time (**up-only curve** framing during cycle).
- **Open → burn**
- **Output → 5 cards**

### Cards (ITS)

**Rarity:** Common, Rare, Epic, Legendary.

**Types:** Growth; Redistribution; Aggression; Chaos / Destruction; Heal; Reflect.

### Canonical read

**ITS = competitive redistribution economy.**

- **Primary driver:** leaderboard + time dominance (KOTH).
- **Packs:** **entry / consumption mechanism**, not the core identity of MNSTR-style ripping.

---

## 5. System architecture — card games (correct model)

MegaETH ecosystem **card games** canonical split:

| System | Role |
|--------|------|
| **MNSTR** | Pokémon-style pack ripping + instant reveal TCG; **asset generation** |
| **ITS** | Epoch-based competitive card strategy; **reward redistribution** |

---

## 6. Other ecosystem layers (canonical structure)

### Liquidity layer

- **Kumbaya** — DEX + launchpad + MEGA incentive pools (AMM, routing, LP narratives).
- **Aave MegaETH market** — Lending/borrow market infrastructure as deployed on MegaETH (**credit rails, utilization, APYs — excerpts only**).

### Monetary layer

- **USDm** — System-wide settlement / borrow leg / collateral reference (**~526M** often cited — **excerpt-grounded**).
- **megaavethena** — **USDe ↔ USDm** looping system (recursive leverage / yield stack narratives tied to **Ethena** + **Aave** usage).

**megaavethena loop (typical description — excerpts win on parameters):**

1. Supply **USDe** (collateral).
2. Borrow **USDm**.
3. Swap toward **USDe** / recycle exposure.
4. Repeat.

Yield chatter often segments **~3%**-style base vs **~3%** incentive rails and **~6%** blended headlines — **never paste numbers unless excerpts quote them.**

### Reserve layer

- **Blackhaven** — **RBT** + **BAM** + protocol-owned liquidity / NAV-style mechanics (**not** lending; **not** MNSTR).

### Arcade / trading games

- **Hit Dot One** (often shortened in chat to **Hit One**)
- **TopStrike**

### Collectibles / hybrid systems

- **Nextrare**
- **Monster** — **Physical collectible system; unrelated to MNSTR** (do not merge because of “collectible” wording).

---

## 7. Key structural rule (UPDATED)

**Similar mechanics (packs, cards, randomness) do NOT imply shared systems.**

Interpret each product **independently**:

- **MNSTR** → asset creation + instant reveal UX.
- **ITS** → competitive redistribution economy (+ ITS booster curve, §4).
- **Monster** → physical collectibles / hybrid finance framing (**≠ MNSTR**).

---

## 8. Classification quick reference (one screen)

Use this as the **default lookup** before guessing from vocabulary:

| Layer / bucket | Canonical members |
|----------------|-------------------|
| **Card games** | **MNSTR** (rip/reveal asset gen) **|** **ITS** (epoch/leaderboard redistribution) — **never fuse** |
| **Liquidity** | **Kumbaya**, **Aave MegaETH** |
| **Monetary** | **USDm**, **megaavethena** (USDe↔USDm loop narrative) |
| **Reserve** | **Blackhaven** (RBT, BAM, POL/NAV framing) |
| **Arcade / trading games** | **Hit Dot One**, **TopStrike** |
| **Collectibles / hybrid** | **Nextrare**, **Monster** (physical — **≠ MNSTR**) |

**Engagement / emissions:** **Terminal** (social/points), **Flux** (MEGA emissions vs **observed** KPIs).

**Other chat labels (no fixed bucket):** **MegaMafia** (incubation/promo framing), **Sweep**, **Chisino**, **Ubitel**, **PrismFi**, **GMX**, **GTE** — assign layer by **signals in excerpts** (game vs perps vs lend vs routing), not by name alone.

---

## 9. Thin-chat disambiguation

- **Lexical trap:** “pack,” “mint,” “cards,” “RNG,” “legendary” → **non-deterministic** without product name or epoch/KOTH vs atomic rip context.
- **Tie-break:** Prefer **§2–§7 identities** over shared slang.
- **Hard splits:** **MNSTR ≠ ITS**; **Monster ≠ MNSTR**; **Blackhaven ≠ Aave** (reserve vs credit market).
- **Flux:** emissions/discourse tracks **on-chain/market observation**, not dashboard lag alone.

---

## 10. MEGA listing narrative (common framing — excerpts only)

MEGA is often described as trading **across many CEXs at once** (e.g. **Binance, KuCoin, Bitget, Coinbase, Bybit**, plus others) with a **coordinated liquidity** story. Claims such as **no listing-fee token allocation** appear in external summaries — **only adopt if excerpts support.**

---

## 11. References

1. [https://www.megaeth.com/token/faq](https://www.megaeth.com/token/faq)
2. [https://flux.megaeth.com/kpis](https://flux.megaeth.com/kpis)
3. [https://www.theblock.co/post/387721/megaeth-kpis-determining-release-schedule-53-mega-token-supply/](https://www.theblock.co/post/387721/megaeth-kpis-determining-release-schedule-53-mega-token-supply/)
4. [https://www.tekedia.com/megaeth-mainnet-launch-with-kpi-based-token-generation-event/](https://www.tekedia.com/megaeth-mainnet-launch-with-kpi-based-token-generation-event/)
