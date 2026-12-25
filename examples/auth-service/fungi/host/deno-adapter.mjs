import { loadDenoAdapterPolicy } from "./_k3.mjs";

export const AUTH_SERVICE_PHASE = 43;

function classifyPath(pathname) {
  if (pathname === "/health") return 1;
  if (pathname === "/auth/verify") return 2;
  return 0;
}

function classifyMethod(method) {
  const upper = String(method ?? "").toUpperCase();
  if (upper === "GET") return 1;
  if (upper === "POST") return 2;
  return 0;
}

export function evaluateAdapterGovernance(opts = {}) {
  const policy = loadDenoAdapterPolicy();
  const hasFungiSource = opts.hasFungiSource === true ? 1 : opts.hasFungiSource === false ? 0 : 2;
  const phaseValid = opts.phase === AUTH_SERVICE_PHASE ? 1 : opts.phase === undefined ? 2 : 0;
  const zeroTsImports = opts.zeroTsImports === true ? 1 : opts.zeroTsImports === false ? 0 : 2;
  const verdict = policy.denoAdapterGovernanceK3(hasFungiSource, phaseValid, zeroTsImports);
  return {
    verdict,
    admitted: verdict === 1,
    status: verdict === 1 ? "ADMITTED" : verdict === 0 ? "UNKNOWN" : "REFUSED",
  };
}

export async function handleAuthServiceRequest(req) {
  const policy = loadDenoAdapterPolicy();
  const url = new URL(req.url);
  const pathKind = classifyPath(url.pathname);
  const methodKind = classifyMethod(req.method);
  const status = policy.denoAdapterStatusCode(pathKind, methodKind);

  if (status === 200) {
    return new Response(
      JSON.stringify({
        status: "ok",
        service: "galerina-auth",
        phase: AUTH_SERVICE_PHASE,
        governance: "verified",
        note: "Thin Deno adapter — governed .fungi is the source of truth",
      }),
      {
        status: 200,
        headers: {
          "Content-Type": "application/json",
          "X-Galerina-Phase": String(AUTH_SERVICE_PHASE),
        },
      },
    );
  }

  if (status === 503) {
    return new Response(
      JSON.stringify({
        error: "Service bridge pending Phase 54",
        note: "The .fungi source is deployed — execution bridge is Phase 54",
      }),
      {
        status: 503,
        headers: { "Content-Type": "application/json" },
      },
    );
  }

  return new Response(JSON.stringify({ error: "Not Found" }), {
    status: 404,
    headers: { "Content-Type": "application/json" },
  });
}

export function startDenoAdapter(serveFn) {
  const serve = serveFn ?? (typeof globalThis.Deno?.serve === "function" ? globalThis.Deno.serve.bind(globalThis.Deno) : null);
  if (typeof serve !== "function") {
    throw new Error("Deno.serve host boundary is unavailable");
  }
  return serve(handleAuthServiceRequest);
}
