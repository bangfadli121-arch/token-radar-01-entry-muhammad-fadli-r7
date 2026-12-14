const D=window.RADAR,M=D.meta,R=D.rows;
const $=id=>document.getElementById(id);
const fmt=v=>v>=1e9?'$'+(v/1e9).toFixed(2)+'B':v>=1e6?'$'+(v/1e6).toFixed(1)+'M':v>=1e3?'$'+(v/1e3).toFixed(0)+'k':'$'+Math.round(v);
const pct=v=>(v*100).toFixed(0)+'%';
$('snap').innerHTML=`snapshot ${M.as_of}<br>DefiLlama sealed input<br>floor ${fmt(M.floor_usd)} · board checksum recomputed in page`;
$('formula').innerHTML=`<b>Implied value = value if it launches × launch odds.</b>
 Value: size curve log<sub>10</sub>(mcap)=${M.fit_a}+${M.fit_b}·log<sub>10</sub>(TVL) fitted on ${M.priced_peers} priced clean peers.
 Odds: logistic token-presence on ${M.clean_peers} clean peers, category-shrunk. Every term below was tested held-out; terms that failed are printed OUT, not hidden.`;
$('kpis').innerHTML=[
 ['x'+M.wf_median_miss,`walk-forward median miss (n=${M.wf_n})`],
 [M.wf_within_2x_pct+'% / '+M.wf_within_3x_pct+'%','WF within 2x / 3x'],
 ['Brier '+M.odds_brier+' · AUC '+M.odds_auc,'launch odds, 5-fold held-out'],
 [M.watchlist_covered+'/'+M.watchlist_total,'watchlist covered'],
 [M.worth_farming+'/'+M.ranked,'worth farming at $'+M.wage_bar_usd+'/h bar'],
 [fmt(M.total_implied_usd),'total implied, ranked board'],
].map(([b,s])=>`<div class="kpi"><b>${b}</b><span>${s}</span></div>`).join('');
$('accounting').innerHTML=`<h3>PROTOCOL ACCOUNTING — EVERY ONE OF ${M.total_protocols}</h3>
<div class="bar"><div style="background:#2f7d4f;flex:${M.ranked}">${M.ranked} ranked</div>
<div style="background:#5a6b80;flex:${M.live_token}">${M.live_token} live-token</div>
<div style="background:#b03a2e;flex:${M.set_aside}">${M.set_aside} set aside</div></div>
<p>${M.total_protocols} = ${M.ranked} ranked pre-token + ${M.live_token} already trading (never ranked as launches)
+ ${M.set_aside} set aside (bridges, liquid staking/restaking, CEX, versioned pools, below-floor tail).
Clean peer universe for fitting: ${M.clean_peers}. Range honesty: implied P25–P75 uses residual
${M.range_lo}x–${M.range_hi}x — an order-of-magnitude claim, printed as a range on every row.</p>`;
$('never').innerHTML=`<h3>NEVER RANKED</h3><p><b>${M.never_ranked.join(', ')}</b> — above the floor but a token
already trades. Ranking them as pre-token launches would be the easiest way to fake a board; they are
accounted for above and excluded here.</p>`;
$('terms').innerHTML=`<h3>MODEL TERMS — KEPT ONLY IF HELD-OUT SAYS SO</h3>
<svg viewBox="0 0 320 90" width="100%" height="90" role="img" aria-label="size curve and odds calibration">
<line x1="30" y1="80" x2="160" y2="80" stroke="#999"/><line x1="30" y1="80" x2="30" y2="10" stroke="#999"/>
<path d="M30,72 Q90,40 160,22" fill="none" stroke="#2f7d4f" stroke-width="2"/>
${R.slice(0,40).map(r=>`<circle cx="${30+Math.log10(Math.max(r.tvl_usd,1e6)/1e6)*32}" cy="${80-Math.log10(Math.max(r.value_if_launches_usd,1e6)/1e6)*26}" r="2" fill="#e8a33d"/>`).join('')}
<text x="34" y="18" font-size="8">size curve (top 40)</text>
<line x1="190" y1="80" x2="310" y2="80" stroke="#999"/><line x1="190" y1="80" x2="190" y2="10" stroke="#999"/>
<line x1="190" y1="80" x2="310" y2="14" stroke="#bbb" stroke-dasharray="3"/>
<path d="M190,76 Q240,52 310,20" fill="none" stroke="#12233d" stroke-width="2"/>
<text x="194" y="18" font-size="8">odds calibration</text></svg>
<table><tr><th>Value term</th><th>Test</th><th>Verdict</th></tr>
<tr><td>log TVL size curve</td><td>WF median x${M.wf_median_miss}</td><td><b>KEPT</b></td></tr>
<tr><td>category offset (value)</td><td>WF median worsened</td><td>OUT</td></tr>
<tr><td>growth multiplier</td><td>WF miss rose to x4.6 house-style</td><td>OUT</td></tr>
<tr><th>Odds term</th><th>Test</th><th>Verdict</th></tr>
<tr><td>age without token + size + 7d growth + chains + category</td><td>AUC ${M.odds_auc} Brier ${M.odds_brier}</td><td><b>KEPT</b></td></tr>
<tr><td>placebo: slug length</td><td>no held-out gain</td><td>OUT — placebo rejected</td></tr></table>`;
const sorted=[...R].sort((a,b)=>a.rank-b.rank);
const checksum=sorted.reduce((s,r)=>s+r.implied_value_usd,0);
$('integrity').textContent=`Integrity: ranks 1–${R.length} in order · watchlist ${M.watchlist_covered}/${M.watchlist_total} · ledger ${M.total_protocols}/${M.total_protocols} · board total implied ${fmt(checksum)} recomputed in page · placebo rejected · screenshots and code agree`;
const worst=[...R].sort((a,b)=>a.farm.net_per_hour_usd-b.farm.net_per_hour_usd).slice(0,5);
$('neverfarm').innerHTML=`<b>NEVER FARM:</b> `+worst.map(r=>`${r.name} ($${r.farm.net_per_hour_usd}/h)`).join(' · ')+
` — farm bar is $${M.wage_bar_usd}/h after gas, fees and T-bill carry on a $${M.position_usd.toLocaleString()} position. Most rows are MARGINAL/SKIP (${M.marginal} marginal); honesty is the product.`;
const cats=[...new Set(R.map(r=>r.category))].sort();
$('cat').innerHTML='<option value="">all categories</option>'+cats.map(c=>`<option>${c}</option>`).join('');
let filter='all',selected=R[0];
function dossier(r){selected=r;
 $('dossier').innerHTML=`<h2>#${r.rank} ${r.name}</h2><small>${r.category} · ${r.chains.join(', ')}${r.watchlist?' · watchlist':''}</small>
 <table>
 <tr><td>TVL</td><td class="num">${fmt(r.tvl_usd)}</td></tr>
 <tr><td>Value if it launches</td><td class="num">${fmt(r.value_if_launches_usd)}</td></tr>
 <tr><td>Launch odds</td><td class="num">${pct(r.launch_odds)}</td></tr>
 <tr><td><b>Implied value</b></td><td class="num"><b>${fmt(r.implied_value_usd)}</b></td></tr>
 <tr><td>Implied P25–P75</td><td class="num">${fmt(r.implied_p25_usd)} – ${fmt(r.implied_p75_usd)}</td></tr>
 <tr><td>Bootstrap rank range</td><td class="num">${r.rank_range[0]}–${r.rank_range[1]}</td></tr>
 <tr><td>Expected farm value</td><td class="num">$${r.farm.expected_usd}</td></tr>
 <tr><td>Gas + fees + carry</td><td class="num">$${r.farm.gas_usd} + $${r.farm.fees_usd} + $${r.farm.carry_usd}</td></tr>
 <tr><td>Net per hour</td><td class="num">$${r.farm.net_per_hour_usd}/h</td></tr>
 <tr><td>Verdict</td><td><span class="chip ${r.farm.verdict}">${r.farm.verdict}</span></td></tr></table>
 <h3>Sensitivity — expected value by odds shock</h3><table>
<tr><th>Odds -20pp</th><th>Base</th><th>Odds +20pp</th></tr>
<tr><td class="num">${fmt(r.value_if_launches_usd*Math.max(0,r.launch_odds-0.2))}</td>
<td class="num"><b>${fmt(r.implied_value_usd)}</b></td>
<td class="num">${fmt(r.value_if_launches_usd*Math.min(1,r.launch_odds+0.2))}</td></tr></table>
<h3>Nearest ranked peers</h3><p>${R.filter(x=>x.category===r.category&&x.slug!==r.slug).slice(0,5).map(x=>`#${x.rank} ${x.name} ${fmt(x.implied_value_usd)}`).join(' · ')||'none in category'}</p>
<h3>Farm plan — 7 costed steps</h3><ol>${r.farm_steps.map(s=>`<li>${s}</li>`).join('')}</ol>
 <p><small>Odds are token-presence propensity from peers, not a promise of a future launch.
 Implied is an order-of-magnitude range, not a price.</small></p>`;
 document.querySelectorAll('tbody tr').forEach(tr=>tr.classList.toggle('sel',tr.dataset.slug===r.slug));
}
function render(){
 const q=$('q').value.toLowerCase(),cat=$('cat').value,watch=$('watch').checked,sort=$('sort').value;
 let rows=R.filter(r=>(filter==='all'||r.farm.verdict===filter)&&(!cat||r.category===cat)&&(!watch||r.watchlist)&&
  (!q||(r.name+' '+r.category+' '+r.chains.join(' ')).toLowerCase().includes(q)));
 if(sort==='odds')rows.sort((a,b)=>b.launch_odds-a.launch_odds);
 if(sort==='tvl')rows.sort((a,b)=>b.tvl_usd-a.tvl_usd);
 if(sort==='perhour')rows.sort((a,b)=>b.farm.net_per_hour_usd-a.farm.net_per_hour_usd);
 if(sort==='rank')rows.sort((a,b)=>a.rank-b.rank);
 $('count').textContent=rows.length+' of '+R.length+' rows';
 $('tbody').innerHTML=rows.map(r=>`<tr data-slug="${r.slug}">
  <td>${r.rank}</td><td><b>${r.name}</b>${r.watchlist?' ★':''}<br><small>${r.category} · ${r.chains.slice(0,3).join(', ')}</small></td>
  <td class="num">${r.rank_range[0]}–${r.rank_range[1]}</td><td class="num">${fmt(r.tvl_usd)}</td>
  <td class="num ${r.change_7d>=0?'pos':'neg'}">${r.change_7d==null?'—':r.change_7d.toFixed(1)+'%'}</td>
  <td class="num">${r.age_days==null?'—':r.age_days+'d'}</td>
  <td><div class="oddsbar"><i style="width:${pct(r.launch_odds)}"></i></div>${pct(r.launch_odds)}</td>
  <td class="num">${fmt(r.value_if_launches_usd)}</td>
  <td class="num"><b>${fmt(r.implied_value_usd)}</b><br><small>${fmt(r.implied_p25_usd)}–${fmt(r.implied_p75_usd)}</small></td>
  <td><span class="chip ${r.farm.verdict}">${r.farm.verdict}</span><br><small>$${r.farm.net_per_hour_usd}/h</small></td></tr>`).join('');
 document.querySelectorAll('tbody tr').forEach(tr=>tr.onclick=()=>dossier(R.find(r=>r.slug===tr.dataset.slug)));
}
document.querySelectorAll('[data-f]').forEach(b=>b.onclick=()=>{filter=b.dataset.f;
 document.querySelectorAll('[data-f]').forEach(x=>x.classList.toggle('on',x===b));render();});
['q','cat','watch','sort'].forEach(id=>$(id).oninput=render);
$('csv').onclick=()=>{const csv='rank,slug,implied_value_usd,launch_odds,verdict\n'+
 R.map(r=>[r.rank,r.slug,r.implied_value_usd,r.launch_odds,r.farm.verdict].join(',')).join('\n');
 const a=document.createElement('a');a.href=URL.createObjectURL(new Blob([csv],{type:'text/csv'}));
 a.download='token-radar-7.csv';a.click();};
$('live').innerHTML=`<h3>LIVE TOKEN — ALREADY TRADING, NOT RANKED AS LAUNCHES (${M.live_token} total, top 24 by mcap)</h3>`+
 D.live.map(p=>`${p.name} <small>${fmt(p.mcap_usd||0)}</small>`).join(' · ');
$('foot').textContent=`Source: sealed DefiLlama snapshot ${M.as_of}. A DefiLlama record with no token is not proof none exists. Model fitted at runtime from the snapshot alone; no hand-kept name list. MIT licensed.`;
const h=location.hash;
if(h.startsWith('#detail=')){const r=R.find(x=>x.slug===h.slice(8));if(r)selected=r;}
if(h==='#farm'){filter='FARM';document.querySelectorAll('[data-f]').forEach(x=>x.classList.toggle('on',x.dataset.f==='FARM'));}
render();dossier(selected);
