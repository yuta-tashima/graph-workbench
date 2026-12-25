// 架空の説明用サンプル。実運用向けではない。
function validate(input) {
  if (!input.items?.length) throw new Error("empty");
}
function lookupStock(items) {
  return items.every(item => item.available === true);
}
function saveOrder(input) {
  return {status: "accepted", items: input.items};
}
function notifyCustomer(order) {
  return { ...order, notification: { event: "order.accepted" } };
}
function createOrder(input) {
  validate(input);
  if (!lookupStock(input.items)) return {status: "backorder"};
  return notifyCustomer(saveOrder(input));
}
module.exports = {createOrder, validate, lookupStock, saveOrder};
