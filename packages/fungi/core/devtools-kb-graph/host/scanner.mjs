// =============================================================================
// scanner.mjs — scans .md files in ../ZTF-Knowledge-Bases/, extracts metadata
// and cross-references between documents (zero-trust WASM).
// =============================================================================

import { readdirSync, readFileSync, statSync } from "node:fs";
import { join, basename, extname } from "node:path";
import {
  maskPolicy,
  scanPolicy,
  redactPolicy,
  k3if,
  trimStr,
  createStringSet,
  withUtf16,
  shouldSkipDirEntry,
  endsWithMd,
  isExternalUrl,
  replaceAllMatchesWasm,
} from "./_k3.mjs";

const LAYER_LABELS = Object.freeze(["Layer 0", "Layer 1", "Layer 2A", "Layer 2B", "Layer 3"]);

function extractId(filePath) {
  return basename(filePath, extname(filePath));
}

function scrubTitlePaths(rawTitle) {
  const afterWin = replaceAllMatchesWasm(
    redactPolicy,
    rawTitle,
    (base, len, from) => redactPolicy.nextTitleWinPathStart(base, len, from),
    (base, len, start) => redactPolicy.titleWinPathEnd(base, len, start),
    "<path>",
  );
  return replaceAllMatchesWasm(
    redactPolicy,
    afterWin,
    (base, len, from) => redactPolicy.nextTitleWwwPathStart(base, len, from),
    (base, len, start) => redactPolicy.titleWwwPathEnd(base, len, start),
    "<path>",
  );
}

// Mask fenced code blocks and inline backtick code spans using zero-import WASM.
function maskCodeRegions(content) {
  const lines = content.split("\n");
  let openChar = 0;
  let openLen = 0;
  for (let i = 0; i < lines.length; i += 1) {
    const line = lines[i] ?? "";
    if (k3if(openChar === 0)) {
      const marker = withUtf16(maskPolicy, line, (base, len) => {
        const ch = maskPolicy.fenceMarkerChar(base, len);
        if (ch === 0) return null;
        return { ch, n: maskPolicy.fenceMarkerLen(base, len) };
      });
      if (marker !== null) {
        openChar = marker.ch;
        openLen = marker.n;
        lines[i] = "";
      }
      continue;
    }
    const closes = withUtf16(
      maskPolicy,
      line,
      (base, len) => maskPolicy.isFenceCloseLineK3(base, len, openChar, openLen) === 1,
    );
    lines[i] = "";
    if (closes) {
      openChar = 0;
      openLen = 0;
    }
  }
  const joined = lines.join("\n");
  return replaceAllMatchesWasm(
    maskPolicy,
    joined,
    (base, len, from) => maskPolicy.nextInlineCodeSpanStart(base, len, from),
    (base, len, start) => maskPolicy.inlineCodeSpanEnd(base, len, start),
    (_s, start, end) => " ".repeat(end - start),
  );
}

function scanDocument(fromId, content) {
  // Stage raw content once for metadata, wordCount, FUNGI codes, and raw mentions.
  const rawResult = withUtf16(scanPolicy, content, (base, len) => {
    // Title
    const hStart = scanPolicy.headingCaptureStart(base, len);
    const rawHeading = hStart >= 0
      ? content.slice(hStart, scanPolicy.headingCaptureEnd(base, len, hStart))
      : "";
    const title = scrubTitlePaths(trimStr(rawHeading) || fromId);

    // Version
    const vStart = scanPolicy.versionCaptureStart(base, len);
    const version = vStart >= 0
      ? trimStr(content.slice(vStart, scanPolicy.versionCaptureEnd(base, len, vStart)))
      : undefined;

    // Status
    const sStart = scanPolicy.statusCaptureStart(base, len);
    const status = sStart >= 0
      ? trimStr(content.slice(sStart, scanPolicy.statusCaptureEnd(base, len, sStart)))
      : undefined;

    // Layer
    const lCode = scanPolicy.layerMatchCode(base, len);
    const layer = lCode >= 0 && lCode < LAYER_LABELS.length ? LAYER_LABELS[lCode] : undefined;

    // Word count
    const wordCount = scanPolicy.countWords(base, len);

    // FUNGI codes
    const lnlCodesSet = createStringSet();
    let fPos = scanPolicy.nextFungiCodeStart(base, len, 0);
    while (fPos >= 0) {
      const fEnd = scanPolicy.fungiCodeEnd(base, len, fPos);
      lnlCodesSet.add(content.slice(fPos, fEnd));
      fPos = scanPolicy.nextFungiCodeStart(base, len, fEnd);
    }
    const lnlCodes = lnlCodesSet.toArray().sort(); // perf-allow: loop-sort — sorts this document's own FUNGI-code set, distinct per iteration (not loop-invariant)

    // Backtick mentions (raw text)
    const backtickMentions = [];
    let bPos = scanPolicy.nextBacktickMdStart(base, len, 0);
    while (bPos >= 0) {
      const bEnd = scanPolicy.backtickMdEnd(base, len, bPos);
      backtickMentions.push(content.slice(bPos + 1, bEnd - 1));
      bPos = scanPolicy.nextBacktickMdStart(base, len, bEnd);
    }

    // See: mentions (raw text)
    const seeMentions = [];
    let seePos = scanPolicy.nextSeeMdStart(base, len, 0);
    while (seePos >= 0) {
      const capStart = scanPolicy.seeMdCaptureStart(base, len, seePos);
      const seeEnd = scanPolicy.seeMdEnd(base, len, seePos);
      seeMentions.push(content.slice(capStart, seeEnd));
      seePos = scanPolicy.nextSeeMdStart(base, len, seeEnd);
    }

    return { title, version, status, layer, wordCount, lnlCodes, backtickMentions, seeMentions };
  });

  // Hyperlink and wikilink extraction reads the masked copy.
  const linkable = maskCodeRegions(content);
  const { mdLinks, wikilinks } = withUtf16(scanPolicy, linkable, (base, len) => {
    const foundLinks = [];
    let mPos = scanPolicy.nextMdLinkStart(base, len, 0);
    while (mPos >= 0) {
      const tEnd = scanPolicy.mdLinkTextEnd(base, len, mPos);
      const targetStart = scanPolicy.mdLinkTargetStart(base, len, mPos);
      const targetEnd = scanPolicy.mdLinkTargetEnd(base, len, mPos);
      const mEnd = scanPolicy.mdLinkEnd(base, len, mPos);
      foundLinks.push([linkable.slice(mPos + 1, tEnd), linkable.slice(targetStart, targetEnd)]);
      mPos = scanPolicy.nextMdLinkStart(base, len, mEnd);
    }

    const foundWiki = [];
    let wPos = scanPolicy.nextWikilinkStart(base, len, 0);
    while (wPos >= 0) {
      const wEnd = scanPolicy.wikilinkEnd(base, len, wPos);
      foundWiki.push(linkable.slice(wPos + 2, wEnd - 2));
      wPos = scanPolicy.nextWikilinkStart(base, len, wEnd);
    }

    return { mdLinks: foundLinks, wikilinks: foundWiki };
  });

  // Assemble edges in exact legacy order: mdLinks -> backtick -> See -> wikilinks.
  const edges = [];
  const seen = createStringSet();
  function addEdge(toFile, linkText, kind) {
    const toId = basename(toFile, ".md");
    if (k3if(toId === fromId)) return;
    const key = `${fromId}→${toId}`;
    if (k3if(seen.has(key))) return;
    seen.add(key);
    edges.push({ from: fromId, to: toId, linkText: trimStr(linkText), kind });
  }

  for (const [linkText, target] of mdLinks) {
    if (isExternalUrl(target)) continue;
    if (endsWithMd(target)) addEdge(target, linkText || target, "link");
  }
  for (const fileName of rawResult.backtickMentions) {
    addEdge(fileName, fileName, "mention");
  }
  for (const fileName of rawResult.seeMentions) {
    addEdge(fileName, `See: ${fileName}`, "mention");
  }
  for (const wikiId of wikilinks) {
    addEdge(`${wikiId}.md`, `[[${wikiId}]]`, "mention");
  }

  return {
    title: rawResult.title,
    version: rawResult.version,
    status: rawResult.status,
    layer: rawResult.layer,
    wordCount: rawResult.wordCount,
    lnlCodes: rawResult.lnlCodes,
    edges,
  };
}

function collectMarkdownFiles(dir) {
  const out = [];
  for (const entry of readdirSync(dir, { withFileTypes: true })) {
    const isDir = entry.isDirectory();
    if (shouldSkipDirEntry(entry.name, isDir)) continue;
    const full = join(dir, entry.name);
    if (k3if(isDir)) out.push(...collectMarkdownFiles(full));
    else if (endsWithMd(entry.name)) out.push(full);
  }
  return out;
}

export function scanKBDirectory(kbDir) {
  const files = collectMarkdownFiles(kbDir).sort();
  const docs = [];
  const edges = [];

  for (const filePath of files) {
    const id = extractId(filePath);
    let content;
    let stat;
    try {
      content = readFileSync(filePath, "utf8"); // perf-allow: loop-sync-io — one-shot KB .md dir scan, reads a different file each iteration (N = doc count)
      stat = statSync(filePath); // perf-allow: loop-sync-io — one-shot KB .md dir scan, stats a different file each iteration (N = doc count)
    } catch {
      continue;
    }

    const scanned = scanDocument(id, content);
    docs.push({
      id,
      path: filePath,
      title: scanned.title,
      version: scanned.version,
      layer: scanned.layer,
      status: scanned.status,
      wordCount: scanned.wordCount,
      lnlCodes: scanned.lnlCodes,
      lastModified: stat.mtime,
    });
    edges.push(...scanned.edges);
  }

  return { docs, edges };
}
