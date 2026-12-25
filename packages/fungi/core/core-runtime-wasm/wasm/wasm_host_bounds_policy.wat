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

  ;; pure flow: maxWasmArrays
  (func $maxWasmArrays (result i32)
    ;; Audit #08: clear per-invocation trap-reason register at function entry
    (global.set $__fungi_trap_reason (i32.const 0))
    (i32.const 4096)
  )
  (export "maxWasmArrays" (func $maxWasmArrays))

  ;; pure flow: maxWasmArrayItems
  (func $maxWasmArrayItems (result i32)
    ;; Audit #08: clear per-invocation trap-reason register at function entry
    (global.set $__fungi_trap_reason (i32.const 0))
    (i32.const 1000000)
  )
  (export "maxWasmArrayItems" (func $maxWasmArrayItems))

  ;; pure flow: maxWasmStrings
  (func $maxWasmStrings (result i32)
    ;; Audit #08: clear per-invocation trap-reason register at function entry
    (global.set $__fungi_trap_reason (i32.const 0))
    (i32.const 4096)
  )
  (export "maxWasmStrings" (func $maxWasmStrings))

  ;; pure flow: maxWasmStringChars
  (func $maxWasmStringChars (result i32)
    ;; Audit #08: clear per-invocation trap-reason register at function entry
    (global.set $__fungi_trap_reason (i32.const 0))
    (i32.const 1048576)
  )
  (export "maxWasmStringChars" (func $maxWasmStringChars))

  ;; pure flow: maxWasmHostRecords
  (func $maxWasmHostRecords (result i32)
    ;; Audit #08: clear per-invocation trap-reason register at function entry
    (global.set $__fungi_trap_reason (i32.const 0))
    (i32.const 4096)
  )
  (export "maxWasmHostRecords" (func $maxWasmHostRecords))

  ;; pure flow: maxRecordCopyDepth
  (func $maxRecordCopyDepth (result i32)
    ;; Audit #08: clear per-invocation trap-reason register at function entry
    (global.set $__fungi_trap_reason (i32.const 0))
    (i32.const 8)
  )
  (export "maxRecordCopyDepth" (func $maxRecordCopyDepth))

  ;; pure flow: maxRecordCopyNodes
  (func $maxRecordCopyNodes (result i32)
    ;; Audit #08: clear per-invocation trap-reason register at function entry
    (global.set $__fungi_trap_reason (i32.const 0))
    (i32.const 4096)
  )
  (export "maxRecordCopyNodes" (func $maxRecordCopyNodes))

  ;; pure flow: maxCopiedRecordWords
  (func $maxCopiedRecordWords (result i32)
    ;; Audit #08: clear per-invocation trap-reason register at function entry
    (global.set $__fungi_trap_reason (i32.const 0))
    (i32.const 64)
  )
  (export "maxCopiedRecordWords" (func $maxCopiedRecordWords))

  ;; pure flow: unboundGuestWords
  (func $unboundGuestWords (result i32)
    ;; Audit #08: clear per-invocation trap-reason register at function entry
    (global.set $__fungi_trap_reason (i32.const 0))
    (i32.const 16384)
  )
  (export "unboundGuestWords" (func $unboundGuestWords))

  ;; pure flow: arrayInternCode
  (func $arrayInternCode (param $p0 i32) (param $p1 i32) (result i32)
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
    (if (i32.ge_s (local.get $p0) (i32.const 4096))
      (then
        (return (i32.const 1))
      )
    )
    (if (i32.gt_s (local.get $p1) (i32.const 1000000))
      (then
        (return (i32.const 2))
      )
    )
    (i32.const 0)
  )
  (export "arrayInternCode" (func $arrayInternCode))

  ;; pure flow: arrayInternVerdictK3
  (func $arrayInternVerdictK3 (param $p0 i32) (param $p1 i32) (result i32)
    (local $code i32)
    ;; Audit #08: clear per-invocation trap-reason register at function entry
    (global.set $__fungi_trap_reason (i32.const 0))
    (local.set $code (call $arrayInternCode (local.get $p0) (local.get $p1)))
    (if (i32.lt_s (local.get $code) (i32.const 0))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.eq (local.get $code) (i32.const 0))
      (then
        (return (i32.const 1))
      )
    )
    (i32.const -1)
  )
  (export "arrayInternVerdictK3" (func $arrayInternVerdictK3))

  ;; pure flow: arrayAppendCode
  (func $arrayAppendCode (param $p0 i32) (param $p1 i32) (param $p2 i32) (result i32)
    ;; Audit #08: clear per-invocation trap-reason register at function entry
    (global.set $__fungi_trap_reason (i32.const 0))
    (if (i32.lt_s (local.get $p1) (i32.const 0))
      (then
        (return (i32.const -1))
      )
    )
    (if (i32.lt_s (local.get $p2) (i32.const 0))
      (then
        (return (i32.const -1))
      )
    )
    (if (i32.lt_s (local.get $p0) (i32.const 0))
      (then
        (return (i32.const 1))
      )
    )
    (if (i32.ge_s (local.get $p0) (local.get $p1))
      (then
        (return (i32.const 1))
      )
    )
    (if (i32.ge_s (local.get $p2) (i32.const 1000000))
      (then
        (return (i32.const 2))
      )
    )
    (i32.const 0)
  )
  (export "arrayAppendCode" (func $arrayAppendCode))

  ;; pure flow: stringInternCode
  (func $stringInternCode (param $p0 i32) (param $p1 i32) (result i32)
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
    (if (i32.gt_s (local.get $p1) (i32.const 1048576))
      (then
        (return (i32.const 1))
      )
    )
    (if (i32.ge_s (local.get $p0) (i32.const 4096))
      (then
        (return (i32.const 2))
      )
    )
    (i32.const 0)
  )
  (export "stringInternCode" (func $stringInternCode))

  ;; pure flow: stringSeedCode
  (func $stringSeedCode (param $p0 i32) (param $p1 i32) (result i32)
    ;; Audit #08: clear per-invocation trap-reason register at function entry
    (global.set $__fungi_trap_reason (i32.const 0))
    (if (i32.lt_s (local.get $p1) (i32.const 0))
      (then
        (return (i32.const -1))
      )
    )
    (if (i32.lt_s (local.get $p0) (i32.const 0))
      (then
        (return (i32.const 1))
      )
    )
    (if (i32.ge_s (local.get $p0) (i32.const 4096))
      (then
        (return (i32.const 1))
      )
    )
    (if (i32.gt_s (local.get $p1) (i32.const 1048576))
      (then
        (return (i32.const 2))
      )
    )
    (i32.const 0)
  )
  (export "stringSeedCode" (func $stringSeedCode))

  ;; pure flow: hostRecordInternVerdictK3
  (func $hostRecordInternVerdictK3 (param $p0 i32) (result i32)
    ;; Audit #08: clear per-invocation trap-reason register at function entry
    (global.set $__fungi_trap_reason (i32.const 0))
    (if (i32.lt_s (local.get $p0) (i32.const 0))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.ge_s (local.get $p0) (i32.const 4096))
      (then
        (return (i32.const -1))
      )
    )
    (i32.const 1)
  )
  (export "hostRecordInternVerdictK3" (func $hostRecordInternVerdictK3))

  ;; pure flow: rangeBudgetCode
  (func $rangeBudgetCode (param $p0 i32) (param $p1 i32) (param $p2 i64) (param $p3 i64) (param $p4 i64) (result i32)
    ;; Audit #08: clear per-invocation trap-reason register at function entry
    (global.set $__fungi_trap_reason (i32.const 0))
    (if (i32.eq (call $isBinaryFlag (local.get $p1)) (i32.const 0))
      (then
        (return (i32.const -1))
      )
    )
    (if (i32.lt_s (local.get $p0) (i32.const 0))
      (then
        (return (i32.const -1))
      )
    )
    (if (i64.lt_s (local.get $p3) (i64.const 0))
      (then
        (return (i32.const -1))
      )
    )
    (if (i64.lt_s (local.get $p4) (i64.const 0))
      (then
        (return (i32.const -1))
      )
    )
    (if (i32.ge_s (local.get $p0) (i32.const 4096))
      (then
        (return (i32.const 1))
      )
    )
    (if (i32.eq (local.get $p1) (i32.const 1))
      (then
        (return (i32.const 5))
      )
    )
    (if (i64.lt_s (local.get $p2) (i64.const 0))
      (then
        (return (i32.const -1))
      )
    )
    (if (i64.gt_s (local.get $p2) (i64.const 1000000))
      (then
        (return (i32.const 2))
      )
    )
    (if (i64.gt_s (local.get $p2) (local.get $p3))
      (then
        (return (i32.const 3))
      )
    )
    (if (i64.gt_s (local.get $p2) (local.get $p4))
      (then
        (return (i32.const 4))
      )
    )
    (i32.const 0)
  )
  (export "rangeBudgetCode" (func $rangeBudgetCode))

  ;; pure flow: rangeBudgetVerdictK3
  (func $rangeBudgetVerdictK3 (param $p0 i32) (param $p1 i32) (param $p2 i64) (param $p3 i64) (param $p4 i64) (result i32)
    (local $code i32)
    ;; Audit #08: clear per-invocation trap-reason register at function entry
    (global.set $__fungi_trap_reason (i32.const 0))
    (local.set $code (call $rangeBudgetCode (local.get $p0) (local.get $p1) (local.get $p2) (local.get $p3) (local.get $p4)))
    (if (i32.lt_s (local.get $code) (i32.const 0))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.eq (local.get $code) (i32.const 0))
      (then
        (return (i32.const 1))
      )
    )
    (if (i32.eq (local.get $code) (i32.const 5))
      (then
        (return (i32.const 1))
      )
    )
    (i32.const -1)
  )
  (export "rangeBudgetVerdictK3" (func $rangeBudgetVerdictK3))

  ;; pure flow: allocRecordCode
  (func $allocRecordCode (param $p0 i32) (param $p1 i32) (param $p2 i32) (param $p3 i32) (result i32)
    (local $remaining i32)
    ;; Audit #08: clear per-invocation trap-reason register at function entry
    (global.set $__fungi_trap_reason (i32.const 0))
    (if (i32.eq (call $isBinaryFlag (local.get $p0)) (i32.const 0))
      (then
        (return (i32.const -1))
      )
    )
    (if (i32.lt_s (local.get $p2) (i32.const 0))
      (then
        (return (i32.const -1))
      )
    )
    (if (i32.lt_s (local.get $p3) (i32.const 0))
      (then
        (return (i32.const -1))
      )
    )
    (if (i32.eq (local.get $p0) (i32.const 0))
      (then
        (return (i32.const 1))
      )
    )
    (if (i32.le_s (local.get $p1) (i32.const 0))
      (then
        (return (i32.const 2))
      )
    )
    (if (i32.gt_s (local.get $p2) (local.get $p3))
      (then
        (return (i32.const 3))
      )
    )
    (local.set $remaining (call $fungi_checked_sub_i32 (local.get $p3) (local.get $p2)))
    (if (i32.lt_s (local.get $remaining) (local.get $p1))
      (then
        (return (i32.const 3))
      )
    )
    (i32.const 0)
  )
  (export "allocRecordCode" (func $allocRecordCode))

  ;; pure flow: allocRecordVerdictK3
  (func $allocRecordVerdictK3 (param $p0 i32) (param $p1 i32) (param $p2 i32) (param $p3 i32) (result i32)
    (local $code i32)
    ;; Audit #08: clear per-invocation trap-reason register at function entry
    (global.set $__fungi_trap_reason (i32.const 0))
    (local.set $code (call $allocRecordCode (local.get $p0) (local.get $p1) (local.get $p2) (local.get $p3)))
    (if (i32.lt_s (local.get $code) (i32.const 0))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.eq (local.get $code) (i32.const 0))
      (then
        (return (i32.const 1))
      )
    )
    (i32.const -1)
  )
  (export "allocRecordVerdictK3" (func $allocRecordVerdictK3))

  ;; pure flow: copyFieldsHeaderCode
  (func $copyFieldsHeaderCode (param $p0 i32) (param $p1 i32) (result i32)
    ;; Audit #08: clear per-invocation trap-reason register at function entry
    (global.set $__fungi_trap_reason (i32.const 0))
    (if (i32.lt_s (local.get $p1) (i32.const 0))
      (then
        (return (i32.const -1))
      )
    )
    (if (i32.lt_s (local.get $p0) (i32.const 1))
      (then
        (return (i32.const 1))
      )
    )
    (if (i32.gt_s (local.get $p0) (i32.const 64))
      (then
        (return (i32.const 1))
      )
    )
    (if (i32.gt_s (local.get $p1) (i32.const 8))
      (then
        (return (i32.const 2))
      )
    )
    (i32.const 0)
  )
  (export "copyFieldsHeaderCode" (func $copyFieldsHeaderCode))

  ;; pure flow: copyArrayRecordsTotalWordsVerdictK3
  (func $copyArrayRecordsTotalWordsVerdictK3 (param $p0 i32) (param $p1 i32) (result i32)
    (local $total i32)
    ;; Audit #08: clear per-invocation trap-reason register at function entry
    (global.set $__fungi_trap_reason (i32.const 0))
    (if (i32.lt_s (local.get $p0) (i32.const 0))
      (then
        (return (i32.const 0))
      )
    )
    (if (i32.lt_s (local.get $p1) (i32.const 1))
      (then
        (return (i32.const -1))
      )
    )
    (if (i32.gt_s (local.get $p1) (i32.const 64))
      (then
        (return (i32.const -1))
      )
    )
    (if (i32.gt_s (local.get $p0) (i32.const 1000000))
      (then
        (return (i32.const -1))
      )
    )
    (local.set $total (call $fungi_checked_mul_i32 (local.get $p0) (local.get $p1)))
    (if (i32.gt_s (local.get $total) (i32.const 1000000))
      (then
        (return (i32.const -1))
      )
    )
    (i32.const 1)
  )
  (export "copyArrayRecordsTotalWordsVerdictK3" (func $copyArrayRecordsTotalWordsVerdictK3))

  ;; pure flow: copyGuestNodeCode
  (func $copyGuestNodeCode (param $p0 i32) (param $p1 i32) (param $p2 i32) (param $p3 i32) (param $p4 i32) (param $p5 i32) (param $p6 i32) (param $p7 i32) (param $p8 i32) (result i32)
    (local $remaining i32)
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
    (if (i32.eq (call $isBinaryFlag (local.get $p2)) (i32.const 0))
      (then
        (return (i32.const -1))
      )
    )
    (if (i32.eq (call $isBinaryFlag (local.get $p3)) (i32.const 0))
      (then
        (return (i32.const -1))
      )
    )
    (if (i32.eq (call $isBinaryFlag (local.get $p4)) (i32.const 0))
      (then
        (return (i32.const -1))
      )
    )
    (if (i32.eq (call $isBinaryFlag (local.get $p5)) (i32.const 0))
      (then
        (return (i32.const -1))
      )
    )
    (if (i32.lt_s (local.get $p8) (i32.const 0))
      (then
        (return (i32.const -1))
      )
    )
    (if (if (result i32) (i32.lt_s (local.get $p7) (i32.const 1)) (then (i32.const 1)) (else (i32.gt_s (local.get $p7) (i32.const 64))))
      (then
        (return (i32.const -1))
      )
    )
    (if (i32.gt_s (local.get $p0) (i32.const 8))
      (then
        (return (i32.const 1))
      )
    )
    (if (i32.gt_s (local.get $p1) (i32.const 4096))
      (then
        (return (i32.const 2))
      )
    )
    (if (i32.eq (local.get $p2) (i32.const 0))
      (then
        (return (i32.const 3))
      )
    )
    (if (i32.eq (local.get $p3) (i32.const 0))
      (then
        (return (i32.const 3))
      )
    )
    (if (i32.eq (local.get $p4) (i32.const 0))
      (then
        (return (i32.const 4))
      )
    )
    (if (i32.eq (local.get $p5) (i32.const 1))
      (then
        (return (i32.const 5))
      )
    )
    (if (i32.lt_s (local.get $p6) (i32.const 0))
      (then
        (return (i32.const 6))
      )
    )
    (if (i32.gt_s (local.get $p6) (local.get $p8))
      (then
        (return (i32.const 6))
      )
    )
    (local.set $remaining (call $fungi_checked_sub_i32 (local.get $p8) (local.get $p6)))
    (if (i32.lt_s (local.get $remaining) (local.get $p7))
      (then
        (return (i32.const 6))
      )
    )
    (i32.const 0)
  )
  (export "copyGuestNodeCode" (func $copyGuestNodeCode))

)