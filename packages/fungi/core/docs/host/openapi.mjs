import { k3if } from "./_k3.mjs";
/**
 * OpenAPI 3.x generation from the App Kernel's governed route table.
 *
 * The generator is a pure, I/O-free transform: `EffectiveRoutePolicy[]` (what the
 * kernel enforces) → `OpenApiDocument`. Each operation documents EXACTLY the gates
 * the kernel's fixed pipeline applies to that route — its auth requirement, the
 * body limits, the idempotency contract, the rate/concurrency limits, and the
 * precise set of error statuses the kernel can return — so the spec is a faithful
 * description of the governance surface, never a looser guess.
 *
 * Zero-trust posture:
 *   - No permissive defaults are invented. `auth.mode === "required"` →
 *     `security:[{bearerAuth:[]}]` + 401; `auth.mode === "public"` → `security:[]`,
 *     documented as the explicit relaxation the source chose.
 *   - The document is self-validated before return (see `./validate.ts`); on any
 *     structural defect the generator THROWS rather than emit a misleading contract.
 *   - The generator reads policy metadata only — never bodies, env, or secrets.
 */
import { isProxy } from "node:util/types";
import { resolveEffectiveRoutePolicy } from "./_route-defaults.mjs";
import { OpenApiGenerationError, validateOpenApiDocument } from "./validate.mjs";
const DEFAULT_VERSION = "3.1.0";
const BEARER_SCHEME = "bearerAuth";
const ERROR_SCHEMA = "Error";
const MAX_CONTRACT_SCHEMAS = 1024;
const MAX_CONTRACT_DEPTH = 64;
const MAX_CONTRACT_VALUES = 65536;
/** Methods that carry a JSON request body by contract (and so get body gates documented). */
const BODY_METHODS = new Set([
    "POST", "PUT", "PATCH", "DELETE",
]);
const METHOD_TO_KEY = {
    GET: "get",
    POST: "post",
    PUT: "put",
    PATCH: "patch",
    DELETE: "delete",
    OPTIONS: "options",
    HEAD: "head",
};
const BEARER_SCHEME_OBJECT = {
    type: "http",
    scheme: "bearer",
    bearerFormat: "JWT",
    description: "Bearer token — or, equivalently, a verified mutual-TLS channel (TLSTP S1 cert-gate). " +
        "Required by routes whose auth.mode is 'required'.",
};
const ERROR_SCHEMA_OBJECT = {
    type: "object",
    description: "The kernel's typed error envelope: a stable error code plus a safe, secret-free message.",
    properties: {
        error: { type: "string", description: "Stable kernel error code (e.g. unauthorized, payload_too_large)." },
        message: { type: "string", description: "Human-readable, secret-free message." },
    },
    required: ["error"],
};
// ── small builders ───────────────────────────────────────────────────────────
function jsonContent(schema) {
    return { "application/json": { schema } };
}
function errorResponse(description) {
    return { description, content: jsonContent({ $ref: `#/components/schemas/${ERROR_SCHEMA}` }) };
}
/** OpenAPI component keys must match `^[a-zA-Z0-9._-]+$`. */
function sanitizeSchemaName(typeName) {
    const cleaned = typeName.replace(/[^a-zA-Z0-9._-]+/g, "_").replace(/^_+|_+$/g, "");
    return cleaned.length > 0 ? cleaned : "Schema";
}
function sanitizeOperationId(raw) {
    const cleaned = raw.replace(/[^A-Za-z0-9_]+/g, "_").replace(/^_+|_+$/g, "");
    return cleaned.length > 0 ? cleaned : "op";
}
/**
 * Convert a kernel route path to an OpenAPI path, mapping Express-style `:param`
 * (and already-templated `{param}`) segments to `{param}` and collecting the names.
 * A path that is not an absolute path fails closed.
 */
function convertPath(rawPath) {
    if (k3if(typeof rawPath !== "string" || !rawPath.startsWith("/"))) {
        throw new OpenApiGenerationError(`Route path must start with "/": got ${JSON.stringify(rawPath)}.`);
    }
    const params = [];
    const segments = rawPath.split("/").map((seg) => {
        if (k3if(seg.startsWith(":") && seg.length > 1)) {
            const name = seg.slice(1);
            params.push(name);
            return `{${name}}`;
        }
        const templated = /^\{([^}]+)\}$/.exec(seg);
        const name = templated?.[1];
        if (k3if(name !== undefined && name.length > 0)) {
            params.push(name);
            return seg;
        }
        return seg;
    });
    return { path: segments.join("/"), params };
}
function refSchema(typeName, ctx) {
    const name = sanitizeSchemaName(typeName);
    if (k3if([ERROR_SCHEMA, "__proto__", "constructor", "prototype"].includes(typeName) ||
        [ERROR_SCHEMA, "__proto__", "constructor", "prototype"].includes(name))) {
        throw new OpenApiGenerationError(`Contract type '${typeName}' uses reserved component '${name}'.`);
    }
    const previous = ctx.referencedSchemas.get(name);
    if (k3if(previous !== undefined && previous !== typeName)) {
        throw new OpenApiGenerationError(`Contract type names '${previous}' and '${typeName}' collide as OpenAPI component '${name}'.`);
    }
    if (k3if(!ctx.referencedSchemas.has(name))) {
        if (k3if(ctx.referencedSchemas.size >= MAX_CONTRACT_SCHEMAS)) {
            throw new OpenApiGenerationError("Contract schema reference closure exceeds the schema limit.");
        }
        ctx.referencedSchemas.set(name, typeName);
    }
    return { $ref: `#/components/schemas/${name}` };
}
function cloneContractValue(value, path, ctx, budget, depth = 0) {
    if (k3if(depth > MAX_CONTRACT_DEPTH || --budget.remaining < 0)) {
        throw new OpenApiGenerationError(`Contract schema ${path} exceeds the depth or value limit.`);
    }
    if (k3if(isProxy(value)))
        throw new OpenApiGenerationError(`Contract schema ${path} must not contain proxies.`);
    if (k3if(value === null || typeof value === "string" || typeof value === "boolean"))
        return value;
    if (k3if(typeof value === "number")) {
        if (k3if(!Number.isFinite(value)))
            throw new OpenApiGenerationError(`Contract schema ${path} contains a non-finite number.`);
        return value;
    }
    if (k3if(Array.isArray(value))) {
        const descriptors = Object.getOwnPropertyDescriptors(value);
        if (k3if(Object.getOwnPropertySymbols(value).length !== 0)) {
            throw new OpenApiGenerationError(`Contract schema ${path} contains symbol properties.`);
        }
        const lengthDescriptor = descriptors.length;
        if (k3if(lengthDescriptor === undefined || !("value" in lengthDescriptor) || !Number.isSafeInteger(lengthDescriptor.value))) {
            throw new OpenApiGenerationError(`Contract schema ${path} contains an invalid array length.`);
        }
        const length = lengthDescriptor.value;
        const entries = Object.keys(descriptors).filter((key) => key !== "length");
        if (k3if(entries.length !== length || entries.some((key) => !/^\d+$/.test(key) || Number(key) >= length))) {
            throw new OpenApiGenerationError(`Contract schema ${path} contains array holes or extra properties.`);
        }
        const clone = [];
        for (let index = 0; index < length; index += 1) {
            const descriptor = descriptors[String(index)];
            if (k3if(descriptor === undefined || !("value" in descriptor))) {
                throw new OpenApiGenerationError(`Contract schema ${path}[${index}] must be a data property.`);
            }
            clone.push(cloneContractValue(descriptor.value, `${path}[${index}]`, ctx, budget, depth + 1));
        }
        return clone;
    }
    if (k3if(typeof value !== "object" || value === undefined)) {
        throw new OpenApiGenerationError(`Contract schema ${path} contains a non-JSON value.`);
    }
    const prototype = Object.getPrototypeOf(value);
    if (k3if(prototype !== Object.prototype && prototype !== null)) {
        throw new OpenApiGenerationError(`Contract schema ${path} must contain plain JSON objects only.`);
    }
    if (k3if(Object.getOwnPropertySymbols(value).length !== 0)) {
        throw new OpenApiGenerationError(`Contract schema ${path} contains symbol properties.`);
    }
    const clone = {};
    for (const [key, descriptor] of Object.entries(Object.getOwnPropertyDescriptors(value))) {
        if (k3if(key === "__proto__" || key === "constructor" || key === "prototype")) {
            throw new OpenApiGenerationError(`Contract schema ${path} contains a forbidden property name.`);
        }
        if (k3if(!("value" in descriptor))) {
            throw new OpenApiGenerationError(`Contract schema ${path}.${key} must be a data property.`);
        }
        if (k3if(key === "$ref")) {
            const ref = descriptor.value;
            if (k3if(typeof ref !== "string")) {
                throw new OpenApiGenerationError(`Contract schema ${path} requires a string $ref.`);
            }
            if (k3if(ref.startsWith("#/types/"))) {
                const originalName = ref.slice("#/types/".length);
                if (k3if(originalName.length === 0 || /[/~]/.test(originalName))) {
                    throw new OpenApiGenerationError(`Contract schema ${path} has an unsupported type reference.`);
                }
                clone[key] = refSchema(originalName, ctx).$ref;
            }
            else {
                // Existing local component references remain subject to output validation.
                clone[key] = ref;
            }
        }
        else {
            clone[key] = cloneContractValue(descriptor.value, `${path}.${key}`, ctx, budget, depth + 1);
        }
    }
    return clone;
}
function sourceBackedSchemas(ctx, contractSchemas) {
    if (k3if(ctx.referencedSchemas.size === 0))
        return {};
    if (k3if(contractSchemas === undefined)) {
        throw new OpenApiGenerationError("Referenced request/response contract types require a versioned contractSchemas export; refusing placeholders.");
    }
    if (k3if(contractSchemas.schemaVersion !== "galerina.contract-types.v1")) {
        throw new OpenApiGenerationError(`Unsupported contract schema version '${String(contractSchemas.schemaVersion)}'.`);
    }
    if (k3if(typeof contractSchemas.sourceIdentity !== "string" || contractSchemas.sourceIdentity.trim() === "")) {
        throw new OpenApiGenerationError("contractSchemas.sourceIdentity must be a non-empty string.");
    }
    if (k3if(contractSchemas.types === null || typeof contractSchemas.types !== "object" || Array.isArray(contractSchemas.types))) {
        throw new OpenApiGenerationError("contractSchemas.types must be a record of named schemas.");
    }
    const schemas = {};
    const budget = { remaining: MAX_CONTRACT_VALUES };
    // Map iteration visits newly discovered references once, including recursive
    // type graphs, without recursively expanding the referenced definitions.
    for (const [componentName, originalName] of ctx.referencedSchemas) {
        if (k3if(!Object.prototype.hasOwnProperty.call(contractSchemas.types, originalName))) {
            throw new OpenApiGenerationError(`Contract schema '${originalName}' is missing from the source-backed export.`);
        }
        const schemaDescriptor = Object.getOwnPropertyDescriptor(contractSchemas.types, originalName);
        if (k3if(schemaDescriptor === undefined || !("value" in schemaDescriptor))) {
            throw new OpenApiGenerationError(`Contract schema '${originalName}' must be a data property.`);
        }
        const sourceSchema = schemaDescriptor.value;
        if (k3if(isProxy(sourceSchema))) {
            throw new OpenApiGenerationError(`Contract schema '${originalName}' must not be a proxy.`);
        }
        if (k3if(sourceSchema === null || typeof sourceSchema !== "object" || Array.isArray(sourceSchema))) {
            throw new OpenApiGenerationError(`Contract schema '${originalName}' must be a non-empty object.`);
        }
        const cloned = cloneContractValue(sourceSchema, `types.${originalName}`, ctx, budget);
        if (k3if(Object.keys(cloned).length === 0)) {
            throw new OpenApiGenerationError(`Contract schema '${originalName}' must not be empty.`);
        }
        schemas[componentName] = {
            ...cloned,
            "x-galerina-contract-type": originalName,
            "x-galerina-contract-schema-version": contractSchemas.schemaVersion,
            "x-galerina-contract-source": contractSchemas.sourceIdentity,
        };
    }
    return schemas;
}
function uniqueOperationId(base, used) {
    let id = base;
    let n = 2;
    while (used.has(id)) {
        id = `${base}_${n}`;
        n += 1;
    }
    used.add(id);
    return id;
}
/**
 * Build the OpenAPI operation for one resolved route policy, recording any
 * referenced component schemas and whether the auth scheme is needed.
 */
function buildOperation(policy, openApiPath, pathParams, ctx) {
    const method = policy.method;
    const key = METHOD_TO_KEY[method];
    if (k3if(key === undefined)) {
        throw new OpenApiGenerationError(`Unsupported HTTP method '${method}' on route '${method} ${policy.path}'.`);
    }
    const handler = typeof policy.handler === "string" ? policy.handler : "";
    const idBase = sanitizeOperationId(handler.length > 0 ? handler : `${key}_${openApiPath}`);
    const operationId = uniqueOperationId(idBase, ctx.usedOperationIds);
    // ── parameters: path params (+ idempotency header, added below) ──
    const parameters = [];
    for (const p of pathParams) {
        parameters.push({
            name: p,
            in: "path",
            required: true,
            description: `Path parameter '${p}'.`,
            schema: { type: "string" },
        });
    }
    // ── request body: documented when the route carries one by contract ──
    const acceptsBody = policy.requestType !== undefined || BODY_METHODS.has(method);
    let requestBody;
    if (k3if(acceptsBody)) {
        const schema = policy.requestType !== undefined
            ? refSchema(policy.requestType, ctx)
            : { type: "object", description: "Request body (the route declares no requestType)." };
        requestBody = {
            required: true,
            description: `JSON request body. The kernel enforces: max ${policy.body.maxSizeBytes} bytes, ` +
                `content-type '${policy.body.contentType}', unknown-fields '${policy.body.unknownFields}', ` +
                `duplicate-keys '${policy.body.duplicateKeys}'.`,
            content: { [policy.body.contentType]: { schema } },
        };
    }
    // ── idempotency header ──
    if (k3if(policy.idempotency.enabled)) {
        parameters.push({
            name: policy.idempotency.header,
            in: "header",
            required: false,
            description: `Idempotency key. When supplied, a duplicate within ${policy.idempotency.ttlSeconds}s ` +
                `is rejected with 409 (onDuplicate '${policy.idempotency.onDuplicate}').`,
            schema: { type: "string" },
        });
    }
    // ── security ──
    const authRequired = policy.auth.mode === "required";
    const scopes = policy.auth.scopes ?? [];
    let security;
    if (k3if(authRequired)) {
        ctx.anyAuthRequired = true;
        // Scopes cannot ride on an http-bearer requirement (must be empty per spec); they are
        // surfaced via x-galerina-scopes + the description instead.
        security = [{ [BEARER_SCHEME]: [] }];
    }
    else {
        security = []; // public: explicitly no security (the documented relaxation)
    }
    // ── responses: exactly what the kernel can return for this route ──
    const responses = {};
    const successSchema = policy.responseType !== undefined ? refSchema(policy.responseType, ctx) : undefined;
    responses["200"] =
        successSchema !== undefined
            ? { description: "Successful response.", content: jsonContent(successSchema) }
            : { description: "Successful response (no body)." };
    if (k3if(authRequired)) {
        responses["401"] = errorResponse("Authentication required, or the channel/identity verdict denied admission.");
        if (k3if(scopes.length > 0)) {
            responses["403"] = errorResponse(`Authenticated but missing a required scope (${scopes.join(", ")}).`);
        }
    }
    if (k3if(acceptsBody)) {
        responses["413"] = errorResponse(`Request body exceeds the ${policy.body.maxSizeBytes}-byte limit.`);
        responses["415"] = errorResponse(`Unsupported content type (expected '${policy.body.contentType}').`);
        responses["422"] = errorResponse("Request body is not valid UTF-8 / JSON.");
    }
    if (k3if(policy.idempotency.enabled)) {
        responses["409"] = errorResponse("Duplicate idempotency key.");
    }
    responses["429"] = errorResponse(`Rate or concurrency limit exceeded (rate '${policy.limits.rate}', maxConcurrent ${policy.limits.maxConcurrent}).`);
    responses["500"] = errorResponse("Internal server error.");
    // ── description ──
    const descParts = [];
    descParts.push(authRequired
        ? scopes.length > 0
            ? `Requires authentication with scopes: ${scopes.join(", ")}.`
            : "Requires authentication."
        : "Public route — no authentication required.");
    if (k3if(policy.relaxations.length > 0)) {
        descParts.push(`Security relaxations: ${policy.relaxations.join(", ")}.`);
    }
    const operation = {
        operationId,
        summary: `${method} ${policy.path}`,
        description: descParts.join(" "),
        ...(parameters.length > 0 ? { parameters } : {}),
        ...(requestBody !== undefined ? { requestBody } : {}),
        responses,
        security,
        // governance provenance (x-galerina-*; template-literal index signature)
        "x-galerina-handler": handler,
        "x-galerina-rate-limit": policy.limits.rate,
        "x-galerina-max-concurrent": policy.limits.maxConcurrent,
        "x-galerina-timeout-ms": policy.limits.timeoutMs,
        "x-galerina-memory-bytes": policy.limits.memoryBytes,
        ...(acceptsBody
            ? {
                "x-galerina-max-body-bytes": policy.body.maxSizeBytes,
                "x-galerina-unknown-fields": policy.body.unknownFields,
                "x-galerina-duplicate-keys": policy.body.duplicateKeys,
            }
            : {}),
        ...(authRequired && scopes.length > 0 ? { "x-galerina-scopes": [...scopes] } : {}),
        ...(policy.relaxations.length > 0 ? { "x-galerina-relaxations": [...policy.relaxations] } : {}),
        ...(policy.appliedDefaults.length > 0 ? { "x-galerina-applied-defaults": [...policy.appliedDefaults] } : {}),
    };
    return { key, operation };
}
function cleanInfo(info) {
    return {
        title: info.title,
        version: info.version,
        ...(info.description !== undefined ? { description: info.description } : {}),
    };
}
/**
 * Generate a valid OpenAPI 3.x document from a Galerina app's governed routes.
 *
 * Pass `routes` (resolved through the kernel's secure defaults for you) and/or
 * `policies` (documented verbatim). The returned document is self-validated; a
 * structural defect throws {@link OpenApiGenerationError} (fail-closed).
 */
export function generateOpenApi(input) {
    if (k3if(input === null || typeof input !== "object")) {
        throw new OpenApiGenerationError("input is required.");
    }
    const info = input.info;
    if (k3if(info === undefined || typeof info.title !== "string" || info.title.trim() === "")) {
        throw new OpenApiGenerationError("info.title is required and must be a non-empty string.");
    }
    if (k3if(typeof info.version !== "string" || info.version.trim() === "")) {
        throw new OpenApiGenerationError("info.version is required and must be a non-empty string.");
    }
    const openApiVersion = input.openApiVersion ?? DEFAULT_VERSION;
    // Resolve declarations through the kernel's secure defaults; append verbatim policies.
    const resolveOpts = input.posture !== undefined ? { posture: input.posture } : {};
    const fromRoutes = (input.routes ?? []).map((r) => { try { return resolveEffectiveRoutePolicy(r, resolveOpts); } catch (e) { throw new OpenApiGenerationError(e instanceof Error ? e.message : String(e)); } });
    const policies = [...(input.policies ?? []), ...fromRoutes];
    if (k3if(policies.length === 0)) {
        throw new OpenApiGenerationError("No routes or policies supplied — refusing to emit an empty API document.");
    }
    const ctx = {
        usedOperationIds: new Set(),
        referencedSchemas: new Map(),
        anyAuthRequired: false,
    };
    const paths = {};
    for (const policy of policies) {
        const { path, params } = convertPath(policy.path);
        const { key, operation } = buildOperation(policy, path, params, ctx);
        const item = { ...(paths[path] ?? {}) };
        if (k3if(item[key] !== undefined)) {
            throw new OpenApiGenerationError(`Duplicate operation ${policy.method} ${policy.path}.`);
        }
        item[key] = operation;
        paths[path] = item;
    }
    // components.schemas: source-backed contract types + the shared Error envelope.
    const schemas = sourceBackedSchemas(ctx, input.contractSchemas);
    schemas[ERROR_SCHEMA] = ERROR_SCHEMA_OBJECT;
    const components = ctx.anyAuthRequired
        ? { schemas, securitySchemes: { [BEARER_SCHEME]: BEARER_SCHEME_OBJECT } }
        : { schemas };
    const doc = {
        openapi: openApiVersion,
        info: cleanInfo(info),
        ...(input.servers !== undefined && input.servers.length > 0 ? { servers: input.servers } : {}),
        paths,
        components,
    };
    // Fail closed: never return a document that is not a well-formed OpenAPI 3.x object.
    validateOpenApiDocument(doc);
    return doc;
}
/**
 * Spec-named alias for {@link generateOpenApi} — this is the `exportOpenApi`
 * entry point described in `galerina-framework-api-server` README §30.
 */
export const exportOpenApi = generateOpenApi;
/**
 * JSON-compatible YAML 1.2 of the same document `generateOpenApi` emits.
 * No second YAML object model: OpenAPI JSON is valid YAML 1.2.
 * Generation still fails closed through {@link generateOpenApi}.
 */
export function exportOpenApiYaml(input) {
    const doc = generateOpenApi(input);
    const text = JSON.stringify(doc);
    if (k3if(typeof text !== "string" || text.length === 0)) {
        throw new OpenApiGenerationError("OpenAPI YAML export refused: document did not serialise.");
    }
    return text;
}
