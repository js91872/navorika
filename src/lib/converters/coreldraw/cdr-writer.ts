import { stat } from 'node:fs/promises';
import { join } from 'node:path';
import { PDFDocument } from 'pdf-lib';
import { createAsanConvertCdrWriter, resolveAsanConvertConfig } from './asanconvert-provider';
import { createCoralCraftCdrWriter, resolveCoralCraftConfig } from './coralcraft-provider';
import { CORELDRAW_MAX_PDF_PAGES } from './formats';
import type { CdrWriterProvider, CorelCapabilities } from './types';
import { CorelConversionError, safeOutputStem } from './validation';

export type NativeCdrProviderKind = 'coralcraft' | 'asanconvert';

export interface ExperimentalCdrCapabilities {
  experimentalCdrWrite: boolean;
  experimentalCdrProvider: NativeCdrProviderKind | 'none';
  experimentalCdrNote: string;
}

export type CorelCapabilitiesWithExperimental = CorelCapabilities & Partial<ExperimentalCdrCapabilities>;

export const unavailableCdrWriter: CdrWriterProvider = {
  async available() { return false; },
  async convert() { throw new Error('No verified native CDR writer is configured.'); },
};

export function isNativeCdrFeatureFlagEnabled(env: Record<string, string | undefined> = process.env): boolean {
  return env.NAVORIKA_NATIVE_CDR_ENABLED === 'true';
}

export function resolveNativeCdrProviderName(env: Record<string, string | undefined> = process.env): NativeCdrProviderKind {
  return env.NAVORIKA_NATIVE_CDR_PROVIDER === 'asanconvert' ? 'asanconvert' : 'coralcraft';
}

export function getConfiguredCdrWriter(env: Record<string, string | undefined> = process.env): {
  enabled: boolean;
  providerName: NativeCdrProviderKind | 'none';
  provider: CdrWriterProvider;
} {
  if (!isNativeCdrFeatureFlagEnabled(env)) {
    return { enabled: false, providerName: 'none', provider: unavailableCdrWriter };
  }
  const providerName = resolveNativeCdrProviderName(env);
  if (providerName === 'asanconvert') {
    return { enabled: true, providerName, provider: createAsanConvertCdrWriter(resolveAsanConvertConfig(env)) };
  }
  return { enabled: true, providerName, provider: createCoralCraftCdrWriter(resolveCoralCraftConfig(env)) };
}

export async function getExperimentalCdrCapabilities(env: Record<string, string | undefined> = process.env): Promise<ExperimentalCdrCapabilities> {
  const { enabled, providerName, provider } = getConfiguredCdrWriter(env);
  if (!enabled) {
    return {
      experimentalCdrWrite: false,
      experimentalCdrProvider: 'none',
      experimentalCdrNote: 'Experimental native CDR output is disabled by default until CorelDRAW acceptance testing is completed.',
    };
  }
  const available = await provider.available();
  if (!available) {
    return {
      experimentalCdrWrite: false,
      experimentalCdrProvider: providerName,
      experimentalCdrNote:
        providerName === 'coralcraft'
          ? 'NAVORIKA_NATIVE_CDR_ENABLED=true, but the isolated CoralCraft CLI binary is missing or not executable.'
          : 'NAVORIKA_NATIVE_CDR_ENABLED=true, but AsanConvert credentials or NAVORIKA_ALLOW_EXTERNAL_CDR_UPLOAD=true are missing.',
    };
  }
  return {
    experimentalCdrWrite: true,
    experimentalCdrProvider: providerName,
    experimentalCdrNote:
      providerName === 'coralcraft'
        ? 'Experimental CoralCraft CDR7 writer enabled. Validated with libcdr; interactive CorelDRAW desktop acceptance remains unverified.'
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
  const { enabled, providerName, provider } = getConfiguredCdrWriter(env);
  if (!enabled) {
    throw new CorelConversionError('Experimental native CDR conversion is disabled on this server.', 403);
  }
  if (!(await provider.available())) {
    throw new CorelConversionError(`Configured native CDR provider (${providerName}) is unavailable.`, 503);
  }

  // Enforce page limit cleanly before invoking native CDR backend.
  const { readFile } = await import('node:fs/promises');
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
        ? `Generated experimental native CDR (${result.version ?? 'cdr7'}) via isolated CoralCraft worker (text outlined for broader viewer/editor compatibility). Interactive CorelDRAW desktop opening/editing requires manual acceptance verification.`
        : `Generated experimental CDR via AsanConvert external API (${result.version ?? 'cdr'}).`,
    noticeCode: 'experimental-native-cdr-unverified-desktop',
  };
}
