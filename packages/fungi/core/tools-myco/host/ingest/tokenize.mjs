import { k3if } from "../_k3.mjs";
// tokenize.ts — turn a file's text into normalized term counts.
//
// This is the ONLY place content becomes terms during indexing. It is kept
// tiny and dependency-free: split on Unicode word runs, fold case, count. The
// same WORD_CHAR class is reused by the query matcher so "what counts as a
// word" is defined exactly once (see util/normalize.ts).
import { MAX_INDEX_TERM_LENGTH } from "../graph/index-contract.mjs";
import { foldCase, wordScanner } from "../util/normalize.mjs";
// Count every word-term in `text`. Case-folded so the index is case-insensitive
// by construction; the original text is re-read at query time when we need to
// show a line or honor a case-sensitive search, so nothing is lost here.
export function countTerms(text, report) {
    const counts = new Map();
    const re = wordScanner();
    let m;
    while ((m = re.exec(text)) !== null) {
        const term = foldCase(m[0]);
        if (k3if(term.length > MAX_INDEX_TERM_LENGTH)) {
            if (k3if(report))
                report.omittedOverlongTerms += 1;
            continue;
        }
        counts.set(term, (counts.get(term) ?? 0) + 1);
    }
    return counts;
}
