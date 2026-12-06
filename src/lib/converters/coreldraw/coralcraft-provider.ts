import { readFileSync } from 'node:fs';
import { constants } from 'node:fs';
import { access, lstat, readFile, writeFile } from 'node:fs/promises';
import http from 'node:http';
import { dirname, isAbsolute, join, resolve, sep } from 'node:path';
import { assertValidNativeCdrBytes } from './cdr-signature';
import { CORELDRAW_MAX_OUTPUT_BYTES, CORELDRAW_MAX_UPLOAD_BYTES, CORELDRAW_PROCESS_TIMEOUT_MS } from './formats';
import type { CdrWriterProvider, CoralCraftWorkerHealth } from './types';
import { CorelConversionError } from './validation';

export type CoralCraftTextMode = 'outlines' | 'text';
export type CoralCraftCdrVersion = 'cdr7';
export type AlphaBitmapPolicy = 'reject' | 'warn';

export const CORALCRAFT_ENGINE_IDENTITY = {
  provider: 'coralcraft',
  upstreamCommit: 'b1a563bd09221c15c3491015f0e414a1d9ce9adb',
  patchSeries: 'phase3-0001-0004',
  defaultCdrVersion: 'cdr7' as const,
  defaultTextMode: 'outlines' as const,
  acceptedAlphaPolicy: 'reject' as const,
};

const MIN_WORKER_TOKEN_LENGTH = 24;
const HEALTH_TIMEOUT_MS = 2_500;

export interface CoralCraftProviderConfig {
  socketPath: string;
  workerToken: string;
  timeoutMs: number;
  maxOutputBytes: number;
  textMode: CoralCraftTextMode;
  cdrVersion: CoralCraftCdrVersion;
  alphaBitmapPolicy: AlphaBitmapPolicy;
}

function readTokenFromEnv(env: Record<string, string | undefined>): string {
  const tokenFile = env.NAVORIKA_CORALCRAFT_WORKER_TOKEN_FILE?.trim();
  if (tokenFile) {
    try {
      const val = readFileSync(tokenFile, 'utf8').trim();
      if (val) return val;
    } catch {
      // Fail closed when token file cannot be read
      return '';
    }
  }
  return env.NAVORIKA_CORALCRAFT_WORKER_TOKEN?.trim() || '';
}

export function resolveCoralCraftConfig(
  env: Record<string, string | undefined> = process.env,
): CoralCraftProviderConfig {
  const socketPath = env.NAVORIKA_CORALCRAFT_SOCKET_PATH?.trim() || '/run/navorika-coralcraft/coralcraft.sock';
  const workerToken = readTokenFromEnv(env);
  const timeoutMs = Number(env.NAVORIKA_CORALCRAFT_TIMEOUT_MS) || CORELDRAW_PROCESS_TIMEOUT_MS;
  const maxOutputMb = Number(env.NAVORIKA_CORALCRAFT_MAX_OUTPUT_MB) || 60;
  // Lock CDR version to CDR7 and default text mode to outlined vector curves.
  const cdrVersion: CoralCraftCdrVersion = 'cdr7';
  const textMode: CoralCraftTextMode = env.NAVORIKA_CORALCRAFT_TEXT_MODE === 'text' ? 'text' : 'outlines';
  const alphaBitmapPolicy: AlphaBitmapPolicy =
    env.NAVORIKA_CORALCRAFT_ALPHA_BITMAP_POLICY === 'warn' ? 'warn' : 'reject';

  return {
    socketPath,
    workerToken,
    timeoutMs: Math.max(5_000, Math.min(timeoutMs, 60_000)),
    maxOutputBytes: Math.min(Math.max(1, Math.min(maxOutputMb, 64)) * 1024 * 1024, CORELDRAW_MAX_OUTPUT_BYTES),
    textMode,
    cdrVersion,
    alphaBitmapPolicy,
  };
}

function isValidLocalUnixSocketPath(candidate: string): boolean {
  if (!candidate || !isAbsolute(candidate)) return false;
  if (/^[a-z]+:\/\//i.test(candidate)) return false;
  return true;
}

async function socketExists(socketPath: string): Promise<boolean> {
  if (!isValidLocalUnixSocketPath(socketPath)) return false;
  try {
    const st = await lstat(socketPath);
    if (!st.isSocket()) return false;
    await access(socketPath, constants.R_OK | constants.W_OK);
    return true;
  } catch {
    return false;
  }
}

function assertPathInsideDir(candidate: string, parentDir: string, label: string): string {
  const resolvedParent = resolve(parentDir);
  const resolvedCandidate = resolve(candidate);
  if (resolvedCandidate !== resolvedParent && !resolvedCandidate.startsWith(`${resolvedParent}${sep}`)) {
    throw new CorelConversionError(`Refused ${label} path outside isolated job workspace.`, 400);
  }
  return resolvedCandidate;
}

function sanitizeWorkerError(raw: string, jobDir: string, secrets: Array<string | undefined>): string {
  let clean = raw.replaceAll(jobDir, '[job]').replace(/[\r\n\t]+/g, ' ').trim();
  for (const s of secrets) {
    if (s && s.length > 0) {
      clean = clean.replaceAll(s, '[redacted]');
    }
  }
  clean = clean.replace(/"password"\s*:\s*"[^"]*"/gi, '"password":"[redacted]"');
  return clean.slice(-300);
}

async function unixSocketRequest(params: {
  socketPath: string;
  method: 'GET' | 'POST';
  path: '/health' | '/convert';
  workerToken: string;
  body?: Buffer;
  timeoutMs: number;
  maxResponseBytes: number;
  signal?: AbortSignal;
}): Promise<{ status: number; headers: http.IncomingHttpHeaders; body: Buffer }> {
  return new Promise((resolvePromise, reject) => {
    if (params.signal?.aborted) {
      reject(new CorelConversionError('Conversion cancelled before reaching worker.', 499));
      return;
    }

    const reqHeaders: Record<string, string | number> = {
      Host: 'localhost',
      'X-Worker-Token': params.workerToken,
      Connection: 'close',
    };
    if (params.body) {
      reqHeaders['Content-Type'] = 'application/json';
      reqHeaders['Content-Length'] = params.body.byteLength;
    }

    let settled = false;
    const req = http.request(
      {
        socketPath: params.socketPath,
        method: params.method,
        path: params.path,
        headers: reqHeaders,
      },
      (res) => {
        const chunks: Buffer[] = [];
        let total = 0;
        res.on('data', (chunk: Buffer) => {
          total += chunk.byteLength;
          if (total > params.maxResponseBytes) {
            if (!settled) {
              settled = true;
              req.destroy();
              reject(new CorelConversionError('Worker response exceeds the bounded 60 MB size limit.', 413));
            }
            return;
          }
          chunks.push(chunk);
        });
        res.on('end', () => {
          if (settled) return;
          settled = true;
          clearTimeout(timer);
          if (params.signal && onAbort) params.signal.removeEventListener('abort', onAbort);
          resolvePromise({
            status: res.statusCode ?? 500,
            headers: res.headers,
            body: Buffer.concat(chunks),
          });
        });
      },
    );

    const cleanupListeners = () => {
      clearTimeout(timer);
      if (params.signal && onAbort) params.signal.removeEventListener('abort', onAbort);
    };

    const timer = setTimeout(() => {
      if (settled) return;
      settled = true;
      cleanupListeners();
      req.destroy();
      reject(new CorelConversionError('Native CDR conversion exceeded the worker processing timeout.', 408));
    }, params.timeoutMs);

    const onAbort = () => {
      if (settled) return;
      settled = true;
      cleanupListeners();
      req.destroy();
      reject(new CorelConversionError('Conversion request was cancelled cleanly.', 499));
    };

    if (params.signal) {
      params.signal.addEventListener('abort', onAbort, { once: true });
    }

    req.on('error', (error) => {
      if (settled) return;
      settled = true;
      cleanupListeners();
      reject(new CorelConversionError(`CoralCraft worker service unavailable: ${error.message}`, 503));
    });

    if (params.body) {
      req.write(params.body);
    }
    req.end();
  });
}

function isValidWorkerHealthPayload(raw: unknown): raw is CoralCraftWorkerHealth {
  if (!raw || typeof raw !== 'object') return false;
  const h = raw as Partial<CoralCraftWorkerHealth>;
  return (
    h.ok === true &&
    h.containerIsolated === true &&
    typeof h.uid === 'number' &&
    h.uid > 0 &&
    typeof h.euid === 'number' &&
    h.euid > 0 &&
    h.nonRoot === true &&
    h.noNewPrivs === true &&
    h.capEffZero === true &&
    h.memoryLimitValid === true &&
    h.pidsLimitValid === true &&
    h.readOnlyRoot === true &&
    typeof h.binarySha256 === 'string' &&
    /^[0-9a-f]{64}$/.test(h.binarySha256)
  );
}

export async function queryCoralCraftWorkerHealth(
  config = resolveCoralCraftConfig(),
): Promise<CoralCraftWorkerHealth | null> {
  if (config.workerToken.length < MIN_WORKER_TOKEN_LENGTH) return null;
  if (!(await socketExists(config.socketPath))) return null;

  try {
    const res = await unixSocketRequest({
      socketPath: config.socketPath,
      method: 'GET',
      path: '/health',
      workerToken: config.workerToken,
      timeoutMs: HEALTH_TIMEOUT_MS,
      maxResponseBytes: 64 * 1024,
    });
    if (res.status !== 200) return null;
    const parsed = JSON.parse(res.body.toString('utf8')) as unknown;
    return isValidWorkerHealthPayload(parsed) ? parsed : null;
  } catch {
    return null;
  }
}

function parseWarningsHeader(rawHeader: string | string[] | undefined): string[] {
  const val = Array.isArray(rawHeader) ? rawHeader[0] : rawHeader;
  if (!val) return [];
  try {
    const parsed = JSON.parse(Buffer.from(val, 'base64').toString('utf8')) as unknown;
    return Array.isArray(parsed) ? parsed.filter((x): x is string => typeof x === 'string' && x.length > 0) : [];
  } catch {
    return [];
  }
}

/**
 * Pure Unix-socket client for the independent non-root CoralCraft worker container.
 * Root PM2 never executes coralcraft-cli locally and never parses untrusted uploaded PDFs directly.
 */
export function createCoralCraftCdrWriter(config = resolveCoralCraftConfig()): CdrWriterProvider {
  return {
    async getHealth() {
      return queryCoralCraftWorkerHealth(config);
    },

    async available() {
      const health = await queryCoralCraftWorkerHealth(config);
      return health !== null;
    },

    async convert(inputPath: string, options: Record<string, unknown>) {
      if (config.workerToken.length < MIN_WORKER_TOKEN_LENGTH) {
        throw new CorelConversionError('CoralCraft worker authentication secret is not configured.', 503);
      }
      if (!(await socketExists(config.socketPath))) {
        throw new CorelConversionError('Isolated CoralCraft worker socket is unavailable.', 503);
      }

      const health = await queryCoralCraftWorkerHealth(config);
      if (!health) {
        throw new CorelConversionError(
          'CoralCraft worker failed health, authentication, or container isolation checks.',
          503,
        );
      }

      const rawDir = typeof options.directory === 'string' && options.directory ? options.directory : dirname(inputPath);
      const directory = resolve(rawDir);
      const safeInputPath = assertPathInsideDir(inputPath, directory, 'input');
      const rawOutputPath =
        typeof options.outputPath === 'string' && options.outputPath ? options.outputPath : join(directory, 'output.cdr');
      const safeOutputPath = assertPathInsideDir(rawOutputPath, directory, 'output');

      const requestedTextMode: CoralCraftTextMode = options.textMode === 'text' ? 'text' : config.textMode;
      const password =
        typeof options.password === 'string' && options.password.length > 0 ? options.password : undefined;
      const signal = options.signal instanceof AbortSignal ? options.signal : undefined;

      const pdfBytes = await readFile(safeInputPath);
      if (!pdfBytes.byteLength || pdfBytes.byteLength > CORELDRAW_MAX_UPLOAD_BYTES) {
        throw new CorelConversionError('Uploaded PDF is empty or exceeds the 15 MB conversion limit.', 413);
      }

      const payloadBuffer = Buffer.from(
        JSON.stringify({
          originalName: 'input.pdf',
          pdfBase64: pdfBytes.toString('base64'),
          password,
          textMode: requestedTextMode,
          cdrVersion: 'cdr7',
          alphaBitmapPolicy: config.alphaBitmapPolicy,
        }),
        'utf8',
      );

      let response: { status: number; headers: http.IncomingHttpHeaders; body: Buffer };
      try {
        response = await unixSocketRequest({
          socketPath: config.socketPath,
          method: 'POST',
          path: '/convert',
          workerToken: config.workerToken,
          body: payloadBuffer,
          timeoutMs: config.timeoutMs,
          maxResponseBytes: config.maxOutputBytes,
          signal,
        });
      } catch (err) {
        if (err instanceof CorelConversionError) {
          throw new CorelConversionError(
            sanitizeWorkerError(err.message, directory, [config.workerToken, password]),
            err.status,
          );
        }
        throw err;
      }

      if (response.status !== 200) {
        let errorMsg = `CoralCraft worker rejected the request (HTTP ${response.status}).`;
        try {
          const parsed = JSON.parse(response.body.toString('utf8')) as { error?: string };
          if (typeof parsed.error === 'string' && parsed.error.trim()) {
            errorMsg = /cdr_curve_points/.test(parsed.error)
              ? 'This PDF contains a shape that is too complex for native CDR7. Choose CorelDRAW-ready PDF or SVG.'
              : sanitizeWorkerError(parsed.error, directory, [config.workerToken, password]);
          }
        } catch {
          // Ignore non-JSON error body cleanly
        }
        throw new CorelConversionError(errorMsg, response.status >= 400 && response.status < 600 ? response.status : 502);
      }

      const cdrBytes = new Uint8Array(response.body);
      const inspection = assertValidNativeCdrBytes(cdrBytes);
      const warnings = parseWarningsHeader(response.headers['x-conversion-warnings']);
      await writeFile(safeOutputPath, cdrBytes);

      const headerVer = Array.isArray(response.headers['x-cdr-version'])
        ? response.headers['x-cdr-version'][0]
        : response.headers['x-cdr-version'];

      return {
        path: safeOutputPath,
        version: headerVer || `cdr7:${inspection.versionCode}`,
        warnings,
      };
    },
  };
}
