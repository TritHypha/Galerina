use lz4_flex::frame::{BlockSize, FrameDecoder, FrameEncoder, FrameInfo};
use sha2::{Digest, Sha256};
use zstd::zstd_safe::{find_frame_compressed_size, get_frame_content_size};
#[link(name = "kernel32")]
unsafe extern "system" {
    fn GetCurrentProcess() -> isize;
    fn K32GetProcessMemoryInfo(h: isize, c: *mut usize, n: u32) -> i32;
}
fn peak() -> Option<usize> {
    let mut counts = [0usize; 9];
    // SAFETY: PROCESS_MEMORY_COUNTERS has two DWORDs then eight SIZE_Ts on x64.
    let size = std::mem::size_of_val(&counts) as u32;
    counts[0] = size as usize;
    let ok = unsafe { K32GetProcessMemoryInfo(GetCurrentProcess(), counts.as_mut_ptr(), size) };
    (ok != 0).then_some(counts[1])
}
const CAP: usize = 65536;
fn process(buf: &[u8], scratch: &mut [u8]) -> Option<Vec<u8>> {
    if buf.len() < 57 {
        return None;
    }
    let get = |i: usize| word(&buf[4 * i..]) as usize;
    let (codec, dir, len, raw, room, ratio) = (get(0), get(1), get(2), get(3), get(4), get(5));
    let input = &buf[56..];
    if input.len() != len
        || len > 2 * CAP
        || !(1..=CAP).contains(&raw)
        || !(1..=100).contains(&ratio)
        || !(1..=2).contains(&codec)
        || !(1..=2).contains(&dir)
        || Sha256::digest(input)[..] != buf[24..56]
    {
        return None;
    }
    let n = if dir == 1 {
        if len != raw {
            return None;
        }
        let written = if codec == 1 {
            let info = FrameInfo::new()
                .block_size(BlockSize::Max64KB)
                .content_checksum(true);
            let mut enc = FrameEncoder::with_frame_info(info, io::Cursor::new(&mut *scratch));
            enc.write_all(input).ok()?;
            enc.finish().ok()?.position() as usize
        } else {
            zstd::bulk::compress_to_buffer(input, &mut *scratch, 1).ok()?
        };
        if written > room || raw > written * ratio {
            return None;
        }
        written
    } else {
        if raw > room || raw > len * ratio {
            return None;
        }
        if codec == 1 {
            // Canonical single independent block, 64 KiB profile, required content checksum.
            if len < 20
                || input[..6] != [4, 34, 77, 24, 100, 64]
                || input[len - 8..len - 4] != [0; 4]
                || (word(&input[7..]) & 0x7fffffff) as usize + 19 != len
            {
                return None;
            }
            let mut dec = FrameDecoder::new(input);
            dec.read_exact(&mut scratch[..raw]).ok()?;
            if dec.read(&mut [0]).ok()? != 0 || !dec.into_inner().is_empty() {
                return None;
            }
        } else {
            if find_frame_compressed_size(input).ok()? != len
                || get_frame_content_size(input).ok()?? != raw as u64
            {
                return None;
            }
            let mut dec = zstd::bulk::Decompressor::new().ok()?;
            dec.window_log_max(16).ok()?;
            if dec.decompress_to_buffer(input, &mut scratch[..raw]).ok()? != raw {
                return None;
            }
        }
        raw
    };
    let mut out = Vec::with_capacity(40 + n);
    out.extend_from_slice(&peak()?.to_le_bytes());
    out.extend_from_slice(&Sha256::digest(&scratch[..n]));
    out.extend_from_slice(&scratch[..n]);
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
    let mut scratch = vec![0; 2 * CAP];
    let mut buf = vec![0; 2 * CAP + 56];
    for id in 1..=u32::MAX {
        let mut h = [0; 8];
        if r.read_exact(&mut h).is_err() || word(&h) != id {
            return;
        }
        let len = word(&h[4..]) as usize;
        if len > buf.len() {
            return;
        }

        if r.read_exact(&mut buf[..len]).is_err() {
            return;
        }
        let at = Instant::now();
        let Some(out) = process(&buf[..len], &mut scratch) else {
            return;
        };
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
