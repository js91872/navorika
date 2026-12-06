import { stat } from 'node:fs/promises';
import { join } from 'node:path';
import { createAsanConvertCdrWriter, resolveAsanConvertConfig } from './asanconvert-provider';
import {
  CORALCRAFT_ENGINE_IDENTITY,
  createCoralCraftCdrWriter,
  resolveCoralCraftConfig,
} from './coralcraft-provider';
import type { CdrWriterProvider, CorelCapabilities, CoralCraftWorkerHealth } from './types';
import { CorelConversionError, safeOutputStem } from './validation';

export type NativeCdrProviderKind = 'coralcraft' | 'asanconvert';

export const ACCEPTED_NATIVE_CDR_ENGINE_ID = `${CORALCRAFT_ENGINE_IDENTITY.provider}:${CORALCRAFT_ENGINE_IDENTITY.upstreamCommit}:${CORALCRAFT_ENGINE_IDENTITY.patchSeries}`;

export interface ExperimentalCdrCapabilities {
  engineInstalled: boolean;
  experimentalEnabled: boolean;
  coreldrawAcceptanceVerified: boolean;
  acceptanceBindingValid: boolean;
  publicEnabled: boolean;
  cdrWrite: boolean;
  experimentalCdrWrite: boolean;
  experimentalCdrProvider: NativeCdrProviderKind | 'none';
  experimentalCdrNote: string;
  textMode: 'outlines' | 'text';
  cdrVersion: 'cdr7';
  acceptedEngineId: string;
}

export type CorelCapabilitiesWithExperimental = Omit<CorelCapabilities, 'cdrWrite'> & {
  cdrWrite: boolean;
} & Partial<ExperimentalCdrCapabilities>;

export const unavailableCdrWriter: CdrWriterProvider = {
  async available() {
    return false;
  },
  async getHealth() {
    return null;
  },
  async convert() {
    throw new Error('No verified native CDR writer is configured.');
  },
};

export function resolveNativeCdrRolloutFlags(env: Record<string, string | undefined> = process.env) {
  // Explicit kill-switch false on either experimental flag overrides stale inherited PM2 env vars.
  const experimentalKilled =
    env.NAVORIKA_NATIVE_CDR_EXPERIMENTAL === 'false' || env.NAVORIKA_NATIVE_CDR_ENABLED === 'false';
  const experimentalEnabled =
    !experimentalKilled &&
    (env.NAVORIKA_NATIVE_CDR_EXPERIMENTAL === 'true' || env.NAVORIKA_NATIVE_CDR_ENABLED === 'true');
  const coreldrawAcceptanceRequested = env.NAVORIKA_CORELDRAW_ACCEPTANCE_VERIFIED === 'true';
  const publicRequested = env.NAVORIKA_NATIVE_CDR_PUBLIC === 'true';
  return {
    experimentalEnabled,
    coreldrawAcceptanceRequested,
    publicRequested,
  };
}

/**
 * Binds production public native CDR rollout to ALL mandatory criteria:
 * - explicit acceptance flag + CoralCraft provider + exact commit & patch series
 * - CDR7 container + outlined curve text mode + reject alpha-mask policy
 * - mandatory 64-hex binary SHA-256 matching live worker health telemetry
 * - real kernel isolation reported by the running non-root worker container
 */
export async function isAcceptanceBoundToValidatedEngine(
  env: Record<string, string | undefined> = process.env,
  workerHealth?: CoralCraftWorkerHealth | null,
): Promise<boolean> {
  const { coreldrawAcceptanceRequested } = resolveNativeCdrRolloutFlags(env);
  if (!coreldrawAcceptanceRequested) return false;
  if (resolveNativeCdrProviderName(env) !== CORALCRAFT_ENGINE_IDENTITY.provider) return false;
  if (env.NAVORIKA_CORELDRAW_ACCEPTED_ENGINE?.trim() !== ACCEPTED_NATIVE_CDR_ENGINE_ID) return false;

  const coralCfg = resolveCoralCraftConfig(env);
  if (coralCfg.cdrVersion !== CORALCRAFT_ENGINE_IDENTITY.defaultCdrVersion) return false;
  if (coralCfg.textMode !== CORALCRAFT_ENGINE_IDENTITY.defaultTextMode) return false;
  if (coralCfg.alphaBitmapPolicy !== CORALCRAFT_ENGINE_IDENTITY.acceptedAlphaPolicy) return false;

  const expectedSha = env.NAVORIKA_CORELDRAW_ACCEPTED_BIN_SHA256?.trim().toLowerCase() ?? '';
  if (!/^[0-9a-f]{64}$/.test(expectedSha)) {
    return false;
  }

  let health = workerHealth;
  if (health === undefined) {
    health = await (createCoralCraftCdrWriter(coralCfg).getHealth?.() ?? Promise.resolve(null));
  }
  if (!health || !health.ok || !health.containerIsolated) return false;
  if (health.uid <= 0 || health.euid <= 0) return false;
  if (health.provider !== CORALCRAFT_ENGINE_IDENTITY.provider) return false;
  if (health.upstreamCommit !== CORALCRAFT_ENGINE_IDENTITY.upstreamCommit) return false;
  if (health.patchSeries !== CORALCRAFT_ENGINE_IDENTITY.patchSeries) return false;
  if (health.cdrVersion !== CORALCRAFT_ENGINE_IDENTITY.defaultCdrVersion) return false;
  if (health.textMode !== CORALCRAFT_ENGINE_IDENTITY.defaultTextMode) return false;
  if (health.alphaBitmapPolicy !== CORALCRAFT_ENGINE_IDENTITY.acceptedAlphaPolicy) return false;
  if (!health.binarySha256 || health.binarySha256.toLowerCase() !== expectedSha) return false;

  return true;
}

export function isNativeCdrFeatureFlagEnabled(env: Record<string, string | undefined> = process.env): boolean {
  const { experimentalEnabled, coreldrawAcceptanceRequested, publicRequested } = resolveNativeCdrRolloutFlags(env);
  return experimentalEnabled || (publicRequested && coreldrawAcceptanceRequested);
}

export function resolveNativeCdrProviderName(env: Record<string, string | undefined> = process.env): NativeCdrProviderKind {
  return env.NAVORIKA_NATIVE_CDR_PROVIDER === 'asanconvert' ? 'asanconvert' : 'coralcraft';
}

export function getProviderInstance(env: Record<string, string | undefined> = process.env): {
  providerName: NativeCdrProviderKind;
  provider: CdrWriterProvider;
} {
  const providerName = resolveNativeCdrProviderName(env);
  if (providerName === 'asanconvert') {
    return { providerName, provider: createAsanConvertCdrWriter(resolveAsanConvertConfig(env)) };
  }
  return { providerName, provider: createCoralCraftCdrWriter(resolveCoralCraftConfig(env)) };
}

export function getConfiguredCdrWriter(env: Record<string, string | undefined> = process.env): {
  enabled: boolean;
  providerName: NativeCdrProviderKind | 'none';
  provider: CdrWriterProvider;
} {
  if (!isNativeCdrFeatureFlagEnabled(env)) {
    return { enabled: false, providerName: 'none', provider: unavailableCdrWriter };
  }
  const { providerName, provider } = getProviderInstance(env);
  return { enabled: true, providerName, provider };
}

export async function getExperimentalCdrCapabilities(
  env: Record<string, string | undefined> = process.env,
  options: { isAuthorizedTester?: boolean } = {},
): Promise<ExperimentalCdrCapabilities> {
  const isAuthorizedTester = options.isAuthorizedTester ?? false;
  const { experimentalEnabled, coreldrawAcceptanceRequested, publicRequested } = resolveNativeCdrRolloutFlags(env);
  const { providerName, provider } = getProviderInstance(env);
  const coralCfg = resolveCoralCraftConfig(env);

  let workerHealth: CoralCraftWorkerHealth | null = null;
  let engineInstalled = false;
  if (providerName === 'coralcraft') {
    workerHealth = await (provider.getHealth?.() ?? Promise.resolve(null));
    engineInstalled = workerHealth !== null;
  } else {
    engineInstalled = await provider.available();
  }

  const acceptanceBindingValid = await isAcceptanceBoundToValidatedEngine(env, workerHealth);
  const coreldrawAcceptanceVerified = coreldrawAcceptanceRequested && acceptanceBindingValid;
  const publicEnabled = publicRequested && coreldrawAcceptanceVerified && engineInstalled;
  const testerExperimentalEnabled = experimentalEnabled && isAuthorizedTester;

  // Never expose staging experimental access or internal worker posture to anonymous public requests.
  if (!publicEnabled && !isAuthorizedTester) {
    return {
      engineInstalled: false,
      experimentalEnabled: false,
      coreldrawAcceptanceVerified,
      acceptanceBindingValid,
      publicEnabled: false,
      cdrWrite: false,
      experimentalCdrWrite: false,
      experimentalCdrProvider: 'none',
      experimentalCdrNote:
        publicRequested && !coreldrawAcceptanceVerified
          ? 'Public native CDR rollout is blocked until CorelDRAW desktop acceptance is verified with an exact engine binary SHA-256 and isolated worker health check.'
          : 'Native CDR output is disabled by default until CorelDRAW desktop acceptance testing is approved. CorelDRAW-ready PDF, SVG, and EPS remain active.',
      textMode: coralCfg.textMode,
      cdrVersion: coralCfg.cdrVersion,
      acceptedEngineId: ACCEPTED_NATIVE_CDR_ENGINE_ID,
    };
  }

  if (!testerExperimentalEnabled && !publicRequested) {
    return {
      engineInstalled,
      experimentalEnabled: false,
      coreldrawAcceptanceVerified,
      acceptanceBindingValid,
      publicEnabled: false,
      cdrWrite: false,
      experimentalCdrWrite: false,
      experimentalCdrProvider: 'none',
      experimentalCdrNote: engineInstalled
        ? 'Validated isolated CoralCraft CDR7 worker service is healthy; native .cdr output remains off until enabled.'
        : 'Native CDR output is disabled and the isolated worker service is not ready.',
      textMode: coralCfg.textMode,
      cdrVersion: coralCfg.cdrVersion,
      acceptedEngineId: ACCEPTED_NATIVE_CDR_ENGINE_ID,
    };
  }

  if (publicRequested && !coreldrawAcceptanceVerified) {
    return {
      engineInstalled,
      experimentalEnabled: testerExperimentalEnabled,
      coreldrawAcceptanceVerified: false,
      acceptanceBindingValid,
      publicEnabled: false,
      cdrWrite: false,
      experimentalCdrWrite: engineInstalled && testerExperimentalEnabled,
      experimentalCdrProvider: engineInstalled && testerExperimentalEnabled ? providerName : 'none',
      experimentalCdrNote: coreldrawAcceptanceRequested
        ? `Public native CDR rollout is blocked because live worker telemetry, SHA-256, or configuration does not match "${ACCEPTED_NATIVE_CDR_ENGINE_ID}" (outlines/cdr7/reject-alpha).`
        : 'Public native CDR rollout is blocked because NAVORIKA_CORELDRAW_ACCEPTANCE_VERIFIED is not set to true.',
      textMode: coralCfg.textMode,
      cdrVersion: coralCfg.cdrVersion,
      acceptedEngineId: ACCEPTED_NATIVE_CDR_ENGINE_ID,
    };
  }

  if (!engineInstalled) {
    return {
      engineInstalled: false,
      experimentalEnabled: testerExperimentalEnabled,
      coreldrawAcceptanceVerified,
      acceptanceBindingValid,
      publicEnabled: false,
      cdrWrite: false,
      experimentalCdrWrite: false,
      experimentalCdrProvider: providerName,
      experimentalCdrNote:
        providerName === 'coralcraft'
          ? 'Native CDR requested, but the isolated non-root CoralCraft Unix-socket worker failed health or authentication checks.'
          : 'Native CDR requested, but AsanConvert credentials or NAVORIKA_ALLOW_EXTERNAL_CDR_UPLOAD=true are missing.',
      textMode: coralCfg.textMode,
      cdrVersion: coralCfg.cdrVersion,
      acceptedEngineId: ACCEPTED_NATIVE_CDR_ENGINE_ID,
    };
  }

  const activeModeEnabled = publicEnabled || testerExperimentalEnabled;
  return {
    engineInstalled: true,
    experimentalEnabled: testerExperimentalEnabled,
    coreldrawAcceptanceVerified,
    acceptanceBindingValid,
    publicEnabled,
    cdrWrite: publicEnabled,
    experimentalCdrWrite: activeModeEnabled,
    experimentalCdrProvider: providerName,
    experimentalCdrNote: publicEnabled
      ? `Native CorelDRAW 7 (.cdr) generated via isolated non-root ${providerName} worker. Text is converted to editable vector curves (outlines), not live re-typeable text.`
      : providerName === 'coralcraft'
        ? 'Authenticated staging CoralCraft CDR7 worker active. Text is converted to editable curves rather than live text; CorelDRAW desktop acceptance remains unverified.'
        : 'Authenticated staging AsanConvert API adapter active. Files are transmitted to external AsanConvert servers.',
    textMode: coralCfg.textMode,
    cdrVersion: coralCfg.cdrVersion,
    acceptedEngineId: ACCEPTED_NATIVE_CDR_ENGINE_ID,
  };
}

export async function convertPdfToExperimentalCdr(params: {
  inputPath: string;
  originalName: string;
  directory: string;
  password?: string;
  isAuthorizedTester?: boolean;
  signal?: AbortSignal;
  env?: Record<string, string | undefined>;
}) {
  const env = params.env ?? process.env;
  const isAuthorizedTester = params.isAuthorizedTester ?? false;
  const caps = await getExperimentalCdrCapabilities(env, { isAuthorizedTester });

  if (!caps.publicEnabled) {
    const flags = resolveNativeCdrRolloutFlags(env);
    if (!flags.experimentalEnabled) {
      throw new CorelConversionError('Native CDR conversion is disabled on this server until explicitly approved.', 403);
    }
    if (!isAuthorizedTester) {
      throw new CorelConversionError(
        'Experimental native CDR conversion is restricted to authenticated staging testers until CorelDRAW desktop acceptance is verified.',
        403,
      );
    }
  }

  if (!caps.engineInstalled || caps.experimentalCdrProvider === 'none') {
    throw new CorelConversionError(
      `Configured native CDR engine (${caps.experimentalCdrProvider}) failed worker health or isolation verification.`,
      503,
    );
  }

  const { providerName, provider } = getProviderInstance(env);
  const outputPath = join(params.directory, `${safeOutputStem(params.originalName)}.cdr`);
  // Complex PDF preflight parsing and CoralCraft execution run strictly inside the
  // isolated non-root Unix-socket worker container, never in root Navorika PM2.
  const result = await provider.convert(params.inputPath, {
    directory: params.directory,
    outputPath,
    password: params.password,
    signal: params.signal,
  });
  const info = await stat(result.path);
  if (!info.size) {
    throw new CorelConversionError('Native CDR conversion produced an empty file.', 500);
  }

  const warnings = result.warnings ?? [];
  const curveDisclosure = 'Text is exported as editable vector curves (outlines), not live text.';

  return {
    path: result.path,
    fileName: `${safeOutputStem(params.originalName)}.cdr`,
    mime: 'application/vnd.corel-draw',
    version: result.version ?? 'cdr7',
    warnings,
    note:
      providerName === 'coralcraft'
        ? caps.publicEnabled
          ? `Native CorelDRAW 7 (.cdr) via isolated CoralCraft worker (${result.version ?? 'cdr7'}). ${curveDisclosure}`
          : `Staging CoralCraft CDR (${result.version ?? 'cdr7'}). ${curveDisclosure} Desktop acceptance unverified.`
        : `Staging CDR via AsanConvert external API (${result.version ?? 'cdr'}).`,
    noticeCode: caps.publicEnabled ? 'native-cdr7-verified' : 'experimental-native-cdr-unverified-desktop',
  };
}
