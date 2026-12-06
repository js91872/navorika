import { spawn } from 'node:child_process';
import { createHash } from 'node:crypto';
import { constants } from 'node:fs';
import { access, lstat, readFile, rm } from 'node:fs/promises';
import { dirname, join, resolve, sep } from 'node:path';
import { assertValidNativeCdrBytes } from './cdr-signature';
import { CORELDRAW_MAX_PDF_PAGES, CORELDRAW_PROCESS_TIMEOUT_MS } from './formats';
import type { CdrWriterProvider } from './types';
import { CorelConversionError } from './validation';

export type CoralCraftTextMode = 'outlines' | 'text';
export type CoralCraftCdrVersion = 'cdr7';
export type CoralCraftSandboxMode = 'bwrap' | 'container' | 'invalid';
export type AlphaBitmapPolicy = 'reject' | 'warn';

export const CORALCRAFT_ENGINE_IDENTITY = {
  provider: 'coralcraft',
  upstreamCommit: 'b1a563bd09221c15c3491015f0e414a1d9ce9adb',
  patchSeries: 'phase2-0001-0003',
  defaultCdrVersion: 'cdr7' as const,
  defaultTextMode: 'outlines' as const,
};

export interface CoralCraftProviderConfig {
  binaryPath: string;
  timeoutMs: number;
  maxMemoryBytes: number;
  maxVirtualMemoryBytes: number;
  maxOutputBytes: number;
  textMode: CoralCraftTextMode;
  cdrVersion: CoralCraftCdrVersion;
  sandboxMode: CoralCraftSandboxMode;
  containerized: boolean;
  alphaBitmapPolicy: AlphaBitmapPolicy;
  workerUid: number;
  workerEuid: number;
  expectedUid?: number;
  requireContainerMemoryLimit: boolean;
}

export interface CoralCraftPdfPreflight {
  pages: number;
  pageInfo: Array<{ width: number; height: number; rotation?: number }>;
}

interface CliStepLine {
  command?: string;
  step?: string;
  result?: Record<string, unknown>;
}

const MAX_PDF_DIMENSION_PT = 20_000;

export function resolveCoralCraftConfig(
  env: Record<string, string | undefined> = process.env,
): CoralCraftProviderConfig {
  const binaryPath = env.NAVORIKA_CORALCRAFT_BIN?.trim() || '/usr/local/bin/coralcraft-cli';
  const timeoutMs = Number(env.NAVORIKA_CORALCRAFT_TIMEOUT_MS) || CORELDRAW_PROCESS_TIMEOUT_MS;
  const maxMemoryMb = Number(env.NAVORIKA_CORALCRAFT_MAX_MEM_MB) || 512;
  const maxOutputMb = Number(env.NAVORIKA_CORALCRAFT_MAX_OUTPUT_MB) || 60;
  // Default strictly to outlined vector curves so fonts render reliably without Corel font substitution.
  const textMode: CoralCraftTextMode = env.NAVORIKA_CORALCRAFT_TEXT_MODE === 'text' ? 'text' : 'outlines';
  // Lock container format to CDR7 (verified baseline in libcdr and acceptance package).
  const cdrVersion: CoralCraftCdrVersion = 'cdr7';
  const containerized = env.NAVORIKA_CORALCRAFT_CONTAINERIZED === 'true';
  const rawSandbox = env.NAVORIKA_CORALCRAFT_SANDBOX?.trim();
  const alphaBitmapPolicy: AlphaBitmapPolicy =
    env.NAVORIKA_CORALCRAFT_ALPHA_BITMAP_POLICY === 'warn' ? 'warn' : 'reject';

  let sandboxMode: CoralCraftSandboxMode = 'bwrap';
  if (rawSandbox === 'container') {
    sandboxMode = containerized ? 'container' : 'invalid';
  } else if (rawSandbox && rawSandbox !== 'bwrap' && rawSandbox !== 'auto') {
    // Reject deprecated/unsafe modes ('none', bare 'prlimit') fail-closed.
    sandboxMode = 'invalid';
  }

  const rawExpectedUid = env.NAVORIKA_CORALCRAFT_WORKER_UID?.trim();
  const parsedExpectedUid = rawExpectedUid && /^\d+$/.test(rawExpectedUid) ? Number(rawExpectedUid) : undefined;
  const uidOverride = env.NAVORIKA_INTERNAL_TEST_UID?.trim();
  const processUid = process.getuid ? process.getuid() : -1;
  const processEuid = process.geteuid ? process.geteuid() : processUid;
  const workerUid = uidOverride && /^\d+$/.test(uidOverride) ? Number(uidOverride) : processUid;
  const workerEuid = uidOverride && /^\d+$/.test(uidOverride) ? Number(uidOverride) : processEuid;

  const maxMemoryBytes = Math.max(128, Math.min(maxMemoryMb, 2048)) * 1024 * 1024;
  return {
    binaryPath,
    timeoutMs: Math.max(5_000, Math.min(timeoutMs, 60_000)),
    maxMemoryBytes,
    // Virtual address space ceiling bounds mmap while allowing Rust/Rayon stack allocations.
    maxVirtualMemoryBytes: Math.max(maxMemoryBytes * 3, 1536 * 1024 * 1024),
    maxOutputBytes: Math.max(1, Math.min(maxOutputMb, 64)) * 1024 * 1024,
    textMode,
    cdrVersion,
    sandboxMode,
    containerized,
    alphaBitmapPolicy,
    workerUid,
    workerEuid,
    expectedUid: parsedExpectedUid,
    requireContainerMemoryLimit: env.NAVORIKA_CORALCRAFT_REQUIRE_CONTAINER_MEM_LIMIT === 'true',
  };
}

export function isNonRootWorkerIdentity(config: CoralCraftProviderConfig): boolean {
  if (config.workerUid <= 0 || config.workerEuid <= 0) {
    return false;
  }
  if (config.expectedUid !== undefined && config.workerUid !== config.expectedUid) {
    return false;
  }
  return true;
}

function assertNonRootWorker(config: CoralCraftProviderConfig): void {
  if (config.workerUid === 0 || config.workerEuid === 0 || config.workerUid < 0 || config.workerEuid < 0) {
    throw new CorelConversionError(
      'CoralCraft worker refuses to process uploaded PDFs as root (UID 0). Run the service under a dedicated non-root user (e.g., coralworker / UID 65532).',
      503,
    );
  }
  if (config.expectedUid !== undefined && config.workerUid !== config.expectedUid) {
    throw new CorelConversionError(
      `CoralCraft worker UID (${config.workerUid}) does not match configured non-root worker UID (${config.expectedUid}).`,
      503,
    );
  }
}

async function isExecutable(path: string): Promise<boolean> {
  try {
    await access(path, constants.X_OK);
    return true;
  } catch {
    return false;
  }
}

async function hasContainerMemoryCgroupLimit(config: CoralCraftProviderConfig): Promise<boolean> {
  if (!config.requireContainerMemoryLimit) {
    return true;
  }
  for (const cgroupPath of ['/sys/fs/cgroup/memory.max', '/sys/fs/cgroup/memory/memory.limit_in_bytes']) {
    try {
      const raw = (await readFile(cgroupPath, 'utf8')).trim();
      if (!raw || raw === 'max') return false;
      const limit = Number(raw);
      if (Number.isFinite(limit) && limit > 0 && limit <= 4 * 1024 * 1024 * 1024) {
        return true;
      }
      return false;
    } catch {
      // Check next cgroup hierarchy file
    }
  }
  return false;
}

async function hasMandatorySandbox(config: CoralCraftProviderConfig): Promise<boolean> {
  if (!isNonRootWorkerIdentity(config)) {
    return false;
  }
  if (config.sandboxMode === 'bwrap') {
    return (await isExecutable('/usr/bin/bwrap')) && (await isExecutable('/usr/bin/prlimit'));
  }
  if (config.sandboxMode === 'container') {
    return (
      config.containerized &&
      (await isExecutable('/usr/bin/prlimit')) &&
      (await hasContainerMemoryCgroupLimit(config))
    );
  }
  return false;
}

export async function computeExecutableSha256(filePath: string): Promise<string | null> {
  try {
    const bytes = await readFile(filePath);
    return createHash('sha256').update(bytes).digest('hex');
  } catch {
    return null;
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

async function isSymlinkPath(path: string): Promise<boolean> {
  try {
    return (await lstat(path)).isSymbolicLink();
  } catch {
    return false;
  }
}

async function buildSandboxedCommand(
  config: CoralCraftProviderConfig,
  jobDir: string,
  cliArgs: string[],
): Promise<{ command: string; args: string[] }> {
  assertNonRootWorker(config);
  const cpuSeconds = Math.max(5, Math.ceil(config.timeoutMs / 1000));
  const prlimitArgs = [
    `/usr/bin/prlimit`,
    `--as=${config.maxVirtualMemoryBytes}`,
    `--cpu=${cpuSeconds}`,
    `--fsize=${config.maxOutputBytes}`,
    `--nproc=32`,
    '--',
    config.binaryPath,
    ...cliArgs,
  ];

  if (config.sandboxMode === 'bwrap') {
    if (!(await isExecutable('/usr/bin/bwrap')) || !(await isExecutable('/usr/bin/prlimit'))) {
      throw new CorelConversionError(
        'CoralCraft worker refuses unsandboxed execution: /usr/bin/bwrap and /usr/bin/prlimit are required.',
        503,
      );
    }
    const binDir = resolve(dirname(config.binaryPath));
    const mountArgs: string[] = [
      '--unshare-net',
      '--unshare-ipc',
      '--unshare-pid',
      '--unshare-uts',
      '--cap-drop', 'ALL',
      '--die-with-parent',
      '--new-session',
      '--ro-bind', '/usr', '/usr',
      (await isSymlinkPath('/bin')) ? '--symlink' : '--ro-bind',
      (await isSymlinkPath('/bin')) ? 'usr/bin' : '/bin',
      '/bin',
      (await isSymlinkPath('/lib')) ? '--symlink' : '--ro-bind',
      (await isSymlinkPath('/lib')) ? 'usr/lib' : '/lib',
      '/lib',
    ];
    if (await isSymlinkPath('/lib64')) {
      mountArgs.push('--symlink', 'usr/lib64', '/lib64');
    } else {
      mountArgs.push('--ro-bind-try', '/lib64', '/lib64');
    }
    mountArgs.push(
      '--ro-bind-try', '/etc/fonts', '/etc/fonts',
      '--ro-bind-try', '/etc/ld.so.cache', '/etc/ld.so.cache',
      '--ro-bind-try', '/etc/ssl', '/etc/ssl',
    );
    if (
      binDir !== '/usr' &&
      !binDir.startsWith('/usr/') &&
      binDir !== '/bin' &&
      binDir !== '/lib' &&
      binDir !== '/lib64' &&
      binDir !== resolve(jobDir)
    ) {
      mountArgs.push('--ro-bind', binDir, binDir);
    }
    mountArgs.push(
      '--tmpfs', '/tmp',
      '--proc', '/proc',
      '--dev', '/dev',
      '--bind', jobDir, jobDir,
      '--chdir', jobDir,
      '--clearenv',
      '--setenv', 'CORALCRAFT_NO_PREFS', '1',
      '--setenv', 'LANG', 'C.UTF-8',
      '--setenv', 'HOME', jobDir,
      '--',
      ...prlimitArgs,
    );
    return { command: '/usr/bin/bwrap', args: mountArgs };
  }

  if (config.sandboxMode === 'container') {
    if (!config.containerized || !(await isExecutable('/usr/bin/prlimit'))) {
      throw new CorelConversionError(
        'Container sandbox mode requires NAVORIKA_CORALCRAFT_CONTAINERIZED=true and /usr/bin/prlimit.',
        503,
      );
    }
    if (!(await hasContainerMemoryCgroupLimit(config))) {
      throw new CorelConversionError(
        'Container sandbox mode requires an explicit cgroup memory limit.',
        503,
      );
    }
    return {
      command: prlimitArgs[0],
      args: prlimitArgs.slice(1),
    };
  }

  throw new CorelConversionError(
    'CoralCraft worker refuses unsandboxed execution: unsupported sandbox configuration.',
    503,
  );
}

function sanitizeWorkerError(raw: string, jobDir: string, secret?: string): string {
  let clean = raw.replaceAll(jobDir, '[job]').replace(/[\r\n\t]+/g, ' ').trim();
  if (secret && secret.length > 0) {
    clean = clean.replaceAll(secret, '[redacted]');
  }
  clean = clean.replace(/"password"\s*:\s*"[^"]*"/gi, '"password":"[redacted]"');
  return clean.slice(-300);
}

function runIsolatedWorker(
  command: string,
  args: string[],
  cwd: string,
  stdinPayload: string,
  timeoutMs: number,
  secret?: string,
): Promise<{ stdout: string; stderr: string }> {
  return new Promise((resolvePromise, reject) => {
    const child = spawn(command, args, {
      cwd,
      shell: false,
      stdio: 'pipe',
      env: {
        NODE_ENV: process.env.NODE_ENV ?? 'production',
        CORALCRAFT_NO_PREFS: '1',
        HOME: cwd,
        LANG: 'C.UTF-8',
        PATH: '/usr/local/bin:/usr/bin:/bin',
      },
    });
    let stdout = '';
    let stderr = '';
    let settled = false;
    const timer = setTimeout(() => {
      if (settled) return;
      settled = true;
      child.stdin.destroy();
      child.stdout.destroy();
      child.stderr.destroy();
      child.kill('SIGKILL');
      reject(new CorelConversionError('Native CDR conversion exceeded the processing timeout.', 408));
    }, timeoutMs);

    child.stdin.on('error', () => {
      // Child may exit before finishing stdin read on invalid binary or quick error.
    });
    child.stdin.end(stdinPayload, 'utf8');

    child.stdout.on('data', (chunk: Buffer) => {
      if (stdout.length < 64_000) stdout += chunk.toString('utf8');
    });
    child.stderr.on('data', (chunk: Buffer) => {
      if (stderr.length < 16_000) stderr += chunk.toString('utf8');
    });
    child.on('error', (error) => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      reject(
        new CorelConversionError(
          `CoralCraft worker failed to start: ${sanitizeWorkerError(error.message, cwd, secret)}`,
          503,
        ),
      );
    });
    child.on('exit', (code, signal) => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      if (code === 0) {
        resolvePromise({ stdout, stderr });
      } else {
        const sanitized = sanitizeWorkerError(stderr, cwd, secret);
        const reason = sanitized || `exit code ${code ?? 'unknown'}${signal ? ` (${signal})` : ''}`;
        reject(new CorelConversionError(`CoralCraft rejected or could not convert the PDF safely. ${reason}`, 422));
      }
    });
  });
}

function parseStepLines(stdout: string): CliStepLine[] {
  const steps: CliStepLine[] = [];
  for (const line of stdout.split(/\r?\n/)) {
    const trimmed = line.trim();
    if (!trimmed.startsWith('{')) continue;
    try {
      const parsed = JSON.parse(trimmed) as CliStepLine;
      if (parsed && typeof parsed === 'object') {
        steps.push(parsed);
      }
    } catch {
      // Ignore non-JSON log lines safely
    }
  }
  return steps;
}

function validatePreflightSteps(steps: CliStepLine[]): CoralCraftPdfPreflight {
  const infoStep = steps.find((step) => step.command === 'document.pdfInfo' && step.result);
  if (!infoStep?.result) {
    throw new CorelConversionError('Isolated PDF preflight inspection did not return page metadata.', 422);
  }
  const result = infoStep.result;
  if (result.needsPassword === true) {
    throw new CorelConversionError(
      result.wrongPassword === true
        ? 'The provided PDF password is incorrect.'
        : 'Password-protected PDFs require a document password.',
      422,
    );
  }

  const pages = typeof result.pages === 'number' ? result.pages : 0;
  if (pages <= 0) {
    throw new CorelConversionError('Could not inspect any readable pages in the uploaded PDF.', 422);
  }
  if (pages > CORELDRAW_MAX_PDF_PAGES) {
    throw new CorelConversionError(
      `PDF exceeds the ${CORELDRAW_MAX_PDF_PAGES}-page conversion limit (${pages} pages).`,
      422,
    );
  }

  const rawPageInfo = Array.isArray(result.pageInfo) ? result.pageInfo : [];
  const pageInfo: CoralCraftPdfPreflight['pageInfo'] = [];
  for (const item of rawPageInfo) {
    if (!item || typeof item !== 'object') continue;
    const width = Number((item as Record<string, unknown>).width ?? 0);
    const height = Number((item as Record<string, unknown>).height ?? 0);
    if (!Number.isFinite(width) || !Number.isFinite(height) || width <= 0 || height <= 0) {
      throw new CorelConversionError('A PDF page has invalid geometry dimensions.', 422);
    }
    if (width > MAX_PDF_DIMENSION_PT || height > MAX_PDF_DIMENSION_PT) {
      throw new CorelConversionError(
        `A PDF page exceeds the ${MAX_PDF_DIMENSION_PT.toLocaleString()} pt safe dimension limit.`,
        422,
      );
    }
    pageInfo.push({ width, height });
  }

  return { pages, pageInfo };
}

function collectConversionWarnings(steps: CliStepLine[]): string[] {
  const warnings: string[] = [];
  for (const step of steps) {
    const raw = step.result?.warnings;
    if (Array.isArray(raw)) {
      for (const entry of raw) {
        if (typeof entry === 'string' && entry.trim().length > 0 && !warnings.includes(entry.trim())) {
          warnings.push(entry.trim());
        }
      }
    }
  }
  return warnings;
}

export function createCoralCraftCdrWriter(config = resolveCoralCraftConfig()): CdrWriterProvider {
  return {
    async available() {
      return (
        isNonRootWorkerIdentity(config) &&
        (await isExecutable(config.binaryPath)) &&
        (await hasMandatorySandbox(config))
      );
    },

    async convert(inputPath: string, options: Record<string, unknown>) {
      assertNonRootWorker(config);
      if (!(await isExecutable(config.binaryPath))) {
        throw new CorelConversionError('CoralCraft CLI binary is not installed in this environment.', 503);
      }
      if (!(await hasMandatorySandbox(config))) {
        throw new CorelConversionError('CoralCraft worker refuses unsandboxed execution.', 503);
      }

      const rawDir = typeof options.directory === 'string' && options.directory ? options.directory : dirname(inputPath);
      const directory = resolve(rawDir);
      const safeInputPath = assertPathInsideDir(inputPath, directory, 'input');
      const rawOutputPath =
        typeof options.outputPath === 'string' && options.outputPath ? options.outputPath : join(directory, 'output.cdr');
      const safeOutputPath = assertPathInsideDir(rawOutputPath, directory, 'output');

      const requestedVersion: CoralCraftCdrVersion = 'cdr7';
      const requestedTextMode: CoralCraftTextMode = options.textMode === 'text' ? 'text' : config.textMode;
      const password = typeof options.password === 'string' && options.password.length > 0 ? options.password : undefined;

      // Stage 1: Complex PDF preflight inside the isolated bwrap + prlimit boundary (zero PDF parsing in Node.js).
      const preflightParams: Record<string, unknown> = { path: safeInputPath };
      if (password) {
        preflightParams.password = password;
      }
      const preflightStdin = JSON.stringify([{ command: 'document.pdfInfo', params: preflightParams }]);
      const preflightCmd = await buildSandboxedCommand(config, directory, ['run', '--commands', '-']);
      const preflightRun = await runIsolatedWorker(
        preflightCmd.command,
        preflightCmd.args,
        directory,
        preflightStdin,
        Math.min(config.timeoutMs, 15_000),
        password,
      );
      validatePreflightSteps(parseStepLines(preflightRun.stdout));

      // Stage 2: Full conversion inside a fresh isolated bwrap + prlimit boundary.
      const openParams: Record<string, unknown> = {
        path: safeInputPath,
        textAs: requestedTextMode,
      };
      if (password) {
        openParams.password = password;
      }
      const exportParams = {
        path: safeOutputPath,
        cdrVersion: requestedVersion,
      };

      const convertStdin = JSON.stringify([
        { command: 'document.open', params: openParams },
        { command: 'document.export', params: exportParams },
      ]);
      const convertCmd = await buildSandboxedCommand(config, directory, ['run', '--commands', '-']);
      const convertRun = await runIsolatedWorker(
        convertCmd.command,
        convertCmd.args,
        directory,
        convertStdin,
        config.timeoutMs,
        password,
      );

      const warnings = collectConversionWarnings(parseStepLines(convertRun.stdout));
      const hasUnsupportedBitmapAlpha = warnings.some((warning) => /alpha transparency mask/i.test(warning));
      if (hasUnsupportedBitmapAlpha && config.alphaBitmapPolicy === 'reject') {
        await rm(safeOutputPath, { force: true }).catch(() => undefined);
        throw new CorelConversionError(
          'Transparent PNG or raster alpha-mask images in this PDF cannot be reliably preserved in native CDR7 without risking solid black backgrounds. Use CorelDRAW-ready PDF or SVG fallback instead.',
          422,
        );
      }

      const generated = await readFile(safeOutputPath);
      const inspection = assertValidNativeCdrBytes(new Uint8Array(generated));
      return {
        path: safeOutputPath,
        version: `${requestedVersion}:${inspection.versionCode}`,
        warnings,
      };
    },
  };
}
