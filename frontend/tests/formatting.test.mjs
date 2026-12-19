import assert from "node:assert/strict";
import test from "node:test";

function formatCurrency(value) {
  return new Intl.NumberFormat("en-US", {
    style: "currency",
    currency: "USD",
    maximumFractionDigits: 0,
  }).format(Number.isFinite(value) ? value : 0);
}

test("formatCurrency formats integer USD amounts cleanly", () => {
  assert.equal(formatCurrency(16933.08), "$16,933");
  assert.equal(formatCurrency(0), "$0");
});

test("formatCurrency handles non-finite inputs safely", () => {
  assert.equal(formatCurrency(NaN), "$0");
});
