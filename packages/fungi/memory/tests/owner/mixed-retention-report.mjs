// Summarise the standalone synthetic mixed-retention observations.
// Measurements are descriptive only and confer no memory authority.
import {readFile} from 'node:fs';
import {pathToFileURL} from 'node:url';

const metrics = ['rss', 'heapUsed', 'external', 'arrayBuffers', 'disk', 'charged'];
const stages = ['start', 'held', 'dropped', 'full'];

// The profile emits flat JSON objects containing only integer values and stage names.
function parseProfileRow(line) {
  if (!line.startsWith('{') || !line.endsWith('}')) return {exit: -1};
  const fields = {};
  const token = /"([A-Za-z]+)":(-?\d+|"[a-z]+")([,}])/uy;
  let position = 1;
  while (position < line.length) {
    token.lastIndex = position;
    const match = token.exec(line);
    if (!match || Object.hasOwn(fields, match[1])) return {exit: -1};
    fields[match[1]] = match[2].startsWith('"') ? match[2].slice(1, -1) : Number(match[2]);
    position = token.lastIndex;
    if (match[3] === '}') return position === line.length ? {exit: 1, fields} : {exit: -1};
  }
  return {exit: -1};
}

export function summariseMixedRetention(text) {
  const rows = [];
  let complete = false;
  let peakSeen = false;
  for (const line of text.split(/\r?\n/u)) {
    if (line.trim() === '') continue;
    if (line === 'Mixed retention observations complete 4096') {
      if (complete) return {exit: -1, reason: 'DUPLICATE_COMPLETION'};
      complete = true;
      continue;
    }
    if (complete) return {exit: -1, reason: 'TRAILING_DATA'};
    const parsed = parseProfileRow(line);
    if (parsed.exit !== 1) return {exit: -1, reason: 'INVALID_JSON'};
    const row = parsed.fields;
    if (row.stage === 'peak') {
      if (peakSeen || row.epoch !== 32 || row.issued !== 4096 || row.exit !== 1
          || rows.length !== 94) return {exit: -1, reason: 'INVALID_PEAK'};
      peakSeen = true;
      continue;
    }
    if (!stages.includes(row.stage)) {
      return {exit: -1, reason: 'INVALID_STAGE'};
    }
    if (metrics.some(key => !Number.isSafeInteger(row[key]) || row[key] < 0)
        || !Number.isSafeInteger(row.epoch) || row.epoch < 1
        || !Number.isSafeInteger(row.issued) || row.issued < 0) {
      return {exit: -1, reason: 'INVALID_MEASUREMENT'};
    }
    const index = rows.length;
    const expectedStage = index < 96 ? ['start', 'held', 'dropped'][index % 3] : 'full';
    const expectedEpoch = index < 96 ? Math.floor(index / 3) + 1 : index - 96 + 33;
    const expectedIssued = index < 96 && expectedStage === 'start' ? (expectedEpoch - 1) * 128 : Math.min(expectedEpoch * 128, 4096);
    if (index >= 100 || row.stage !== expectedStage || row.epoch !== expectedEpoch
        || row.issued !== expectedIssued || (index >= 94 && !peakSeen)) {
      return {exit: -1, reason: 'INVALID_SEQUENCE'};
    }
    rows.push(row);
  }
  if (!complete || rows.length !== 100 || !peakSeen) return {exit: -1, reason: 'INCOMPLETE'};
  const last = rows.at(-1);
  if (last.stage !== 'full' || last.issued !== 4096) return {exit: -1, reason: 'INCOMPLETE'};
  const byStage = {};
  for (const stage of stages) {
    const samples = rows.filter(row => row.stage === stage);
    if (samples.length === 0) return {exit: -1, reason: 'MISSING_STAGE'};
    byStage[stage] = {samples: samples.length};
    for (const key of metrics) {
      const values = samples.map(row => row[key]);
      byStage[stage][key] = {min: Math.min(...values), max: Math.max(...values)};
    }
  }
  return {exit: 1, samples: rows.length, byStage};
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  if (process.argv.length !== 3) {
    console.error('Usage: node mixed-retention-report.mjs <log>');
    process.exitCode = 1;
  } else {
    readFile(process.argv[2], 'utf8', (error, content) => {
      const result = error ? {exit: -1, reason: 'READ_FAILED'} : summariseMixedRetention(content.replace(/^\uFEFF/u, ''));
      console.log(JSON.stringify(result, null, 2));
      process.exitCode = result.exit === 1 ? 0 : 1;
    });
  }
}
