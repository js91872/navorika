import assert from 'node:assert/strict';
import { once } from 'node:events';
import { createServer } from 'node:http';
import { spawn, type ChildProcess } from 'node:child_process';
import test from 'node:test';
import { PDFDocument } from 'pdf-lib';

test('deployment HTTP smoke accepts linked PRC and fails closed on non-3D or API error', async () => {
  const pdf = await PDFDocument.create();
  const page = pdf.addPage();
  const unlinked = await pdf.save();
  const ctx = pdf.context;
  // Synthetic PRC signature fixture exercises structure validation, not geometry.
  const payload = new TextEncoder().encode('PRC' + '0'.repeat(64));
  const stream = ctx.register(ctx.flateStream(payload, { Type: '3D', Subtype: 'PRC' }));
  page.node.addAnnot(ctx.register(ctx.obj({ Type: 'Annot', Subtype: '3D', '3DD': stream, Rect: [0, 0, 100, 100] })));
  const linked = await pdf.save();
  let mode = 'linked';
  let requests = 0;
  const server = createServer(async (req, res) => {
    const chunks = [];
    for await (const chunk of req) chunks.push(chunk);
    const body = Buffer.concat(chunks).toString('latin1');
    if (req.method !== 'POST' || req.url !== '/api/step-to-3d-pdf/convert' ||
      !body.includes('filename="six-hole-flange.step"') || !body.includes('ISO-10303-21')) {
      res.writeHead(400).end();
      return;
    }
    requests++;
    if (mode === 'error') {
      res.writeHead(422).end('conversion failed');
      return;
    }
    res.writeHead(200, { 'content-type': 'application/pdf', 'x-cad-solids': '1', 'x-cad-triangles': '100' });
    res.end(mode === 'linked' ? linked : unlinked);
  });
  server.listen(0, '127.0.0.1');
  try {
    await once(server, 'listening');
    const addr = server.address();
    assert.ok(addr && typeof addr !== 'string');
    for (const value of ['linked', 'unlinked', 'error']) {
      mode = value;
      const child: ChildProcess = spawn(process.execPath, ['--import', 'tsx', 'scripts/step-deploy-smoke.ts', `http://127.0.0.1:${addr.port}`], { stdio: ['ignore', 'pipe', 'pipe'] });
      let output = '';
      child.stdout?.on('data', chunk => { output += chunk; });
      child.stderr?.on('data', chunk => { output += chunk; });
      const code: number | null = (await once(child, 'close'))[0];
      assert.equal(code, value === 'linked' ? 0 : 1, output);
    }
    assert.equal(requests, 3);
  } finally {
    server.close();
  }
});
