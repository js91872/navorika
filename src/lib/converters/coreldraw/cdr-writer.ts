import { readFile, stat } from 'node:fs/promises';
import { join } from 'node:path';
import { PDFDocument } from 'pdf-lib';
import { createAsanConvertCdrWriter, resolveAsanConvertConfig } from './asanconvert-provider';
import { createCoralCraftCdrWriter, resolveCoralCraftConfig } from './coralcraft-provider';
import { CORELDRAW_MAX_PDF_PAGES } from './formats';
import type { CdrWriterProvider, CorelCapabilities } from './types';
import { CorelConversionError, safeOutputStem } from './validation';

export type NativeCdrProviderKind = 'coralcraft' | 'asanconvert';

export interface ExperimentalCdrCapabilities {
  engineInstalled: boolean;
  experimentalEnabled: boolean;
  coreldrawAcceptanceVerified: boolean;
  publicEnabled: boolean;
  cdrWrite: boolean;
  experimentalCdrWrite: boolean;
  experimentalCdrProvider: NativeCdrProviderKind | 'none';
  experimentalCdrNote: string;
}

export type CorelCapabilitiesWithExperimental = Omit<CorelCapabilities, 'cdrWrite'> & {
  cdrWrite: boolean;
} & Partial<ExperimentalCdrCapabilities>;

export const unavailableCdrWriter: CdrWriterProvider = {
  async available() { return false; },
  async convert() { throw new Error('No verified native CDR writer is configured.'); },
};

export function resolveNativeCdrRolloutFlags(env: Record<string, string | undefined> = process.env) {
  const experimentalEnabled =
    env.NAVORIKA_NATIVE_CDR_EXPERIMENTAL === 'true' || env.NAVORIKA_NATIVE_CDR_ENABLED === 'true';
  const coreldrawAcceptanceVerified = env.NAVORIKA_CORELDRAW_ACCEPTANCE_VERIFIED === 'true';
  const publicRequested = env.NAVORIKA_NATIVE_CDR_PUBLIC === 'true';
  return {
    experimentalEnabled,
    coreldrawAcceptanceVerified,
    publicRequested,
  };
}

export function isNativeCdrFeatureFlagEnabled(env: Record<string, string | undefined> = process.env): boolean {
  const { experimentalEnabled, coreldrawAcceptanceVerified, publicRequested } = resolveNativeCdrRolloutFlags(env);
  return experimentalEnabled || (publicRequested && coreldrawAcceptanceVerified);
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

export async function getExperimentalCdrCapabilities(env: Record<string, string | undefined> = process.env): Promise<ExperimentalCdrCapabilities> {
  const { experimentalEnabled, coreldrawAcceptanceVerified, publicRequested } = resolveNativeCdrRolloutFlags(env);
  const { providerName, provider } = getProviderInstance(env);
  const engineInstalled = await provider.available();
  const publicEnabled = publicRequested && coreldrawAcceptanceVerified && engineInstalled;
  const activeModeEnabled = engineInstalled && (experimentalEnabled || publicEnabled);

  if (!experimentalEnabled && !publicRequested) {
    return {
      engineInstalled,
      experimentalEnabled: false,
      coreldrawAcceptanceVerified,
      publicEnabled: false,
      cdrWrite: false,
      experimentalCdrWrite: false,
      experimentalCdrProvider: 'none',
      experimentalCdrNote: engineInstalled
        ? 'Patched CoralCraft CDR7 engine is installed locally, but native .cdr output remains disabled until experimental opt-in or approved public rollout.'
        : 'Experimental native CDR output is disabled by default until CorelDRAW acceptance testing is completed.',
    };
  }

  if (publicRequested && !coreldrawAcceptanceVerified) {
    return {
      engineInstalled,
      experimentalEnabled,
      coreldrawAcceptanceVerified: false,
      publicEnabled: false,
      cdrWrite: false,
      experimentalCdrWrite: engineInstalled && experimentalEnabled,
      experimentalCdrProvider: providerName,
      experimentalCdrNote:
        'Public native CDR rollout is blocked because NAVORIKA_CORELDRAW_ACCEPTANCE_VERIFIED is not set to true.',
    };
  }

  if (!engineInstalled) {
    return {
      engineInstalled: false,
      experimentalEnabled,
      coreldrawAcceptanceVerified,
      publicEnabled: false,
      cdrWrite: false,
      experimentalCdrWrite: false,
      experimentalCdrProvider: providerName,
      experimentalCdrNote:
        providerName === 'coralcraft'
          ? 'Native CDR requested, but the sandboxed CoralCraft CLI worker or bwrap/prlimit boundary is unavailable.'
          : 'Native CDR requested, but AsanConvert credentials or NAVORIKA_ALLOW_EXTERNAL_CDR_UPLOAD=true are missing.',
    };
  }

  return {
    engineInstalled: true,
    experimentalEnabled,
    coreldrawAcceptanceVerified,
    publicEnabled,
    cdrWrite: publicEnabled,
    experimentalCdrWrite: activeModeEnabled,
    experimentalCdrProvider: providerName,
    experimentalCdrNote: publicEnabled
      ? `Native CorelDRAW 7 (.cdr) export enabled via sandboxed ${providerName} engine.`
      : providerName === 'coralcraft'
        ? 'Experimental CoralCraft CDR7 engine enabled (text outlined). Validated with libcdr; interactive CorelDRAW desktop acceptance remains unverified.'
        : 'Experimental AsanConvert API adapter enabled. Files are transmitted to external AsanConvert API servers.',
  };
}

export async function convertPdfToExperimentalCdr(params: {
  inputPath: string;
  originalName: string;
  directory: string;
  password?: string;
  env?: Record<string, string | undefined>;
}) {
  const env = params.env ?? process.env;
  const caps = await getExperimentalCdrCapabilities(env);
  if (!caps.publicEnabled && !caps.experimentalEnabled) {
    throw new CorelConversionError('Native CDR conversion is disabled on this server until explicitly approved.', 403);
  }
  if (!caps.engineInstalled || caps.experimentalCdrProvider === 'none') {
    throw new CorelConversionError(`Configured native CDR engine (${caps.experimentalCdrProvider}) is unavailable or lacks mandatory sandbox isolation.`, 503);
  }
  const { providerName, provider } = getProviderInstance(env);

  // Enforce page limit cleanly before invoking native CDR backend.
  const bytes = await readFile(params.inputPath);
  let pageCount = 0;
  try {
    const doc = await PDFDocument.load(bytes, { ignoreEncryption: Boolean(params.password) });
    if (doc.isEncrypted && !params.password) {
      throw new CorelConversionError('Password-protected PDFs require a document password.', 422);
    }
    pageCount = doc.getPageCount();
  } catch (cause) {
    if (cause instanceof CorelConversionError) throw cause;
    throw new CorelConversionError('Could not inspect the uploaded PDF structure safely.', 422);
  }
  if (pageCount > CORELDRAW_MAX_PDF_PAGES) {
    throw new CorelConversionError(`PDF exceeds the ${CORELDRAW_MAX_PDF_PAGES}-page conversion limit (${pageCount} pages).`, 422);
  }

  const outputPath = join(params.directory, `${safeOutputStem(params.originalName)}.cdr`);
  const result = await provider.convert(params.inputPath, {
    directory: params.directory,
    outputPath,
    password: params.password,
  });
  const info = await stat(result.path);
  if (!info.size) {
    throw new CorelConversionError('Native CDR conversion produced an empty file.', 500);
  }

  return {
    path: result.path,
    fileName: `${safeOutputStem(params.originalName)}.cdr`,
    mime: 'application/vnd.corel-draw',
    version: result.version ?? 'cdr7',
    note:
      providerName === 'coralcraft'
        ? caps.publicEnabled
          ? `Generated native CorelDRAW 7 (.cdr) via sandboxed CoralCraft engine (${result.version ?? 'cdr7'}).`
          : `Generated experimental native CDR (${result.version ?? 'cdr7'}) via sandboxed CoralCraft worker (text outlined for compatibility). Interactive CorelDRAW desktop acceptance remains unverified.`
        : `Generated experimental CDR via AsanConvert external API (${result.version ?? 'cdr'}).`,
    noticeCode: caps.publicEnabled ? 'native-cdr7-verified' : 'experimental-native-cdr-unverified-desktop',
  };
}
