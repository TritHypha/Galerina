//! Zero-data adapter for one approved diagnostic reservation. No alternate backend.
use galerina_vok_authority::{MemoryStatus, SecretArena};
use std::{env, fs, io::{self, Write}, process::ExitCode};

const PAGE: usize = 4096;
const CAP: usize = 67_108_864;
const KERNEL: &str = "6.18.58.1-microsoft-standard-WSL2";

fn measured() -> bool {
    let Ok(kernel) = fs::read_to_string("/proc/sys/kernel/osrelease") else { return false };
    let Ok(limits) = fs::read_to_string("/proc/self/limits") else { return false };
    let Ok(status) = fs::read_to_string("/proc/self/status") else { return false };
    let Ok(aux) = fs::read("/proc/self/auxv") else { return false };
    let limit = |label: &str, value: &str| {
        return limits.lines().filter_map(|s| s.strip_prefix(label))
            .any(|s| s.split_whitespace().take(2).eq([value, value]));
    };
    return cfg!(all(target_os="linux", target_arch="x86_64"))
        && kernel.trim() == KERNEL && limit("Max locked memory","67108864")
        && limit("Max core file size","0")
        && aux.chunks_exact(16).any(|p| p[..8] == 6u64.to_ne_bytes() && p[8..] == 4096u64.to_ne_bytes())
        && status.lines().any(|s| s.strip_prefix("CapEff:").map(str::trim) == Some("0000000000000000"));
}

// Recheck the host's exact per-mapping quote before calling the frozen arena.
// No worker-supplied totals are returned to the controller as evidence.
fn debit(bytes: usize, held: usize, cap: usize, slots: usize, max_slots: usize, known: usize) -> (i8,usize) {
    if known != 1 || bytes == 0 || bytes > 2_147_479_552 || cap == 0 || cap > CAP
        || max_slots == 0 || max_slots > 4096 || held > 2_147_483_647 || slots > 4096 {
        return (0,0);
    }
    let Some(top) = bytes.checked_add(PAGE-1) else { return (0,0) };
    let Some(cost) = (top/PAGE).checked_mul(PAGE) else { return (0,0) };
    let Some(room) = cap.checked_sub(held) else { return (-1,0) };
    if cost > room || slots >= max_slots { return (-1,0) }
    return (1,cost);
}

fn run() -> i8 {
    let args: Vec<_> = env::args().skip(1).take(12).collect();
    if args.len() != 11 || !measured() { return -1 }
    let mut numbers = [0usize;10];
    for (i, value) in numbers.iter_mut().enumerate() {
        let Ok(v) = args[i].parse::<usize>() else { return -1 };
        if args[i] != v.to_string() || v > i32::MAX as usize { return -1 }
        *value = v;
    }
    let [epoch, allocation, generation, bytes, charge, held, cap, slots, max_slots, known] = numbers;
    let nonce = &args[10];
    if epoch == 0 || allocation == 0 || generation == 0 || generation >= 2_147_483_646
        || nonce.len() != 32 || !nonce.bytes().all(|x| x.is_ascii_hexdigit())
        || debit(bytes, held, cap, slots, max_slots, known) != (1, charge) { return -1 }
    let Ok(mut arena) = SecretArena::reserve(bytes) else { return -1 };
    if arena.status() != MemoryStatus::Reserved || arena.allocate_pages().is_err()
        || arena.allocated_bytes() != charge || arena.status() != MemoryStatus::Allocated { return -1 }
    let id = args.join(" ");
    let mut out = io::stdout().lock();
    if writeln!(out,"BACKED {id}").is_err() || out.flush().is_err() { return -1 }
    // There is no payload channel. The VOK cleanup contract covers volatile wipe,
    // readback, unmap and close on this allocated path.
    if arena.cleanup().is_err() || arena.status() != MemoryStatus::Cleaned
        || arena.unresolved_bytes() != 0 || arena.allocated_bytes() != 0
        || arena.retained_bytes() != 0 { return -1 }
    if writeln!(out,"CLEANED {id}").is_err() || out.flush().is_err() { return -1 }
    return 1;
}

fn main() -> ExitCode {
    match run() {
        1 => return ExitCode::SUCCESS,
        _ => return ExitCode::from(255),
    }
}

#[test]
fn independent_budget_grid() {
    let mut count = 0;
    for cap in [PAGE,3*PAGE,CAP] {
        for n in [1,PAGE-1,PAGE,PAGE+1,8193,CAP-1,CAP,CAP+1] {
            for held in [0,PAGE,cap-PAGE,cap,cap+PAGE] {
                for slots in 0..4 {
                    for known in [0,1] {
                        let charge = n.div_ceil(PAGE)*PAGE;
                        let expected = match (known, held+charge<=cap && slots<2) {
                            (1,true) => (1,charge),
                            (1,false) => (-1,0),
                            _ => (0,0),
                        };
                        assert_eq!(debit(n,held,cap,slots,2,known),expected);
                        count += 1;
                    }
                }
            }
        }
    }
    assert_eq!(count,960);
    for n in [0,2_147_479_553,usize::MAX] {
        assert_eq!(debit(n,0,CAP,0,1,1),(0,0));
    }
    return;
}
