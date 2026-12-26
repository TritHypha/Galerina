import {openSync, readSync, closeSync} from "node:fs";
import {createHash} from "node:crypto";
import {
  evaluateFreshMemoryAclAuthority,
  isFreshMemoryAclAdmission,
  recordFreshMemoryAclEffect,
  verifyFreshCustodyWasm,
} from "./k3-acl-final-authority.mjs";

const pin = "6e3932e5ee664bd8d258db7e202f86ba25dfbd3ee7f390c45eeaf3cf86950d0e";
const wasmSize = 480;
const MAX_ENTRIES = 1048576;
const MAX_ACCESS_LOG = 1048576;

function loadGovernedGate() {
  let fd;
  try {
    fd = openSync(new URL("../wasm/governed_memory.wasm", import.meta.url), "r");
    const buffer = Buffer.alloc(wasmSize + 1);
    let count = 0;
    while (count < buffer.length) {
      const n = readSync(fd, buffer, count, buffer.length - count, null);
      if (n === 0) break;
      count += n;
    }
    closeSync(fd);
    fd = undefined;
    const bytes = buffer.subarray(0, count);
    if (count !== wasmSize || createHash("sha256").update(bytes).digest("hex") !== pin) return false;
    if (!WebAssembly.validate(bytes)) return false;
    const module = new WebAssembly.Module(bytes);
    if (WebAssembly.Module.imports(module).length !== 0) return false;
    return new WebAssembly.Instance(module).exports;
  } catch {
    if (fd !== undefined) {
      try { closeSync(fd); } catch { return false; }
    }
    return false;
  }
}

const gate = loadGovernedGate();

function verifyFreshGovernedCustody() {
  return verifyFreshCustodyWasm(new URL("../wasm/governed_memory.wasm", import.meta.url), wasmSize, pin);
}

// Only an omitted action retains the default read operation.
function governedAclAction(req) {
  const action = req.action;
  if (action === undefined) return "read";
  return action;
}

function qualifierToCode(qualifier) {
  if (qualifier === "protected") return 1;
  if (qualifier === "redacted") return 2;
  if (qualifier === "" || qualifier === undefined) return 0;
  return -1;
}

export function createGovernedMemory() {
  const store = new Map();
  let counter = 0;

  function register(ownerFlow, qualifier, baseType) {
    const nextId = counter + 1;
    const ownerPresent = typeof ownerFlow === "string" && ownerFlow.length > 0 ? 1 : 0;
    const baseTypePresent = typeof baseType === "string" && baseType.length > 0 ? 1 : 0;
    const qCode = qualifierToCode(qualifier);
    const verdict = gate
      ? gate.governedRegisterK3(ownerPresent, qCode, baseTypePresent, nextId, MAX_ENTRIES)
      : 0;
    if (verdict !== 1) {
      throw new Error("Governed memory registration refused (K3=" + verdict + ")");
    }
    counter = nextId;
    const id = "gv-" + counter;
    const tag = Object.freeze({
      id,
      ownerFlow,
      baseType,
      qualifier,
      createdAt: Date.now(),
      accessLog: Object.freeze([]),
    });
    store.set(id, tag);
    return tag;
  }

  function access(id, accessorFlow) {
    const tag = store.get(id);
    const registered = tag !== undefined ? 1 : 0;
    const accessorPresent = typeof accessorFlow === "string" && accessorFlow.length > 0 ? 1 : 0;
    const currentLen = tag !== undefined ? tag.accessLog.length : 0;
    const verdict = gate
      ? gate.governedAccessRecordK3(registered, accessorPresent, currentLen, MAX_ACCESS_LOG)
      : 0;
    if (verdict !== 1) return;
    const updated = Object.freeze({
      ...tag,
      accessLog: Object.freeze([...tag.accessLog, accessorFlow]),
    });
    store.set(id, updated);
  }

  function canAccessK3(id, accessorFlow) {
    if (!gate) return 0;
    const tag = store.get(id);
    const registered = tag !== undefined ? 1 : 0;
    const accessorPresent = typeof accessorFlow === "string" && accessorFlow.length > 0 ? 1 : 0;
    const qCode = tag !== undefined ? qualifierToCode(tag.qualifier) : 0;
    const ownerMatches = tag !== undefined && accessorFlow === tag.ownerFlow ? 1 : 0;
    return gate.governedCanAccessK3(registered, ownerMatches, accessorPresent, qCode, 1);
  }

  function canAccess(id, accessorFlow) {
    if (!gate) return false;
    const verdict = canAccessK3(id, accessorFlow);
    return gate.governedCanAccessExit(verdict) === 1;
  }

  function canAccessWithAclK3(id, accessorFlow, aclRequest) {
    const custodyVerdict = canAccessK3(id, accessorFlow);
    const req = aclRequest && typeof aclRequest === "object" ? aclRequest : {};
    return evaluateFreshMemoryAclAuthority({
      principal: accessorFlow,
      resource: id,
      action: governedAclAction(req),
      aclSource: req.aclSource,
      effectAuth: req.effectAuth,
      cachedAuth: req.cachedAuth,
      memoryCustodyVerdict: custodyVerdict,
      scratchBuffer: req.scratchBuffer,
    }, verifyFreshGovernedCustody);
  }

  function accessWithAcl(id, accessorFlow, aclRequest) {
    const custodyVerdict = canAccessK3(id, accessorFlow);
    const req = aclRequest && typeof aclRequest === "object" ? aclRequest : {};
    const callback = req.executeEffect;
    const decision = evaluateFreshMemoryAclAuthority({
      principal: accessorFlow,
      resource: id,
      action: governedAclAction(req),
      aclSource: req.aclSource,
      effectAuth: req.effectAuth,
      cachedAuth: req.cachedAuth,
      memoryCustodyVerdict: custodyVerdict,
      scratchBuffer: req.scratchBuffer,
    }, verifyFreshGovernedCustody);
    if (!isFreshMemoryAclAdmission(decision)) return decision;
    access(id, accessorFlow);
    if (typeof callback === "function") {
      callback();
    }
    return recordFreshMemoryAclEffect(decision);
  }

  // Slice 14: every allocation lifecycle operation rechecks the governed
  // owner and a fresh ACL decision. The caller cannot supply its own authority.
  async function openAllocations(id, accessorFlow, options, aclProvider) {
    const refused = (k3, reason) => Object.freeze({ok: false, k3, reason});
    if (typeof aclProvider !== "function") return refused(0, "governed-authority-unavailable");
    if (!options || typeof options !== "object" || Array.isArray(options) ||
        Object.getPrototypeOf(options) !== Object.prototype) return refused(-1, "invalid-options");
    const descriptors = Object.getOwnPropertyDescriptors(options);
    if (Reflect.ownKeys(options).some(k => typeof k !== "string" || !Object.hasOwn(descriptors[k], "value")) ||
        Object.hasOwn(descriptors, "authorize")) return refused(-1, "invalid-options");
    const copy = Object.fromEntries(Object.entries(descriptors).map(([k, d]) => [k, d.value]));
    let lifecycle;
    try {
      lifecycle = await import(new URL("./allocation-lifecycle.mjs", import.meta.url).href);
    } catch {
      return refused(0, "lifecycle-unavailable");
    }
    copy.authorize = operation => {
      const custody = canAccessK3(id, accessorFlow);
      if (custody !== 1) return custody === -1 ? -1 : 0;
      const supplied = aclProvider(operation);
      const req = supplied && typeof supplied === "object" ? supplied : {};
      const decision = evaluateFreshMemoryAclAuthority({
        principal: accessorFlow,
        resource: id,
        action: "write",
        aclSource: req.aclSource,
        effectAuth: req.effectAuth,
        cachedAuth: req.cachedAuth,
        memoryCustodyVerdict: custody,
        scratchBuffer: req.scratchBuffer,
      }, verifyFreshGovernedCustody);
      const loaded = lifecycle.loadAllocationLifecycleGate();
      if (loaded.k3 !== 1) return loaded.k3;
      const acl = isFreshMemoryAclAdmission(decision) ? 1 : decision?.verdict === -1 ? -1 : 0;
      return loaded.gate.allocationLifecycleEvidenceK3(canAccessK3(id, accessorFlow), acl);
    };
    return lifecycle.openAllocationLifecycle(copy);
  }

  function getAll() {
    return [...store.values()];
  }

  function getAccessLog(id) {
    return store.get(id)?.accessLog ?? [];
  }

  return Object.freeze({
    register,
    access,
    canAccess,
    canAccessK3,
    canAccessWithAclK3,
    accessWithAcl,
    openAllocations,
    getAll,
    getAccessLog,
  });
}
