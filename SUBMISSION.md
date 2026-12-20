# DoraHacks submission draft — Stellar Hacks: Full Orbit

**Project name:** OrbitEscrow

**One-liner:** Milestone escrow for freelancers, settled by the Stellar ledger itself — native claimable balances, no smart contract, no custodian.

**Description (paste into BUIDL):**

OrbitEscrow locks a freelancer milestone payment in a native Stellar claimable balance. The freelancer is a claimant with a before-expiry predicate, so they can claim the moment the work is delivered. The client is a claimant with a not-before-expiry predicate, so if the deadline passes with no delivery, the client refunds. The ledger enforces both windows — there is no smart contract to audit and no custodian holding funds.

The SHA-256 hash of the canonical invoice (title, both parties, amount, expiry) rides in the transaction memo, binding the on-chain escrow to the off-chain agreement without publishing it. Anyone can paste a balance ID into the Verify tab and read back from Horizon who can do what right now, in plain language.

What runs today (Stellar testnet):
- Web UI: create escrow, claim/refund, verify by balance ID, generate + Friendbot-fund a testnet account. Signing is local in the browser.
- CLI demo (`npm run demo`): creates throwaway accounts and settles BOTH paths for real — a 25 XLM escrow claimed by the freelancer, and a 5 XLM escrow refunded by the client after a 30-second window. Writes proof.json.
- 6 unit tests (`npm test`): amount validation, invoice-hash determinism, predicate windows.
- One shared core module (`src/escrow.mjs`) powers UI, demo and tests.

Testnet proof (stellar.expert):
- Claim path create: https://stellar.expert/explorer/testnet/tx/a826163ac2ff9cff7cec185374597c4c3214d40c91217cb41145e1b76507193e
- Claim path claim: https://stellar.expert/explorer/testnet/tx/98937b4e18fe2508abb48cac6678e5aac09cc4c9debb9b49bd36f4ef1f6858eb
- Refund path create: https://stellar.expert/explorer/testnet/tx/de2719cbbc59e40345323aaea464496cc587bc9ad4bc82b737c12a211e33865b
- Refund path refund: https://stellar.expert/explorer/testnet/tx/6d19c3a12f34a6dbd512da9150f1fbc2b347d49563d009f1a5fd7a3ce710e51f

Honest limits: testnet + native XLM only in v1; the deadline is the dispute rule (no arbitrator); browser secret entry is testnet-only. Roadmap: USDC/EURC issued assets, wallet/passkey signing, split milestones, optional arbitrator claimant.

**Repo:** https://github.com/putra-123-beep/orbit-escrow
**How to run:** `npm install && npm test && npm run demo && npm start` (UI on http://localhost:4173)
**Cover:** cover.png in repo root
**Tags:** payments, escrow, freelancers, claimable-balances, testnet
