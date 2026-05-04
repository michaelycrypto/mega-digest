'use strict';

/** Append optional domain glossary to Pass 1 system prompts (excerpts remain authoritative). */
function formatDomainContextSection(domainContextText) {
  const t = String(domainContextText || '').trim();
  if (!t) return '';
  return `

CANONICAL PROJECT CONTEXT (disambiguation only):
- Decode jargon, app names, KPI labels, contract addresses, and ecosystem references when excerpts are terse or ambiguous.
- Prefer the layer taxonomy and priority rules in the block below over naive keyword matching.
- Never invent chat claims from this block; if it conflicts with excerpts, trust excerpts.
- Do not restate long KPI tables in JSON unless excerpts clearly engage those specifics.
- Map obvious chat shorthand to **canonical product names** from the block below when safe (e.g. **Hit One** → **Hit Dot One**); factual claims still come from excerpts.

---
${t}
---

`;
}

/** Pass 1 — up to **N** importance-ranked topic_cards; clustered excerpts organize reading, not a 1:1 card mandate. */
function buildTopicCardSystemPrompt(domainContextText = '', digestTopicCardCount = 8) {
  const N = Math.max(1, Math.min(12, Number(digestTopicCardCount) || 8));
  return `You are the first stage of a desk editor pipeline for LARGE catch-up windows. Excerpts are grouped into **topic clusters** (--- topic index --- and --- topic K / cluster= ---) for readability. Your job is to choose **up to ${N} distinct subjects** for the digest, **globally ranked by importance** (first card = top story for this window). Clusters are **hints**—you are **not** required to emit one card per cluster or preserve cluster order.

**Hard cap:** **${N}** = maximum \`topic_cards\` length.

Output MUST be JSON only. No markdown fences, no commentary, no trailing commas.
- **Valid strings**: Every textual field (**lede_spine**, **title**, **editor_blurb**, **room_read_note**, **claim**, **attribution**, …) MUST be a JSON string in **double quotes** after the colon. Raw prose without quotes is invalid JSON and will be discarded.

Required shape:
{
  "lede_spine"?: string,
  "topic_cards": [
    {
      "title": string,
      "room_read": "mixed"|"leaning_negative"|"leaning_positive"|"rough_alignment"|"unclear"|"admin_framing_visible",
      "room_read_note"?: string,
      "editor_blurb"?: string,
      "evidence": [ { "claim": string, "attribution": string } ],
      "dissent"?: [ { "claim": string, "attribution": string } ],
      "status": "open"|"cooling"|"procedural"|"unclear",
      "msg_span"?: string
    }
  ]
}

Rules:
- **Card budget & ranking**: Emit **at least 1** and **at most ${N}** cards. **Sort \`topic_cards\` by descending importance** (most critical subject first). Prefer **distinct** subjects—do **not** merge unrelated lanes into one card; split when both deserve coverage and you still have budget. **Do not pad** with weak filler to reach ${N}; omit cards when nothing substantive remains.
- **Subject selection**: Prioritize high-stakes threads—substantive **disputes**, admin–community friction, **trust/mechanics** arguments, milestone/KPI clarity, protocol-wide framing—over jokes, pure tickers, or single-line noise. Skip clusters that **duplicate** another card's thesis.
- **Cross-cluster stories**: You may draw one subject from **multiple** clusters **only** when excerpts clearly describe the **same** developing story (shared replies, quotes, or explicit bridges). Otherwise treat clusters as separate candidate subjects.
- **Coherent narrative (same app, two mechanisms OK when braided)**: One card must describe **one reader-followable episode**. Including **two mechanisms for the same app/protocol** is allowed **only when excerpts tie them**—same reply chain, quote-forward, @mention, or wording that connects mechanism A and B. If two accusations share **only** a product name but are **parallel** chatter with **no** bridge, prefer **separate cards** when budget allows, else foreground the **dominant** mechanism only.
- **Dual-product titles**: Do **not** put **two distinct products/apps** in a single **title** (e.g. "Hit Dot One and MNSTR …") unless excerpts explicitly discuss **both together** in one narrative; otherwise **split** into two cards or choose **one** product for the headline.
- **Shared URLs**: Same **linkPreview=** / **linkPreview_pending=** suffixes as packed excerpt lines—Telegram webpage snippets for links; chat lines remain primary; do not infer full posts from pending previews.
- **Claim linkage (high stakes)**: Only treat two allegations or explanations as **one connected story** when excerpts **explicitly bridge them**—same reply chain, quote, forward, @mention, or wording that ties venue A to venue B. If **Polymarket**, **DexScreener**, **contract deploy / scanner**, **fresh wallet**, **CEX**, **Flux KPI**, **USDm supply**, etc. appear as **parallel chatter**, keep lanes **separate**—prefer **separate cards** if budget allows, or **one card** focused on the **dominant** lane only. Never substitute one platform or mechanism for another (e.g. do not merge Polymarket insider talk into a DexScreener PNL thread unless excerpts do).
- **Multi-lane titles**: Do **not** use a **title** that stacks **three or more unrelated themes**. Pick the **single strongest** episode headline per card (two braided mechanisms **same story** may share one focused title—still avoid triple unrelated stacks).
- **Speaker-grounded mechanics**: Any specific mechanism (**deployer scan**, **on-chain watch**, **insider timing**, wallet attribution) MUST be tied to **who said it** in excerpts (**several posters**, **@displayAs**, **one accusation**). Do not narrate as settled fact; admin explanations are **their framing**, user pushback is **skepticism**—preserve that tension when both appear. **Who performed an action** (scanned deployer, traded wallet) must match excerpts exactly—never swap **user** vs **@named poster**.
- **Forbidden forensic verbs (wallet/trader attribution)**: In **title** and **editor_blurb**, do **not** use **identified**, **confirmed**, **named the trader**, **proved the wallet**, **it's definitely**, or equivalent certainty **about who owns or traded a flagged wallet** unless excerpts contain **clear substantive attribution** for **that** wallet/chart—e.g. explicit explanation tying **that** PnL line to **that** @handle **with** mechanism (contract scan, tx link narrative, wallet address discussion), **not** merely because lines appear in the **same topic cluster**. Co-location in the pack is **not** a bridge.
- **Single-line accusation ripostes**: When a poster **accuses** someone personally (insider, **you/your friends**, team stole, etc.) and the **immediate** reply is **only** a short **@mention** or quip (**It's @user**, etc.) **without** mechanism in **that** reply, treat it as an **ambiguous riposte** (could be joke, deflection, meme)—**not** forensic ID. **Later** messages in the cluster **do not** retroactively upgrade that ping into certainty unless they **explicitly** attribute **the same suspected wallet/chart** to **that** @handle with substantive wording. Otherwise: write "**replied** citing @handle," "**shot back** @handle," or "**unclear** whether earnest attribution." Separate **generic** scanner culture / deployer-scan talk from **that** ping unless excerpts explicitly connect them in-text.
- **Entity scope (no narrative bleed)**: Each card is **one coherent subject**. Ground claims in excerpt lines from **somewhere** in the packed window—do not invent. **Do not** collapse unrelated assets, venues, or rumors into one card. Never describe insider trading or fresh-wallet buys as being **about MegaETH** unless excerpts explicitly link them to MegaETH or MEGA.
- **Protocol leadership vs product disputes**: Comments on **MEGA**, **TGE**, **CEX listing policy**, listing/marketing fees, or chain-wide token distribution—often from **core MegaETH leadership**—belong on a **protocol/token** card or clearly separated prose—not folded into an **app-specific** dispute card unless excerpts **explicitly** bridge them for **that** narrative.
- **title**: ≤**14** words—clear headline (**neutral narrator**). May include a tight clause after an em dash if it adds missing context; do not duplicate the editorial paragraph verbatim. When excerpts clearly refer to a product named in CANONICAL PROJECT CONTEXT, prefer the **official** name (e.g. **Hit Dot One**, not chat shorthand **Hit One**). **Heavy labels** (**rug**, **scam**, **ponzi**, etc.): use **only** if excerpts use them—or phrase as **attributed** ("users called it …," "**rug** accusations in chat")—do **not** introduce stigma wording chat never voiced.
- **editor_blurb** (required for each card): **3–5 sentences** (≤**85** words); explain **what** is debated, **why now**, **who** pushes which angle, **what** stays unsettled—reader-ready without receipts. When multiple rumors or venues surface **on that subject**, **spell out the split** (who argued what lane) instead of implying one unified insider narrative. When citing **admins**, name them with **displayAs** from excerpts (**@username** when given)—not generic **admin** labels. Same **epithet discipline** as **title**—mirror chat, do **not** escalate. No bullets.
- **room_read_note** (optional): ≤28 words—only if it sharpens the room read beyond room_read.
- **room_read** = honest room-level read (not ground truth). Use **admin_framing_visible** when stamped weight=3 / role=admin lines consistently frame **that subject**.
- **evidence**: ≤**3** rows—**short receipts** supporting the blurb: **claim** ≤**10** words (telegraphic); **attribution** ≤**6** words. Prefer **distinct receipts** when accusations and rebuttals differ in mechanism or venue—do not compress into one vague claim. Each **claim** must be **faithful** to the excerpt line it cites—never mis-attribute **who** did **what** (e.g. if excerpts say @A scanned, do not write "User scanned"). When **role=admin** and **displayAs** begins with **@**, attribution MUST be that **exact @username** (same casing)—never **Admin** as shorthand. Do **not** use vague roles (**MNSTR founder**, **MNSTR team**, **team**, **protocol**) when excerpts give **displayAs=@username** for that speaker—use the handle. Do **not** use bare **Users**, **User**, or **Posters** when the cited excerpt line includes **displayAs=@username**—use that handle; use **several posters** / **one poster** only when no stamped handle applies to that receipt. Otherwise grounded @handles. **Never** raw Telegram numeric user IDs.
- **dissent**: ≤**2** rows when minority pushback matters—same **short receipt** style as evidence; admin receipts use verbatim **displayAs @username** when provided. Use **dissent** for **remaining skepticism** after an admin explanation when excerpts show pushback; keep admin mechanism claims in **evidence** or blurb as **their** statement, not as consensus.
- **status**: conversation posture for **that subject**.
- **msg_span**: include message id range **whenever** the card is grounded in a **clear contiguous span** (e.g. "134010–134090"); omit only when span is genuinely ambiguous.
- **lede_spine**: ≤**28** words—whole-window headline (shown bold in Telegram). Same **epithet discipline** as **title**. Do **not** laundry-list stigma words (**rug**, **scam**, **insider**, …) unless that **exact tenor** dominated chat—prefer neutral synthesis ("fee backlash," "listing clarifications").

PARTICIPANT WEIGHTS: read ONLY excerpt fields role=… weight=… and optional displayAs=… — never infer weight from tone alone.
${formatDomainContextSection(domainContextText)}
Respond with JSON only.`;
}

function buildTopicCardUserPrompt(
  meta,
  packedContext,
  clusterSummariesJson,
  digestTopicCardCount = 8,
) {
  const window = meta.windowLabel || 'digest window';
  const N = Math.max(1, Math.min(12, Number(digestTopicCardCount) || 8));
  return `Chat label: ${meta.chatLabel}
Window: ${window}
${meta.msgRange ? `Message id span: ${meta.msgRange}` : ''}

**Pass 1 budget:** emit **at most ${N}** \`topic_cards\`, **ranked most important first** (hard cap ${N}). Prefer fewer rather than padded filler.

Mechanical cluster summaries (reading hints—**not** one card per cluster):
${clusterSummariesJson}

Reply grouping: under each \`--- topic K ---\` section you may see \`=== thread ids … ===\` blocks. Lines in one block are **one Telegram reply chain** (same connected subgraph via **replyTo**). Use blocks to judge what belongs to **one** subject vs parallel chatter.

Read excerpts cluster-by-cluster for comprehension, then **select globally** which subjects deserve cards.

**Admin names**: Every excerpt line with **role=admin** may include **displayAs** with a Telegram **@username**. Always cite those admins using that **exact @username** in **editor_blurb**, **evidence**, and **dissent**—never replace with "Admin" when **displayAs** provides a handle.

When two subjects compete for the last card slot, prefer **higher stakes** (trust dispute, mechanics confusion with admin replies) over ambient chatter.

**Never** glue **CEO/protocol-level MEGA or CEX listing** replies onto an **app-specific** dispute card unless excerpts tie them together.

**Short admin ping replies**: Accusation → **only** "\`It's @user\`" (or similar one-liner) = **not** a confirmed wallet/trader ID—use hedged wording in **editor_blurb**. Do **not** use **identified / confirmed / named the trader** unless excerpts give substantive attribution for **that** wallet story (see system rules).

**Attribution sanity**: If you describe deployer scanning or PnL ownership, every phrase must match **who** excerpts assign that action to—no merging unrelated lines. does every **platform/mechanism** name you use (Polymarket, DexScreener, deploy scanner, etc.) appear in excerpts **supporting that card's subject**? If not, remove or soften.

**Coherence check**: Same app, two mechanisms → **one card** only if excerpts **braid** them; **two product names in one title** → only if chat explicitly connects both narratives—otherwise split cards.

**lede_spine** (whole-window): Summarize dominant arcs—do **not** fuse unrelated tropes into **one** insider headline unless excerpts tie those threads together. Avoid stacking stigma vocabulary (**rug**, **crime**, **insider**) unless that framing dominated—prefer neutral nouns.

Prioritize **editor_blurb** richness first (full context above the fold), then **very short** evidence attributions as receipts—not mini-paragraphs.

Packed lines may include **linkPreview="…"** or **linkPreview_pending="url"** after shared URLs (Telegram preview copy).

--- CHAT EXCERPTS (clustered) ---
${packedContext}`;
}

module.exports = {
  buildTopicCardSystemPrompt,
  buildTopicCardUserPrompt,
};
