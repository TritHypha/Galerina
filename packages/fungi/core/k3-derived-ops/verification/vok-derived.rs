use galerina_vok_authority::{authority_verdict, Trit};

fn meet(a: Trit, b: Trit) -> Trit {
    authority_verdict([a; 8], b)
}

fn neg(a: Trit) -> Trit {
    match a {
        Trit::Refuse => Trit::Admit,
        Trit::Unknown => Trit::Unknown,
        Trit::Admit => Trit::Refuse,
    }
}

fn join(a: Trit, b: Trit) -> Trit {
    neg(meet(neg(a), neg(b)))
}

fn gated(value: Trit, a: Trit, b: Trit, complete: bool) -> Trit {
    if !complete {
        return meet(Trit::Unknown, value);
    }
    if (a == Trit::Unknown || b == Trit::Unknown) && value != Trit::Refuse {
        return Trit::Unknown;
    }
    value
}

fn main() {
    assert!(Trit::decode_wire(0).is_err());
    let values = [-128, -1, 1].map(|v| Trit::decode_wire(v).expect("canonical trit").0);
    for a in values {
        for b in values {
            for complete in [false, true] {
                let xor = meet(join(a, b), neg(meet(a, b)));
                let xnor = neg(xor);
                let implies = join(neg(a), b);
                println!("{} {} {} {} {} {}", a.to_wire(), b.to_wire(), i32::from(complete),
                    gated(xor, a, b, complete).to_wire(),
                    gated(xnor, a, b, complete).to_wire(),
                    gated(implies, a, b, complete).to_wire());
            }
        }
    }
}
