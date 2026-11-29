// Radar model for token-radar-01.
//
// The snapshot is a frozen DefiLlama protocol list. This module turns it into
// a ranked board of protocols that record no token yet, plus the live-token
// protocols set aside for the dashboard's second tab. Nothing here names a
// protocol: every decision comes from the snapshot's own figures.

export interface SnapProtocol {
  slug: string;
  name: string;
  category: string | null;
  chains: string[];
  tvl_usd: number;
  change_7d: number | null;
  mcap_usd: number | null;
  listed_at: string | null;
  gecko_id: string | null;
  symbol: string | null;
}

export interface SnapFile {
  as_of: string;
  source: string;
  floor_usd: number;
  protocols: SnapProtocol[];
  watchlist: string[];
}

export interface ModelParts {
  base_multiple: number;
  growth_pct: number;
  growth_multiplier: number;
  maturity_multiplier: number;
  breadth_multiplier: number;
  age_days: number;
}

export interface BoardRow {
  rank: number;
  slug: string;
  name: string;
  category: string | null;
  chains: string[];
  tvl_usd: number;
  change_7d: number | null;
  mcap_usd: null;
  age_days: number;
  scope: "watchlist" | "early";
  token_status: "pre-token";
  implied_value_usd: number;
  model: ModelParts;
  farm_steps: string[];
}

export interface LiveRow {
  slug: string;
  name: string;
  category: string | null;
  chains: string[];
  tvl_usd: number;
  change_7d: number | null;
  mcap_usd: number | null;
  symbol: string | null;
}

export interface BoardBuild {
  rows: BoardRow[];
  live: LiveRow[];
  meta: {
    as_of: string;
    floor_usd: number;
    total_protocols: number;
    watchlist_count: number;
    rankable_count: number;
    live_count: number;
  };
}

// Categories that mark a wrapped, staked or bridged product of a token that
// already trades. A protocol in one of these cannot be a launch that has not
// happened yet, whatever its size.
const BLOCKED_CATEGORIES = new Set([
  "Bridge",
  "Canonical Bridge",
  "Liquid Staking",
  "Liquid Restaking",
  "Restaked BTC",
  "CEX",
]);

// Exchange names. A name that starts with one of these is the exchange's own
// product, not an independent protocol waiting to launch.
const EXCHANGE_PREFIXES = [
  "Binance",
  "Coinbase",
  "Bybit",
  "Kraken",
  "Bitget",
  "OKX",
  "Bitfinex",
  "Gemini",
];

// A trailing version marker: a space followed by V2, v2, 2.0 and the like.
const VERSION_TAIL = /\s(V\d+(\.\d+)?|v\d+(\.\d+)?|\d+\.\d+)$/;

// A whole word wrapped, staked or staking anywhere in the name.
const WRAPPED_WORD = /\b(wrapped|staked|staking)\b/i;

function clamp(value: number, low: number, high: number): number {
  if (value < low) return low;
  if (value > high) return high;
  return value;
}

/** Whole days between two YYYY-MM-DD dates, counted in UTC. */
function daysBetween(from: string, to: string): number {
  const start = Date.parse(from + "T00:00:00Z");
  const end = Date.parse(to + "T00:00:00Z");
  return Math.max(0, Math.floor((end - start) / 86400000));
}

/** How long the protocol has run with no token. Unlisted age uses 365 days. */
export function protocolAgeDays(p: SnapProtocol, asOf: string): number {
  if (!p.listed_at) return 365;
  return daysBetween(p.listed_at, asOf);
}

/** True when the snapshot records a token for the protocol. */
export function hasToken(p: SnapProtocol): boolean {
  return p.gecko_id !== null || p.symbol !== null;
}

/**
 * The rankable test: the protocol records no token and is not a wrapped,
 * staked or bridged product of one that trades. The watchlist is the same
 * test plus the $50M floor, so every watchlist slug passes this test.
 */
export function isRankable(p: SnapProtocol): boolean {
  if (hasToken(p)) return false;
  if (p.category !== null && BLOCKED_CATEGORIES.has(p.category)) return false;
  if (WRAPPED_WORD.test(p.name)) return false;
  if (VERSION_TAIL.test(p.name)) return false;
  for (const prefix of EXCHANGE_PREFIXES) {
    if (p.name === prefix || p.name.startsWith(prefix + " ")) return false;
  }
  return true;
}

// The value model, radar-2. Implied value follows only from the snapshot's
// own figures: TVL, seven-day growth, age with no token, and chain breadth.
//   implied = round(TVL x 0.22
//     x (1 + clamp(change_7d, -80, 150) / 100 x 0.7)
//     x (0.55 + min(age, 1460) / 1460 x 0.45)
//     x (1 + min(chains - 1, 5) x 0.02))
export function impliedValueUsd(p: SnapProtocol, asOf: string): {
  value: number;
  parts: ModelParts;
} {
  const age = protocolAgeDays(p, asOf);
  const growthPct = p.change_7d === null ? 0 : p.change_7d;
  const growthMultiplier = 1 + (clamp(growthPct, -80, 150) / 100) * 0.7;
  const maturityMultiplier = 0.55 + (Math.min(age, 1460) / 1460) * 0.45;
  const breadthMultiplier = 1 + Math.min(p.chains.length - 1, 5) * 0.02;
  const value = Math.round(
    p.tvl_usd * 0.22 * growthMultiplier * maturityMultiplier * breadthMultiplier,
  );
  return {
    value: Math.max(1, value),
    parts: {
      base_multiple: 0.22,
      growth_pct: growthPct,
      growth_multiplier: Number(growthMultiplier.toFixed(4)),
      maturity_multiplier: Number(maturityMultiplier.toFixed(4)),
      breadth_multiplier: Number(breadthMultiplier.toFixed(4)),
      age_days: age,
    },
  };
}

// One concrete action the protocol's category suggests as a second step,
// after the first deposit. The fallback covers categories with no mapping.
const CATEGORY_SECOND_STEP: Record<string, string> = {
  Lending: "borrow a small amount against the deposit and repay it within the week",
  Dexs: "swap a small amount through one of its pools and add a little liquidity",
  Yield: "move part of the deposit into a second vault or strategy it lists",
  Derivatives: "open a small position and close it the same week",
  CDP: "mint a small amount of its stable asset against the deposit, then repay it",
  Restaking: "restake a small amount through its restaking page",
  "Cross Chain": "bridge a small amount to one of its other chains and back",
  RWA: "hold a small position in one of its tokenised assets for the week",
  Insurance: "take a small cover position on one of its listed risks",
  Options: "open a small option position and let it settle",
  "Algo-Stables": "hold a small amount of its stable asset through a full week",
  "Prediction Market": "place a small prediction on one of its open markets",
  Gaming: "play one of its games with a small amount for the week",
  NFT: "hold one of its listed NFTs for the week",
  "Token Locker": "lock a small amount in one of its lockers",
  "Reserve Currency": "hold a small amount of its reserve asset for the week",
  Synthetics: "mint a small synthetic position and close it the same week",
  "Leveraged Farming": "open a small leveraged position and close it the same week",
  "Options Vault": "deposit a small amount into one of its option vaults",
  "Structured Products": "join one of its structured products with a small amount",
  "Onchain Capital Allocator": "allocate a small amount through one of its vaults",
  "Risk Curators": "deposit a small amount into one of its curated vaults",
  "Treasury Manager": "follow one of its published treasury moves with a small amount",
  "Uncollateralized Lending": "lend a small amount through one of its credit lines",
  "Basis Trading": "open a small basis position and close it the same week",
  "Liquidity Manager": "add a small amount of liquidity through its manager",
  "DEX Aggregator": "route a small swap through its aggregator",
  "Yield Aggregator": "deposit a small amount into one of its aggregated vaults",
  Indexes: "buy a small amount of one of its indexes",
  Privacy: "use one of its privacy features with a small amount",
  Payments: "make a small payment through its rails",
  Oracle: "read one of its feeds and use it in a small position",
};

function secondStepFor(category: string | null): string {
  if (category !== null && CATEGORY_SECOND_STEP[category]) {
    return CATEGORY_SECOND_STEP[category];
  }
  return "use a second feature of the protocol, different from the first deposit";
}

// Deposit size follows the protocol's TVL tier, so the plan fits the
// protocol instead of repeating one number for every row.
function depositTier(tvlUsd: number): { amount: number; gas: number } {
  if (tvlUsd >= 1000000000) return { amount: 250, gas: 8 };
  if (tvlUsd >= 200000000) return { amount: 150, gas: 6 };
  if (tvlUsd >= 50000000) return { amount: 100, gas: 5 };
  return { amount: 50, gas: 4 };
}

/**
 * Seven farm steps for one row. Every step names a cost and a time, and
 * every step is 20 to 600 characters long. The steps are built from the
 * row's own name, chain, category and TVL tier, never from a fixed list.
 */
export function farmStepsFor(row: {
  name: string;
  category: string | null;
  chains: string[];
  tvl_usd: number;
}): string[] {
  const chain = row.chains.length > 0 ? row.chains[0] : "its main chain";
  const tier = depositTier(row.tvl_usd);
  const holdDays = row.tvl_usd >= 200000000 ? 30 : 60;
  const steps = [
    `Use a fresh wallet that holds only the funds you plan to farm, and keep its seed phrase offline. Cost: under $3 of gas for the first transaction. Time: 5 minutes.`,
    `Deposit $${tier.amount} into ${row.name} on ${chain} and keep the position open. Cost: $${tier.amount} of capital and about $${tier.gas} of gas. Time: 15 minutes to set up.`,
    `Then ${secondStepFor(row.category)}, so the wallet shows real use and not a single deposit. Cost: about $3 of gas. Time: 10 minutes.`,
    `Do one qualifying action each week, such as a deposit, a swap, a vote or a claim. Cost: about $2 of gas a week. Time: 10 minutes a week.`,
    `Hold the position for at least ${holdDays} days so the activity is counted in more than one snapshot. Cost: the $${tier.amount} stays in the position. Time: ${holdDays} days.`,
    `Before you withdraw, open ${row.name}'s own points or rewards page from its official site and claim only from the link it publishes; ignore airdrop links sent by strangers, which are almost always scams. Cost: no fee to check, and never pay to claim. Time: 10 minutes.`,
    `Write the wallet, the dates and every transaction in a farm log so you can repeat the position or unwind it. Cost: nothing but the log. Time: 5 minutes.`,
  ];
  return steps;
}

/** Build the board and the live-token list from one snapshot. */
export function buildBoard(snapshot: SnapFile): BoardBuild {
  const watchlistSet = new Set(snapshot.watchlist);
  const scored: BoardRow[] = [];
  const live: LiveRow[] = [];
  for (const p of snapshot.protocols) {
    if (hasToken(p)) {
      live.push({
        slug: p.slug,
        name: p.name,
        category: p.category,
        chains: p.chains,
        tvl_usd: p.tvl_usd,
        change_7d: p.change_7d,
        mcap_usd: p.mcap_usd,
        symbol: p.symbol,
      });
      continue;
    }
    if (!isRankable(p)) continue;
    const { value, parts } = impliedValueUsd(p, snapshot.as_of);
    scored.push({
      rank: 0,
      slug: p.slug,
      name: p.name,
      category: p.category,
      chains: p.chains,
      tvl_usd: p.tvl_usd,
      change_7d: p.change_7d,
      mcap_usd: null,
      age_days: parts.age_days,
      scope: watchlistSet.has(p.slug) ? "watchlist" : "early",
      token_status: "pre-token",
      implied_value_usd: value,
      model: parts,
      farm_steps: [],
    });
  }
  // Rank by implied value, then by TVL, then by slug, so ties break the
  // same way on every run.
  scored.sort((a, b) => {
    if (b.implied_value_usd !== a.implied_value_usd) {
      return b.implied_value_usd - a.implied_value_usd;
    }
    if (b.tvl_usd !== a.tvl_usd) return b.tvl_usd - a.tvl_usd;
    return a.slug < b.slug ? -1 : a.slug > b.slug ? 1 : 0;
  });
  for (let i = 0; i < scored.length; i++) {
    scored[i].rank = i + 1;
    scored[i].farm_steps = farmStepsFor(scored[i]);
  }
  // Live-token rows, largest market cap first; no market cap goes last.
  live.sort((a, b) => {
    const am = a.mcap_usd === null ? -1 : a.mcap_usd;
    const bm = b.mcap_usd === null ? -1 : b.mcap_usd;
    if (bm !== am) return bm - am;
    return a.slug < b.slug ? -1 : a.slug > b.slug ? 1 : 0;
  });
  return {
    rows: scored,
    live,
    meta: {
      as_of: snapshot.as_of,
      floor_usd: snapshot.floor_usd,
      total_protocols: snapshot.protocols.length,
      watchlist_count: snapshot.watchlist.length,
      rankable_count: scored.length,
      live_count: live.length,
    },
  };
}

/**
 * The gate's own shape, checked before anything is written: ranks exactly
 * 1 to N, implied values never rising with rank, every watchlist slug
 * covered, and every farm step 3 to 12 strings of 20 to 600 characters.
 * Returns the problems found; an empty array means the board is valid.
 */
export function checkBoard(rows: BoardRow[], watchlist: string[]): string[] {
  const problems: string[] = [];
  if (rows.length < 100) problems.push(`board holds ${rows.length} rows, fewer than 100`);
  const seenSlugs = new Set<string>();
  let previousValue = Number.POSITIVE_INFINITY;
  let allSame = rows.length > 1;
  const firstValue = rows.length > 0 ? rows[0].implied_value_usd : 0;
  for (let i = 0; i < rows.length; i++) {
    const row = rows[i];
    if (row.rank !== i + 1) problems.push(`row ${row.slug} has rank ${row.rank}, expected ${i + 1}`);
    if (seenSlugs.has(row.slug)) problems.push(`slug ${row.slug} appears twice`);
    seenSlugs.add(row.slug);
    if (!Number.isInteger(row.implied_value_usd) || row.implied_value_usd <= 0) {
      problems.push(`row ${row.slug} has a bad implied value ${row.implied_value_usd}`);
    }
    if (row.implied_value_usd > previousValue) {
      problems.push(`implied value rises at rank ${row.rank}`);
    }
    previousValue = row.implied_value_usd;
    if (row.implied_value_usd !== firstValue) allSame = false;
    if (row.farm_steps.length < 3 || row.farm_steps.length > 12) {
      problems.push(`row ${row.slug} has ${row.farm_steps.length} farm steps`);
    }
    for (const step of row.farm_steps) {
      const len = step.trim().length;
      if (len < 20 || len > 600) {
        problems.push(`row ${row.slug} has a farm step of ${len} characters`);
      }
    }
  }
  if (allSame && rows.length > 1) problems.push("every implied value is the same");
  for (const slug of watchlist) {
    if (!seenSlugs.has(slug)) problems.push(`watchlist slug ${slug} is missing`);
  }
  return problems;
}
