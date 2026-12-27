// Slice 83: Zero-trust root-controlled plugin import resolution and exact
// dependency-chain capability grants backed by zero-import .fungi WASM.
// Zero legacy TS imports, zero JS regexes, zero Set/Map, zero cached authority.
import fs from "node:fs";
import path from "node:path";
import { createHash } from "node:crypto";
import { isProxy } from "node:util/types";

export const PLUGIN_CAPABILITY_GRANTS_WASM_PIN = Object.freeze({
  bytes: 1051,
  sha256: "6d2a30b5ee447c7f2addd69840381c83c45bca6d9faaccd4ff36113aa0ee05b3",
  imports: 0,
});

const PINS = Object.freeze({
  "src/plugin_capability_grants.fungi": "32580ec29696aa9926ec73c057a460c91f01af49f366536685c01e7e3a26c68d",
  "wasm/plugin_capability_grants.wat": "5a6c664213cac7c84e82954bf34cb1013f8ede7720eae11fc354e45bb0c25718",
  "wasm/plugin_capability_grants.wasm": "6d2a30b5ee447c7f2addd69840381c83c45bca6d9faaccd4ff36113aa0ee05b3",
});

const MAX_PLUGINS = 64;
const MAX_DEPTH = 16;
const MAX_FILE_BYTES = 1048576;
const MAX_TOTAL_BYTES = 8388608;
const MAX_PATH_CHARS = 512;

const RESERVED_SEGMENTS = Object.freeze([
  "con", "prn", "aux", "nul",
  "com1", "com2", "com3", "com4", "com5", "com6", "com7", "com8", "com9",
  "lpt1", "lpt2", "lpt3", "lpt4", "lpt5", "lpt6", "lpt7", "lpt8", "lpt9",
]);

function fail(reason) {
  throw new Error("plugin-capability-grants: " + reason);
}

export function loadPluginCapabilityGrantsPolicy() {
  let wasm;
  for (const [name, pin] of Object.entries(PINS)) {
    const bytes = fs.readFileSync(new URL("../" + name, import.meta.url));
    if (createHash("sha256").update(bytes).digest("hex") !== pin) fail("artifact pin mismatch: " + name);
    if (name === "wasm/plugin_capability_grants.wasm") wasm = bytes;
  }
  if (!wasm || wasm.length !== PLUGIN_CAPABILITY_GRANTS_WASM_PIN.bytes) fail("artifact size mismatch");
  const mod = new WebAssembly.Module(wasm);
  if (WebAssembly.Module.imports(mod).length !== 0) fail("WASM imports are forbidden");
  return new WebAssembly.Instance(mod, {}).exports;
}

function children(node) {
  return node && Array.isArray(node.children) ? node.children : [];
}

function isPluginImportKind(kind) {
  return kind === "importPluginDecl" || kind === "assimilatedPluginDecl";
}

function isValidIdent(name) {
  if (typeof name !== "string" || name.length === 0 || name.length > 128) return false;
  for (let i = 0; i < name.length; i++) {
    const c = name.charCodeAt(i);
    const isLetter = (c >= 65 && c <= 90) || (c >= 97 && c <= 122) || c === 95;
    const isDigit = c >= 48 && c <= 57;
    if (!isLetter && !(i > 0 && isDigit)) return false;
  }
  return true;
}

function isValidCapabilityName(name) {
  if (typeof name !== "string" || name.length === 0 || name.length > 128) return false;
  if (name.includes("*")) return false;
  let segLen = 0;
  for (let i = 0; i < name.length; i++) {
    const c = name.charCodeAt(i);
    if (c === 46) {
      if (segLen === 0) return false;
      segLen = 0;
      continue;
    }
    const isLetter = (c >= 65 && c <= 90) || (c >= 97 && c <= 122) || c === 95 || c === 45;
    const isDigit = c >= 48 && c <= 57;
    if (!isLetter && !(segLen > 0 && isDigit)) return false;
    segLen++;
  }
  return segLen > 0;
}

function isSha256Hex(value) {
  if (typeof value !== "string" || value.length !== 64) return false;
  for (let i = 0; i < 64; i++) {
    const c = value.charCodeAt(i);
    const isDigit = c >= 48 && c <= 57;
    const isLowerHex = c >= 97 && c <= 102;
    if (!isDigit && !isLowerHex) return false;
  }
  return true;
}

function hasPortablePathChars(spec) {
  if (typeof spec !== "string" || spec.length === 0 || spec.length > MAX_PATH_CHARS) return false;
  for (let i = 0; i < spec.length; i++) {
    const c = spec.charCodeAt(i);
    const ok = c === 45 || c === 46 || c === 47 || c === 95
      || (c >= 48 && c <= 57)
      || (c >= 65 && c <= 90)
      || (c >= 97 && c <= 122);
    if (!ok) return false;
  }
  return true;
}

function isReservedSegment(seg) {
  const lower = seg.toLowerCase();
  const dot = lower.indexOf(".");
  const base = dot === -1 ? lower : lower.slice(0, dot);
  for (let i = 0; i < RESERVED_SEGMENTS.length; i++) {
    if (RESERVED_SEGMENTS[i] === base) return true;
  }
  return false;
}

function safeName(value) {
  if (typeof value !== "string") return "<invalid>";
  let out = "";
  const limit = Math.min(value.length, 128);
  for (let i = 0; i < limit; i++) {
    const c = value.charCodeAt(i);
    out += c >= 32 && c <= 126 ? value[i] : "?";
  }
  return out;
}

function locateAllowedRoot(entryFile) {
  const absEntry = path.resolve(entryFile);
  let dir = path.dirname(absEntry);
  let probe = dir;
  while (true) {
    try {
      fs.lstatSync(path.join(probe, ".git"));
      return probe;
    } catch {
      // continue upward
    }
    const parent = path.dirname(probe);
    if (parent === probe) break;
    probe = parent;
  }
  return dir;
}

function resolveSafePluginPath(spec, fromFile, allowedRoot) {
  if (typeof spec !== "string" || spec.length === 0 || spec.length > MAX_PATH_CHARS) {
    return { ok: false, reason: "Plugin import path is empty or exceeds maximum length." };
  }
  if (!(spec.startsWith("./") || spec.startsWith("../")) || !spec.endsWith(".fungi")) {
    return { ok: false, reason: "Plugin import path must be relative (./ or ../) and end with .fungi." };
  }
  if (!hasPortablePathChars(spec)) {
    return { ok: false, reason: "Plugin import path contains disallowed characters." };
  }
  const segs = spec.split("/");
  for (let i = 0; i < segs.length; i++) {
    const seg = segs[i];
    if (seg.length === 0 || seg.length > 255) {
      return { ok: false, reason: "Plugin import path contains an empty or oversized segment." };
    }
    if (isReservedSegment(seg)) {
      return { ok: false, reason: "Plugin import path contains a reserved device name." };
    }
    if (seg.charCodeAt(0) === 46 && seg !== "." && seg !== "..") {
      return { ok: false, reason: "Plugin import path contains a hidden segment." };
    }
    if (seg !== "." && seg !== ".." && seg.charCodeAt(seg.length - 1) === 46) {
      return { ok: false, reason: "Plugin import path segment ends with a trailing dot." };
    }
  }

  const fromDir = path.dirname(path.resolve(fromFile));
  const targetAbs = path.resolve(fromDir, spec);
  const relToRoot = path.relative(allowedRoot, targetAbs);
  if (relToRoot.length === 0 || relToRoot.startsWith("..") || path.isAbsolute(relToRoot)) {
    return { ok: false, reason: "Plugin import path escapes the allowed repository root." };
  }

  // Verify every path segment below allowedRoot is not a symlink or junction.
  const relParts = relToRoot.split(path.sep);
  let cur = allowedRoot;
  for (let i = 0; i < relParts.length; i++) {
    cur = path.join(cur, relParts[i]);
    let st;
    try {
      st = fs.lstatSync(cur);
    } catch {
      return { ok: false, missing: true, canonicalRel: relParts.join("/"), reason: "Plugin file not found: " + safeName(spec) };
    }
    if (st.isSymbolicLink()) {
      return { ok: false, reason: "Symbolic links and junctions are refused for plugin imports." };
    }
    if (i < relParts.length - 1 && !st.isDirectory()) {
      return { ok: false, reason: "Plugin import intermediate segment is not a directory." };
    }
    if (i === relParts.length - 1 && !st.isFile()) {
      return { ok: false, reason: "Plugin import target is not a regular file." };
    }
  }

  return { ok: true, absPath: targetAbs, canonicalRel: relParts.join("/") };
}

function extractPluginPathFromDecl(node) {
  const kids = children(node);
  for (let i = 0; i < kids.length; i++) {
    const k = kids[i];
    if (k && k.kind === "identifier" && typeof k.value === "string" && k.value.startsWith("path:")) {
      return k.value.slice(5);
    }
  }
  return "";
}

function pushUnique(arr, val) {
  for (let i = 0; i < arr.length; i++) {
    if (arr[i] === val) return;
  }
  arr.push(val);
}

function ensureChainPolicy(map, chainKey) {
  if (!Object.hasOwn(map, chainKey)) {
    map[chainKey] = { grants: [], denies: [], callbacks: [] };
  }
  return map[chainKey];
}

function parseCallbackAllowValue(val) {
  // Format from access-secrets-contract: "allow:<Name> to callback"
  if (typeof val !== "string" || !val.startsWith("allow:")) return null;
  const rest = val.slice(6);
  const marker = " to callback";
  if (!rest.endsWith(marker)) return null;
  return rest.slice(0, rest.length - marker.length).trim();
}

function extractAccessClausesFromDecl(pluginDecl, directChain, chainPolicies) {
  const direct = ensureChainPolicy(chainPolicies, directChain);
  const kids = children(pluginDecl);
  for (let i = 0; i < kids.length; i++) {
    const c = kids[i];
    if (!c || c.kind !== "contractDecl") continue;
    const cKids = children(c);
    for (let j = 0; j < cKids.length; j++) {
      const sub = cKids[j];
      if (!sub || sub.kind !== "accessDecl") continue;
      const aKids = children(sub);
      for (let k = 0; k < aKids.length; k++) {
        const clause = aKids[k];
        if (!clause || typeof clause.value !== "string") continue;
        if (clause.kind === "identifier" && clause.value.startsWith("grant:")) {
          const cap = clause.value.slice(6).trim();
          if (cap.length > 0) pushUnique(direct.grants, cap);
        } else if (clause.kind === "typeRef" && clause.value.startsWith("deny:")) {
          const cap = clause.value.slice(5).trim();
          if (cap.length > 0) pushUnique(direct.denies, cap);
        } else if (clause.kind === "typeRef" && clause.value.startsWith("allow:")) {
          const cb = parseCallbackAllowValue(clause.value);
          if (cb !== null && cb.length > 0) pushUnique(direct.callbacks, cb);
        } else if (clause.kind === "identifier" && clause.value.startsWith("purpose:chain:")) {
          // Root-only transitive chain syntax inside access block:
          // purpose "chain:Http->Tls:grant:net.tls"
          // purpose "chain:Http->Tls:deny:fs.write"
          // purpose "chain:Http->Tls:callback:on_handshake"
          const body = clause.value.slice("purpose:chain:".length);
          const firstColon = body.indexOf(":");
          if (firstColon > 0) {
            const targetChain = body.slice(0, firstColon);
            const rest = body.slice(firstColon + 1);
            const secondColon = rest.indexOf(":");
            if (secondColon > 0) {
              const verb = rest.slice(0, secondColon);
              const val = rest.slice(secondColon + 1).trim();
              if (val.length > 0) {
                const target = ensureChainPolicy(chainPolicies, targetChain);
                if (verb === "grant") pushUnique(target.grants, val);
                else if (verb === "deny") pushUnique(target.denies, val);
                else if (verb === "callback") pushUnique(target.callbacks, val);
              }
            }
          }
        }
      }
    }
  }
}

function extractPluginRequestedCapabilitiesAndCallbacks(ast) {
  const requested = [];
  const callbacks = [];
  const stack = [ast];
  while (stack.length > 0) {
    const node = stack.pop();
    if (!node || typeof node !== "object") continue;

    // Skip child importPluginDecl contract blocks here (they are evaluated as child delegation attempts)
    if (isPluginImportKind(node.kind)) continue;

    if (node.kind === "effectsDecl" || (node.kind === "contractSubBlock" && node.value === "effects") || (node.kind === "identifier" && (node.value === "effects:block" || node.value === "effects:"))) {
      const kids = children(node);
      for (let i = 0; i < kids.length; i++) {
        const k = kids[i];
        if (!k || typeof k.value !== "string") continue;
        if (k.kind === "effectRef" || k.kind === "identifier") {
          const cap = k.value.startsWith("effect:") ? k.value.slice(7).trim() : k.value.trim();
          if (cap.length > 0) pushUnique(requested, cap);
        }
      }
    } else if (node.kind === "accessDecl") {
      const kids = children(node);
      for (let i = 0; i < kids.length; i++) {
        const k = kids[i];
        if (!k || typeof k.value !== "string") continue;
        if (k.kind === "effectRef") {
          const cap = k.value.trim();
          if (cap.length > 0) pushUnique(requested, cap);
        } else if (k.kind === "typeRef" && k.value.startsWith("allow:")) {
          const cb = parseCallbackAllowValue(k.value);
          if (cb !== null && cb.length > 0) pushUnique(callbacks, cb);
        }
      }
    } else if (node.kind === "permissionsDecl" || (node.kind === "contractSubBlock" && node.value === "permissions")) {
      const kids = children(node);
      for (let i = 0; i < kids.length; i++) {
        const k = kids[i];
        if (!k || typeof k.value !== "string") continue;
        if (k.kind === "effectRef") {
          pushUnique(requested, k.value.trim());
        } else if (k.kind === "identifier" && k.value.startsWith("require:")) {
          pushUnique(requested, k.value.slice(8).trim());
        }
      }
    }

    const kids = children(node);
    for (let i = kids.length - 1; i >= 0; i--) {
      stack.push(kids[i]);
    }
  }
  return { requested, callbacks };
}

function findNonTopLevelPluginImports(ast) {
  const found = [];
  const top = children(ast);
  const stack = [];
  for (let i = 0; i < top.length; i++) {
    const node = top[i];
    if (!node || typeof node !== "object") continue;
    const kids = children(node);
    for (let j = 0; j < kids.length; j++) stack.push(kids[j]);
  }
  while (stack.length > 0) {
    const cur = stack.pop();
    if (!cur || typeof cur !== "object") continue;
    if (isPluginImportKind(cur.kind)) found.push(cur);
    const kids = children(cur);
    for (let i = kids.length - 1; i >= 0; i--) stack.push(kids[i]);
  }
  return found;
}

function mergeExternalRootPolicies(rootChainGrants, chainPolicies) {
  if (!rootChainGrants || typeof rootChainGrants !== "object" || isProxy(rootChainGrants)) return;
  const keys = Object.keys(rootChainGrants);
  for (let i = 0; i < keys.length; i++) {
    const chainKey = keys[i];
    const entry = rootChainGrants[chainKey];
    if (!entry || typeof entry !== "object" || isProxy(entry)) continue;
    const target = ensureChainPolicy(chainPolicies, chainKey);
    if (Array.isArray(entry.grants)) {
      for (let j = 0; j < entry.grants.length; j++) {
        if (typeof entry.grants[j] === "string") pushUnique(target.grants, entry.grants[j]);
      }
    }
    if (Array.isArray(entry.denies)) {
      for (let j = 0; j < entry.denies.length; j++) {
        if (typeof entry.denies[j] === "string") pushUnique(target.denies, entry.denies[j]);
      }
    }
    if (Array.isArray(entry.callbacks)) {
      for (let j = 0; j < entry.callbacks.length; j++) {
        if (typeof entry.callbacks[j] === "string") pushUnique(target.callbacks, entry.callbacks[j]);
      }
    }
  }
}

export function resolvePluginCapabilityGraph(ast, file = "input.fungi", options = {}) {
  const diagnostics = [];
  const chains = Object.create(null);
  const digests = Object.create(null);

  if (!ast || typeof ast !== "object") {
    return Object.freeze({ verdict: 1, diagnostics, chains, digests });
  }

  const topPluginDecls = children(ast).filter(n => n && isPluginImportKind(n.kind));
  const nestedPluginDecls = findNonTopLevelPluginImports(ast);

  if (topPluginDecls.length === 0 && nestedPluginDecls.length === 0) {
    return Object.freeze({ verdict: 1, diagnostics, chains, digests });
  }

  const policy = loadPluginCapabilityGrantsPolicy();
  const parse = typeof options.parse === "function" ? options.parse : null;
  const structure = typeof options.structure === "function" ? options.structure : null;
  const requirePins = options.requirePins === true ? 1 : 0;
  const lockPins = options.lockPins && typeof options.lockPins === "object" && !isProxy(options.lockPins)
    ? options.lockPins
    : Object.create(null);
  const extraCallbacks = options.pluginCallbacks && typeof options.pluginCallbacks === "object" && !isProxy(options.pluginCallbacks)
    ? options.pluginCallbacks
    : Object.create(null);

  let overallVerdict = 1;

  function emit(code, node, message, diagnosticFile) {
    overallVerdict = policy.pcgAndK3(overallVerdict, -1);
    diagnostics.push({
      code,
      severity: "error",
      message,
      file: diagnosticFile,
      location: node && node.location ? node.location : undefined,
    });
  }

  for (let i = 0; i < nestedPluginDecls.length; i++) {
    const bad = nestedPluginDecls[i];
    if (policy.pcgExitK3(policy.pcgAliasK3(1, 0, 0)) !== 1) {
      emit("FUNGI-PLUGIN-001", bad, "Plugin imports must appear at top level only.", file);
    }
  }

  if (topPluginDecls.length === 0) {
    return Object.freeze({ verdict: policy.pcgExitK3(overallVerdict), diagnostics, chains, digests });
  }

  if (!parse) {
    emit("FUNGI-PLUGIN-004", topPluginDecls[0], "Compiler parser hook is required to verify plugin imports.", file);
    return Object.freeze({ verdict: -1, diagnostics, chains, digests });
  }

  const allowedRoot = locateAllowedRoot(file);
  const rootPolicies = Object.create(null);
  mergeExternalRootPolicies(options.rootChainGrants, rootPolicies);

  // Extract root's direct and transitive chain grants from root AST declarations
  for (let i = 0; i < topPluginDecls.length; i++) {
    const decl = topPluginDecls[i];
    if (typeof decl.value === "string" && decl.value.length > 0) {
      extractAccessClausesFromDecl(decl, decl.value, rootPolicies);
    }
  }

  const visitedFiles = Object.create(null);
  let pluginCount = 0;
  let totalBytes = 0;

  function visitModulePlugins(moduleAst, moduleFile, chainPrefix, depth, parentEffective, activePaths) {
    const decls = children(moduleAst).filter(n => n && isPluginImportKind(n.kind));
    const seenAliases = Object.create(null);

    for (let i = 0; i < decls.length; i++) {
      const decl = decls[i];
      const alias = typeof decl.value === "string" ? decl.value : "";
      const validAlias = isValidIdent(alias) ? 1 : 0;
      const dupAlias = validAlias === 1 && Object.hasOwn(seenAliases, alias) ? 1 : 0;
      if (policy.pcgExitK3(policy.pcgAliasK3(validAlias, dupAlias, 1)) !== 1) {
        emit(
          "FUNGI-PLUGIN-001",
          decl,
          validAlias === 0
            ? "Plugin import requires a valid identifier alias ('as Alias')."
            : "Duplicate plugin alias '" + safeName(alias) + "' in module.",
          moduleFile
        );
        continue;
      }
      seenAliases[alias] = true;

      const chainKey = chainPrefix.length === 0 ? alias : chainPrefix + "->" + alias;
      const spec = extractPluginPathFromDecl(decl);
      const resolved = resolveSafePluginPath(spec, moduleFile, allowedRoot);
      if (!resolved.ok) {
        if (resolved.missing && typeof options.onDependencyRead === "function" && typeof resolved.canonicalRel === "string" && resolved.canonicalRel.length > 0) {
          options.onDependencyRead({ kind: "absent", id: "plugin:" + resolved.canonicalRel });
        }
        emit(resolved.missing ? "FUNGI-PLUGIN-004" : "FUNGI-PLUGIN-002", decl, resolved.reason, moduleFile);
        continue;
      }

      const isActive = Object.hasOwn(activePaths, resolved.absPath);
      const isSeen = Object.hasOwn(visitedFiles, resolved.absPath);
      const graphState = isActive ? 3 : (isSeen ? 2 : 1);
      if (!isSeen) pluginCount++;

      // Read fresh from disk on every compilation (never cached authority).
      let rawBytes;
      try {
        rawBytes = fs.readFileSync(resolved.absPath);
      } catch {
        emit("FUNGI-PLUGIN-004", decl, "Unable to read plugin file '" + safeName(resolved.canonicalRel) + "'.", moduleFile);
        continue;
      }

      if (rawBytes.length > MAX_FILE_BYTES) {
        emit("FUNGI-PLUGIN-004", decl, "Plugin file '" + safeName(resolved.canonicalRel) + "' exceeds 1 MiB limit.", moduleFile);
        continue;
      }
      totalBytes += rawBytes.length;

      const boundsVerdict = policy.pcgGraphBoundsK3(graphState, pluginCount, depth, totalBytes);
      if (policy.pcgExitK3(boundsVerdict) !== 1) {
        emit(
          "FUNGI-PLUGIN-003",
          decl,
          isActive
            ? "Circular plugin import detected along chain '" + safeName(chainKey) + "'."
            : "Plugin dependency graph exceeded bounds (max " + MAX_PLUGINS + " plugins, depth " + MAX_DEPTH + ", 8 MiB).",
          moduleFile
        );
        continue;
      }

      // Compute fresh SHA-256 digest and verify lockfile pin.
      const digest = createHash("sha256").update(rawBytes).digest("hex");
      digests[resolved.canonicalRel] = digest;
      if (typeof options.onDependencyRead === "function") {
        options.onDependencyRead({ kind: "present", id: "plugin:" + resolved.canonicalRel, digest });
      }
      const expectedPin = Object.hasOwn(lockPins, resolved.canonicalRel)
        ? lockPins[resolved.canonicalRel]
        : (Object.hasOwn(lockPins, chainKey) ? lockPins[chainKey] : undefined);
      const pinPresent = expectedPin !== undefined ? 1 : 0;
      const digestMatches = pinPresent === 1
        ? (isSha256Hex(expectedPin) && expectedPin === digest ? 1 : -1)
        : 0;
      const pinVerdict = policy.pcgDigestPinK3(requirePins, pinPresent, digestMatches, 1);
      if (policy.pcgExitK3(pinVerdict) !== 1) {
        emit(
          "FUNGI-PLUGIN-006",
          decl,
          pinPresent === 0
            ? "Missing required SHA-256 content pin for plugin '" + safeName(resolved.canonicalRel) + "'."
            : "SHA-256 content pin mismatch for plugin '" + safeName(resolved.canonicalRel) + "'.",
          moduleFile
        );
        continue;
      }

      // Decode UTF-8 without BOM
      let sourceText;
      try {
        sourceText = new TextDecoder("utf-8", { fatal: true, ignoreBOM: true }).decode(rawBytes);
      } catch {
        emit("FUNGI-PLUGIN-004", decl, "Plugin file '" + safeName(resolved.canonicalRel) + "' is not valid UTF-8.", moduleFile);
        continue;
      }
      if (sourceText.charCodeAt(0) === 0xfeff) {
        emit("FUNGI-PLUGIN-004", decl, "Plugin file '" + safeName(resolved.canonicalRel) + "' must not contain a UTF-8 BOM.", moduleFile);
        continue;
      }

      const parsed = parse(sourceText.replaceAll("\r\n", "\n"), resolved.absPath, { requireVersionHeader: true });
      const parseErrs = (parsed && Array.isArray(parsed.diagnostics))
        ? parsed.diagnostics.filter(d => d && d.severity === "error")
        : [];
      const structDiag = structure && parsed ? structure(parsed.ast, parsed.flows, resolved.absPath) : undefined;
      if (!parsed || !parsed.ast || parseErrs.length > 0 || structDiag !== undefined) {
        emit("FUNGI-PLUGIN-004", decl, "Plugin file '" + safeName(resolved.canonicalRel) + "' failed to parse cleanly.", moduleFile);
        continue;
      }

      // Check for non-top-level plugin imports inside the plugin itself
      const pluginNested = findNonTopLevelPluginImports(parsed.ast);
      for (let j = 0; j < pluginNested.length; j++) {
        if (policy.pcgExitK3(policy.pcgAliasK3(1, 0, 0)) !== 1) {
          emit("FUNGI-PLUGIN-001", pluginNested[j], "Plugin imports inside '" + safeName(chainKey) + "' must be top-level only.", resolved.absPath);
        }
      }

      // Determine root policy for this exact chain (default-deny for ALL plugins, including local ones).
      const rootEntry = Object.hasOwn(rootPolicies, chainKey)
        ? rootPolicies[chainKey]
        : { grants: [], denies: [], callbacks: [] };

      // Check if a non-root parent tried to grant capabilities to this child plugin in its import block.
      const parentAttemptedPolicies = Object.create(null);
      if (depth >= 2) {
        extractAccessClausesFromDecl(decl, chainKey, parentAttemptedPolicies);
      }
      const parentAttempted = Object.hasOwn(parentAttemptedPolicies, chainKey)
        ? parentAttemptedPolicies[chainKey]
        : { grants: [], denies: [], callbacks: [] };

      // Extract plugin's own requested capabilities and callbacks
      const { requested: pluginRequested, callbacks: pluginDeclaredCallbacks } =
        extractPluginRequestedCapabilitiesAndCallbacks(parsed.ast);

      // Combine extra programmatic pluginCallbacks if supplied
      const allCallbacks = pluginDeclaredCallbacks.slice();
      if (Array.isArray(extraCallbacks[chainKey])) {
        for (let j = 0; j < extraCallbacks[chainKey].length; j++) {
          if (typeof extraCallbacks[chainKey][j] === "string") pushUnique(allCallbacks, extraCallbacks[chainKey][j]);
        }
      }

      // Validate that root callback allowlist itself contains no wildcards
      for (let j = 0; j < rootEntry.callbacks.length; j++) {
        const allowName = rootEntry.callbacks[j];
        if (allowName.includes("*")) {
          if (policy.pcgExitK3(policy.pcgCallbackAllowlistK3(1, 0, 1, 1)) !== 1) {
            emit("FUNGI-PLUGIN-007", decl, "Wildcard callback allowlist '" + safeName(allowName) + "' is forbidden on chain '" + safeName(chainKey) + "'.", moduleFile);
          }
        }
      }

      // Validate every declared callback against exact-name allowlist
      const effectiveCallbacks = [];
      for (let j = 0; j < allCallbacks.length; j++) {
        const cbName = allCallbacks[j];
        const wildcardUsed = cbName.includes("*") ? 1 : 0;
        const exactMatched = wildcardUsed === 0 && rootEntry.callbacks.includes(cbName) ? 1 : 0;
        const rootAllowed = rootEntry.callbacks.length > 0 ? 1 : 0;
        const cbVerdict = policy.pcgCallbackAllowlistK3(1, exactMatched, wildcardUsed, rootAllowed);
        if (policy.pcgExitK3(cbVerdict) !== 1) {
          emit(
            "FUNGI-PLUGIN-007",
            decl,
            wildcardUsed === 1
              ? "Wildcard callback '" + safeName(cbName) + "' is refused for plugin chain '" + safeName(chainKey) + "'."
              : "Callback '" + safeName(cbName) + "' is not in the root exact-name allowlist for chain '" + safeName(chainKey) + "'.",
            resolved.absPath
          );
        } else {
          pushUnique(effectiveCallbacks, cbName);
        }
      }

      // Evaluate capabilities: both plugin-requested capabilities AND any parent-delegated grants
      const capsToCheck = pluginRequested.slice();
      for (let j = 0; j < parentAttempted.grants.length; j++) {
        pushUnique(capsToCheck, parentAttempted.grants[j]);
      }

      const effectiveCaps = [];
      for (let j = 0; j < capsToCheck.length; j++) {
        const cap = capsToCheck[j];
        if (!isValidCapabilityName(cap)) {
          emit("FUNGI-PLUGIN-005", decl, "Invalid capability name '" + safeName(cap) + "' on chain '" + safeName(chainKey) + "'.", resolved.absPath);
          continue;
        }
        const isDenied = (rootEntry.denies.includes(cap) || parentAttempted.denies.includes(cap)) ? 1 : 0;
        const inRootExactChain = rootEntry.grants.includes(cap) ? 1 : 0;
        const parentHolds = depth === 1 ? 1 : (parentEffective.includes(cap) ? 1 : -1);
        const isRequestedByPlugin = pluginRequested.includes(cap) ? 1 : 0;

        // 1. Default-deny gate (localPkg = 1 since path is local; still requires explicit root grant!)
        const defaultDenyV = policy.pcgDefaultDenyK3(inRootExactChain, 1, 1);
        // 2. Exact-chain + monotonic attenuation gate
        const chainV = policy.pcgChainGrantK3(
          depth,
          inRootExactChain === 1 ? 1 : (isDenied === 1 ? -1 : 0),
          parentHolds,
          1,
          isDenied
        );
        // 3. Intersection gate
        const interV = policy.pcgCapabilityIntersectionK3(
          inRootExactChain === 1 ? 1 : (isDenied === 1 ? -1 : 0),
          parentHolds,
          1,
          isDenied
        );
        const combined = policy.pcgAndK3(defaultDenyV, policy.pcgAndK3(chainV, interV));

        if (policy.pcgExitK3(combined) !== 1) {
          const reason = isDenied === 1
            ? "Capability '" + safeName(cap) + "' is explicitly denied on plugin chain '" + safeName(chainKey) + "'."
            : (inRootExactChain !== 1
              ? "Capability '" + safeName(cap) + "' is not granted by root for exact dependency chain '" + safeName(chainKey) + "'."
              : "Capability '" + safeName(cap) + "' on chain '" + safeName(chainKey) + "' violates monotonic attenuation (parent does not hold it).");
          emit("FUNGI-PLUGIN-005", decl, reason, resolved.absPath);
        } else if (isRequestedByPlugin === 1 || inRootExactChain === 1) {
          pushUnique(effectiveCaps, cap);
        }
      }

      // Also record root-granted capabilities that were NOT requested by plugin only as NOT granted (least privilege),
      // while allowing parent effective set for transitive attenuation if explicitly granted to this chain and not denied.
      const parentPassThrough = effectiveCaps.slice();
      for (let j = 0; j < rootEntry.grants.length; j++) {
        const cap = rootEntry.grants[j];
        const isDenied = rootEntry.denies.includes(cap) ? 1 : 0;
        const parentHolds = depth === 1 ? 1 : (parentEffective.includes(cap) ? 1 : -1);
        if (isDenied === 0 && parentHolds === 1 && isValidCapabilityName(cap)) {
          pushUnique(parentPassThrough, cap);
        }
      }

      chains[chainKey] = Object.freeze({
        chain: chainKey,
        alias,
        path: resolved.canonicalRel,
        sha256: digest,
        depth,
        requested: Object.freeze(pluginRequested.slice()),
        effective: Object.freeze(effectiveCaps.slice()),
        callbacks: Object.freeze(effectiveCallbacks.slice()),
      });

      visitedFiles[resolved.absPath] = true;
      activePaths[resolved.absPath] = true;
      visitModulePlugins(parsed.ast, resolved.absPath, chainKey, depth + 1, parentPassThrough, activePaths);
      delete activePaths[resolved.absPath];
    }
  }

  const rootActive = Object.create(null);
  rootActive[path.resolve(file)] = true;
  visitModulePlugins(ast, file, "", 1, [], rootActive);

  return Object.freeze({
    verdict: policy.pcgExitK3(overallVerdict),
    diagnostics,
    chains,
    digests,
  });
}

export function checkPluginCapabilityGrants(ast, file = "input.fungi", options = {}) {
  return resolvePluginCapabilityGraph(ast, file, options).diagnostics;
}

export function verifyPluginCapabilityUseK3(graph, chain, capability, opts = {}) {
  const policy = loadPluginCapabilityGrantsPolicy();
  if (!graph || typeof graph !== "object" || graph.verdict !== 1) return -1;
  if (typeof chain !== "string" || typeof capability !== "string" || !isValidCapabilityName(capability)) return -1;
  const revoked = opts && opts.revoked === true ? 1 : 0;
  const freshCheck = opts && opts.freshCheck === false ? 0 : 1;
  const entry = graph.chains && Object.hasOwn(graph.chains, chain) ? graph.chains[chain] : null;
  const inSet = entry && Array.isArray(entry.effective) && entry.effective.includes(capability) ? 1 : 0;
  return policy.pcgUseCheckK3(inSet, revoked, freshCheck);
}
