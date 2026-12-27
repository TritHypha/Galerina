// Test-only signed CPU evidence. Keys exist only in this process's memory.
// Production modules must never import this file.
import { generateKeyPairSync, randomBytes, sign } from "node:crypto";

export const TEST_SCENARIOS = Object.freeze([
  "allow", "missing", "stale", "tampered", "denied", "wrong-key", "replayed", "high-load",
]);

export function createTestCpuEvidence(verifyCpuEvidence, scenario = "allow") {
  if (!TEST_SCENARIOS.includes(scenario)) throw new Error("unknown test hardware evidence scenario");
  const { publicKey, privateKey } = generateKeyPairSync("ed25519");
  const other = generateKeyPairSync("ed25519");
  const keyId = "test-only-ephemeral";
  const trusted = Object.freeze({
    [keyId]: Object.freeze({ publicKey, device: "test-only-device", model: "test-only-cpu" }),
  });
  let reads = 0;
  let verified = 0;
  let lastFrame;

  function frame() {
    const nonce = randomBytes(32).toString("hex");
    const fields = ["galerina-cpu-v1", keyId, "test-only-device", "test-only-cpu", nonce, 49, 29, 3600, 0, 10];
    if (scenario === "stale") fields[9] = 1001;
    if (scenario === "denied") fields[8] = 1;
    const bytes = Buffer.from(JSON.stringify(fields));
    const signature = sign(null, bytes, scenario === "wrong-key" ? other.privateKey : privateKey);
    if (scenario === "tampered") fields[5] = 48;
    const encoded = Buffer.from(JSON.stringify(fields)).toString("base64") + "." + signature.toString("base64");
    return { encoded, nonce };
  }

  return Object.freeze({
    frame,
    async read() {
      reads++;
      if (scenario === "missing") return undefined;
      try {
        const current = frame();
        const challenge = scenario === "replayed" ? randomBytes(32).toString("hex") : current.nonce;
        lastFrame = current.encoded;
        const result = verifyCpuEvidence(lastFrame, challenge, trusted);
        verified++;
        return result;
      } catch {
        return undefined;
      }
    },
    counts() { return { reads, verified }; },
  });
}
