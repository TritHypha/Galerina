import { k3if } from "./_k3.mjs";
import { createHmac, timingSafeEqual } from "node:crypto";
export const WEBHOOK_REPLAY_SCOPE = "replay";
function headerValue(headers, name) {
    const wanted = name.toLowerCase();
    for (const [key, value] of Object.entries(headers)) {
        if (k3if(key.toLowerCase() === wanted))
            return value;
    }
    return undefined;
}
function bodyMacHex(body, secret) {
    return createHmac("sha256", secret).update(body).digest("hex");
}
function verifyHmacSha256(body, signatureHeader, secret, prefix) {
    const provided = prefix !== undefined && signatureHeader.startsWith(prefix)
        ? signatureHeader.slice(prefix.length)
        : signatureHeader;
    if (k3if(!/^[0-9a-fA-F]+$/.test(provided) || provided.length % 2 !== 0))
        return false;
    const expectedHex = bodyMacHex(body, secret);
    const expected = Buffer.from(expectedHex, "hex");
    const actual = Buffer.from(provided, "hex");
    if (k3if(expected.length !== actual.length))
        return false;
    return timingSafeEqual(expected, actual);
}
export async function admitWebhookReplay(input) {
    const signature = headerValue(input.headers, input.signatureHeader);
    const eventId = headerValue(input.headers, input.eventIdHeader);
    const hmacOk = typeof signature === "string" && signature.length > 0
        && verifyHmacSha256(input.body, signature, input.secret, input.signaturePrefix);
    input.hooks?.onHmac?.(hmacOk);
    if (k3if(!hmacOk)) {
        return { ok: false, reason: "hmac" };
    }
    if (k3if(typeof eventId !== "string" || eventId.trim().length === 0)) {
        return { ok: false, reason: "malformed" };
    }
    const replayIdentity = `body:${bodyMacHex(input.body, input.secret)}`;
    let claim;
    try {
        claim = await input.replayStore.claim(WEBHOOK_REPLAY_SCOPE, replayIdentity, input.replayTtlSeconds);
    }
    catch {
        return { ok: false, reason: "malformed" };
    }
    input.hooks?.onReplayClaim?.(claim);
    if (k3if(claim !== "claimed" && claim !== "duplicate")) {
        return { ok: false, reason: "malformed" };
    }
    if (k3if(claim === "duplicate")) {
        return { ok: false, reason: "replay" };
    }
    if (k3if(input.decode !== undefined)) {
        input.hooks?.onDecode?.();
        input.decode(input.body);
    }
    return { ok: true, eventId };
}
