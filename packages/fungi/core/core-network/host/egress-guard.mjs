// egress-guard.mjs — SSRF host classification, outbound host/URL guards, webhook target & DNS-rebinding guards.

import { wasm, b } from "./_k3.mjs";

const CODE_TO_CATEGORY = Object.freeze([
  "public",
  "metadata",
  "loopback",
  "private",
  "linkLocal",
  "uniqueLocal",
  "cgnat",
  "multicast",
  "unspecified",
  "reserved",
  "broadcast",
  "invalid",
]);

const CATEGORY_TO_DEFENSIVE_CODE = Object.freeze({
  public: 0,
  metadata: 1,
  loopback: 2,
  private: 3,
  linkLocal: 4,
  "link-local": 4,
  cgnat: 5,
  unspecified: 6,
  multicast: 7,
  reserved: 8,
  uniqueLocal: 8,
  broadcast: 8,
  invalid: 9,
});

const cls = (host, category, kind, reason, requiresDnsRecheck = false) => ({
  host,
  category,
  kind,
  isPublic: category === "public",
  requiresDnsRecheck,
  reason,
});

function parseOctet(part) {
  let n;
  if (/^0x[0-9a-f]+$/i.test(part)) n = parseInt(part, 16);
  else if (/^0[0-7]+$/.test(part)) n = parseInt(part, 8);
  else if (/^(0|[1-9]\d*)$/.test(part)) n = parseInt(part, 10);
  else return null;
  return Number.isInteger(n) ? n : null;
}

function ipv4ToOctets(host) {
  const parts = host.split(".");
  if (parts.length === 1) {
    const n = parseOctet(host);
    if (n === null || n < 0 || n > 0xffffffff) return null;
    return [(n >>> 24) & 0xff, (n >>> 16) & 0xff, (n >>> 8) & 0xff, n & 0xff];
  }
  if (parts.length < 2 || parts.length > 4) return null;
  const nums = [];
  for (const p of parts) {
    const n = parseOctet(p);
    if (n === null) return null;
    nums.push(n);
  }
  const last = nums[nums.length - 1];
  const lead = nums.slice(0, -1);
  for (const x of lead) if (x < 0 || x > 0xff) return null;
  const lastMax = 0xffffffff >>> (8 * lead.length);
  if (last < 0 || last > lastMax) return null;
  const octets = [...lead];
  const remaining = 4 - lead.length;
  for (let i = remaining - 1; i >= 0; i -= 1) octets.push((last >>> (8 * i)) & 0xff);
  return [octets[0], octets[1], octets[2], octets[3]];
}

function ipv4Reason(category, dotted, note, a) {
  switch (category) {
    case "metadata": return `cloud metadata endpoint ${dotted}${note}`;
    case "unspecified": return `unspecified ${dotted}${note}`;
    case "loopback": return `loopback ${dotted}${note}`;
    case "private": return a === 10 ? `private 10/8 ${dotted}${note}` : a === 172 ? `private 172.16/12 ${dotted}${note}` : `private 192.168/16 ${dotted}${note}`;
    case "linkLocal": return `link-local 169.254/16 ${dotted}${note}`;
    case "cgnat": return `CGNAT 100.64/10 ${dotted}${note}`;
    case "multicast": return `multicast 224/4 ${dotted}${note}`;
    case "broadcast": return `reserved/broadcast ${dotted}${note}`;
    case "reserved": return `reserved ${dotted}${note}`;
    default: return `public ${dotted}${note}`;
  }
}

function classifyIpv4(host, oct) {
  const [a, bOct, c, d] = oct;
  const dotted = `${a}.${bOct}.${c}.${d}`;
  const note = host === dotted ? "" : ` (normalized from "${host}")`;
  const code = wasm.egressClassifier.classifyIpv4Octets(a, bOct, c, d);
  const category = CODE_TO_CATEGORY[code] ?? "invalid";
  return cls(host, category, "ipv4", ipv4Reason(category, dotted, note, a));
}

function expandIpv6(input) {
  let s = input;
  const pct = s.indexOf("%");
  if (pct >= 0) s = s.slice(0, pct);
  const v4 = s.match(/^(.*:)((?:\d{1,3}\.){3}\d{1,3})$/);
  if (v4) {
    const oct = ipv4ToOctets(v4[2]);
    if (!oct) return null;
    s = v4[1] + ((oct[0] << 8) | oct[1]).toString(16) + ":" + ((oct[2] << 8) | oct[3]).toString(16);
  }
  if (s === "::") return [0, 0, 0, 0, 0, 0, 0, 0];
  const halves = s.split("::");
  if (halves.length > 2) return null;
  const groups = (part) => {
    if (part === "") return [];
    const out = [];
    for (const seg of part.split(":")) {
      if (!/^[0-9a-f]{1,4}$/i.test(seg)) return null;
      out.push(parseInt(seg, 16));
    }
    return out;
  };
  const head = groups(halves[0]);
  if (head === null) return null;
  if (halves.length === 2) {
    const tail = groups(halves[1]);
    if (tail === null) return null;
    const fill = 8 - head.length - tail.length;
    if (fill < 1) return null;
    return [...head, ...new Array(fill).fill(0), ...tail];
  }
  return head.length === 8 ? head : null;
}

function classifyIpv6(host) {
  let h = host.toLowerCase();
  if (h.startsWith("[") && h.endsWith("]")) h = h.slice(1, -1);
  const g = expandIpv6(h);
  if (g === null) return cls(host, "invalid", "ipv6", "malformed IPv6 literal");
  const [g0, g1, g2, g3, g4, g5, g6, g7] = g;
  const code = wasm.egressClassifier.classifyIpv6Words(g0, g1, g2, g3, g4, g5, g6, g7);
  const category = CODE_TO_CATEGORY[code] ?? "invalid";
  const top64Zero = g0 === 0 && g1 === 0 && g2 === 0 && g3 === 0;
  const isV4Mapped = top64Zero && ((g4 === 0 && (g5 === 0xffff || g5 === 0)) || (g4 === 0xffff && g5 === 0)) && (g6 !== 0 || g7 !== 0);
  const isNat64 = g0 === 0x0064 && g1 === 0xff9b && g2 === 0 && g3 === 0 && g4 === 0 && g5 === 0;
  const is6to4 = g0 === 0x2002;
  if (isV4Mapped || isNat64 || is6to4) {
    const hi = is6to4 ? g1 : g6;
    const lo = is6to4 ? g2 : g7;
    const v4 = classifyIpv4(host, [(hi >> 8) & 0xff, hi & 0xff, (lo >> 8) & 0xff, lo & 0xff]);
    return cls(host, category, "ipv6", `IPv4-in-IPv6 → ${v4.reason}`);
  }
  const reason =
    category === "unspecified" ? "unspecified ::" :
    category === "loopback" ? "loopback ::1" :
    category === "metadata" ? "AWS IPv6 metadata fd00:ec2::254" :
    category === "linkLocal" ? "link-local fe80::/10" :
    category === "uniqueLocal" ? "unique-local fc00::/7" :
    category === "multicast" ? "multicast ff00::/8" :
    category === "reserved" ? (top64Zero ? "low-range ::/64 (non-global)" : "documentation 2001:db8::/32") :
    "global-unicast IPv6";
  return cls(host, category, "ipv6", reason);
}

const METADATA_NAMES = new Set(["metadata", "metadata.google.internal", "instance-data", "metadata.goog"]);

function classifyHostname(host) {
  const h = host.replace(/\.$/, "");
  if (h === "localhost" || h.endsWith(".localhost")) return cls(host, "loopback", "hostname", "localhost");
  if (METADATA_NAMES.has(h)) return cls(host, "metadata", "hostname", "cloud metadata hostname");
  if (h.endsWith(".local")) return cls(host, "linkLocal", "hostname", "mDNS .local", true);
  if (h.endsWith(".internal") || h.endsWith(".intranet") || h.endsWith(".corp") || h.endsWith(".home.arpa")) {
    return cls(host, "private", "hostname", "internal TLD", true);
  }
  if (!h.includes(".")) return cls(host, "private", "hostname", "bare hostname (no dot) — likely internal", true);
  return cls(host, "public", "hostname", "FQDN — re-classify each resolved IP (DNS-rebinding defence)", true);
}

export function classifyHost(rawHost) {
  const host = typeof rawHost === "string" ? rawHost.trim().toLowerCase() : "";
  if (host.length === 0) return cls(rawHost ?? "", "invalid", "hostname", "empty host");
  if (host.includes(":") || (host.startsWith("[") && host.endsWith("]"))) return classifyIpv6(host);
  const directV4 = ipv4ToOctets(host);
  if (directV4 !== null) return classifyIpv4(host, directV4);

  const endsWithSingleDot = host.endsWith(".") && !host.endsWith("..");
  const endsWithDoubleDot = host.endsWith("..");
  const stripped = endsWithSingleDot ? host.slice(0, -1) : host;
  const strippedV4 = endsWithSingleDot ? ipv4ToOctets(stripped) : null;
  if (
    wasm.egressDefensive.ipv4TrailingDotStripK3(
      b(endsWithSingleDot),
      b(endsWithDoubleDot),
      b(strippedV4 !== null),
    ) === 1 && strippedV4 !== null
  ) {
    return classifyIpv4(host, strippedV4);
  }
  if (/^[a-z0-9._-]+$/.test(host)) return classifyHostname(host);
  return cls(rawHost ?? "", "invalid", "hostname", "host contains illegal characters");
}

export function guardOutboundHost(rawHost, policy = {}) {
  const c = classifyHost(rawHost);
  const host = c.host;
  const allowList = new Set((policy.allowedHosts ?? []).map((h) => h.trim().toLowerCase()));
  const catCode = CATEGORY_TO_DEFENSIVE_CODE[c.category] ?? 9;
  const d = wasm.egressDefensive.egressHostDecision(
    catCode,
    b(allowList.has(host)),
    b(policy.allowMetadataEndpoint === true),
    b(policy.allowLoopback === true),
    b(policy.allowNonPublicHosts === true),
  );
  if (d === 0) {
    return { allowed: true, code: "Galerina_NETWORK_EGRESS_ALLOWLISTED", category: c.category, host, reason: "host is explicitly allow-listed", requiresDnsRecheck: false };
  }
  if (d === 1) {
    return { allowed: true, code: "Galerina_NETWORK_EGRESS_METADATA_ALLOWED", category: c.category, host, reason: "metadata endpoint explicitly allowed (dangerous)", requiresDnsRecheck: c.requiresDnsRecheck };
  }
  if (d === 2) {
    return { allowed: false, code: "Galerina_NETWORK_SSRF_METADATA_DENIED", category: c.category, host, reason: `SSRF: ${c.reason} denied`, requiresDnsRecheck: c.requiresDnsRecheck };
  }
  if (d === 3) {
    return { allowed: true, code: "Galerina_NETWORK_EGRESS_LOOPBACK_DEV", category: c.category, host, reason: "loopback permitted for local development (non-production)", requiresDnsRecheck: false };
  }
  if (d === 4) {
    return { allowed: true, code: "Galerina_NETWORK_EGRESS_NONPUBLIC_ALLOWED", category: c.category, host, reason: `non-public ${c.reason} explicitly allowed`, requiresDnsRecheck: c.requiresDnsRecheck };
  }
  if (d === 5) {
    return { allowed: false, code: "Galerina_NETWORK_SSRF_NONPUBLIC_DENIED", category: c.category, host, reason: `SSRF: ${c.reason} denied (deny-by-default)`, requiresDnsRecheck: c.requiresDnsRecheck };
  }
  return { allowed: true, code: "Galerina_NETWORK_EGRESS_ALLOWED", category: c.category, host, reason: c.reason, requiresDnsRecheck: c.requiresDnsRecheck };
}

export function guardOutboundUrl(rawUrl, policy = {}) {
  let parsed;
  try {
    parsed = new URL(rawUrl);
  } catch {
    return { allowed: false, code: "Galerina_NETWORK_EGRESS_URL_INVALID", category: "invalid", host: "", reason: "URL could not be parsed (fail-closed)", requiresDnsRecheck: false };
  }
  const scheme = parsed.protocol.replace(/:$/, "").toLowerCase();
  const allowedSchemes = (policy.allowedSchemes ?? ["https"]).map((s) => s.replace(/:$/, "").toLowerCase());
  const schemeAllowed = allowedSchemes.includes(scheme);
  const hasCredentials = parsed.username !== "" || parsed.password !== "";
  const hostDecision = guardOutboundHost(parsed.hostname, policy);
  const isLoopbackDevBypass = hostDecision.category === "loopback";
  const hasPortRestriction = policy.allowedPorts !== undefined;
  const effectivePort = parsed.port !== "" ? Number(parsed.port) : scheme === "https" ? 443 : scheme === "http" ? 80 : NaN;
  const portAllowed = !hasPortRestriction || (Number.isInteger(effectivePort) && policy.allowedPorts.includes(effectivePort));

  const gate = wasm.egressClassifier.egressUrlGateDecision(
    b(schemeAllowed),
    b(hasCredentials),
    b(policy.allowUrlCredentials === true),
    b(hostDecision.allowed),
    b(isLoopbackDevBypass),
    b(policy.requireTls === true),
    b(scheme === "https"),
    b(hasPortRestriction),
    b(portAllowed),
  );

  if (gate === 1) {
    return { allowed: false, code: "Galerina_NETWORK_EGRESS_SCHEME_DENIED", category: "invalid", host: parsed.hostname, reason: `scheme "${scheme}" not in allow-list [${[...new Set(allowedSchemes)].join(",")}]`, requiresDnsRecheck: false };
  }
  if (gate === 2) {
    return { allowed: false, code: "Galerina_NETWORK_SSRF_URL_CREDENTIALS_DENIED", category: "invalid", host: parsed.hostname, reason: "URL carries embedded credentials (userinfo) — parser-confusion SSRF vector, denied", requiresDnsRecheck: false };
  }
  if (gate === 3) {
    return hostDecision;
  }
  if (gate === 4) {
    return { allowed: false, code: "Galerina_NETWORK_EGRESS_TLS_REQUIRED", category: hostDecision.category, host: hostDecision.host, reason: `plaintext scheme "${scheme}" denied — TLS (https) required (fail-closed)`, requiresDnsRecheck: false };
  }
  if (gate === 5) {
    return { allowed: false, code: "Galerina_NETWORK_EGRESS_PORT_DENIED", category: hostDecision.category, host: hostDecision.host, reason: `port ${parsed.port !== "" ? parsed.port : effectivePort} not in allow-list [${policy.allowedPorts.join(",")}] (fail-closed)`, requiresDnsRecheck: false };
  }
  return hostDecision;
}

export function validateWebhookTarget(url, policy = {}) {
  const strict = {
    allowedSchemes: ["https"],
    allowMetadataEndpoint: false,
    allowNonPublicHosts: false,
    allowUrlCredentials: false,
    ...(policy.allowedHosts !== undefined ? { allowedHosts: policy.allowedHosts } : {}),
  };
  return guardOutboundUrl(url, strict);
}

export function guardResolvedAddresses(host, resolvedIps, policy = {}) {
  const h = typeof host === "string" ? host.trim().toLowerCase() : "";
  const list = Array.isArray(resolvedIps) ? resolvedIps : [];
  const allowList = new Set((policy.allowedHosts ?? []).map((x) => x.trim().toLowerCase()));
  const allowlisted = allowList.has(h);
  let firstDenied = null;
  if (list.length > 0 && !allowlisted) {
    for (const ip of list) {
      const d = guardOutboundHost(ip, policy);
      if (!d.allowed) {
        firstDenied = { ip, d };
        break;
      }
    }
  }
  const verdict = wasm.egressClassifier.resolvedAddressesGateK3(
    Math.min(list.length, 2147483647),
    b(allowlisted),
    b(firstDenied !== null),
  );
  if (list.length === 0) {
    return { allowed: false, code: "Galerina_NETWORK_SSRF_NO_RESOLUTION", category: "invalid", host: h, reason: "no resolved addresses (fail-closed)", requiresDnsRecheck: false };
  }
  if (allowlisted && verdict === 1) {
    return { allowed: true, code: "Galerina_NETWORK_EGRESS_ALLOWLISTED", category: "public", host: h, reason: "host is explicitly allow-listed", requiresDnsRecheck: false };
  }
  if (verdict !== 1 || firstDenied !== null) {
    return {
      allowed: false,
      code: "Galerina_NETWORK_SSRF_DNS_REBIND_DENIED",
      category: firstDenied ? firstDenied.d.category : "invalid",
      host: h,
      reason: firstDenied ? `DNS-rebinding guard: resolved address ${firstDenied.ip} → ${firstDenied.d.reason}` : "DNS-rebinding guard denied",
      requiresDnsRecheck: false,
    };
  }
  return { allowed: true, code: "Galerina_NETWORK_EGRESS_ALLOWED", category: "public", host: h, reason: `all ${list.length} resolved address(es) are public`, requiresDnsRecheck: false };
}
