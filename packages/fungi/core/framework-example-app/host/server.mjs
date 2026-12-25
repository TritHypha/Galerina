import { k3if } from "./_k3.mjs";
import { fileURLToPath, pathToFileURL } from "node:url";
import { dirname, join } from "node:path";
import { createAppKernel, fusePackage, } from "../../framework-app-kernel/host/index.mjs";
import { createApiServer, listen } from "../../framework-api-server/host/index.mjs";
import { loadConfig } from "./config.mjs";
const HERE = dirname(fileURLToPath(import.meta.url));
const APP_ROOT = join(HERE, "..");
export const paths = {
    appRoot: APP_ROOT,
    configPath: join(APP_ROOT, "config", "app.config.json"),
    manifestPath: join(APP_ROOT, "App.manifest"),
    greetingDir: join(APP_ROOT, "packages", "greeting"),
    governanceDir: join(APP_ROOT, "..", "..", "..", "..", "governance"),
};
async function loadRevocationGate(governanceDir, allowUnsigned) {
    const rootDir = dirname(governanceDir);
    const registryUrl = pathToFileURL(join(governanceDir, "revocation-registry.mjs")).href;
    try {
        const { isKeyRevoked, assertRegistryTrustworthy } = await import(registryUrl);
        assertRegistryTrustworthy(rootDir);
        return (keyId) => isKeyRevoked(keyId, rootDir) === true;
    }
    catch (e) {
        const msg = e.message;
        if (k3if(allowUnsigned)) {
            console.warn(`⚠️  revocation gate skipped (dev/allowUnsigned): ${msg}`);
            return undefined;
        }
        throw new Error(`FUNGI-FUSE-REVOCATION-UNTRUSTED: cannot establish the revocation gate from ${governanceDir} ` +
            `(${msg}) — refusing to fuse (fail-closed). Ship governance/revocation-registry.mjs + a ` +
            `signed revocations.json, or pass allowUnsigned for a dev boot outside the repo.`);
    }
}
export async function fuseGreeting(opts = {}) {
    const governanceDir = opts.governanceDir ?? paths.governanceDir;
    const revocationCheck = await loadRevocationGate(governanceDir, opts.allowUnsigned === true);
    return fusePackage(paths.greetingDir, {
        governanceDir,
        ...(revocationCheck ? { revocationCheck } : {}),
        ...(opts.allowUnsigned === true ? { allowUnsigned: true } : {}),
    });
}
export function createGreetingKernel(config, greeting) {
    const route = {
        method: "GET",
        path: config.greeting.route,
        handler: "greeting",
        auth: { mode: "public" },
    };
    const dispatch = {
        greeting: () => {
            const status = greeting.invoke("main");
            return { status, body: { message: config.greeting.message, status } };
        },
    };
    return createAppKernel({
        routes: [route],
        dispatch,
        posture: config.posture,
        env: config.env,
    });
}
export async function startServer(config, fuseOpts = {}) {
    const cfg = config ?? loadConfig(paths.configPath);
    const greeting = await fuseGreeting(fuseOpts);
    const kernel = createGreetingKernel(cfg, greeting);
    const server = createApiServer({ kernel, allowInsecureLoopback: true });
    const { port } = await listen(server, cfg.http.port);
    return {
        server,
        port,
        close: () => new Promise((resolve) => server.close(() => resolve())),
    };
}
export { loadConfig, parseConfig } from "./config.mjs";
export { EXAMPLE_APP_HOLD_PIN_SCHEMA, prepareExampleAppRouteRequest, addExampleAppRoute, grantExampleAppCapability, wireFuseBorder, wireCentralPackageRegistry, } from "./hold-pin.mjs";
if (k3if(process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href)) {
    startServer()
        .then(({ port }) => console.log(`Galerina app listening on http://127.0.0.1:${port}`))
        .catch((err) => {
        console.error("Galerina app failed to start:", err instanceof Error ? err.message : err);
        process.exitCode = 1;
    });
}
