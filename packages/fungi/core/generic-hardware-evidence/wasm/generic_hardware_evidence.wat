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
  (func $fungi_checked_sub_i32 (param $a i32) (param $b i32) (result i32)
    (local $r i32)
    (local.set $r (i32.sub (local.get $a) (local.get $b)))
    ;; signed overflow iff (a^b) & (a^r) < 0
    (if (i32.lt_s (i32.and (i32.xor (local.get $a) (local.get $b)) (i32.xor (local.get $a) (local.get $r))) (i32.const 0)) (then (global.set $__fungi_trap_reason (i32.const 2)) unreachable))
    (local.get $r))

  ;; strict-trapping checked helper — signed overflow / non-finite float traps (unreachable)
  (func $fungi_checked_mul_i32 (param $a i32) (param $b i32) (result i32)
    (local $r i64)
    (local.set $r (i64.mul (i64.extend_i32_s (local.get $a)) (i64.extend_i32_s (local.get $b))))
    ;; overflow iff the exact i64 product leaves [-2^31, 2^31-1]
    (if (i32.or (i64.lt_s (local.get $r) (i64.const -2147483648)) (i64.gt_s (local.get $r) (i64.const 2147483647))) (then (global.set $__fungi_trap_reason (i32.const 3)) unreachable))
    (i32.wrap_i64 (local.get $r)))

  ;; pure flow: genericDeviceAdmissionK3
  (func $genericDeviceAdmissionK3 (param $p0 i32) (param $p1 i32) (param $p2 i32) (param $p3 i32) (param $p4 i32) (param $p5 i32) (param $p6 i32) (param $p7 i32) (param $p8 i32) (param $p9 i32) (result i32)
    ;; Audit #08: clear per-invocation trap-reason register at function entry
    (global.set $__fungi_trap_reason (i32.const 0))
    (if (i32.eq (local.get $p1) (i32.const -1))
      (then
        (return (i32.const -1))
      )
    )
    (if (i32.ne (local.get $p1) (i32.const 1))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (local.get $p0) (i32.const 1))
      (then
        (if (i32.ne (local.get $p0) (i32.const 2))
          (then
            (return (i32.const 0))
          )
        )
        (return (call $genericReadingK3 (local.get $p0) (local.get $p2) (local.get $p3) (local.get $p4) (local.get $p5) (local.get $p6) (local.get $p7) (local.get $p8) (local.get $p9)))
      )
    )
    (call $genericReadingK3 (local.get $p0) (local.get $p2) (local.get $p3) (local.get $p4) (local.get $p5) (local.get $p6) (local.get $p7) (local.get $p8) (local.get $p9))
  )
  (export "genericDeviceAdmissionK3" (func $genericDeviceAdmissionK3))

  ;; pure flow: genericReadingK3
  (func $genericReadingK3 (param $p0 i32) (param $p1 i32) (param $p2 i32) (param $p3 i32) (param $p4 i32) (param $p5 i32) (param $p6 i32) (param $p7 i32) (param $p8 i32) (result i32)
    ;; Audit #08: clear per-invocation trap-reason register at function entry
    (global.set $__fungi_trap_reason (i32.const 0))
    (if (i32.eq (local.get $p7) (i32.const 1))
      (then
        (return (i32.const -1))
      )
    )
    (if (i32.lt_s (local.get $p1) (i32.const 0))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.gt_s (local.get $p1) (i32.const 150))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.lt_s (local.get $p2) (i32.const 16))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.gt_s (local.get $p2) (i32.const 150))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.lt_s (local.get $p3) (i32.const 0))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.gt_s (local.get $p3) (i32.const 2000))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.lt_s (local.get $p4) (i32.const 1))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.gt_s (local.get $p4) (i32.const 2000))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.lt_s (local.get $p5) (i32.const 1))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.gt_s (local.get $p5) (i32.const 20000))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.lt_s (local.get $p6) (i32.const 0))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.gt_s (local.get $p6) (i32.const 100))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (local.get $p7) (i32.const 0))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.lt_s (local.get $p8) (i32.const 0))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.gt_s (local.get $p8) (i32.const 1000))
      (then
        (return (i32.const -1))
      )
    )
    (if (i32.gt_s (local.get $p1) (call $fungi_checked_sub_i32 (local.get $p2) (i32.const 15)))
      (then
        (return (i32.const -1))
      )
    )
    (if (i32.ge_s (call $fungi_checked_mul_i32 (local.get $p3) (i32.const 100)) (call $fungi_checked_mul_i32 (local.get $p4) (i32.const 65)))
      (then
        (return (i32.const -1))
      )
    )
    (if (i32.eq (local.get $p0) (i32.const 1))
      (then
        (if (i32.gt_s (local.get $p1) (i32.const 85))
          (then
            (return (i32.const -1))
          )
        )
        (if (i32.ge_s (local.get $p3) (i32.const 61))
          (then
            (return (i32.const -1))
          )
        )
        (if (i32.gt_s (local.get $p6) (i32.const 50))
          (then
            (return (i32.const -1))
          )
        )
        (return (i32.const 1))
      )
    )
    (if (i32.eq (local.get $p0) (i32.const 2))
      (then
        (if (i32.ge_s (local.get $p1) (i32.const 70))
          (then
            (return (i32.const -1))
          )
        )
        (if (i32.ge_s (local.get $p3) (i32.const 105))
          (then
            (return (i32.const -1))
          )
        )
        (if (i32.gt_s (local.get $p6) (i32.const 65))
          (then
            (return (i32.const -1))
          )
        )
        (return (i32.const 1))
      )
    )
    (i32.const 0)
  )
  (export "genericReadingK3" (func $genericReadingK3))

  ;; pure flow: genericCertificateK3
  (func $genericCertificateK3 (param $p0 i32) (param $p1 i32) (param $p2 i32) (param $p3 i32) (param $p4 i32) (param $p5 i32) (result i32)
    ;; Audit #08: clear per-invocation trap-reason register at function entry
    (global.set $__fungi_trap_reason (i32.const 0))
    (if (i32.eq (local.get $p2) (i32.const 1))
      (then
        (return (i32.const -1))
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
    (if (i32.eq (local.get $p3) (i32.const -1))
      (then
        (return (i32.const -1))
      )
    )
    (if (i32.eq (local.get $p4) (i32.const -1))
      (then
        (return (i32.const -1))
      )
    )
    (if (i32.eq (local.get $p5) (i32.const -1))
      (then
        (return (i32.const -1))
      )
    )
    (if (i32.ne (local.get $p2) (i32.const 0))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (local.get $p0) (i32.const 1))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (local.get $p1) (i32.const 1))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (local.get $p3) (i32.const 1))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (local.get $p4) (i32.const 1))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (local.get $p5) (i32.const 1))
      (then
        (return (i32.const 0))
      )
    )
    (i32.const 1)
  )
  (export "genericCertificateK3" (func $genericCertificateK3))

  ;; pure flow: genericCombineK3
  (func $genericCombineK3 (param $p0 i32) (param $p1 i32) (result i32)
    ;; Audit #08: clear per-invocation trap-reason register at function entry
    (global.set $__fungi_trap_reason (i32.const 0))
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
    (if (i32.ne (local.get $p0) (i32.const 1))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (local.get $p1) (i32.const 1))
      (then
        (return (i32.const 0))
      )
    )
    (i32.const 1)
  )
  (export "genericCombineK3" (func $genericCombineK3))

  ;; pure flow: genericHoldK3
  (func $genericHoldK3 (param $p0 i32) (param $p1 i32) (param $p2 i32) (param $p3 i32) (result i32)
    ;; Audit #08: clear per-invocation trap-reason register at function entry
    (global.set $__fungi_trap_reason (i32.const 0))
    (if (i32.ne (local.get $p2) (i32.const 1))
      (then
        (return (i32.const 1))
      )
    )
    (if (i32.lt_s (local.get $p3) (i32.const 0))
      (then
        (return (i32.const 1))
      )
    )
    (if (i32.gt_s (local.get $p3) (i32.const 150))
      (then
        (return (i32.const 1))
      )
    )
    (if (i32.eq (local.get $p0) (i32.const 1))
      (then
        (if (i32.gt_s (local.get $p3) (i32.const 85))
          (then
            (return (i32.const 1))
          )
        )
        (if (i32.eq (local.get $p1) (i32.const 0))
          (then
            (return (i32.const 0))
          )
        )
        (if (i32.eq (local.get $p1) (i32.const 1))
          (then
            (if (i32.le_s (local.get $p3) (i32.const 70))
              (then
                (return (i32.const 0))
              )
            )
            (return (i32.const 1))
          )
        )
        (return (i32.const 1))
      )
    )
    (if (i32.eq (local.get $p0) (i32.const 2))
      (then
        (if (i32.ge_s (local.get $p3) (i32.const 70))
          (then
            (return (i32.const 1))
          )
        )
        (if (i32.eq (local.get $p1) (i32.const 0))
          (then
            (return (i32.const 0))
          )
        )
        (if (i32.eq (local.get $p1) (i32.const 1))
          (then
            (if (i32.le_s (local.get $p3) (i32.const 62))
              (then
                (return (i32.const 0))
              )
            )
            (return (i32.const 1))
          )
        )
        (return (i32.const 1))
      )
    )
    (i32.const 1)
  )
  (export "genericHoldK3" (func $genericHoldK3))

)