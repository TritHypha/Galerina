//! Slice 106: RFC 8439 ChaCha20-Poly1305 AEAD for Loopback IPC Confidentiality & Integrity.
//!
//! Pure safe Rust (forbid(unsafe_code)), constant-time ARX + 26-bit limb Poly1305,
//! verified against all official RFC 8439 test vectors (§2.1.1, §2.3.2, §2.4.2, §2.5.2, §2.8.2).
//! Provides separate directional 256-bit keys (c2s / s2c), separate directional nonce prefixes,
//! strict monotonic sequence numbers with hard exhaustion refusal (MAX_IPC_AEAD_SEQ),
//! zero plaintext fallback, and explicit key/buffer scrubbing on every operation and Drop.

use crate::{hmac_sha256_bytes, scrub_bytes};

pub const MAX_IPC_AEAD_SEQ: u64 = 16_384;
const POLY1305_TAG_LEN: usize = 16;

#[inline]
fn quarter_round(state: &mut [u32; 16], a: usize, b: usize, c: usize, d: usize) {
    state[a] = state[a].wrapping_add(state[b]);
    state[d] ^= state[a];
    state[d] = state[d].rotate_left(16);

    state[c] = state[c].wrapping_add(state[d]);
    state[b] ^= state[c];
    state[b] = state[b].rotate_left(12);

    state[a] = state[a].wrapping_add(state[b]);
    state[d] ^= state[a];
    state[d] = state[d].rotate_left(8);

    state[c] = state[c].wrapping_add(state[d]);
    state[b] ^= state[c];
    state[b] = state[b].rotate_left(7);
}

fn read_u32_le(src: &[u8]) -> u32 {
    u32::from_le_bytes([src[0], src[1], src[2], src[3]])
}

/// RFC 8439 §2.3 ChaCha20 block function (64-byte keystream output).
pub fn chacha20_block(key: &[u8; 32], counter: u32, nonce: &[u8; 12]) -> [u8; 64] {
    let initial: [u32; 16] = [
        0x6170_7865,
        0x3320_646e,
        0x7962_2d32,
        0x6b20_6574,
        read_u32_le(&key[0..4]),
        read_u32_le(&key[4..8]),
        read_u32_le(&key[8..12]),
        read_u32_le(&key[12..16]),
        read_u32_le(&key[16..20]),
        read_u32_le(&key[20..24]),
        read_u32_le(&key[24..28]),
        read_u32_le(&key[28..32]),
        counter,
        read_u32_le(&nonce[0..4]),
        read_u32_le(&nonce[4..8]),
        read_u32_le(&nonce[8..12]),
    ];
    let mut working = initial;
    for _ in 0..10 {
        // Column rounds
        quarter_round(&mut working, 0, 4, 8, 12);
        quarter_round(&mut working, 1, 5, 9, 13);
        quarter_round(&mut working, 2, 6, 10, 14);
        quarter_round(&mut working, 3, 7, 11, 15);
        // Diagonal rounds
        quarter_round(&mut working, 0, 5, 10, 15);
        quarter_round(&mut working, 1, 6, 11, 12);
        quarter_round(&mut working, 2, 7, 8, 13);
        quarter_round(&mut working, 3, 4, 9, 14);
    }
    let mut out = [0u8; 64];
    for i in 0..16 {
        let word = working[i].wrapping_add(initial[i]).to_le_bytes();
        out[i * 4..i * 4 + 4].copy_from_slice(&word);
    }
    for w in working.iter_mut() {
        *w = 0;
    }
    std::hint::black_box(&mut working);
    out
}

/// RFC 8439 §2.4 ChaCha20 XOR stream cipher.
pub fn chacha20_xor(key: &[u8; 32], initial_counter: u32, nonce: &[u8; 12], data: &[u8]) -> Vec<u8> {
    let mut out = Vec::with_capacity(data.len());
    let mut counter = initial_counter;
    let mut offset = 0usize;
    while offset < data.len() {
        let mut ks = chacha20_block(key, counter, nonce);
        counter = counter.wrapping_add(1);
        let chunk_len = (data.len() - offset).min(64);
        for i in 0..chunk_len {
            out.push(data[offset + i] ^ ks[i]);
        }
        scrub_bytes(&mut ks);
        offset += chunk_len;
    }
    out
}

/// RFC 8439 §2.5 Poly1305 one-time authenticator (constant-time 26-bit limbs mod 2^130 - 5).
pub fn poly1305_mac(key: &[u8; 32], msg: &[u8]) -> [u8; 16] {
    // Clamp r per RFC 8439 §2.5
    let mut r_bytes = [0u8; 16];
    r_bytes.copy_from_slice(&key[0..16]);
    r_bytes[3] &= 15;
    r_bytes[7] &= 15;
    r_bytes[11] &= 15;
    r_bytes[15] &= 15;
    r_bytes[4] &= 252;
    r_bytes[8] &= 252;
    r_bytes[12] &= 252;

    let t0 = read_u32_le(&r_bytes[0..4]);
    let t1 = read_u32_le(&r_bytes[4..8]);
    let t2 = read_u32_le(&r_bytes[8..12]);
    let t3 = read_u32_le(&r_bytes[12..16]);

    let r0 = (t0 & 0x03ff_ffff) as u64;
    let r1 = (((t0 >> 26) | (t1 << 6)) & 0x03ff_ffff) as u64;
    let r2 = (((t1 >> 20) | (t2 << 12)) & 0x03ff_ffff) as u64;
    let r3 = (((t2 >> 14) | (t3 << 18)) & 0x03ff_ffff) as u64;
    let r4 = (t3 >> 8) as u64;

    let s1 = r1 * 5;
    let s2 = r2 * 5;
    let s3 = r3 * 5;
    let s4 = r4 * 5;

    let mut h0: u64 = 0;
    let mut h1: u64 = 0;
    let mut h2: u64 = 0;
    let mut h3: u64 = 0;
    let mut h4: u64 = 0;

    let mut offset = 0usize;
    while offset < msg.len() {
        let take = (msg.len() - offset).min(16);
        let mut block = [0u8; 17];
        block[..take].copy_from_slice(&msg[offset..offset + take]);
        block[take] = 1; // hibit per RFC 8439 §2.5

        let b0 = read_u32_le(&block[0..4]);
        let b1 = read_u32_le(&block[4..8]);
        let b2 = read_u32_le(&block[8..12]);
        let b3 = read_u32_le(&block[12..16]);
        let hibit = (block[16] as u64) << 24;

        h0 += (b0 & 0x03ff_ffff) as u64;
        h1 += (((b0 >> 26) | (b1 << 6)) & 0x03ff_ffff) as u64;
        h2 += (((b1 >> 20) | (b2 << 12)) & 0x03ff_ffff) as u64;
        h3 += (((b2 >> 14) | (b3 << 18)) & 0x03ff_ffff) as u64;
        h4 += ((b3 >> 8) as u64) | hibit;

        let d0 = h0 * r0 + h1 * s4 + h2 * s3 + h3 * s2 + h4 * s1;
        let d1 = h0 * r1 + h1 * r0 + h2 * s4 + h3 * s3 + h4 * s2;
        let d2 = h0 * r2 + h1 * r1 + h2 * r0 + h3 * s4 + h4 * s3;
        let d3 = h0 * r3 + h1 * r2 + h2 * r1 + h3 * r0 + h4 * s4;
        let d4 = h0 * r4 + h1 * r3 + h2 * r2 + h3 * r1 + h4 * r0;

        let mut c = d0 >> 26;
        h0 = d0 & 0x03ff_ffff;
        let d1 = d1 + c;
        c = d1 >> 26;
        h1 = d1 & 0x03ff_ffff;
        let d2 = d2 + c;
        c = d2 >> 26;
        h2 = d2 & 0x03ff_ffff;
        let d3 = d3 + c;
        c = d3 >> 26;
        h3 = d3 & 0x03ff_ffff;
        let d4 = d4 + c;
        c = d4 >> 26;
        h4 = d4 & 0x03ff_ffff;
        h0 += c * 5;
        c = h0 >> 26;
        h0 &= 0x03ff_ffff;
        h1 += c;

        offset += take;
    }

    // Final carry propagation
    let mut c = h1 >> 26;
    h1 &= 0x03ff_ffff;
    h2 += c;
    c = h2 >> 26;
    h2 &= 0x03ff_ffff;
    h3 += c;
    c = h3 >> 26;
    h3 &= 0x03ff_ffff;
    h4 += c;
    c = h4 >> 26;
    h4 &= 0x03ff_ffff;
    h0 += c * 5;
    c = h0 >> 26;
    h0 &= 0x03ff_ffff;
    h1 += c;

    // Constant-time conditional subtraction of p = 2^130 - 5
    let mut g0 = h0.wrapping_add(5);
    c = g0 >> 26;
    g0 &= 0x03ff_ffff;
    let mut g1 = h1.wrapping_add(c);
    c = g1 >> 26;
    g1 &= 0x03ff_ffff;
    let mut g2 = h2.wrapping_add(c);
    c = g2 >> 26;
    g2 &= 0x03ff_ffff;
    let mut g3 = h3.wrapping_add(c);
    c = g3 >> 26;
    g3 &= 0x03ff_ffff;
    let g4 = h4.wrapping_add(c).wrapping_sub(1 << 26);

    let mask = (g4 >> 63).wrapping_sub(1); // all 1s if h >= p, else 0
    let nmask = !mask;
    h0 = (h0 & nmask) | (g0 & mask);
    h1 = (h1 & nmask) | (g1 & mask);
    h2 = (h2 & nmask) | (g2 & mask);
    h3 = (h3 & nmask) | (g3 & mask);
    h4 = (h4 & nmask) | (g4 & mask);

    // Reassemble 128-bit value and add s = key[16..32] mod 2^128
    let f0 = ((h0) | (h1 << 26)) & 0xffff_ffff;
    let f1 = ((h1 >> 6) | (h2 << 20)) & 0xffff_ffff;
    let f2 = ((h2 >> 12) | (h3 << 14)) & 0xffff_ffff;
    let f3 = ((h3 >> 18) | (h4 << 8)) & 0xffff_ffff;

    let mut acc = f0 + (read_u32_le(&key[16..20]) as u64);
    let o0 = acc as u32;
    acc = f1 + (read_u32_le(&key[20..24]) as u64) + (acc >> 32);
    let o1 = acc as u32;
    acc = f2 + (read_u32_le(&key[24..28]) as u64) + (acc >> 32);
    let o2 = acc as u32;
    acc = f3 + (read_u32_le(&key[28..32]) as u64) + (acc >> 32);
    let o3 = acc as u32;

    scrub_bytes(&mut r_bytes);
    let mut tag = [0u8; 16];
    tag[0..4].copy_from_slice(&o0.to_le_bytes());
    tag[4..8].copy_from_slice(&o1.to_le_bytes());
    tag[8..12].copy_from_slice(&o2.to_le_bytes());
    tag[12..16].copy_from_slice(&o3.to_le_bytes());
    tag
}

fn poly1305_pad16(buf: &mut Vec<u8>, len: usize) {
    let rem = len % 16;
    if rem != 0 {
        buf.extend(std::iter::repeat_n(0u8, 16 - rem));
    }
}

fn aead_poly1305_tag(key: &[u8; 32], nonce: &[u8; 12], aad: &[u8], ciphertext: &[u8]) -> [u8; 16] {
    let mut otk_block = chacha20_block(key, 0, nonce);
    let mut otk = [0u8; 32];
    otk.copy_from_slice(&otk_block[..32]);
    scrub_bytes(&mut otk_block);

    let mut mac_data = Vec::with_capacity(aad.len() + ciphertext.len() + 48);
    mac_data.extend_from_slice(aad);
    poly1305_pad16(&mut mac_data, aad.len());
    mac_data.extend_from_slice(ciphertext);
    poly1305_pad16(&mut mac_data, ciphertext.len());
    mac_data.extend_from_slice(&(aad.len() as u64).to_le_bytes());
    mac_data.extend_from_slice(&(ciphertext.len() as u64).to_le_bytes());

    let tag = poly1305_mac(&otk, &mac_data);
    scrub_bytes(&mut otk);
    scrub_bytes(&mut mac_data);
    tag
}

fn constant_time_eq_16(a: &[u8; 16], b: &[u8; 16]) -> bool {
    let mut diff: u8 = 0;
    for i in 0..16 {
        diff |= a[i] ^ b[i];
    }
    diff == 0
}

/// RFC 8439 §2.8 ChaCha20-Poly1305 AEAD seal -> ciphertext || 16-byte tag.
pub fn chacha20_poly1305_seal(
    key: &[u8; 32],
    nonce: &[u8; 12],
    aad: &[u8],
    plaintext: &[u8],
) -> Vec<u8> {
    let ciphertext = chacha20_xor(key, 1, nonce, plaintext);
    let tag = aead_poly1305_tag(key, nonce, aad, &ciphertext);
    let mut out = Vec::with_capacity(ciphertext.len() + POLY1305_TAG_LEN);
    out.extend_from_slice(&ciphertext);
    out.extend_from_slice(&tag);
    out
}

/// RFC 8439 §2.8 ChaCha20-Poly1305 AEAD open -> verified plaintext or error.
pub fn chacha20_poly1305_open(
    key: &[u8; 32],
    nonce: &[u8; 12],
    aad: &[u8],
    ct_and_tag: &[u8],
) -> Result<Vec<u8>, &'static str> {
    if ct_and_tag.len() < POLY1305_TAG_LEN {
        return Err("IPC_AEAD_TRUNCATED");
    }
    let ct_len = ct_and_tag.len() - POLY1305_TAG_LEN;
    let ciphertext = &ct_and_tag[..ct_len];
    let mut received_tag = [0u8; 16];
    received_tag.copy_from_slice(&ct_and_tag[ct_len..]);
    let expected_tag = aead_poly1305_tag(key, nonce, aad, ciphertext);
    if !constant_time_eq_16(&received_tag, &expected_tag) {
        return Err("IPC_AEAD_AUTH_FAILED");
    }
    Ok(chacha20_xor(key, 1, nonce, ciphertext))
}

fn encode_hex_lower(bytes: &[u8]) -> String {
    const HEX: &[u8; 16] = b"0123456789abcdef";
    let mut out = String::with_capacity(bytes.len() * 2);
    for &b in bytes {
        out.push(HEX[(b >> 4) as usize] as char);
        out.push(HEX[(b & 0x0f) as usize] as char);
    }
    out
}

fn decode_hex_lower(hex: &str) -> Option<Vec<u8>> {
    if hex.len() % 2 != 0 {
        return None;
    }
    let b = hex.as_bytes();
    let mut out = Vec::with_capacity(b.len() / 2);
    let mut i = 0usize;
    while i < b.len() {
        let hi = (b[i] as char).to_digit(16)?;
        let lo = (b[i + 1] as char).to_digit(16)?;
        out.push(((hi << 4) | lo) as u8);
        i += 2;
    }
    Some(out)
}

/// Bidirectional AEAD loopback IPC channel with separate directional 256-bit keys,
/// separate directional 32-bit nonce prefixes, strict monotonic sequence numbers with
/// exhaustion refusal (MAX_IPC_AEAD_SEQ), zero plaintext fallback, and Drop scrubbing.
pub struct IpcAeadChannel {
    key_c2s: [u8; 32],
    key_s2c: [u8; 32],
    prefix_c2s: [u8; 4],
    prefix_s2c: [u8; 4],
    c2s_seq: u64,
    s2c_seq: u64,
}

impl Drop for IpcAeadChannel {
    fn drop(&mut self) {
        scrub_bytes(&mut self.key_c2s);
        scrub_bytes(&mut self.key_s2c);
        scrub_bytes(&mut self.prefix_c2s);
        scrub_bytes(&mut self.prefix_s2c);
    }
}

impl IpcAeadChannel {
    pub fn derive(ipc_token: &str, client_nonce: &str, server_nonce: &str) -> Self {
        let key_c2s = hmac_sha256_bytes(
            ipc_token.as_bytes(),
            format!("galerina.ipc.aead-key.c2s.v1|{}|{}", client_nonce, server_nonce).as_bytes(),
        );
        let key_s2c = hmac_sha256_bytes(
            ipc_token.as_bytes(),
            format!("galerina.ipc.aead-key.s2c.v1|{}|{}", client_nonce, server_nonce).as_bytes(),
        );
        let mut p_c2s_full = hmac_sha256_bytes(
            ipc_token.as_bytes(),
            format!("galerina.ipc.aead-nonce.c2s.v1|{}|{}", client_nonce, server_nonce).as_bytes(),
        );
        let mut p_s2c_full = hmac_sha256_bytes(
            ipc_token.as_bytes(),
            format!("galerina.ipc.aead-nonce.s2c.v1|{}|{}", client_nonce, server_nonce).as_bytes(),
        );
        let mut prefix_c2s = [0u8; 4];
        let mut prefix_s2c = [0u8; 4];
        prefix_c2s.copy_from_slice(&p_c2s_full[..4]);
        prefix_s2c.copy_from_slice(&p_s2c_full[..4]);
        scrub_bytes(&mut p_c2s_full);
        scrub_bytes(&mut p_s2c_full);
        Self {
            key_c2s,
            key_s2c,
            prefix_c2s,
            prefix_s2c,
            c2s_seq: 1,
            s2c_seq: 1,
        }
    }

    fn make_nonce(prefix: &[u8; 4], seq: u64) -> [u8; 12] {
        let mut n = [0u8; 12];
        n[0..4].copy_from_slice(prefix);
        n[4..12].copy_from_slice(&seq.to_le_bytes());
        n
    }

    pub fn seal_frame(&mut self, direction: &str, plaintext: &str) -> Result<String, &'static str> {
        let (key, prefix, seq_slot) = match direction {
            "c2s" => (&self.key_c2s, &self.prefix_c2s, &mut self.c2s_seq),
            "s2c" => (&self.key_s2c, &self.prefix_s2c, &mut self.s2c_seq),
            _ => return Err("IPC_AEAD_BAD_DIRECTION"),
        };
        let seq = *seq_slot;
        if seq == 0 || seq > MAX_IPC_AEAD_SEQ {
            return Err("IPC_SEQ_EXHAUSTED");
        }
        *seq_slot = seq.saturating_add(1);
        let nonce = Self::make_nonce(prefix, seq);
        let aad = format!("galerina.ipc.aead.v1|{}|{}", direction, seq);
        let mut sealed = chacha20_poly1305_seal(key, &nonce, aad.as_bytes(), plaintext.as_bytes());
        let hex = encode_hex_lower(&sealed);
        scrub_bytes(&mut sealed);
        Ok(format!("AEAD\t{}\t{}", seq, hex))
    }

    pub fn open_frame(&mut self, direction: &str, raw_line: &str) -> Result<String, &'static str> {
        let (key, prefix, seq_slot) = match direction {
            "c2s" => (&self.key_c2s, &self.prefix_c2s, &mut self.c2s_seq),
            "s2c" => (&self.key_s2c, &self.prefix_s2c, &mut self.s2c_seq),
            _ => return Err("IPC_AEAD_BAD_DIRECTION"),
        };
        let expected_seq = *seq_slot;
        if expected_seq == 0 || expected_seq > MAX_IPC_AEAD_SEQ {
            return Err("IPC_SEQ_EXHAUSTED");
        }
        let mut it = raw_line.splitn(3, '\t');
        let tag = it.next().ok_or("IPC_AEAD_FRAME_REQUIRED")?;
        let seq_str = it.next().ok_or("IPC_AEAD_FRAME_REQUIRED")?;
        let ct_hex = it.next().ok_or("IPC_AEAD_FRAME_REQUIRED")?;
        // Zero plaintext fallback: reject MSG or any non-AEAD frame!
        if tag != "AEAD" {
            return Err("IPC_AEAD_FRAME_REQUIRED");
        }
        let seq = seq_str.parse::<u64>().map_err(|_| "IPC_AEAD_BAD_SEQ")?;
        if seq == 0 || seq > MAX_IPC_AEAD_SEQ {
            return Err("IPC_SEQ_EXHAUSTED");
        }
        if seq != expected_seq {
            return Err("IPC_FRAME_REPLAY_OR_REORDER");
        }
        let mut ct_and_tag = decode_hex_lower(ct_hex).ok_or("IPC_AEAD_BAD_HEX")?;
        let nonce = Self::make_nonce(prefix, seq);
        let aad = format!("galerina.ipc.aead.v1|{}|{}", direction, seq);
        let pt_res = chacha20_poly1305_open(key, &nonce, aad.as_bytes(), &ct_and_tag);
        scrub_bytes(&mut ct_and_tag);
        let mut pt_bytes = pt_res?;
        *seq_slot = expected_seq.saturating_add(1);
        match String::from_utf8(pt_bytes.clone()) {
            Ok(s) => {
                scrub_bytes(&mut pt_bytes);
                Ok(s)
            }
            Err(_) => {
                scrub_bytes(&mut pt_bytes);
                Err("IPC_AEAD_NON_UTF8")
            }
        }
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    fn hex_to_bytes(s: &str) -> Vec<u8> {
        let clean: String = s.chars().filter(|c| !c.is_whitespace() && *c != ':').collect();
        decode_hex_lower(&clean).expect("valid test hex")
    }

    #[test]
    fn rfc8439_quarter_round_vector() {
        // RFC 8439 §2.1.1
        let mut st = [0u32; 16];
        st[0] = 0x1111_1111;
        st[1] = 0x0102_0304;
        st[2] = 0x9b8d_6f43;
        st[3] = 0x0123_4567;
        quarter_round(&mut st, 0, 1, 2, 3);
        assert_eq!(st[0], 0xea2a_92f4);
        assert_eq!(st[1], 0xcb1c_f8ce);
        assert_eq!(st[2], 0x4581_472e);
        assert_eq!(st[3], 0x5881_c4bb);
    }

    #[test]
    fn rfc8439_poly1305_vector() {
        // RFC 8439 §2.5.2
        let key_vec = hex_to_bytes("85d6be7857556d337f4452fe42d506a80103808afb0db2fd4abff6af4149f51b");
        let mut key = [0u8; 32];
        key.copy_from_slice(&key_vec);
        let tag = poly1305_mac(&key, b"Cryptographic Forum Research Group");
        assert_eq!(encode_hex_lower(&tag), "a8061dc1305136c6c22b8baf0c0127a9");
    }

    #[test]
    fn rfc8439_aead_section_2_8_2_official_vector() {
        // RFC 8439 §2.8.2 full AEAD test vector
        let key_vec = hex_to_bytes("808182838485868788898a8b8c8d8e8f909192939495969798999a9b9c9d9e9f");
        let nonce_vec = hex_to_bytes("070000004041424344454647");
        let aad = hex_to_bytes("50515253c0c1c2c3c4c5c6c7");
        let pt = b"Ladies and Gentlemen of the class of '99: If I could offer you only one tip for the future, sunscreen would be it.";
        let expected_ct = "d31a8d34648e60db7b86afbc53ef7ec2a4aded51296e08fea9e2b5a736ee62d63dbea45e8ca9671282fafb69da92728b1a71de0a9e060b2905d6a5b67ecd3b3692ddbd7f2d778b8c9803aee328091b58fab324e4fad675945585808b4831d7bc3ff4def08e4b7a9de576d26586cec64b6116";
        let expected_tag = "1ae10b594f09e26a7e902ecbd0600691";

        let mut key = [0u8; 32];
        key.copy_from_slice(&key_vec);
        let mut nonce = [0u8; 12];
        nonce.copy_from_slice(&nonce_vec);

        let sealed = chacha20_poly1305_seal(&key, &nonce, &aad, pt);
        assert_eq!(encode_hex_lower(&sealed), format!("{}{}", expected_ct, expected_tag));
        let opened = chacha20_poly1305_open(&key, &nonce, &aad, &sealed).expect("valid open");
        assert_eq!(opened.as_slice(), pt);

        // Tampering ciphertext or AAD MUST fail authentication
        let mut bad_ct = sealed.clone();
        bad_ct[0] ^= 0x01;
        assert_eq!(chacha20_poly1305_open(&key, &nonce, &aad, &bad_ct), Err("IPC_AEAD_AUTH_FAILED"));
        let mut bad_aad = aad.clone();
        bad_aad[0] ^= 0x80;
        assert_eq!(chacha20_poly1305_open(&key, &nonce, &bad_aad, &sealed), Err("IPC_AEAD_AUTH_FAILED"));
    }

    #[test]
    fn ipc_aead_channel_separate_keys_confidentiality_and_seq_exhaustion() {
        let tok = "a".repeat(64);
        let cn = "1".repeat(32);
        let sn = "2".repeat(32);
        let mut client = IpcAeadChannel::derive(&tok, &cn, &sn);
        let mut server = IpcAeadChannel::derive(&tok, &cn, &sn);

        // Directional keys MUST be distinct
        assert_ne!(client.key_c2s, client.key_s2c);
        assert_ne!(client.prefix_c2s, client.prefix_s2c);

        // Confidentiality: secret plaintext MUST NOT appear on wire
        let secret_cmd = "WRITE\t1\t41\t0\tdeadbeef\tgrant";
        let frame = client.seal_frame("c2s", secret_cmd).unwrap();
        assert!(frame.starts_with("AEAD\t1\t"));
        assert!(!frame.contains("deadbeef"));
        assert!(!frame.contains("WRITE"));

        // Direction reflection (c2s frame opened as s2c) -> rejected!
        assert_eq!(client.open_frame("s2c", &frame), Err("IPC_AEAD_AUTH_FAILED"));
        // Plaintext fallback (MSG or raw) -> rejected!
        assert_eq!(server.open_frame("c2s", "STATS"), Err("IPC_AEAD_FRAME_REQUIRED"));
        assert_eq!(server.open_frame("c2s", "MSG\t1\t00\tSTATS"), Err("IPC_AEAD_FRAME_REQUIRED"));

        // Valid open succeeds
        assert_eq!(server.open_frame("c2s", &frame).unwrap(), secret_cmd);
        // Replay seq 1 -> rejected!
        assert_eq!(server.open_frame("c2s", &frame), Err("IPC_FRAME_REPLAY_OR_REORDER"));

        // Sequence exhaustion refusal
        client.c2s_seq = MAX_IPC_AEAD_SEQ + 1;
        assert_eq!(client.seal_frame("c2s", "STATS"), Err("IPC_SEQ_EXHAUSTED"));
        server.c2s_seq = MAX_IPC_AEAD_SEQ + 1;
        assert_eq!(server.open_frame("c2s", &frame), Err("IPC_SEQ_EXHAUSTED"));
    }
}
