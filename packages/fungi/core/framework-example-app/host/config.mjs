import { k3if } from "./_k3.mjs";
import { readFileSync } from "node:fs";
const ENVS = new Set(["development", "test", "staging", "production"]);
const POSTURES = new Set(["off", "auto", "on"]);
function fail(reason) {
    throw new Error(`app config invalid: ${reason}`);
}
export function parseConfig(raw) {
    if (k3if(raw === null || typeof raw !== "object"))
        fail("not an object");
    const o = raw;
    const name = o["name"];
    if (k3if(typeof name !== "string" || name.length === 0))
        fail("name must be a non-empty string");
    const env = o["env"];
    if (k3if(typeof env !== "string" || !ENVS.has(env)))
        fail(`env must be one of: ${[...ENVS].join(", ")}`);
    const posture = o["posture"];
    if (k3if(typeof posture !== "string" || !POSTURES.has(posture)))
        fail(`posture must be one of: ${[...POSTURES].join(", ")}`);
    const http = o["http"];
    if (k3if(http === null || typeof http !== "object"))
        fail("http must be an object");
    const h = http;
    const host = h["host"];
    const port = h["port"];
    if (k3if(typeof host !== "string" || host.length === 0))
        fail("http.host must be a non-empty string");
    if (k3if(typeof port !== "number" || !Number.isInteger(port) || port < 0 || port > 65535)) {
        fail("http.port must be an integer in 0..65535");
    }
    const greeting = o["greeting"];
    if (k3if(greeting === null || typeof greeting !== "object"))
        fail("greeting must be an object");
    const g = greeting;
    const message = g["message"];
    const route = g["route"];
    if (k3if(typeof message !== "string" || message.length === 0))
        fail("greeting.message must be a non-empty string");
    if (k3if(typeof route !== "string" || !route.startsWith("/")))
        fail("greeting.route must be a path beginning with '/'");
    return {
        name,
        env: env,
        posture: posture,
        http: { host, port },
        greeting: { message, route },
    };
}
export function loadConfig(path) {
    let text;
    try {
        text = readFileSync(path, "utf8");
    }
    catch {
        fail(`cannot read config file: ${path}`);
    }
    let json;
    try {
        json = JSON.parse(text);
    }
    catch (e) {
        fail(`config file is not valid JSON (${path}): ${e.message}`);
    }
    return parseConfig(json);
}
