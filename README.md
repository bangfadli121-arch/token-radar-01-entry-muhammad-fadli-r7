# Token Radar 7 — WF median x2.29, odds Brier 0.185 / AUC 0.792, odds Brier/AUC held-out, 758 accounting on the cover

[![make.fun](https://make.fun/badge/token-radar-01.svg)](https://make.fun/bounty/token-radar-01)
[![rank](https://make.fun/badge/token-radar-01/bangfadli121-arch/token-radar-01-entry-muhammad-fadli-r7/rank.svg)](https://make.fun/bounty/token-radar-01/leaderboard)
[![reward](https://make.fun/badge/token-radar-01/bangfadli121-arch/token-radar-01-entry-muhammad-fadli-r7/reward.svg)](https://make.fun/bounty/token-radar-01)

Evidence-first token launch radar. Implied value = value if it launches
(size curve fitted on priced clean peers, walk-forward tested) times launch
odds (logistic token-presence, category-shrunk, 5-fold held-out Brier/AUC).
All 758 snapshot protocols are accounted for on the cover: ranked,
live-token, and set aside. Farm verdicts are net per hour after gas, fees
and carry against a wage bar; most rows honestly say SKIP.

Run: `MAKEFUN_OUTPUT_DIR=out node main.ts --input snapshot.json`
writes board.json, dashboard/ with data.js, screenshots/ and dossier.json.
Deterministic, no network, Node 22 standard library only. MIT.
