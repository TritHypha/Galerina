use std::arch::x86_64::*;
// Only contiguous, length-checked signed byte lanes enter the AVX2 loop.
#[target_feature(enable = "avx2")]
unsafe fn dot(x: &[i8], y: &[i8]) -> i32 {
    assert_eq!(x.len(), y.len());
    let mut sum = _mm256_setzero_si256();
    let mut i = 0;
    while i + 16 <= x.len() {
        // SAFETY: each unaligned read stays inside its checked 16-lane slice.
        let (a, b) = unsafe {
            (
                _mm_loadu_si128(x.as_ptr().add(i).cast()),
                _mm_loadu_si128(y.as_ptr().add(i).cast()),
            )
        };
        sum = _mm256_add_epi32(
            sum,
            _mm256_madd_epi16(_mm256_cvtepi8_epi16(a), _mm256_cvtepi8_epi16(b)),
        );
        i += 16;
    }
    let mut parts = [0i32; 8];
    // SAFETY: parts owns exactly one 256-bit register of space.
    unsafe { _mm256_storeu_si256(parts.as_mut_ptr().cast(), sum) };
    parts.iter().sum::<i32>()
        + x[i..]
            .iter()
            .zip(&y[i..])
            .map(|(&a, &b)| a as i32 * b as i32)
            .sum::<i32>()
}
fn lane(raw: &[u8], fmt: usize) -> Option<i8> {
    let x = raw[0] as i8;
    if fmt == 3 {
        return (x == 0 || x == 1).then_some(x);
    }
    if fmt == 2 {
        return Some(x);
    }
    let bits = u16::from_le_bytes([raw[0], raw[1]]);
    if bits & 32767 == 0 {
        return Some(0);
    }
    let exp = ((bits >> 10) & 31) as i32;
    if !(12..=19).contains(&exp) {
        return None;
    }
    let m = 1024 + (bits & 1023) as i32;
    let units = m >> (22 - exp);
    if units << (22 - exp) != m {
        return None;
    }
    i8::try_from(if bits & 32768 != 0 { -units } else { units }).ok()
}
fn process(buf: &[u8]) -> Option<Vec<u8>> {
    if buf.len() < 24 {
        return None;
    }
    let get = |i: usize| word(&buf[i * 4..]) as usize;
    let (kind, n, d, k, f, metric) = (get(0), get(1), get(2), get(3), get(4), get(5));
    let mut out = Vec::new();
    if n == 0 || n > 65536 {
        return None;
    }
    if kind == 1 {
        if !(1..=1536).contains(&d)
            || !(1..=n.min(256)).contains(&k)
            || !(1..=3).contains(&f)
            || !(1..=3).contains(&metric)
            || (metric == 3) != (f == 3)
            || !is_x86_feature_detected!("avx2")
        {
            return None;
        }
        let size = if f == 1 { 2 } else { 1 };
        if buf.len() != 24 + (n + 1) * d * size || buf.len() + n * 16 > 16777216 {
            return None;
        }
        let mut q = vec![0i8; d];
        let mut x = q.clone();
        let mut rows = buf[24..].chunks_exact(d * size);
        let copy = |to: &mut [i8], from: &[u8]| -> Option<()> {
            for (a, b) in to.iter_mut().zip(from.chunks_exact(size)) {
                *a = lane(b, f)?
            }
            Some(())
        };
        copy(&mut q, rows.next()?)?;
        // SAFETY: feature checked above. All rows and the query have d lanes.
        let mul = |a: &[i8], b: &[i8]| unsafe { dot(a, b) };
        let qq = mul(&q, &q);
        let mut ranked = Vec::with_capacity(n);
        for (id, row) in rows.enumerate() {
            copy(&mut x, row)?;
            let xy = mul(&q, &x);
            let score = match metric {
                1 => xy as f64 / if f == 1 { 64.0 } else { 1.0 },
                2 => {
                    let norm = (qq as f64 * mul(&x, &x) as f64).sqrt();
                    if norm == 0.0 {
                        return None;
                    }
                    xy as f64 / norm
                }
                _ => (2 * xy - qq - mul(&x, &x)) as f64,
            };
            ranked.push((id, score));
        }
        ranked.sort_unstable_by(|a, b| b.1.total_cmp(&a.1).then(a.0.cmp(&b.0)));
        for &(id, score) in &ranked[..k] {
            out.extend_from_slice(&(id as u32).to_le_bytes());
            out.extend_from_slice(&score.to_le_bytes());
        }
    } else if kind == 2 {
        let (edges, start, depth) = (d, k, f);
        if edges > 250000
            || start >= n
            || !(1..=6).contains(&depth)
            || metric != 1
            || buf.len() != 4 * (7 + n + edges * 2)
            || get(6) != 0
            || get(6 + n) != edges
        {
            return None;
        }
        let mut seen = vec![false; n];
        seen[start] = true;
        let mut front = vec![start];
        let mut count = 1;
        for hop in 1..=depth {
            let mut next = Vec::new();
            for v in front {
                let a = get(6 + v);
                let b = get(7 + v);
                if a > b || b > edges || b - a > 1024 {
                    return None;
                }
                for e in a..b {
                    let j = 7 + n + 2 * e;
                    let u = get(j);
                    let weight = get(j + 1);
                    if u >= n || weight > 1000 {
                        return None;
                    }
                    if !seen[u] {
                        if count >= 4096 || next.len() >= 1024 {
                            return None;
                        }
                        seen[u] = true;
                        next.push(u);
                        count += 1;
                        for val in [u, hop, weight] {
                            out.extend_from_slice(&(val as u32).to_le_bytes())
                        }
                    }
                }
            }
            front = next;
            if front.is_empty() {
                break;
            }
        }
    } else {
        return None;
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
        if len > 16777216 {
            return;
        }
        let mut buf = vec![0; len];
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
