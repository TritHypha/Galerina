// CPU verification only. Two rows by sixteen columns per block, four
// independent four-lane vectors per row. Preserve ascending k in every lane.
function multiply(type) {
  const op = type + "x4";
  const each = (n, emit) => Array.from({length:n},(_,i)=>emit(i)).join("\n");
  return `
  (func (export "${type}") (param $m i32) (param $n i32) (param $k i32)
    (local $i i32) (local $j i32) (local $t i32) (local $a i32) (local $b i32)
    (local $c i32) (local $nb i32) (local $kb i32) (local $x v128) (local $y v128)
    (local $v v128)
    ${each(8,z=>"(local $s"+z+" v128)")}
    (local.set $nb (i32.shl (local.get $n) (i32.const 2)))
    (local.set $kb (i32.shl (local.get $k) (i32.const 2)))
    (loop $rows
      (local.set $j (i32.const 0))
      (loop $cols
        (local.set $a (i32.mul (local.get $i) (local.get $kb)))
        (local.set $b (i32.add (i32.const 1048576) (local.get $j)))
        (local.set $c (i32.add (i32.const 2097152) (i32.add (i32.mul (local.get $i) (local.get $nb)) (local.get $j))))
        ${each(8,z=>"(local.set $s"+z+" (v128.const i32x4 0 0 0 0))")}
        (local.set $t (local.get $k))
        (loop $inner
          (local.set $x (v128.load32_splat (local.get $a)))
          (local.set $y (v128.load32_splat (i32.add (local.get $a) (local.get $kb))))
${each(4,z=>`
          (local.set $v (v128.load offset=${z*16} (local.get $b)))
          (local.set $s${z} (${op}.add (local.get $s${z}) (${op}.mul (local.get $x) (local.get $v))))
          (local.set $s${z+4} (${op}.add (local.get $s${z+4}) (${op}.mul (local.get $y) (local.get $v))))`)}
          (local.set $a (i32.add (local.get $a) (i32.const 4)))
          (local.set $b (i32.add (local.get $b) (local.get $nb)))
          (br_if $inner (local.tee $t (i32.sub (local.get $t) (i32.const 1)))))
${each(4,z=>`
        (v128.store offset=${z*16} (local.get $c) (local.get $s${z}))
        (v128.store offset=${z*16} (i32.add (local.get $c) (local.get $nb)) (local.get $s${z+4}))`)}
        (br_if $cols (i32.lt_u (local.tee $j (i32.add (local.get $j) (i32.const 64))) (local.get $nb))))
      (br_if $rows (i32.lt_u (local.tee $i (i32.add (local.get $i) (i32.const 2))) (local.get $m)))))`;
}
export const verifier = '(module (memory (export "memory") 48 48)' + multiply("i32") + multiply("f32") + ')\n';
