import { spawn } from 'node:child_process';
import { constants } from 'node:fs';
import { access, lstat, readFile } from 'node:fs/promises';
import { dirname, join, resolve, sep } from 'node:path';
import { assertValidNativeCdrBytes } from './cdr-signature';
import { CORELDRAW_MAX_PDF_PAGES, CORELDRAW_PROCESS_TIMEOUT_MS } from './formats';
import type { CdrWriterProvider } from './types';
import { CorelConversionError } from './validation';

export type CoralCraftTextMode = 'outlines' | 'text';
export type CoralCraftCdrVersion = 'cdr7';
export type CoralCraftSandboxMode = 'bwrap' | 'container' | 'invalid';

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
}

export function resolveCoralCraftConfig(env: Record<string, string | undefined> = process.env): CoralCraftProviderConfig {
  const binaryPath = env.NAVORIKA_CORALCRAFT_BIN?.trim() || '/usr/local/bin/coralcraft-cli';
  const timeoutMs = Number(env.NAVORIKA_CORALCRAFT_TIMEOUT_MS) || CORELDRAW_PROCESS_TIMEOUT_MS;
  const maxMemoryMb = Number(env.NAVORIKA_CORALCRAFT_MAX_MEM_MB) || 512;
  const maxOutputMb = Number(env.NAVORIKA_CORALCRAFT_MAX_OUTPUT_MB) || 60;
  const textMode: CoralCraftTextMode = env.NAVORIKA_CORALCRAFT_TEXT_MODE === 'text' ? 'text' : 'outlines';
  // Prioritize genuine CDR7 only; do not expose unverified CDRX export to users.
  const cdrVersion: CoralCraftCdrVersion = 'cdr7';
  const containerized = env.NAVORIKA_CORALCRAFT_CONTAINERIZED === 'true';
  const rawSandbox = env.NAVORIKA_CORALCRAFT_SANDBOX?.trim();

  let sandboxMode: CoralCraftSandboxMode = 'bwrap';
  if (rawSandbox === 'container') {
    sandboxMode = containerized ? 'container' : 'invalid';
  } else if (rawSandbox && rawSandbox !== 'bwrap' && rawSandbox !== 'auto') {
    // Reject deprecated/unsafe modes ('none', 'prlimit' bare without bwrap) fail-closed.
    sandboxMode = 'invalid';
  }

  const maxMemoryBytes = Math.max(128, Math.min(maxMemoryMb, 2048)) * 1024 * 1024;
  return {
    binaryPath,
    timeoutMs: Math.max(5_000, Math.min(timeoutMs, 60_000)),
    maxMemoryBytes,
    // Virtual address space ceiling allows Rust/LLVM thread stacks while bounding runaway mmap.
    maxVirtualMemoryBytes: Math.max(maxMemoryBytes * 3, 1536 * 1024 * 1024),
    maxOutputBytes: Math.max(1, Math.min(maxOutputMb, 64)) * 1024 * 1024,
    textMode,
    cdrVersion,
    sandboxMode,
    containerized,
  };
}

async function isExecutable(path: string): Promise<boolean> {
  try {
    await access(path, constants.X_OK);
    return true;
  } catch {
    return false;
  }
}

async function hasMandatorySandbox(config: CoralCraftProviderConfig): Promise<boolean> {
  if (config.sandboxMode === 'bwrap') {
    return (await isExecutable('/usr/bin/bwrap')) && (await isExecutable('/usr/bin/prlimit'));
  }
  if (config.sandboxMode === 'container') {
    return config.containerized && (await isExecutable('/usr/bin/prlimit'));
  }
  return false;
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
      child.kill('SIGKILL');
      reject(new CorelConversionError('Native CDR conversion exceeded the processing timeout.', 408));
    }, timeoutMs);

    child.stdin.on('error', () => {
      // Child may exit before finishing stdin read on invalid binary or quick error.
    });
    child.stdin.end(stdinPayload, 'utf8');

    child.stdout.on('data', (chunk: Buffer) => {
      if (stdout.length < 32_000) stdout += chunk.toString('utf8');
    });
    child.stderr.on('data', (chunk: Buffer) => {
      if (stderr.length < 16_000) stderr += chunk.toString('utf8');
    });
    child.on('error', (error) => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      reject(new CorelConversionError(`CoralCraft worker failed to start: ${sanitizeWorkerError(error.message, cwd, secret)}`, 503));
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

export function createCoralCraftCdrWriter(config = resolveCoralCraftConfig()): CdrWriterProvider {
  return {
    async available() {
      return (await isExecutable(config.binaryPath)) && (await hasMandatorySandbox(config));
    },

    async convert(inputPath: string, options: Record<string, unknown>) {
      if (!(await isExecutable(config.binaryPath))) {
        throw new CorelConversionError('CoralCraft CLI binary is not installed in this environment.', 503);
      }
      if (!(await hasMandatorySandbox(config))) {
        throw new CorelConversionError('CoralCraft worker refuses unsandboxed execution.', 503);
      }

      const rawDir = typeof options.directory === 'string' && options.directory ? options.directory : dirname(inputPath);
      const directory = resolve(rawDir);
      const safeInputPath = assertPathInsideDir(inputPath, directory, 'input');
      const rawOutputPath = typeof options.outputPath === 'string' && options.outputPath ? options.outputPath : join(directory, 'output.cdr');
      const safeOutputPath = assertPathInsideDir(rawOutputPath, directory, 'output');

      const requestedVersion: CoralCraftCdrVersion = 'cdr7';
      const requestedTextMode: CoralCraftTextMode = options.textMode === 'text' ? 'text' : config.textMode;
      const password = typeof options.password === 'string' && options.password.length > 0 ? options.password : undefined;

      const openParams: Record<string, unknown> = {
        path: safeInputPath,
        textAs: requestedTextMode,
        maxPages: CORELDRAW_MAX_PDF_PAGES,
      };
      if (password) {
        openParams.password = password;
      }

      const exportParams = {
        path: safeOutputPath,
        cdrVersion: requestedVersion,
      };

      // Deliver parameters (and any PDF password) solely via private stdin pipe (`--commands -`),
      // never via CLI flags exposed in process listings (`/proc/<pid>/cmdline`).
      const stdinBatch = JSON.stringify([
        { command: 'document.open', params: openParams },
        { command: 'document.export', params: exportParams },
      ]);
      const cliArgs = ['run', '--commands', '-'];

      const { command, args } = await buildSandboxedCommand(config, directory, cliArgs);
      await runIsolatedWorker(command, args, directory, stdinBatch, config.timeoutMs, password);

      const generated = await readFile(safeOutputPath);
      const inspection = assertValidNativeCdrBytes(new Uint8Array(generated));
      return {
        path: safeOutputPath,
        version: `${requestedVersion}:${inspection.versionCode}`,
      };
    },
  };
}
