use aes_gcm::{Aes256Gcm, KeyInit, Nonce, aead::AeadInPlace};
use ed25519_dalek::{Signature, Signer, SigningKey, VerifyingKey};
use ring::digest::{SHA256, digest};
use zeroize::Zeroizing;
fn take<'a, const N: usize>(p: &mut &'a [u8]) -> Option<&'a [u8; N]> {
    let (a, b) = p.split_at_checked(N)?;
    *p = b;
    a.try_into().ok()
}
// Private operations are scoped to disposable software keys. No key files.
fn process(mut p: &[u8]) -> Option<Zeroizing<Vec<u8>>> {
    let op = take::<1>(&mut p)?[0];
    let mut out = Zeroizing::new(Vec::new());
    match op {
        1 | 2 => {
            if p.len() > 4194304 {
                return None;
            }
            if op == 1 {
                out.extend_from_slice(digest(&SHA256, p).as_ref())
            } else {
                out.extend_from_slice(blake3::hash(p).as_bytes())
            }
        }
        3 => {
            let key = VerifyingKey::from_bytes(take(&mut p)?).ok()?;
            let sig = Signature::from_bytes(take(&mut p)?);
            if p.len() > 4194304 {
                return None;
            }
            out.push(u8::from(key.verify_strict(p, &sig).is_ok()));
        }
        4 => {
            let k = SigningKey::from_bytes(take(&mut p)?);
            if p.len() > 4194304 {
                return None;
            }
            out.extend_from_slice(&k.sign(p).to_bytes());
        }
        5 | 6 => {
            if !is_x86_feature_detected!("aes") || !is_x86_feature_detected!("pclmulqdq") {
                return None;
            }
            let cipher = Aes256Gcm::new(take::<32>(&mut p)?.into());
            let iv = Nonce::from_slice(take::<12>(&mut p)?);
            let tag = if op == 6 {
                Some(take::<16>(&mut p)?)
            } else {
                None
            };
            if p.len() > 4194304 {
                return None;
            }
            out.reserve_exact(p.len() + 16);
            out.extend_from_slice(p);
            if let Some(tag) = tag {
                cipher
                    .decrypt_in_place_detached(iv, b"", &mut out, tag.into())
                    .ok()?;
            } else {
                let mac = cipher.encrypt_in_place_detached(iv, b"", &mut out).ok()?;
                out.extend_from_slice(&mac);
            }
        }
        _ => return None,
    }
    Some(out)
}
use std::io::{self, Read, Write};
use std::time::Instant;
fn word(b: &[u8]) -> u32 {
    u32::from_le_bytes(b[..4].try_into().unwrap())
}
fn main() {
    let mut r = io::stdin().lock();
    let mut w = io::stdout().lock();
    for id in 1..=u32::MAX {
        let mut h = [0; 8];
        if r.read_exact(&mut h).is_err() || word(&h) != id {
            return;
        }
        let len = word(&h[4..]) as usize;
        if len > 4194401 {
            return;
        }
        let mut buf = Zeroizing::new(vec![0; len]);
        if r.read_exact(&mut buf).is_err() {
            return;
        }
        let at = Instant::now();
        let Some(out) = process(&buf) else { return };
        let elapsed = at.elapsed().as_micros() as u32;
        let header = [
            id.to_le_bytes(),
            (out.len() as u32).to_le_bytes(),
            elapsed.to_le_bytes(),
        ]
        .concat();
        if w.write_all(&header)
            .and_then(|_| w.write_all(&out))
            .and_then(|_| w.flush())
            .is_err()
        {
            return;
        }
    }
}
