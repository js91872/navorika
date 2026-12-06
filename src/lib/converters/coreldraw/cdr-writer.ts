import { stat } from 'node:fs/promises';
import { join } from 'node:path';
import { createAsanConvertCdrWriter, resolveAsanConvertConfig } from './asanconvert-provider';
import {
  CORALCRAFT_ENGINE_IDENTITY,
  computeExecutableSha256,
  createCoralCraftCdrWriter,
  resolveCoralCraftConfig,
} from './coralcraft-provider';
import type { CdrWriterProvider, CorelCapabilities } from './types';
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
  async convert() {
    throw new Error('No verified native CDR writer is configured.');
  },
};

export function resolveNativeCdrRolloutFlags(env: Record<string, string | undefined> = process.env) {
  const experimentalEnabled =
    env.NAVORIKA_NATIVE_CDR_EXPERIMENTAL === 'true' || env.NAVORIKA_NATIVE_CDR_ENABLED === 'true';
  const coreldrawAcceptanceRequested = env.NAVORIKA_CORELDRAW_ACCEPTANCE_VERIFIED === 'true';
  const publicRequested = env.NAVORIKA_NATIVE_CDR_PUBLIC === 'true';
  return {
    experimentalEnabled,
    coreldrawAcceptanceRequested,
    publicRequested,
  };
}

export async function isAcceptanceBoundToValidatedEngine(
  env: Record<string, string | undefined> = process.env,
): Promise<boolean> {
  const { coreldrawAcceptanceRequested } = resolveNativeCdrRolloutFlags(env);
  if (!coreldrawAcceptanceRequested) return false;
  if (resolveNativeCdrProviderName(env) !== CORALCRAFT_ENGINE_IDENTITY.provider) return false;
  if (env.NAVORIKA_CORELDRAW_ACCEPTED_ENGINE?.trim() !== ACCEPTED_NATIVE_CDR_ENGINE_ID) return false;

  const coralCfg = resolveCoralCraftConfig(env);
  if (coralCfg.cdrVersion !== CORALCRAFT_ENGINE_IDENTITY.defaultCdrVersion) return false;
  if (coralCfg.textMode !== CORALCRAFT_ENGINE_IDENTITY.defaultTextMode) return false;

  const expectedSha = env.NAVORIKA_CORELDRAW_ACCEPTED_BIN_SHA256?.trim().toLowerCase();
  if (expectedSha) {
    if (!/^[0-9a-f]{64}$/.test(expectedSha)) return false;
    const actualSha = await computeExecutableSha256(coralCfg.binaryPath);
    if (!actualSha || actualSha !== expectedSha) return false;
  }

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
  const [engineInstalled, acceptanceBindingValid] = await Promise.all([
    provider.available(),
    isAcceptanceBoundToValidatedEngine(env),
  ]);
  const coralCfg = resolveCoralCraftConfig(env);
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
          ? 'Public native CDR rollout is blocked until CorelDRAW desktop acceptance is verified for the exact validated CoralCraft engine build.'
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
        ? 'Validated non-root sandboxed CoralCraft CDR7 engine is installed locally; native .cdr output remains off until enabled.'
        : 'Native CDR output is disabled and worker binary/sandbox is not active on this host.',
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
        ? `Public native CDR rollout is blocked because the active provider/engine does not match accepted profile "${ACCEPTED_NATIVE_CDR_ENGINE_ID}" (outlines/cdr7).`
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
          ? 'Native CDR requested, but non-root CoralCraft CLI worker or mandatory bwrap/prlimit isolation is unavailable.'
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
      ? `Native CorelDRAW 7 (.cdr) generated via non-root sandboxed ${providerName} engine. Text is converted to editable vector curves (outlines), not live re-typeable text.`
      : providerName === 'coralcraft'
        ? 'Authenticated staging CoralCraft CDR7 engine active (non-root sandbox). Text is converted to editable curves rather than live text; CorelDRAW desktop acceptance remains unverified.'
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
      `Configured native CDR engine (${caps.experimentalCdrProvider}) is unavailable or failed mandatory non-root sandbox checks.`,
      503,
    );
  }

  const { providerName, provider } = getProviderInstance(env);
  const outputPath = join(params.directory, `${safeOutputStem(params.originalName)}.cdr`);
  // Complex PDF preflight parsing (page count, encryption, dimensions) executes inside the
  // isolated provider boundary rather than loading untrusted PDFs into the Node web process.
  const result = await provider.convert(params.inputPath, {
    directory: params.directory,
    outputPath,
    password: params.password,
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
          ? `Native CorelDRAW 7 (.cdr) via sandboxed CoralCraft (${result.version ?? 'cdr7'}). ${curveDisclosure}`
          : `Staging CoralCraft CDR (${result.version ?? 'cdr7'}). ${curveDisclosure} Desktop acceptance unverified.`
        : `Staging CDR via AsanConvert external API (${result.version ?? 'cdr'}).`,
    noticeCode: caps.publicEnabled ? 'native-cdr7-verified' : 'experimental-native-cdr-unverified-desktop',
  };
}
