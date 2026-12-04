import { spawn } from 'node:child_process';
import { constants } from 'node:fs';
import { access, readFile } from 'node:fs/promises';
import { dirname, join } from 'node:path';
import { assertValidNativeCdrBytes } from './cdr-signature';
import { CORELDRAW_MAX_PDF_PAGES, CORELDRAW_PROCESS_TIMEOUT_MS } from './formats';
import type { CdrWriterProvider } from './types';
import { CorelConversionError } from './validation';

export type CoralCraftTextMode = 'outlines' | 'text';
export type CoralCraftCdrVersion = 'cdr7' | 'cdrx';

export interface CoralCraftProviderConfig {
  binaryPath: string;
  timeoutMs: number;
  maxMemoryBytes: number;
  maxOutputBytes: number;
  textMode: CoralCraftTextMode;
  cdrVersion: CoralCraftCdrVersion;
  sandboxMode: 'auto' | 'bwrap' | 'prlimit' | 'none';
}

export function resolveCoralCraftConfig(env: Record<string, string | undefined> = process.env): CoralCraftProviderConfig {
  const binaryPath = env.NAVORIKA_CORALCRAFT_BIN?.trim() || '/usr/local/bin/coralcraft-cli';
  const timeoutMs = Number(env.NAVORIKA_CORALCRAFT_TIMEOUT_MS) || CORELDRAW_PROCESS_TIMEOUT_MS;
  const maxMemoryMb = Number(env.NAVORIKA_CORALCRAFT_MAX_MEM_MB) || 512;
  const maxOutputMb = Number(env.NAVORIKA_CORALCRAFT_MAX_OUTPUT_MB) || 60;
  const textMode: CoralCraftTextMode = env.NAVORIKA_CORALCRAFT_TEXT_MODE === 'text' ? 'text' : 'outlines';
  const cdrVersion: CoralCraftCdrVersion = env.NAVORIKA_CORALCRAFT_VERSION === 'cdrx' ? 'cdrx' : 'cdr7';
  const rawSandbox = env.NAVORIKA_CORALCRAFT_SANDBOX;
  const sandboxMode = rawSandbox === 'bwrap' || rawSandbox === 'prlimit' || rawSandbox === 'none' ? rawSandbox : 'auto';
  return {
    binaryPath,
    timeoutMs: Math.max(5_000, Math.min(timeoutMs, 60_000)),
    maxMemoryBytes: Math.max(128, Math.min(maxMemoryMb, 2048)) * 1024 * 1024,
    maxOutputBytes: Math.max(1, Math.min(maxOutputMb, 64)) * 1024 * 1024,
    textMode,
    cdrVersion,
    sandboxMode,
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

async function buildSandboxedCommand(
  config: CoralCraftProviderConfig,
  jobDir: string,
  cliArgs: string[],
): Promise<{ command: string; args: string[] }> {
  const cpuSeconds = Math.max(5, Math.ceil(config.timeoutMs / 1000));
  const usePrlimit =
    config.sandboxMode === 'prlimit' || (config.sandboxMode === 'auto' && (await isExecutable('/usr/bin/prlimit')));
  const useBwrap = config.sandboxMode === 'bwrap';

  if (useBwrap && (await isExecutable('/usr/bin/bwrap'))) {
    const inner = usePrlimit
      ? [
          '/usr/bin/prlimit',
          `--as=${config.maxMemoryBytes}`,
          `--cpu=${cpuSeconds}`,
          `--fsize=${config.maxOutputBytes}`,
          '--',
          config.binaryPath,
          ...cliArgs,
        ]
      : [config.binaryPath, ...cliArgs];
    return {
      command: '/usr/bin/bwrap',
      args: [
        '--unshare-net',
        '--unshare-ipc',
        '--die-with-parent',
        '--ro-bind', '/usr', '/usr',
        '--ro-bind', '/lib', '/lib',
        '--ro-bind-try', '/lib64', '/lib64',
        '--ro-bind', dirname(config.binaryPath), dirname(config.binaryPath),
        '--bind', jobDir, jobDir,
        '--proc', '/proc',
        '--dev', '/dev',
        '--chdir', jobDir,
        '--clearenv',
        '--setenv', 'CORALCRAFT_NO_PREFS', '1',
        '--setenv', 'LANG', 'C.UTF-8',
        '--setenv', 'HOME', jobDir,
        '--',
        ...inner,
      ],
    };
  }

  if (usePrlimit) {
    return {
      command: '/usr/bin/prlimit',
      args: [
        `--as=${config.maxMemoryBytes}`,
        `--cpu=${cpuSeconds}`,
        `--fsize=${config.maxOutputBytes}`,
        '--',
        config.binaryPath,
        ...cliArgs,
      ],
    };
  }

  return { command: config.binaryPath, args: cliArgs };
}

function runIsolatedWorker(
  command: string,
  args: string[],
  cwd: string,
  timeoutMs: number,
): Promise<{ stdout: string; stderr: string }> {
  return new Promise((resolve, reject) => {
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
    child.stdin.end();
    let stdout = '';
    let stderr = '';
    const timer = setTimeout(() => {
      child.kill('SIGKILL');
      reject(new CorelConversionError('Native CDR conversion exceeded the processing timeout.', 408));
    }, timeoutMs);
    child.stdout.on('data', (chunk: Buffer) => {
      if (stdout.length < 32_000) stdout += chunk.toString('utf8');
    });
    child.stderr.on('data', (chunk: Buffer) => {
      if (stderr.length < 16_000) stderr += chunk.toString('utf8');
    });
    child.on('error', (error) => {
      clearTimeout(timer);
      reject(new CorelConversionError(`CoralCraft worker failed to start: ${error.message}`, 503));
    });
    child.on('exit', (code, signal) => {
      clearTimeout(timer);
      if (code === 0) {
        resolve({ stdout, stderr });
      } else {
        const reason = stderr.trim().slice(-400) || `exit code ${code ?? 'unknown'}${signal ? ` (${signal})` : ''}`;
        reject(new CorelConversionError(`CoralCraft rejected or could not convert the PDF safely. ${reason}`, 422));
      }
    });
  });
}

export function createCoralCraftCdrWriter(config = resolveCoralCraftConfig()): CdrWriterProvider {
  return {
    async available() {
      return isExecutable(config.binaryPath);
    },

    async convert(inputPath: string, options: Record<string, unknown>) {
      if (!(await isExecutable(config.binaryPath))) {
        throw new CorelConversionError('CoralCraft CLI binary is not installed in this environment.', 503);
      }
      const directory = typeof options.directory === 'string' && options.directory ? options.directory : dirname(inputPath);
      const outputPath = typeof options.outputPath === 'string' && options.outputPath ? options.outputPath : join(directory, 'output.cdr');
      const requestedVersion = options.cdrVersion === 'cdrx' ? 'cdrx' : config.cdrVersion;
      const requestedTextMode: CoralCraftTextMode = options.textMode === 'text' ? 'text' : config.textMode;
      const openParams: Record<string, unknown> = {
        path: inputPath,
        textAs: requestedTextMode,
        maxPages: CORELDRAW_MAX_PDF_PAGES,
      };
      if (typeof options.password === 'string' && options.password.length > 0) {
        openParams.password = options.password;
      }

      const exportParams = {
        path: outputPath,
        cdrVersion: requestedVersion,
      };

      const cliArgs = [
        'run',
        '-c', 'document.open',
        '-p', JSON.stringify(openParams),
        '-c', 'document.export',
        '-p', JSON.stringify(exportParams),
      ];

      const { command, args } = await buildSandboxedCommand(config, directory, cliArgs);
      await runIsolatedWorker(command, args, directory, config.timeoutMs);

      const generated = await readFile(outputPath);
      const inspection = assertValidNativeCdrBytes(new Uint8Array(generated));
      return {
        path: outputPath,
        version: `${requestedVersion}:${inspection.versionCode}`,
      };
    },
  };
}
