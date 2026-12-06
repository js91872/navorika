import { basename, dirname, join } from 'node:path';
import { readFile, writeFile } from 'node:fs/promises';
import { assertValidNativeCdrBytes } from './cdr-signature';
import { CORELDRAW_PROCESS_TIMEOUT_MS } from './formats';
import type { CdrWriterProvider } from './types';
import { CorelConversionError } from './validation';

export interface AsanConvertConfig {
  baseUrl: string;
  apiKey: string;
  allowExternalUpload: boolean;
  pollIntervalMs: number;
  maxPollAttempts: number;
  fetchImpl: typeof fetch;
}

export function resolveAsanConvertConfig(
  env: Record<string, string | undefined> = process.env,
  fetchImpl: typeof fetch = fetch,
): AsanConvertConfig {
  return {
    baseUrl: (env.ASANCONVERT_API_BASE_URL?.trim() || 'https://asanconvert.com/api/v1').replace(/\/+$/, ''),
    apiKey: env.ASANCONVERT_API_KEY?.trim() || '',
    allowExternalUpload: env.NAVORIKA_ALLOW_EXTERNAL_CDR_UPLOAD === 'true',
    pollIntervalMs: Math.max(250, Number(env.ASANCONVERT_POLL_INTERVAL_MS) || 1500),
    maxPollAttempts: Math.max(1, Math.min(Number(env.ASANCONVERT_MAX_POLL_ATTEMPTS) || 18, 40)),
    fetchImpl,
  };
}

interface AsanConversionPayload {
  id?: string;
  status?: string;
  download_url?: string;
  error?: string;
  target_version?: string;
  data?: {
    id?: string;
    status?: string;
    download_url?: string;
    error?: string;
    target_version?: string;
  };
}

function unwrapJob(payload: AsanConversionPayload) {
  return {
    id: payload.data?.id ?? payload.id,
    status: (payload.data?.status ?? payload.status ?? '').toLowerCase(),
    downloadUrl: payload.data?.download_url ?? payload.download_url,
    error: payload.data?.error ?? payload.error,
    targetVersion: payload.data?.target_version ?? payload.target_version,
  };
}

export function createAsanConvertCdrWriter(config = resolveAsanConvertConfig()): CdrWriterProvider {
  return {
    async available() {
      return Boolean(config.apiKey && config.allowExternalUpload);
    },

    async convert(inputPath: string, options: Record<string, unknown>) {
      if (!config.allowExternalUpload) {
        throw new CorelConversionError(
          'External third-party upload is disabled. Set NAVORIKA_ALLOW_EXTERNAL_CDR_UPLOAD=true only after privacy review.',
          503,
        );
      }
      if (!config.apiKey) {
        throw new CorelConversionError('ASANCONVERT_API_KEY is not configured.', 503);
      }

      const directory = typeof options.directory === 'string' && options.directory ? options.directory : dirname(inputPath);
      const outputPath = typeof options.outputPath === 'string' && options.outputPath ? options.outputPath : join(directory, 'output.cdr');
      const inputBytes = await readFile(inputPath);

      const form = new FormData();
      form.set('file', new Blob([inputBytes], { type: 'application/pdf' }), basename(inputPath));
      form.set('target_format', 'cdr');
      if (typeof options.targetVersion === 'string' && options.targetVersion) {
        form.set('target_version', options.targetVersion);
      }

      const createResponse = await config.fetchImpl(`${config.baseUrl}/convert`, {
        method: 'POST',
        headers: { Authorization: `Bearer ${config.apiKey}` },
        body: form,
        signal: AbortSignal.timeout(CORELDRAW_PROCESS_TIMEOUT_MS),
      });

      if (!createResponse.ok) {
        throw new CorelConversionError(`AsanConvert API rejected the conversion request (${createResponse.status}).`, 502);
      }

      let job = unwrapJob((await createResponse.json()) as AsanConversionPayload);
      for (let attempt = 0; attempt < config.maxPollAttempts && !job.downloadUrl; attempt += 1) {
        if (job.status === 'failed' || job.status === 'error') {
          throw new CorelConversionError(job.error || 'AsanConvert reported conversion failure.', 422);
        }
        if (job.status === 'completed' || job.status === 'done') {
          break;
        }
        if (!job.id) {
          throw new CorelConversionError('AsanConvert response omitted job ID and download URL.', 502);
        }
        await new Promise((resolve) => setTimeout(resolve, config.pollIntervalMs));
        const pollResponse = await config.fetchImpl(`${config.baseUrl}/conversions/${encodeURIComponent(job.id)}`, {
          headers: { Authorization: `Bearer ${config.apiKey}` },
          signal: AbortSignal.timeout(10_000),
        });
        if (!pollResponse.ok) {
          throw new CorelConversionError(`AsanConvert status polling failed (${pollResponse.status}).`, 502);
        }
        job = unwrapJob((await pollResponse.json()) as AsanConversionPayload);
      }

      if (!job.downloadUrl) {
        throw new CorelConversionError('AsanConvert conversion did not produce a download URL before timeout.', 504);
      }

      const fileResponse = await config.fetchImpl(job.downloadUrl, {
        headers: { Authorization: `Bearer ${config.apiKey}` },
        signal: AbortSignal.timeout(CORELDRAW_PROCESS_TIMEOUT_MS),
      });
      if (!fileResponse.ok) {
        throw new CorelConversionError(`Failed to download converted CDR from AsanConvert (${fileResponse.status}).`, 502);
      }

      const outBytes = new Uint8Array(await fileResponse.arrayBuffer());
      const inspected = assertValidNativeCdrBytes(outBytes);
      await writeFile(outputPath, outBytes);
      return {
        path: outputPath,
        version: job.targetVersion ? `asanconvert:${job.targetVersion}:${inspected.versionCode}` : `asanconvert:${inspected.versionCode}`,
      };
    },
  };
}
