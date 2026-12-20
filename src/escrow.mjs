// OrbitEscrow core — milestone escrow on Stellar with native claimable balances.
//
// How it works (no smart contract, no custodian):
//   1. Client creates a claimable balance for the milestone amount.
//      - Freelancer is a claimant with predicate BEFORE expiry  -> can claim while the window is open.
//      - Client is a claimant with predicate NOT BEFORE expiry -> can refund only after the window closes.
//   2. The SHA-256 hash of the invoice (title, parties, amount, expiry) rides in the
//      transaction memo, so the on-chain escrow is bound to an off-chain agreement
//      without publishing the agreement itself.
//   3. Whoever claims first inside their window settles it; the ledger enforces the predicates.
//
// The same module runs in Node (CLI/demo/tests) and in the browser UI.
import {
  Asset, Claimant, Horizon, Keypair, Memo, Networks, Operation,
  StrKey, TransactionBuilder, getClaimableBalanceIdFromResult, xdr,
} from "@stellar/stellar-sdk";

export const TESTNET = {
  horizonUrl: "https://horizon-testnet.stellar.org",
  friendbotUrl: "https://friendbot.stellar.org",
  networkPassphrase: Networks.TESTNET,
  explorerTx: (h) => `https://stellar.expert/explorer/testnet/tx/${h}`,
  explorerAccount: (a) => `https://stellar.expert/explorer/testnet/account/${a}`,
};

const AMOUNT_RE = /^\d+(\.\d{1,7})?$/;

/** Validate + normalise an XLM amount string (Stellar allows max 7 decimals). */
export function normalizeAmount(input) {
  const s = String(input ?? "").trim();
  if (!AMOUNT_RE.test(s)) throw new Error(`Invalid amount "${input}": use a number with at most 7 decimals.`);
  const n = Number(s);
  if (!(n > 0)) throw new Error("Amount must be greater than 0.");
  if (n > 1_000_000_000) throw new Error("Amount is unrealistically large.");
  return n.toFixed(7).replace(/\.?0+$/, "");
}

export function assertPublicKey(key, label = "account") {
  if (!StrKey.isValidEd25519PublicKey(String(key ?? "").trim()))
    throw new Error(`Invalid Stellar ${label} address: ${key}`);
  return String(key).trim();
}

/** Canonical invoice object — field order matters for the hash. */
export function canonicalInvoice({ title, client, freelancer, amountXlm, expiresAt }) {
  const t = String(title ?? "").trim();
  if (!t || t.length > 120) throw new Error("Invoice title must be 1-120 characters.");
  return {
    app: "OrbitEscrow/1",
    title: t,
    client: assertPublicKey(client, "client"),
    freelancer: assertPublicKey(freelancer, "freelancer"),
    amountXlm: normalizeAmount(amountXlm),
    expiresAt: new Date(expiresAt).toISOString(),
  };
}

async function sha256Bytes(text) {
  const digest = await globalThis.crypto.subtle.digest("SHA-256", new TextEncoder().encode(text));
  return new Uint8Array(digest);
}

/** SHA-256 of the canonical invoice JSON, as hex + raw bytes for the memo. */
export async function invoiceHash(invoice) {
  const bytes = await sha256Bytes(JSON.stringify(invoice));
  return { bytes, hex: [...bytes].map((b) => b.toString(16).padStart(2, "0")).join("") };
}

/**
 * The two claimants that make this an escrow:
 * freelancer may claim strictly before expiry, client may refund at/after expiry.
 */
export function buildClaimants({ client, freelancer, expiresAt }) {
  const expiryUnix = String(Math.floor(new Date(expiresAt).getTime() / 1000));
  return [
    new Claimant(assertPublicKey(freelancer, "freelancer"), Claimant.predicateBeforeAbsoluteTime(expiryUnix)),
    new Claimant(assertPublicKey(client, "client"), Claimant.predicateNot(Claimant.predicateBeforeAbsoluteTime(expiryUnix))),
  ];
}

export function server(net = TESTNET) {
  return new Horizon.Server(net.horizonUrl);
}

async function submit(serverObj, tx, net = TESTNET) {
  // Resubmitting the identical signed envelope is safe (same sequence number),
  // so transient network failures can be retried. If a retry finds the hash
  // already on Horizon, the first attempt actually landed.
  const hash = [...tx.hash()].map((b) => b.toString(16).padStart(2, "0")).join("");
  let lastError;
  for (let attempt = 1; attempt <= 4; attempt++) {
    try {
      return await serverObj.submitTransaction(tx);
    } catch (e) {
      const codes = e?.response?.data?.extras?.result_codes;
      if (codes?.transaction && codes.transaction !== "tx_bad_seq")
        throw new Error(`Stellar rejected the transaction: ${JSON.stringify(codes)}`);
      lastError = e;
      const landed = await fetch(`${net.horizonUrl}/transactions/${hash}`)
        .then((r) => (r.ok ? r.json() : null)).catch(() => null);
      if (landed) return { hash: landed.hash, ledger: landed.ledger, result_xdr: landed.result_xdr };
      if (attempt < 4) await new Promise((r) => setTimeout(r, 2000 * attempt));
    }
  }
  throw new Error(`Could not submit transaction ${hash}: ${lastError?.message ?? "network error"}`);
}

/** Create the escrow. `clientSecret` is used locally to sign; it never leaves the caller. */
export async function createEscrow({ clientSecret, freelancer, amountXlm, title, expiresAt, net = TESTNET }) {
  const client = Keypair.fromSecret(clientSecret);
  if (client.publicKey() === freelancer) throw new Error("Client and freelancer must be different accounts.");
  if (new Date(expiresAt).getTime() <= Date.now()) throw new Error("Expiry must be in the future.");
  const invoice = canonicalInvoice({ title, client: client.publicKey(), freelancer, amountXlm, expiresAt });
  const { bytes, hex } = await invoiceHash(invoice);

  const srv = server(net);
  const account = await srv.loadAccount(client.publicKey());
  const tx = new TransactionBuilder(account, { fee: "1000", networkPassphrase: net.networkPassphrase })
    .addOperation(Operation.createClaimableBalance({
      asset: Asset.native(),
      amount: invoice.amountXlm,
      claimants: buildClaimants(invoice),
    }))
    .addMemo(Memo.hash(bytes))
    .setTimeout(300)
    .build();
  tx.sign(client);
  const result = await submit(srv, tx, net);
  return {
    balanceId: getClaimableBalanceIdFromResult(xdr.TransactionResult.fromXdr(result.result_xdr, "base64"), 0),
    txHash: result.hash,
    ledger: result.ledger,
    invoice,
    invoiceHash: hex,
    explorer: net.explorerTx(result.hash),
  };
}

/** Claim (freelancer, before expiry) or refund (client, after expiry). Same operation; predicates decide. */
export async function settleEscrow({ secret, balanceId, net = TESTNET }) {
  if (!/^[0-9a-f]{72}$/i.test(String(balanceId ?? "").trim()))
    throw new Error("Balance ID must be the 72-character hex ID from the create step.");
  const kp = Keypair.fromSecret(secret);
  const srv = server(net);
  const account = await srv.loadAccount(kp.publicKey());
  const tx = new TransactionBuilder(account, { fee: "1000", networkPassphrase: net.networkPassphrase })
    .addOperation(Operation.claimClaimableBalance({ balanceId: balanceId.trim() }))
    .setTimeout(300)
    .build();
  tx.sign(kp);
  const result = await submit(srv, tx, net);
  return { txHash: result.hash, ledger: result.ledger, by: kp.publicKey(), explorer: net.explorerTx(result.hash) };
}

/** Read an escrow back from Horizon and explain, in plain terms, who can do what right now. */
export async function verifyEscrow(balanceId, net = TESTNET) {
  const res = await fetch(`${net.horizonUrl}/claimable_balances/${encodeURIComponent(balanceId.trim())}`);
  if (res.status === 404) return { exists: false, balanceId, note: "Not found — already settled (claimed/refunded) or never created." };
  if (!res.ok) throw new Error(`Horizon error ${res.status}`);
  const b = await res.json();
  const now = Math.floor(Date.now() / 1000);
  const claimants = (b.claimants ?? []).map((c) => {
    // Horizon renders absolute-time predicates as abs_before / abs_before_epoch.
    const expiry = Number(c.predicate?.abs_before_epoch ?? c.predicate?.not?.abs_before_epoch ?? 0);
    const isRefundSide = Boolean(c.predicate?.not);
    return {
      account: c.destination,
      role: isRefundSide ? "client (refund)" : "freelancer (claim)",
      window: isRefundSide ? `at/after ${new Date(expiry * 1000).toISOString()}` : `before ${new Date(expiry * 1000).toISOString()}`,
      canSettleNow: isRefundSide ? now >= expiry : now < expiry,
    };
  });
  return {
    exists: true,
    balanceId: b.id,
    amount: b.amount,
    asset: b.asset === "native" ? "XLM" : b.asset,
    sponsor: b.sponsor,
    claimants,
  };
}

/** Fund a fresh testnet account via Friendbot (testnet only). */
export async function fundTestnet(publicKey, net = TESTNET) {
  assertPublicKey(publicKey);
  const res = await fetch(`${net.friendbotUrl}/?addr=${encodeURIComponent(publicKey)}`);
  if (!res.ok) throw new Error(`Friendbot failed (${res.status}) — account may already be funded.`);
  return res.json();
}

export async function xlmBalance(publicKey, net = TESTNET) {
  const acct = await server(net).loadAccount(assertPublicKey(publicKey));
  return acct.balances.find((b) => b.asset_type === "native")?.balance ?? "0";
}
