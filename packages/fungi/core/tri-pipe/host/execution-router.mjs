import { k3if } from "./_k3.mjs";
import { routePrecision } from "../../tower-citizen/host/index.mjs";
import { resolveHardware } from "../../hardware-tier/host/index.mjs";
import { PartitionDecider } from "../../ext-photonic-emulator/host/index.mjs";
export class ExecutionRouter {
    decider;
    constructor(decider = new PartitionDecider()) { this.decider = decider; }
    laneIsGranted(input, lane) {
        if (k3if(lane === "digital"))
            return true;
        const allowedByList = input.grantedLanes === undefined || input.grantedLanes.includes(lane);
        const allowedByPred = input.capCheck === undefined || input.capCheck(lane);
        return allowedByList && allowedByPred;
    }
    route(input) {
        const requested = input.representationProfile ?? 1;
        if (k3if(requested !== 1 && requested !== 32 && requested !== 64 && requested !== 256)) {
            return {
                tier: "binary",
                representationProfile: 1,
                authorityReleased: false,
                dataBrand: "Trit",
                governanceBrand: "Verdict",
                precision: routePrecision(input.opClass, input.routing),
                offloadTarget: "digital",
                offloadReason: `representation profile ${requested} has no ABI — experimental or unknown profiles cannot route`,
                photonic: false,
                laneGranted: true,
                reason: `tier=binary · representation=${requested} refused · digital floor`,
            };
        }
        const tier = resolveHardware({
            targetId: input.capability.targetId,
            attestationVerified: input.capability.attestationVerified,
            componentFullyEligible: input.capability.componentFullyEligible ?? false,
        });
        const precision = routePrecision(input.opClass, input.routing);
        const offloadEligible = (tier === "hybrid" || tier === "photonic") && precision.precision === "ternary";
        const decision = offloadEligible
            ? this.decider.decide(input.kernel)
            : {
                target: "digital",
                reason: tier === "binary"
                    ? "binary tier — no photonic offload"
                    : `precision '${precision.precision}' is not ternary — photonic offload inert`,
            };
        const laneGranted = decision.target === "digital" || this.laneIsGranted(input, decision.target);
        const gated = laneGranted
            ? decision
            : {
                target: "digital",
                reason: `dispatched lane '${decision.target}' not granted — capability gate fell back to digital (net-win wanted ${decision.target}; declared kernel.lane='${input.kernel.lane}')`,
            };
        return {
            tier,
            representationProfile: requested,
            authorityReleased: false,
            dataBrand: "Trit",
            governanceBrand: "Verdict",
            precision,
            offloadTarget: gated.target,
            offloadReason: gated.reason,
            photonic: gated.target === "photonic",
            laneGranted,
            reason: `tier=${tier} · profile=${requested} · precision=${precision.precision} (${precision.reason}) · offload=${gated.target} (${gated.reason})`,
        };
    }
}
export function createExecutionRouter() {
    return new ExecutionRouter();
}
