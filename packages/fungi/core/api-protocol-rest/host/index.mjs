// Host adapter for @galerina/api-protocol-rest (Product Batch 8).
import { policy, wasmModules, k3if } from "./_k3.mjs";

export { wasmModules, k3if };

export const METHOD_CODES = Object.freeze({
  GET: 1,
  POST: 2,
  PUT: 3,
  DELETE: 4,
});

export const PATH_CODES = Object.freeze({
  "/health": 1,
  "/orders": 2,
  "/orders/{id}": 3,
});

export function routeHealth(method) {
  return policy.routeHealth(Number(method) | 0);
}

export function routeOrders(method) {
  return policy.routeOrders(Number(method) | 0);
}

export function routeOrderItem(method) {
  return policy.routeOrderItem(Number(method) | 0);
}

export function dispatch(method, pathCode) {
  return policy.dispatch(Number(method) | 0, Number(pathCode) | 0);
}

export function main() {
  return policy.main();
}

export function restAdmissionK3(method, pathCode, registryAllowed) {
  return policy.restAdmissionK3(Number(method) | 0, Number(pathCode) | 0, Number(registryAllowed) | 0);
}

export function dispatchHttpRequest(methodName, pathName, options = {}) {
  const methodCode = typeof methodName === "string" ? (METHOD_CODES[methodName.toUpperCase()] ?? 0) : 0;
  const pathCode = typeof pathName === "string" ? (PATH_CODES[pathName] ?? 0) : 0;
  const registryAllowed = options.registryAllowed === true ? 1 : options.registryAllowed === false ? 0 : -1;
  const verdict = policy.restAdmissionK3(methodCode, pathCode, registryAllowed);
  const status = policy.dispatch(methodCode, pathCode);
  return Object.freeze({
    methodCode,
    pathCode,
    verdict,
    allowed: verdict === 1,
    status: verdict === 1 ? status : (verdict === 0 ? 503 : (registryAllowed === 0 ? 403 : status)),
  });
}
