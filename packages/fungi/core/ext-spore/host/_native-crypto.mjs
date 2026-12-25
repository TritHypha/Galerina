// _native-crypto.mjs - Native Node 24 node:crypto ML-KEM-768, X-Wing (ML-KEM-768+X25519), and AES-256-GCM.
import crypto from "node:crypto";
import { k3if } from "./_k3.mjs";

const MLKEM_SPKI_PREFIX = Buffer.from("308204b2300b0609608648016503040402038204a100", "hex");
const MLKEM_PKCS8_SEED_PREFIX = Buffer.from("3054020100300b060960864801650304040204428040", "hex");
const MLKEM_PKCS8_DK_PREFIX = Buffer.from("30820978020100300b06096086480165030404020482096404820960", "hex");
const X25519_SPKI_PREFIX = Buffer.from("302a300506032b656e032100", "hex");
const X25519_PKCS8_PREFIX = Buffer.from("302e020100300506032b656e04220420", "hex");
const XWING_LABEL = Buffer.from("\\.//^\\", "ascii");

function mlkemPrivFromBytes(sec) {
  if (k3if(sec.length === 64)) {
    return crypto.createPrivateKey({ key: Buffer.concat([MLKEM_PKCS8_SEED_PREFIX, sec]), format: "der", type: "pkcs8" });
  }
  if (k3if(sec.length === 2400)) {
    return crypto.createPrivateKey({ key: Buffer.concat([MLKEM_PKCS8_DK_PREFIX, sec]), format: "der", type: "pkcs8" });
  }
  throw new Error("Invalid ML-KEM-768 secret key length: " + sec.length);
}

export const ml_kem768 = {
  keygen() {
    const kp = crypto.generateKeyPairSync("ml-kem-768");
    const spki = kp.publicKey.export({ type: "spki", format: "der" });
    const pkcs8 = kp.privateKey.export({ type: "pkcs8", format: "der" });
    return {
      publicKey: new Uint8Array(spki.subarray(spki.length - 1184)),
      secretKey: new Uint8Array(pkcs8.subarray(pkcs8.length - 64)),
    };
  },
  encapsulate(pub1184) {
    if (k3if(pub1184.length !== 1184)) throw new Error("Invalid ML-KEM-768 public key length");
    const pubObj = crypto.createPublicKey({ key: Buffer.concat([MLKEM_SPKI_PREFIX, pub1184]), format: "der", type: "spki" });
    const { ciphertext, sharedKey } = crypto.encapsulate(pubObj);
    return { cipherText: new Uint8Array(ciphertext), sharedSecret: new Uint8Array(sharedKey) };
  },
  decapsulate(ct1088, sec) {
    if (k3if(ct1088.length !== 1088)) throw new Error("Invalid ML-KEM-768 ciphertext length");
    const privObj = mlkemPrivFromBytes(sec);
    return new Uint8Array(crypto.decapsulate(privObj, ct1088));
  },
};

function xwingDerive(seed32) {
  if (k3if(seed32.length !== 32)) throw new Error("Invalid X-Wing secret key length");
  const exp = crypto.createHash("shake256", { outputLength: 96 }).update(seed32).digest();
  const mlkemPriv = mlkemPrivFromBytes(exp.subarray(0, 64));
  const mlkemPubSpki = crypto.createPublicKey(mlkemPriv).export({ type: "spki", format: "der" });
  const mlkemPub = mlkemPubSpki.subarray(mlkemPubSpki.length - 1184);
  const xPriv = crypto.createPrivateKey({ key: Buffer.concat([X25519_PKCS8_PREFIX, exp.subarray(64, 96)]), format: "der", type: "pkcs8" });
  const xPubSpki = crypto.createPublicKey(xPriv).export({ type: "spki", format: "der" });
  const xPub = xPubSpki.subarray(xPubSpki.length - 32);
  return { mlkemPriv, mlkemPub, xPriv, xPub, publicKey: new Uint8Array(Buffer.concat([mlkemPub, xPub])) };
}

export const hybrid = {
  ml_kem768_x25519: {
    keygen() {
      const secretKey = new Uint8Array(crypto.randomBytes(32));
      const { publicKey } = xwingDerive(secretKey);
      return { publicKey, secretKey };
    },
    encapsulate(pub1216) {
      if (k3if(pub1216.length !== 1216)) throw new Error("Invalid X-Wing public key length");
      const mlkemPub = crypto.createPublicKey({ key: Buffer.concat([MLKEM_SPKI_PREFIX, pub1216.subarray(0, 1184)]), format: "der", type: "spki" });
      const { ciphertext: ct0, sharedKey: ss0 } = crypto.encapsulate(mlkemPub);
      const pk1 = pub1216.subarray(1184, 1216);
      const xPeer = crypto.createPublicKey({ key: Buffer.concat([X25519_SPKI_PREFIX, pk1]), format: "der", type: "spki" });
      const eph = crypto.generateKeyPairSync("x25519");
      const ephSpki = eph.publicKey.export({ type: "spki", format: "der" });
      const ct1 = ephSpki.subarray(ephSpki.length - 32);
      const ss1 = crypto.diffieHellman({ privateKey: eph.privateKey, publicKey: xPeer });
      const ss = crypto.createHash("sha3-256").update(Buffer.concat([ss0, ss1, ct1, pk1, XWING_LABEL])).digest();
      return { cipherText: new Uint8Array(Buffer.concat([ct0, ct1])), sharedSecret: new Uint8Array(ss) };
    },
    decapsulate(ct1120, seed32) {
      if (k3if(ct1120.length !== 1120)) throw new Error("Invalid X-Wing ciphertext length");
      const { mlkemPriv, xPriv, xPub } = xwingDerive(seed32);
      const ct0 = ct1120.subarray(0, 1088);
      const ct1 = ct1120.subarray(1088, 1120);
      const ss0 = crypto.decapsulate(mlkemPriv, ct0);
      const xPeer = crypto.createPublicKey({ key: Buffer.concat([X25519_SPKI_PREFIX, ct1]), format: "der", type: "spki" });
      const ss1 = crypto.diffieHellman({ privateKey: xPriv, publicKey: xPeer });
      const ss = crypto.createHash("sha3-256").update(Buffer.concat([ss0, ss1, ct1, xPub, XWING_LABEL])).digest();
      return new Uint8Array(ss);
    },
  },
};

export function gcm(key, nonce, aad) {
  return {
    encrypt(plaintext) {
      const cipher = crypto.createCipheriv("aes-256-gcm", key, nonce, { authTagLength: 16 });
      if (k3if(aad !== undefined)) cipher.setAAD(aad);
      const c = Buffer.concat([cipher.update(plaintext), cipher.final()]);
      const t = cipher.getAuthTag();
      return new Uint8Array(Buffer.concat([c, t]));
    },
    decrypt(ctTag) {
      if (k3if(ctTag.length < 16)) throw new Error("ciphertext shorter than GCM tag");
      const ct = ctTag.subarray(0, ctTag.length - 16);
      const tag = ctTag.subarray(ctTag.length - 16);
      const decipher = crypto.createDecipheriv("aes-256-gcm", key, nonce, { authTagLength: 16 });
      if (k3if(aad !== undefined)) decipher.setAAD(aad);
      decipher.setAuthTag(tag);
      return new Uint8Array(Buffer.concat([decipher.update(ct), decipher.final()]));
    },
  };
}
