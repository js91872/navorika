import { spawn } from 'node:child_process';
import { CORELDRAW_PROCESS_TIMEOUT_MS } from './formats';
import { CorelConversionError } from './validation';

export async function runProcessCapture(
  command: string,
  args: string[],
  cwd: string,
  timeoutMs = CORELDRAW_PROCESS_TIMEOUT_MS,
): Promise<{ stdout: string; stderr: string }> {
  return new Promise((resolve, reject) => {
    const child = spawn(command, args, {
      cwd,
      shell: false,
      env: {
        NODE_ENV: process.env.NODE_ENV ?? 'production',
        PATH: '/usr/local/bin:/usr/bin:/bin',
        HOME: cwd,
        LANG: 'C.UTF-8',
      },
      stdio: 'pipe',
    });
    child.stdin.end();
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
      reject(new CorelConversionError('Conversion exceeded the 30-second processing limit.', 408));
    }, timeoutMs);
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
      reject(new CorelConversionError(`Conversion backend could not start: ${error.message}`, 503));
    });
    child.on('exit', (code, signal) => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      if (code === 0) {
        resolve({ stdout, stderr });
      } else {
        reject(
          new CorelConversionError(
            `Conversion backend failed${signal ? ` (${signal})` : ''}. ${stderr.trim().slice(-500) || 'The input may be malformed or unsupported.'}`,
            422,
          ),
        );
      }
    });
  });
}

export async function runProcess(command: string, args: string[], cwd: string, timeoutMs = CORELDRAW_PROCESS_TIMEOUT_MS) {
  await runProcessCapture(command, args, cwd, timeoutMs);
}
