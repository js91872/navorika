import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import http from 'node:http';
import test from 'node:test';
import { access, chmod, mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { PDFDocument } from 'pdf-lib';
import { clearRateLimit } from '../../rateLimit';
import { createAsanConvertCdrWriter, resolveAsanConvertConfig } from './asanconvert-provider';
import { assertValidNativeCdrBytes } from './cdr-signature';
import {
  ACCEPTED_NATIVE_CDR_ENGINE_ID,
  convertPdfToExperimentalCdr,
  getConfiguredCdrWriter,
  getExperimentalCdrCapabilities,
  isAcceptanceBoundToValidatedEngine,
  isNativeCdrFeatureFlagEnabled,
  resolveNativeCdrRolloutFlags,
} from './cdr-writer';
import { createCoralCraftCdrWriter, resolveCoralCraftConfig } from './coralcraft-provider';
import { getActiveCorelJobs, getQueuedCorelJobs, withCorelJob } from './job-manager';
import type { CoralCraftWorkerHealth } from './types';

function makeMinimalRiff(form: string): Uint8Array {
  const buf = new Uint8Array(24);
  const enc = new TextEncoder();
  buf.set(enc.encode('RIFF'), 0);
  buf[4] = 16;
  buf.set(enc.encode(form), 8);
  buf.set(enc.encode('vrsn'), 12);
  return buf;
}

const VALID_STAGING_TOKEN = 'staging-tester-secret-minimum-32-chars';
const VALID_WORKER_TOKEN = 'unix-worker-shared-secret-minimum-32-ch';
const VALID_BIN_SHA = 'a'.repeat(64);

function makeHealthyTelemetry(overrides: Partial<CoralCraftWorkerHealth> = {}): CoralCraftWorkerHealth {
  return {
    ok: true,
    provider: 'coralcraft',
    upstreamCommit: 'b1a563bd09221c15c3491015f0e414a1d9ce9adb',
    patchSeries: 'phase3-0001-0004',
    cdrVersion: 'cdr7',
    textMode: 'outlines',
    alphaBitmapPolicy: 'reject',
    binarySha256: VALID_BIN_SHA,
    binaryExecutable: true,
    uid: 65532,
    euid: 65532,
    nonRoot: true,
    noNewPrivs: true,
    capEffZero: true,
    memoryLimitBytes: 512 * 1024 * 1024,
    memoryLimitValid: true,
    pidsLimit: 32,
    pidsLimitValid: true,
    readOnlyRoot: true,
    containerIsolated: true,
    activeJobs: 0,
    queuedJobs: 0,
    ...overrides,
  };
}

async function startUnixWorkerFixture(opts: {
  workerToken?: string;
  healthOverrides?: Partial<CoralCraftWorkerHealth>;
  onConvert?: (
    body: { pdfBase64?: string; password?: string; alphaBitmapPolicy?: string },
    res: http.ServerResponse,
    req: http.IncomingMessage,
  ) => Promise<void> | void;
}) {
  const dir = await mkdtemp(join(tmpdir(), 'navorika-unix-worker-'));
  const socketPath = join(dir, 'coralcraft.sock');
  const expectedToken = opts.workerToken ?? VALID_WORKER_TOKEN;
  let disconnectCount = 0;

  const server = http.createServer(async (req, res) => {
    const supplied = req.headers['x-worker-token'];
    if (supplied !== expectedToken) {
      res.writeHead(401, { 'Content-Type': 'application/json' });
      res.end(JSON.stringify({ error: 'Unauthorized worker request.' }));
      return;
    }

    if (req.method === 'GET' && req.url === '/health') {
      const health = makeHealthyTelemetry(opts.healthOverrides);
      res.writeHead(health.ok ? 200 : 503, { 'Content-Type': 'application/json' });
      res.end(JSON.stringify(health));
      return;
    }

    if (req.method === 'POST' && req.url === '/convert') {
      req.on('close', () => {
        if (!res.writableEnded) disconnectCount += 1;
      });
      const chunks: Buffer[] = [];
      for await (const c of req) chunks.push(c as Buffer);
      const parsed = JSON.parse(Buffer.concat(chunks).toString('utf8')) as {
        pdfBase64?: string;
        password?: string;
        alphaBitmapPolicy?: string;
      };
      if (opts.onConvert) {
        await opts.onConvert(parsed, res, req);
        return;
      }
      const cdr = Buffer.from(makeMinimalRiff('CDR7'));
      res.writeHead(200, {
        'Content-Type': 'application/vnd.corel-draw',
        'X-Cdr-Version': 'cdr7:CDR7',
        'X-Conversion-Warnings': Buffer.from('[]').toString('base64'),
      });
      res.end(cdr);
      return;
    }

    res.writeHead(404);
    res.end();
  });

  await new Promise<void>((resolve) => server.listen(socketPath, resolve));
  await chmod(socketPath, 0o600);

  return {
    socketPath,
    getDisconnectCount: () => disconnectCount,
    async close() {
      await new Promise<void>((resolve) => server.close(() => resolve()));
      await rm(dir, { recursive: true, force: true });
    },
  };
}

test('assertValidNativeCdrBytes distinguishes genuine CDR from masked interchange or CMX/CCX', () => {
  assert.deepEqual(assertValidNativeCdrBytes(makeMinimalRiff('CDR7')), { container: 'riff', versionCode: 'CDR7' });
  assert.deepEqual(assertValidNativeCdrBytes(makeMinimalRiff('CDRE')), { container: 'riff', versionCode: 'CDRE' });

  const zip = new Uint8Array(128);
  zip.set([0x50, 0x4b, 0x03, 0x04], 0);
  zip.set(new TextEncoder().encode('mimetypeapplication/x-vnd.corel.zcf.draw.document+zip'), 30);
  assert.deepEqual(assertValidNativeCdrBytes(zip), { container: 'zip', versionCode: 'CDRX-ZIP' });

  assert.throws(() => assertValidNativeCdrBytes(new TextEncoder().encode('%PDF-1.7\n1 0 obj\n')), /disguised/);
  assert.throws(() => assertValidNativeCdrBytes(new TextEncoder().encode('<svg xmlns="http://www.w3.org/2000/svg"/>')), /disguised/);
  assert.throws(() => assertValidNativeCdrBytes(makeMinimalRiff('CMX1')), /Rejected CMX1/);
  assert.throws(() => assertValidNativeCdrBytes(makeMinimalRiff('CDRX')), /Rejected CDRX/);
});

test('acceptance binding requires live isolated non-root worker, mandatory SHA-256, and strict policy flags', async () => {
  const worker = await startUnixWorkerFixture({});
  try {
    const baseEnv = {
      NAVORIKA_CORALCRAFT_SOCKET_PATH: worker.socketPath,
      NAVORIKA_CORALCRAFT_WORKER_TOKEN: VALID_WORKER_TOKEN,
      NAVORIKA_CORELDRAW_ACCEPTANCE_VERIFIED: 'true',
      NAVORIKA_CORELDRAW_ACCEPTED_ENGINE: ACCEPTED_NATIVE_CDR_ENGINE_ID,
      NAVORIKA_NATIVE_CDR_PUBLIC: 'true',
    };

    // Missing checksum MUST block public acceptance!
    assert.equal(await isAcceptanceBoundToValidatedEngine(baseEnv), false);
    const missingShaCaps = await getExperimentalCdrCapabilities(baseEnv);
    assert.equal(missingShaCaps.acceptanceBindingValid, false);
    assert.equal(missingShaCaps.publicEnabled, false);
    assert.equal(missingShaCaps.cdrWrite, false);

    // Mismatched checksum blocks public acceptance
    assert.equal(
      await isAcceptanceBoundToValidatedEngine({
        ...baseEnv,
        NAVORIKA_CORELDRAW_ACCEPTED_BIN_SHA256: 'f'.repeat(64),
      }),
      false,
    );

    // Non-reject alpha policy or text mode blocks public acceptance
    assert.equal(
      await isAcceptanceBoundToValidatedEngine({
        ...baseEnv,
        NAVORIKA_CORELDRAW_ACCEPTED_BIN_SHA256: VALID_BIN_SHA,
        NAVORIKA_CORALCRAFT_ALPHA_BITMAP_POLICY: 'warn',
      }),
      false,
    );
    assert.equal(
      await isAcceptanceBoundToValidatedEngine({
        ...baseEnv,
        NAVORIKA_CORELDRAW_ACCEPTED_BIN_SHA256: VALID_BIN_SHA,
        NAVORIKA_CORALCRAFT_TEXT_MODE: 'text',
      }),
      false,
    );

    assert.equal(await isAcceptanceBoundToValidatedEngine({
      ...baseEnv,
      NAVORIKA_CORELDRAW_ACCEPTED_BIN_SHA256: VALID_BIN_SHA,
    }, makeHealthyTelemetry({ patchSeries: 'phase2-0001-0003' })), false);

    // Full valid binding with matching SHA-256 + live kernel-isolated worker succeeds cleanly
    const fullCaps = await getExperimentalCdrCapabilities({
      ...baseEnv,
      NAVORIKA_CORELDRAW_ACCEPTED_BIN_SHA256: VALID_BIN_SHA,
    });
    assert.equal(fullCaps.acceptanceBindingValid, true);
    assert.equal(fullCaps.publicEnabled, true);
    assert.equal(fullCaps.cdrWrite, true);
  } finally {
    await worker.close();
  }
});

test('missing container limits, root worker UID, or invalid worker credentials fail closed', async () => {
  assert.equal(isNativeCdrFeatureFlagEnabled({}), false);
  const disabledWriter = getConfiguredCdrWriter({});
  assert.equal(disabledWriter.enabled, false);

  // Explicit false kill switch overrides stale legacy NAVORIKA_NATIVE_CDR_ENABLED=true
  assert.equal(
    resolveNativeCdrRolloutFlags({
      NAVORIKA_NATIVE_CDR_EXPERIMENTAL: 'false',
      NAVORIKA_NATIVE_CDR_ENABLED: 'true',
    }).experimentalEnabled,
    false,
  );
  assert.equal(
    resolveNativeCdrRolloutFlags({
      NAVORIKA_NATIVE_CDR_EXPERIMENTAL: 'true',
      NAVORIKA_NATIVE_CDR_ENABLED: 'false',
    }).experimentalEnabled,
    false,
  );

  // Missing container resource limits (memoryLimitValid=false, containerIsolated=false)
  const uncappedWorker = await startUnixWorkerFixture({
    healthOverrides: { ok: false, memoryLimitValid: false, containerIsolated: false },
  });
  try {
    const env = {
      NAVORIKA_CORALCRAFT_SOCKET_PATH: uncappedWorker.socketPath,
      NAVORIKA_CORALCRAFT_WORKER_TOKEN: VALID_WORKER_TOKEN,
      NAVORIKA_NATIVE_CDR_EXPERIMENTAL: 'true',
    };
    const caps = await getExperimentalCdrCapabilities(env, { isAuthorizedTester: true });
    assert.equal(caps.engineInstalled, false);
    assert.equal(caps.experimentalCdrWrite, false);

    // Bad worker credentials also fail closed
    const badCredsWriter = createCoralCraftCdrWriter(
      resolveCoralCraftConfig({
        NAVORIKA_CORALCRAFT_SOCKET_PATH: uncappedWorker.socketPath,
        NAVORIKA_CORALCRAFT_WORKER_TOKEN: 'wrong-worker-token-value-123456',
      }),
    );
    assert.equal(await badCredsWriter.available(), false);
  } finally {
    await uncappedWorker.close();
  }

  // Root UID 0 reported by worker rejected even if containerIsolated claimed true
  const rootWorker = await startUnixWorkerFixture({
    healthOverrides: { uid: 0, euid: 0, nonRoot: false },
  });
  try {
    const caps = await getExperimentalCdrCapabilities(
      {
        NAVORIKA_CORALCRAFT_SOCKET_PATH: rootWorker.socketPath,
        NAVORIKA_CORALCRAFT_WORKER_TOKEN: VALID_WORKER_TOKEN,
        NAVORIKA_NATIVE_CDR_EXPERIMENTAL: 'true',
      },
      { isAuthorizedTester: true },
    );
    assert.equal(caps.engineInstalled, false);
  } finally {
    await rootWorker.close();
  }
});

test('API enforces anonymous staging denial (including query params), secret protection, emergency disablement, and PDF fallback', async () => {
  const prev = {
    exp: process.env.NAVORIKA_NATIVE_CDR_EXPERIMENTAL,
    en: process.env.NAVORIKA_NATIVE_CDR_ENABLED,
    pub: process.env.NAVORIKA_NATIVE_CDR_PUBLIC,
    tok: process.env.NAVORIKA_NATIVE_CDR_STAGING_TOKEN,
    sock: process.env.NAVORIKA_CORALCRAFT_SOCKET_PATH,
    wtok: process.env.NAVORIKA_CORALCRAFT_WORKER_TOKEN,
  };

  const worker = await startUnixWorkerFixture({
    onConvert: async (payload, res) => {
      const pdfBytes = Buffer.from(payload.pdfBase64 ?? '', 'base64');
      const rawText = pdfBytes.toString('latin1');
      if (rawText.includes('TRIGGER_ALPHA')) {
        res.writeHead(422, { 'Content-Type': 'application/json' });
        res.end(
          JSON.stringify({
            error:
              'Transparent PNG or raster alpha-mask images cannot be reliably preserved in CDR7 without risking solid black backgrounds.',
          }),
        );
        return;
      }
      if (rawText.includes('TRIGGER_LOCKED') && payload.password !== 'doc-pass-123') {
        res.writeHead(422, { 'Content-Type': 'application/json' });
        res.end(JSON.stringify({ error: 'Password-protected PDFs require a document password.' }));
        return;
      }
      if (rawText.includes('TRIGGER_CURVE_LIMIT')) {
        res.writeHead(422, { 'Content-Type': 'application/json' });
        res.end(JSON.stringify({ error: 'CDR7 encode failed: cdr_curve_points limit is 65535' }));
        return;
      }
      if (rawText.includes('TRIGGER_MALFORMED')) {
        res.writeHead(422, { 'Content-Type': 'application/json' });
        res.end(JSON.stringify({ error: 'CoralCraft rejected malformed PDF structure.' }));
        return;
      }
      res.writeHead(200, {
        'Content-Type': 'application/vnd.corel-draw',
        'X-Cdr-Version': 'cdr7:CDR7',
        'X-Conversion-Warnings': Buffer.from('[]').toString('base64'),
      });
      res.end(Buffer.from(makeMinimalRiff('CDR7')));
    },
  });

  try {
    process.env.NAVORIKA_NATIVE_CDR_EXPERIMENTAL = 'true';
    process.env.NAVORIKA_NATIVE_CDR_ENABLED = 'true';
    process.env.NAVORIKA_NATIVE_CDR_PUBLIC = 'false';
    process.env.NAVORIKA_NATIVE_CDR_STAGING_TOKEN = VALID_STAGING_TOKEN;
    process.env.NAVORIKA_CORALCRAFT_SOCKET_PATH = worker.socketPath;
    process.env.NAVORIKA_CORALCRAFT_WORKER_TOKEN = VALID_WORKER_TOKEN;

    clearRateLimit('coreldraw:203.0.113.55');
    clearRateLimit('coreldraw:native-cdr:203.0.113.55');
    clearRateLimit('coreldraw:native-cdr:__global__');

    const { GET } = await import('../../../app/api/coreldraw/capabilities/route');
    const { POST } = await import('../../../app/api/coreldraw/convert/route');

    // Anonymous query param attempts (?cdrStaging=1 or ?token=...) MUST NOT activate staging or leak secrets
    const qCap = await GET(new Request('https://navorika.com/api/coreldraw/capabilities?cdrStaging=1'));
    const qBody = await qCap.text();
    assert.equal(JSON.parse(qBody).experimentalCdrWrite, false);
    assert.equal(JSON.parse(qBody).cdrWrite, false);
    assert.equal(qBody.includes(VALID_STAGING_TOKEN), false);
    assert.equal(qBody.includes(VALID_WORKER_TOKEN), false);

    const pdfDoc = await PDFDocument.create();
    pdfDoc.addPage([200, 100]);
    const validPdfBytes = new Uint8Array(await pdfDoc.save());

    const buildReq = (url: string, pdf: Uint8Array, out = 'cdr', headers: Record<string, string> = {}, password?: string) => {
      const fd = new FormData();
      fd.set('file', new File([new Uint8Array(pdf)], 'doc.pdf', { type: 'application/pdf' }));
      fd.set('kind', 'pdf-to-corel');
      fd.set('inputFormat', 'pdf');
      fd.set('output', out);
      if (password) fd.set('password', password);
      return new Request(url, { method: 'POST', headers: { 'x-forwarded-for': '203.0.113.55', ...headers }, body: fd });
    };

    const anonQueryCdr = await POST(
      buildReq(`https://navorika.com/api/coreldraw/convert?cdrStaging=1&token=${VALID_STAGING_TOKEN}`, validPdfBytes),
    );
    assert.equal(anonQueryCdr.status, 403);

    // Authenticated tester via header succeeds
    const authRes = await POST(
      buildReq('https://navorika.com/api/coreldraw/convert', validPdfBytes, 'cdr', {
        'x-navorika-cdr-tester-token': VALID_STAGING_TOKEN,
      }),
    );
    assert.equal(authRes.status, 200);
    assert.equal(assertValidNativeCdrBytes(new Uint8Array(await authRes.arrayBuffer())).versionCode, 'CDR7');

    // Alpha, password, malformed PDF scenarios over real HTTP -> Unix socket boundary
    const alphaRes = await POST(
      buildReq(
        'https://navorika.com/api/coreldraw/convert',
        new TextEncoder().encode('%PDF-1.4\nTRIGGER_ALPHA\n%%EOF\n'),
        'cdr',
        { 'x-navorika-cdr-tester-token': VALID_STAGING_TOKEN },
      ),
    );
    assert.equal(alphaRes.status, 422);

    clearRateLimit('coreldraw:native-cdr:203.0.113.55');
    const curveLimit = await POST(buildReq(
      'https://navorika.com/api/coreldraw/convert',
      new TextEncoder().encode('%PDF-1.4\nTRIGGER_CURVE_LIMIT\n%%EOF\n'),
      'cdr',
      { 'x-navorika-cdr-tester-token': VALID_STAGING_TOKEN },
    ));
    assert.equal(curveLimit.status, 422);
    const curveError = await curveLimit.json() as { error: string };
    assert.match(curveError.error, /shape that is too complex.*CorelDRAW-ready PDF or SVG/);
    assert.doesNotMatch(curveError.error, /cdr_curve_points|65535/);

    const malformedRes = await POST(
      buildReq(
        'https://navorika.com/api/coreldraw/convert',
        new TextEncoder().encode('%PDF-1.4\nTRIGGER_MALFORMED\n%%EOF\n'),
        'cdr',
        { 'x-navorika-cdr-tester-token': VALID_STAGING_TOKEN },
      ),
    );
    assert.equal(malformedRes.status, 422);

    const lockedMissing = await POST(
      buildReq(
        'https://navorika.com/api/coreldraw/convert',
        new TextEncoder().encode('%PDF-1.4\nTRIGGER_LOCKED\n%%EOF\n'),
        'cdr',
        { 'x-navorika-cdr-tester-token': VALID_STAGING_TOKEN },
      ),
    );
    assert.equal(lockedMissing.status, 422);

    // Emergency disablement kills all native CDR paths while keeping PDF fallback functional
    clearRateLimit('coreldraw:203.0.113.55');
    clearRateLimit('coreldraw:native-cdr:203.0.113.55');
    clearRateLimit('coreldraw:native-cdr:__global__');
    process.env.NAVORIKA_NATIVE_CDR_PUBLIC = 'false';
    process.env.NAVORIKA_NATIVE_CDR_EXPERIMENTAL = 'false';
    process.env.NAVORIKA_NATIVE_CDR_ENABLED = 'false';

    const killedRes = await POST(
      buildReq('https://navorika.com/api/coreldraw/convert', validPdfBytes, 'cdr', {
        'x-navorika-cdr-tester-token': VALID_STAGING_TOKEN,
      }),
    );
    assert.equal(killedRes.status, 403);

    const fallbackPdf = await POST(buildReq('https://navorika.com/api/coreldraw/convert', validPdfBytes, 'pdf'));
    assert.equal(fallbackPdf.status, 200);
  } finally {
    process.env.NAVORIKA_NATIVE_CDR_EXPERIMENTAL = prev.exp;
    process.env.NAVORIKA_NATIVE_CDR_ENABLED = prev.en;
    process.env.NAVORIKA_NATIVE_CDR_PUBLIC = prev.pub;
    process.env.NAVORIKA_NATIVE_CDR_STAGING_TOKEN = prev.tok;
    process.env.NAVORIKA_CORALCRAFT_SOCKET_PATH = prev.sock;
    process.env.NAVORIKA_CORALCRAFT_WORKER_TOKEN = prev.wtok;
    await worker.close();
  }
});

test('worker crash, timeout, cancellation, and bounded queue cleanup leave zero orphaned temp dirs', async () => {
  const crashWorker = await startUnixWorkerFixture({
    onConvert: async (payload, res) => {
      const pdfBytes = Buffer.from(payload.pdfBase64 ?? '', 'base64').toString('latin1');
      if (pdfBytes.includes('TRIGGER_CRASH')) {
        res.socket?.destroy();
        return;
      }
      if (pdfBytes.includes('TRIGGER_SLOW')) {
        await new Promise((r) => setTimeout(r, 300));
      }
      res.writeHead(200, { 'Content-Type': 'application/vnd.corel-draw' });
      res.end(Buffer.from(makeMinimalRiff('CDR7')));
    },
  });

  try {
    const env = {
      NAVORIKA_NATIVE_CDR_EXPERIMENTAL: 'true',
      NAVORIKA_CORALCRAFT_SOCKET_PATH: crashWorker.socketPath,
      NAVORIKA_CORALCRAFT_WORKER_TOKEN: VALID_WORKER_TOKEN,
      NAVORIKA_CORALCRAFT_TIMEOUT_MS: '5000',
    };

    // Crash handling + cleanup
    let crashedDir = '';
    await assert.rejects(
      () =>
        withCorelJob(async (dir) => {
          crashedDir = dir;
          const inPath = join(dir, 'crash.pdf');
          await writeFile(inPath, '%PDF-1.4\nTRIGGER_CRASH\n');
          return convertPdfToExperimentalCdr({
            inputPath: inPath,
            originalName: 'crash.pdf',
            directory: dir,
            isAuthorizedTester: true,
            env,
          });
        }),
      /unavailable|aborted|socket/i,
    );
    await assert.rejects(() => access(crashedDir));

    // AbortSignal cancellation closes Unix socket cleanly
    const ac = new AbortController();
    let cancelDir = '';
    const cancelPromise = withCorelJob(async (dir) => {
      cancelDir = dir;
      const inPath = join(dir, 'slow.pdf');
      await writeFile(inPath, '%PDF-1.4\nTRIGGER_SLOW\n');
      return convertPdfToExperimentalCdr({
        inputPath: inPath,
        originalName: 'slow.pdf',
        directory: dir,
        isAuthorizedTester: true,
        signal: ac.signal,
        env,
      });
    });
    setTimeout(() => ac.abort(), 50);
    await assert.rejects(() => cancelPromise, /cancelled/i);
    await assert.rejects(() => access(cancelDir));

    // Bounded queue saturation
    const runWork = () =>
      withCorelJob(
        async () => {
          await new Promise((r) => setTimeout(r, 40));
          return 'ok';
        },
        { maxConcurrent: 2, maxQueueLength: 2, queueTimeoutMs: 500 },
      );
    const batch = await Promise.allSettled([runWork(), runWork(), runWork(), runWork(), runWork()]);
    assert.equal(batch.filter((r) => r.status === 'fulfilled').length, 4);
    assert.equal(batch.filter((r) => r.status === 'rejected').length, 1);
    assert.equal(getActiveCorelJobs(), 0);
    assert.equal(getQueuedCorelJobs(), 0);
  } finally {
    await crashWorker.close();
  }
});

test('AsanConvert adapter enforces explicit upload opt-in and validates mocked REST polling + CDR signature', async () => {
  const unconfigured = createAsanConvertCdrWriter(
    resolveAsanConvertConfig({ ASANCONVERT_API_KEY: 'secret-key' }, async () => new Response()),
  );
  assert.equal(await unconfigured.available(), false);
  await assert.rejects(() => unconfigured.convert('/tmp/in.pdf', {}), /NAVORIKA_ALLOW_EXTERNAL_CDR_UPLOAD=true/);

  const validCdr = makeMinimalRiff('CDR7');
  let step = 0;
  const mockFetch: typeof fetch = async (url) => {
    const href = String(url);
    if (href.endsWith('/convert')) {
      return Response.json({ id: 'job-1', status: 'queued' });
    }
    if (href.endsWith('/conversions/job-1')) {
      step += 1;
      return Response.json({
        id: 'job-1',
        status: step === 1 ? 'processing' : 'completed',
        download_url: 'https://asanconvert.com/files/result.cdr',
      });
    }
    if (href.endsWith('/files/result.cdr')) {
      return new Response(new Uint8Array(validCdr), { status: 200 });
    }
    return new Response(null, { status: 404 });
  };

  await withCorelJob(async (directory) => {
    const pdf = await PDFDocument.create();
    pdf.addPage([200, 200]);
    const inputPath = join(directory, 'in.pdf');
    const outputPath = join(directory, 'out.cdr');
    await writeFile(inputPath, await pdf.save());

    const adapter = createAsanConvertCdrWriter(
      resolveAsanConvertConfig(
        {
          ASANCONVERT_API_KEY: 'secret-key',
          NAVORIKA_ALLOW_EXTERNAL_CDR_UPLOAD: 'true',
          ASANCONVERT_POLL_INTERVAL_MS: '250',
        },
        mockFetch,
      ),
    );
    assert.equal(await adapter.available(), true);
    const result = await adapter.convert(inputPath, { outputPath, cdrVersion: 'cdr7' });
    assert.equal(result.path, outputPath);
    assert.equal(createHash('sha256').update(await import('node:fs').then((m) => m.readFileSync(outputPath))).digest('hex').length, 64);
  });
});
