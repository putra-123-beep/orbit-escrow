import { test } from "node:test";
import assert from "node:assert/strict";
import { Keypair } from "@stellar/stellar-sdk";
import { normalizeAmount, canonicalInvoice, invoiceHash, buildClaimants, assertPublicKey } from "../src/escrow.mjs";

const client = Keypair.random().publicKey();
const freelancer = Keypair.random().publicKey();
const expiresAt = "2027-01-15T00:00:00.000Z";

test("normalizeAmount accepts Stellar precision and trims zeros", () => {
  assert.equal(normalizeAmount("25"), "25");
  assert.equal(normalizeAmount("0.5000000"), "0.5");
  assert.equal(normalizeAmount(" 10.1234567 "), "10.1234567");
});

test("normalizeAmount rejects junk, zero, negatives and >7 decimals", () => {
  for (const bad of ["", "abc", "0", "-5", "1.12345678", "1e3", "1,5"]) {
    assert.throws(() => normalizeAmount(bad), /amount/i, bad);
  }
});

test("assertPublicKey rejects secrets and garbage", () => {
  assert.equal(assertPublicKey(client), client);
  assert.throws(() => assertPublicKey(Keypair.random().secret()));
  assert.throws(() => assertPublicKey("not-a-key"));
});

test("invoice hash is deterministic and changes with the amount", async () => {
  const a = canonicalInvoice({ title: "Logo milestone 1", client, freelancer, amountXlm: "25", expiresAt });
  const b = canonicalInvoice({ title: "Logo milestone 1", client, freelancer, amountXlm: "25.0000000", expiresAt });
  const c = canonicalInvoice({ title: "Logo milestone 1", client, freelancer, amountXlm: "26", expiresAt });
  assert.equal((await invoiceHash(a)).hex, (await invoiceHash(b)).hex);
  assert.notEqual((await invoiceHash(a)).hex, (await invoiceHash(c)).hex);
  assert.equal((await invoiceHash(a)).bytes.length, 32);
});

test("claimants encode the escrow windows: freelancer before, client not-before expiry", () => {
  const [free, cli] = buildClaimants({ client, freelancer, expiresAt });
  const expiryUnix = String(Math.floor(new Date(expiresAt).getTime() / 1000));
  assert.equal(free.destination, freelancer);
  assert.equal(free.predicate.type, "claimPredicateBeforeAbsoluteTime");
  assert.equal(String(free.predicate.absBefore), expiryUnix);
  assert.equal(cli.destination, client);
  assert.equal(cli.predicate.type, "claimPredicateNot");
  assert.equal(String(cli.predicate.notPredicate.absBefore), expiryUnix);
});

test("canonicalInvoice rejects empty titles", () => {
  assert.throws(() => canonicalInvoice({ title: "  ", client, freelancer, amountXlm: "1", expiresAt }));
});
