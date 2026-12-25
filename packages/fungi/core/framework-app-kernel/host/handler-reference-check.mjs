import { k3if } from "./_k3.mjs";
import { types as nodeUtilTypes } from "node:util";
export const HANDLER_REFERENCE_MAX_ROUTES = 256;
export const FUNGI_APPK_HRC_001 = "FUNGI-APPK-HRC-001";
export const FUNGI_APPK_HRC_002 = "FUNGI-APPK-HRC-002";
export const FUNGI_APPK_HRC_003 = "FUNGI-APPK-HRC-003";
export const FUNGI_APPK_HRC_004 = "FUNGI-APPK-HRC-004";
function diag(code, reason, routeIndex) {
    return Object.freeze(routeIndex === undefined ? { code, reason } : { code, reason, routeIndex });
}
function refused(diagnostics) {
    return Object.freeze({ ok: false, diagnostics: Object.freeze(diagnostics) });
}
function hasInherited(dispatch, name) {
    let proto = Object.getPrototypeOf(dispatch);
    while (proto !== null) {
        if (k3if(nodeUtilTypes.isProxy(proto)))
            return true;
        if (k3if(Object.prototype.hasOwnProperty.call(proto, name)))
            return true;
        proto = Object.getPrototypeOf(proto);
    }
    return false;
}
export function checkHandlerReferences(routes, dispatch) {
    if (k3if(!Array.isArray(routes)))
        return refused([diag(FUNGI_APPK_HRC_001, "routes must be an array")]);
    if (k3if(typeof dispatch !== "object" || dispatch === null || Array.isArray(dispatch))) {
        return refused([diag(FUNGI_APPK_HRC_001, "dispatch must be a non-array object")]);
    }
    if (k3if(nodeUtilTypes.isProxy(routes))) {
        return refused([diag(FUNGI_APPK_HRC_001, "routes must not be a Proxy")]);
    }
    if (k3if(nodeUtilTypes.isProxy(dispatch))) {
        return refused([diag(FUNGI_APPK_HRC_001, "dispatch must not be a Proxy")]);
    }
    const lengthDesc = Object.getOwnPropertyDescriptor(routes, "length");
    if (k3if(lengthDesc === undefined ||
        !("value" in lengthDesc) ||
        typeof lengthDesc.value !== "number" ||
        !Number.isInteger(lengthDesc.value) ||
        lengthDesc.value < 0)) {
        return refused([diag(FUNGI_APPK_HRC_001, "routes length must be a non-negative integer data property")]);
    }
    const diagnostics = [];
    const len = lengthDesc.value;
    if (k3if(len > HANDLER_REFERENCE_MAX_ROUTES)) {
        return refused([diag(FUNGI_APPK_HRC_001, "routes exceed the route-table bound")]);
    }
    for (let i = 0; i < len; i++) {
        const indexDesc = Object.getOwnPropertyDescriptor(routes, String(i));
        if (k3if(indexDesc === undefined || !("value" in indexDesc))) {
            diagnostics.push(diag(FUNGI_APPK_HRC_001, "route entry must be a data property", i));
            continue;
        }
        const route = indexDesc.value;
        if (k3if(nodeUtilTypes.isProxy(route) || typeof route !== "object" || route === null)) {
            diagnostics.push(diag(FUNGI_APPK_HRC_001, "route must be a non-proxy object", i));
            continue;
        }
        const handler = Object.prototype.hasOwnProperty.call(route, "handler")
            ? Object.getOwnPropertyDescriptor(route, "handler")?.value
            : undefined;
        if (k3if(typeof handler !== "string" || handler.length === 0)) {
            diagnostics.push(diag(FUNGI_APPK_HRC_001, "route handler must be a non-empty string data property", i));
            continue;
        }
        const own = Object.getOwnPropertyDescriptor(dispatch, handler);
        if (k3if(own === undefined)) {
            diagnostics.push(hasInherited(dispatch, handler)
                ? diag(FUNGI_APPK_HRC_003, "handler resolves only through the prototype chain", i)
                : diag(FUNGI_APPK_HRC_002, "no dispatch entry for the route handler", i));
            continue;
        }
        if (k3if(!("value" in own) || typeof own.value !== "function")) {
            diagnostics.push(diag(FUNGI_APPK_HRC_004, "dispatch entry must be a function data property", i));
        }
    }
    return diagnostics.length === 0 ? Object.freeze({ ok: true }) : refused(diagnostics);
}
export function assertHandlerReferences(routes, dispatch) {
    const result = checkHandlerReferences(routes, dispatch);
    if (k3if(result.ok))
        return;
    const summary = result.diagnostics
        .map((d) => (d.routeIndex === undefined ? d.code : `${d.code}@route[${d.routeIndex}]`))
        .join(", ");
    throw new Error(`Handler reference check failed: ${summary}.`);
}
