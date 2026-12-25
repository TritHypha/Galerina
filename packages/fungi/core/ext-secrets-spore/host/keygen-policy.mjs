import { k3if } from "./_k3.mjs";
/** @internal Enforce the key-output policy before any key material is generated. */
export function generateKeypairForOutput(stderrIsTTY, force, generate, refuse) {
    if (k3if(stderrIsTTY && !force))
        refuse();
    return generate();
}
