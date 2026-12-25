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

  ;; pure flow: conditionVerdictK3
  (func $conditionVerdictK3 (param $p0 i32) (result i32)
    ;; Audit #08: clear per-invocation trap-reason register at function entry
    (global.set $__fungi_trap_reason (i32.const 0))
    (if (i32.eq (call $isBinaryFlag (local.get $p0)) (i32.const 0))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.eq (local.get $p0) (i32.const 1))
      (then
        (return (i32.const 1))
      )
    )
    (i32.const -1)
  )
  (export "conditionVerdictK3" (func $conditionVerdictK3))

  ;; pure flow: unitAt
  (func $unitAt (param $p0 i32) (param $p1 i32) (param $p2 i32) (result i32)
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
    (if (i32.gt_s (local.get $p0) (i32.const 65536))
      (then
        (return (i32.const -1))
      )
    )
    (if (i32.lt_s (local.get $p1) (i32.const 0))
      (then
        (return (i32.const -1))
      )
    )
    (if (i32.gt_s (local.get $p1) (i32.const 32768))
      (then
        (return (i32.const -1))
      )
    )
    (if (i32.lt_s (local.get $p2) (i32.const 0))
      (then
        (return (i32.const -1))
      )
    )
    (if (i32.ge_s (local.get $p2) (local.get $p1))
      (then
        (return (i32.const -1))
      )
    )
    (local.set $off (call $fungi_checked_mul_i32 (local.get $p2) (i32.const 2)))
    (local.set $byteLen (call $fungi_checked_mul_i32 (local.get $p1) (i32.const 2)))
    (local.set $lo (call $fungi_slice_read_u8 (local.get $p0) (local.get $byteLen) (local.get $off)))
    (local.set $hi (call $fungi_slice_read_u8 (local.get $p0) (local.get $byteLen) (call $fungi_checked_add_i32 (local.get $off) (i32.const 1))))
    (call $fungi_checked_add_i32 (local.get $lo) (call $fungi_checked_mul_i32 (local.get $hi) (i32.const 256)))
  )
  (export "unitAt" (func $unitAt))

  ;; pure flow: isDigitCu
  (func $isDigitCu (param $p0 i32) (result i32)
    ;; Audit #08: clear per-invocation trap-reason register at function entry
    (global.set $__fungi_trap_reason (i32.const 0))
    (if (if (result i32) (i32.ge_s (local.get $p0) (i32.const 48)) (then (i32.le_s (local.get $p0) (i32.const 57))) (else (i32.const 0)))
      (then
        (return (i32.const 1))
      )
    )
    (i32.const 0)
  )
  (export "isDigitCu" (func $isDigitCu))

  ;; pure flow: isLowerHexCu
  (func $isLowerHexCu (param $p0 i32) (result i32)
    ;; Audit #08: clear per-invocation trap-reason register at function entry
    (global.set $__fungi_trap_reason (i32.const 0))
    (if (if (result i32) (i32.ge_s (local.get $p0) (i32.const 48)) (then (i32.le_s (local.get $p0) (i32.const 57))) (else (i32.const 0)))
      (then
        (return (i32.const 1))
      )
    )
    (if (if (result i32) (i32.ge_s (local.get $p0) (i32.const 97)) (then (i32.le_s (local.get $p0) (i32.const 102))) (else (i32.const 0)))
      (then
        (return (i32.const 1))
      )
    )
    (i32.const 0)
  )
  (export "isLowerHexCu" (func $isLowerHexCu))

  ;; pure flow: isWordCu
  (func $isWordCu (param $p0 i32) (result i32)
    ;; Audit #08: clear per-invocation trap-reason register at function entry
    (global.set $__fungi_trap_reason (i32.const 0))
    (if (if (result i32) (i32.ge_s (local.get $p0) (i32.const 48)) (then (i32.le_s (local.get $p0) (i32.const 57))) (else (i32.const 0)))
      (then
        (return (i32.const 1))
      )
    )
    (if (if (result i32) (i32.ge_s (local.get $p0) (i32.const 65)) (then (i32.le_s (local.get $p0) (i32.const 90))) (else (i32.const 0)))
      (then
        (return (i32.const 1))
      )
    )
    (if (if (result i32) (i32.ge_s (local.get $p0) (i32.const 97)) (then (i32.le_s (local.get $p0) (i32.const 122))) (else (i32.const 0)))
      (then
        (return (i32.const 1))
      )
    )
    (if (i32.eq (local.get $p0) (i32.const 95))
      (then
        (return (i32.const 1))
      )
    )
    (i32.const 0)
  )
  (export "isWordCu" (func $isWordCu))

  ;; pure flow: isSpaceCu
  (func $isSpaceCu (param $p0 i32) (result i32)
    ;; Audit #08: clear per-invocation trap-reason register at function entry
    (global.set $__fungi_trap_reason (i32.const 0))
    (if (if (result i32) (i32.ge_s (local.get $p0) (i32.const 9)) (then (i32.le_s (local.get $p0) (i32.const 13))) (else (i32.const 0)))
      (then
        (return (i32.const 1))
      )
    )
    (if (i32.eq (local.get $p0) (i32.const 32))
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
    (if (if (result i32) (i32.ge_s (local.get $p0) (i32.const 8192)) (then (i32.le_s (local.get $p0) (i32.const 8202))) (else (i32.const 0)))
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
    (i32.const 0)
  )
  (export "isSpaceCu" (func $isSpaceCu))

  ;; pure flow: isLineTerminatorCu
  (func $isLineTerminatorCu (param $p0 i32) (result i32)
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
  (export "isLineTerminatorCu" (func $isLineTerminatorCu))

  ;; pure flow: lowerAscii
  (func $lowerAscii (param $p0 i32) (result i32)
    ;; Audit #08: clear per-invocation trap-reason register at function entry
    (global.set $__fungi_trap_reason (i32.const 0))
    (if (i32.lt_s (local.get $p0) (i32.const 65))
      (then
        (return (local.get $p0))
      )
    )
    (if (i32.gt_s (local.get $p0) (i32.const 90))
      (then
        (return (local.get $p0))
      )
    )
    (call $fungi_checked_add_i32 (local.get $p0) (i32.const 32))
  )
  (export "lowerAscii" (func $lowerAscii))

  ;; pure flow: isAsciiLetterCu
  (func $isAsciiLetterCu (param $p0 i32) (result i32)
    ;; Audit #08: clear per-invocation trap-reason register at function entry
    (global.set $__fungi_trap_reason (i32.const 0))
    (if (if (result i32) (i32.ge_s (local.get $p0) (i32.const 65)) (then (i32.le_s (local.get $p0) (i32.const 90))) (else (i32.const 0)))
      (then
        (return (i32.const 1))
      )
    )
    (if (if (result i32) (i32.ge_s (local.get $p0) (i32.const 97)) (then (i32.le_s (local.get $p0) (i32.const 122))) (else (i32.const 0)))
      (then
        (return (i32.const 1))
      )
    )
    (i32.const 0)
  )
  (export "isAsciiLetterCu" (func $isAsciiLetterCu))

  ;; pure flow: isLowerAlnumFirst
  (func $isLowerAlnumFirst (param $p0 i32) (result i32)
    ;; Audit #08: clear per-invocation trap-reason register at function entry
    (global.set $__fungi_trap_reason (i32.const 0))
    (if (if (result i32) (i32.ge_s (local.get $p0) (i32.const 97)) (then (i32.le_s (local.get $p0) (i32.const 122))) (else (i32.const 0)))
      (then
        (return (i32.const 1))
      )
    )
    (if (if (result i32) (i32.ge_s (local.get $p0) (i32.const 48)) (then (i32.le_s (local.get $p0) (i32.const 57))) (else (i32.const 0)))
      (then
        (return (i32.const 1))
      )
    )
    (i32.const 0)
  )
  (export "isLowerAlnumFirst" (func $isLowerAlnumFirst))

  ;; pure flow: isLowerAlnumDashCu
  (func $isLowerAlnumDashCu (param $p0 i32) (result i32)
    ;; Audit #08: clear per-invocation trap-reason register at function entry
    (global.set $__fungi_trap_reason (i32.const 0))
    (if (if (result i32) (i32.ge_s (local.get $p0) (i32.const 97)) (then (i32.le_s (local.get $p0) (i32.const 122))) (else (i32.const 0)))
      (then
        (return (i32.const 1))
      )
    )
    (if (if (result i32) (i32.ge_s (local.get $p0) (i32.const 48)) (then (i32.le_s (local.get $p0) (i32.const 57))) (else (i32.const 0)))
      (then
        (return (i32.const 1))
      )
    )
    (if (i32.eq (local.get $p0) (i32.const 45))
      (then
        (return (i32.const 1))
      )
    )
    (i32.const 0)
  )
  (export "isLowerAlnumDashCu" (func $isLowerAlnumDashCu))

  ;; pure flow: isTokenTailCu
  (func $isTokenTailCu (param $p0 i32) (result i32)
    ;; Audit #08: clear per-invocation trap-reason register at function entry
    (global.set $__fungi_trap_reason (i32.const 0))
    (if (i32.eq (call $isAsciiLetterCu (local.get $p0)) (i32.const 1))
      (then
        (return (i32.const 1))
      )
    )
    (if (if (result i32) (i32.ge_s (local.get $p0) (i32.const 48)) (then (i32.le_s (local.get $p0) (i32.const 57))) (else (i32.const 0)))
      (then
        (return (i32.const 1))
      )
    )
    (if (i32.eq (local.get $p0) (i32.const 45))
      (then
        (return (i32.const 1))
      )
    )
    (i32.const 0)
  )
  (export "isTokenTailCu" (func $isTokenTailCu))

  ;; pure flow: isSuitePathTailCu
  (func $isSuitePathTailCu (param $p0 i32) (result i32)
    ;; Audit #08: clear per-invocation trap-reason register at function entry
    (global.set $__fungi_trap_reason (i32.const 0))
    (if (i32.eq (call $isLowerAlnumDashCu (local.get $p0)) (i32.const 1))
      (then
        (return (i32.const 1))
      )
    )
    (if (i32.eq (local.get $p0) (i32.const 46))
      (then
        (return (i32.const 1))
      )
    )
    (if (i32.eq (local.get $p0) (i32.const 47))
      (then
        (return (i32.const 1))
      )
    )
    (i32.const 0)
  )
  (export "isSuitePathTailCu" (func $isSuitePathTailCu))

  ;; pure flow: isSourcePathTailCu
  (func $isSourcePathTailCu (param $p0 i32) (result i32)
    ;; Audit #08: clear per-invocation trap-reason register at function entry
    (global.set $__fungi_trap_reason (i32.const 0))
    (if (i32.eq (call $isTokenTailCu (local.get $p0)) (i32.const 1))
      (then
        (return (i32.const 1))
      )
    )
    (if (i32.eq (local.get $p0) (i32.const 46))
      (then
        (return (i32.const 1))
      )
    )
    (if (i32.eq (local.get $p0) (i32.const 47))
      (then
        (return (i32.const 1))
      )
    )
    (if (i32.eq (local.get $p0) (i32.const 95))
      (then
        (return (i32.const 1))
      )
    )
    (i32.const 0)
  )
  (export "isSourcePathTailCu" (func $isSourcePathTailCu))

  ;; pure flow: isPathSepCu
  (func $isPathSepCu (param $p0 i32) (result i32)
    ;; Audit #08: clear per-invocation trap-reason register at function entry
    (global.set $__fungi_trap_reason (i32.const 0))
    (if (i32.eq (local.get $p0) (i32.const 92))
      (then
        (return (i32.const 1))
      )
    )
    (if (i32.eq (local.get $p0) (i32.const 47))
      (then
        (return (i32.const 1))
      )
    )
    (i32.const 0)
  )
  (export "isPathSepCu" (func $isPathSepCu))

  ;; pure flow: isDashCu
  (func $isDashCu (param $p0 i32) (result i32)
    ;; Audit #08: clear per-invocation trap-reason register at function entry
    (global.set $__fungi_trap_reason (i32.const 0))
    (if (i32.eq (local.get $p0) (i32.const 8212))
      (then
        (return (i32.const 1))
      )
    )
    (if (i32.eq (local.get $p0) (i32.const 8211))
      (then
        (return (i32.const 1))
      )
    )
    (if (i32.eq (local.get $p0) (i32.const 45))
      (then
        (return (i32.const 1))
      )
    )
    (i32.const 0)
  )
  (export "isDashCu" (func $isDashCu))

  ;; pure flow: isCrCu
  (func $isCrCu (param $p0 i32) (result i32)
    ;; Audit #08: clear per-invocation trap-reason register at function entry
    (global.set $__fungi_trap_reason (i32.const 0))
    (if (i32.eq (local.get $p0) (i32.const 13))
      (then
        (return (i32.const 1))
      )
    )
    (i32.const 0)
  )
  (export "isCrCu" (func $isCrCu))

  ;; pure flow: isLfCu
  (func $isLfCu (param $p0 i32) (result i32)
    ;; Audit #08: clear per-invocation trap-reason register at function entry
    (global.set $__fungi_trap_reason (i32.const 0))
    (if (i32.eq (local.get $p0) (i32.const 10))
      (then
        (return (i32.const 1))
      )
    )
    (i32.const 0)
  )
  (export "isLfCu" (func $isLfCu))

  ;; pure flow: isSpaceOrTabCu
  (func $isSpaceOrTabCu (param $p0 i32) (result i32)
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
  (export "isSpaceOrTabCu" (func $isSpaceOrTabCu))

  ;; pure flow: htmlEscapeKind
  (func $htmlEscapeKind (param $p0 i32) (result i32)
    ;; Audit #08: clear per-invocation trap-reason register at function entry
    (global.set $__fungi_trap_reason (i32.const 0))
    (if (i32.eq (local.get $p0) (i32.const 38))
      (then
        (return (i32.const 1))
      )
    )
    (if (i32.eq (local.get $p0) (i32.const 60))
      (then
        (return (i32.const 2))
      )
    )
    (if (i32.eq (local.get $p0) (i32.const 62))
      (then
        (return (i32.const 3))
      )
    )
    (if (i32.eq (local.get $p0) (i32.const 34))
      (then
        (return (i32.const 4))
      )
    )
    (i32.const 0)
  )
  (export "htmlEscapeKind" (func $htmlEscapeKind))

  ;; pure flow: isSpaceK3
  (func $isSpaceK3 (param $p0 i32) (result i32)
    ;; Audit #08: clear per-invocation trap-reason register at function entry
    (global.set $__fungi_trap_reason (i32.const 0))
    (if (i32.eq (call $isSpaceCu (local.get $p0)) (i32.const 1))
      (then
        (return (i32.const 1))
      )
    )
    (i32.const -1)
  )
  (export "isSpaceK3" (func $isSpaceK3))

  ;; pure flow: advanceOrStop
  (func $advanceOrStop (param $p0 i32) (param $p1 i32) (param $p2 i32) (result i32)
    ;; Audit #08: clear per-invocation trap-reason register at function entry
    (global.set $__fungi_trap_reason (i32.const 0))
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
    (if (i32.gt_s (local.get $p0) (i32.const 32768))
      (then
        (return (local.get $p1))
      )
    )
    (if (i32.ge_s (local.get $p0) (local.get $p1))
      (then
        (return (local.get $p1))
      )
    )
    (call $fungi_checked_add_i32 (local.get $p0) (i32.const 1))
  )
  (export "advanceOrStop" (func $advanceOrStop))

  ;; pure flow: nextSearchIndex
  (func $nextSearchIndex (param $p0 i32) (param $p1 i32) (param $p2 i32) (result i32)
    ;; Audit #08: clear per-invocation trap-reason register at function entry
    (global.set $__fungi_trap_reason (i32.const 0))
    (if (i32.lt_s (local.get $p1) (i32.const 0))
      (then
        (return (i32.const 32769))
      )
    )
    (if (i32.gt_s (local.get $p1) (i32.const 32768))
      (then
        (return (i32.const 32769))
      )
    )
    (if (i32.eq (local.get $p2) (i32.const 1))
      (then
        (return (call $fungi_checked_add_i32 (local.get $p1) (i32.const 1)))
      )
    )
    (if (i32.lt_s (local.get $p0) (i32.const 0))
      (then
        (return (call $fungi_checked_add_i32 (local.get $p1) (i32.const 1)))
      )
    )
    (if (i32.gt_s (local.get $p0) (i32.const 32768))
      (then
        (return (call $fungi_checked_add_i32 (local.get $p1) (i32.const 1)))
      )
    )
    (call $fungi_checked_add_i32 (local.get $p0) (i32.const 1))
  )
  (export "nextSearchIndex" (func $nextSearchIndex))

  ;; pure flow: nextCountIndex
  (func $nextCountIndex (param $p0 i32) (param $p1 i32) (param $p2 i32) (result i32)
    ;; Audit #08: clear per-invocation trap-reason register at function entry
    (global.set $__fungi_trap_reason (i32.const 0))
    (if (i32.lt_s (local.get $p0) (i32.const 0))
      (then
        (return (i32.const 32769))
      )
    )
    (if (i32.gt_s (local.get $p0) (i32.const 32768))
      (then
        (return (i32.const 32769))
      )
    )
    (if (i32.lt_s (local.get $p1) (i32.const 1))
      (then
        (return (i32.const 32769))
      )
    )
    (if (i32.gt_s (local.get $p1) (i32.const 32768))
      (then
        (return (i32.const 32769))
      )
    )
    (if (i32.eq (local.get $p2) (i32.const 1))
      (then
        (return (call $fungi_checked_add_i32 (local.get $p0) (local.get $p1)))
      )
    )
    (call $fungi_checked_add_i32 (local.get $p0) (i32.const 1))
  )
  (export "nextCountIndex" (func $nextCountIndex))

  ;; pure flow: stopWhenBadClass
  (func $stopWhenBadClass (param $p0 i32) (result i32)
    ;; Audit #08: clear per-invocation trap-reason register at function entry
    (global.set $__fungi_trap_reason (i32.const 0))
    (if (i32.eq (local.get $p0) (i32.const 0))
      (then
        (return (i32.const 1))
      )
    )
    (i32.const 0)
  )
  (export "stopWhenBadClass" (func $stopWhenBadClass))

  ;; pure flow: markLatch
  (func $markLatch (param $p0 i32) (param $p1 i32) (result i32)
    ;; Audit #08: clear per-invocation trap-reason register at function entry
    (global.set $__fungi_trap_reason (i32.const 0))
    (if (i32.eq (local.get $p1) (i32.const 1))
      (then
        (return (i32.const 1))
      )
    )
    (local.get $p0)
  )
  (export "markLatch" (func $markLatch))

  ;; pure flow: hitIndex
  (func $hitIndex (param $p0 i32) (param $p1 i32) (param $p2 i32) (result i32)
    ;; Audit #08: clear per-invocation trap-reason register at function entry
    (global.set $__fungi_trap_reason (i32.const 0))
    (if (i32.eq (local.get $p2) (i32.const 1))
      (then
        (return (local.get $p1))
      )
    )
    (local.get $p0)
  )
  (export "hitIndex" (func $hitIndex))

  ;; pure flow: nonNegativeBit
  (func $nonNegativeBit (param $p0 i32) (result i32)
    ;; Audit #08: clear per-invocation trap-reason register at function entry
    (global.set $__fungi_trap_reason (i32.const 0))
    (if (i32.ge_s (local.get $p0) (i32.const 0))
      (then
        (return (i32.const 1))
      )
    )
    (i32.const 0)
  )
  (export "nonNegativeBit" (func $nonNegativeBit))

  ;; pure flow: foldMaybe
  (func $foldMaybe (param $p0 i32) (param $p1 i32) (result i32)
    ;; Audit #08: clear per-invocation trap-reason register at function entry
    (global.set $__fungi_trap_reason (i32.const 0))
    (if (i32.eq (local.get $p1) (i32.const 1))
      (then
        (return (call $lowerAscii (local.get $p0)))
      )
    )
    (local.get $p0)
  )
  (export "foldMaybe" (func $foldMaybe))

  ;; pure flow: differsBit
  (func $differsBit (param $p0 i32) (param $p1 i32) (result i32)
    ;; Audit #08: clear per-invocation trap-reason register at function entry
    (global.set $__fungi_trap_reason (i32.const 0))
    (if (i32.ne (local.get $p0) (local.get $p1))
      (then
        (return (i32.const 1))
      )
    )
    (i32.const 0)
  )
  (export "differsBit" (func $differsBit))

  ;; pure flow: unitEqualsBit
  (func $unitEqualsBit (param $p0 i32) (param $p1 i32) (result i32)
    ;; Audit #08: clear per-invocation trap-reason register at function entry
    (global.set $__fungi_trap_reason (i32.const 0))
    (if (i32.eq (local.get $p0) (local.get $p1))
      (then
        (return (i32.const 1))
      )
    )
    (i32.const 0)
  )
  (export "unitEqualsBit" (func $unitEqualsBit))

  ;; pure flow: lc
  (func $lc (param $p0 i32) (param $p1 i32) (param $p2 i32) (result i32)
    ;; Audit #08: clear per-invocation trap-reason register at function entry
    (global.set $__fungi_trap_reason (i32.const 0))
    (call $lowerAscii (call $unitAt (local.get $p0) (local.get $p1) (local.get $p2)))
  )
  (export "lc" (func $lc))

  ;; pure flow: literalEq
  (func $literalEq (param $p0 i32) (param $p1 i32) (param $p2 i32) (param $p3 i32) (param $p4 i32) (result i32)
    ;; Audit #08: clear per-invocation trap-reason register at function entry
    (global.set $__fungi_trap_reason (i32.const 0))
    (if (i32.lt_s (local.get $p2) (i32.const 0))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.gt_s (local.get $p2) (i32.const 32768))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.lt_s (local.get $p3) (i32.const 0))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.gt_s (local.get $p3) (i32.const 32768))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.eq (call $unitAt (local.get $p0) (local.get $p1) (call $fungi_checked_add_i32 (local.get $p2) (local.get $p3))) (local.get $p4))
      (then
        (return (i32.const 1))
      )
    )
    (i32.const 0)
  )
  (export "literalEq" (func $literalEq))

  ;; pure flow: classAt
  (func $classAt (param $p0 i32) (param $p1 i32) (result i32)
    ;; Audit #08: clear per-invocation trap-reason register at function entry
    (global.set $__fungi_trap_reason (i32.const 0))
    (if (i32.eq (local.get $p0) (i32.const 1))
      (then
        (return (call $isLowerHexCu (local.get $p1)))
      )
    )
    (if (i32.eq (local.get $p0) (i32.const 2))
      (then
        (return (call $isDigitCu (local.get $p1)))
      )
    )
    (if (i32.eq (local.get $p0) (i32.const 3))
      (then
        (return (call $isTokenTailCu (local.get $p1)))
      )
    )
    (if (i32.eq (local.get $p0) (i32.const 4))
      (then
        (return (call $isLowerAlnumDashCu (local.get $p1)))
      )
    )
    (if (i32.eq (local.get $p0) (i32.const 5))
      (then
        (return (call $isSuitePathTailCu (local.get $p1)))
      )
    )
    (if (i32.eq (local.get $p0) (i32.const 6))
      (then
        (return (call $isSourcePathTailCu (local.get $p1)))
      )
    )
    (i32.const 0)
  )
  (export "classAt" (func $classAt))

  ;; pure flow: rangeAllClassK3
  (func $rangeAllClassK3 (param $p0 i32) (param $p1 i32) (param $p2 i32) (param $p3 i32) (param $p4 i32) (result i32)
    (local $i i32)
    (local $bad i32)
    (local $__while_fuel_0 i32)
    (local $c i32)
    (local $stop i32)
    ;; Audit #08: clear per-invocation trap-reason register at function entry
    (global.set $__fungi_trap_reason (i32.const 0))
    (if (i32.lt_s (local.get $p1) (i32.const 0))
      (then
        (return (i32.const -1))
      )
    )
    (if (i32.gt_s (local.get $p1) (i32.const 32768))
      (then
        (return (i32.const -1))
      )
    )
    (if (i32.lt_s (local.get $p2) (i32.const 0))
      (then
        (return (i32.const -1))
      )
    )
    (if (i32.lt_s (local.get $p3) (local.get $p2))
      (then
        (return (i32.const -1))
      )
    )
    (if (i32.gt_s (local.get $p3) (local.get $p1))
      (then
        (return (i32.const -1))
      )
    )
    (local.set $i (local.get $p2))
    (local.set $bad (i32.const 0))
    (block $while_exit_0
      (loop $while_loop_0
        (br_if $while_exit_0 (i32.ge_s (local.get $i) (local.get $p3)))
        (local.set $__while_fuel_0 (i32.add (local.get $__while_fuel_0) (i32.const 1)))
        (if (i32.gt_u (local.get $__while_fuel_0) (i32.const 100000)) (then unreachable))
        (local.set $c (call $unitAt (local.get $p0) (local.get $p1) (local.get $i)))
        (local.set $stop (call $stopWhenBadClass (call $classAt (local.get $p4) (local.get $c))))
        (local.set $bad (call $markLatch (local.get $bad) (local.get $stop)))
        (local.set $i (call $advanceOrStop (local.get $i) (local.get $p3) (local.get $stop)))
        (br $while_loop_0)
      )
    )
    (if (i32.eq (local.get $bad) (i32.const 1))
      (then
        (return (i32.const -1))
      )
    )
    (i32.const 1)
  )
  (export "rangeAllClassK3" (func $rangeAllClassK3))

  ;; pure flow: lowerHexExactK3
  (func $lowerHexExactK3 (param $p0 i32) (param $p1 i32) (param $p2 i32) (result i32)
    ;; Audit #08: clear per-invocation trap-reason register at function entry
    (global.set $__fungi_trap_reason (i32.const 0))
    (if (i32.lt_s (local.get $p2) (i32.const 0))
      (then
        (return (i32.const -1))
      )
    )
    (if (i32.gt_s (local.get $p2) (i32.const 32768))
      (then
        (return (i32.const -1))
      )
    )
    (if (i32.ne (local.get $p1) (local.get $p2))
      (then
        (return (i32.const -1))
      )
    )
    (call $rangeAllClassK3 (local.get $p0) (local.get $p1) (i32.const 0) (local.get $p1) (i32.const 1))
  )
  (export "lowerHexExactK3" (func $lowerHexExactK3))

  ;; pure flow: sha256PrefixedHexK3
  (func $sha256PrefixedHexK3 (param $p0 i32) (param $p1 i32) (param $p2 i32) (result i32)
    (local $want i32)
    ;; Audit #08: clear per-invocation trap-reason register at function entry
    (global.set $__fungi_trap_reason (i32.const 0))
    (if (i32.lt_s (local.get $p2) (i32.const 0))
      (then
        (return (i32.const -1))
      )
    )
    (if (i32.gt_s (local.get $p2) (i32.const 32760))
      (then
        (return (i32.const -1))
      )
    )
    (local.set $want (call $fungi_checked_add_i32 (local.get $p2) (i32.const 7)))
    (if (i32.ne (local.get $p1) (local.get $want))
      (then
        (return (i32.const -1))
      )
    )
    (if (i32.ne (call $unitAt (local.get $p0) (local.get $p1) (i32.const 0)) (i32.const 115))
      (then
        (return (i32.const -1))
      )
    )
    (if (i32.ne (call $unitAt (local.get $p0) (local.get $p1) (i32.const 1)) (i32.const 104))
      (then
        (return (i32.const -1))
      )
    )
    (if (i32.ne (call $unitAt (local.get $p0) (local.get $p1) (i32.const 2)) (i32.const 97))
      (then
        (return (i32.const -1))
      )
    )
    (if (i32.ne (call $unitAt (local.get $p0) (local.get $p1) (i32.const 3)) (i32.const 50))
      (then
        (return (i32.const -1))
      )
    )
    (if (i32.ne (call $unitAt (local.get $p0) (local.get $p1) (i32.const 4)) (i32.const 53))
      (then
        (return (i32.const -1))
      )
    )
    (if (i32.ne (call $unitAt (local.get $p0) (local.get $p1) (i32.const 5)) (i32.const 54))
      (then
        (return (i32.const -1))
      )
    )
    (if (i32.ne (call $unitAt (local.get $p0) (local.get $p1) (i32.const 6)) (i32.const 58))
      (then
        (return (i32.const -1))
      )
    )
    (call $rangeAllClassK3 (local.get $p0) (local.get $p1) (i32.const 7) (local.get $p1) (i32.const 1))
  )
  (export "sha256PrefixedHexK3" (func $sha256PrefixedHexK3))

  ;; pure flow: utcStampK3
  (func $utcStampK3 (param $p0 i32) (param $p1 i32) (result i32)
    ;; Audit #08: clear per-invocation trap-reason register at function entry
    (global.set $__fungi_trap_reason (i32.const 0))
    (if (i32.ne (local.get $p1) (i32.const 24))
      (then
        (return (i32.const -1))
      )
    )
    (if (i32.ne (call $unitAt (local.get $p0) (local.get $p1) (i32.const 4)) (i32.const 45))
      (then
        (return (i32.const -1))
      )
    )
    (if (i32.ne (call $unitAt (local.get $p0) (local.get $p1) (i32.const 7)) (i32.const 45))
      (then
        (return (i32.const -1))
      )
    )
    (if (i32.ne (call $unitAt (local.get $p0) (local.get $p1) (i32.const 10)) (i32.const 84))
      (then
        (return (i32.const -1))
      )
    )
    (if (i32.ne (call $unitAt (local.get $p0) (local.get $p1) (i32.const 13)) (i32.const 58))
      (then
        (return (i32.const -1))
      )
    )
    (if (i32.ne (call $unitAt (local.get $p0) (local.get $p1) (i32.const 16)) (i32.const 58))
      (then
        (return (i32.const -1))
      )
    )
    (if (i32.ne (call $unitAt (local.get $p0) (local.get $p1) (i32.const 19)) (i32.const 46))
      (then
        (return (i32.const -1))
      )
    )
    (if (i32.ne (call $unitAt (local.get $p0) (local.get $p1) (i32.const 23)) (i32.const 90))
      (then
        (return (i32.const -1))
      )
    )
    (if (i32.ne (call $rangeAllClassK3 (local.get $p0) (local.get $p1) (i32.const 0) (i32.const 4) (i32.const 2)) (i32.const 1))
      (then
        (return (i32.const -1))
      )
    )
    (if (i32.ne (call $rangeAllClassK3 (local.get $p0) (local.get $p1) (i32.const 5) (i32.const 7) (i32.const 2)) (i32.const 1))
      (then
        (return (i32.const -1))
      )
    )
    (if (i32.ne (call $rangeAllClassK3 (local.get $p0) (local.get $p1) (i32.const 8) (i32.const 10) (i32.const 2)) (i32.const 1))
      (then
        (return (i32.const -1))
      )
    )
    (if (i32.ne (call $rangeAllClassK3 (local.get $p0) (local.get $p1) (i32.const 11) (i32.const 13) (i32.const 2)) (i32.const 1))
      (then
        (return (i32.const -1))
      )
    )
    (if (i32.ne (call $rangeAllClassK3 (local.get $p0) (local.get $p1) (i32.const 14) (i32.const 16) (i32.const 2)) (i32.const 1))
      (then
        (return (i32.const -1))
      )
    )
    (if (i32.ne (call $rangeAllClassK3 (local.get $p0) (local.get $p1) (i32.const 17) (i32.const 19) (i32.const 2)) (i32.const 1))
      (then
        (return (i32.const -1))
      )
    )
    (if (i32.ne (call $rangeAllClassK3 (local.get $p0) (local.get $p1) (i32.const 20) (i32.const 23) (i32.const 2)) (i32.const 1))
      (then
        (return (i32.const -1))
      )
    )
    (i32.const 1)
  )
  (export "utcStampK3" (func $utcStampK3))

  ;; pure flow: runFileNameK3
  (func $runFileNameK3 (param $p0 i32) (param $p1 i32) (result i32)
    ;; Audit #08: clear per-invocation trap-reason register at function entry
    (global.set $__fungi_trap_reason (i32.const 0))
    (if (i32.ne (local.get $p1) (i32.const 28))
      (then
        (return (i32.const -1))
      )
    )
    (if (i32.ne (call $unitAt (local.get $p0) (local.get $p1) (i32.const 0)) (i32.const 114))
      (then
        (return (i32.const -1))
      )
    )
    (if (i32.ne (call $unitAt (local.get $p0) (local.get $p1) (i32.const 1)) (i32.const 117))
      (then
        (return (i32.const -1))
      )
    )
    (if (i32.ne (call $unitAt (local.get $p0) (local.get $p1) (i32.const 2)) (i32.const 110))
      (then
        (return (i32.const -1))
      )
    )
    (if (i32.ne (call $unitAt (local.get $p0) (local.get $p1) (i32.const 3)) (i32.const 45))
      (then
        (return (i32.const -1))
      )
    )
    (if (i32.ne (call $unitAt (local.get $p0) (local.get $p1) (i32.const 8)) (i32.const 45))
      (then
        (return (i32.const -1))
      )
    )
    (if (i32.ne (call $unitAt (local.get $p0) (local.get $p1) (i32.const 11)) (i32.const 45))
      (then
        (return (i32.const -1))
      )
    )
    (if (i32.ne (call $unitAt (local.get $p0) (local.get $p1) (i32.const 14)) (i32.const 84))
      (then
        (return (i32.const -1))
      )
    )
    (if (i32.ne (call $unitAt (local.get $p0) (local.get $p1) (i32.const 17)) (i32.const 45))
      (then
        (return (i32.const -1))
      )
    )
    (if (i32.ne (call $unitAt (local.get $p0) (local.get $p1) (i32.const 20)) (i32.const 45))
      (then
        (return (i32.const -1))
      )
    )
    (if (i32.ne (call $unitAt (local.get $p0) (local.get $p1) (i32.const 23)) (i32.const 46))
      (then
        (return (i32.const -1))
      )
    )
    (if (i32.ne (call $unitAt (local.get $p0) (local.get $p1) (i32.const 24)) (i32.const 106))
      (then
        (return (i32.const -1))
      )
    )
    (if (i32.ne (call $unitAt (local.get $p0) (local.get $p1) (i32.const 25)) (i32.const 115))
      (then
        (return (i32.const -1))
      )
    )
    (if (i32.ne (call $unitAt (local.get $p0) (local.get $p1) (i32.const 26)) (i32.const 111))
      (then
        (return (i32.const -1))
      )
    )
    (if (i32.ne (call $unitAt (local.get $p0) (local.get $p1) (i32.const 27)) (i32.const 110))
      (then
        (return (i32.const -1))
      )
    )
    (if (i32.ne (call $rangeAllClassK3 (local.get $p0) (local.get $p1) (i32.const 4) (i32.const 8) (i32.const 2)) (i32.const 1))
      (then
        (return (i32.const -1))
      )
    )
    (if (i32.ne (call $rangeAllClassK3 (local.get $p0) (local.get $p1) (i32.const 9) (i32.const 11) (i32.const 2)) (i32.const 1))
      (then
        (return (i32.const -1))
      )
    )
    (if (i32.ne (call $rangeAllClassK3 (local.get $p0) (local.get $p1) (i32.const 12) (i32.const 14) (i32.const 2)) (i32.const 1))
      (then
        (return (i32.const -1))
      )
    )
    (if (i32.ne (call $rangeAllClassK3 (local.get $p0) (local.get $p1) (i32.const 15) (i32.const 17) (i32.const 2)) (i32.const 1))
      (then
        (return (i32.const -1))
      )
    )
    (if (i32.ne (call $rangeAllClassK3 (local.get $p0) (local.get $p1) (i32.const 18) (i32.const 20) (i32.const 2)) (i32.const 1))
      (then
        (return (i32.const -1))
      )
    )
    (if (i32.ne (call $rangeAllClassK3 (local.get $p0) (local.get $p1) (i32.const 21) (i32.const 23) (i32.const 2)) (i32.const 1))
      (then
        (return (i32.const -1))
      )
    )
    (i32.const 1)
  )
  (export "runFileNameK3" (func $runFileNameK3))

  ;; pure flow: fullSuiteFileNameK3
  (func $fullSuiteFileNameK3 (param $p0 i32) (param $p1 i32) (result i32)
    (local $end i32)
    (local $i i32)
    (local $bad i32)
    (local $__while_fuel_0 i32)
    (local $c i32)
    (local $stop i32)
    ;; Audit #08: clear per-invocation trap-reason register at function entry
    (global.set $__fungi_trap_reason (i32.const 0))
    (if (i32.lt_s (local.get $p1) (i32.const 16))
      (then
        (return (i32.const -1))
      )
    )
    (if (i32.gt_s (local.get $p1) (i32.const 32768))
      (then
        (return (i32.const -1))
      )
    )
    (if (i32.ne (call $unitAt (local.get $p0) (local.get $p1) (i32.const 0)) (i32.const 102))
      (then
        (return (i32.const -1))
      )
    )
    (if (i32.ne (call $unitAt (local.get $p0) (local.get $p1) (i32.const 1)) (i32.const 117))
      (then
        (return (i32.const -1))
      )
    )
    (if (i32.ne (call $unitAt (local.get $p0) (local.get $p1) (i32.const 2)) (i32.const 108))
      (then
        (return (i32.const -1))
      )
    )
    (if (i32.ne (call $unitAt (local.get $p0) (local.get $p1) (i32.const 3)) (i32.const 108))
      (then
        (return (i32.const -1))
      )
    )
    (if (i32.ne (call $unitAt (local.get $p0) (local.get $p1) (i32.const 4)) (i32.const 45))
      (then
        (return (i32.const -1))
      )
    )
    (if (i32.ne (call $unitAt (local.get $p0) (local.get $p1) (i32.const 5)) (i32.const 115))
      (then
        (return (i32.const -1))
      )
    )
    (if (i32.ne (call $unitAt (local.get $p0) (local.get $p1) (i32.const 6)) (i32.const 117))
      (then
        (return (i32.const -1))
      )
    )
    (if (i32.ne (call $unitAt (local.get $p0) (local.get $p1) (i32.const 7)) (i32.const 105))
      (then
        (return (i32.const -1))
      )
    )
    (if (i32.ne (call $unitAt (local.get $p0) (local.get $p1) (i32.const 8)) (i32.const 116))
      (then
        (return (i32.const -1))
      )
    )
    (if (i32.ne (call $unitAt (local.get $p0) (local.get $p1) (i32.const 9)) (i32.const 101))
      (then
        (return (i32.const -1))
      )
    )
    (if (i32.ne (call $unitAt (local.get $p0) (local.get $p1) (i32.const 10)) (i32.const 45))
      (then
        (return (i32.const -1))
      )
    )
    (local.set $end (call $fungi_checked_sub_i32 (local.get $p1) (i32.const 5)))
    (if (i32.ne (call $unitAt (local.get $p0) (local.get $p1) (local.get $end)) (i32.const 46))
      (then
        (return (i32.const -1))
      )
    )
    (if (i32.ne (call $unitAt (local.get $p0) (local.get $p1) (call $fungi_checked_sub_i32 (local.get $p1) (i32.const 4))) (i32.const 106))
      (then
        (return (i32.const -1))
      )
    )
    (if (i32.ne (call $unitAt (local.get $p0) (local.get $p1) (call $fungi_checked_sub_i32 (local.get $p1) (i32.const 3))) (i32.const 115))
      (then
        (return (i32.const -1))
      )
    )
    (if (i32.ne (call $unitAt (local.get $p0) (local.get $p1) (call $fungi_checked_sub_i32 (local.get $p1) (i32.const 2))) (i32.const 111))
      (then
        (return (i32.const -1))
      )
    )
    (if (i32.ne (call $unitAt (local.get $p0) (local.get $p1) (call $fungi_checked_sub_i32 (local.get $p1) (i32.const 1))) (i32.const 110))
      (then
        (return (i32.const -1))
      )
    )
    (local.set $i (i32.const 11))
    (local.set $bad (i32.const 0))
    (block $while_exit_0
      (loop $while_loop_0
        (br_if $while_exit_0 (i32.ge_s (local.get $i) (local.get $end)))
        (local.set $__while_fuel_0 (i32.add (local.get $__while_fuel_0) (i32.const 1)))
        (if (i32.gt_u (local.get $__while_fuel_0) (i32.const 100000)) (then unreachable))
        (local.set $c (call $unitAt (local.get $p0) (local.get $p1) (local.get $i)))
        (local.set $stop (call $isLineTerminatorCu (local.get $c)))
        (local.set $bad (call $markLatch (local.get $bad) (local.get $stop)))
        (local.set $i (call $advanceOrStop (local.get $i) (local.get $end) (local.get $stop)))
        (br $while_loop_0)
      )
    )
    (if (i32.eq (local.get $bad) (i32.const 1))
      (then
        (return (i32.const -1))
      )
    )
    (i32.const 1)
  )
  (export "fullSuiteFileNameK3" (func $fullSuiteFileNameK3))

  ;; pure flow: archiveNameK3
  (func $archiveNameK3 (param $p0 i32) (param $p1 i32) (result i32)
    ;; Audit #08: clear per-invocation trap-reason register at function entry
    (global.set $__fungi_trap_reason (i32.const 0))
    (if (i32.lt_s (local.get $p1) (i32.const 12))
      (then
        (return (i32.const -1))
      )
    )
    (if (i32.gt_s (local.get $p1) (i32.const 32768))
      (then
        (return (i32.const -1))
      )
    )
    (if (i32.ne (call $unitAt (local.get $p0) (local.get $p1) (i32.const 0)) (i32.const 50))
      (then
        (return (i32.const -1))
      )
    )
    (if (i32.ne (call $unitAt (local.get $p0) (local.get $p1) (i32.const 1)) (i32.const 48))
      (then
        (return (i32.const -1))
      )
    )
    (if (i32.ne (call $unitAt (local.get $p0) (local.get $p1) (i32.const 2)) (i32.const 50))
      (then
        (return (i32.const -1))
      )
    )
    (if (i32.ne (call $unitAt (local.get $p0) (local.get $p1) (i32.const 3)) (i32.const 54))
      (then
        (return (i32.const -1))
      )
    )
    (if (i32.ne (call $unitAt (local.get $p0) (local.get $p1) (i32.const 4)) (i32.const 45))
      (then
        (return (i32.const -1))
      )
    )
    (if (i32.ne (call $unitAt (local.get $p0) (local.get $p1) (i32.const 7)) (i32.const 45))
      (then
        (return (i32.const -1))
      )
    )
    (if (i32.ne (call $unitAt (local.get $p0) (local.get $p1) (i32.const 10)) (i32.const 95))
      (then
        (return (i32.const -1))
      )
    )
    (if (i32.ne (call $rangeAllClassK3 (local.get $p0) (local.get $p1) (i32.const 5) (i32.const 7) (i32.const 2)) (i32.const 1))
      (then
        (return (i32.const -1))
      )
    )
    (if (i32.ne (call $rangeAllClassK3 (local.get $p0) (local.get $p1) (i32.const 8) (i32.const 10) (i32.const 2)) (i32.const 1))
      (then
        (return (i32.const -1))
      )
    )
    (call $rangeAllClassK3 (local.get $p0) (local.get $p1) (i32.const 11) (local.get $p1) (i32.const 4))
  )
  (export "archiveNameK3" (func $archiveNameK3))

  ;; pure flow: tokenK3
  (func $tokenK3 (param $p0 i32) (param $p1 i32) (result i32)
    ;; Audit #08: clear per-invocation trap-reason register at function entry
    (global.set $__fungi_trap_reason (i32.const 0))
    (if (i32.lt_s (local.get $p1) (i32.const 1))
      (then
        (return (i32.const -1))
      )
    )
    (if (i32.gt_s (local.get $p1) (i32.const 32768))
      (then
        (return (i32.const -1))
      )
    )
    (if (i32.eq (call $isAsciiLetterCu (call $unitAt (local.get $p0) (local.get $p1) (i32.const 0))) (i32.const 0))
      (then
        (return (i32.const -1))
      )
    )
    (call $rangeAllClassK3 (local.get $p0) (local.get $p1) (i32.const 1) (local.get $p1) (i32.const 3))
  )
  (export "tokenK3" (func $tokenK3))

  ;; pure flow: prefixBenchmarks
  (func $prefixBenchmarks (param $p0 i32) (param $p1 i32) (result i32)
    ;; Audit #08: clear per-invocation trap-reason register at function entry
    (global.set $__fungi_trap_reason (i32.const 0))
    (if (i32.lt_s (local.get $p1) (i32.const 11))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $unitAt (local.get $p0) (local.get $p1) (i32.const 0)) (i32.const 98))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $unitAt (local.get $p0) (local.get $p1) (i32.const 1)) (i32.const 101))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $unitAt (local.get $p0) (local.get $p1) (i32.const 2)) (i32.const 110))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $unitAt (local.get $p0) (local.get $p1) (i32.const 3)) (i32.const 99))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $unitAt (local.get $p0) (local.get $p1) (i32.const 4)) (i32.const 104))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $unitAt (local.get $p0) (local.get $p1) (i32.const 5)) (i32.const 109))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $unitAt (local.get $p0) (local.get $p1) (i32.const 6)) (i32.const 97))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $unitAt (local.get $p0) (local.get $p1) (i32.const 7)) (i32.const 114))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $unitAt (local.get $p0) (local.get $p1) (i32.const 8)) (i32.const 107))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $unitAt (local.get $p0) (local.get $p1) (i32.const 9)) (i32.const 115))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $unitAt (local.get $p0) (local.get $p1) (i32.const 10)) (i32.const 47))
      (then
        (return (i32.const 0))
      )
    )
    (i32.const 11)
  )
  (export "prefixBenchmarks" (func $prefixBenchmarks))

  ;; pure flow: prefixEvidence
  (func $prefixEvidence (param $p0 i32) (param $p1 i32) (result i32)
    ;; Audit #08: clear per-invocation trap-reason register at function entry
    (global.set $__fungi_trap_reason (i32.const 0))
    (if (i32.lt_s (local.get $p1) (i32.const 9))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $unitAt (local.get $p0) (local.get $p1) (i32.const 0)) (i32.const 101))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $unitAt (local.get $p0) (local.get $p1) (i32.const 1)) (i32.const 118))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $unitAt (local.get $p0) (local.get $p1) (i32.const 2)) (i32.const 105))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $unitAt (local.get $p0) (local.get $p1) (i32.const 3)) (i32.const 100))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $unitAt (local.get $p0) (local.get $p1) (i32.const 4)) (i32.const 101))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $unitAt (local.get $p0) (local.get $p1) (i32.const 5)) (i32.const 110))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $unitAt (local.get $p0) (local.get $p1) (i32.const 6)) (i32.const 99))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $unitAt (local.get $p0) (local.get $p1) (i32.const 7)) (i32.const 101))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $unitAt (local.get $p0) (local.get $p1) (i32.const 8)) (i32.const 47))
      (then
        (return (i32.const 0))
      )
    )
    (i32.const 9)
  )
  (export "prefixEvidence" (func $prefixEvidence))

  ;; pure flow: suitePrefixFromBenchmarks
  (func $suitePrefixFromBenchmarks (param $p0 i32) (param $p1 i32) (param $p2 i32) (result i32)
    ;; Audit #08: clear per-invocation trap-reason register at function entry
    (global.set $__fungi_trap_reason (i32.const 0))
    (if (i32.ne (local.get $p0) (i32.const 0))
      (then
        (return (local.get $p0))
      )
    )
    (if (i32.ge_s (local.get $p2) (i32.const 9))
      (then
        (return (call $prefixEvidence (local.get $p1) (local.get $p2)))
      )
    )
    (i32.const 0)
  )
  (export "suitePrefixFromBenchmarks" (func $suitePrefixFromBenchmarks))

  ;; pure flow: suitePrefixLen
  (func $suitePrefixLen (param $p0 i32) (param $p1 i32) (result i32)
    ;; Audit #08: clear per-invocation trap-reason register at function entry
    (global.set $__fungi_trap_reason (i32.const 0))
    (if (i32.ge_s (local.get $p1) (i32.const 11))
      (then
        (return (call $suitePrefixFromBenchmarks (call $prefixBenchmarks (local.get $p0) (local.get $p1)) (local.get $p0) (local.get $p1)))
      )
    )
    (if (i32.ge_s (local.get $p1) (i32.const 9))
      (then
        (return (call $prefixEvidence (local.get $p0) (local.get $p1)))
      )
    )
    (i32.const 0)
  )
  (export "suitePrefixLen" (func $suitePrefixLen))

  ;; pure flow: suitePathK3
  (func $suitePathK3 (param $p0 i32) (param $p1 i32) (result i32)
    (local $prefix i32)
    ;; Audit #08: clear per-invocation trap-reason register at function entry
    (global.set $__fungi_trap_reason (i32.const 0))
    (if (i32.lt_s (local.get $p1) (i32.const 10))
      (then
        (return (i32.const -1))
      )
    )
    (if (i32.gt_s (local.get $p1) (i32.const 32768))
      (then
        (return (i32.const -1))
      )
    )
    (local.set $prefix (call $suitePrefixLen (local.get $p0) (local.get $p1)))
    (if (i32.lt_s (local.get $prefix) (i32.const 9))
      (then
        (return (i32.const -1))
      )
    )
    (if (i32.gt_s (local.get $prefix) (i32.const 11))
      (then
        (return (i32.const -1))
      )
    )
    (if (i32.le_s (local.get $p1) (local.get $prefix))
      (then
        (return (i32.const -1))
      )
    )
    (if (i32.eq (call $isLowerAlnumFirst (call $unitAt (local.get $p0) (local.get $p1) (local.get $prefix))) (i32.const 0))
      (then
        (return (i32.const -1))
      )
    )
    (call $rangeAllClassK3 (local.get $p0) (local.get $p1) (call $fungi_checked_add_i32 (local.get $prefix) (i32.const 1)) (local.get $p1) (i32.const 5))
  )
  (export "suitePathK3" (func $suitePathK3))

  ;; pure flow: sourcePathK3
  (func $sourcePathK3 (param $p0 i32) (param $p1 i32) (result i32)
    ;; Audit #08: clear per-invocation trap-reason register at function entry
    (global.set $__fungi_trap_reason (i32.const 0))
    (if (i32.lt_s (local.get $p1) (i32.const 9))
      (then
        (return (i32.const -1))
      )
    )
    (if (i32.gt_s (local.get $p1) (i32.const 32768))
      (then
        (return (i32.const -1))
      )
    )
    (if (i32.ne (call $unitAt (local.get $p0) (local.get $p1) (i32.const 0)) (i32.const 114))
      (then
        (return (i32.const -1))
      )
    )
    (if (i32.ne (call $unitAt (local.get $p0) (local.get $p1) (i32.const 1)) (i32.const 101))
      (then
        (return (i32.const -1))
      )
    )
    (if (i32.ne (call $unitAt (local.get $p0) (local.get $p1) (i32.const 2)) (i32.const 115))
      (then
        (return (i32.const -1))
      )
    )
    (if (i32.ne (call $unitAt (local.get $p0) (local.get $p1) (i32.const 3)) (i32.const 117))
      (then
        (return (i32.const -1))
      )
    )
    (if (i32.ne (call $unitAt (local.get $p0) (local.get $p1) (i32.const 4)) (i32.const 108))
      (then
        (return (i32.const -1))
      )
    )
    (if (i32.ne (call $unitAt (local.get $p0) (local.get $p1) (i32.const 5)) (i32.const 116))
      (then
        (return (i32.const -1))
      )
    )
    (if (i32.ne (call $unitAt (local.get $p0) (local.get $p1) (i32.const 6)) (i32.const 115))
      (then
        (return (i32.const -1))
      )
    )
    (if (i32.ne (call $unitAt (local.get $p0) (local.get $p1) (i32.const 7)) (i32.const 47))
      (then
        (return (i32.const -1))
      )
    )
    (call $rangeAllClassK3 (local.get $p0) (local.get $p1) (i32.const 8) (local.get $p1) (i32.const 6))
  )
  (export "sourcePathK3" (func $sourcePathK3))

  ;; pure flow: endsWithExeLower
  (func $endsWithExeLower (param $p0 i32) (param $p1 i32) (result i32)
    ;; Audit #08: clear per-invocation trap-reason register at function entry
    (global.set $__fungi_trap_reason (i32.const 0))
    (if (i32.lt_s (local.get $p1) (i32.const 4))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.gt_s (local.get $p1) (i32.const 32768))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $unitAt (local.get $p0) (local.get $p1) (call $fungi_checked_sub_i32 (local.get $p1) (i32.const 4))) (i32.const 46))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $unitAt (local.get $p0) (local.get $p1) (call $fungi_checked_sub_i32 (local.get $p1) (i32.const 3))) (i32.const 101))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $unitAt (local.get $p0) (local.get $p1) (call $fungi_checked_sub_i32 (local.get $p1) (i32.const 2))) (i32.const 120))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $unitAt (local.get $p0) (local.get $p1) (call $fungi_checked_sub_i32 (local.get $p1) (i32.const 1))) (i32.const 101))
      (then
        (return (i32.const 0))
      )
    )
    (i32.const 1)
  )
  (export "endsWithExeLower" (func $endsWithExeLower))

  ;; pure flow: pythonBodyEnd
  (func $pythonBodyEnd (param $p0 i32) (param $p1 i32) (result i32)
    ;; Audit #08: clear per-invocation trap-reason register at function entry
    (global.set $__fungi_trap_reason (i32.const 0))
    (if (i32.lt_s (local.get $p1) (i32.const 10))
      (then
        (return (local.get $p1))
      )
    )
    (if (i32.gt_s (local.get $p1) (i32.const 32768))
      (then
        (return (local.get $p1))
      )
    )
    (if (i32.eq (call $endsWithExeLower (local.get $p0) (local.get $p1)) (i32.const 1))
      (then
        (return (call $fungi_checked_sub_i32 (local.get $p1) (i32.const 4)))
      )
    )
    (local.get $p1)
  )
  (export "pythonBodyEnd" (func $pythonBodyEnd))

  ;; pure flow: pythonCommandK3
  (func $pythonCommandK3 (param $p0 i32) (param $p1 i32) (result i32)
    (local $end i32)
    ;; Audit #08: clear per-invocation trap-reason register at function entry
    (global.set $__fungi_trap_reason (i32.const 0))
    (if (i32.lt_s (local.get $p1) (i32.const 6))
      (then
        (return (i32.const -1))
      )
    )
    (if (i32.gt_s (local.get $p1) (i32.const 32768))
      (then
        (return (i32.const -1))
      )
    )
    (if (i32.ne (call $unitAt (local.get $p0) (local.get $p1) (i32.const 0)) (i32.const 112))
      (then
        (return (i32.const -1))
      )
    )
    (if (i32.ne (call $unitAt (local.get $p0) (local.get $p1) (i32.const 1)) (i32.const 121))
      (then
        (return (i32.const -1))
      )
    )
    (if (i32.ne (call $unitAt (local.get $p0) (local.get $p1) (i32.const 2)) (i32.const 116))
      (then
        (return (i32.const -1))
      )
    )
    (if (i32.ne (call $unitAt (local.get $p0) (local.get $p1) (i32.const 3)) (i32.const 104))
      (then
        (return (i32.const -1))
      )
    )
    (if (i32.ne (call $unitAt (local.get $p0) (local.get $p1) (i32.const 4)) (i32.const 111))
      (then
        (return (i32.const -1))
      )
    )
    (if (i32.ne (call $unitAt (local.get $p0) (local.get $p1) (i32.const 5)) (i32.const 110))
      (then
        (return (i32.const -1))
      )
    )
    (local.set $end (call $pythonBodyEnd (local.get $p0) (local.get $p1)))
    (if (i32.eq (local.get $end) (i32.const 6))
      (then
        (return (i32.const 1))
      )
    )
    (if (i32.ne (call $unitAt (local.get $p0) (local.get $p1) (i32.const 6)) (i32.const 51))
      (then
        (return (i32.const -1))
      )
    )
    (if (i32.eq (local.get $end) (i32.const 7))
      (then
        (return (i32.const 1))
      )
    )
    (if (i32.ne (call $unitAt (local.get $p0) (local.get $p1) (i32.const 7)) (i32.const 46))
      (then
        (return (i32.const -1))
      )
    )
    (if (i32.lt_s (local.get $end) (i32.const 9))
      (then
        (return (i32.const -1))
      )
    )
    (call $rangeAllClassK3 (local.get $p0) (local.get $p1) (i32.const 8) (local.get $end) (i32.const 2))
  )
  (export "pythonCommandK3" (func $pythonCommandK3))

  ;; pure flow: endsWithExeIgnoreCaseK3
  (func $endsWithExeIgnoreCaseK3 (param $p0 i32) (param $p1 i32) (result i32)
    ;; Audit #08: clear per-invocation trap-reason register at function entry
    (global.set $__fungi_trap_reason (i32.const 0))
    (if (i32.lt_s (local.get $p1) (i32.const 4))
      (then
        (return (i32.const -1))
      )
    )
    (if (i32.gt_s (local.get $p1) (i32.const 32768))
      (then
        (return (i32.const -1))
      )
    )
    (if (i32.ne (call $unitAt (local.get $p0) (local.get $p1) (call $fungi_checked_sub_i32 (local.get $p1) (i32.const 4))) (i32.const 46))
      (then
        (return (i32.const -1))
      )
    )
    (if (i32.ne (call $lowerAscii (call $unitAt (local.get $p0) (local.get $p1) (call $fungi_checked_sub_i32 (local.get $p1) (i32.const 3)))) (i32.const 101))
      (then
        (return (i32.const -1))
      )
    )
    (if (i32.ne (call $lowerAscii (call $unitAt (local.get $p0) (local.get $p1) (call $fungi_checked_sub_i32 (local.get $p1) (i32.const 2)))) (i32.const 120))
      (then
        (return (i32.const -1))
      )
    )
    (if (i32.ne (call $lowerAscii (call $unitAt (local.get $p0) (local.get $p1) (call $fungi_checked_sub_i32 (local.get $p1) (i32.const 1)))) (i32.const 101))
      (then
        (return (i32.const -1))
      )
    )
    (i32.const 1)
  )
  (export "endsWithExeIgnoreCaseK3" (func $endsWithExeIgnoreCaseK3))

  ;; pure flow: leftBoundaryOk
  (func $leftBoundaryOk (param $p0 i32) (param $p1 i32) (param $p2 i32) (result i32)
    ;; Audit #08: clear per-invocation trap-reason register at function entry
    (global.set $__fungi_trap_reason (i32.const 0))
    (if (i32.lt_s (local.get $p2) (i32.const 0))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.gt_s (local.get $p2) (i32.const 32768))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.eq (local.get $p2) (i32.const 0))
      (then
        (return (i32.const 1))
      )
    )
    (if (i32.eq (call $isPathSepCu (call $unitAt (local.get $p0) (local.get $p1) (call $fungi_checked_sub_i32 (local.get $p2) (i32.const 1)))) (i32.const 1))
      (then
        (return (i32.const 1))
      )
    )
    (i32.const 0)
  )
  (export "leftBoundaryOk" (func $leftBoundaryOk))

  ;; pure flow: windowsAppsAt
  (func $windowsAppsAt (param $p0 i32) (param $p1 i32) (param $p2 i32) (result i32)
    (local $after i32)
    ;; Audit #08: clear per-invocation trap-reason register at function entry
    (global.set $__fungi_trap_reason (i32.const 0))
    (if (i32.lt_s (local.get $p2) (i32.const 0))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.gt_s (local.get $p2) (i32.const 32768))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.lt_s (local.get $p1) (i32.const 11))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.gt_s (local.get $p1) (i32.const 32768))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.eq (call $leftBoundaryOk (local.get $p0) (local.get $p1) (local.get $p2)) (i32.const 0))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $lowerAscii (call $unitAt (local.get $p0) (local.get $p1) (local.get $p2))) (i32.const 119))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $lowerAscii (call $unitAt (local.get $p0) (local.get $p1) (call $fungi_checked_add_i32 (local.get $p2) (i32.const 1)))) (i32.const 105))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $lowerAscii (call $unitAt (local.get $p0) (local.get $p1) (call $fungi_checked_add_i32 (local.get $p2) (i32.const 2)))) (i32.const 110))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $lowerAscii (call $unitAt (local.get $p0) (local.get $p1) (call $fungi_checked_add_i32 (local.get $p2) (i32.const 3)))) (i32.const 100))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $lowerAscii (call $unitAt (local.get $p0) (local.get $p1) (call $fungi_checked_add_i32 (local.get $p2) (i32.const 4)))) (i32.const 111))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $lowerAscii (call $unitAt (local.get $p0) (local.get $p1) (call $fungi_checked_add_i32 (local.get $p2) (i32.const 5)))) (i32.const 119))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $lowerAscii (call $unitAt (local.get $p0) (local.get $p1) (call $fungi_checked_add_i32 (local.get $p2) (i32.const 6)))) (i32.const 115))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $lowerAscii (call $unitAt (local.get $p0) (local.get $p1) (call $fungi_checked_add_i32 (local.get $p2) (i32.const 7)))) (i32.const 97))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $lowerAscii (call $unitAt (local.get $p0) (local.get $p1) (call $fungi_checked_add_i32 (local.get $p2) (i32.const 8)))) (i32.const 112))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $lowerAscii (call $unitAt (local.get $p0) (local.get $p1) (call $fungi_checked_add_i32 (local.get $p2) (i32.const 9)))) (i32.const 112))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $lowerAscii (call $unitAt (local.get $p0) (local.get $p1) (call $fungi_checked_add_i32 (local.get $p2) (i32.const 10)))) (i32.const 115))
      (then
        (return (i32.const 0))
      )
    )
    (local.set $after (call $fungi_checked_add_i32 (local.get $p2) (i32.const 11)))
    (if (i32.ge_s (local.get $after) (local.get $p1))
      (then
        (return (i32.const 1))
      )
    )
    (if (i32.eq (call $isPathSepCu (call $unitAt (local.get $p0) (local.get $p1) (local.get $after))) (i32.const 1))
      (then
        (return (i32.const 1))
      )
    )
    (i32.const 0)
  )
  (export "windowsAppsAt" (func $windowsAppsAt))

  ;; pure flow: windowsAppsSegmentK3
  (func $windowsAppsSegmentK3 (param $p0 i32) (param $p1 i32) (result i32)
    (local $i i32)
    (local $found i32)
    (local $last i32)
    (local $__while_fuel_0 i32)
    (local $hit i32)
    ;; Audit #08: clear per-invocation trap-reason register at function entry
    (global.set $__fungi_trap_reason (i32.const 0))
    (if (i32.lt_s (local.get $p1) (i32.const 11))
      (then
        (return (i32.const -1))
      )
    )
    (if (i32.gt_s (local.get $p1) (i32.const 32768))
      (then
        (return (i32.const -1))
      )
    )
    (local.set $i (i32.const 0))
    (local.set $found (i32.const 0))
    (local.set $last (call $fungi_checked_sub_i32 (local.get $p1) (i32.const 11)))
    (block $while_exit_0
      (loop $while_loop_0
        (br_if $while_exit_0 (i32.gt_s (local.get $i) (local.get $last)))
        (local.set $__while_fuel_0 (i32.add (local.get $__while_fuel_0) (i32.const 1)))
        (if (i32.gt_u (local.get $__while_fuel_0) (i32.const 100000)) (then unreachable))
        (local.set $hit (call $windowsAppsAt (local.get $p0) (local.get $p1) (local.get $i)))
        (local.set $found (call $markLatch (local.get $found) (local.get $hit)))
        (local.set $i (call $nextSearchIndex (local.get $i) (local.get $last) (local.get $hit)))
        (br $while_loop_0)
      )
    )
    (if (i32.eq (local.get $found) (i32.const 1))
      (then
        (return (i32.const 1))
      )
    )
    (i32.const -1)
  )
  (export "windowsAppsSegmentK3" (func $windowsAppsSegmentK3))

  ;; pure flow: headingLineK3
  (func $headingLineK3 (param $p0 i32) (param $p1 i32) (result i32)
    ;; Audit #08: clear per-invocation trap-reason register at function entry
    (global.set $__fungi_trap_reason (i32.const 0))
    (if (i32.lt_s (local.get $p1) (i32.const 3))
      (then
        (return (i32.const -1))
      )
    )
    (if (i32.gt_s (local.get $p1) (i32.const 32768))
      (then
        (return (i32.const -1))
      )
    )
    (if (i32.ne (call $unitAt (local.get $p0) (local.get $p1) (i32.const 0)) (i32.const 35))
      (then
        (return (i32.const -1))
      )
    )
    (if (i32.ne (call $unitAt (local.get $p0) (local.get $p1) (i32.const 1)) (i32.const 35))
      (then
        (return (i32.const -1))
      )
    )
    (if (i32.eq (call $unitAt (local.get $p0) (local.get $p1) (i32.const 2)) (i32.const 35))
      (then
        (if (i32.lt_s (local.get $p1) (i32.const 4))
          (then
            (return (i32.const -1))
          )
        )
        (if (i32.eq (call $isSpaceCu (call $unitAt (local.get $p0) (local.get $p1) (i32.const 3))) (i32.const 1))
          (then
            (return (i32.const 1))
          )
        )
        (return (i32.const -1))
      )
    )
    (if (i32.eq (call $isSpaceCu (call $unitAt (local.get $p0) (local.get $p1) (i32.const 2))) (i32.const 1))
      (then
        (return (i32.const 1))
      )
    )
    (i32.const -1)
  )
  (export "headingLineK3" (func $headingLineK3))

  ;; pure flow: unitsEqualAtK3
  (func $unitsEqualAtK3 (param $p0 i32) (param $p1 i32) (param $p2 i32) (param $p3 i32) (param $p4 i32) (param $p5 i32) (result i32)
    (local $i i32)
    (local $bad i32)
    (local $__while_fuel_0 i32)
    (local $ca i32)
    (local $cb i32)
    (local $stop i32)
    ;; Audit #08: clear per-invocation trap-reason register at function entry
    (global.set $__fungi_trap_reason (i32.const 0))
    (if (i32.lt_s (local.get $p1) (i32.const 0))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.gt_s (local.get $p1) (i32.const 32768))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.lt_s (local.get $p3) (i32.const 0))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.gt_s (local.get $p3) (i32.const 32768))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.lt_s (local.get $p2) (i32.const 0))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.gt_s (local.get $p2) (i32.const 32768))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.lt_s (local.get $p4) (i32.const 0))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.gt_s (local.get $p4) (local.get $p3))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.gt_s (call $fungi_checked_add_i32 (local.get $p2) (local.get $p4)) (local.get $p1))
      (then
        (return (i32.const 0))
      )
    )
    (local.set $i (i32.const 0))
    (local.set $bad (i32.const 0))
    (block $while_exit_0
      (loop $while_loop_0
        (br_if $while_exit_0 (i32.ge_s (local.get $i) (local.get $p4)))
        (local.set $__while_fuel_0 (i32.add (local.get $__while_fuel_0) (i32.const 1)))
        (if (i32.gt_u (local.get $__while_fuel_0) (i32.const 100000)) (then unreachable))
        (local.set $ca (call $foldMaybe (call $unitAt (local.get $p0) (local.get $p1) (call $fungi_checked_add_i32 (local.get $p2) (local.get $i))) (local.get $p5)))
        (local.set $cb (call $foldMaybe (call $unitAt (i32.const 65536) (local.get $p3) (local.get $i)) (local.get $p5)))
        (local.set $stop (call $differsBit (local.get $ca) (local.get $cb)))
        (local.set $bad (call $markLatch (local.get $bad) (local.get $stop)))
        (local.set $i (call $advanceOrStop (local.get $i) (local.get $p4) (local.get $stop)))
        (br $while_loop_0)
      )
    )
    (if (i32.eq (local.get $bad) (i32.const 1))
      (then
        (return (i32.const 0))
      )
    )
    (i32.const 1)
  )
  (export "unitsEqualAtK3" (func $unitsEqualAtK3))

  ;; pure flow: indexOfUnits
  (func $indexOfUnits (param $p0 i32) (param $p1 i32) (param $p2 i32) (param $p3 i32) (param $p4 i32) (result i32)
    (local $i i32)
    (local $hit i32)
    (local $last i32)
    (local $__while_fuel_0 i32)
    (local $m i32)
    ;; Audit #08: clear per-invocation trap-reason register at function entry
    (global.set $__fungi_trap_reason (i32.const 0))
    (if (i32.lt_s (local.get $p1) (i32.const 0))
      (then
        (return (i32.const -1))
      )
    )
    (if (i32.gt_s (local.get $p1) (i32.const 32768))
      (then
        (return (i32.const -1))
      )
    )
    (if (i32.le_s (local.get $p2) (i32.const 0))
      (then
        (return (i32.const -1))
      )
    )
    (if (i32.gt_s (local.get $p2) (local.get $p1))
      (then
        (return (i32.const -1))
      )
    )
    (if (i32.lt_s (local.get $p3) (i32.const 0))
      (then
        (return (i32.const -1))
      )
    )
    (if (i32.gt_s (local.get $p3) (local.get $p1))
      (then
        (return (i32.const -1))
      )
    )
    (local.set $i (local.get $p3))
    (local.set $hit (i32.const -1))
    (local.set $last (call $fungi_checked_sub_i32 (local.get $p1) (local.get $p2)))
    (block $while_exit_0
      (loop $while_loop_0
        (br_if $while_exit_0 (i32.gt_s (local.get $i) (local.get $last)))
        (local.set $__while_fuel_0 (i32.add (local.get $__while_fuel_0) (i32.const 1)))
        (if (i32.gt_u (local.get $__while_fuel_0) (i32.const 100000)) (then unreachable))
        (local.set $m (call $unitsEqualAtK3 (local.get $p0) (local.get $p1) (local.get $i) (local.get $p2) (local.get $p2) (local.get $p4)))
        (local.set $hit (call $hitIndex (local.get $hit) (local.get $i) (local.get $m)))
        (local.set $i (call $nextSearchIndex (local.get $i) (local.get $last) (local.get $m)))
        (br $while_loop_0)
      )
    )
    (local.get $hit)
  )
  (export "indexOfUnits" (func $indexOfUnits))

  ;; pure flow: countUnits
  (func $countUnits (param $p0 i32) (param $p1 i32) (param $p2 i32) (param $p3 i32) (result i32)
    (local $i i32)
    (local $count i32)
    (local $last i32)
    (local $__while_fuel_0 i32)
    (local $m i32)
    ;; Audit #08: clear per-invocation trap-reason register at function entry
    (global.set $__fungi_trap_reason (i32.const 0))
    (if (i32.lt_s (local.get $p1) (i32.const 0))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.gt_s (local.get $p1) (i32.const 32768))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.le_s (local.get $p2) (i32.const 0))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.gt_s (local.get $p2) (local.get $p1))
      (then
        (return (i32.const 0))
      )
    )
    (local.set $i (i32.const 0))
    (local.set $count (i32.const 0))
    (local.set $last (call $fungi_checked_sub_i32 (local.get $p1) (local.get $p2)))
    (block $while_exit_0
      (loop $while_loop_0
        (br_if $while_exit_0 (i32.gt_s (local.get $i) (local.get $last)))
        (local.set $__while_fuel_0 (i32.add (local.get $__while_fuel_0) (i32.const 1)))
        (if (i32.gt_u (local.get $__while_fuel_0) (i32.const 100000)) (then unreachable))
        (local.set $m (call $unitsEqualAtK3 (local.get $p0) (local.get $p1) (local.get $i) (local.get $p2) (local.get $p2) (local.get $p3)))
        (local.set $count (call $incCountBounded (local.get $count) (local.get $m)))
        (local.set $i (call $nextCountIndex (local.get $i) (local.get $p2) (local.get $m)))
        (br $while_loop_0)
      )
    )
    (local.get $count)
  )
  (export "countUnits" (func $countUnits))

  ;; pure flow: incCountBounded
  (func $incCountBounded (param $p0 i32) (param $p1 i32) (result i32)
    ;; Audit #08: clear per-invocation trap-reason register at function entry
    (global.set $__fungi_trap_reason (i32.const 0))
    (if (i32.lt_s (local.get $p0) (i32.const 0))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.gt_s (local.get $p0) (i32.const 32768))
      (then
        (return (i32.const 32768))
      )
    )
    (if (i32.eq (local.get $p1) (i32.const 1))
      (then
        (return (call $fungi_checked_add_i32 (local.get $p0) (i32.const 1)))
      )
    )
    (local.get $p0)
  )
  (export "incCountBounded" (func $incCountBounded))

  ;; pure flow: wordBitAt
  (func $wordBitAt (param $p0 i32) (param $p1 i32) (param $p2 i32) (param $p3 i32) (result i32)
    ;; Audit #08: clear per-invocation trap-reason register at function entry
    (global.set $__fungi_trap_reason (i32.const 0))
    (if (i32.eq (local.get $p3) (i32.const 0))
      (then
        (return (i32.const 0))
      )
    )
    (call $isWordCu (call $unitAt (local.get $p0) (local.get $p1) (local.get $p2)))
  )
  (export "wordBitAt" (func $wordBitAt))

  ;; pure flow: wordBoundaryBefore
  (func $wordBoundaryBefore (param $p0 i32) (param $p1 i32) (param $p2 i32) (result i32)
    (local $prev i32)
    (local $cur i32)
    ;; Audit #08: clear per-invocation trap-reason register at function entry
    (global.set $__fungi_trap_reason (i32.const 0))
    (if (i32.lt_s (local.get $p2) (i32.const 0))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.gt_s (local.get $p2) (i32.const 32768))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.lt_s (local.get $p1) (i32.const 0))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.gt_s (local.get $p1) (i32.const 32768))
      (then
        (return (i32.const 0))
      )
    )
    (local.set $prev (call $wordBitAt (local.get $p0) (local.get $p1) (call $fungi_checked_sub_i32 (local.get $p2) (i32.const 1)) (i32.gt_s (local.get $p2) (i32.const 0))))
    (local.set $cur (call $wordBitAt (local.get $p0) (local.get $p1) (local.get $p2) (i32.lt_s (local.get $p2) (local.get $p1))))
    (if (i32.ne (local.get $prev) (local.get $cur))
      (then
        (return (i32.const 1))
      )
    )
    (i32.const 0)
  )
  (export "wordBoundaryBefore" (func $wordBoundaryBefore))

  ;; pure flow: wordBoundedAt
  (func $wordBoundedAt (param $p0 i32) (param $p1 i32) (param $p2 i32) (param $p3 i32) (result i32)
    ;; Audit #08: clear per-invocation trap-reason register at function entry
    (global.set $__fungi_trap_reason (i32.const 0))
    (if (i32.lt_s (local.get $p2) (i32.const 0))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.gt_s (local.get $p2) (i32.const 32768))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.le_s (local.get $p3) (i32.const 0))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.gt_s (local.get $p3) (i32.const 32768))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.eq (call $unitsEqualAtK3 (local.get $p0) (local.get $p1) (local.get $p2) (local.get $p3) (local.get $p3) (i32.const 0)) (i32.const 0))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.eq (call $wordBoundaryBefore (local.get $p0) (local.get $p1) (local.get $p2)) (i32.const 0))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.eq (call $wordBoundaryBefore (local.get $p0) (local.get $p1) (call $fungi_checked_add_i32 (local.get $p2) (local.get $p3))) (i32.const 0))
      (then
        (return (i32.const 0))
      )
    )
    (i32.const 1)
  )
  (export "wordBoundedAt" (func $wordBoundedAt))

  ;; pure flow: countWordBoundedUnits
  (func $countWordBoundedUnits (param $p0 i32) (param $p1 i32) (param $p2 i32) (result i32)
    (local $i i32)
    (local $count i32)
    (local $last i32)
    (local $__while_fuel_0 i32)
    (local $m i32)
    ;; Audit #08: clear per-invocation trap-reason register at function entry
    (global.set $__fungi_trap_reason (i32.const 0))
    (if (i32.lt_s (local.get $p1) (i32.const 0))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.gt_s (local.get $p1) (i32.const 32768))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.le_s (local.get $p2) (i32.const 0))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.gt_s (local.get $p2) (local.get $p1))
      (then
        (return (i32.const 0))
      )
    )
    (local.set $i (i32.const 0))
    (local.set $count (i32.const 0))
    (local.set $last (call $fungi_checked_sub_i32 (local.get $p1) (local.get $p2)))
    (block $while_exit_0
      (loop $while_loop_0
        (br_if $while_exit_0 (i32.gt_s (local.get $i) (local.get $last)))
        (local.set $__while_fuel_0 (i32.add (local.get $__while_fuel_0) (i32.const 1)))
        (if (i32.gt_u (local.get $__while_fuel_0) (i32.const 100000)) (then unreachable))
        (local.set $m (call $wordBoundedAt (local.get $p0) (local.get $p1) (local.get $i) (local.get $p2)))
        (local.set $count (call $incCountBounded (local.get $count) (local.get $m)))
        (local.set $i (call $nextCountIndex (local.get $i) (local.get $p2) (local.get $m)))
        (br $while_loop_0)
      )
    )
    (local.get $count)
  )
  (export "countWordBoundedUnits" (func $countWordBoundedUnits))

  ;; pure flow: headingTextStart
  (func $headingTextStart (param $p0 i32) (param $p1 i32) (result i32)
    ;; Audit #08: clear per-invocation trap-reason register at function entry
    (global.set $__fungi_trap_reason (i32.const 0))
    (if (i32.eq (call $unitAt (local.get $p0) (local.get $p1) (i32.const 2)) (i32.const 35))
      (then
        (return (i32.const 3))
      )
    )
    (i32.const 2)
  )
  (export "headingTextStart" (func $headingTextStart))

  ;; pure flow: advanceWhile
  (func $advanceWhile (param $p0 i32) (param $p1 i32) (result i32)
    ;; Audit #08: clear per-invocation trap-reason register at function entry
    (global.set $__fungi_trap_reason (i32.const 0))
    (if (i32.lt_s (local.get $p0) (i32.const 0))
      (then
        (return (i32.const 32769))
      )
    )
    (if (i32.gt_s (local.get $p0) (i32.const 32768))
      (then
        (return (i32.const 32769))
      )
    )
    (if (i32.eq (local.get $p1) (i32.const 1))
      (then
        (return (call $fungi_checked_add_i32 (local.get $p0) (i32.const 1)))
      )
    )
    (i32.const 32769)
  )
  (export "advanceWhile" (func $advanceWhile))

  ;; pure flow: skipSpaces
  (func $skipSpaces (param $p0 i32) (param $p1 i32) (param $p2 i32) (result i32)
    (local $i i32)
    (local $out i32)
    (local $__while_fuel_0 i32)
    (local $s i32)
    ;; Audit #08: clear per-invocation trap-reason register at function entry
    (global.set $__fungi_trap_reason (i32.const 0))
    (if (i32.lt_s (local.get $p1) (i32.const 0))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.gt_s (local.get $p1) (i32.const 32768))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.lt_s (local.get $p2) (i32.const 0))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.gt_s (local.get $p2) (local.get $p1))
      (then
        (return (local.get $p1))
      )
    )
    (local.set $i (local.get $p2))
    (local.set $out (local.get $p1))
    (block $while_exit_0
      (loop $while_loop_0
        (br_if $while_exit_0 (i32.ge_s (local.get $i) (local.get $p1)))
        (local.set $__while_fuel_0 (i32.add (local.get $__while_fuel_0) (i32.const 1)))
        (if (i32.gt_u (local.get $__while_fuel_0) (i32.const 100000)) (then unreachable))
        (local.set $s (call $isSpaceCu (call $unitAt (local.get $p0) (local.get $p1) (local.get $i))))
        (local.set $out (call $hitIndex (local.get $out) (local.get $i) (call $stopWhenBadClass (local.get $s))))
        (local.set $i (call $advanceWhile (local.get $i) (local.get $s)))
        (br $while_loop_0)
      )
    )
    (local.get $out)
  )
  (export "skipSpaces" (func $skipSpaces))

  ;; pure flow: sectionHeadingK3
  (func $sectionHeadingK3 (param $p0 i32) (param $p1 i32) (param $p2 i32) (result i32)
    (local $start i32)
    (local $textStart i32)
    ;; Audit #08: clear per-invocation trap-reason register at function entry
    (global.set $__fungi_trap_reason (i32.const 0))
    (if (i32.lt_s (local.get $p1) (i32.const 3))
      (then
        (return (i32.const -1))
      )
    )
    (if (i32.gt_s (local.get $p1) (i32.const 32768))
      (then
        (return (i32.const -1))
      )
    )
    (if (i32.lt_s (local.get $p2) (i32.const 0))
      (then
        (return (i32.const -1))
      )
    )
    (if (i32.gt_s (local.get $p2) (i32.const 32768))
      (then
        (return (i32.const -1))
      )
    )
    (if (i32.ne (call $unitAt (local.get $p0) (local.get $p1) (i32.const 0)) (i32.const 35))
      (then
        (return (i32.const -1))
      )
    )
    (if (i32.ne (call $unitAt (local.get $p0) (local.get $p1) (i32.const 1)) (i32.const 35))
      (then
        (return (i32.const -1))
      )
    )
    (local.set $start (call $headingTextStart (local.get $p0) (local.get $p1)))
    (if (i32.eq (call $isSpaceCu (call $unitAt (local.get $p0) (local.get $p1) (local.get $start))) (i32.const 0))
      (then
        (return (i32.const -1))
      )
    )
    (local.set $textStart (call $skipSpaces (local.get $p0) (local.get $p1) (local.get $start)))
    (if (i32.lt_s (local.get $textStart) (i32.const 0))
      (then
        (return (i32.const -1))
      )
    )
    (if (i32.gt_s (local.get $textStart) (i32.const 32768))
      (then
        (return (i32.const -1))
      )
    )
    (if (i32.eq (call $unitsEqualAtK3 (local.get $p0) (local.get $p1) (local.get $textStart) (local.get $p2) (local.get $p2) (i32.const 0)) (i32.const 0))
      (then
        (return (i32.const -1))
      )
    )
    (if (i32.eq (call $wordBoundaryBefore (local.get $p0) (local.get $p1) (call $fungi_checked_add_i32 (local.get $textStart) (local.get $p2))) (i32.const 0))
      (then
        (return (i32.const -1))
      )
    )
    (i32.const 1)
  )
  (export "sectionHeadingK3" (func $sectionHeadingK3))

  ;; pure flow: rustEnd
  (func $rustEnd (param $p0 i32) (param $p1 i32) (param $p2 i32) (result i32)
    ;; Audit #08: clear per-invocation trap-reason register at function entry
    (global.set $__fungi_trap_reason (i32.const 0))
    (if (i32.lt_s (local.get $p2) (i32.const 0))
      (then
        (return (i32.const -1))
      )
    )
    (if (i32.gt_s (local.get $p2) (i32.const 32768))
      (then
        (return (i32.const -1))
      )
    )
    (if (i32.eq (call $literalEq (local.get $p0) (local.get $p1) (local.get $p2) (i32.const 2) (i32.const 115)) (i32.const 0))
      (then
        (return (i32.const -1))
      )
    )
    (if (i32.eq (call $literalEq (local.get $p0) (local.get $p1) (local.get $p2) (i32.const 3) (i32.const 116)) (i32.const 0))
      (then
        (return (i32.const -1))
      )
    )
    (call $fungi_checked_add_i32 (local.get $p2) (i32.const 4))
  )
  (export "rustEnd" (func $rustEnd))

  ;; pure flow: nodeEnd
  (func $nodeEnd (param $p0 i32) (param $p1 i32) (param $p2 i32) (result i32)
    ;; Audit #08: clear per-invocation trap-reason register at function entry
    (global.set $__fungi_trap_reason (i32.const 0))
    (if (i32.lt_s (local.get $p2) (i32.const 0))
      (then
        (return (i32.const -1))
      )
    )
    (if (i32.gt_s (local.get $p2) (i32.const 32768))
      (then
        (return (i32.const -1))
      )
    )
    (if (i32.eq (call $literalEq (local.get $p0) (local.get $p1) (local.get $p2) (i32.const 1) (i32.const 111)) (i32.const 0))
      (then
        (return (i32.const -1))
      )
    )
    (if (i32.eq (call $literalEq (local.get $p0) (local.get $p1) (local.get $p2) (i32.const 2) (i32.const 100)) (i32.const 0))
      (then
        (return (i32.const -1))
      )
    )
    (if (i32.eq (call $literalEq (local.get $p0) (local.get $p1) (local.get $p2) (i32.const 3) (i32.const 101)) (i32.const 0))
      (then
        (return (i32.const -1))
      )
    )
    (if (i32.eq (call $literalEq (local.get $p0) (local.get $p1) (local.get $p2) (i32.const 4) (i32.const 46)) (i32.const 0))
      (then
        (return (i32.const -1))
      )
    )
    (if (i32.eq (call $literalEq (local.get $p0) (local.get $p1) (local.get $p2) (i32.const 5) (i32.const 106)) (i32.const 0))
      (then
        (return (i32.const -1))
      )
    )
    (if (i32.eq (call $literalEq (local.get $p0) (local.get $p1) (local.get $p2) (i32.const 6) (i32.const 115)) (i32.const 0))
      (then
        (return (i32.const -1))
      )
    )
    (call $fungi_checked_add_i32 (local.get $p2) (i32.const 7))
  )
  (export "nodeEnd" (func $nodeEnd))

  ;; pure flow: pythonEnd
  (func $pythonEnd (param $p0 i32) (param $p1 i32) (param $p2 i32) (result i32)
    ;; Audit #08: clear per-invocation trap-reason register at function entry
    (global.set $__fungi_trap_reason (i32.const 0))
    (if (i32.lt_s (local.get $p2) (i32.const 0))
      (then
        (return (i32.const -1))
      )
    )
    (if (i32.gt_s (local.get $p2) (i32.const 32768))
      (then
        (return (i32.const -1))
      )
    )
    (if (i32.eq (call $literalEq (local.get $p0) (local.get $p1) (local.get $p2) (i32.const 1) (i32.const 121)) (i32.const 0))
      (then
        (return (i32.const -1))
      )
    )
    (if (i32.eq (call $literalEq (local.get $p0) (local.get $p1) (local.get $p2) (i32.const 2) (i32.const 116)) (i32.const 0))
      (then
        (return (i32.const -1))
      )
    )
    (if (i32.eq (call $literalEq (local.get $p0) (local.get $p1) (local.get $p2) (i32.const 3) (i32.const 104)) (i32.const 0))
      (then
        (return (i32.const -1))
      )
    )
    (if (i32.eq (call $literalEq (local.get $p0) (local.get $p1) (local.get $p2) (i32.const 4) (i32.const 111)) (i32.const 0))
      (then
        (return (i32.const -1))
      )
    )
    (if (i32.eq (call $literalEq (local.get $p0) (local.get $p1) (local.get $p2) (i32.const 5) (i32.const 110)) (i32.const 0))
      (then
        (return (i32.const -1))
      )
    )
    (call $fungi_checked_add_i32 (local.get $p2) (i32.const 6))
  )
  (export "pythonEnd" (func $pythonEnd))

  ;; pure flow: cppEnd
  (func $cppEnd (param $p0 i32) (param $p1 i32) (param $p2 i32) (result i32)
    ;; Audit #08: clear per-invocation trap-reason register at function entry
    (global.set $__fungi_trap_reason (i32.const 0))
    (if (i32.lt_s (local.get $p2) (i32.const 0))
      (then
        (return (i32.const -1))
      )
    )
    (if (i32.gt_s (local.get $p2) (i32.const 32768))
      (then
        (return (i32.const -1))
      )
    )
    (if (i32.eq (call $literalEq (local.get $p0) (local.get $p1) (local.get $p2) (i32.const 1) (i32.const 43)) (i32.const 0))
      (then
        (return (i32.const -1))
      )
    )
    (if (i32.eq (call $literalEq (local.get $p0) (local.get $p1) (local.get $p2) (i32.const 2) (i32.const 43)) (i32.const 0))
      (then
        (return (i32.const -1))
      )
    )
    (call $fungi_checked_add_i32 (local.get $p2) (i32.const 3))
  )
  (export "cppEnd" (func $cppEnd))

  ;; pure flow: avxDigitEnd
  (func $avxDigitEnd (param $p0 i32) (param $p1 i32) (param $p2 i32) (result i32)
    ;; Audit #08: clear per-invocation trap-reason register at function entry
    (global.set $__fungi_trap_reason (i32.const 0))
    (if (i32.lt_s (local.get $p2) (i32.const 0))
      (then
        (return (i32.const -1))
      )
    )
    (if (i32.gt_s (local.get $p2) (i32.const 32768))
      (then
        (return (i32.const -1))
      )
    )
    (if (i32.eq (call $isDigitCu (call $unitAt (local.get $p0) (local.get $p1) (local.get $p2))) (i32.const 1))
      (then
        (return (call $fungi_checked_add_i32 (local.get $p2) (i32.const 1)))
      )
    )
    (i32.const -1)
  )
  (export "avxDigitEnd" (func $avxDigitEnd))

  ;; pure flow: avxEnd
  (func $avxEnd (param $p0 i32) (param $p1 i32) (param $p2 i32) (result i32)
    ;; Audit #08: clear per-invocation trap-reason register at function entry
    (global.set $__fungi_trap_reason (i32.const 0))
    (if (i32.lt_s (local.get $p2) (i32.const 0))
      (then
        (return (i32.const -1))
      )
    )
    (if (i32.gt_s (local.get $p2) (i32.const 32768))
      (then
        (return (i32.const -1))
      )
    )
    (if (i32.eq (call $literalEq (local.get $p0) (local.get $p1) (local.get $p2) (i32.const 1) (i32.const 86)) (i32.const 0))
      (then
        (return (i32.const -1))
      )
    )
    (if (i32.eq (call $literalEq (local.get $p0) (local.get $p1) (local.get $p2) (i32.const 2) (i32.const 88)) (i32.const 0))
      (then
        (return (i32.const -1))
      )
    )
    (if (i32.eq (call $literalEq (local.get $p0) (local.get $p1) (local.get $p2) (i32.const 3) (i32.const 45)) (i32.const 1))
      (then
        (return (call $avxDigitEnd (local.get $p0) (local.get $p1) (call $fungi_checked_add_i32 (local.get $p2) (i32.const 4))))
      )
    )
    (call $avxDigitEnd (local.get $p0) (local.get $p1) (call $fungi_checked_add_i32 (local.get $p2) (i32.const 3)))
  )
  (export "avxEnd" (func $avxEnd))

  ;; pure flow: nativeColumnEnd
  (func $nativeColumnEnd (param $p0 i32) (param $p1 i32) (param $p2 i32) (result i32)
    ;; Audit #08: clear per-invocation trap-reason register at function entry
    (global.set $__fungi_trap_reason (i32.const 0))
    (if (i32.eq (call $literalEq (local.get $p0) (local.get $p1) (local.get $p2) (i32.const 0) (i32.const 82)) (i32.const 1))
      (then
        (if (i32.eq (call $literalEq (local.get $p0) (local.get $p1) (local.get $p2) (i32.const 1) (i32.const 117)) (i32.const 1))
          (then
            (return (call $rustEnd (local.get $p0) (local.get $p1) (local.get $p2)))
          )
        )
        (return (i32.const -1))
      )
    )
    (if (i32.eq (call $literalEq (local.get $p0) (local.get $p1) (local.get $p2) (i32.const 0) (i32.const 78)) (i32.const 1))
      (then
        (return (call $nodeEnd (local.get $p0) (local.get $p1) (local.get $p2)))
      )
    )
    (if (i32.eq (call $literalEq (local.get $p0) (local.get $p1) (local.get $p2) (i32.const 0) (i32.const 80)) (i32.const 1))
      (then
        (return (call $pythonEnd (local.get $p0) (local.get $p1) (local.get $p2)))
      )
    )
    (if (i32.eq (call $literalEq (local.get $p0) (local.get $p1) (local.get $p2) (i32.const 0) (i32.const 67)) (i32.const 1))
      (then
        (return (call $cppEnd (local.get $p0) (local.get $p1) (local.get $p2)))
      )
    )
    (if (i32.eq (call $literalEq (local.get $p0) (local.get $p1) (local.get $p2) (i32.const 0) (i32.const 65)) (i32.const 1))
      (then
        (return (call $avxEnd (local.get $p0) (local.get $p1) (local.get $p2)))
      )
    )
    (i32.const -1)
  )
  (export "nativeColumnEnd" (func $nativeColumnEnd))

  ;; pure flow: nativeColumnAt
  (func $nativeColumnAt (param $p0 i32) (param $p1 i32) (param $p2 i32) (result i32)
    (local $e i32)
    ;; Audit #08: clear per-invocation trap-reason register at function entry
    (global.set $__fungi_trap_reason (i32.const 0))
    (if (i32.eq (call $wordBoundaryBefore (local.get $p0) (local.get $p1) (local.get $p2)) (i32.const 0))
      (then
        (return (i32.const 0))
      )
    )
    (local.set $e (call $nativeColumnEnd (local.get $p0) (local.get $p1) (local.get $p2)))
    (if (i32.lt_s (local.get $e) (i32.const 0))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.eq (call $wordBoundaryBefore (local.get $p0) (local.get $p1) (local.get $e)) (i32.const 0))
      (then
        (return (i32.const 0))
      )
    )
    (i32.const 1)
  )
  (export "nativeColumnAt" (func $nativeColumnAt))

  ;; pure flow: nativeColumnHeaderK3
  (func $nativeColumnHeaderK3 (param $p0 i32) (param $p1 i32) (result i32)
    (local $i i32)
    (local $found i32)
    (local $__while_fuel_0 i32)
    (local $m i32)
    ;; Audit #08: clear per-invocation trap-reason register at function entry
    (global.set $__fungi_trap_reason (i32.const 0))
    (if (i32.lt_s (local.get $p1) (i32.const 0))
      (then
        (return (i32.const -1))
      )
    )
    (if (i32.gt_s (local.get $p1) (i32.const 32768))
      (then
        (return (i32.const -1))
      )
    )
    (local.set $i (i32.const 0))
    (local.set $found (i32.const 0))
    (block $while_exit_0
      (loop $while_loop_0
        (br_if $while_exit_0 (i32.ge_s (local.get $i) (local.get $p1)))
        (local.set $__while_fuel_0 (i32.add (local.get $__while_fuel_0) (i32.const 1)))
        (if (i32.gt_u (local.get $__while_fuel_0) (i32.const 100000)) (then unreachable))
        (local.set $m (call $nativeColumnAt (local.get $p0) (local.get $p1) (local.get $i)))
        (local.set $found (call $markLatch (local.get $found) (local.get $m)))
        (local.set $i (call $nextSearchIndex (local.get $i) (local.get $p1) (local.get $m)))
        (br $while_loop_0)
      )
    )
    (if (i32.eq (local.get $found) (i32.const 1))
      (then
        (return (i32.const 1))
      )
    )
    (i32.const -1)
  )
  (export "nativeColumnHeaderK3" (func $nativeColumnHeaderK3))

  ;; pure flow: bSlashOpAt
  (func $bSlashOpAt (param $p0 i32) (param $p1 i32) (param $p2 i32) (result i32)
    ;; Audit #08: clear per-invocation trap-reason register at function entry
    (global.set $__fungi_trap_reason (i32.const 0))
    (if (i32.lt_s (local.get $p2) (i32.const 0))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.gt_s (local.get $p2) (i32.const 32768))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $lowerAscii (call $unitAt (local.get $p0) (local.get $p1) (local.get $p2))) (i32.const 98))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $unitAt (local.get $p0) (local.get $p1) (call $fungi_checked_add_i32 (local.get $p2) (i32.const 1))) (i32.const 47))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $lowerAscii (call $unitAt (local.get $p0) (local.get $p1) (call $fungi_checked_add_i32 (local.get $p2) (i32.const 2)))) (i32.const 111))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $lowerAscii (call $unitAt (local.get $p0) (local.get $p1) (call $fungi_checked_add_i32 (local.get $p2) (i32.const 3)))) (i32.const 112))
      (then
        (return (i32.const 0))
      )
    )
    (i32.const 1)
  )
  (export "bSlashOpAt" (func $bSlashOpAt))

  ;; pure flow: skipOptionalS
  (func $skipOptionalS (param $p0 i32) (param $p1 i32) (param $p2 i32) (result i32)
    ;; Audit #08: clear per-invocation trap-reason register at function entry
    (global.set $__fungi_trap_reason (i32.const 0))
    (if (i32.lt_s (local.get $p2) (i32.const 0))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.gt_s (local.get $p2) (i32.const 32768))
      (then
        (return (i32.const 32768))
      )
    )
    (if (i32.eq (call $lowerAscii (call $unitAt (local.get $p0) (local.get $p1) (local.get $p2))) (i32.const 115))
      (then
        (return (call $fungi_checked_add_i32 (local.get $p2) (i32.const 1)))
      )
    )
    (local.get $p2)
  )
  (export "skipOptionalS" (func $skipOptionalS))

  ;; pure flow: bytesFormAt
  (func $bytesFormAt (param $p0 i32) (param $p1 i32) (param $p2 i32) (result i32)
    (local $afterByte i32)
    (local $slash i32)
    (local $afterSlash i32)
    ;; Audit #08: clear per-invocation trap-reason register at function entry
    (global.set $__fungi_trap_reason (i32.const 0))
    (if (i32.lt_s (local.get $p2) (i32.const 0))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.gt_s (local.get $p2) (i32.const 32768))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $lowerAscii (call $unitAt (local.get $p0) (local.get $p1) (local.get $p2))) (i32.const 98))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $lowerAscii (call $unitAt (local.get $p0) (local.get $p1) (call $fungi_checked_add_i32 (local.get $p2) (i32.const 1)))) (i32.const 121))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $lowerAscii (call $unitAt (local.get $p0) (local.get $p1) (call $fungi_checked_add_i32 (local.get $p2) (i32.const 2)))) (i32.const 116))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $lowerAscii (call $unitAt (local.get $p0) (local.get $p1) (call $fungi_checked_add_i32 (local.get $p2) (i32.const 3)))) (i32.const 101))
      (then
        (return (i32.const 0))
      )
    )
    (local.set $afterByte (call $skipOptionalS (local.get $p0) (local.get $p1) (call $fungi_checked_add_i32 (local.get $p2) (i32.const 4))))
    (local.set $slash (call $skipSpaces (local.get $p0) (local.get $p1) (local.get $afterByte)))
    (if (i32.lt_s (local.get $slash) (i32.const 0))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.gt_s (local.get $slash) (i32.const 32768))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $unitAt (local.get $p0) (local.get $p1) (local.get $slash)) (i32.const 47))
      (then
        (return (i32.const 0))
      )
    )
    (local.set $afterSlash (call $skipSpaces (local.get $p0) (local.get $p1) (call $fungi_checked_add_i32 (local.get $slash) (i32.const 1))))
    (if (i32.lt_s (local.get $afterSlash) (i32.const 0))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.gt_s (local.get $afterSlash) (i32.const 32768))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $lowerAscii (call $unitAt (local.get $p0) (local.get $p1) (local.get $afterSlash))) (i32.const 111))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $lowerAscii (call $unitAt (local.get $p0) (local.get $p1) (call $fungi_checked_add_i32 (local.get $afterSlash) (i32.const 1)))) (i32.const 112))
      (then
        (return (i32.const 0))
      )
    )
    (i32.const 1)
  )
  (export "bytesFormAt" (func $bytesFormAt))

  ;; pure flow: bytesPerOpAt
  (func $bytesPerOpAt (param $p0 i32) (param $p1 i32) (param $p2 i32) (result i32)
    ;; Audit #08: clear per-invocation trap-reason register at function entry
    (global.set $__fungi_trap_reason (i32.const 0))
    (if (i32.eq (call $bytesFormAt (local.get $p0) (local.get $p1) (local.get $p2)) (i32.const 1))
      (then
        (return (i32.const 1))
      )
    )
    (if (i32.eq (call $bSlashOpAt (local.get $p0) (local.get $p1) (local.get $p2)) (i32.const 1))
      (then
        (return (i32.const 1))
      )
    )
    (i32.const 0)
  )
  (export "bytesPerOpAt" (func $bytesPerOpAt))

  ;; pure flow: bytesPerOpK3
  (func $bytesPerOpK3 (param $p0 i32) (param $p1 i32) (result i32)
    (local $i i32)
    (local $found i32)
    (local $__while_fuel_0 i32)
    (local $m i32)
    ;; Audit #08: clear per-invocation trap-reason register at function entry
    (global.set $__fungi_trap_reason (i32.const 0))
    (if (i32.lt_s (local.get $p1) (i32.const 0))
      (then
        (return (i32.const -1))
      )
    )
    (if (i32.gt_s (local.get $p1) (i32.const 32768))
      (then
        (return (i32.const -1))
      )
    )
    (local.set $i (i32.const 0))
    (local.set $found (i32.const 0))
    (block $while_exit_0
      (loop $while_loop_0
        (br_if $while_exit_0 (i32.ge_s (local.get $i) (local.get $p1)))
        (local.set $__while_fuel_0 (i32.add (local.get $__while_fuel_0) (i32.const 1)))
        (if (i32.gt_u (local.get $__while_fuel_0) (i32.const 100000)) (then unreachable))
        (local.set $m (call $bytesPerOpAt (local.get $p0) (local.get $p1) (local.get $i)))
        (local.set $found (call $markLatch (local.get $found) (local.get $m)))
        (local.set $i (call $nextSearchIndex (local.get $i) (local.get $p1) (local.get $m)))
        (br $while_loop_0)
      )
    )
    (if (i32.eq (local.get $found) (i32.const 1))
      (then
        (return (i32.const 1))
      )
    )
    (i32.const -1)
  )
  (export "bytesPerOpK3" (func $bytesPerOpK3))

  ;; pure flow: extDotAt
  (func $extDotAt (param $p0 i32) (param $p1 i32) (param $p2 i32) (result i32)
    ;; Audit #08: clear per-invocation trap-reason register at function entry
    (global.set $__fungi_trap_reason (i32.const 0))
    (if (i32.lt_s (local.get $p2) (i32.const 0))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.eq (call $unitAt (local.get $p0) (local.get $p1) (local.get $p2)) (i32.const 46))
      (then
        (return (i32.const 1))
      )
    )
    (i32.const 0)
  )
  (export "extDotAt" (func $extDotAt))

  ;; pure flow: extOne
  (func $extOne (param $p0 i32) (param $p1 i32) (param $p2 i32) (result i32)
    ;; Audit #08: clear per-invocation trap-reason register at function entry
    (global.set $__fungi_trap_reason (i32.const 0))
    (if (i32.eq (call $lc (local.get $p0) (local.get $p1) (local.get $p2)) (i32.const 99))
      (then
        (return (i32.const 1))
      )
    )
    (i32.const -1)
  )
  (export "extOne" (func $extOne))

  ;; pure flow: extTwo
  (func $extTwo (param $p0 i32) (param $p1 i32) (param $p2 i32) (result i32)
    (local $a i32)
    (local $c i32)
    ;; Audit #08: clear per-invocation trap-reason register at function entry
    (global.set $__fungi_trap_reason (i32.const 0))
    (if (i32.lt_s (local.get $p2) (i32.const 0))
      (then
        (return (i32.const -1))
      )
    )
    (if (i32.gt_s (local.get $p2) (i32.const 32768))
      (then
        (return (i32.const -1))
      )
    )
    (local.set $a (call $lc (local.get $p0) (local.get $p1) (local.get $p2)))
    (local.set $c (call $lc (local.get $p0) (local.get $p1) (call $fungi_checked_add_i32 (local.get $p2) (i32.const 1))))
    (if (if (result i32) (i32.eq (local.get $a) (i32.const 103)) (then (i32.eq (local.get $c) (i32.const 111))) (else (i32.const 0)))
      (then
        (return (i32.const 1))
      )
    )
    (if (if (result i32) (i32.eq (local.get $a) (i32.const 106)) (then (i32.eq (local.get $c) (i32.const 115))) (else (i32.const 0)))
      (then
        (return (i32.const 1))
      )
    )
    (if (if (result i32) (i32.eq (local.get $a) (i32.const 112)) (then (i32.eq (local.get $c) (i32.const 121))) (else (i32.const 0)))
      (then
        (return (i32.const 1))
      )
    )
    (if (if (result i32) (i32.eq (local.get $a) (i32.const 114)) (then (i32.eq (local.get $c) (i32.const 115))) (else (i32.const 0)))
      (then
        (return (i32.const 1))
      )
    )
    (if (if (result i32) (i32.eq (local.get $a) (i32.const 116)) (then (i32.eq (local.get $c) (i32.const 115))) (else (i32.const 0)))
      (then
        (return (i32.const 1))
      )
    )
    (i32.const -1)
  )
  (export "extTwo" (func $extTwo))

  ;; pure flow: extThree
  (func $extThree (param $p0 i32) (param $p1 i32) (param $p2 i32) (result i32)
    (local $a i32)
    (local $c i32)
    (local $d i32)
    ;; Audit #08: clear per-invocation trap-reason register at function entry
    (global.set $__fungi_trap_reason (i32.const 0))
    (if (i32.lt_s (local.get $p2) (i32.const 0))
      (then
        (return (i32.const -1))
      )
    )
    (if (i32.gt_s (local.get $p2) (i32.const 32768))
      (then
        (return (i32.const -1))
      )
    )
    (local.set $a (call $lc (local.get $p0) (local.get $p1) (local.get $p2)))
    (local.set $c (call $lc (local.get $p0) (local.get $p1) (call $fungi_checked_add_i32 (local.get $p2) (i32.const 1))))
    (local.set $d (call $lc (local.get $p0) (local.get $p1) (call $fungi_checked_add_i32 (local.get $p2) (i32.const 2))))
    (if (if (result i32) (if (result i32) (i32.eq (local.get $a) (i32.const 99)) (then (i32.eq (local.get $c) (i32.const 112))) (else (i32.const 0))) (then (i32.eq (local.get $d) (i32.const 112))) (else (i32.const 0)))
      (then
        (return (i32.const 1))
      )
    )
    (if (if (result i32) (if (result i32) (i32.eq (local.get $a) (i32.const 109)) (then (i32.eq (local.get $c) (i32.const 106))) (else (i32.const 0))) (then (i32.eq (local.get $d) (i32.const 115))) (else (i32.const 0)))
      (then
        (return (i32.const 1))
      )
    )
    (if (if (result i32) (if (result i32) (i32.eq (local.get $a) (i32.const 119)) (then (i32.eq (local.get $c) (i32.const 97))) (else (i32.const 0))) (then (i32.eq (local.get $d) (i32.const 116))) (else (i32.const 0)))
      (then
        (return (i32.const 1))
      )
    )
    (i32.const -1)
  )
  (export "extThree" (func $extThree))

  ;; pure flow: extFive
  (func $extFive (param $p0 i32) (param $p1 i32) (param $p2 i32) (result i32)
    ;; Audit #08: clear per-invocation trap-reason register at function entry
    (global.set $__fungi_trap_reason (i32.const 0))
    (if (i32.lt_s (local.get $p2) (i32.const 0))
      (then
        (return (i32.const -1))
      )
    )
    (if (i32.gt_s (local.get $p2) (i32.const 32768))
      (then
        (return (i32.const -1))
      )
    )
    (if (i32.ne (call $lc (local.get $p0) (local.get $p1) (local.get $p2)) (i32.const 102))
      (then
        (return (i32.const -1))
      )
    )
    (if (i32.ne (call $lc (local.get $p0) (local.get $p1) (call $fungi_checked_add_i32 (local.get $p2) (i32.const 1))) (i32.const 117))
      (then
        (return (i32.const -1))
      )
    )
    (if (i32.ne (call $lc (local.get $p0) (local.get $p1) (call $fungi_checked_add_i32 (local.get $p2) (i32.const 2))) (i32.const 110))
      (then
        (return (i32.const -1))
      )
    )
    (if (i32.ne (call $lc (local.get $p0) (local.get $p1) (call $fungi_checked_add_i32 (local.get $p2) (i32.const 3))) (i32.const 103))
      (then
        (return (i32.const -1))
      )
    )
    (if (i32.ne (call $lc (local.get $p0) (local.get $p1) (call $fungi_checked_add_i32 (local.get $p2) (i32.const 4))) (i32.const 105))
      (then
        (return (i32.const -1))
      )
    )
    (i32.const 1)
  )
  (export "extFive" (func $extFive))

  ;; pure flow: sourceExtensionK3
  (func $sourceExtensionK3 (param $p0 i32) (param $p1 i32) (result i32)
    ;; Audit #08: clear per-invocation trap-reason register at function entry
    (global.set $__fungi_trap_reason (i32.const 0))
    (if (i32.lt_s (local.get $p1) (i32.const 2))
      (then
        (return (i32.const -1))
      )
    )
    (if (i32.gt_s (local.get $p1) (i32.const 32768))
      (then
        (return (i32.const -1))
      )
    )
    (if (i32.eq (call $extDotAt (local.get $p0) (local.get $p1) (call $fungi_checked_sub_i32 (local.get $p1) (i32.const 2))) (i32.const 1))
      (then
        (return (call $extOne (local.get $p0) (local.get $p1) (call $fungi_checked_sub_i32 (local.get $p1) (i32.const 1))))
      )
    )
    (if (i32.lt_s (local.get $p1) (i32.const 3))
      (then
        (return (i32.const -1))
      )
    )
    (if (i32.eq (call $extDotAt (local.get $p0) (local.get $p1) (call $fungi_checked_sub_i32 (local.get $p1) (i32.const 3))) (i32.const 1))
      (then
        (return (call $extTwo (local.get $p0) (local.get $p1) (call $fungi_checked_sub_i32 (local.get $p1) (i32.const 2))))
      )
    )
    (if (i32.lt_s (local.get $p1) (i32.const 4))
      (then
        (return (i32.const -1))
      )
    )
    (if (i32.eq (call $extDotAt (local.get $p0) (local.get $p1) (call $fungi_checked_sub_i32 (local.get $p1) (i32.const 4))) (i32.const 1))
      (then
        (return (call $extThree (local.get $p0) (local.get $p1) (call $fungi_checked_sub_i32 (local.get $p1) (i32.const 3))))
      )
    )
    (if (i32.lt_s (local.get $p1) (i32.const 6))
      (then
        (return (i32.const -1))
      )
    )
    (if (i32.eq (call $extDotAt (local.get $p0) (local.get $p1) (call $fungi_checked_sub_i32 (local.get $p1) (i32.const 6))) (i32.const 1))
      (then
        (return (call $extFive (local.get $p0) (local.get $p1) (call $fungi_checked_sub_i32 (local.get $p1) (i32.const 5))))
      )
    )
    (i32.const -1)
  )
  (export "sourceExtensionK3" (func $sourceExtensionK3))

  ;; pure flow: indexOfUnit
  (func $indexOfUnit (param $p0 i32) (param $p1 i32) (param $p2 i32) (param $p3 i32) (result i32)
    (local $i i32)
    (local $hit i32)
    (local $__while_fuel_0 i32)
    (local $m i32)
    ;; Audit #08: clear per-invocation trap-reason register at function entry
    (global.set $__fungi_trap_reason (i32.const 0))
    (if (i32.lt_s (local.get $p1) (i32.const 0))
      (then
        (return (i32.const -1))
      )
    )
    (if (i32.gt_s (local.get $p1) (i32.const 32768))
      (then
        (return (i32.const -1))
      )
    )
    (if (i32.lt_s (local.get $p2) (i32.const 0))
      (then
        (return (i32.const -1))
      )
    )
    (if (i32.ge_s (local.get $p2) (local.get $p1))
      (then
        (return (i32.const -1))
      )
    )
    (local.set $i (local.get $p2))
    (local.set $hit (i32.const -1))
    (block $while_exit_0
      (loop $while_loop_0
        (br_if $while_exit_0 (i32.ge_s (local.get $i) (local.get $p1)))
        (local.set $__while_fuel_0 (i32.add (local.get $__while_fuel_0) (i32.const 1)))
        (if (i32.gt_u (local.get $__while_fuel_0) (i32.const 100000)) (then unreachable))
        (local.set $m (call $unitEqualsBit (call $unitAt (local.get $p0) (local.get $p1) (local.get $i)) (local.get $p3)))
        (local.set $hit (call $hitIndex (local.get $hit) (local.get $i) (local.get $m)))
        (local.set $i (call $nextSearchIndex (local.get $i) (local.get $p1) (local.get $m)))
        (br $while_loop_0)
      )
    )
    (local.get $hit)
  )
  (export "indexOfUnit" (func $indexOfUnit))

  ;; pure flow: titleOpenAt
  (func $titleOpenAt (param $p0 i32) (param $p1 i32) (param $p2 i32) (result i32)
    ;; Audit #08: clear per-invocation trap-reason register at function entry
    (global.set $__fungi_trap_reason (i32.const 0))
    (if (i32.lt_s (local.get $p2) (i32.const 0))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.gt_s (local.get $p2) (i32.const 32768))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $unitAt (local.get $p0) (local.get $p1) (local.get $p2)) (i32.const 60))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $lc (local.get $p0) (local.get $p1) (call $fungi_checked_add_i32 (local.get $p2) (i32.const 1))) (i32.const 116))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $lc (local.get $p0) (local.get $p1) (call $fungi_checked_add_i32 (local.get $p2) (i32.const 2))) (i32.const 105))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $lc (local.get $p0) (local.get $p1) (call $fungi_checked_add_i32 (local.get $p2) (i32.const 3))) (i32.const 116))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $lc (local.get $p0) (local.get $p1) (call $fungi_checked_add_i32 (local.get $p2) (i32.const 4))) (i32.const 108))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $lc (local.get $p0) (local.get $p1) (call $fungi_checked_add_i32 (local.get $p2) (i32.const 5))) (i32.const 101))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $unitAt (local.get $p0) (local.get $p1) (call $fungi_checked_add_i32 (local.get $p2) (i32.const 6))) (i32.const 62))
      (then
        (return (i32.const 0))
      )
    )
    (i32.const 1)
  )
  (export "titleOpenAt" (func $titleOpenAt))

  ;; pure flow: titleCloseAt
  (func $titleCloseAt (param $p0 i32) (param $p1 i32) (param $p2 i32) (result i32)
    ;; Audit #08: clear per-invocation trap-reason register at function entry
    (global.set $__fungi_trap_reason (i32.const 0))
    (if (i32.lt_s (local.get $p2) (i32.const 0))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.gt_s (local.get $p2) (i32.const 32768))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $unitAt (local.get $p0) (local.get $p1) (local.get $p2)) (i32.const 60))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $unitAt (local.get $p0) (local.get $p1) (call $fungi_checked_add_i32 (local.get $p2) (i32.const 1))) (i32.const 47))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $lc (local.get $p0) (local.get $p1) (call $fungi_checked_add_i32 (local.get $p2) (i32.const 2))) (i32.const 116))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $lc (local.get $p0) (local.get $p1) (call $fungi_checked_add_i32 (local.get $p2) (i32.const 3))) (i32.const 105))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $lc (local.get $p0) (local.get $p1) (call $fungi_checked_add_i32 (local.get $p2) (i32.const 4))) (i32.const 116))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $lc (local.get $p0) (local.get $p1) (call $fungi_checked_add_i32 (local.get $p2) (i32.const 5))) (i32.const 108))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $lc (local.get $p0) (local.get $p1) (call $fungi_checked_add_i32 (local.get $p2) (i32.const 6))) (i32.const 101))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $unitAt (local.get $p0) (local.get $p1) (call $fungi_checked_add_i32 (local.get $p2) (i32.const 7))) (i32.const 62))
      (then
        (return (i32.const 0))
      )
    )
    (i32.const 1)
  )
  (export "titleCloseAt" (func $titleCloseAt))

  ;; pure flow: doctypePrefixLength
  (func $doctypePrefixLength (param $p0 i32) (param $p1 i32) (result i32)
    (local $gt i32)
    (local $lt i32)
    ;; Audit #08: clear per-invocation trap-reason register at function entry
    (global.set $__fungi_trap_reason (i32.const 0))
    (if (i32.lt_s (local.get $p1) (i32.const 36))
      (then
        (return (i32.const -1))
      )
    )
    (if (i32.gt_s (local.get $p1) (i32.const 32768))
      (then
        (return (i32.const -1))
      )
    )
    (if (i32.ne (call $lc (local.get $p0) (local.get $p1) (i32.const 0)) (i32.const 60))
      (then
        (return (i32.const -1))
      )
    )
    (if (i32.ne (call $lc (local.get $p0) (local.get $p1) (i32.const 1)) (i32.const 33))
      (then
        (return (i32.const -1))
      )
    )
    (if (i32.ne (call $lc (local.get $p0) (local.get $p1) (i32.const 2)) (i32.const 100))
      (then
        (return (i32.const -1))
      )
    )
    (if (i32.ne (call $lc (local.get $p0) (local.get $p1) (i32.const 3)) (i32.const 111))
      (then
        (return (i32.const -1))
      )
    )
    (if (i32.ne (call $lc (local.get $p0) (local.get $p1) (i32.const 4)) (i32.const 99))
      (then
        (return (i32.const -1))
      )
    )
    (if (i32.ne (call $lc (local.get $p0) (local.get $p1) (i32.const 5)) (i32.const 116))
      (then
        (return (i32.const -1))
      )
    )
    (if (i32.ne (call $lc (local.get $p0) (local.get $p1) (i32.const 6)) (i32.const 121))
      (then
        (return (i32.const -1))
      )
    )
    (if (i32.ne (call $lc (local.get $p0) (local.get $p1) (i32.const 7)) (i32.const 112))
      (then
        (return (i32.const -1))
      )
    )
    (if (i32.ne (call $lc (local.get $p0) (local.get $p1) (i32.const 8)) (i32.const 101))
      (then
        (return (i32.const -1))
      )
    )
    (if (i32.ne (call $unitAt (local.get $p0) (local.get $p1) (i32.const 9)) (i32.const 32))
      (then
        (return (i32.const -1))
      )
    )
    (if (i32.ne (call $lc (local.get $p0) (local.get $p1) (i32.const 10)) (i32.const 104))
      (then
        (return (i32.const -1))
      )
    )
    (if (i32.ne (call $lc (local.get $p0) (local.get $p1) (i32.const 11)) (i32.const 116))
      (then
        (return (i32.const -1))
      )
    )
    (if (i32.ne (call $lc (local.get $p0) (local.get $p1) (i32.const 12)) (i32.const 109))
      (then
        (return (i32.const -1))
      )
    )
    (if (i32.ne (call $lc (local.get $p0) (local.get $p1) (i32.const 13)) (i32.const 108))
      (then
        (return (i32.const -1))
      )
    )
    (if (i32.ne (call $unitAt (local.get $p0) (local.get $p1) (i32.const 14)) (i32.const 62))
      (then
        (return (i32.const -1))
      )
    )
    (if (i32.ne (call $lc (local.get $p0) (local.get $p1) (i32.const 15)) (i32.const 60))
      (then
        (return (i32.const -1))
      )
    )
    (if (i32.ne (call $lc (local.get $p0) (local.get $p1) (i32.const 16)) (i32.const 109))
      (then
        (return (i32.const -1))
      )
    )
    (if (i32.ne (call $lc (local.get $p0) (local.get $p1) (i32.const 17)) (i32.const 101))
      (then
        (return (i32.const -1))
      )
    )
    (if (i32.ne (call $lc (local.get $p0) (local.get $p1) (i32.const 18)) (i32.const 116))
      (then
        (return (i32.const -1))
      )
    )
    (if (i32.ne (call $lc (local.get $p0) (local.get $p1) (i32.const 19)) (i32.const 97))
      (then
        (return (i32.const -1))
      )
    )
    (local.set $gt (call $indexOfUnit (local.get $p0) (local.get $p1) (i32.const 20) (i32.const 62)))
    (if (i32.lt_s (local.get $gt) (i32.const 20))
      (then
        (return (i32.const -1))
      )
    )
    (if (i32.gt_s (local.get $gt) (i32.const 32768))
      (then
        (return (i32.const -1))
      )
    )
    (if (i32.eq (call $titleOpenAt (local.get $p0) (local.get $p1) (call $fungi_checked_add_i32 (local.get $gt) (i32.const 1))) (i32.const 0))
      (then
        (return (i32.const -1))
      )
    )
    (local.set $lt (call $indexOfUnit (local.get $p0) (local.get $p1) (call $fungi_checked_add_i32 (local.get $gt) (i32.const 8)) (i32.const 60)))
    (if (i32.lt_s (local.get $lt) (i32.const 28))
      (then
        (return (i32.const -1))
      )
    )
    (if (i32.gt_s (local.get $lt) (i32.const 32768))
      (then
        (return (i32.const -1))
      )
    )
    (if (i32.eq (call $titleCloseAt (local.get $p0) (local.get $p1) (local.get $lt)) (i32.const 0))
      (then
        (return (i32.const -1))
      )
    )
    (call $fungi_checked_add_i32 (local.get $lt) (i32.const 8))
  )
  (export "doctypePrefixLength" (func $doctypePrefixLength))

  ;; pure flow: webGpuLiteralAt
  (func $webGpuLiteralAt (param $p0 i32) (param $p1 i32) (param $p2 i32) (result i32)
    ;; Audit #08: clear per-invocation trap-reason register at function entry
    (global.set $__fungi_trap_reason (i32.const 0))
    (if (i32.lt_s (local.get $p2) (i32.const 0))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.gt_s (local.get $p2) (i32.const 32768))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $unitAt (local.get $p0) (local.get $p1) (local.get $p2)) (i32.const 87))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $unitAt (local.get $p0) (local.get $p1) (call $fungi_checked_add_i32 (local.get $p2) (i32.const 1))) (i32.const 101))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $unitAt (local.get $p0) (local.get $p1) (call $fungi_checked_add_i32 (local.get $p2) (i32.const 2))) (i32.const 98))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $unitAt (local.get $p0) (local.get $p1) (call $fungi_checked_add_i32 (local.get $p2) (i32.const 3))) (i32.const 71))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $unitAt (local.get $p0) (local.get $p1) (call $fungi_checked_add_i32 (local.get $p2) (i32.const 4))) (i32.const 80))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ne (call $unitAt (local.get $p0) (local.get $p1) (call $fungi_checked_add_i32 (local.get $p2) (i32.const 5))) (i32.const 85))
      (then
        (return (i32.const 0))
      )
    )
    (i32.const 1)
  )
  (export "webGpuLiteralAt" (func $webGpuLiteralAt))

  ;; pure flow: webGpuCaptureStart
  (func $webGpuCaptureStart (param $p0 i32) (param $p1 i32) (param $p2 i32) (result i32)
    (local $a i32)
    ;; Audit #08: clear per-invocation trap-reason register at function entry
    (global.set $__fungi_trap_reason (i32.const 0))
    (if (i32.lt_s (local.get $p2) (i32.const 0))
      (then
        (return (i32.const -1))
      )
    )
    (if (i32.gt_s (local.get $p2) (i32.const 32768))
      (then
        (return (i32.const -1))
      )
    )
    (if (i32.eq (call $webGpuLiteralAt (local.get $p0) (local.get $p1) (local.get $p2)) (i32.const 0))
      (then
        (return (i32.const -1))
      )
    )
    (local.set $a (call $skipSpaces (local.get $p0) (local.get $p1) (call $fungi_checked_add_i32 (local.get $p2) (i32.const 6))))
    (if (i32.lt_s (local.get $a) (i32.const 0))
      (then
        (return (i32.const -1))
      )
    )
    (if (i32.gt_s (local.get $a) (i32.const 32768))
      (then
        (return (i32.const -1))
      )
    )
    (if (i32.eq (call $isDashCu (call $unitAt (local.get $p0) (local.get $p1) (local.get $a))) (i32.const 0))
      (then
        (return (i32.const -1))
      )
    )
    (call $skipSpaces (local.get $p0) (local.get $p1) (call $fungi_checked_add_i32 (local.get $a) (i32.const 1)))
  )
  (export "webGpuCaptureStart" (func $webGpuCaptureStart))

  ;; pure flow: webGpuCaptureEnd
  (func $webGpuCaptureEnd (param $p0 i32) (param $p1 i32) (param $p2 i32) (result i32)
    (local $s i32)
    (local $close i32)
    ;; Audit #08: clear per-invocation trap-reason register at function entry
    (global.set $__fungi_trap_reason (i32.const 0))
    (if (i32.lt_s (local.get $p1) (i32.const 0))
      (then
        (return (i32.const -1))
      )
    )
    (if (i32.gt_s (local.get $p1) (i32.const 32768))
      (then
        (return (i32.const -1))
      )
    )
    (local.set $s (call $webGpuCaptureStart (local.get $p0) (local.get $p1) (local.get $p2)))
    (if (i32.lt_s (local.get $s) (i32.const 0))
      (then
        (return (i32.const -1))
      )
    )
    (if (i32.ge_s (local.get $s) (local.get $p1))
      (then
        (return (i32.const -1))
      )
    )
    (local.set $close (call $indexOfUnit (local.get $p0) (local.get $p1) (local.get $s) (i32.const 41)))
    (if (i32.lt_s (local.get $close) (i32.const 0))
      (then
        (return (local.get $p1))
      )
    )
    (if (i32.le_s (local.get $close) (local.get $s))
      (then
        (return (i32.const -1))
      )
    )
    (local.get $close)
  )
  (export "webGpuCaptureEnd" (func $webGpuCaptureEnd))

  ;; pure flow: webGpuPackAt
  (func $webGpuPackAt (param $p0 i32) (param $p1 i32) (param $p2 i32) (param $p3 i32) (result i32)
    (local $s i32)
    ;; Audit #08: clear per-invocation trap-reason register at function entry
    (global.set $__fungi_trap_reason (i32.const 0))
    (if (i32.lt_s (local.get $p3) (i32.const 0))
      (then
        (return (i32.const -1))
      )
    )
    (if (i32.gt_s (local.get $p3) (i32.const 32768))
      (then
        (return (i32.const -1))
      )
    )
    (local.set $s (call $webGpuCaptureStart (local.get $p0) (local.get $p1) (local.get $p2)))
    (if (i32.lt_s (local.get $s) (i32.const 0))
      (then
        (return (i32.const -1))
      )
    )
    (if (i32.gt_s (local.get $s) (i32.const 32768))
      (then
        (return (i32.const -1))
      )
    )
    (call $fungi_checked_add_i32 (call $fungi_checked_mul_i32 (local.get $s) (i32.const 40000)) (local.get $p3))
  )
  (export "webGpuPackAt" (func $webGpuPackAt))

  ;; pure flow: webGpuNamePack
  (func $webGpuNamePack (param $p0 i32) (param $p1 i32) (result i32)
    (local $i i32)
    (local $hit i32)
    (local $__while_fuel_0 i32)
    (local $e i32)
    (local $m i32)
    ;; Audit #08: clear per-invocation trap-reason register at function entry
    (global.set $__fungi_trap_reason (i32.const 0))
    (if (i32.lt_s (local.get $p1) (i32.const 0))
      (then
        (return (i32.const -1))
      )
    )
    (if (i32.gt_s (local.get $p1) (i32.const 32768))
      (then
        (return (i32.const -1))
      )
    )
    (local.set $i (i32.const 0))
    (local.set $hit (i32.const -1))
    (block $while_exit_0
      (loop $while_loop_0
        (br_if $while_exit_0 (i32.ge_s (local.get $i) (local.get $p1)))
        (local.set $__while_fuel_0 (i32.add (local.get $__while_fuel_0) (i32.const 1)))
        (if (i32.gt_u (local.get $__while_fuel_0) (i32.const 100000)) (then unreachable))
        (local.set $e (call $webGpuCaptureEnd (local.get $p0) (local.get $p1) (local.get $i)))
        (local.set $m (call $nonNegativeBit (local.get $e)))
        (local.set $hit (call $hitIndex (local.get $hit) (call $webGpuPackAt (local.get $p0) (local.get $p1) (local.get $i) (local.get $e)) (local.get $m)))
        (local.set $i (call $nextSearchIndex (local.get $i) (local.get $p1) (local.get $m)))
        (br $while_loop_0)
      )
    )
    (local.get $hit)
  )
  (export "webGpuNamePack" (func $webGpuNamePack))

  ;; pure flow: endsWithSlashSK3
  (func $endsWithSlashSK3 (param $p0 i32) (param $p1 i32) (result i32)
    ;; Audit #08: clear per-invocation trap-reason register at function entry
    (global.set $__fungi_trap_reason (i32.const 0))
    (if (i32.lt_s (local.get $p1) (i32.const 2))
      (then
        (return (i32.const -1))
      )
    )
    (if (i32.gt_s (local.get $p1) (i32.const 32768))
      (then
        (return (i32.const -1))
      )
    )
    (if (i32.ne (call $unitAt (local.get $p0) (local.get $p1) (call $fungi_checked_sub_i32 (local.get $p1) (i32.const 2))) (i32.const 47))
      (then
        (return (i32.const -1))
      )
    )
    (if (i32.ne (call $unitAt (local.get $p0) (local.get $p1) (call $fungi_checked_sub_i32 (local.get $p1) (i32.const 1))) (i32.const 115))
      (then
        (return (i32.const -1))
      )
    )
    (i32.const 1)
  )
  (export "endsWithSlashSK3" (func $endsWithSlashSK3))

)