import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { assertValidPdfOutput } from '../src/lib/converters/step-3dpdf/validation';

async function smoke() {
  const origin = process.argv[2];
  assert.ok(origin, 'Provide the deployed origin');
  const model = await readFile('public/examples/six-hole-flange.step');
  const form = new FormData();
  form.set('file', new Blob([new Uint8Array(model)], { type: 'application/octet-stream' }), 'six-hole-flange.step');
  const response = await fetch(new URL('/api/step-to-3d-pdf/convert', origin), {
    method: 'POST',
    body: form,
    signal: AbortSignal.timeout(180_000),
    redirect: 'error',
  });
  assert.equal(response.status, 200, 'STEP conversion HTTP status');
  assert.match(response.headers.get('content-type') ?? '', /^application\/pdf\b/i);
  assert.equal(response.headers.get('x-cad-solids'), '1');
  assert.ok(Number(response.headers.get('x-cad-triangles')) > 0, 'Expected tessellated geometry');
  await assertValidPdfOutput(new Uint8Array(await response.arrayBuffer()));
  console.log('Deployed STEP endpoint passed: flange PDF with page-linked PRC');
}
smoke().catch(error => {
  console.error('STEP endpoint smoke test failed:', error);
  process.exitCode = 1;
});
