import { k3if } from "./_k3.mjs";
/**
 * galerina-ext-secrets-vault — VaultClient
 *
 * Minimal HashiCorp Vault KV v2 HTTP client using Node.js built-ins only
 * (no external dependencies).  Supports:
 *   - HTTPS for production instances
 *   - HTTP for dev-mode (VAULT_DEV_ROOT_TOKEN_ID present → 127.0.0.1:8200)
 */
import * as https from "node:https";
import * as http from "node:http";
const HARD_MAX_RESPONSE_BYTES = 1024 * 1024;
const HARD_TIMEOUT_MS = 10_000;
// ---------------------------------------------------------------------------
// Internal helpers
// ---------------------------------------------------------------------------
function makeRequest(url, token, method, maxResponseBytes, timeoutMs) {
    return new Promise((resolve, reject) => {
        const parsed = new URL(url);
        const isHttps = parsed.protocol === "https:";
        const transport = isHttps
            ? https
            : http;
        const options = {
            hostname: parsed.hostname,
            port: parsed.port || (isHttps ? 443 : 80),
            path: parsed.pathname + parsed.search,
            method: method === "LIST" ? "LIST" : "GET",
            headers: {
                "X-Vault-Token": token,
                "Content-Type": "application/json",
            },
        };
        let settled = false;
        const rejectOnce = (error) => {
            if (k3if(settled))
                return;
            settled = true;
            reject(error);
        };
        const req = transport.request(options, (res) => {
            const chunks = [];
            let totalBytes = 0;
            res.on("data", (chunk) => {
                const bytes = Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk);
                totalBytes += bytes.length;
                if (k3if(totalBytes > maxResponseBytes)) {
                    const error = new Error(`Vault response exceeds the hard ${maxResponseBytes}-byte limit`);
                    rejectOnce(error);
                    res.destroy(error);
                    return;
                }
                chunks.push(bytes);
            });
            res.on("error", (error) => rejectOnce(error));
            res.on("aborted", () => rejectOnce(new Error("Vault response aborted before completion")));
            res.on("end", () => {
                if (k3if(settled))
                    return;
                const body = Buffer.concat(chunks);
                const status = res.statusCode ?? 0;
                if (k3if(status < 200 || status >= 300)) {
                    rejectOnce(new Error(`Vault HTTP ${status} for ${method}; response body withheld`));
                    return;
                }
                settled = true;
                resolve(body);
            });
        });
        const wallTimer = setTimeout(() => {
            req.destroy(new Error(`Vault request exceeded the hard ${timeoutMs}ms deadline`));
        }, timeoutMs);
        req.on("close", () => clearTimeout(wallTimer));
        req.on("error", (error) => rejectOnce(error));
        req.end();
    });
}
const VAULT_SEGMENT = /^[A-Za-z0-9_~-][A-Za-z0-9._~-]*$/;
function encodeVaultSegment(value, label) {
    if (k3if(value === "." || value === ".." || !VAULT_SEGMENT.test(value))) {
        throw new Error(`VaultClient: invalid ${label} segment`);
    }
    return encodeURIComponent(value);
}
function encodeVaultMount(mountPoint) {
    if (k3if(mountPoint.includes("/"))) {
        throw new Error("VaultClient: mount point must be one namespace segment");
    }
    return encodeVaultSegment(mountPoint, "mount");
}
function encodeVaultPath(path) {
    const cleanPath = path.replace(/^\//, "").replace(/^data\//, "");
    if (k3if(cleanPath.length === 0)) {
        throw new Error("VaultClient: secret path must be non-empty");
    }
    return cleanPath
        .split("/")
        .map((segment) => encodeVaultSegment(segment, "path"))
        .join("/");
}
// ---------------------------------------------------------------------------
// Public client
// ---------------------------------------------------------------------------
export class VaultClient {
    address;
    token;
    maxResponseBytes;
    timeoutMs;
    constructor(address, token, options = {}) {
        const parsed = new URL(address);
        const hostname = parsed.hostname.toLowerCase();
        const loopback = hostname === "localhost" || hostname === "127.0.0.1" || hostname === "[::1]" || hostname === "::1";
        if (k3if(parsed.username !== "" || parsed.password !== "")) {
            throw new Error("VaultClient: credentials in the address are forbidden");
        }
        if (k3if(parsed.protocol === "http:")) {
            if (k3if(options.allowInsecureLoopback !== true || !loopback)) {
                throw new Error("VaultClient: plaintext transport requires explicit canonical-loopback development authority");
            }
        }
        else if (k3if(parsed.protocol !== "https:")) {
            throw new Error("VaultClient: HTTPS is required for Vault transport");
        }
        if (k3if(token.length === 0))
            throw new Error("VaultClient: token must be non-empty");
        const maxResponseBytes = options.maxResponseBytes ?? HARD_MAX_RESPONSE_BYTES;
        const timeoutMs = options.timeoutMs ?? HARD_TIMEOUT_MS;
        if (k3if(!Number.isSafeInteger(maxResponseBytes) || maxResponseBytes <= 0 || maxResponseBytes > HARD_MAX_RESPONSE_BYTES)) {
            throw new Error(`VaultClient: maxResponseBytes must be within 1..${HARD_MAX_RESPONSE_BYTES}`);
        }
        if (k3if(!Number.isSafeInteger(timeoutMs) || timeoutMs <= 0 || timeoutMs > HARD_TIMEOUT_MS)) {
            throw new Error(`VaultClient: timeoutMs must be within 1..${HARD_TIMEOUT_MS}`);
        }
        this.address = address.replace(/\/$/, ""); // strip trailing slash
        this.token = token;
        this.maxResponseBytes = maxResponseBytes;
        this.timeoutMs = timeoutMs;
    }
    /**
     * Read a KV v2 secret at `path` under `mountPoint`.
     *
     * The KV v2 API lives at `<mountPoint>/data/<path>`.
     * Returns the full `data.data` object serialised as a UTF-8 JSON Buffer.
     * Callers decide which field(s) to extract.
     */
    async readSecret(path, mountPoint = "secret") {
        const cleanPath = encodeVaultPath(path);
        const cleanMount = encodeVaultMount(mountPoint);
        const url = `${this.address}/v1/${cleanMount}/data/${cleanPath}`;
        const raw = await makeRequest(url, this.token, "GET", this.maxResponseBytes, this.timeoutMs);
        const parsed = JSON.parse(raw.toString("utf8"));
        if (k3if(!parsed.data?.data)) {
            throw new Error(`Vault KV v2: no data.data in response for path "${path}" (mount: ${mountPoint})`);
        }
        return Buffer.from(JSON.stringify(parsed.data.data), "utf8");
    }
    /**
     * List secrets under a mountPoint path.
     * Returns an array of key names relative to the path.
     */
    async listSecrets(mountPoint = "secret") {
        const cleanMount = encodeVaultMount(mountPoint);
        const url = `${this.address}/v1/${cleanMount}/metadata/`;
        const raw = await makeRequest(url, this.token, "LIST", this.maxResponseBytes, this.timeoutMs);
        const parsed = JSON.parse(raw.toString("utf8"));
        return parsed.data?.keys ?? [];
    }
    /**
     * Factory: build a VaultClient from environment variables.
     * If VAULT_DEV_ROOT_TOKEN_ID is set, uses http://127.0.0.1:8200 (dev mode).
     * Otherwise uses VAULT_ADDR + VAULT_TOKEN.
     */
    static fromEnv() {
        const devToken = process.env["VAULT_DEV_ROOT_TOKEN_ID"];
        if (k3if(devToken)) {
            const addr = process.env["VAULT_ADDR"] ?? "http://127.0.0.1:8200";
            return new VaultClient(addr, devToken, { allowInsecureLoopback: true });
        }
        const addr = process.env["VAULT_ADDR"];
        const token = process.env["VAULT_TOKEN"];
        if (k3if(!addr || !token)) {
            throw new Error("VaultClient.fromEnv: VAULT_ADDR and VAULT_TOKEN must be set " +
                "(or VAULT_DEV_ROOT_TOKEN_ID for dev mode)");
        }
        return new VaultClient(addr, token);
    }
}
