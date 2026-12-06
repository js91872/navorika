import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { CorelConversionError } from './validation';

const DEFAULT_MAX_CONCURRENT_JOBS = 2;
const DEFAULT_MAX_QUEUE_LENGTH = 6;
const DEFAULT_QUEUE_TIMEOUT_MS = 15_000;

interface QueuedWaiter {
  resolve: () => void;
  reject: (reason: Error) => void;
  timer: ReturnType<typeof setTimeout>;
  onAbort?: () => void;
  signal?: AbortSignal;
}

let activeJobs = 0;
const waitQueue: QueuedWaiter[] = [];

export interface CorelJobLimits {
  maxConcurrent: number;
  maxQueueLength: number;
  queueTimeoutMs: number;
}

export interface CorelJobOptions extends Partial<CorelJobLimits> {
  signal?: AbortSignal;
}

export function resolveCorelJobLimits(env: Record<string, string | undefined> = process.env): CorelJobLimits {
  const rawConcurrent = Number(env.NAVORIKA_CORELDRAW_MAX_CONCURRENT_JOBS);
  const rawQueue = Number(env.NAVORIKA_CORELDRAW_MAX_QUEUE_LENGTH);
  const rawQueueTimeout = Number(env.NAVORIKA_CORELDRAW_QUEUE_TIMEOUT_MS);

  return {
    maxConcurrent: Number.isFinite(rawConcurrent)
      ? Math.max(1, Math.min(Math.floor(rawConcurrent), 4))
      : DEFAULT_MAX_CONCURRENT_JOBS,
    maxQueueLength: Number.isFinite(rawQueue)
      ? Math.max(0, Math.min(Math.floor(rawQueue), 32))
      : DEFAULT_MAX_QUEUE_LENGTH,
    queueTimeoutMs: Number.isFinite(rawQueueTimeout)
      ? Math.max(50, Math.min(Math.floor(rawQueueTimeout), 60_000))
      : DEFAULT_QUEUE_TIMEOUT_MS,
  };
}

function removeWaiter(waiter: QueuedWaiter) {
  const idx = waitQueue.indexOf(waiter);
  if (idx >= 0) {
    waitQueue.splice(idx, 1);
  }
  clearTimeout(waiter.timer);
  if (waiter.signal && waiter.onAbort) {
    waiter.signal.removeEventListener('abort', waiter.onAbort);
  }
}

async function acquireJobSlot(limits: CorelJobLimits, signal?: AbortSignal): Promise<void> {
  if (signal?.aborted) {
    throw new CorelConversionError('Conversion request was cancelled before processing started.', 499);
  }

  if (activeJobs < limits.maxConcurrent) {
    activeJobs += 1;
    return;
  }

  if (waitQueue.length >= limits.maxQueueLength) {
    throw new CorelConversionError(
      'Conversion workers are busy and the bounded queue is full. Please retry shortly.',
      503,
    );
  }

  await new Promise<void>((resolve, reject) => {
    const waiter: QueuedWaiter = {
      resolve: () => {
        removeWaiter(waiter);
        activeJobs += 1;
        resolve();
      },
      reject: (err) => {
        removeWaiter(waiter);
        reject(err);
      },
      timer: setTimeout(() => {
        waiter.reject(
          new CorelConversionError('Conversion workers are busy. Queue wait time exceeded.', 503),
        );
      }, limits.queueTimeoutMs),
      signal,
    };

    if (signal) {
      waiter.onAbort = () => {
        waiter.reject(
          new CorelConversionError('Conversion request was cancelled while queued.', 499),
        );
      };
      signal.addEventListener('abort', waiter.onAbort, { once: true });
    }

    waitQueue.push(waiter);
  });
}

function releaseJobSlot() {
  activeJobs = Math.max(0, activeJobs - 1);
  const next = waitQueue.shift();
  if (next) {
    clearTimeout(next.timer);
    if (next.signal && next.onAbort) {
      next.signal.removeEventListener('abort', next.onAbort);
    }
    if (next.signal?.aborted) {
      next.reject(new CorelConversionError('Conversion request was cancelled while queued.', 499));
      releaseJobSlotOnCancel();
      return;
    }
    next.resolve();
  }
}

function releaseJobSlotOnCancel() {
  const limits = resolveCorelJobLimits();
  while (activeJobs < limits.maxConcurrent && waitQueue.length > 0) {
    const next = waitQueue.shift();
    if (!next) break;
    clearTimeout(next.timer);
    if (next.signal && next.onAbort) {
      next.signal.removeEventListener('abort', next.onAbort);
    }
    if (next.signal?.aborted) {
      next.reject(new CorelConversionError('Conversion request was cancelled while queued.', 499));
      continue;
    }
    next.resolve();
    break;
  }
}

export async function withCorelJob<T>(
  work: (directory: string) => Promise<T>,
  options: CorelJobOptions = {},
): Promise<T> {
  const defaults = resolveCorelJobLimits();
  const limits: CorelJobLimits = {
    maxConcurrent: options.maxConcurrent ?? defaults.maxConcurrent,
    maxQueueLength: options.maxQueueLength ?? defaults.maxQueueLength,
    queueTimeoutMs: options.queueTimeoutMs ?? defaults.queueTimeoutMs,
  };

  await acquireJobSlot(limits, options.signal);
  const directory = await mkdtemp(join(tmpdir(), 'navorika-coreldraw-'));
  try {
    return await work(directory);
  } finally {
    await rm(directory, { recursive: true, force: true }).catch(() => undefined);
    releaseJobSlot();
  }
}

export function getActiveCorelJobs() {
  return activeJobs;
}

export function getQueuedCorelJobs() {
  return waitQueue.length;
}

export function getCorelJobStats() {
  const limits = resolveCorelJobLimits();
  return {
    activeJobs,
    queuedJobs: waitQueue.length,
    ...limits,
  };
}
