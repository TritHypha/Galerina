use std::io::{self, Write};

fn fits(width: i32, value: i32) -> bool {
    match width {
        8 => i8::try_from(value).is_ok(),
        16 => i16::try_from(value).is_ok(),
        32 => true,
        _ => false,
    }
}

fn negatable(width: i32, value: i32) -> bool {
    match width {
        8 => i8::try_from(value).ok().and_then(i8::checked_neg).is_some(),
        16 => i16::try_from(value).ok().and_then(i16::checked_neg).is_some(),
        32 => value.checked_neg().is_some(),
        _ => false,
    }
}

fn proof(valid: bool, known: bool, wire: i32) -> i32 {
    if !valid || (wire != 1 && wire != -128) {
        return -1;
    }
    if !known || wire == -128 {
        return -128;
    }
    1
}

fn main() -> io::Result<()> {
    let values = [i32::MIN, i32::MIN + 1, -32769, -32768, -32767, -129,
        -128, -127, -1, 0, 1, 127, 128, 32767, 32768, i32::MAX];
    let ranges = [(i32::MIN, i32::MAX), (-32768, 32767), (-128, 127),
        (-129, 128), (1, 0), (0, 0)];
    let mut out = io::BufWriter::new(io::stdout().lock());
    for width in [8, 16, 32] {
        for value in values {
            for wire in [-128, -1, 0, 1, 2] {
                let neg = proof(negatable(width, value), true, wire);
                for dst in [0, 8, 16, 24, 32, 64] {
                    let known = [8, 16, 32].contains(&dst);
                    for (low, high) in ranges {
                        let valid = fits(width, value) && low <= value && value <= high
                            && (!known || (fits(dst, low) && fits(dst, high)));
                        let store = proof(valid, known, wire);
                        writeln!(out, "{width} {value} {wire} {dst} {low} {high} {store} {neg}")?;
                    }
                }
            }
        }
    }
    out.flush()
}
