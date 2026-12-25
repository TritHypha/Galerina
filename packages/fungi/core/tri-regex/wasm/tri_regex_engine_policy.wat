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
  (func $fungi_checked_add_i64 (param $a i64) (param $b i64) (result i64)
    (local $r i64)
    (local.set $r (i64.add (local.get $a) (local.get $b)))
    ;; signed overflow iff (a^r) & (b^r) < 0
    (if (i64.lt_s (i64.and (i64.xor (local.get $a) (local.get $r)) (i64.xor (local.get $b) (local.get $r))) (i64.const 0)) (then unreachable))
    (local.get $r))

  ;; strict-trapping checked helper — signed overflow / non-finite float traps (unreachable)
  (func $fungi_checked_mul_i64 (param $a i64) (param $b i64) (result i64)
    (local $r i64)
    (local.set $r (i64.mul (local.get $a) (local.get $b)))
    ;; no type is wider than i64 → detect overflow by dividing the product back; nested if guards a!=0.
    (if (i64.ne (local.get $a) (i64.const 0))
      (then (if (i64.ne (i64.div_s (local.get $r) (local.get $a)) (local.get $b)) (then unreachable))))
    (local.get $r))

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

  ;; pure flow: computeWords
  (func $computeWords (param $p0 i64) (result i64)
    (local $num i64)
    (local $q i64)
    ;; Audit #08: clear per-invocation trap-reason register at function entry
    (global.set $__fungi_trap_reason (i32.const 0))
    (if (i64.lt_s (local.get $p0) (i64.const 0))
      (then
        (return (i64.const 0))
      )
    )
    (if (i64.eq (local.get $p0) (i64.const 0))
      (then
        (return (i64.const 1))
      )
    )
    (local.set $num (call $fungi_checked_add_i64 (local.get $p0) (i64.const 31)))
    (local.set $q (i64.div_s (local.get $num) (i64.const 32)))
    (local.get $q)
  )
  (export "computeWords" (func $computeWords))

  ;; pure flow: halfInt
  (func $halfInt (param $p0 i32) (result i32)
    ;; Audit #08: clear per-invocation trap-reason register at function entry
    (global.set $__fungi_trap_reason (i32.const 0))
    (if (i32.le_s (local.get $p0) (i32.const 0))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.gt_s (local.get $p0) (i32.const 2097152))
      (then
        (return (i32.const 0))
      )
    )
    (i32.div_s (local.get $p0) (i32.const 2))
  )
  (export "halfInt" (func $halfInt))

  ;; pure flow: incBoundedInt
  (func $incBoundedInt (param $p0 i32) (param $p1 i32) (result i32)
    ;; Audit #08: clear per-invocation trap-reason register at function entry
    (global.set $__fungi_trap_reason (i32.const 0))
    (if (i32.lt_s (local.get $p1) (i32.const 0))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.gt_s (local.get $p1) (i32.const 64))
      (then
        (return (i32.const 64))
      )
    )
    (if (i32.lt_s (local.get $p0) (i32.const 0))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ge_s (local.get $p0) (local.get $p1))
      (then
        (return (local.get $p1))
      )
    )
    (call $fungi_checked_add_i32 (local.get $p0) (i32.const 1))
  )
  (export "incBoundedInt" (func $incBoundedInt))

  ;; pure flow: rangeSearchComparisons
  (func $rangeSearchComparisons (param $p0 i32) (result i32)
    (local $v i32)
    (local $comps i32)
    (local $__while_fuel_0 i32)
    ;; Audit #08: clear per-invocation trap-reason register at function entry
    (global.set $__fungi_trap_reason (i32.const 0))
    (if (i32.lt_s (local.get $p0) (i32.const 0))
      (then
        (return (i32.const -1))
      )
    )
    (if (i32.gt_s (local.get $p0) (i32.const 1114112))
      (then
        (return (i32.const -1))
      )
    )
    (if (i32.eq (local.get $p0) (i32.const 0))
      (then
        (return (i32.const 0))
      )
    )
    (local.set $v (local.get $p0))
    (local.set $comps (i32.const 0))
    (block $while_exit_0
      (loop $while_loop_0
        (br_if $while_exit_0 (i32.le_s (local.get $v) (i32.const 0)))
        (local.set $__while_fuel_0 (i32.add (local.get $__while_fuel_0) (i32.const 1)))
        (if (i32.gt_u (local.get $__while_fuel_0) (i32.const 100000)) (then unreachable))
        (local.set $v (call $halfInt (local.get $v)))
        (local.set $comps (call $incBoundedInt (local.get $comps) (i32.const 32)))
        (br $while_loop_0)
      )
    )
    (local.get $comps)
  )
  (export "rangeSearchComparisons" (func $rangeSearchComparisons))

  ;; pure flow: computePerCharWorkBound
  (func $computePerCharWorkBound (param $p0 i64) (param $p1 i64) (param $p2 i64) (result i64)
    (local $inner i64)
    (local $perSlot i64)
    (local $base i64)
    ;; Audit #08: clear per-invocation trap-reason register at function entry
    (global.set $__fungi_trap_reason (i32.const 0))
    (if (i64.lt_s (local.get $p0) (i64.const 1))
      (then
        (return (i64.const -1))
      )
    )
    (if (i64.lt_s (local.get $p1) (i64.const 0))
      (then
        (return (i64.const -1))
      )
    )
    (if (i64.lt_s (local.get $p2) (i64.const 0))
      (then
        (return (i64.const -1))
      )
    )
    (local.set $inner (call $fungi_checked_add_i64 (call $fungi_checked_add_i64 (local.get $p2) (local.get $p0)) (local.get $p1)))
    (local.set $perSlot (call $fungi_checked_mul_i64 (local.get $p1) (local.get $inner)))
    (local.set $base (call $fungi_checked_add_i64 (call $fungi_checked_add_i64 (local.get $p0) (local.get $p1)) (local.get $p1)))
    (call $fungi_checked_add_i64 (local.get $base) (local.get $perSlot))
  )
  (export "computePerCharWorkBound" (func $computePerCharWorkBound))

  ;; pure flow: computeBoundaryWorkBound
  (func $computeBoundaryWorkBound (param $p0 i64) (param $p1 i64) (result i64)
    (local $twoSlots i64)
    ;; Audit #08: clear per-invocation trap-reason register at function entry
    (global.set $__fungi_trap_reason (i32.const 0))
    (if (i64.lt_s (local.get $p0) (i64.const 1))
      (then
        (return (i64.const -1))
      )
    )
    (if (i64.lt_s (local.get $p1) (i64.const 0))
      (then
        (return (i64.const -1))
      )
    )
    (local.set $twoSlots (call $fungi_checked_mul_i64 (local.get $p1) (i64.const 2)))
    (call $fungi_checked_add_i64 (local.get $p0) (local.get $twoSlots))
  )
  (export "computeBoundaryWorkBound" (func $computeBoundaryWorkBound))

  ;; pure flow: computeMemoryBoundBytes
  (func $computeMemoryBoundBytes (param $p0 i64) (param $p1 i64) (param $p2 i64) (result i64)
    (local $a i64)
    (local $b i64)
    (local $c i64)
    (local $d i64)
    ;; Audit #08: clear per-invocation trap-reason register at function entry
    (global.set $__fungi_trap_reason (i32.const 0))
    (if (i64.lt_s (local.get $p0) (i64.const 0))
      (then
        (return (i64.const -1))
      )
    )
    (if (i64.lt_s (local.get $p1) (i64.const 1))
      (then
        (return (i64.const -1))
      )
    )
    (if (i64.lt_s (local.get $p2) (i64.const 0))
      (then
        (return (i64.const -1))
      )
    )
    (local.set $a (call $fungi_checked_mul_i64 (call $fungi_checked_mul_i64 (local.get $p0) (local.get $p1)) (i64.const 4)))
    (local.set $b (call $fungi_checked_mul_i64 (local.get $p2) (i64.const 24)))
    (local.set $c (call $fungi_checked_mul_i64 (local.get $p1) (i64.const 8)))
    (local.set $d (call $fungi_checked_mul_i64 (local.get $p0) (i64.const 8)))
    (call $fungi_checked_add_i64 (call $fungi_checked_add_i64 (call $fungi_checked_add_i64 (local.get $a) (local.get $b)) (local.get $c)) (local.get $d))
  )
  (export "computeMemoryBoundBytes" (func $computeMemoryBoundBytes))

  ;; pure flow: readU24LE
  (func $readU24LE (param $p0 i32) (param $p1 i32) (param $p2 i32) (result i32)
    (local $b0 i32)
    (local $b1 i32)
    (local $b2 i32)
    ;; Audit #08: clear per-invocation trap-reason register at function entry
    (global.set $__fungi_trap_reason (i32.const 0))
    (if (i32.lt_s (local.get $p2) (i32.const 0))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.gt_s (local.get $p2) (i32.const 65532))
      (then
        (return (i32.const 0))
      )
    )
    (local.set $b0 (call $fungi_slice_read_u8 (local.get $p0) (local.get $p1) (local.get $p2)))
    (local.set $b1 (call $fungi_slice_read_u8 (local.get $p0) (local.get $p1) (call $fungi_checked_add_i32 (local.get $p2) (i32.const 1))))
    (local.set $b2 (call $fungi_slice_read_u8 (local.get $p0) (local.get $p1) (call $fungi_checked_add_i32 (local.get $p2) (i32.const 2))))
    (if (if (result i32) (i32.lt_s (local.get $b0) (i32.const 0)) (then (i32.const 1)) (else (i32.gt_s (local.get $b0) (i32.const 255))))
      (then
        (return (i32.const 0))
      )
    )
    (if (if (result i32) (i32.lt_s (local.get $b1) (i32.const 0)) (then (i32.const 1)) (else (i32.gt_s (local.get $b1) (i32.const 255))))
      (then
        (return (i32.const 0))
      )
    )
    (if (if (result i32) (i32.lt_s (local.get $b2) (i32.const 0)) (then (i32.const 1)) (else (i32.gt_s (local.get $b2) (i32.const 255))))
      (then
        (return (i32.const 0))
      )
    )
    (call $fungi_checked_add_i32 (call $fungi_checked_add_i32 (local.get $b0) (call $fungi_checked_mul_i32 (local.get $b1) (i32.const 256))) (call $fungi_checked_mul_i32 (local.get $b2) (i32.const 65536)))
  )
  (export "readU24LE" (func $readU24LE))

  ;; pure flow: bsMid
  (func $bsMid (param $p0 i32) (param $p1 i32) (result i32)
    (local $sum i32)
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
    (if (i32.gt_s (local.get $p0) (i32.const 10922))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.gt_s (local.get $p1) (i32.const 10922))
      (then
        (return (i32.const 0))
      )
    )
    (local.set $sum (call $fungi_checked_add_i32 (local.get $p0) (local.get $p1)))
    (i32.div_s (local.get $sum) (i32.const 2))
  )
  (export "bsMid" (func $bsMid))

  ;; pure flow: bsOffset
  (func $bsOffset (param $p0 i32) (result i32)
    ;; Audit #08: clear per-invocation trap-reason register at function entry
    (global.set $__fungi_trap_reason (i32.const 0))
    (if (i32.lt_s (local.get $p0) (i32.const 0))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.gt_s (local.get $p0) (i32.const 10921))
      (then
        (return (i32.const 0))
      )
    )
    (call $fungi_checked_mul_i32 (local.get $p0) (i32.const 6))
  )
  (export "bsOffset" (func $bsOffset))

  ;; pure flow: bsHiOffset
  (func $bsHiOffset (param $p0 i32) (result i32)
    ;; Audit #08: clear per-invocation trap-reason register at function entry
    (global.set $__fungi_trap_reason (i32.const 0))
    (if (i32.lt_s (local.get $p0) (i32.const 0))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.gt_s (local.get $p0) (i32.const 10921))
      (then
        (return (i32.const 0))
      )
    )
    (call $fungi_checked_add_i32 (call $fungi_checked_mul_i32 (local.get $p0) (i32.const 6)) (i32.const 3))
  )
  (export "bsHiOffset" (func $bsHiOffset))

  ;; pure flow: bsNextLo
  (func $bsNextLo (param $p0 i32) (param $p1 i32) (param $p2 i32) (param $p3 i32) (param $p4 i32) (result i32)
    ;; Audit #08: clear per-invocation trap-reason register at function entry
    (global.set $__fungi_trap_reason (i32.const 0))
    (if (i32.lt_s (local.get $p1) (i32.const 0))
      (then
        (return (local.get $p0))
      )
    )
    (if (i32.gt_s (local.get $p1) (i32.const 10922))
      (then
        (return (local.get $p0))
      )
    )
    (if (i32.lt_s (local.get $p2) (local.get $p3))
      (then
        (return (local.get $p0))
      )
    )
    (if (i32.gt_s (local.get $p2) (local.get $p4))
      (then
        (return (call $fungi_checked_add_i32 (local.get $p1) (i32.const 1)))
      )
    )
    (call $fungi_checked_add_i32 (local.get $p1) (i32.const 1))
  )
  (export "bsNextLo" (func $bsNextLo))

  ;; pure flow: bsNextHi
  (func $bsNextHi (param $p0 i32) (param $p1 i32) (param $p2 i32) (param $p3 i32) (param $p4 i32) (result i32)
    ;; Audit #08: clear per-invocation trap-reason register at function entry
    (global.set $__fungi_trap_reason (i32.const 0))
    (if (i32.lt_s (local.get $p1) (i32.const 0))
      (then
        (return (local.get $p0))
      )
    )
    (if (i32.gt_s (local.get $p1) (i32.const 10922))
      (then
        (return (local.get $p0))
      )
    )
    (if (i32.lt_s (local.get $p2) (local.get $p3))
      (then
        (return (call $fungi_checked_sub_i32 (local.get $p1) (i32.const 1)))
      )
    )
    (if (i32.gt_s (local.get $p2) (local.get $p4))
      (then
        (return (local.get $p0))
      )
    )
    (call $fungi_checked_sub_i32 (local.get $p1) (i32.const 1))
  )
  (export "bsNextHi" (func $bsNextHi))

  ;; pure flow: bsFoundBit
  (func $bsFoundBit (param $p0 i32) (param $p1 i32) (param $p2 i32) (result i32)
    ;; Audit #08: clear per-invocation trap-reason register at function entry
    (global.set $__fungi_trap_reason (i32.const 0))
    (if (i32.lt_s (local.get $p0) (local.get $p1))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.gt_s (local.get $p0) (local.get $p2))
      (then
        (return (i32.const 0))
      )
    )
    (i32.const 1)
  )
  (export "bsFoundBit" (func $bsFoundBit))

  ;; pure flow: packSearchResult
  (func $packSearchResult (param $p0 i32) (param $p1 i32) (result i32)
    ;; Audit #08: clear per-invocation trap-reason register at function entry
    (global.set $__fungi_trap_reason (i32.const 0))
    (if (i32.lt_s (local.get $p0) (i32.const 0))
      (then
        (return (i32.const -1))
      )
    )
    (if (i32.gt_s (local.get $p0) (i32.const 32))
      (then
        (return (i32.const -1))
      )
    )
    (if (i32.lt_s (local.get $p1) (i32.const 0))
      (then
        (return (i32.const -1))
      )
    )
    (if (i32.gt_s (local.get $p1) (i32.const 1))
      (then
        (return (i32.const -1))
      )
    )
    (call $fungi_checked_add_i32 (call $fungi_checked_mul_i32 (local.get $p0) (i32.const 2)) (local.get $p1))
  )
  (export "packSearchResult" (func $packSearchResult))

  ;; pure flow: binarySearchRangesPack
  (func $binarySearchRangesPack (param $p0 i32) (param $p1 i32) (param $p2 i32) (result i32)
    (local $byteLen i32)
    (local $lo i32)
    (local $hi i32)
    (local $comparisons i32)
    (local $found i32)
    (local $__while_fuel_0 i32)
    (local $mid i32)
    (local $off i32)
    (local $hiOff i32)
    (local $rLo i32)
    (local $rHi i32)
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
    (if (i32.gt_s (local.get $p1) (i32.const 10922))
      (then
        (return (i32.const -1))
      )
    )
    (if (i32.lt_s (local.get $p2) (i32.const 0))
      (then
        (return (i32.const -1))
      )
    )
    (if (i32.gt_s (local.get $p2) (i32.const 1114111))
      (then
        (return (i32.const -1))
      )
    )
    (if (i32.eq (local.get $p1) (i32.const 0))
      (then
        (return (i32.const 0))
      )
    )
    (local.set $byteLen (call $fungi_checked_mul_i32 (local.get $p1) (i32.const 6)))
    (local.set $lo (i32.const 0))
    (local.set $hi (call $fungi_checked_sub_i32 (local.get $p1) (i32.const 1)))
    (local.set $comparisons (i32.const 0))
    (local.set $found (i32.const 0))
    (block $while_exit_0
      (loop $while_loop_0
        (br_if $while_exit_0 (i32.gt_s (local.get $lo) (local.get $hi)))
        (local.set $__while_fuel_0 (i32.add (local.get $__while_fuel_0) (i32.const 1)))
        (if (i32.gt_u (local.get $__while_fuel_0) (i32.const 100000)) (then unreachable))
        (local.set $comparisons (call $incBoundedInt (local.get $comparisons) (i32.const 32)))
        (local.set $mid (call $bsMid (local.get $lo) (local.get $hi)))
        (local.set $off (call $bsOffset (local.get $mid)))
        (local.set $hiOff (call $bsHiOffset (local.get $mid)))
        (local.set $rLo (call $readU24LE (local.get $p0) (local.get $byteLen) (local.get $off)))
        (local.set $rHi (call $readU24LE (local.get $p0) (local.get $byteLen) (local.get $hiOff)))
        (local.set $found (call $bsFoundBit (local.get $p2) (local.get $rLo) (local.get $rHi)))
        (local.set $lo (call $bsNextLo (local.get $lo) (local.get $mid) (local.get $p2) (local.get $rLo) (local.get $rHi)))
        (local.set $hi (call $bsNextHi (local.get $hi) (local.get $mid) (local.get $p2) (local.get $rLo) (local.get $rHi)))
        (br $while_loop_0)
      )
    )
    (call $packSearchResult (local.get $comparisons) (local.get $found))
  )
  (export "binarySearchRangesPack" (func $binarySearchRangesPack))

  ;; pure flow: shouldLatchSpanK3
  (func $shouldLatchSpanK3 (param $p0 i32) (param $p1 i64) (param $p2 i64) (param $p3 i64) (param $p4 i64) (result i32)
    ;; Audit #08: clear per-invocation trap-reason register at function entry
    (global.set $__fungi_trap_reason (i32.const 0))
    (if (i32.eq (call $isBinaryFlag (local.get $p0)) (i32.const 0))
      (then
        (return (i32.const 0))
      )
    )
    (if (i64.lt_s (local.get $p1) (i64.const 0))
      (then
        (return (i32.const 0))
      )
    )
    (if (i64.lt_s (local.get $p2) (local.get $p1))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.eq (local.get $p0) (i32.const 0))
      (then
        (return (i32.const 1))
      )
    )
    (if (i64.lt_s (local.get $p1) (local.get $p3))
      (then
        (return (i32.const 1))
      )
    )
    (if (if (result i32) (i64.eq (local.get $p1) (local.get $p3)) (then (i64.gt_s (local.get $p2) (local.get $p4))) (else (i32.const 0)))
      (then
        (return (i32.const 1))
      )
    )
    (i32.const -1)
  )
  (export "shouldLatchSpanK3" (func $shouldLatchSpanK3))

  ;; pure flow: shouldEarlyExitK3
  (func $shouldEarlyExitK3 (param $p0 i32) (param $p1 i32) (param $p2 i64) (param $p3 i64) (result i32)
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
    (if (if (result i32) (if (result i32) (i32.eq (local.get $p0) (i32.const 1)) (then (i32.eq (local.get $p1) (i32.const 0))) (else (i32.const 0))) (then (i64.gt_s (local.get $p2) (local.get $p3))) (else (i32.const 0)))
      (then
        (return (i32.const 1))
      )
    )
    (i32.const -1)
  )
  (export "shouldEarlyExitK3" (func $shouldEarlyExitK3))

  ;; pure flow: shouldInjectFreshStartK3
  (func $shouldInjectFreshStartK3 (param $p0 i64) (param $p1 i32) (param $p2 i32) (result i32)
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
    (if (i64.lt_s (local.get $p0) (i64.const 0))
      (then
        (return (i32.const 0))
      )
    )
    (if (if (result i32) (if (result i32) (i64.gt_s (local.get $p0) (i64.const 0)) (then (i32.eq (local.get $p1) (i32.const 0))) (else (i32.const 0))) (then (i32.eq (local.get $p2) (i32.const 0))) (else (i32.const 0)))
      (then
        (return (i32.const 1))
      )
    )
    (i32.const -1)
  )
  (export "shouldInjectFreshStartK3" (func $shouldInjectFreshStartK3))

  ;; pure flow: shouldMarkImpossibleK3
  (func $shouldMarkImpossibleK3 (param $p0 i32) (param $p1 i32) (param $p2 i32) (result i32)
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
    (if (if (result i32) (if (result i32) (i32.eq (local.get $p0) (i32.const 0)) (then (i32.eq (local.get $p1) (i32.const 1))) (else (i32.const 0))) (then (i32.eq (local.get $p2) (i32.const 1))) (else (i32.const 0)))
      (then
        (return (i32.const 1))
      )
    )
    (i32.const -1)
  )
  (export "shouldMarkImpossibleK3" (func $shouldMarkImpossibleK3))

  ;; pure flow: shouldEndFreshMatchK3
  (func $shouldEndFreshMatchK3 (param $p0 i32) (param $p1 i64) (param $p2 i32) (param $p3 i32) (result i32)
    ;; Audit #08: clear per-invocation trap-reason register at function entry
    (global.set $__fungi_trap_reason (i32.const 0))
    (if (i32.eq (call $isBinaryFlag (local.get $p0)) (i32.const 0))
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
    (if (i64.lt_s (local.get $p1) (i64.const 0))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.eq (local.get $p0) (i32.const 1))
      (then
        (return (i32.const -1))
      )
    )
    (if (i32.eq (local.get $p3) (i32.const 0))
      (then
        (return (i32.const -1))
      )
    )
    (if (i64.eq (local.get $p1) (i64.const 0))
      (then
        (return (i32.const 1))
      )
    )
    (if (i32.eq (local.get $p2) (i32.const 0))
      (then
        (return (i32.const 1))
      )
    )
    (i32.const -1)
  )
  (export "shouldEndFreshMatchK3" (func $shouldEndFreshMatchK3))

  ;; pure flow: streamFeedVerdictK3
  (func $streamFeedVerdictK3 (param $p0 i32) (param $p1 i32) (result i32)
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
    (if (i32.eq (local.get $p0) (i32.const 1))
      (then
        (return (i32.const 1))
      )
    )
    (if (i32.eq (local.get $p1) (i32.const 1))
      (then
        (return (i32.const -1))
      )
    )
    (i32.const 0)
  )
  (export "streamFeedVerdictK3" (func $streamFeedVerdictK3))

  ;; pure flow: streamEndCollapseVerdictK3
  (func $streamEndCollapseVerdictK3 (param $p0 i32) (result i32)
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
  (export "streamEndCollapseVerdictK3" (func $streamEndCollapseVerdictK3))

)