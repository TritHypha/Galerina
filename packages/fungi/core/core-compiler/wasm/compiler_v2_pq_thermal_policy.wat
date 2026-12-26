(module
  (memory 2 2048)
  (export "memory" (memory 0))

  ;; TS-freeze exception (owner-approved 2026-12-19): trap-reason register for fail-closed i32 overflow
  (global $__fungi_trap_reason (mut i32) (i32.const 0))
  (func $__fungi_trap_reason_get (result i32) (global.get $__fungi_trap_reason))
  (export "__fungi_trap_reason_get" (func $__fungi_trap_reason_get))
  (func $__fungi_trap_reason_clear (global.set $__fungi_trap_reason (i32.const 0)))
  (export "__fungi_trap_reason_clear" (func $__fungi_trap_reason_clear))

  ;; strict-trapping checked helper — signed overflow / non-finite float traps (unreachable)
  (func $fungi_checked_add_i32 (param $a i32) (param $b i32) (result i32)
    (local $r i32)
    (local.set $r (i32.add (local.get $a) (local.get $b)))
    ;; signed overflow iff (a^r) & (b^r) < 0
    (if (i32.lt_s (i32.and (i32.xor (local.get $a) (local.get $r)) (i32.xor (local.get $b) (local.get $r))) (i32.const 0)) (then (global.set $__fungi_trap_reason (i32.const 1)) unreachable))
    (local.get $r))

  ;; strict-trapping checked helper — signed overflow / non-finite float traps (unreachable)
  (func $fungi_checked_mul_i32 (param $a i32) (param $b i32) (result i32)
    (local $r i64)
    (local.set $r (i64.mul (i64.extend_i32_s (local.get $a)) (i64.extend_i32_s (local.get $b))))
    ;; overflow iff the exact i64 product leaves [-2^31, 2^31-1]
    (if (i32.or (i64.lt_s (local.get $r) (i64.const -2147483648)) (i64.gt_s (local.get $r) (i64.const 2147483647))) (then (global.set $__fungi_trap_reason (i32.const 3)) unreachable))
    (i32.wrap_i64 (local.get $r)))

  ;; strict-trapping checked helper — signed overflow / non-finite float traps (unreachable)
  (func $fungi_slice_read_u8 (param $base i32) (param $len i32) (param $index i32) (result i32)
    ;; Fail-closed bounded u8 read from exported linear memory (exact i64 range check)
    (if (i32.lt_s (local.get $base) (i32.const 0)) (then unreachable))
    (if (i32.lt_s (local.get $len) (i32.const 0)) (then unreachable))
    (if (i32.lt_s (local.get $index) (i32.const 0)) (then unreachable))
    (if (i32.ge_s (local.get $index) (local.get $len)) (then unreachable))
    (if (i64.gt_u
      (i64.add (i64.extend_i32_u (local.get $base)) (i64.extend_i32_u (local.get $len)))
      (i64.shl (i64.extend_i32_u (memory.size)) (i64.const 16)))
      (then unreachable))
    (i32.load8_u (i32.add (local.get $base) (local.get $index))))

  ;; pure flow: isBinaryFlag
  (func $isBinaryFlag (param $p0 i32) (result i32)
    ;; Audit #08: clear per-invocation trap-reason register at function entry
    (global.set $__fungi_trap_reason (i32.const 0))
    (if (i32.eq (local.get $p0) (i32.const 0))
      (then
        (return (i32.const 1))
      )
    )
    (if (i32.eq (local.get $p0) (i32.const 1))
      (then
        (return (i32.const 1))
      )
    )
    (i32.const 0)
  )
  (export "isBinaryFlag" (func $isBinaryFlag))

  ;; pure flow: isK3Token
  (func $isK3Token (param $p0 i32) (result i32)
    ;; Audit #08: clear per-invocation trap-reason register at function entry
    (global.set $__fungi_trap_reason (i32.const 0))
    (if (i32.eq (local.get $p0) (i32.const -1))
      (then
        (return (i32.const 1))
      )
    )
    (if (i32.eq (local.get $p0) (i32.const 0))
      (then
        (return (i32.const 1))
      )
    )
    (if (i32.eq (local.get $p0) (i32.const 1))
      (then
        (return (i32.const 1))
      )
    )
    (i32.const 0)
  )
  (export "isK3Token" (func $isK3Token))

  ;; pure flow: k3And
  (func $k3And (param $p0 i32) (param $p1 i32) (result i32)
    ;; Audit #08: clear per-invocation trap-reason register at function entry
    (global.set $__fungi_trap_reason (i32.const 0))
    (if (i32.eq (call $isK3Token (local.get $p0)) (i32.const 0))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.eq (call $isK3Token (local.get $p1)) (i32.const 0))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.eq (local.get $p0) (i32.const -1))
      (then
        (return (i32.const -1))
      )
    )
    (if (i32.eq (local.get $p1) (i32.const -1))
      (then
        (return (i32.const -1))
      )
    )
    (if (if (result i32) (i32.eq (local.get $p0) (i32.const 1)) (then (i32.eq (local.get $p1) (i32.const 1))) (else (i32.const 0)))
      (then
        (return (i32.const 1))
      )
    )
    (i32.const 0)
  )
  (export "k3And" (func $k3And))

  ;; pure flow: ctStickyDiff
  (func $ctStickyDiff (param $p0 i32) (param $p1 i32) (param $p2 i32) (result i32)
    ;; Audit #08: clear per-invocation trap-reason register at function entry
    (global.set $__fungi_trap_reason (i32.const 0))
    (if (i32.ne (local.get $p0) (i32.const 0))
      (then
        (return (i32.const 1))
      )
    )
    (if (i32.ne (local.get $p1) (local.get $p2))
      (then
        (return (i32.const 1))
      )
    )
    (i32.const 0)
  )
  (export "ctStickyDiff" (func $ctStickyDiff))

  ;; pure flow: ctSecretTaintGateK3
  (func $ctSecretTaintGateK3 (param $p0 i32) (param $p1 i32) (param $p2 i32) (param $p3 i32) (result i32)
    ;; Audit #08: clear per-invocation trap-reason register at function entry
    (global.set $__fungi_trap_reason (i32.const 0))
    (if (i32.eq (call $isBinaryFlag (local.get $p0)) (i32.const 0))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.eq (call $isBinaryFlag (local.get $p1)) (i32.const 0))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.eq (call $isBinaryFlag (local.get $p2)) (i32.const 0))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.eq (call $isBinaryFlag (local.get $p3)) (i32.const 0))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.eq (local.get $p0) (i32.const 1))
      (then
        (return (i32.const -1))
      )
    )
    (if (i32.eq (local.get $p1) (i32.const 1))
      (then
        (return (i32.const -1))
      )
    )
    (if (i32.eq (local.get $p2) (i32.const 1))
      (then
        (return (i32.const -1))
      )
    )
    (if (i32.eq (local.get $p3) (i32.const 1))
      (then
        (return (i32.const -1))
      )
    )
    (i32.const 1)
  )
  (export "ctSecretTaintGateK3" (func $ctSecretTaintGateK3))

  ;; pure flow: ctSelectGateK3
  (func $ctSelectGateK3 (param $p0 i32) (param $p1 i32) (param $p2 i32) (result i32)
    ;; Audit #08: clear per-invocation trap-reason register at function entry
    (global.set $__fungi_trap_reason (i32.const 0))
    (if (i32.eq (call $isBinaryFlag (local.get $p1)) (i32.const 0))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.eq (call $isBinaryFlag (local.get $p2)) (i32.const 0))
      (then
        (return (i32.const 0))
      )
    )
    (if (if (result i32) (i32.ne (local.get $p0) (i32.const 0)) (then (i32.ne (local.get $p0) (i32.const 1))) (else (i32.const 0)))
      (then
        (return (i32.const -1))
      )
    )
    (if (if (result i32) (i32.eq (local.get $p1) (i32.const 1)) (then (i32.eq (local.get $p2) (i32.const 0))) (else (i32.const 0)))
      (then
        (return (i32.const -1))
      )
    )
    (i32.const 1)
  )
  (export "ctSelectGateK3" (func $ctSelectGateK3))

  ;; pure flow: ctSliceCompareContractGateK3
  (func $ctSliceCompareContractGateK3 (param $p0 i32) (param $p1 i32) (param $p2 i32) (param $p3 i32) (param $p4 i32) (param $p5 i32) (result i32)
    ;; Audit #08: clear per-invocation trap-reason register at function entry
    (global.set $__fungi_trap_reason (i32.const 0))
    (if (i32.eq (call $isBinaryFlag (local.get $p3)) (i32.const 0))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.eq (call $isBinaryFlag (local.get $p4)) (i32.const 0))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.eq (call $isBinaryFlag (local.get $p5)) (i32.const 0))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.le_s (local.get $p2) (i32.const 0))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.gt_s (local.get $p2) (i32.const 32768))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.lt_s (local.get $p0) (i32.const 0))
      (then
        (return (i32.const -1))
      )
    )
    (if (i32.lt_s (local.get $p1) (i32.const 0))
      (then
        (return (i32.const -1))
      )
    )
    (if (i32.gt_s (local.get $p0) (local.get $p2))
      (then
        (return (i32.const -1))
      )
    )
    (if (i32.gt_s (local.get $p1) (local.get $p2))
      (then
        (return (i32.const -1))
      )
    )
    (if (if (result i32) (i32.eq (local.get $p3) (i32.const 1)) (then (i32.eq (local.get $p4) (i32.const 0))) (else (i32.const 0)))
      (then
        (return (i32.const -1))
      )
    )
    (if (if (result i32) (i32.eq (local.get $p3) (i32.const 1)) (then (i32.eq (local.get $p5) (i32.const 0))) (else (i32.const 0)))
      (then
        (return (i32.const -1))
      )
    )
    (i32.const 1)
  )
  (export "ctSliceCompareContractGateK3" (func $ctSliceCompareContractGateK3))

  ;; pure flow: ctSliceEqualsBytesK3
  (func $ctSliceEqualsBytesK3 (param $p0 i32) (param $p1 i32) (result i32)
    (local $idx i32)
    (local $diffFlag i32)
    (local $__while_fuel_0 i32)
    (local $byteA i32)
    (local $byteB i32)
    ;; Audit #08: clear per-invocation trap-reason register at function entry
    (global.set $__fungi_trap_reason (i32.const 0))
    (if (i32.lt_s (local.get $p0) (i32.const 0))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.lt_s (local.get $p1) (i32.const 0))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.gt_s (local.get $p0) (i32.const 32768))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.gt_s (local.get $p1) (i32.const 32768))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (local.get $p0) (local.get $p1))
      (then
        (return (i32.const -1))
      )
    )
    (if (i32.eq (local.get $p0) (i32.const 0))
      (then
        (return (i32.const 1))
      )
    )
    (local.set $idx (i32.const 0))
    (local.set $diffFlag (i32.const 0))
    (block $while_exit_0
      (loop $while_loop_0
        (br_if $while_exit_0 (i32.ge_s (local.get $idx) (local.get $p0)))
        (local.set $__while_fuel_0 (i32.add (local.get $__while_fuel_0) (i32.const 1)))
        (if (i32.gt_u (local.get $__while_fuel_0) (i32.const 100000)) (then unreachable))
        (local.set $byteA (call $fungi_slice_read_u8 (i32.const 0) (local.get $p0) (local.get $idx)))
        (local.set $byteB (call $fungi_slice_read_u8 (local.get $p0) (local.get $p0) (local.get $idx)))
        (local.set $diffFlag (call $ctStickyDiff (local.get $diffFlag) (local.get $byteA) (local.get $byteB)))
        (local.set $idx (call $fungi_checked_add_i32 (local.get $idx) (i32.const 1)))
        (br $while_loop_0)
      )
    )
    (if (i32.eq (local.get $diffFlag) (i32.const 0))
      (then
        (return (i32.const 1))
      )
    )
    (i32.const -1)
  )
  (export "ctSliceEqualsBytesK3" (func $ctSliceEqualsBytesK3))

  ;; pure flow: validatePqParamSetK3
  (func $validatePqParamSetK3 (param $p0 i32) (param $p1 i32) (param $p2 i32) (param $p3 i32) (param $p4 i32) (result i32)
    ;; Audit #08: clear per-invocation trap-reason register at function entry
    (global.set $__fungi_trap_reason (i32.const 0))
    (if (i32.lt_s (local.get $p0) (i32.const 1))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.gt_s (local.get $p0) (i32.const 3))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.lt_s (local.get $p2) (i32.const 0))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.lt_s (local.get $p3) (i32.const 0))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.lt_s (local.get $p4) (i32.const 0))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.eq (local.get $p0) (i32.const 1))
      (then
        (if (i32.eq (local.get $p1) (i32.const 512))
          (then
            (if (if (result i32) (if (result i32) (i32.eq (local.get $p2) (i32.const 800)) (then (i32.eq (local.get $p3) (i32.const 1632))) (else (i32.const 0))) (then (i32.eq (local.get $p4) (i32.const 768))) (else (i32.const 0)))
              (then
                (return (i32.const 1))
              )
            )
            (return (i32.const -1))
          )
        )
        (if (i32.eq (local.get $p1) (i32.const 768))
          (then
            (if (if (result i32) (if (result i32) (i32.eq (local.get $p2) (i32.const 1184)) (then (i32.eq (local.get $p3) (i32.const 2400))) (else (i32.const 0))) (then (i32.eq (local.get $p4) (i32.const 1088))) (else (i32.const 0)))
              (then
                (return (i32.const 1))
              )
            )
            (return (i32.const -1))
          )
        )
        (if (i32.eq (local.get $p1) (i32.const 1024))
          (then
            (if (if (result i32) (if (result i32) (i32.eq (local.get $p2) (i32.const 1568)) (then (i32.eq (local.get $p3) (i32.const 3168))) (else (i32.const 0))) (then (i32.eq (local.get $p4) (i32.const 1568))) (else (i32.const 0)))
              (then
                (return (i32.const 1))
              )
            )
            (return (i32.const -1))
          )
        )
        (return (i32.const -1))
      )
    )
    (if (i32.eq (local.get $p0) (i32.const 2))
      (then
        (if (i32.eq (local.get $p1) (i32.const 44))
          (then
            (if (if (result i32) (if (result i32) (i32.eq (local.get $p2) (i32.const 1312)) (then (i32.eq (local.get $p3) (i32.const 2560))) (else (i32.const 0))) (then (i32.eq (local.get $p4) (i32.const 2420))) (else (i32.const 0)))
              (then
                (return (i32.const 1))
              )
            )
            (return (i32.const -1))
          )
        )
        (if (i32.eq (local.get $p1) (i32.const 65))
          (then
            (if (if (result i32) (if (result i32) (i32.eq (local.get $p2) (i32.const 1952)) (then (i32.eq (local.get $p3) (i32.const 4032))) (else (i32.const 0))) (then (i32.eq (local.get $p4) (i32.const 3309))) (else (i32.const 0)))
              (then
                (return (i32.const 1))
              )
            )
            (return (i32.const -1))
          )
        )
        (if (i32.eq (local.get $p1) (i32.const 87))
          (then
            (if (if (result i32) (if (result i32) (i32.eq (local.get $p2) (i32.const 2592)) (then (i32.eq (local.get $p3) (i32.const 4896))) (else (i32.const 0))) (then (i32.eq (local.get $p4) (i32.const 4627))) (else (i32.const 0)))
              (then
                (return (i32.const 1))
              )
            )
            (return (i32.const -1))
          )
        )
        (return (i32.const -1))
      )
    )
    (if (i32.eq (local.get $p1) (i32.const 128))
      (then
        (if (if (result i32) (if (result i32) (i32.eq (local.get $p2) (i32.const 32)) (then (i32.eq (local.get $p3) (i32.const 64))) (else (i32.const 0))) (then (i32.eq (local.get $p4) (i32.const 7856))) (else (i32.const 0)))
          (then
            (return (i32.const 1))
          )
        )
        (return (i32.const -1))
      )
    )
    (if (i32.eq (local.get $p1) (i32.const 192))
      (then
        (if (if (result i32) (if (result i32) (i32.eq (local.get $p2) (i32.const 48)) (then (i32.eq (local.get $p3) (i32.const 96))) (else (i32.const 0))) (then (i32.eq (local.get $p4) (i32.const 16224))) (else (i32.const 0)))
          (then
            (return (i32.const 1))
          )
        )
        (return (i32.const -1))
      )
    )
    (if (i32.eq (local.get $p1) (i32.const 256))
      (then
        (if (if (result i32) (if (result i32) (i32.eq (local.get $p2) (i32.const 64)) (then (i32.eq (local.get $p3) (i32.const 128))) (else (i32.const 0))) (then (i32.eq (local.get $p4) (i32.const 29792))) (else (i32.const 0)))
          (then
            (return (i32.const 1))
          )
        )
        (return (i32.const -1))
      )
    )
    (i32.const -1)
  )
  (export "validatePqParamSetK3" (func $validatePqParamSetK3))

  ;; pure flow: validateFixedArrayContractK3
  (func $validateFixedArrayContractK3 (param $p0 i32) (param $p1 i32) (param $p2 i32) (param $p3 i32) (param $p4 i32) (result i32)
    (local $totalBytes i32)
    ;; Audit #08: clear per-invocation trap-reason register at function entry
    (global.set $__fungi_trap_reason (i32.const 0))
    (if (i32.eq (call $isBinaryFlag (local.get $p3)) (i32.const 0))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.eq (call $isBinaryFlag (local.get $p4)) (i32.const 0))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.le_s (local.get $p0) (i32.const 0))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.gt_s (local.get $p0) (i32.const 64))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.lt_s (local.get $p1) (i32.const 0))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.gt_s (local.get $p1) (i32.const 65536))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.le_s (local.get $p2) (i32.const 0))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.gt_s (local.get $p2) (i32.const 4194304))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.eq (local.get $p1) (i32.const 0))
      (then
        (return (i32.const -1))
      )
    )
    (if (i32.eq (local.get $p3) (i32.const 1))
      (then
        (return (i32.const -1))
      )
    )
    (local.set $totalBytes (call $fungi_checked_mul_i32 (local.get $p0) (local.get $p1)))
    (if (i32.gt_s (local.get $totalBytes) (local.get $p2))
      (then
        (return (i32.const -1))
      )
    )
    (if (i32.eq (local.get $p4) (i32.const 0))
      (then
        (return (i32.const 0))
      )
    )
    (i32.const 1)
  )
  (export "validateFixedArrayContractK3" (func $validateFixedArrayContractK3))

  ;; pure flow: validateThermalThresholdsK3
  (func $validateThermalThresholdsK3 (param $p0 i32) (param $p1 i32) (param $p2 i32) (result i32)
    ;; Audit #08: clear per-invocation trap-reason register at function entry
    (global.set $__fungi_trap_reason (i32.const 0))
    (if (i32.lt_s (local.get $p0) (i32.const 0))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.gt_s (local.get $p0) (i32.const 1200))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.lt_s (local.get $p1) (i32.const 0))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.gt_s (local.get $p1) (i32.const 1200))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.lt_s (local.get $p2) (i32.const 0))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.gt_s (local.get $p2) (i32.const 1200))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.gt_s (local.get $p2) (i32.const 900))
      (then
        (return (i32.const -1))
      )
    )
    (if (i32.gt_s (local.get $p1) (i32.const 750))
      (then
        (return (i32.const -1))
      )
    )
    (if (i32.gt_s (local.get $p0) (i32.const 700))
      (then
        (return (i32.const -1))
      )
    )
    (if (i32.ge_s (local.get $p0) (local.get $p1))
      (then
        (return (i32.const -1))
      )
    )
    (if (i32.ge_s (local.get $p1) (local.get $p2))
      (then
        (return (i32.const -1))
      )
    )
    (i32.const 1)
  )
  (export "validateThermalThresholdsK3" (func $validateThermalThresholdsK3))

  ;; pure flow: thermalTelemetryValidityK3
  (func $thermalTelemetryValidityK3 (param $p0 i32) (param $p1 i32) (param $p2 i32) (param $p3 i32) (param $p4 i32) (param $p5 i32) (result i32)
    ;; Audit #08: clear per-invocation trap-reason register at function entry
    (global.set $__fungi_trap_reason (i32.const 0))
    (if (i32.eq (call $isBinaryFlag (local.get $p0)) (i32.const 0))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.le_s (local.get $p3) (i32.const 0))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.gt_s (local.get $p3) (i32.const 60000))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.lt_s (local.get $p5) (i32.const 0))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.gt_s (local.get $p5) (i32.const 200))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.eq (local.get $p0) (i32.const 0))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.lt_s (local.get $p1) (i32.const 0))
      (then
        (return (i32.const -1))
      )
    )
    (if (i32.gt_s (local.get $p1) (i32.const 1500))
      (then
        (return (i32.const -1))
      )
    )
    (if (i32.lt_s (local.get $p2) (i32.const 0))
      (then
        (return (i32.const -1))
      )
    )
    (if (i32.gt_s (local.get $p2) (local.get $p3))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.lt_s (local.get $p4) (i32.const 0))
      (then
        (return (i32.const -1))
      )
    )
    (if (i32.gt_s (local.get $p4) (local.get $p5))
      (then
        (return (i32.const -1))
      )
    )
    (i32.const 1)
  )
  (export "thermalTelemetryValidityK3" (func $thermalTelemetryValidityK3))

  ;; pure flow: thermalHysteresisGateK3
  (func $thermalHysteresisGateK3 (param $p0 i32) (param $p1 i32) (param $p2 i32) (param $p3 i32) (param $p4 i32) (param $p5 i32) (result i32)
    (local $threshV i32)
    ;; Audit #08: clear per-invocation trap-reason register at function entry
    (global.set $__fungi_trap_reason (i32.const 0))
    (if (i32.eq (call $isBinaryFlag (local.get $p1)) (i32.const 0))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.eq (call $isK3Token (local.get $p5)) (i32.const 0))
      (then
        (return (i32.const 0))
      )
    )
    (local.set $threshV (call $validateThermalThresholdsK3 (local.get $p2) (local.get $p3) (local.get $p4)))
    (if (i32.ne (local.get $threshV) (i32.const 1))
      (then
        (return (local.get $threshV))
      )
    )
    (if (i32.ne (local.get $p5) (i32.const 1))
      (then
        (return (local.get $p5))
      )
    )
    (if (i32.ge_s (local.get $p0) (local.get $p4))
      (then
        (return (i32.const -1))
      )
    )
    (if (i32.ge_s (local.get $p0) (local.get $p3))
      (then
        (return (i32.const 0))
      )
    )
    (if (if (result i32) (i32.eq (local.get $p1) (i32.const 1)) (then (i32.gt_s (local.get $p0) (local.get $p2))) (else (i32.const 0)))
      (then
        (return (i32.const 0))
      )
    )
    (i32.const 1)
  )
  (export "thermalHysteresisGateK3" (func $thermalHysteresisGateK3))

  ;; pure flow: hardwareWorkAdmissionGateK3
  (func $hardwareWorkAdmissionGateK3 (param $p0 i32) (param $p1 i32) (param $p2 i32) (param $p3 i32) (param $p4 i32) (param $p5 i32) (result i32)
    ;; Audit #08: clear per-invocation trap-reason register at function entry
    (global.set $__fungi_trap_reason (i32.const 0))
    (if (i32.eq (call $isBinaryFlag (local.get $p5)) (i32.const 0))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.eq (local.get $p5) (i32.const 1))
      (then
        (return (i32.const -1))
      )
    )
    (if (i32.le_s (local.get $p0) (i32.const 0))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.gt_s (local.get $p0) (i32.const 1024))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.eq (local.get $p0) (i32.const 1))
      (then
        (return (i32.const -1))
      )
    )
    (if (i32.gt_s (local.get $p2) (i32.const 1024))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.lt_s (local.get $p2) (i32.const 1))
      (then
        (return (i32.const -1))
      )
    )
    (if (i32.gt_s (local.get $p1) (i32.const 1024))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.le_s (local.get $p1) (i32.const 0))
      (then
        (return (i32.const -1))
      )
    )
    (if (i32.gt_s (call $fungi_checked_add_i32 (local.get $p1) (local.get $p2)) (local.get $p0))
      (then
        (return (i32.const -1))
      )
    )
    (if (i32.lt_s (local.get $p3) (i32.const 0))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.gt_s (local.get $p3) (i32.const 1000))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.lt_s (local.get $p4) (i32.const 0))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.gt_s (local.get $p4) (i32.const 1000))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.gt_s (local.get $p4) (local.get $p3))
      (then
        (return (i32.const -1))
      )
    )
    (i32.const 1)
  )
  (export "hardwareWorkAdmissionGateK3" (func $hardwareWorkAdmissionGateK3))

  ;; pure flow: wasmtimeBudgetEnvelopeGateK3
  (func $wasmtimeBudgetEnvelopeGateK3 (param $p0 i32) (param $p1 i32) (param $p2 i32) (param $p3 i32) (param $p4 i32) (param $p5 i32) (param $p6 i32) (result i32)
    ;; Audit #08: clear per-invocation trap-reason register at function entry
    (global.set $__fungi_trap_reason (i32.const 0))
    (if (i32.eq (call $isBinaryFlag (local.get $p0)) (i32.const 0))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.eq (call $isBinaryFlag (local.get $p3)) (i32.const 0))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.eq (call $isBinaryFlag (local.get $p6)) (i32.const 0))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.eq (local.get $p6) (i32.const 1))
      (then
        (return (i32.const -1))
      )
    )
    (if (i32.eq (local.get $p0) (i32.const 0))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.eq (local.get $p3) (i32.const 0))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.le_s (local.get $p1) (i32.const 0))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.le_s (local.get $p4) (i32.const 0))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.lt_s (local.get $p2) (i32.const 0))
      (then
        (return (i32.const -1))
      )
    )
    (if (i32.lt_s (local.get $p5) (i32.const 0))
      (then
        (return (i32.const -1))
      )
    )
    (if (i32.gt_s (local.get $p2) (local.get $p1))
      (then
        (return (i32.const -1))
      )
    )
    (if (i32.gt_s (local.get $p5) (local.get $p4))
      (then
        (return (i32.const -1))
      )
    )
    (i32.const 1)
  )
  (export "wasmtimeBudgetEnvelopeGateK3" (func $wasmtimeBudgetEnvelopeGateK3))

  ;; pure flow: wasmtimeFuelExhaustionExitK3
  (func $wasmtimeFuelExhaustionExitK3 (param $p0 i32) (param $p1 i32) (result i32)
    ;; Audit #08: clear per-invocation trap-reason register at function entry
    (global.set $__fungi_trap_reason (i32.const 0))
    (if (i32.lt_s (local.get $p0) (i32.const 0))
      (then
        (return (i32.const -1))
      )
    )
    (if (i32.lt_s (local.get $p1) (i32.const 0))
      (then
        (return (i32.const -1))
      )
    )
    (if (i32.eq (local.get $p0) (i32.const 0))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.eq (local.get $p1) (i32.const 0))
      (then
        (return (i32.const 0))
      )
    )
    (i32.const 1)
  )
  (export "wasmtimeFuelExhaustionExitK3" (func $wasmtimeFuelExhaustionExitK3))

  ;; pure flow: combinePqThermalVerdictsK3
  (func $combinePqThermalVerdictsK3 (param $p0 i32) (param $p1 i32) (param $p2 i32) (param $p3 i32) (param $p4 i32) (result i32)
    (local $ab i32)
    (local $cd i32)
    (local $abcd i32)
    ;; Audit #08: clear per-invocation trap-reason register at function entry
    (global.set $__fungi_trap_reason (i32.const 0))
    (local.set $ab (call $k3And (local.get $p0) (local.get $p1)))
    (local.set $cd (call $k3And (local.get $p2) (local.get $p3)))
    (local.set $abcd (call $k3And (local.get $ab) (local.get $cd)))
    (call $k3And (local.get $abcd) (local.get $p4))
  )
  (export "combinePqThermalVerdictsK3" (func $combinePqThermalVerdictsK3))

)