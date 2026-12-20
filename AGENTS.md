# AGENTS.md — OrbitEscrow

Judges: clone, then run exactly this (Node ≥ 20, no env vars, no secrets):

```bash
npm install
npm test        # 6 unit tests
npm run demo    # real Stellar testnet flow, both claim + refund paths, writes proof.json
npm start       # UI at http://localhost:4173 (testnet keys tab funds a throwaway account)
```

Notes:
- Everything runs on Stellar **testnet** (`horizon-testnet.stellar.org`, Friendbot). No mainnet funds, no API keys.
- `proof.json` in the repo root holds the transaction hashes from the author's demo run; `npm run demo` regenerates it with fresh accounts.
- Core logic is one module, `src/escrow.mjs`, shared by UI, demo and tests.
