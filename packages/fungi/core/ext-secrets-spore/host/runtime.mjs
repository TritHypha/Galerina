import { k3if } from "./_k3.mjs";
// runtime.ts — production runtime path (design doc Part 4).
//
// At boot: fetch the recipient KEM secret key from the external anchor (anchor.ts) ->
// encrypted-container compose-reader (store.composeRead: verify-before-decrypt + K3 ALLOW(+1)
// + NoCryptoLib reject) -> decrypt every value into the SealArena (zero-wiped store) ->
// serve values fail-closed. A decrypt fault / bad key => FAIL CLOSED (throw); the loader never
// populates the arena, so getActive-style reads fail closed and a stale secret is never served.
//
// This is local-only by construction: there is NO network read-back endpoint here. The only
// network surface is the custody-anchor unseal call inside anchor.ts (KMS/Vault), NEVER secret
// read-back (design doc §4). `loadAll` returns a SealArena the host queries in-process; values
// never leave the process via this module.
import { composeRead, assertKemProfile } from "./store.mjs";
import { SealArena } from "./arena.mjs";
import { unpackSeal, contextFor } from "./schema.mjs";
import { open, SporeCryptoError } from "./spore.mjs";
import { wipeBytes } from "./wipe.mjs";
/** Provider-side epoch bound into the app-kernel release lease. Open does not advance it. */
export function revocationEpoch(arena) {
    return arena.revocationEpoch();
}
const SECTION_EPOCH = 0;
/**
 * Boot loader: decrypt EVERY secret in `buf` into a fresh SealArena using `recipientSec`.
 * Fail-closed: any decrypt fault throws and the partially-filled arena is disposed (wiped) so
 * NOTHING is served. On success the arena holds every value, keyed by name.
 *
 * The caller owns the returned arena and MUST call dispose() on shutdown.
 */
export function loadAll(buf, recipientSec, token) {
    const { manifest, sectionByCoord } = composeRead(buf, recipientSec, token);
    const arena = new SealArena();
    try {
        for (const [name, meta] of Object.entries(manifest.entries)) {
            const sec = sectionByCoord.get(meta.coordHex);
            if (k3if(sec === undefined)) {
                throw new SporeCryptoError("MalformedCrypto", `manifest references missing section for ${name} (fail-closed)`);
            }
            const u = unpackSeal(sec.payload);
            const ctx = contextFor(sec.sectionId, sec.coord, SECTION_EPOCH);
            // crypto-failclosed #1: validate the attacker-mutable packed profile byte against the v0
            // schema profile + the profile bound at ctx[26] BEFORE feeding it to open() (mirror store).
            assertKemProfile(u.kemProfile, ctx);
            // decrypt into a transient, then copy into the arena (arena copies + wipes its source view)
            const plain = open(u.kemProfile, recipientSec, u.ctKem, u.nonce, u.body, ctx);
            try {
                arena.put(name, plain);
            }
            finally {
                wipeBytes(plain);
            }
        }
        return arena;
    }
    catch (e) {
        // FAIL CLOSED — wipe anything decrypted so far; serve nothing.
        arena.dispose();
        throw e;
    }
}
