// End-to-end proof on Stellar TESTNET. Creates throwaway accounts, funds them
// with Friendbot, then runs BOTH escrow paths for real:
//   A) client locks 25 XLM -> freelancer claims before expiry
//   B) client locks  5 XLM with a 30s window -> client refunds after expiry
// Writes proof.json (public keys + tx hashes only — never secrets).
import { writeFileSync } from "node:fs";
import { Keypair } from "@stellar/stellar-sdk";
import { createEscrow, settleEscrow, verifyEscrow, fundTestnet, xlmBalance, TESTNET } from "../src/escrow.mjs";

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const log = (...a) => console.log(...a);

const client = Keypair.random();
const freelancer = Keypair.random();
log("Client    :", client.publicKey());
log("Freelancer:", freelancer.publicKey());
log("Funding both via Friendbot (testnet)...");
await fundTestnet(client.publicKey());
await fundTestnet(freelancer.publicKey());
log("Balances  : client", await xlmBalance(client.publicKey()), "XLM | freelancer", await xlmBalance(freelancer.publicKey()), "XLM");

log("\n[A] Create escrow: 25 XLM, 1-hour claim window");
const a = await createEscrow({
  clientSecret: client.secret(), freelancer: freelancer.publicKey(),
  amountXlm: "25", title: "Demo milestone: landing page design",
  expiresAt: new Date(Date.now() + 3600_000),
});
log("  balanceId   :", a.balanceId);
log("  invoiceHash :", a.invoiceHash);
log("  create tx   :", a.explorer);
log("  verify      :", JSON.stringify(await verifyEscrow(a.balanceId), null, 2));

log("\n[A] Freelancer claims before expiry");
const claim = await settleEscrow({ secret: freelancer.secret(), balanceId: a.balanceId });
log("  claim tx    :", claim.explorer);
log("  freelancer balance now:", await xlmBalance(freelancer.publicKey()), "XLM");
log("  escrow after claim    :", JSON.stringify(await verifyEscrow(a.balanceId)));

log("\n[B] Create escrow: 5 XLM, 30-second window (to prove the refund path)");
const b = await createEscrow({
  clientSecret: client.secret(), freelancer: freelancer.publicKey(),
  amountXlm: "5", title: "Demo milestone: never delivered",
  expiresAt: new Date(Date.now() + 30_000),
});
log("  balanceId   :", b.balanceId);
log("  create tx   :", b.explorer);
log("  Waiting 35s for the window to close...");
await sleep(35_000);
log("\n[B] Client refunds after expiry");
const refund = await settleEscrow({ secret: client.secret(), balanceId: b.balanceId });
log("  refund tx   :", refund.explorer);
log("  client balance now:", await xlmBalance(client.publicKey()), "XLM");

const proof = {
  network: "Stellar testnet",
  generatedAt: new Date().toISOString(),
  client: client.publicKey(),
  freelancer: freelancer.publicKey(),
  claimPath: { balanceId: a.balanceId, amountXlm: "25", invoiceHash: a.invoiceHash, createTx: a.txHash, claimTx: claim.txHash },
  refundPath: { balanceId: b.balanceId, amountXlm: "5", invoiceHash: b.invoiceHash, createTx: b.txHash, refundTx: refund.txHash },
  explorer: {
    claimCreate: TESTNET.explorerTx(a.txHash), claim: TESTNET.explorerTx(claim.txHash),
    refundCreate: TESTNET.explorerTx(b.txHash), refund: TESTNET.explorerTx(refund.txHash),
  },
};
writeFileSync(new URL("../proof.json", import.meta.url), JSON.stringify(proof, null, 2) + "\n");
log("\nWrote proof.json — both escrow paths settled on testnet.");
