import assert from 'node:assert/strict';
import test from 'node:test';
import { chmod, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { PDFDocument } from 'pdf-lib';
import { createAsanConvertCdrWriter, resolveAsanConvertConfig } from './asanconvert-provider';
import { assertValidNativeCdrBytes } from './cdr-signature';
import {
  convertPdfToExperimentalCdr,
  getConfiguredCdrWriter,
  getExperimentalCdrCapabilities,
  isNativeCdrFeatureFlagEnabled,
} from './cdr-writer';
import { createCoralCraftCdrWriter, resolveCoralCraftConfig } from './coralcraft-provider';
import { withCorelJob } from './job-manager';

function makeMinimalRiff(form: string): Uint8Array {
  const buf = new Uint8Array(24);
  const enc = new TextEncoder();
  buf.set(enc.encode('RIFF'), 0);
  buf[4] = 16;
  buf.set(enc.encode(form), 8);
  buf.set(enc.encode('vrsn'), 12);
  return buf;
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

test('native CDR 4-state feature gating blocks runtime use and separates engine presence from public approval', async () => {
  assert.equal(isNativeCdrFeatureFlagEnabled({}), false);
  const writer = getConfiguredCdrWriter({});
  assert.equal(writer.enabled, false);
  assert.equal(await writer.provider.available(), false);

  const caps = await getExperimentalCdrCapabilities({});
  assert.equal(caps.experimentalEnabled, false);
  assert.equal(caps.coreldrawAcceptanceVerified, false);
  assert.equal(caps.publicEnabled, false);
  assert.equal(caps.cdrWrite, false);
  assert.equal(caps.experimentalCdrWrite, false);
  assert.equal(caps.experimentalCdrProvider, 'none');

  // Engine binary installed + public flag set WITHOUT CorelDRAW desktop verification must remain blocked.
  const unverifiedPublic = await getExperimentalCdrCapabilities({
    NAVORIKA_NATIVE_CDR_PUBLIC: 'true',
    NAVORIKA_CORALCRAFT_BIN: process.execPath,
    NAVORIKA_CORALCRAFT_SANDBOX: 'bwrap',
  });
  assert.equal(unverifiedPublic.publicEnabled, false);
  assert.equal(unverifiedPublic.cdrWrite, false);
  assert.equal(unverifiedPublic.experimentalCdrWrite, false);

  const req = new FormData();
  const pdf = new TextEncoder().encode('%PDF-1.7\n');
  req.set('file', new File([pdf], 'sample.pdf', { type: 'application/pdf' }));
  req.set('kind', 'pdf-to-corel');
  req.set('inputFormat', 'pdf');
  req.set('output', 'cdr');

  const { POST } = await import('../../../app/api/coreldraw/convert/route');
  const response = await POST(new Request('https://navorika.com/api/coreldraw/convert', { method: 'POST', body: req }));
  assert.equal(response.status, 403);
  assert.equal(response.headers.get('x-robots-tag'), 'noindex, nofollow, noarchive');
});

test('CoralCraft provider refuses unsandboxed execution, passes secrets via stdin (--commands -), and rejects traversal/huge/malformed PDFs', async () => {
  // 1. Refuse unsandboxed ('none' / bare 'prlimit' without bwrap) and uncontainerized 'container' mode fail-closed
  for (const mode of ['none', 'prlimit', 'container']) {
    const p = createCoralCraftCdrWriter(
      resolveCoralCraftConfig({
        NAVORIKA_CORALCRAFT_BIN: process.execPath,
        NAVORIKA_CORALCRAFT_SANDBOX: mode,
      }),
    );
    assert.equal(await p.available(), false, `expected mode ${mode} to fail availability`);
    await assert.rejects(() => p.convert('/tmp/in.pdf', { directory: '/tmp' }), /unsandboxed|Container sandbox mode/);
  }

  const pdfDoc = await PDFDocument.create();
  pdfDoc.addPage([200, 200]);
  const pdfBytes = await pdfDoc.save();

  await withCorelJob(async (dir) => {
    const inputPath = join(dir, 'in.pdf');
    const mockCli = join(dir, 'mock-coralcraft.sh');
    const capturedArgsFile = join(dir, 'captured-argv.txt');
    await writeFile(inputPath, pdfBytes);
    await writeFile(
      mockCli,
      `#!/usr/bin/env bash
set -e
printf '%s\n' "$*" > ${JSON.stringify(capturedArgsFile)}
STDIN_JSON=$(cat)
OUT_PATH=$(python3 -c 'import sys,json; steps=json.loads(sys.stdin.read()); assert steps[0]["params"]["password"]=="top-secret-pw"; print(steps[1]["params"]["path"])' <<< "$STDIN_JSON")
python3 - "$OUT_PATH" <<'PY'
import sys
b = bytearray(24)
b[0:4] = b'RIFF'; b[4] = 16; b[8:12] = b'CDR7'; b[12:16] = b'vrsn'
open(sys.argv[1], 'wb').write(b)
PY
`,
    );
    await chmod(mockCli, 0o755);

    const result = await convertPdfToExperimentalCdr({
      inputPath,
      originalName: 'demo-sheet.pdf',
      directory: dir,
      password: 'top-secret-pw',
      env: {
        ...process.env,
        NAVORIKA_NATIVE_CDR_EXPERIMENTAL: 'true',
        NAVORIKA_NATIVE_CDR_PROVIDER: 'coralcraft',
        NAVORIKA_CORALCRAFT_BIN: mockCli,
        NAVORIKA_CORALCRAFT_SANDBOX: 'bwrap',
      },
    });

    assert.equal(result.fileName, 'demo-sheet.cdr');
    assert.equal(result.mime, 'application/vnd.corel-draw');
    assert.equal(result.noticeCode, 'experimental-native-cdr-unverified-desktop');

    const { readFile } = await import('node:fs/promises');
    const argvLine = await readFile(capturedArgsFile, 'utf8');
    assert.equal(argvLine.trim(), 'run --commands -', 'CLI argv must not contain JSON params or passwords');
    assert.equal(argvLine.includes('top-secret-pw'), false);

    // 2. Reject path traversal outside job directory
    const bwrapProvider = createCoralCraftCdrWriter(
      resolveCoralCraftConfig({
        NAVORIKA_CORALCRAFT_BIN: mockCli,
        NAVORIKA_CORALCRAFT_SANDBOX: 'bwrap',
      }),
    );
    await assert.rejects(
      () => bwrapProvider.convert(join(dir, '../etc/passwd'), { directory: dir }),
      /outside isolated job workspace/,
    );
    await assert.rejects(
      () => bwrapProvider.convert(inputPath, { directory: dir, outputPath: '/tmp/escape.cdr' }),
      /outside isolated job workspace/,
    );

    // 3. Reject malformed PDF before launching subprocess
    const corruptPath = join(dir, 'corrupt.pdf');
    await writeFile(corruptPath, '%PDF-1.7\nCORRUPT');
    await assert.rejects(
      () =>
        convertPdfToExperimentalCdr({
          inputPath: corruptPath,
          originalName: 'corrupt.pdf',
          directory: dir,
          env: {
            ...process.env,
            NAVORIKA_NATIVE_CDR_EXPERIMENTAL: 'true',
            NAVORIKA_CORALCRAFT_BIN: mockCli,
            NAVORIKA_CORALCRAFT_SANDBOX: 'bwrap',
          },
        }),
      /Could not inspect the uploaded PDF structure safely/,
    );
  });

  // 4. Reject >50-page PDFs cleanly before invoking worker
  const bigPdf = await PDFDocument.create();
  for (let i = 0; i < 51; i += 1) bigPdf.addPage([100, 100]);
  const bigBytes = await bigPdf.save();

  await withCorelJob(async (dir) => {
    const inputPath = join(dir, 'big.pdf');
    await writeFile(inputPath, bigBytes);
    await assert.rejects(
      () =>
        convertPdfToExperimentalCdr({
          inputPath,
          originalName: 'big.pdf',
          directory: dir,
          env: {
            NAVORIKA_NATIVE_CDR_EXPERIMENTAL: 'true',
            NAVORIKA_CORALCRAFT_BIN: process.execPath,
            NAVORIKA_CORALCRAFT_SANDBOX: 'bwrap',
          },
        }),
      /50-page conversion limit/,
    );
  });
});

test('AsanConvert adapter enforces explicit upload opt-in and validates mocked REST polling + CDR signature', async () => {
  const disabled = createAsanConvertCdrWriter(
    resolveAsanConvertConfig({ ASANCONVERT_API_KEY: 'test-key' }),
  );
  assert.equal(await disabled.available(), false);
  await assert.rejects(() => disabled.convert('/tmp/none.pdf', {}), /External third-party upload is disabled/);

  let callCount = 0;
  const mockFetch: typeof fetch = async (url) => {
    callCount += 1;
    const u = String(url);
    if (u.endsWith('/convert')) {
      return new Response(JSON.stringify({ id: 'job-42', status: 'queued' }), { status: 200 });
    }
    if (u.endsWith('/conversions/job-42')) {
      return new Response(
        JSON.stringify({ id: 'job-42', status: 'completed', download_url: 'https://asanconvert.com/dl/job-42.cdr', target_version: 'x7' }),
        { status: 200 },
      );
    }
    return new Response(Buffer.from(makeMinimalRiff('CDRE')), { status: 200 });
  };

  await withCorelJob(async (dir) => {
    const inPdf = join(dir, 'src.pdf');
    await writeFile(inPdf, '%PDF-1.7\n');
    const adapter = createAsanConvertCdrWriter(
      resolveAsanConvertConfig(
        {
          ASANCONVERT_API_KEY: 'test-key',
          NAVORIKA_ALLOW_EXTERNAL_CDR_UPLOAD: 'true',
          ASANCONVERT_POLL_INTERVAL_MS: '1',
        },
        mockFetch,
      ),
    );
    assert.equal(await adapter.available(), true);
    const res = await adapter.convert(inPdf, { directory: dir, targetVersion: 'x7' });
    assert.equal(callCount, 3);
    assert.equal(res.version, 'asanconvert:x7:CDRE');
  });
});
