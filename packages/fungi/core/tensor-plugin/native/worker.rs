//! One untrusted OpenCL job. The host owns admission, deadline and parity.
//! The control byte is a synchronization barrier, not an authentication token.
#[cfg(not(all(target_os = "windows", target_arch = "x86_64")))]
compile_error!("The native worker only supports x86-64 Windows");

mod opencl;

use std::io::{self, Read, Write};
use std::process::ExitCode;

type Result<T> = std::result::Result<T, Box<dyn std::error::Error>>;

struct Request {
    op: u32,
    int8: bool,
    m: u32,
    n: u32,
    k: u32,
    scale_bits: u32,
}

impl Request {
    fn parse() -> Result<Self> {
        let args: Vec<_> = std::env::args_os().skip(1).take(7).collect();
        if args.len() != 6 {
            return Err("expected op dtype m n k scale".into());
        }
        let arg = |i: usize| args[i].to_str().ok_or("invalid argument encoding");
        let op = arg(0)?.parse::<u32>()?;
        let int8 = match arg(1)? {
            "1" => false,
            "2" => true,
            _ => return Err("invalid dtype".into()),
        };
        let m = arg(2)?.parse::<u32>()?;
        let n = arg(3)?.parse::<u32>()?;
        let k = arg(4)?.parse::<u32>()?;
        if !(1..=6).contains(&op) || (int8 && op == 5) {
            return Err("unsupported operation".into());
        }
        if ![m, n, k].iter().all(|d| (1..=256).contains(d)) || (op != 1 && k != 1) {
            return Err("invalid dimensions".into());
        }
        let scale_bits = if int8 {
            i32::from(arg(5)?.parse::<i8>()?) as u32
        } else {
            let s = arg(5)?.parse::<f32>()?;
            if !s.is_finite() {
                return Err("nonfinite scale".into());
            }
            s.to_bits()
        };
        Ok(Self {
            op,
            int8,
            m,
            n,
            k,
            scale_bits,
        })
    }

    fn input(&self, stdin: &mut impl Read, lanes: u32) -> Result<Vec<u8>> {
        let mut bytes = vec![0; lanes as usize * 4];
        stdin.read_exact(&mut bytes)?;
        for &lane in bytes.as_chunks::<4>().0 {
            let valid = if self.int8 {
                i8::try_from(i32::from_le_bytes(lane)).is_ok()
            } else {
                let x = f32::from_le_bytes(lane);
                // Half subnormals are multiples of 2^-24. Normal values
                // retain 10 fraction bits out of the 23 in binary32.
                let exact = if x.abs() < 1.0 / 16384.0 {
                    (x * 16777216.0).fract() == 0.0
                } else {
                    x.abs() <= 65504.0 && x.to_bits() & 0x1fff == 0
                };
                exact && (self.op != 3 || (x * f32::from_bits(self.scale_bits)).is_finite())
            };
            if !valid {
                return Err("input outside lane domain".into());
            }
        }
        Ok(bytes)
    }
}

fn run() -> Result<()> {
    let req = Request::parse()?;
    let mut stdin = io::stdin().lock();
    let mut stdout = io::stdout().lock();
    let (a_len, b_len) = match req.op {
        1 => (req.m * req.k, req.k * req.n),
        2 => (req.m * req.n, req.m * req.n),
        _ => (req.m * req.n, 0),
    };
    let a = req.input(&mut stdin, a_len)?;
    let b = req.input(&mut stdin, b_len)?;
    let count = if req.op == 6 { req.m } else { req.m * req.n };
    let mut result = vec![0; count as usize * 4];

    let (dispatch, total) = opencl::execute(&req, &a, &b, &mut result, |bus| {
        writeln!(stdout, "READY {bus}")?;
        stdout.flush()?;
        let mut signal = [0];
        stdin.read_exact(&mut signal)?;
        if signal != [b'G'] || stdin.read(&mut signal)? != 0 {
            return Err("invalid dispatch signal".into());
        }
        Ok(())
    })?;

    for &lane in result.as_chunks::<4>().0 {
        let valid = if req.int8 {
            // Largest possible dot product of 256 signed 8-bit terms.
            i32::from_le_bytes(lane).unsigned_abs() <= 256 * 128 * 128
        } else {
            f32::from_le_bytes(lane).is_finite()
        };
        if !valid {
            return Err("invalid result".into());
        }
    }
    writeln!(stdout, "DONE {dispatch} {total}")?;
    stdout.write_all(&result)?;
    stdout.flush()?;
    Ok(())
}

fn main() -> ExitCode {
    match run() {
        Ok(()) => ExitCode::SUCCESS,
        Err(e) => {
            eprintln!("worker error: {e}");
            ExitCode::FAILURE
        }
    }
}
