import type { GalerinaValue } from './interpreter.js';
import { signAttestation, type GalerinaAttestation } from './attestation.js';
import { runCore, serveCore, type RuntimeMode, type RuntimeOptions, type RuntimeResult } from './runtime.js';
import type { RunningServer, ServerConfig } from './route-dispatcher.js';

const MODES = new Set<RuntimeMode>(['check-only', 'dev', 'production', 'deterministic']);

export async function run(
  source: string,
  file: string,
  flowName: string,
  args: ReadonlyMap<string, GalerinaValue> = new Map(),
  options: RuntimeOptions = {},
): Promise<RuntimeResult> {
  const rawMode = (options as { readonly mode?: unknown }).mode ?? 'dev';
  if (typeof rawMode !== 'string' || !MODES.has(rawMode as RuntimeMode))
    throw new Error(`Galerina: unknown runtime mode '${String(rawMode)}'`);
  const mode = rawMode as RuntimeMode;
  if (options.cryptoProvider !== undefined || options.cryptoProviderV2 !== undefined)
    return refused(mode, 'caller-supplied crypto callbacks are not admitted by the passive worker boundary');

  const keyPair = options.attestation?.keyPair;
  const workerOptions: RuntimeOptions = {
    ...(options.mode === undefined ? {} : { mode }),
    ...(options.auditFilePath === undefined ? {} : { auditFilePath: options.auditFilePath }),
    ...(options.traceId === undefined ? {} : { traceId: options.traceId }),
    ...(options.port === undefined ? {} : { port: options.port }),
    ...(options.host === undefined ? {} : { host: options.host }),
    ...(options.flowName === undefined ? {} : { flowName: options.flowName }),
    ...(options.deadlineMs === undefined ? {} : { deadlineMs: options.deadlineMs }),
    ...(options.emitSemanticGraph === undefined ? {} : { emitSemanticGraph: options.emitSemanticGraph }),
    ...(options.emitAiGraph === undefined ? {} : { emitAiGraph: options.emitAiGraph }),
    ...(options.emitExecutionPlan === undefined ? {} : { emitExecutionPlan: options.emitExecutionPlan }),
    ...(options.enforceNamingPolicy === undefined ? {} : { enforceNamingPolicy: options.enforceNamingPolicy }),
    ...(options.maxPasswordVerifyBytes === undefined ? {} : { maxPasswordVerifyBytes: options.maxPasswordVerifyBytes }),
    ...(options.grantedEffects === undefined ? {} : { grantedEffects: [...options.grantedEffects] }),
    ...(options.attestation === undefined ? {} : {
      attestation: {
        ...(options.attestation.includeSource === undefined ? {} : { includeSource: options.attestation.includeSource }),
      },
    }),
  };

  try {
    const moduleUrl = new URL('../../../packages/fungi/core/compute-pacing/passive-runtime.mjs', import.meta.url).href;
    const passive = await import(moduleUrl) as {
      runPassiveRuntime(input: {
        runtimeModuleUrl: string;
        source: string;
        file: string;
        flowName: string;
        args: ReadonlyMap<string, GalerinaValue>;
        options: RuntimeOptions;
      }): Promise<unknown>;
    };
    const response = await passive.runPassiveRuntime({
      runtimeModuleUrl: new URL('./runtime.js', import.meta.url).href,
      source,
      file,
      flowName,
      args,
      options: workerOptions,
    });
    if (!response || typeof response !== 'object' || !('kind' in response))
      return refused(mode, 'passive runtime returned an invalid worker response');
    const message = response as { readonly kind: unknown; readonly result?: unknown; readonly message?: unknown };
    if (message.kind !== 'runtime-result' || !validResult(message.result, mode))
      return refused(mode, typeof message.message === 'string' ? message.message : 'passive runtime worker refused');
    const result = message.result;
    if (keyPair !== undefined && result.attestation !== undefined) {
      const signerUrl = new URL('../../../packages/fungi/core/compute-pacing/passive-supervisor.mjs', import.meta.url).href;
      const signer = await import(signerUrl) as {
        runPassiveSlice(kind: 'cpu', operation: () => GalerinaAttestation): Promise<GalerinaAttestation>;
      };
      if (typeof signer.runPassiveSlice !== 'function') return refused(mode, 'passive signing boundary unavailable');
      const attestation = await signer.runPassiveSlice('cpu', () => signAttestation(result.attestation!, keyPair));
      return { ...result, attestation };
    }
    return result;
  } catch {
    return refused(mode, 'passive runtime refused or cancelled the request');
  }
}

export function serve(
  source: string,
  file: string,
  serverConfig: ServerConfig,
  options: RuntimeOptions = {},
): Promise<RunningServer> {
  return serveCore(source, file, serverConfig, options, run);
}

function validResult(value: unknown, mode: RuntimeMode): value is RuntimeResult {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return false;
  const result = value as Partial<RuntimeResult>;
  return typeof result.ok === 'boolean' && result.mode === mode &&
    Array.isArray(result.diagnostics) && Array.isArray(result.governanceDiagnostics) &&
    Array.isArray(result.escapeDiagnostics);
}

function refused(mode: RuntimeMode, message: string): RuntimeResult {
  return {
    ok: false,
    diagnostics: [{ code: 'FUNGI-PASSIVE-RUNTIME-REFUSED', severity: 'error', message }],
    governanceDiagnostics: [],
    escapeDiagnostics: [],
    mode,
  };
}
