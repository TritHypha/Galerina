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

  ;; pure flow: addPos
  (func $addPos (param $p0 i32) (param $p1 i32) (result i32)
    ;; Audit #08: clear per-invocation trap-reason register at function entry
    (global.set $__fungi_trap_reason (i32.const 0))
    (if (i32.lt_s (local.get $p0) (i32.const 0))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.gt_s (local.get $p0) (i32.const 16777216))
      (then
        (return (i32.const 16777216))
      )
    )
    (if (i32.lt_s (local.get $p1) (i32.const 0))
      (then
        (return (local.get $p0))
      )
    )
    (if (i32.gt_s (local.get $p1) (i32.const 16777216))
      (then
        (return (i32.const 16777216))
      )
    )
    (call $fungi_checked_add_i32 (local.get $p0) (local.get $p1))
  )
  (export "addPos" (func $addPos))

  ;; pure flow: subPos
  (func $subPos (param $p0 i32) (param $p1 i32) (result i32)
    ;; Audit #08: clear per-invocation trap-reason register at function entry
    (global.set $__fungi_trap_reason (i32.const 0))
    (if (i32.lt_s (local.get $p0) (i32.const 0))
      (then
        (return (i32.const -1))
      )
    )
    (if (i32.gt_s (local.get $p0) (i32.const 16777216))
      (then
        (return (i32.const 16777216))
      )
    )
    (if (i32.lt_s (local.get $p1) (i32.const 0))
      (then
        (return (local.get $p0))
      )
    )
    (if (i32.gt_s (local.get $p1) (i32.const 16777216))
      (then
        (return (i32.const -1))
      )
    )
    (call $fungi_checked_sub_i32 (local.get $p0) (local.get $p1))
  )
  (export "subPos" (func $subPos))

  ;; pure flow: hexAccum
  (func $hexAccum (param $p0 i32) (param $p1 i32) (result i32)
    ;; Audit #08: clear per-invocation trap-reason register at function entry
    (global.set $__fungi_trap_reason (i32.const 0))
    (if (i32.lt_s (local.get $p0) (i32.const 0))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.gt_s (local.get $p0) (i32.const 16777215))
      (then
        (return (i32.const 16777215))
      )
    )
    (if (i32.lt_s (local.get $p1) (i32.const 0))
      (then
        (return (local.get $p0))
      )
    )
    (if (i32.gt_s (local.get $p1) (i32.const 15))
      (then
        (return (local.get $p0))
      )
    )
    (call $fungi_checked_add_i32 (call $fungi_checked_mul_i32 (local.get $p0) (i32.const 16)) (local.get $p1))
  )
  (export "hexAccum" (func $hexAccum))

  ;; pure flow: unitAt
  (func $unitAt (param $p0 i32) (param $p1 i32) (result i32)
    (local $off i32)
    (local $byteLen i32)
    (local $lo i32)
    (local $hi i32)
    ;; Audit #08: clear per-invocation trap-reason register at function entry
    (global.set $__fungi_trap_reason (i32.const 0))
    (if (i32.lt_s (local.get $p0) (i32.const 0))
      (then
        (return (i32.const -1))
      )
    )
    (if (i32.gt_s (local.get $p0) (i32.const 16777216))
      (then
        (return (i32.const -1))
      )
    )
    (if (i32.lt_s (local.get $p1) (i32.const 0))
      (then
        (return (i32.const -1))
      )
    )
    (if (i32.ge_s (local.get $p1) (local.get $p0))
      (then
        (return (i32.const -1))
      )
    )
    (local.set $off (call $fungi_checked_mul_i32 (local.get $p1) (i32.const 2)))
    (local.set $byteLen (call $fungi_checked_mul_i32 (local.get $p0) (i32.const 2)))
    (local.set $lo (call $fungi_slice_read_u8 (i32.const 0) (local.get $byteLen) (local.get $off)))
    (local.set $hi (call $fungi_slice_read_u8 (i32.const 0) (local.get $byteLen) (call $fungi_checked_add_i32 (local.get $off) (i32.const 1))))
    (call $fungi_checked_add_i32 (local.get $lo) (call $fungi_checked_mul_i32 (local.get $hi) (i32.const 256)))
  )
  (export "unitAt" (func $unitAt))

  ;; pure flow: eqBit
  (func $eqBit (param $p0 i32) (param $p1 i32) (result i32)
    ;; Audit #08: clear per-invocation trap-reason register at function entry
    (global.set $__fungi_trap_reason (i32.const 0))
    (if (i32.eq (local.get $p0) (local.get $p1))
      (then
        (return (i32.const 1))
      )
    )
    (i32.const 0)
  )
  (export "eqBit" (func $eqBit))

  ;; pure flow: orBit
  (func $orBit (param $p0 i32) (param $p1 i32) (result i32)
    ;; Audit #08: clear per-invocation trap-reason register at function entry
    (global.set $__fungi_trap_reason (i32.const 0))
    (if (i32.eq (local.get $p0) (i32.const 1))
      (then
        (return (i32.const 1))
      )
    )
    (if (i32.eq (local.get $p1) (i32.const 1))
      (then
        (return (i32.const 1))
      )
    )
    (i32.const 0)
  )
  (export "orBit" (func $orBit))

  ;; pure flow: andBit
  (func $andBit (param $p0 i32) (param $p1 i32) (result i32)
    ;; Audit #08: clear per-invocation trap-reason register at function entry
    (global.set $__fungi_trap_reason (i32.const 0))
    (if (i32.ne (local.get $p0) (i32.const 1))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.eq (local.get $p1) (i32.const 1))
      (then
        (return (i32.const 1))
      )
    )
    (i32.const 0)
  )
  (export "andBit" (func $andBit))

  ;; pure flow: notBit
  (func $notBit (param $p0 i32) (result i32)
    ;; Audit #08: clear per-invocation trap-reason register at function entry
    (global.set $__fungi_trap_reason (i32.const 0))
    (if (i32.eq (local.get $p0) (i32.const 1))
      (then
        (return (i32.const 0))
      )
    )
    (i32.const 1)
  )
  (export "notBit" (func $notBit))

  ;; pure flow: keepUnless
  (func $keepUnless (param $p0 i32) (param $p1 i32) (param $p2 i32) (result i32)
    ;; Audit #08: clear per-invocation trap-reason register at function entry
    (global.set $__fungi_trap_reason (i32.const 0))
    (if (i32.eq (local.get $p2) (i32.const 1))
      (then
        (return (local.get $p1))
      )
    )
    (local.get $p0)
  )
  (export "keepUnless" (func $keepUnless))

  ;; pure flow: minInt
  (func $minInt (param $p0 i32) (param $p1 i32) (result i32)
    ;; Audit #08: clear per-invocation trap-reason register at function entry
    (global.set $__fungi_trap_reason (i32.const 0))
    (if (i32.lt_s (local.get $p0) (local.get $p1))
      (then
        (return (local.get $p0))
      )
    )
    (local.get $p1)
  )
  (export "minInt" (func $minInt))

  ;; pure flow: nextWindowPos
  (func $nextWindowPos (param $p0 i32) (param $p1 i32) (param $p2 i32) (result i32)
    ;; Audit #08: clear per-invocation trap-reason register at function entry
    (global.set $__fungi_trap_reason (i32.const 0))
    (if (i32.lt_s (local.get $p1) (i32.const 0))
      (then
        (return (i32.const 16777217))
      )
    )
    (if (i32.gt_s (local.get $p1) (i32.const 16777216))
      (then
        (return (i32.const 16777217))
      )
    )
    (if (i32.eq (local.get $p2) (i32.const 1))
      (then
        (return (local.get $p1))
      )
    )
    (if (i32.lt_s (local.get $p0) (i32.const 0))
      (then
        (return (local.get $p1))
      )
    )
    (if (i32.gt_s (local.get $p0) (i32.const 16777216))
      (then
        (return (local.get $p1))
      )
    )
    (call $minInt (call $addPos (local.get $p0) (i32.const 65536)) (local.get $p1))
  )
  (export "nextWindowPos" (func $nextWindowPos))

  ;; pure flow: stepWhile
  (func $stepWhile (param $p0 i32) (param $p1 i32) (param $p2 i32) (result i32)
    ;; Audit #08: clear per-invocation trap-reason register at function entry
    (global.set $__fungi_trap_reason (i32.const 0))
    (if (i32.lt_s (local.get $p1) (i32.const 0))
      (then
        (return (i32.const 16777217))
      )
    )
    (if (i32.gt_s (local.get $p1) (i32.const 16777216))
      (then
        (return (i32.const 16777217))
      )
    )
    (if (i32.ne (local.get $p2) (i32.const 1))
      (then
        (return (local.get $p1))
      )
    )
    (if (i32.lt_s (local.get $p0) (i32.const 0))
      (then
        (return (local.get $p1))
      )
    )
    (if (i32.ge_s (local.get $p0) (local.get $p1))
      (then
        (return (local.get $p1))
      )
    )
    (call $addPos (local.get $p0) (i32.const 1))
  )
  (export "stepWhile" (func $stepWhile))

  ;; pure flow: isWs
  (func $isWs (param $p0 i32) (result i32)
    ;; Audit #08: clear per-invocation trap-reason register at function entry
    (global.set $__fungi_trap_reason (i32.const 0))
    (if (i32.eq (local.get $p0) (i32.const 32))
      (then
        (return (i32.const 1))
      )
    )
    (if (i32.eq (local.get $p0) (i32.const 9))
      (then
        (return (i32.const 1))
      )
    )
    (if (i32.eq (local.get $p0) (i32.const 13))
      (then
        (return (i32.const 1))
      )
    )
    (i32.const 0)
  )
  (export "isWs" (func $isWs))

  ;; pure flow: isSpaceOrTab
  (func $isSpaceOrTab (param $p0 i32) (result i32)
    ;; Audit #08: clear per-invocation trap-reason register at function entry
    (global.set $__fungi_trap_reason (i32.const 0))
    (if (i32.eq (local.get $p0) (i32.const 32))
      (then
        (return (i32.const 1))
      )
    )
    (if (i32.eq (local.get $p0) (i32.const 9))
      (then
        (return (i32.const 1))
      )
    )
    (i32.const 0)
  )
  (export "isSpaceOrTab" (func $isSpaceOrTab))

  ;; pure flow: isJsLineTerm
  (func $isJsLineTerm (param $p0 i32) (result i32)
    ;; Audit #08: clear per-invocation trap-reason register at function entry
    (global.set $__fungi_trap_reason (i32.const 0))
    (if (i32.eq (local.get $p0) (i32.const 10))
      (then
        (return (i32.const 1))
      )
    )
    (if (i32.eq (local.get $p0) (i32.const 13))
      (then
        (return (i32.const 1))
      )
    )
    (if (i32.eq (local.get $p0) (i32.const 8232))
      (then
        (return (i32.const 1))
      )
    )
    (if (i32.eq (local.get $p0) (i32.const 8233))
      (then
        (return (i32.const 1))
      )
    )
    (i32.const 0)
  )
  (export "isJsLineTerm" (func $isJsLineTerm))

  ;; pure flow: isJsWs
  (func $isJsWs (param $p0 i32) (result i32)
    ;; Audit #08: clear per-invocation trap-reason register at function entry
    (global.set $__fungi_trap_reason (i32.const 0))
    (if (i32.eq (local.get $p0) (i32.const 32))
      (then
        (return (i32.const 1))
      )
    )
    (if (i32.eq (local.get $p0) (i32.const 9))
      (then
        (return (i32.const 1))
      )
    )
    (if (i32.eq (local.get $p0) (i32.const 10))
      (then
        (return (i32.const 1))
      )
    )
    (if (i32.eq (local.get $p0) (i32.const 11))
      (then
        (return (i32.const 1))
      )
    )
    (if (i32.eq (local.get $p0) (i32.const 12))
      (then
        (return (i32.const 1))
      )
    )
    (if (i32.eq (local.get $p0) (i32.const 13))
      (then
        (return (i32.const 1))
      )
    )
    (if (i32.eq (local.get $p0) (i32.const 160))
      (then
        (return (i32.const 1))
      )
    )
    (if (i32.eq (local.get $p0) (i32.const 5760))
      (then
        (return (i32.const 1))
      )
    )
    (if (i32.ge_s (local.get $p0) (i32.const 8192))
      (then
        (if (i32.le_s (local.get $p0) (i32.const 8202))
          (then
            (return (i32.const 1))
          )
        )
        (if (i32.eq (local.get $p0) (i32.const 8232))
          (then
            (return (i32.const 1))
          )
        )
        (if (i32.eq (local.get $p0) (i32.const 8233))
          (then
            (return (i32.const 1))
          )
        )
        (if (i32.eq (local.get $p0) (i32.const 8239))
          (then
            (return (i32.const 1))
          )
        )
        (if (i32.eq (local.get $p0) (i32.const 8287))
          (then
            (return (i32.const 1))
          )
        )
        (if (i32.eq (local.get $p0) (i32.const 12288))
          (then
            (return (i32.const 1))
          )
        )
        (if (i32.eq (local.get $p0) (i32.const 65279))
          (then
            (return (i32.const 1))
          )
        )
        (return (i32.const 0))
      )
    )
    (i32.const 0)
  )
  (export "isJsWs" (func $isJsWs))

  ;; pure flow: isDigit
  (func $isDigit (param $p0 i32) (result i32)
    ;; Audit #08: clear per-invocation trap-reason register at function entry
    (global.set $__fungi_trap_reason (i32.const 0))
    (if (i32.lt_s (local.get $p0) (i32.const 48))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.gt_s (local.get $p0) (i32.const 57))
      (then
        (return (i32.const 0))
      )
    )
    (i32.const 1)
  )
  (export "isDigit" (func $isDigit))

  ;; pure flow: isDigitOrUnderscore
  (func $isDigitOrUnderscore (param $p0 i32) (result i32)
    ;; Audit #08: clear per-invocation trap-reason register at function entry
    (global.set $__fungi_trap_reason (i32.const 0))
    (if (i32.eq (local.get $p0) (i32.const 95))
      (then
        (return (i32.const 1))
      )
    )
    (call $isDigit (local.get $p0))
  )
  (export "isDigitOrUnderscore" (func $isDigitOrUnderscore))

  ;; pure flow: isHex
  (func $isHex (param $p0 i32) (result i32)
    ;; Audit #08: clear per-invocation trap-reason register at function entry
    (global.set $__fungi_trap_reason (i32.const 0))
    (if (i32.ge_s (local.get $p0) (i32.const 48))
      (then
        (if (i32.le_s (local.get $p0) (i32.const 57))
          (then
            (return (i32.const 1))
          )
        )
        (if (i32.ge_s (local.get $p0) (i32.const 65))
          (then
            (if (i32.le_s (local.get $p0) (i32.const 70))
              (then
                (return (i32.const 1))
              )
            )
            (if (i32.ge_s (local.get $p0) (i32.const 97))
              (then
                (if (i32.le_s (local.get $p0) (i32.const 102))
                  (then
                    (return (i32.const 1))
                  )
                )
                (return (i32.const 0))
              )
            )
            (return (i32.const 0))
          )
        )
        (return (i32.const 0))
      )
    )
    (i32.const 0)
  )
  (export "isHex" (func $isHex))

  ;; pure flow: hexVal
  (func $hexVal (param $p0 i32) (result i32)
    ;; Audit #08: clear per-invocation trap-reason register at function entry
    (global.set $__fungi_trap_reason (i32.const 0))
    (if (i32.ge_s (local.get $p0) (i32.const 48))
      (then
        (if (i32.le_s (local.get $p0) (i32.const 57))
          (then
            (return (call $fungi_checked_sub_i32 (local.get $p0) (i32.const 48)))
          )
        )
        (if (i32.ge_s (local.get $p0) (i32.const 65))
          (then
            (if (i32.le_s (local.get $p0) (i32.const 70))
              (then
                (return (call $fungi_checked_sub_i32 (local.get $p0) (i32.const 55)))
              )
            )
            (if (i32.ge_s (local.get $p0) (i32.const 97))
              (then
                (if (i32.le_s (local.get $p0) (i32.const 102))
                  (then
                    (return (call $fungi_checked_sub_i32 (local.get $p0) (i32.const 87)))
                  )
                )
                (return (i32.const -1))
              )
            )
            (return (i32.const -1))
          )
        )
        (return (i32.const -1))
      )
    )
    (i32.const -1)
  )
  (export "hexVal" (func $hexVal))

  ;; pure flow: isOct
  (func $isOct (param $p0 i32) (result i32)
    ;; Audit #08: clear per-invocation trap-reason register at function entry
    (global.set $__fungi_trap_reason (i32.const 0))
    (if (i32.lt_s (local.get $p0) (i32.const 48))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.gt_s (local.get $p0) (i32.const 55))
      (then
        (return (i32.const 0))
      )
    )
    (i32.const 1)
  )
  (export "isOct" (func $isOct))

  ;; pure flow: isBin
  (func $isBin (param $p0 i32) (result i32)
    ;; Audit #08: clear per-invocation trap-reason register at function entry
    (global.set $__fungi_trap_reason (i32.const 0))
    (if (i32.eq (local.get $p0) (i32.const 48))
      (then
        (return (i32.const 1))
      )
    )
    (if (i32.eq (local.get $p0) (i32.const 49))
      (then
        (return (i32.const 1))
      )
    )
    (i32.const 0)
  )
  (export "isBin" (func $isBin))

  ;; pure flow: isIdentCont
  (func $isIdentCont (param $p0 i32) (result i32)
    ;; Audit #08: clear per-invocation trap-reason register at function entry
    (global.set $__fungi_trap_reason (i32.const 0))
    (if (i32.eq (local.get $p0) (i32.const 95))
      (then
        (return (i32.const 1))
      )
    )
    (if (i32.ge_s (local.get $p0) (i32.const 97))
      (then
        (if (i32.le_s (local.get $p0) (i32.const 122))
          (then
            (return (i32.const 1))
          )
        )
        (return (i32.const 0))
      )
    )
    (if (i32.ge_s (local.get $p0) (i32.const 65))
      (then
        (if (i32.le_s (local.get $p0) (i32.const 90))
          (then
            (return (i32.const 1))
          )
        )
        (return (i32.const 0))
      )
    )
    (call $isDigit (local.get $p0))
  )
  (export "isIdentCont" (func $isIdentCont))

  ;; pure flow: isUpperMarkStart
  (func $isUpperMarkStart (param $p0 i32) (result i32)
    ;; Audit #08: clear per-invocation trap-reason register at function entry
    (global.set $__fungi_trap_reason (i32.const 0))
    (if (i32.eq (local.get $p0) (i32.const 95))
      (then
        (return (i32.const 1))
      )
    )
    (if (i32.lt_s (local.get $p0) (i32.const 65))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.gt_s (local.get $p0) (i32.const 90))
      (then
        (return (i32.const 0))
      )
    )
    (i32.const 1)
  )
  (export "isUpperMarkStart" (func $isUpperMarkStart))

  ;; pure flow: isUpperMarkCont
  (func $isUpperMarkCont (param $p0 i32) (result i32)
    ;; Audit #08: clear per-invocation trap-reason register at function entry
    (global.set $__fungi_trap_reason (i32.const 0))
    (if (i32.eq (call $isUpperMarkStart (local.get $p0)) (i32.const 1))
      (then
        (return (i32.const 1))
      )
    )
    (call $isDigit (local.get $p0))
  )
  (export "isUpperMarkCont" (func $isUpperMarkCont))

  ;; pure flow: matchPred
  (func $matchPred (param $p0 i32) (param $p1 i32) (result i32)
    ;; Audit #08: clear per-invocation trap-reason register at function entry
    (global.set $__fungi_trap_reason (i32.const 0))
    (if (i32.eq (local.get $p0) (i32.const 1))
      (then
        (return (call $isWs (local.get $p1)))
      )
    )
    (if (i32.eq (local.get $p0) (i32.const 2))
      (then
        (return (call $isSpaceOrTab (local.get $p1)))
      )
    )
    (if (i32.eq (local.get $p0) (i32.const 3))
      (then
        (return (call $isJsWs (local.get $p1)))
      )
    )
    (if (i32.eq (local.get $p0) (i32.const 4))
      (then
        (return (call $notBit (call $eqBit (local.get $p1) (i32.const 10))))
      )
    )
    (if (i32.eq (local.get $p0) (i32.const 5))
      (then
        (return (call $isIdentCont (local.get $p1)))
      )
    )
    (if (i32.eq (local.get $p0) (i32.const 6))
      (then
        (return (call $isHex (local.get $p1)))
      )
    )
    (if (i32.eq (local.get $p0) (i32.const 7))
      (then
        (return (call $isBin (local.get $p1)))
      )
    )
    (if (i32.eq (local.get $p0) (i32.const 8))
      (then
        (return (call $isOct (local.get $p1)))
      )
    )
    (if (i32.eq (local.get $p0) (i32.const 9))
      (then
        (return (call $isDigit (local.get $p1)))
      )
    )
    (if (i32.eq (local.get $p0) (i32.const 10))
      (then
        (return (call $isDigitOrUnderscore (local.get $p1)))
      )
    )
    (if (i32.eq (local.get $p0) (i32.const 11))
      (then
        (return (call $isUpperMarkCont (local.get $p1)))
      )
    )
    (if (i32.eq (local.get $p0) (i32.const 12))
      (then
        (return (call $notBit (call $isJsLineTerm (local.get $p1))))
      )
    )
    (i32.const 0)
  )
  (export "matchPred" (func $matchPred))

  ;; pure flow: scanPredWindow
  (func $scanPredWindow (param $p0 i32) (param $p1 i32) (param $p2 i32) (param $p3 i32) (result i32)
    (local $i i32)
    (local $res i32)
    (local $stopped i32)
    (local $__while_fuel_0 i32)
    (local $ok i32)
    (local $firstStop i32)
    ;; Audit #08: clear per-invocation trap-reason register at function entry
    (global.set $__fungi_trap_reason (i32.const 0))
    (if (i32.lt_s (local.get $p0) (i32.const 0))
      (then
        (return (local.get $p1))
      )
    )
    (if (i32.gt_s (local.get $p0) (i32.const 16777216))
      (then
        (return (local.get $p1))
      )
    )
    (if (i32.lt_s (local.get $p1) (i32.const 0))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ge_s (local.get $p1) (local.get $p2))
      (then
        (return (local.get $p1))
      )
    )
    (local.set $i (local.get $p1))
    (local.set $res (local.get $p2))
    (local.set $stopped (i32.const 0))
    (block $while_exit_0
      (loop $while_loop_0
        (br_if $while_exit_0 (i32.ge_s (local.get $i) (local.get $p2)))
        (local.set $__while_fuel_0 (i32.add (local.get $__while_fuel_0) (i32.const 1)))
        (if (i32.gt_u (local.get $__while_fuel_0) (i32.const 100000)) (then unreachable))
        (local.set $ok (call $matchPred (local.get $p3) (call $unitAt (local.get $p0) (local.get $i))))
        (local.set $firstStop (call $andBit (call $notBit (local.get $ok)) (call $notBit (local.get $stopped))))
        (local.set $res (call $keepUnless (local.get $res) (local.get $i) (local.get $firstStop)))
        (local.set $stopped (call $orBit (local.get $stopped) (local.get $firstStop)))
        (local.set $i (call $stepWhile (local.get $i) (local.get $p2) (local.get $ok)))
        (br $while_loop_0)
      )
    )
    (local.get $res)
  )
  (export "scanPredWindow" (func $scanPredWindow))

  ;; pure flow: scanWhilePred
  (func $scanWhilePred (param $p0 i32) (param $p1 i32) (param $p2 i32) (param $p3 i32) (result i32)
    (local $bound i32)
    (local $pos i32)
    (local $res i32)
    (local $done i32)
    (local $__while_fuel_0 i32)
    (local $winEnd i32)
    (local $r i32)
    (local $hitStop i32)
    (local $take i32)
    ;; Audit #08: clear per-invocation trap-reason register at function entry
    (global.set $__fungi_trap_reason (i32.const 0))
    (if (i32.lt_s (local.get $p0) (i32.const 0))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.gt_s (local.get $p0) (i32.const 16777216))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.lt_s (local.get $p1) (i32.const 0))
      (then
        (return (i32.const 0))
      )
    )
    (local.set $bound (call $minInt (local.get $p2) (local.get $p0)))
    (if (i32.ge_s (local.get $p1) (local.get $bound))
      (then
        (return (local.get $p1))
      )
    )
    (local.set $pos (local.get $p1))
    (local.set $res (local.get $bound))
    (local.set $done (i32.const 0))
    (block $while_exit_0
      (loop $while_loop_0
        (br_if $while_exit_0 (i32.ge_s (local.get $pos) (local.get $bound)))
        (local.set $__while_fuel_0 (i32.add (local.get $__while_fuel_0) (i32.const 1)))
        (if (i32.gt_u (local.get $__while_fuel_0) (i32.const 100000)) (then unreachable))
        (local.set $winEnd (call $minInt (call $addPos (local.get $pos) (i32.const 65536)) (local.get $bound)))
        (local.set $r (call $scanPredWindow (local.get $p0) (local.get $pos) (local.get $winEnd) (local.get $p3)))
        (local.set $hitStop (call $notBit (call $eqBit (local.get $r) (local.get $winEnd))))
        (local.set $take (call $andBit (local.get $hitStop) (call $notBit (local.get $done))))
        (local.set $res (call $keepUnless (local.get $res) (local.get $r) (local.get $take)))
        (local.set $done (call $orBit (local.get $done) (local.get $hitStop)))
        (local.set $pos (call $nextWindowPos (local.get $pos) (local.get $bound) (local.get $done)))
        (br $while_loop_0)
      )
    )
    (local.get $res)
  )
  (export "scanWhilePred" (func $scanWhilePred))

  ;; pure flow: scanWhitespaceEnd
  (func $scanWhitespaceEnd (param $p0 i32) (param $p1 i32) (result i32)
    ;; Audit #08: clear per-invocation trap-reason register at function entry
    (global.set $__fungi_trap_reason (i32.const 0))
    (call $scanWhilePred (local.get $p0) (local.get $p1) (local.get $p0) (i32.const 1))
  )
  (export "scanWhitespaceEnd" (func $scanWhitespaceEnd))

  ;; pure flow: isLinePrefixJsWhitespace
  (func $isLinePrefixJsWhitespace (param $p0 i32) (param $p1 i32) (param $p2 i32) (result i32)
    (local $stopped i32)
    ;; Audit #08: clear per-invocation trap-reason register at function entry
    (global.set $__fungi_trap_reason (i32.const 0))
    (if (i32.lt_s (local.get $p0) (i32.const 0))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.gt_s (local.get $p0) (i32.const 16777216))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.lt_s (local.get $p1) (i32.const 0))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.lt_s (local.get $p2) (local.get $p1))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.gt_s (local.get $p2) (local.get $p0))
      (then
        (return (i32.const 0))
      )
    )
    (local.set $stopped (call $scanWhilePred (local.get $p0) (local.get $p1) (local.get $p2) (i32.const 3)))
    (if (i32.eq (local.get $stopped) (local.get $p2))
      (then
        (return (i32.const 1))
      )
    )
    (i32.const 0)
  )
  (export "isLinePrefixJsWhitespace" (func $isLinePrefixJsWhitespace))

  ;; pure flow: scanToNewlineEnd
  (func $scanToNewlineEnd (param $p0 i32) (param $p1 i32) (result i32)
    ;; Audit #08: clear per-invocation trap-reason register at function entry
    (global.set $__fungi_trap_reason (i32.const 0))
    (call $scanWhilePred (local.get $p0) (local.get $p1) (local.get $p0) (i32.const 4))
  )
  (export "scanToNewlineEnd" (func $scanToNewlineEnd))

  ;; pure flow: matchGenCommentPrefix
  (func $matchGenCommentPrefix (param $p0 i32) (param $p1 i32) (result i32)
    ;; Audit #08: clear per-invocation trap-reason register at function entry
    (global.set $__fungi_trap_reason (i32.const 0))
    (if (i32.lt_s (local.get $p0) (i32.const 0))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.gt_s (local.get $p0) (i32.const 16777216))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.lt_s (local.get $p1) (i32.const 0))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.gt_s (local.get $p1) (i32.const 16777216))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.gt_s (call $addPos (local.get $p1) (i32.const 8)) (local.get $p0))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $unitAt (local.get $p0) (local.get $p1)) (i32.const 47))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $unitAt (local.get $p0) (call $addPos (local.get $p1) (i32.const 1))) (i32.const 47))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $unitAt (local.get $p0) (call $addPos (local.get $p1) (i32.const 2))) (i32.const 102))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $unitAt (local.get $p0) (call $addPos (local.get $p1) (i32.const 3))) (i32.const 117))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $unitAt (local.get $p0) (call $addPos (local.get $p1) (i32.const 4))) (i32.const 110))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $unitAt (local.get $p0) (call $addPos (local.get $p1) (i32.const 5))) (i32.const 103))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $unitAt (local.get $p0) (call $addPos (local.get $p1) (i32.const 6))) (i32.const 105))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $unitAt (local.get $p0) (call $addPos (local.get $p1) (i32.const 7))) (i32.const 58))
      (then
        (return (i32.const 0))
      )
    )
    (i32.const 1)
  )
  (export "matchGenCommentPrefix" (func $matchGenCommentPrefix))

  ;; pure flow: scanBlockCommentWindow
  (func $scanBlockCommentWindow (param $p0 i32) (param $p1 i32) (param $p2 i32) (result i32)
    (local $i i32)
    (local $res i32)
    (local $stopped i32)
    (local $__while_fuel_0 i32)
    (local $c0 i32)
    (local $c1 i32)
    (local $isStop i32)
    (local $firstStop i32)
    ;; Audit #08: clear per-invocation trap-reason register at function entry
    (global.set $__fungi_trap_reason (i32.const 0))
    (if (i32.lt_s (local.get $p0) (i32.const 0))
      (then
        (return (local.get $p1))
      )
    )
    (if (i32.gt_s (local.get $p0) (i32.const 16777216))
      (then
        (return (local.get $p1))
      )
    )
    (if (i32.lt_s (local.get $p1) (i32.const 0))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ge_s (local.get $p1) (local.get $p2))
      (then
        (return (local.get $p1))
      )
    )
    (local.set $i (local.get $p1))
    (local.set $res (local.get $p2))
    (local.set $stopped (i32.const 0))
    (block $while_exit_0
      (loop $while_loop_0
        (br_if $while_exit_0 (i32.ge_s (local.get $i) (local.get $p2)))
        (local.set $__while_fuel_0 (i32.add (local.get $__while_fuel_0) (i32.const 1)))
        (if (i32.gt_u (local.get $__while_fuel_0) (i32.const 100000)) (then unreachable))
        (local.set $c0 (call $unitAt (local.get $p0) (local.get $i)))
        (local.set $c1 (call $unitAt (local.get $p0) (call $addPos (local.get $i) (i32.const 1))))
        (local.set $isStop (call $orBit (call $eqBit (local.get $c0) (i32.const 10)) (call $andBit (call $eqBit (local.get $c0) (i32.const 42)) (call $eqBit (local.get $c1) (i32.const 47)))))
        (local.set $firstStop (call $andBit (local.get $isStop) (call $notBit (local.get $stopped))))
        (local.set $res (call $keepUnless (local.get $res) (local.get $i) (local.get $firstStop)))
        (local.set $stopped (call $orBit (local.get $stopped) (local.get $firstStop)))
        (local.set $i (call $stepWhile (local.get $i) (local.get $p2) (call $notBit (local.get $isStop))))
        (br $while_loop_0)
      )
    )
    (local.get $res)
  )
  (export "scanBlockCommentWindow" (func $scanBlockCommentWindow))

  ;; pure flow: scanBlockCommentNextStop
  (func $scanBlockCommentNextStop (param $p0 i32) (param $p1 i32) (result i32)
    (local $pos i32)
    (local $res i32)
    (local $done i32)
    (local $__while_fuel_0 i32)
    (local $winEnd i32)
    (local $r i32)
    (local $hitStop i32)
    (local $take i32)
    ;; Audit #08: clear per-invocation trap-reason register at function entry
    (global.set $__fungi_trap_reason (i32.const 0))
    (if (i32.lt_s (local.get $p0) (i32.const 0))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.gt_s (local.get $p0) (i32.const 16777216))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.lt_s (local.get $p1) (i32.const 0))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ge_s (local.get $p1) (local.get $p0))
      (then
        (return (local.get $p0))
      )
    )
    (local.set $pos (local.get $p1))
    (local.set $res (local.get $p0))
    (local.set $done (i32.const 0))
    (block $while_exit_0
      (loop $while_loop_0
        (br_if $while_exit_0 (i32.ge_s (local.get $pos) (local.get $p0)))
        (local.set $__while_fuel_0 (i32.add (local.get $__while_fuel_0) (i32.const 1)))
        (if (i32.gt_u (local.get $__while_fuel_0) (i32.const 100000)) (then unreachable))
        (local.set $winEnd (call $minInt (call $addPos (local.get $pos) (i32.const 65536)) (local.get $p0)))
        (local.set $r (call $scanBlockCommentWindow (local.get $p0) (local.get $pos) (local.get $winEnd)))
        (local.set $hitStop (call $notBit (call $eqBit (local.get $r) (local.get $winEnd))))
        (local.set $take (call $andBit (local.get $hitStop) (call $notBit (local.get $done))))
        (local.set $res (call $keepUnless (local.get $res) (local.get $r) (local.get $take)))
        (local.set $done (call $orBit (local.get $done) (local.get $hitStop)))
        (local.set $pos (call $nextWindowPos (local.get $pos) (local.get $p0) (local.get $done)))
        (br $while_loop_0)
      )
    )
    (local.get $res)
  )
  (export "scanBlockCommentNextStop" (func $scanBlockCommentNextStop))

  ;; pure flow: scanIdentEnd
  (func $scanIdentEnd (param $p0 i32) (param $p1 i32) (result i32)
    ;; Audit #08: clear per-invocation trap-reason register at function entry
    (global.set $__fungi_trap_reason (i32.const 0))
    (call $scanWhilePred (local.get $p0) (local.get $p1) (local.get $p0) (i32.const 5))
  )
  (export "scanIdentEnd" (func $scanIdentEnd))

  ;; pure flow: scanNumberEnd
  (func $scanNumberEnd (param $p0 i32) (param $p1 i32) (result i32)
    (local $c0 i32)
    (local $c1 i32)
    ;; Audit #08: clear per-invocation trap-reason register at function entry
    (global.set $__fungi_trap_reason (i32.const 0))
    (if (i32.lt_s (local.get $p0) (i32.const 0))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.gt_s (local.get $p0) (i32.const 16777216))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.lt_s (local.get $p1) (i32.const 0))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ge_s (local.get $p1) (local.get $p0))
      (then
        (return (local.get $p1))
      )
    )
    (local.set $c0 (call $unitAt (local.get $p0) (local.get $p1)))
    (if (i32.eq (call $isDigit (local.get $c0)) (i32.const 0))
      (then
        (return (local.get $p1))
      )
    )
    (local.set $c1 (call $unitAt (local.get $p0) (call $addPos (local.get $p1) (i32.const 1))))
    (if (i32.eq (local.get $c0) (i32.const 48))
      (then
        (if (i32.eq (local.get $c1) (i32.const 120))
          (then
            (return (call $scanWhilePred (local.get $p0) (call $addPos (local.get $p1) (i32.const 2)) (local.get $p0) (i32.const 6)))
          )
        )
        (if (i32.eq (local.get $c1) (i32.const 88))
          (then
            (return (call $scanWhilePred (local.get $p0) (call $addPos (local.get $p1) (i32.const 2)) (local.get $p0) (i32.const 6)))
          )
        )
        (if (i32.eq (local.get $c1) (i32.const 98))
          (then
            (return (call $scanWhilePred (local.get $p0) (call $addPos (local.get $p1) (i32.const 2)) (local.get $p0) (i32.const 7)))
          )
        )
        (if (i32.eq (local.get $c1) (i32.const 66))
          (then
            (return (call $scanWhilePred (local.get $p0) (call $addPos (local.get $p1) (i32.const 2)) (local.get $p0) (i32.const 7)))
          )
        )
        (if (i32.eq (local.get $c1) (i32.const 111))
          (then
            (return (call $scanWhilePred (local.get $p0) (call $addPos (local.get $p1) (i32.const 2)) (local.get $p0) (i32.const 8)))
          )
        )
        (if (i32.eq (local.get $c1) (i32.const 79))
          (then
            (return (call $scanWhilePred (local.get $p0) (call $addPos (local.get $p1) (i32.const 2)) (local.get $p0) (i32.const 8)))
          )
        )
        (return (call $scanDecimalTail (local.get $p0) (local.get $p1)))
      )
    )
    (call $scanDecimalTail (local.get $p0) (local.get $p1))
  )
  (export "scanNumberEnd" (func $scanNumberEnd))

  ;; pure flow: scanDecimalTail
  (func $scanDecimalTail (param $p0 i32) (param $p1 i32) (result i32)
    (local $afterInt i32)
    (local $afterFrac i32)
    ;; Audit #08: clear per-invocation trap-reason register at function entry
    (global.set $__fungi_trap_reason (i32.const 0))
    (local.set $afterInt (call $scanWhilePred (local.get $p0) (local.get $p1) (local.get $p0) (i32.const 10)))
    (local.set $afterFrac (call $scanFracPart (local.get $p0) (local.get $afterInt)))
    (call $scanExpPart (local.get $p0) (local.get $afterFrac))
  )
  (export "scanDecimalTail" (func $scanDecimalTail))

  ;; pure flow: scanFracPart
  (func $scanFracPart (param $p0 i32) (param $p1 i32) (result i32)
    ;; Audit #08: clear per-invocation trap-reason register at function entry
    (global.set $__fungi_trap_reason (i32.const 0))
    (if (i32.ne (call $unitAt (local.get $p0) (local.get $p1)) (i32.const 46))
      (then
        (return (local.get $p1))
      )
    )
    (if (i32.eq (call $isDigit (call $unitAt (local.get $p0) (call $addPos (local.get $p1) (i32.const 1)))) (i32.const 0))
      (then
        (return (local.get $p1))
      )
    )
    (call $scanWhilePred (local.get $p0) (call $addPos (local.get $p1) (i32.const 1)) (local.get $p0) (i32.const 9))
  )
  (export "scanFracPart" (func $scanFracPart))

  ;; pure flow: scanExpPart
  (func $scanExpPart (param $p0 i32) (param $p1 i32) (result i32)
    (local $e i32)
    ;; Audit #08: clear per-invocation trap-reason register at function entry
    (global.set $__fungi_trap_reason (i32.const 0))
    (local.set $e (call $unitAt (local.get $p0) (local.get $p1)))
    (if (i32.ne (local.get $e) (i32.const 101))
      (then
        (if (i32.ne (local.get $e) (i32.const 69))
          (then
            (return (local.get $p1))
          )
        )
        (return (call $scanExpDigits (local.get $p0) (call $addPos (local.get $p1) (i32.const 1))))
      )
    )
    (call $scanExpDigits (local.get $p0) (call $addPos (local.get $p1) (i32.const 1)))
  )
  (export "scanExpPart" (func $scanExpPart))

  ;; pure flow: scanExpDigits
  (func $scanExpDigits (param $p0 i32) (param $p1 i32) (result i32)
    (local $c0 i32)
    ;; Audit #08: clear per-invocation trap-reason register at function entry
    (global.set $__fungi_trap_reason (i32.const 0))
    (local.set $c0 (call $unitAt (local.get $p0) (local.get $p1)))
    (if (i32.eq (local.get $c0) (i32.const 43))
      (then
        (if (i32.eq (call $isDigit (call $unitAt (local.get $p0) (call $addPos (local.get $p1) (i32.const 1)))) (i32.const 1))
          (then
            (return (call $scanWhilePred (local.get $p0) (call $addPos (local.get $p1) (i32.const 1)) (local.get $p0) (i32.const 9)))
          )
        )
        (return (call $subPos (local.get $p1) (i32.const 1)))
      )
    )
    (if (i32.eq (local.get $c0) (i32.const 45))
      (then
        (if (i32.eq (call $isDigit (call $unitAt (local.get $p0) (call $addPos (local.get $p1) (i32.const 1)))) (i32.const 1))
          (then
            (return (call $scanWhilePred (local.get $p0) (call $addPos (local.get $p1) (i32.const 1)) (local.get $p0) (i32.const 9)))
          )
        )
        (return (call $subPos (local.get $p1) (i32.const 1)))
      )
    )
    (if (i32.eq (call $isDigit (local.get $c0)) (i32.const 1))
      (then
        (return (call $scanWhilePred (local.get $p0) (local.get $p1) (local.get $p0) (i32.const 9)))
      )
    )
    (call $subPos (local.get $p1) (i32.const 1))
  )
  (export "scanExpDigits" (func $scanExpDigits))

  ;; pure flow: scanHexDigitsEnd
  (func $scanHexDigitsEnd (param $p0 i32) (param $p1 i32) (param $p2 i32) (result i32)
    (local $bound i32)
    ;; Audit #08: clear per-invocation trap-reason register at function entry
    (global.set $__fungi_trap_reason (i32.const 0))
    (if (i32.lt_s (local.get $p0) (i32.const 0))
      (then
        (return (local.get $p1))
      )
    )
    (if (i32.gt_s (local.get $p0) (i32.const 16777216))
      (then
        (return (local.get $p1))
      )
    )
    (if (i32.lt_s (local.get $p1) (i32.const 0))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.gt_s (local.get $p1) (i32.const 16777216))
      (then
        (return (local.get $p0))
      )
    )
    (if (i32.le_s (local.get $p2) (i32.const 0))
      (then
        (return (local.get $p1))
      )
    )
    (if (i32.gt_s (local.get $p2) (i32.const 16))
      (then
        (return (local.get $p1))
      )
    )
    (local.set $bound (call $minInt (call $addPos (local.get $p1) (local.get $p2)) (local.get $p0)))
    (call $scanPredWindow (local.get $p0) (local.get $p1) (local.get $bound) (i32.const 6))
  )
  (export "scanHexDigitsEnd" (func $scanHexDigitsEnd))

  ;; pure flow: parseHexCodePoint
  (func $parseHexCodePoint (param $p0 i32) (param $p1 i32) (param $p2 i32) (result i32)
    (local $count i32)
    (local $i i32)
    (local $acc i32)
    (local $bad i32)
    (local $__while_fuel_0 i32)
    (local $hv i32)
    (local $isBad i32)
    (local $safeHv i32)
    ;; Audit #08: clear per-invocation trap-reason register at function entry
    (global.set $__fungi_trap_reason (i32.const 0))
    (if (i32.lt_s (local.get $p0) (i32.const 0))
      (then
        (return (i32.const -1))
      )
    )
    (if (i32.gt_s (local.get $p0) (i32.const 16777216))
      (then
        (return (i32.const -1))
      )
    )
    (if (i32.lt_s (local.get $p1) (i32.const 0))
      (then
        (return (i32.const -1))
      )
    )
    (if (i32.le_s (local.get $p2) (local.get $p1))
      (then
        (return (i32.const -1))
      )
    )
    (if (i32.gt_s (local.get $p2) (local.get $p0))
      (then
        (return (i32.const -1))
      )
    )
    (local.set $count (call $subPos (local.get $p2) (local.get $p1)))
    (if (i32.gt_s (local.get $count) (i32.const 6))
      (then
        (return (i32.const -1))
      )
    )
    (local.set $i (local.get $p1))
    (local.set $acc (i32.const 0))
    (local.set $bad (i32.const 0))
    (block $while_exit_0
      (loop $while_loop_0
        (br_if $while_exit_0 (i32.ge_s (local.get $i) (local.get $p2)))
        (local.set $__while_fuel_0 (i32.add (local.get $__while_fuel_0) (i32.const 1)))
        (if (i32.gt_u (local.get $__while_fuel_0) (i32.const 100000)) (then unreachable))
        (local.set $hv (call $hexVal (call $unitAt (local.get $p0) (local.get $i))))
        (local.set $isBad (call $eqBit (local.get $hv) (i32.const -1)))
        (local.set $bad (call $orBit (local.get $bad) (local.get $isBad)))
        (local.set $safeHv (call $keepUnless (local.get $hv) (i32.const 0) (local.get $isBad)))
        (local.set $acc (call $hexAccum (local.get $acc) (local.get $safeHv)))
        (local.set $i (call $addPos (local.get $i) (i32.const 1)))
        (br $while_loop_0)
      )
    )
    (if (i32.eq (local.get $bad) (i32.const 1))
      (then
        (return (i32.const -1))
      )
    )
    (if (i32.gt_s (local.get $acc) (i32.const 1114111))
      (then
        (return (i32.const -1))
      )
    )
    (local.get $acc)
  )
  (export "parseHexCodePoint" (func $parseHexCodePoint))

  ;; pure flow: matchLiteralPrint
  (func $matchLiteralPrint (param $p0 i32) (param $p1 i32) (result i32)
    ;; Audit #08: clear per-invocation trap-reason register at function entry
    (global.set $__fungi_trap_reason (i32.const 0))
    (if (i32.lt_s (local.get $p1) (i32.const 0))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.gt_s (local.get $p1) (i32.const 16777216))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.gt_s (call $addPos (local.get $p1) (i32.const 6)) (local.get $p0))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $unitAt (local.get $p0) (local.get $p1)) (i32.const 112))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $unitAt (local.get $p0) (call $addPos (local.get $p1) (i32.const 1))) (i32.const 114))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $unitAt (local.get $p0) (call $addPos (local.get $p1) (i32.const 2))) (i32.const 105))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $unitAt (local.get $p0) (call $addPos (local.get $p1) (i32.const 3))) (i32.const 110))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $unitAt (local.get $p0) (call $addPos (local.get $p1) (i32.const 4))) (i32.const 116))
      (then
        (return (i32.const 0))
      )
    )
    (call $isSpaceOrTab (call $unitAt (local.get $p0) (call $addPos (local.get $p1) (i32.const 5))))
  )
  (export "matchLiteralPrint" (func $matchLiteralPrint))

  ;; pure flow: matchBlockTypeAt
  (func $matchBlockTypeAt (param $p0 i32) (param $p1 i32) (result i32)
    (local $c0 i32)
    ;; Audit #08: clear per-invocation trap-reason register at function entry
    (global.set $__fungi_trap_reason (i32.const 0))
    (if (i32.lt_s (local.get $p1) (i32.const 0))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.gt_s (local.get $p1) (i32.const 16777216))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.gt_s (call $addPos (local.get $p1) (i32.const 3)) (local.get $p0))
      (then
        (return (i32.const 0))
      )
    )
    (local.set $c0 (call $unitAt (local.get $p0) (local.get $p1)))
    (if (i32.eq (local.get $c0) (i32.const 104))
      (then
        (if (i32.gt_s (call $addPos (local.get $p1) (i32.const 4)) (local.get $p0))
          (then
            (return (i32.const 0))
          )
        )
        (if (i32.ne (call $unitAt (local.get $p0) (call $addPos (local.get $p1) (i32.const 1))) (i32.const 116))
          (then
            (return (i32.const 0))
          )
        )
        (if (i32.ne (call $unitAt (local.get $p0) (call $addPos (local.get $p1) (i32.const 2))) (i32.const 109))
          (then
            (return (i32.const 0))
          )
        )
        (if (i32.ne (call $unitAt (local.get $p0) (call $addPos (local.get $p1) (i32.const 3))) (i32.const 108))
          (then
            (return (i32.const 0))
          )
        )
        (return (i32.const 1))
      )
    )
    (if (i32.eq (local.get $c0) (i32.const 100))
      (then
        (if (i32.ne (call $unitAt (local.get $p0) (call $addPos (local.get $p1) (i32.const 1))) (i32.const 111))
          (then
            (return (i32.const 0))
          )
        )
        (if (i32.ne (call $unitAt (local.get $p0) (call $addPos (local.get $p1) (i32.const 2))) (i32.const 109))
          (then
            (return (i32.const 0))
          )
        )
        (return (i32.const 2))
      )
    )
    (if (i32.eq (local.get $c0) (i32.const 115))
      (then
        (if (i32.gt_s (call $addPos (local.get $p1) (i32.const 6)) (local.get $p0))
          (then
            (return (i32.const 0))
          )
        )
        (if (i32.ne (call $unitAt (local.get $p0) (call $addPos (local.get $p1) (i32.const 1))) (i32.const 99))
          (then
            (return (i32.const 0))
          )
        )
        (if (i32.ne (call $unitAt (local.get $p0) (call $addPos (local.get $p1) (i32.const 2))) (i32.const 114))
          (then
            (return (i32.const 0))
          )
        )
        (if (i32.ne (call $unitAt (local.get $p0) (call $addPos (local.get $p1) (i32.const 3))) (i32.const 105))
          (then
            (return (i32.const 0))
          )
        )
        (if (i32.ne (call $unitAt (local.get $p0) (call $addPos (local.get $p1) (i32.const 4))) (i32.const 112))
          (then
            (return (i32.const 0))
          )
        )
        (if (i32.ne (call $unitAt (local.get $p0) (call $addPos (local.get $p1) (i32.const 5))) (i32.const 116))
          (then
            (return (i32.const 0))
          )
        )
        (return (i32.const 3))
      )
    )
    (if (i32.eq (local.get $c0) (i32.const 99))
      (then
        (if (i32.ne (call $unitAt (local.get $p0) (call $addPos (local.get $p1) (i32.const 1))) (i32.const 115))
          (then
            (return (i32.const 0))
          )
        )
        (if (i32.ne (call $unitAt (local.get $p0) (call $addPos (local.get $p1) (i32.const 2))) (i32.const 115))
          (then
            (return (i32.const 0))
          )
        )
        (return (i32.const 4))
      )
    )
    (i32.const 0)
  )
  (export "matchBlockTypeAt" (func $matchBlockTypeAt))

  ;; pure flow: blockTypeLen
  (func $blockTypeLen (param $p0 i32) (result i32)
    ;; Audit #08: clear per-invocation trap-reason register at function entry
    (global.set $__fungi_trap_reason (i32.const 0))
    (if (i32.eq (local.get $p0) (i32.const 1))
      (then
        (return (i32.const 4))
      )
    )
    (if (i32.eq (local.get $p0) (i32.const 2))
      (then
        (return (i32.const 3))
      )
    )
    (if (i32.eq (local.get $p0) (i32.const 3))
      (then
        (return (i32.const 6))
      )
    )
    (if (i32.eq (local.get $p0) (i32.const 4))
      (then
        (return (i32.const 3))
      )
    )
    (i32.const 0)
  )
  (export "blockTypeLen" (func $blockTypeLen))

  ;; pure flow: openerKeywordPos
  (func $openerKeywordPos (param $p0 i32) (param $p1 i32) (result i32)
    ;; Audit #08: clear per-invocation trap-reason register at function entry
    (global.set $__fungi_trap_reason (i32.const 0))
    (if (i32.eq (call $matchLiteralPrint (local.get $p0) (local.get $p1)) (i32.const 1))
      (then
        (return (call $scanWhilePred (local.get $p0) (call $addPos (local.get $p1) (i32.const 5)) (local.get $p0) (i32.const 2)))
      )
    )
    (local.get $p1)
  )
  (export "openerKeywordPos" (func $openerKeywordPos))

  ;; pure flow: matchLineEndLen
  (func $matchLineEndLen (param $p0 i32) (param $p1 i32) (result i32)
    (local $c0 i32)
    ;; Audit #08: clear per-invocation trap-reason register at function entry
    (global.set $__fungi_trap_reason (i32.const 0))
    (if (i32.eq (local.get $p1) (local.get $p0))
      (then
        (return (i32.const 0))
      )
    )
    (local.set $c0 (call $unitAt (local.get $p0) (local.get $p1)))
    (if (i32.eq (local.get $c0) (i32.const 10))
      (then
        (return (i32.const 1))
      )
    )
    (if (i32.eq (local.get $c0) (i32.const 13))
      (then
        (if (i32.eq (call $unitAt (local.get $p0) (call $addPos (local.get $p1) (i32.const 1))) (i32.const 10))
          (then
            (return (i32.const 2))
          )
        )
        (return (i32.const -1))
      )
    )
    (i32.const -1)
  )
  (export "matchLineEndLen" (func $matchLineEndLen))

  ;; pure flow: matchCloserLineEndLen
  (func $matchCloserLineEndLen (param $p0 i32) (param $p1 i32) (result i32)
    (local $c0 i32)
    ;; Audit #08: clear per-invocation trap-reason register at function entry
    (global.set $__fungi_trap_reason (i32.const 0))
    (if (i32.eq (local.get $p1) (local.get $p0))
      (then
        (return (i32.const 0))
      )
    )
    (local.set $c0 (call $unitAt (local.get $p0) (local.get $p1)))
    (if (i32.eq (local.get $c0) (i32.const 10))
      (then
        (return (i32.const 1))
      )
    )
    (if (i32.eq (local.get $c0) (i32.const 13))
      (then
        (if (i32.eq (call $unitAt (local.get $p0) (call $addPos (local.get $p1) (i32.const 1))) (i32.const 10))
          (then
            (return (i32.const 2))
          )
        )
        (return (i32.const 0))
      )
    )
    (if (i32.eq (local.get $c0) (i32.const 8232))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.eq (local.get $c0) (i32.const 8233))
      (then
        (return (i32.const 0))
      )
    )
    (i32.const -1)
  )
  (export "matchCloserLineEndLen" (func $matchCloserLineEndLen))

  ;; pure flow: scanContentBlockOpenerField
  (func $scanContentBlockOpenerField (param $p0 i32) (param $p1 i32) (param $p2 i32) (result i32)
    (local $kwPos i32)
    (local $bt i32)
    (local $afterKw i32)
    (local $afterSp i32)
    (local $mStart i32)
    (local $mEnd i32)
    (local $afterTrail i32)
    (local $eolLen i32)
    ;; Audit #08: clear per-invocation trap-reason register at function entry
    (global.set $__fungi_trap_reason (i32.const 0))
    (if (i32.lt_s (local.get $p0) (i32.const 0))
      (then
        (return (i32.const -1))
      )
    )
    (if (i32.gt_s (local.get $p0) (i32.const 16777216))
      (then
        (return (i32.const -1))
      )
    )
    (if (i32.lt_s (local.get $p1) (i32.const 0))
      (then
        (return (i32.const -1))
      )
    )
    (if (i32.ge_s (local.get $p1) (local.get $p0))
      (then
        (return (i32.const -1))
      )
    )
    (local.set $kwPos (call $openerKeywordPos (local.get $p0) (local.get $p1)))
    (local.set $bt (call $matchBlockTypeAt (local.get $p0) (local.get $kwPos)))
    (if (i32.eq (local.get $bt) (i32.const 0))
      (then
        (if (i32.eq (local.get $p2) (i32.const 1))
          (then
            (return (i32.const 0))
          )
        )
        (return (i32.const -1))
      )
    )
    (local.set $afterKw (call $addPos (local.get $kwPos) (call $blockTypeLen (local.get $bt))))
    (if (i32.eq (call $isSpaceOrTab (call $unitAt (local.get $p0) (local.get $afterKw))) (i32.const 0))
      (then
        (if (i32.eq (local.get $p2) (i32.const 1))
          (then
            (return (i32.const 0))
          )
        )
        (return (i32.const -1))
      )
    )
    (local.set $afterSp (call $scanWhilePred (local.get $p0) (local.get $afterKw) (local.get $p0) (i32.const 2)))
    (if (i32.ne (call $unitAt (local.get $p0) (local.get $afterSp)) (i32.const 60))
      (then
        (if (i32.eq (local.get $p2) (i32.const 1))
          (then
            (return (i32.const 0))
          )
        )
        (return (i32.const -1))
      )
    )
    (if (i32.ne (call $unitAt (local.get $p0) (call $addPos (local.get $afterSp) (i32.const 1))) (i32.const 60))
      (then
        (if (i32.eq (local.get $p2) (i32.const 1))
          (then
            (return (i32.const 0))
          )
        )
        (return (i32.const -1))
      )
    )
    (local.set $mStart (call $addPos (local.get $afterSp) (i32.const 2)))
    (if (i32.eq (call $isUpperMarkStart (call $unitAt (local.get $p0) (local.get $mStart))) (i32.const 0))
      (then
        (if (i32.eq (local.get $p2) (i32.const 1))
          (then
            (return (i32.const 0))
          )
        )
        (return (i32.const -1))
      )
    )
    (local.set $mEnd (call $scanWhilePred (local.get $p0) (call $addPos (local.get $mStart) (i32.const 1)) (local.get $p0) (i32.const 11)))
    (local.set $afterTrail (call $scanWhilePred (local.get $p0) (local.get $mEnd) (local.get $p0) (i32.const 2)))
    (local.set $eolLen (call $matchLineEndLen (local.get $p0) (local.get $afterTrail)))
    (if (i32.lt_s (local.get $eolLen) (i32.const 0))
      (then
        (if (i32.eq (local.get $p2) (i32.const 1))
          (then
            (return (i32.const 0))
          )
        )
        (return (i32.const -1))
      )
    )
    (if (i32.eq (local.get $p2) (i32.const 1))
      (then
        (return (local.get $bt))
      )
    )
    (if (i32.eq (local.get $p2) (i32.const 2))
      (then
        (return (local.get $mStart))
      )
    )
    (if (i32.eq (local.get $p2) (i32.const 3))
      (then
        (return (local.get $mEnd))
      )
    )
    (call $addPos (local.get $afterTrail) (local.get $eolLen))
  )
  (export "scanContentBlockOpenerField" (func $scanContentBlockOpenerField))

  ;; pure flow: slicesEqualWindow
  (func $slicesEqualWindow (param $p0 i32) (param $p1 i32) (param $p2 i32) (param $p3 i32) (result i32)
    (local $i i32)
    (local $ok i32)
    (local $__while_fuel_0 i32)
    (local $eq i32)
    ;; Audit #08: clear per-invocation trap-reason register at function entry
    (global.set $__fungi_trap_reason (i32.const 0))
    (if (i32.lt_s (local.get $p3) (i32.const 0))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.gt_s (local.get $p3) (i32.const 65536))
      (then
        (return (i32.const 0))
      )
    )
    (local.set $i (i32.const 0))
    (local.set $ok (i32.const 1))
    (block $while_exit_0
      (loop $while_loop_0
        (br_if $while_exit_0 (i32.ge_s (local.get $i) (local.get $p3)))
        (local.set $__while_fuel_0 (i32.add (local.get $__while_fuel_0) (i32.const 1)))
        (if (i32.gt_u (local.get $__while_fuel_0) (i32.const 100000)) (then unreachable))
        (local.set $eq (call $eqBit (call $unitAt (local.get $p0) (call $addPos (local.get $p1) (local.get $i))) (call $unitAt (local.get $p0) (call $addPos (local.get $p2) (local.get $i)))))
        (local.set $ok (call $andBit (local.get $ok) (local.get $eq)))
        (local.set $i (call $stepWhile (local.get $i) (local.get $p3) (local.get $ok)))
        (br $while_loop_0)
      )
    )
    (local.get $ok)
  )
  (export "slicesEqualWindow" (func $slicesEqualWindow))

  ;; pure flow: slicesEqual
  (func $slicesEqual (param $p0 i32) (param $p1 i32) (param $p2 i32) (param $p3 i32) (result i32)
    (local $off i32)
    (local $ok i32)
    (local $__while_fuel_0 i32)
    (local $chunk i32)
    (local $eq i32)
    ;; Audit #08: clear per-invocation trap-reason register at function entry
    (global.set $__fungi_trap_reason (i32.const 0))
    (if (i32.lt_s (local.get $p0) (i32.const 0))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.gt_s (local.get $p0) (i32.const 16777216))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.lt_s (local.get $p1) (i32.const 0))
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
    (if (i32.gt_s (call $addPos (local.get $p1) (local.get $p3)) (local.get $p0))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.gt_s (call $addPos (local.get $p2) (local.get $p3)) (local.get $p0))
      (then
        (return (i32.const 0))
      )
    )
    (local.set $off (i32.const 0))
    (local.set $ok (i32.const 1))
    (block $while_exit_0
      (loop $while_loop_0
        (br_if $while_exit_0 (i32.ge_s (local.get $off) (local.get $p3)))
        (local.set $__while_fuel_0 (i32.add (local.get $__while_fuel_0) (i32.const 1)))
        (if (i32.gt_u (local.get $__while_fuel_0) (i32.const 100000)) (then unreachable))
        (local.set $chunk (call $minInt (i32.const 65536) (call $subPos (local.get $p3) (local.get $off))))
        (local.set $eq (call $slicesEqualWindow (local.get $p0) (call $addPos (local.get $p1) (local.get $off)) (call $addPos (local.get $p2) (local.get $off)) (local.get $chunk)))
        (local.set $ok (call $andBit (local.get $ok) (local.get $eq)))
        (local.set $off (call $nextWindowPos (local.get $off) (local.get $p3) (call $notBit (local.get $ok))))
        (br $while_loop_0)
      )
    )
    (local.get $ok)
  )
  (export "slicesEqual" (func $slicesEqual))

  ;; pure flow: checkCloserAtLineStart
  (func $checkCloserAtLineStart (param $p0 i32) (param $p1 i32) (param $p2 i32) (param $p3 i32) (result i32)
    (local $q i32)
    (local $afterTrail i32)
    (local $eolLen i32)
    ;; Audit #08: clear per-invocation trap-reason register at function entry
    (global.set $__fungi_trap_reason (i32.const 0))
    (local.set $q (call $scanWhilePred (local.get $p0) (local.get $p1) (local.get $p0) (i32.const 2)))
    (if (i32.gt_s (call $addPos (local.get $q) (local.get $p3)) (local.get $p0))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.eq (call $slicesEqual (local.get $p0) (local.get $q) (local.get $p2) (local.get $p3)) (i32.const 0))
      (then
        (return (i32.const 0))
      )
    )
    (local.set $afterTrail (call $scanWhilePred (local.get $p0) (call $addPos (local.get $q) (local.get $p3)) (local.get $p0) (i32.const 2)))
    (local.set $eolLen (call $matchCloserLineEndLen (local.get $p0) (local.get $afterTrail)))
    (if (i32.lt_s (local.get $eolLen) (i32.const 0))
      (then
        (return (i32.const 0))
      )
    )
    (i32.const 1)
  )
  (export "checkCloserAtLineStart" (func $checkCloserAtLineStart))

  ;; pure flow: findCloserInWindow
  (func $findCloserInWindow (param $p0 i32) (param $p1 i32) (param $p2 i32) (param $p3 i32) (param $p4 i32) (param $p5 i32) (result i32)
    (local $i i32)
    (local $found i32)
    (local $hit i32)
    (local $__while_fuel_0 i32)
    (local $isStart i32)
    (local $isMatch i32)
    (local $firstHit i32)
    ;; Audit #08: clear per-invocation trap-reason register at function entry
    (global.set $__fungi_trap_reason (i32.const 0))
    (local.set $i (local.get $p1))
    (local.set $found (i32.const -1))
    (local.set $hit (i32.const 0))
    (block $while_exit_0
      (loop $while_loop_0
        (br_if $while_exit_0 (i32.ge_s (local.get $i) (local.get $p2)))
        (local.set $__while_fuel_0 (i32.add (local.get $__while_fuel_0) (i32.const 1)))
        (if (i32.gt_u (local.get $__while_fuel_0) (i32.const 100000)) (then unreachable))
        (local.set $isStart (call $orBit (call $eqBit (local.get $i) (local.get $p3)) (call $isJsLineTerm (call $unitAt (local.get $p0) (call $subPos (local.get $i) (i32.const 1))))))
        (local.set $isMatch (call $andBit (local.get $isStart) (call $checkCloserAtLineStart (local.get $p0) (local.get $i) (local.get $p4) (local.get $p5))))
        (local.set $firstHit (call $andBit (local.get $isMatch) (call $notBit (local.get $hit))))
        (local.set $found (call $keepUnless (local.get $found) (local.get $i) (local.get $firstHit)))
        (local.set $hit (call $orBit (local.get $hit) (local.get $firstHit)))
        (local.set $i (call $stepWhile (local.get $i) (local.get $p2) (call $notBit (local.get $hit))))
        (br $while_loop_0)
      )
    )
    (local.get $found)
  )
  (export "findCloserInWindow" (func $findCloserInWindow))

  ;; pure flow: findContentBlockCloser
  (func $findContentBlockCloser (param $p0 i32) (param $p1 i32) (param $p2 i32) (param $p3 i32) (result i32)
    (local $markerLen i32)
    (local $pos i32)
    (local $res i32)
    (local $done i32)
    (local $__while_fuel_0 i32)
    (local $winEnd i32)
    (local $r i32)
    (local $hit i32)
    (local $take i32)
    ;; Audit #08: clear per-invocation trap-reason register at function entry
    (global.set $__fungi_trap_reason (i32.const 0))
    (if (i32.lt_s (local.get $p0) (i32.const 0))
      (then
        (return (i32.const -1))
      )
    )
    (if (i32.gt_s (local.get $p0) (i32.const 16777216))
      (then
        (return (i32.const -1))
      )
    )
    (if (i32.lt_s (local.get $p1) (i32.const 0))
      (then
        (return (i32.const -1))
      )
    )
    (if (i32.gt_s (local.get $p1) (local.get $p0))
      (then
        (return (i32.const -1))
      )
    )
    (if (i32.lt_s (local.get $p2) (i32.const 0))
      (then
        (return (i32.const -1))
      )
    )
    (if (i32.le_s (local.get $p3) (local.get $p2))
      (then
        (return (i32.const -1))
      )
    )
    (if (i32.gt_s (local.get $p3) (local.get $p0))
      (then
        (return (i32.const -1))
      )
    )
    (local.set $markerLen (call $subPos (local.get $p3) (local.get $p2)))
    (local.set $pos (local.get $p1))
    (local.set $res (i32.const -1))
    (local.set $done (i32.const 0))
    (block $while_exit_0
      (loop $while_loop_0
        (br_if $while_exit_0 (i32.ge_s (local.get $pos) (local.get $p0)))
        (local.set $__while_fuel_0 (i32.add (local.get $__while_fuel_0) (i32.const 1)))
        (if (i32.gt_u (local.get $__while_fuel_0) (i32.const 100000)) (then unreachable))
        (local.set $winEnd (call $minInt (call $addPos (local.get $pos) (i32.const 65536)) (local.get $p0)))
        (local.set $r (call $findCloserInWindow (local.get $p0) (local.get $pos) (local.get $winEnd) (local.get $p1) (local.get $p2) (local.get $markerLen)))
        (local.set $hit (call $notBit (call $eqBit (local.get $r) (i32.const -1))))
        (local.set $take (call $andBit (local.get $hit) (call $notBit (local.get $done))))
        (local.set $res (call $keepUnless (local.get $res) (local.get $r) (local.get $take)))
        (local.set $done (call $orBit (local.get $done) (local.get $hit)))
        (local.set $pos (call $nextWindowPos (local.get $pos) (local.get $p0) (local.get $done)))
        (br $while_loop_0)
      )
    )
    (local.get $res)
  )
  (export "findContentBlockCloser" (func $findContentBlockCloser))

  ;; pure flow: scanContentBlockCloserEnd
  (func $scanContentBlockCloserEnd (param $p0 i32) (param $p1 i32) (param $p2 i32) (result i32)
    (local $q i32)
    (local $afterTrail i32)
    (local $eolLen i32)
    ;; Audit #08: clear per-invocation trap-reason register at function entry
    (global.set $__fungi_trap_reason (i32.const 0))
    (if (i32.lt_s (local.get $p0) (i32.const 0))
      (then
        (return (local.get $p1))
      )
    )
    (if (i32.gt_s (local.get $p0) (i32.const 16777216))
      (then
        (return (local.get $p1))
      )
    )
    (if (i32.lt_s (local.get $p1) (i32.const 0))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.gt_s (local.get $p1) (local.get $p0))
      (then
        (return (local.get $p0))
      )
    )
    (if (i32.lt_s (local.get $p2) (i32.const 0))
      (then
        (return (local.get $p1))
      )
    )
    (if (i32.gt_s (local.get $p2) (local.get $p0))
      (then
        (return (local.get $p0))
      )
    )
    (local.set $q (call $scanWhilePred (local.get $p0) (local.get $p1) (local.get $p0) (i32.const 2)))
    (local.set $afterTrail (call $scanWhilePred (local.get $p0) (call $addPos (local.get $q) (local.get $p2)) (local.get $p0) (i32.const 2)))
    (local.set $eolLen (call $matchCloserLineEndLen (local.get $p0) (local.get $afterTrail)))
    (if (i32.lt_s (local.get $eolLen) (i32.const 0))
      (then
        (return (local.get $afterTrail))
      )
    )
    (call $addPos (local.get $afterTrail) (local.get $eolLen))
  )
  (export "scanContentBlockCloserEnd" (func $scanContentBlockCloserEnd))

  ;; pure flow: checkVersionHeaderAt
  (func $checkVersionHeaderAt (param $p0 i32) (param $p1 i32) (result i32)
    (local $dPos i32)
    (local $firstDigit i32)
    (local $afterDigits i32)
    ;; Audit #08: clear per-invocation trap-reason register at function entry
    (global.set $__fungi_trap_reason (i32.const 0))
    (if (i32.lt_s (local.get $p1) (i32.const 0))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.gt_s (local.get $p1) (i32.const 16777216))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.gt_s (call $addPos (local.get $p1) (i32.const 9)) (local.get $p0))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $unitAt (local.get $p0) (local.get $p1)) (i32.const 64))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $unitAt (local.get $p0) (call $addPos (local.get $p1) (i32.const 1))) (i32.const 118))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $unitAt (local.get $p0) (call $addPos (local.get $p1) (i32.const 2))) (i32.const 101))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $unitAt (local.get $p0) (call $addPos (local.get $p1) (i32.const 3))) (i32.const 114))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $unitAt (local.get $p0) (call $addPos (local.get $p1) (i32.const 4))) (i32.const 115))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $unitAt (local.get $p0) (call $addPos (local.get $p1) (i32.const 5))) (i32.const 105))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $unitAt (local.get $p0) (call $addPos (local.get $p1) (i32.const 6))) (i32.const 111))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $unitAt (local.get $p0) (call $addPos (local.get $p1) (i32.const 7))) (i32.const 110))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.eq (call $isJsWs (call $unitAt (local.get $p0) (call $addPos (local.get $p1) (i32.const 8)))) (i32.const 0))
      (then
        (return (i32.const 0))
      )
    )
    (local.set $dPos (call $scanWhilePred (local.get $p0) (call $addPos (local.get $p1) (i32.const 8)) (local.get $p0) (i32.const 3)))
    (local.set $firstDigit (call $unitAt (local.get $p0) (local.get $dPos)))
    (if (i32.lt_s (local.get $firstDigit) (i32.const 49))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.gt_s (local.get $firstDigit) (i32.const 57))
      (then
        (return (i32.const 0))
      )
    )
    (local.set $afterDigits (call $scanWhilePred (local.get $p0) (call $addPos (local.get $dPos) (i32.const 1)) (local.get $p0) (i32.const 9)))
    (if (i32.eq (call $isIdentCont (call $unitAt (local.get $p0) (local.get $afterDigits))) (i32.const 1))
      (then
        (return (i32.const 0))
      )
    )
    (i32.const 1)
  )
  (export "checkVersionHeaderAt" (func $checkVersionHeaderAt))

  ;; pure flow: findVersionHeaderInWindow
  (func $findVersionHeaderInWindow (param $p0 i32) (param $p1 i32) (param $p2 i32) (result i32)
    (local $i i32)
    (local $hit i32)
    (local $__while_fuel_0 i32)
    (local $isStart i32)
    (local $isMatch i32)
    ;; Audit #08: clear per-invocation trap-reason register at function entry
    (global.set $__fungi_trap_reason (i32.const 0))
    (local.set $i (local.get $p1))
    (local.set $hit (i32.const 0))
    (block $while_exit_0
      (loop $while_loop_0
        (br_if $while_exit_0 (i32.ge_s (local.get $i) (local.get $p2)))
        (local.set $__while_fuel_0 (i32.add (local.get $__while_fuel_0) (i32.const 1)))
        (if (i32.gt_u (local.get $__while_fuel_0) (i32.const 100000)) (then unreachable))
        (local.set $isStart (call $orBit (call $eqBit (local.get $i) (i32.const 0)) (call $isJsLineTerm (call $unitAt (local.get $p0) (call $subPos (local.get $i) (i32.const 1))))))
        (local.set $isMatch (call $andBit (local.get $isStart) (call $checkVersionHeaderAt (local.get $p0) (local.get $i))))
        (local.set $hit (call $orBit (local.get $hit) (local.get $isMatch)))
        (local.set $i (call $stepWhile (local.get $i) (local.get $p2) (call $notBit (local.get $hit))))
        (br $while_loop_0)
      )
    )
    (local.get $hit)
  )
  (export "findVersionHeaderInWindow" (func $findVersionHeaderInWindow))

  ;; pure flow: hasVersionHeaderLine
  (func $hasVersionHeaderLine (param $p0 i32) (result i32)
    (local $pos i32)
    (local $hit i32)
    (local $__while_fuel_0 i32)
    (local $winEnd i32)
    (local $r i32)
    ;; Audit #08: clear per-invocation trap-reason register at function entry
    (global.set $__fungi_trap_reason (i32.const 0))
    (if (i32.lt_s (local.get $p0) (i32.const 9))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.gt_s (local.get $p0) (i32.const 16777216))
      (then
        (return (i32.const 0))
      )
    )
    (local.set $pos (i32.const 0))
    (local.set $hit (i32.const 0))
    (block $while_exit_0
      (loop $while_loop_0
        (br_if $while_exit_0 (i32.ge_s (local.get $pos) (local.get $p0)))
        (local.set $__while_fuel_0 (i32.add (local.get $__while_fuel_0) (i32.const 1)))
        (if (i32.gt_u (local.get $__while_fuel_0) (i32.const 100000)) (then unreachable))
        (local.set $winEnd (call $minInt (call $addPos (local.get $pos) (i32.const 65536)) (local.get $p0)))
        (local.set $r (call $findVersionHeaderInWindow (local.get $p0) (local.get $pos) (local.get $winEnd)))
        (local.set $hit (call $orBit (local.get $hit) (local.get $r)))
        (local.set $pos (call $nextWindowPos (local.get $pos) (local.get $p0) (local.get $hit)))
        (br $while_loop_0)
      )
    )
    (local.get $hit)
  )
  (export "hasVersionHeaderLine" (func $hasVersionHeaderLine))

)