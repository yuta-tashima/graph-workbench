const test = require("node:test");
const assert = require("node:assert/strict");
const {createOrder} = require("../src/order.js");
test("empty order rejected", () => {
  assert.throws(() => createOrder({items: []}));
});
test("unavailable order backordered", () => {
  assert.equal(createOrder({items: [{available:false}]}).status, "backorder");
});
