// Run the local RD-3998 experiments and print a summary. The default is never changed.
import { runAutoPrizeExperiments } from "./index.mjs";

const result = runAutoPrizeExperiments({ authorize: () => 1 });
const summary = {
  verdict: result.verdict,
  exit: result.exit,
  reason: result.reason,
  selectedDefault: result.selectedDefault,
  defaultChanged: result.defaultChanged,
  fullPromotion: result.fullPromotion,
  experiments: (result.experiments ?? []).map(e => ({
    name: e.name,
    verdict: e.verdict,
    initial: e.initial,
    confirmation: e.confirmation,
  })),
};
console.log(JSON.stringify(summary, null, 2));
if (result.reason !== "experiment-review") process.exitCode = 1;
