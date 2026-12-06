import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import test from 'node:test';
import { access, chmod, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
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
} from './cdr-writer';
import { createCoralCraftCdrWriter, resolveCoralCraftConfig } from './coralcraft-provider';
import { getActiveCorelJobs, getQueuedCorelJobs, withCorelJob } from './job-manager';

function makeMinimalRiff(form: string): Uint8Array {
  const buf = new Uint8Array(24);
  const enc = new TextEncoder();
  buf.set(enc.encode('RIFF'), 0);
  buf[4] = 16;
  buf.set(enc.encode(form), 8);
  buf.set(enc.encode('vrsn'), 12);
  return buf;
}

const VALID_TESTER_TOKEN = 'test-staging-token-minimum-32-chars-ok';

function mockCoralCraftWorkerScript(extraLogic = ''): string {
  return [
    '#!/usr/bin/env python3',
    'import json, sys',
    'if sys.argv[1:4] != ["run", "--commands", "-"]:',
    '    sys.stderr.write("expected run --commands -\\n")',
    '    sys.exit(2)',
    'raw = sys.stdin.read()',
    'steps = json.loads(raw)',
    extraLogic,
    'for step in steps:',
    '    p = step.get("params") or {}',
    '    cmd = step.get("command")',
    '    if cmd == "document.pdfInfo":',
    '        print(json.dumps({"command": "document.pdfInfo", "step": "cmd", "result": {"pages": 1, "needsPassword": False, "pageInfo": [{"width": 595, "height": 842, "rotation": 0}]}}))',
    '    elif cmd == "document.open":',
    '        print(json.dumps({"command": "document.open", "step": "cmd", "result": {"warnings": []}}))',
    '    elif cmd == "document.export":',
    '        data = b"RIFF" + (16).to_bytes(4, "little") + b"CDR7vrsn" + bytes(8)',
    '        open(p["path"], "wb").write(data)',
    '        print(json.dumps({"command": "document.export", "step": "cmd", "result": {"bytes": 24, "format": "cdr", "path": p["path"], "warnings": []}}))',
  ].join('\n');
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

test('native CDR 4-state rollout, public acceptance binding, and tester auth isolation', async () => {
  assert.equal(isNativeCdrFeatureFlagEnabled({}), false);
  const disabledWriter = getConfiguredCdrWriter({});
  assert.equal(disabledWriter.enabled, false);
  assert.equal(disabledWriter.providerName, 'none');

  // State 1: Anonymous public callers see cdrWrite=false & experimentalCdrWrite=false even if NAVORIKA_NATIVE_CDR_EXPERIMENTAL=true
  const publicViewWithExpFlag = await getExperimentalCdrCapabilities(
    { NAVORIKA_NATIVE_CDR_EXPERIMENTAL: 'true' },
    { isAuthorizedTester: false },
  );
  assert.equal(publicViewWithExpFlag.experimentalCdrWrite, false);
  assert.equal(publicViewWithExpFlag.experimentalEnabled, false);
  assert.equal(publicViewWithExpFlag.cdrWrite, false);
  assert.equal(publicViewWithExpFlag.engineInstalled, false);

  await withCorelJob(async (directory) => {
    const workerBin = join(directory, 'mock-coralcraft');
    await writeFile(workerBin, mockCoralCraftWorkerScript(), 'utf8');
    await chmod(workerBin, 0o755);
    const binSha = createHash('sha256').update(await readFile(workerBin)).digest('hex');

    // State 2: Authenticated tester sees experimentalCdrWrite=true while publicEnabled stays false
    const testerView = await getExperimentalCdrCapabilities(
      {
        NAVORIKA_NATIVE_CDR_EXPERIMENTAL: 'true',
        NAVORIKA_CORALCRAFT_BIN: workerBin,
        NAVORIKA_CORALCRAFT_SANDBOX: 'container',
        NAVORIKA_CORALCRAFT_CONTAINERIZED: 'true',
      },
      { isAuthorizedTester: true },
    );
    assert.equal(testerView.engineInstalled, true);
    assert.equal(testerView.experimentalEnabled, true);
    assert.equal(testerView.publicEnabled, false);
    assert.equal(testerView.cdrWrite, false);
    assert.equal(testerView.experimentalCdrWrite, true);
    assert.equal(testerView.textMode, 'outlines');

    // State 3: Public flag WITHOUT acceptance binding (missing ACCEPTED_ENGINE / wrong SHA / text mode / asanconvert) stays blocked
    const wrongEngineCaps = await getExperimentalCdrCapabilities({
      NAVORIKA_NATIVE_CDR_PUBLIC: 'true',
      NAVORIKA_CORELDRAW_ACCEPTANCE_VERIFIED: 'true',
      NAVORIKA_CORELDRAW_ACCEPTED_ENGINE: 'coralcraft:wrong:phase1',
      NAVORIKA_CORALCRAFT_BIN: workerBin,
      NAVORIKA_CORALCRAFT_SANDBOX: 'container',
      NAVORIKA_CORALCRAFT_CONTAINERIZED: 'true',
    });
    assert.equal(wrongEngineCaps.acceptanceBindingValid, false);
    assert.equal(wrongEngineCaps.publicEnabled, false);
    assert.equal(wrongEngineCaps.cdrWrite, false);

    const wrongSha = await isAcceptanceBoundToValidatedEngine({
      NAVORIKA_CORELDRAW_ACCEPTANCE_VERIFIED: 'true',
      NAVORIKA_CORELDRAW_ACCEPTED_ENGINE: ACCEPTED_NATIVE_CDR_ENGINE_ID,
      NAVORIKA_CORALCRAFT_BIN: workerBin,
      NAVORIKA_CORELDRAW_ACCEPTED_BIN_SHA256: '0'.repeat(64),
    });
    assert.equal(wrongSha, false);

    const textModeUnbound = await isAcceptanceBoundToValidatedEngine({
      NAVORIKA_CORELDRAW_ACCEPTANCE_VERIFIED: 'true',
      NAVORIKA_CORELDRAW_ACCEPTED_ENGINE: ACCEPTED_NATIVE_CDR_ENGINE_ID,
      NAVORIKA_CORALCRAFT_TEXT_MODE: 'text',
    });
    assert.equal(textModeUnbound, false);

    // State 4: Full valid acceptance binding enables publicEnabled & cdrWrite cleanly
    const fullPublicCaps = await getExperimentalCdrCapabilities({
      NAVORIKA_NATIVE_CDR_PUBLIC: 'true',
      NAVORIKA_CORELDRAW_ACCEPTANCE_VERIFIED: 'true',
      NAVORIKA_CORELDRAW_ACCEPTED_ENGINE: ACCEPTED_NATIVE_CDR_ENGINE_ID,
      NAVORIKA_CORELDRAW_ACCEPTED_BIN_SHA256: binSha,
      NAVORIKA_CORALCRAFT_BIN: workerBin,
      NAVORIKA_CORALCRAFT_SANDBOX: 'container',
      NAVORIKA_CORALCRAFT_CONTAINERIZED: 'true',
    });
    assert.equal(fullPublicCaps.acceptanceBindingValid, true);
    assert.equal(fullPublicCaps.publicEnabled, true);
    assert.equal(fullPublicCaps.cdrWrite, true);
  });
});

test('POST /api/coreldraw/convert rejects public native CDR bypass even when experimental is enabled, allows authenticated tester, and preserves PDF fallback', async () => {
  const prevExp = process.env.NAVORIKA_NATIVE_CDR_EXPERIMENTAL;
  const prevToken = process.env.NAVORIKA_NATIVE_CDR_STAGING_TOKEN;
  const prevBin = process.env.NAVORIKA_CORALCRAFT_BIN;
  const prevSandbox = process.env.NAVORIKA_CORALCRAFT_SANDBOX;
  const prevContainerized = process.env.NAVORIKA_CORALCRAFT_CONTAINERIZED;
  const binDir = await mkdtemp(join(tmpdir(), 'navorika-cdr-bin-'));

  try {
    const workerBin = join(binDir, 'api-mock-coralcraft');
    await writeFile(workerBin, mockCoralCraftWorkerScript(), 'utf8');
    await chmod(workerBin, 0o755);

    process.env.NAVORIKA_NATIVE_CDR_EXPERIMENTAL = 'true';
    process.env.NAVORIKA_NATIVE_CDR_STAGING_TOKEN = VALID_TESTER_TOKEN;
    process.env.NAVORIKA_CORALCRAFT_BIN = workerBin;
    process.env.NAVORIKA_CORALCRAFT_SANDBOX = 'container';
    process.env.NAVORIKA_CORALCRAFT_CONTAINERIZED = 'true';

    clearRateLimit('coreldraw:203.0.113.10');
    clearRateLimit('coreldraw:native-cdr:203.0.113.10');
    clearRateLimit('coreldraw:native-cdr:__global__');

    const { GET } = await import('../../../app/api/coreldraw/capabilities/route');
    const anonCapRes = await GET(new Request('https://navorika.com/api/coreldraw/capabilities'));
    const anonCaps = (await anonCapRes.json()) as { cdrWrite: boolean; experimentalCdrWrite: boolean };
    assert.equal(anonCaps.cdrWrite, false);
    assert.equal(anonCaps.experimentalCdrWrite, false);

    const authCapRes = await GET(
      new Request('https://navorika.com/api/coreldraw/capabilities', {
        headers: { 'x-navorika-cdr-tester-token': VALID_TESTER_TOKEN },
      }),
    );
    const authCaps = (await authCapRes.json()) as { experimentalCdrWrite: boolean; cdrWrite: boolean };
    assert.equal(authCaps.experimentalCdrWrite, true);
    assert.equal(authCaps.cdrWrite, false);

    const { POST } = await import('../../../app/api/coreldraw/convert/route');
    const pdfDoc = await PDFDocument.create();
    pdfDoc.addPage([200, 100]);
    const pdfBytes = new Uint8Array(await pdfDoc.save());

    const makeForm = (out: string) => {
      const fd = new FormData();
      fd.set('file', new File([pdfBytes], 'sample.pdf', { type: 'application/pdf' }));
      fd.set('kind', 'pdf-to-corel');
      fd.set('inputFormat', 'pdf');
      fd.set('output', out);
      return fd;
    };

    const unauthCdrRes = await POST(
      new Request('https://navorika.com/api/coreldraw/convert', {
        method: 'POST',
        headers: { 'x-forwarded-for': '203.0.113.10' },
        body: makeForm('cdr'),
      }),
    );
    assert.equal(unauthCdrRes.status, 403);

    const authCdrRes = await POST(
      new Request('https://navorika.com/api/coreldraw/convert', {
        method: 'POST',
        headers: {
          'x-forwarded-for': '203.0.113.10',
          'x-navorika-cdr-tester-token': VALID_TESTER_TOKEN,
        },
        body: makeForm('cdr'),
      }),
    );
    assert.equal(authCdrRes.status, 200);
    assert.match(authCdrRes.headers.get('x-conversion-note') ?? '', /editable vector curves/i);
    const outBytes = new Uint8Array(await authCdrRes.arrayBuffer());
    assert.equal(assertValidNativeCdrBytes(outBytes).versionCode, 'CDR7');

    // PDF fallback remains available to public users even without tester token
    const publicPdfFallback = await POST(
      new Request('https://navorika.com/api/coreldraw/convert', {
        method: 'POST',
        headers: { 'x-forwarded-for': '203.0.113.10' },
        body: makeForm('pdf'),
      }),
    );
    assert.equal(publicPdfFallback.status, 200);
    assert.equal(publicPdfFallback.headers.get('content-type'), 'application/pdf');

    // Stricter native CDR per-IP rate limit (5/min: 1 prior unauth + 1 prior auth + 3 = 5, 6th returns 429)
    for (let i = 0; i < 3; i += 1) {
      const ok = await POST(
        new Request('https://navorika.com/api/coreldraw/convert', {
          method: 'POST',
          headers: {
            'x-forwarded-for': '203.0.113.10',
            'x-navorika-cdr-tester-token': VALID_TESTER_TOKEN,
          },
          body: makeForm('cdr'),
        }),
      );
      assert.equal(ok.status, 200);
    }
    const rateLimitedCdr = await POST(
      new Request('https://navorika.com/api/coreldraw/convert', {
        method: 'POST',
        headers: {
          'x-forwarded-for': '203.0.113.10',
          'x-navorika-cdr-tester-token': VALID_TESTER_TOKEN,
        },
        body: makeForm('cdr'),
      }),
    );
    assert.equal(rateLimitedCdr.status, 429);
    assert.ok(Number(rateLimitedCdr.headers.get('retry-after')) >= 1);
  } finally {
    process.env.NAVORIKA_NATIVE_CDR_EXPERIMENTAL = prevExp;
    process.env.NAVORIKA_NATIVE_CDR_STAGING_TOKEN = prevToken;
    process.env.NAVORIKA_CORALCRAFT_BIN = prevBin;
    process.env.NAVORIKA_CORALCRAFT_SANDBOX = prevSandbox;
    process.env.NAVORIKA_CORALCRAFT_CONTAINERIZED = prevContainerized;
    await rm(binDir, { recursive: true, force: true });
  }
});

test('CoralCraft enforces non-root UID, isolated preflight inside worker, stdin secrets, and alpha-mask rejection/warning', async () => {
  // Non-root enforcement (UID 0 refused in both bwrap and container modes)
  const rootCfg = resolveCoralCraftConfig({
    NAVORIKA_CORALCRAFT_SANDBOX: 'container',
    NAVORIKA_CORALCRAFT_CONTAINERIZED: 'true',
    NAVORIKA_INTERNAL_TEST_UID: '0',
  });
  const rootWriter = createCoralCraftCdrWriter(rootCfg);
  assert.equal(await rootWriter.available(), false);
  await assert.rejects(() => rootWriter.convert('/tmp/a.pdf', { directory: '/tmp' }), /as root/i);

  // Unsandboxed modes rejected fail-closed
  assert.equal(resolveCoralCraftConfig({ NAVORIKA_CORALCRAFT_SANDBOX: 'none' }).sandboxMode, 'invalid');
  assert.equal(resolveCoralCraftConfig({ NAVORIKA_CORALCRAFT_SANDBOX: 'prlimit' }).sandboxMode, 'invalid');
  assert.equal(resolveCoralCraftConfig({ NAVORIKA_CORALCRAFT_SANDBOX: 'container' }).sandboxMode, 'invalid');

  await withCorelJob(async (directory) => {
    const mockCli = join(directory, 'mock-coralcraft');
    await writeFile(
      mockCli,
      [
        '#!/usr/bin/env python3',
        'import json, sys',
        'if "super-secret-pw" in " ".join(sys.argv[1:]):',
        '    sys.exit(99)',
        'steps = json.loads(sys.stdin.read())',
        'for step in steps:',
        '    p = step.get("params") or {}',
        '    cmd = step.get("command")',
        '    if cmd == "document.pdfInfo":',
        '        if "51pages" in p["path"]:',
        '            print(json.dumps({"command": "document.pdfInfo", "step": "cmd", "result": {"pages": 51, "needsPassword": False, "pageInfo": [{"width": 595, "height": 842}]}}))',
        '        elif "locked" in p["path"] and p.get("password") != "super-secret-pw":',
        '            print(json.dumps({"command": "document.pdfInfo", "step": "cmd", "result": {"pages": 0, "needsPassword": True, "wrongPassword": bool(p.get("password")), "pageInfo": []}}))',
        '        else:',
        '            print(json.dumps({"command": "document.pdfInfo", "step": "cmd", "result": {"pages": 1, "needsPassword": False, "pageInfo": [{"width": 595, "height": 842}]}}))',
        '    elif cmd == "document.open":',
        '        print(json.dumps({"command": "document.open", "step": "cmd", "result": {"warnings": []}}))',
        '    elif cmd == "document.export":',
        '        data = b"RIFF" + (16).to_bytes(4, "little") + b"CDR7vrsn" + bytes(8)',
        '        open(p["path"], "wb").write(data)',
        '        w = ["raster bitmap contains an alpha transparency mask (CDR7 RI mask); transparent regions may render as solid black"] if "alpha" in p["path"] else []',
        '        print(json.dumps({"command": "document.export", "step": "cmd", "result": {"bytes": 24, "format": "cdr", "path": p["path"], "warnings": w}}))',
      ].join('\n'),
      'utf8',
    );
    await chmod(mockCli, 0o755);

    const env = {
      NAVORIKA_NATIVE_CDR_EXPERIMENTAL: 'true',
      NAVORIKA_CORALCRAFT_BIN: mockCli,
      NAVORIKA_CORALCRAFT_SANDBOX: 'container',
      NAVORIKA_CORALCRAFT_CONTAINERIZED: 'true',
    };

    const okPdf = join(directory, 'ok.pdf');
    await writeFile(okPdf, '%PDF-1.7\n%mock\n');
    const okRes = await convertPdfToExperimentalCdr({
      inputPath: okPdf,
      originalName: 'design.pdf',
      directory,
      password: 'super-secret-pw',
      isAuthorizedTester: true,
      env,
    });
    assert.equal(okRes.version, 'cdr7:CDR7');

    // Preflight 51 pages enforced inside worker boundary
    const manyPdf = join(directory, '51pages.pdf');
    await writeFile(manyPdf, '%PDF-1.7\n%mock\n');
    await assert.rejects(
      () =>
        convertPdfToExperimentalCdr({
          inputPath: manyPdf,
          originalName: '51pages.pdf',
          directory,
          isAuthorizedTester: true,
          env,
        }),
      /50-page conversion limit/,
    );

    // Preflight password enforced inside worker boundary without leaking password
    const lockedPdf = join(directory, 'locked.pdf');
    await writeFile(lockedPdf, '%PDF-1.7\n%mock\n');
    await assert.rejects(
      () =>
        convertPdfToExperimentalCdr({
          inputPath: lockedPdf,
          originalName: 'locked.pdf',
          directory,
          isAuthorizedTester: true,
          env,
        }),
      /Password-protected PDFs require/,
    );

    // Alpha transparency mask rejected by default (no corrupt black-box download), allowed with warning when policy=warn
    const alphaPdf = join(directory, 'alpha.pdf');
    await writeFile(alphaPdf, '%PDF-1.7\n%mock\n');
    await assert.rejects(
      () =>
        convertPdfToExperimentalCdr({
          inputPath: alphaPdf,
          originalName: 'alpha.pdf',
          directory,
          isAuthorizedTester: true,
          env,
        }),
      /alpha transparency|alpha-mask/i,
    );

    const warnRes = await convertPdfToExperimentalCdr({
      inputPath: alphaPdf,
      originalName: 'alpha.pdf',
      directory,
      isAuthorizedTester: true,
      env: { ...env, NAVORIKA_CORALCRAFT_ALPHA_BITMAP_POLICY: 'warn' },
    });
    assert.equal(warnRes.warnings.length, 1);
    assert.match(warnRes.warnings[0], /alpha transparency mask/i);

    // Path traversal blocked cleanly
    const writer = createCoralCraftCdrWriter(resolveCoralCraftConfig(env));
    await assert.rejects(
      () => writer.convert(okPdf, { directory, outputPath: join(directory, '..', 'escaped.cdr') }),
      /outside isolated job workspace/,
    );
  });
});

test('bounded job queue enforces max concurrency, overflows cleanly, and cleans temp dirs on timeout/error', async () => {
  let maxObservedActive = 0;
  const createdDirs: string[] = [];

  const runWork = (delayMs: number) =>
    withCorelJob(
      async (dir) => {
        createdDirs.push(dir);
        maxObservedActive = Math.max(maxObservedActive, getActiveCorelJobs());
        await new Promise((r) => setTimeout(r, delayMs));
        return dir;
      },
      { maxConcurrent: 2, maxQueueLength: 2, queueTimeoutMs: 500 },
    );

  // 4 concurrent jobs with maxConcurrent=2 and maxQueueLength=2 -> all 4 run cleanly (max 2 simultaneous), 5th overflows 503
  const settled = await Promise.allSettled([
    runWork(40),
    runWork(40),
    runWork(40),
    runWork(40),
    runWork(40),
  ]);
  const fulfilled = settled.filter((r) => r.status === 'fulfilled');
  const rejected = settled.filter((r) => r.status === 'rejected');
  assert.equal(fulfilled.length, 4);
  assert.equal(rejected.length, 1);
  assert.match((rejected[0] as PromiseRejectedResult).reason.message, /queue is full/i);
  assert.equal(maxObservedActive, 2);
  assert.equal(getActiveCorelJobs(), 0);
  assert.equal(getQueuedCorelJobs(), 0);
  for (const dir of createdDirs) {
    await assert.rejects(() => access(dir));
  }

  // Queue wait timeout rejects cleanly when workers stay occupied longer than queueTimeoutMs
  const slowWorker = withCorelJob(() => new Promise((r) => setTimeout(r, 120)), { maxConcurrent: 1, maxQueueLength: 2, queueTimeoutMs: 500 });
  const timedOutWaiter = withCorelJob(async () => 'never', { maxConcurrent: 1, maxQueueLength: 2, queueTimeoutMs: 40 });
  await assert.rejects(() => timedOutWaiter, /Queue wait time exceeded/);
  await slowWorker;
  assert.equal(getActiveCorelJobs(), 0);
  assert.equal(getQueuedCorelJobs(), 0);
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
  });
});
