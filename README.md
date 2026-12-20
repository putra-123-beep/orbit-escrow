# OrbitEscrow

**Milestone escrow for freelancers, settled by the Stellar ledger itself.**

A client locks a milestone payment in a native Stellar *claimable balance*.
The freelancer can claim it **before** the deadline; the client can refund it
**at/after** the deadline. No smart contract to audit, no custodian holding
funds, no platform taking a cut — the two claim predicates *are* the escrow.

Built for **Stellar Hacks: Full Orbit** (DoraHacks, Dec 2026).

## Who it is for

Freelancers and small clients (especially cross-border, where card escrow is
expensive or unavailable) who want a simple promise both sides can verify:
*"the money is locked, it releases on delivery, it comes back if the deadline
passes."* Either side can check the escrow on Horizon / stellar.expert at any
time — no account on this app needed.

## How it works

1. **Create** — the client creates a claimable balance for the milestone amount
   with two claimants:
   - freelancer, predicate `before_absolute_time(expiry)` → claim window
   - client, predicate `not(before_absolute_time(expiry))` → refund window
2. **Bind** — the SHA-256 hash of the canonical invoice (title, both parties,
   amount, expiry) rides in the transaction memo. The escrow is provably tied
   to the agreement without publishing the agreement.
3. **Settle** — freelancer claims inside the window, or client refunds after
   it. Same `claimClaimableBalance` operation; the ledger enforces who is
   allowed, and rejects everyone else.
4. **Verify** — paste a balance ID and the app reads it back from Horizon and
   explains, in plain language, who can do what right now.

## How to run

Requires Node.js ≥ 20. No environment variables, no secrets.

```bash
npm install
npm test        # unit tests (amounts, invoice hash, predicate windows)
npm run demo    # end-to-end proof on Stellar TESTNET (~1 minute)
npm start       # web UI at http://localhost:4173
```

`npm run demo` creates throwaway testnet accounts, funds them via Friendbot,
then runs **both** paths for real: a 25 XLM escrow the freelancer claims, and
a 5 XLM escrow with a 30-second window the client refunds after expiry. It
writes `proof.json` (public keys + transaction hashes only).

The web UI signs locally in the browser and talks to Horizon testnet
directly; the static server never sees a secret key. The UI imports the exact
same core module (`src/escrow.mjs`) that the CLI demo and tests use.

## Testnet proof

See [`proof.json`](proof.json) for the latest run: client/freelancer accounts,
both balance IDs, invoice hashes, and create/claim/refund transaction hashes
with stellar.expert links.

## Project layout

```
src/escrow.mjs     core: invoice hashing, claimants, create/settle/verify
src/server.mjs     zero-dependency static server for the UI
public/index.html  web UI (create / claim-refund / verify / testnet keys)
scripts/demo.mjs   end-to-end testnet proof, writes proof.json
test/              node:test unit tests
```

## Honest limits (v1)

- **Testnet + native XLM only.** The core takes a network config, so mainnet
  and issued assets (e.g. USDC with trustlines) are the obvious next step —
  but v1 does not pretend to have them.
- **The deadline is the dispute rule.** There is no arbitrator: if the
  freelancer delivers but forgets to claim before expiry, the client can
  refund. Agree a generous window up front.
- **Secret keys in the browser UI are for testnet only**, and the UI says so.
  A production version should sign via a wallet (Freighter/Varial, passkey
  smart accounts) instead of pasted secrets.

## Roadmap

- USDC/EURC milestones via issued assets + trustline checks
- Wallet signing (Freighter/Varial) and passkey smart-account sign-up
- Split milestones (one invoice, several claimable balances)
- Optional third claimant: a mutually agreed arbitrator with an
  after-expiry window, for higher-value work

## License

MIT
