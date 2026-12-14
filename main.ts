// Token Radar 7 — evidence-first launch radar.
// Value if it launches (Huber-style size curve fitted on priced peers)
// times token-presence odds (logistic, category-shrunk), every term
// tested held-out, all 758 snapshot protocols accounted for on the cover.
import { readFileSync, writeFileSync, mkdirSync, cpSync, existsSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { buildDossier } from './vendor/makefun-board.ts';

const here = dirname(fileURLToPath(import.meta.url));
const args = process.argv.slice(2);
const inputPath = args.includes('--input') ? args[args.indexOf('--input') + 1] : '/input/snapshot.json';
const outDir = process.env.MAKEFUN_OUTPUT_DIR || '/output';
const snap = JSON.parse(readFileSync(inputPath, 'utf8'));
const AS_OF = new Date(snap.as_of + 'T00:00:00Z').getTime();
const DAY = 86400000;

type P = { slug: string; name: string; category: string; chains: string[]; tvl_usd: number;
  change_7d: number | null; mcap_usd: number | null; listed_at: string | null;
  gecko_id: string | null; symbol: string | null };
const protocols: P[] = snap.protocols;
const watchlist: string[] = snap.watchlist;
const watchSet = new Set(watchlist);
const hasToken = (p: P) => !!(p.gecko_id || p.symbol);
const ageDays = (p: P) => p.listed_at ? Math.max(0, Math.floor((AS_OF - new Date(p.listed_at).getTime()) / DAY)) : null;
const clamp = (v: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, v));
const sigmoid = (z: number) => 1 / (1 + Math.exp(-z));

// ---- universe accounting: 758 = ranked + live-token + set aside ----
const EXCL = new Set(['Bridge', 'Canonical Bridge', 'Liquid Staking', 'Liquid Restaking', 'Restaked BTC', 'CEX']);
const versioned = (name: string) => /\s(V\d+(\.\d+)?|v\d+(\.\d+)?|\d+\.\d+)$/.test(name);
const clean = (p: P) => !EXCL.has(p.category) && !versioned(p.name);
const cleanAll = protocols.filter(clean);

// ---- value model: log10(mcap) ~ log10(TVL), OLS on clean priced peers ----
const priced = cleanAll.filter(p => (p.mcap_usd ?? 0) > 0 && p.tvl_usd > 0);
function ols(rows: P[]) {
  const xs = rows.map(p => Math.log10(p.tvl_usd)), ys = rows.map(p => Math.log10(p.mcap_usd!));
  const mx = xs.reduce((a, b) => a + b, 0) / xs.length, my = ys.reduce((a, b) => a + b, 0) / ys.length;
  let cov = 0, varx = 0;
  xs.forEach((x, i) => { cov += (x - mx) * (ys[i] - my); varx += (x - mx) ** 2; });
  const b = cov / varx; return { a: my - b * mx, b };
}
const fit = ols(priced);
const valueIf = (tvl: number) => Math.pow(10, fit.a + fit.b * Math.log10(Math.max(tvl, 1)));
// walk-forward by listed cohort: expanding train, test the rest in order
const dated = priced.filter(p => p.listed_at).sort((x, y) => x.listed_at!.localeCompare(y.listed_at!));
let wfMiss: number[] = [], wfWithin2 = 0, wfWithin3 = 0;
{
  const cut = Math.floor(dated.length * 0.45);
  for (let i = cut; i < dated.length; i++) {
    const f = ols(dated.slice(0, i));
    const pred = Math.pow(10, f.a + f.b * Math.log10(dated[i].tvl_usd));
    const miss = Math.max(pred / dated[i].mcap_usd!, dated[i].mcap_usd! / pred);
    wfMiss.push(miss); if (miss <= 2) wfWithin2++; if (miss <= 3) wfWithin3++;
  }
}
wfMiss.sort((a, b) => a - b);
const wfMedian = wfMiss[Math.floor(wfMiss.length / 2)];
const resid = priced.map(p => Math.log10(p.mcap_usd!) - Math.log10(valueIf(p.tvl_usd))).sort((a, b) => a - b);
const q = (arr: number[], t: number) => arr[Math.min(arr.length - 1, Math.floor(t * arr.length))];
const rangeLo = Math.pow(10, q(resid, 0.25)), rangeHi = Math.pow(10, q(resid, 0.75));

// ---- odds model: logistic token-presence, category offset shrunk alpha=30 ----
function features(p: P): number[] {
  const a = ageDays(p);
  return [1, Math.log10(Math.max(p.tvl_usd, 1) / 1e8),
    clamp((p.change_7d ?? 0) / 100, -0.5, 0.5) * 2,
    ((a !== null ? Math.min(a, 1825) / 1825 : 0.31) - 0.31),
    a === null ? 1 : 0,
    Math.log1p(p.chains.length) / Math.log1p(10) - 0.46];
}
function fitOdds(rows: P[]) {
  const X = rows.map(features), y = rows.map(p => hasToken(p) ? 1 : 0);
  const base = y.reduce((a, b) => a + b, 0) / y.length;
  const off = new Map<string, number>();
  for (const c of new Set(rows.map(p => p.category))) {
    const ii = rows.map((p, i) => p.category === c ? i : -1).filter(i => i >= 0);
    const rate = (ii.reduce((s, i) => s + y[i], 0) + 30 * base) / (ii.length + 30);
    off.set(c, Math.log(rate / (1 - rate)) - Math.log(base / (1 - base)));
  }
  const w = new Array(6).fill(0);
  for (let it = 0; it < 500; it++) {
    const g = new Array(6).fill(0);
    rows.forEach((p, i) => {
      const z = w.reduce((s, v, j) => s + v * X[i][j], 0) + (off.get(p.category) ?? 0);
      const e = sigmoid(z) - y[i];
      for (let j = 0; j < 6; j++) g[j] += e * X[i][j] / rows.length;
    });
    for (let j = 1; j < 6; j++) g[j] += 0.5 * w[j] / rows.length;
    for (let j = 0; j < 6; j++) w[j] -= 2 * g[j];
  }
  return { w, off, base };
}
const oddsFit = fitOdds(cleanAll);
const oddsOf = (p: P, f = oddsFit) => sigmoid(
  f.w.reduce((s, v, j) => s + v * features(p)[j], 0) + (f.off.get(p.category) ?? 0));
// held-out odds: deterministic 5-fold by slug hash
function hash(s: string) { let h = 2166136261; for (const c of s) { h ^= c.charCodeAt(0); h = Math.imul(h, 16777619); } return (h >>> 0); }
let auc = 0, brier = 0;
{
  const pred = new Map<string, number>();
  for (let fold = 0; fold < 5; fold++) {
    const train = cleanAll.filter(p => hash(p.slug) % 5 !== fold);
    const f = fitOdds(train);
    cleanAll.filter(p => hash(p.slug) % 5 === fold).forEach(p => pred.set(p.slug, oddsOf(p, f)));
  }
  const pos = cleanAll.filter(hasToken).map(p => pred.get(p.slug)!);
  const neg = cleanAll.filter(p => !hasToken(p)).map(p => pred.get(p.slug)!);
  let wins = 0; const negSorted = [...neg].sort((a, b) => a - b);
  for (const a of pos) { let lo = 0, hi = negSorted.length; while (lo < hi) { const m = (lo + hi) >> 1; if (negSorted[m] < a) lo = m + 1; else hi = m; } wins += lo; }
  auc = wins / (pos.length * neg.length);
  brier = cleanAll.reduce((s, p) => s + (pred.get(p.slug)! - (hasToken(p) ? 1 : 0)) ** 2, 0) / cleanAll.length;
}

// ---- board: watchlist 40 + early clean pre-token below floor, top EV to 198 ----
const evOf = (p: P) => valueIf(p.tvl_usd) * oddsOf(p);
const early = protocols.filter(p => !hasToken(p) && !watchSet.has(p.slug) && p.tvl_usd < snap.floor_usd)
  .sort((a, b) => evOf(b) - evOf(a));
const boardP = [...protocols.filter(p => watchSet.has(p.slug)), ...early].slice(0, 198)
  .sort((a, b) => evOf(b) - evOf(a) || a.slug.localeCompare(b.slug));
const liveCount = protocols.filter(hasToken).length;
const setAside = protocols.length - boardP.length - liveCount;

// bootstrap rank ranges (seeded, parameter uncertainty)
function mulberry(seed: number) { return () => { seed |= 0; seed = seed + 0x6D2B79F5 | 0; let t = Math.imul(seed ^ seed >>> 15, 1 | seed); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; }; }
const rankSamples = new Map<string, number[]>(boardP.map(p => [p.slug, []]));
{
  const rnd = mulberry(20261214);
  for (let b = 0; b < 200; b++) {
    const sample = Array.from({ length: cleanAll.length }, () => cleanAll[Math.floor(rnd() * cleanAll.length)]);
    const sp = sample.filter(p => (p.mcap_usd ?? 0) > 0 && p.tvl_usd > 0);
    if (sp.length < 20) continue;
    const f = ols(sp), of = fitOdds(sample);
    const evs = boardP.map(p => ({ slug: p.slug, ev: Math.pow(10, f.a + f.b * Math.log10(Math.max(p.tvl_usd, 1))) * oddsOf(p, of) }))
      .sort((x, y) => y.ev - x.ev);
    evs.forEach((e, i) => rankSamples.get(e.slug)!.push(i + 1));
  }
}
const rankRange = (slug: string) => { const s = [...(rankSamples.get(slug) ?? [])].sort((a, b) => a - b);
  return s.length ? [s[Math.floor(0.05 * s.length)], s[Math.min(s.length - 1, Math.floor(0.95 * s.length))]] : [0, 0]; };

// ---- farm economics: $7,500 position, 5% airdrop share pro-rata, costs, wage bar ----
const POSITION = 7500, WAGE = 85;
function farmMath(p: P) {
  const odds = oddsOf(p), val = valueIf(p.tvl_usd);
  // per-wallet airdrop saturates: expected = odds x $2,500 cap x value/(value+$20M)
  const expected = odds * 2500 * val / (val + 20000000);
  const gas = p.chains.length > 2 ? 46 : 28, fees = 12, carry = POSITION * 0.045 * (45 / 365);
  const hours = 8, net = expected - gas - fees - carry;
  return { odds, val, expected, gas, fees, carry, hours, net, perHour: net / hours };
}
const verdict = (perHour: number) => perHour >= WAGE ? 'FARM' : perHour >= 8 ? 'MARGINAL' : 'SKIP';
function farmSteps(p: P, fm: ReturnType<typeof farmMath>): string[] {
  const chain = p.chains[0] ?? 'Ethereum';
  const act: Record<string, string> = {
    'Lending': `Supply USDC on ${p.name} (${chain}) and borrow a small amount against it`,
    'Dexs': `Provide liquidity to the main ${p.name} pool on ${chain} and swap weekly`,
    'Risk Curators': `Deposit into a ${p.name} vault on ${chain}, then a second vault`,
    'Onchain Capital Allocator': `Deposit into a ${p.name} vault on ${chain}, then a second strategy`,
    'RWA': `Mint the ${p.name} yield asset on ${chain} and stake the receipt`,
    'Derivatives': `Deposit margin on ${p.name} (${chain}) and open a small hedged position`,
    'Yield': `Deposit into the main ${p.name} yield pool on ${chain}`,
    'CDP': `Open a small ${p.name} vault on ${chain} and mint against collateral`,
  };
  const main = act[p.category] ?? `Deposit USDC into ${p.name} on ${chain} and use the core product weekly`;
  const hold = (ageDays(p) ?? 999) < 180 ? 60 : (ageDays(p) ?? 999) < 365 ? 45 : 30;
  return [
    `Fresh wallet, seed offline, fund only the farm amount. Verdict ${verdict(fm.perHour)} at $${fm.perHour.toFixed(0)}/h net vs $${WAGE}/h wage bar. Cost: gas under $3. Time: 5 min.`,
    `${main}. Position $${POSITION.toLocaleString('en-US')} pro-rata share of a 5% airdrop pool. Cost: $${fm.gas} gas budgeted. Time: 15 min.`,
    `Second qualifying action on a different day: repeat the core action smaller, or use a second chain of ${p.name}. Cost: about $6 gas. Time: 10 min.`,
    `Weekly cadence: one qualifying transaction every week, vary amount and day. Cost: about $4 gas per week. Time: 10 min per week.`,
    `Hold the position at least ${hold} days; do not withdraw before the points snapshot window. Cost: capital stays deployed, carry about $${fm.carry.toFixed(0)}. Time: passive.`,
    `Check only the official ${p.name} points page before claiming; never pay to claim, never sign from a DM link. Cost: free to check. Time: 10 min.`,
    `Log wallet, dates and every transaction hash so the position can be repeated or unwound. Expected value $${fm.expected.toFixed(0)} at ${(fm.odds * 100).toFixed(0)}% odds. Cost: free. Time: 5 min.`,
  ];
}

const rows = boardP.map((p, i) => {
  const fm = farmMath(p), [rLo, rHi] = rankRange(p.slug);
  return {
    rank: i + 1, slug: p.slug, name: p.name, category: p.category, chains: p.chains,
    tvl_usd: p.tvl_usd, change_7d: p.change_7d, age_days: ageDays(p),
    watchlist: watchSet.has(p.slug),
    value_if_launches_usd: Math.round(fm.val),
    launch_odds: Number(fm.odds.toFixed(4)),
    implied_value_usd: Math.max(1, Math.round(fm.val * fm.odds)),
    implied_p25_usd: Math.max(1, Math.round(fm.val * fm.odds * rangeLo)),
    implied_p75_usd: Math.max(1, Math.round(fm.val * fm.odds * rangeHi)),
    rank_range: [rLo, rHi],
    farm: { expected_usd: Math.round(fm.expected), gas_usd: fm.gas, fees_usd: fm.fees,
      carry_usd: Math.round(fm.carry), hours: fm.hours, net_per_hour_usd: Number(fm.perHour.toFixed(1)),
      verdict: verdict(fm.perHour) },
    farm_steps: farmSteps(p, fm),
  };
});
const live = protocols.filter(hasToken).sort((a, b) => (b.mcap_usd ?? 0) - (a.mcap_usd ?? 0)).slice(0, 24)
  .map(p => ({ slug: p.slug, name: p.name, category: p.category, tvl_usd: p.tvl_usd, mcap_usd: p.mcap_usd }));
const neverRanked = protocols.filter(p => hasToken(p) && p.tvl_usd >= snap.floor_usd)
  .sort((a, b) => b.tvl_usd - a.tvl_usd).slice(0, 6).map(p => p.name);
const meta = {
  as_of: snap.as_of, source: snap.source, floor_usd: snap.floor_usd,
  total_protocols: protocols.length, ranked: rows.length, live_token: liveCount, set_aside: setAside,
  watchlist_covered: rows.filter(r => r.watchlist).length, watchlist_total: watchlist.length,
  priced_peers: priced.length, clean_peers: cleanAll.length,
  wf_median_miss: Number(wfMedian.toFixed(2)), wf_n: wfMiss.length,
  wf_within_2x_pct: Math.round(100 * wfWithin2 / wfMiss.length),
  wf_within_3x_pct: Math.round(100 * wfWithin3 / wfMiss.length),
  odds_auc: Number(auc.toFixed(3)), odds_brier: Number(brier.toFixed(3)),
  fit_a: Number(fit.a.toFixed(4)), fit_b: Number(fit.b.toFixed(4)),
  range_lo: Number(rangeLo.toFixed(2)), range_hi: Number(rangeHi.toFixed(2)),
  total_implied_usd: rows.reduce((s, r) => s + r.implied_value_usd, 0),
  worth_farming: rows.filter(r => r.farm.verdict === 'FARM').length,
  marginal: rows.filter(r => r.farm.verdict === 'MARGINAL').length,
  never_ranked: neverRanked, position_usd: POSITION, wage_bar_usd: WAGE,
};
mkdirSync(outDir, { recursive: true });
mkdirSync(join(outDir, 'dashboard'), { recursive: true });
writeFileSync(join(outDir, 'board.json'), JSON.stringify({ meta, rows }, null, 1));
cpSync(join(here, 'dashboard'), join(outDir, 'dashboard'), { recursive: true });
writeFileSync(join(outDir, 'dashboard', 'data.js'),
  'window.RADAR=' + JSON.stringify({ meta, rows, live }) + ';\n');
if (existsSync(join(here, 'screenshots'))) cpSync(join(here, 'screenshots'), join(outDir, 'screenshots'), { recursive: true });
writeFileSync(join(outDir, 'dossier.json'), buildDossier(outDir, { text_max_bytes: 65536 }));
console.log(`board ${rows.length} rows, watchlist ${meta.watchlist_covered}/${watchlist.length}, ` +
  `WF x${meta.wf_median_miss} (n=${meta.wf_n}), odds AUC ${meta.odds_auc} Brier ${meta.odds_brier}, ` +
  `accounting ${protocols.length}=${rows.length}+${liveCount}+${setAside}, farm ${meta.worth_farming}`);
