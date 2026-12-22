import assert from 'node:assert/strict';
import { resolve } from 'node:path';
import { withCadJob } from '../src/lib/converters/step-3dpdf/job-manager';
import { convertStepTo3dPdf } from '../src/lib/converters/step-3dpdf/conversion-pipeline';
import { getCorelCapabilities } from '../src/lib/converters/coreldraw/capabilities';

async function preflight() {
  if (!process.argv.includes('--step-only')) {
    const capabilities = await getCorelCapabilities();
    assert.ok(capabilities.cdrRead, 'CDR reader unavailable on this host');
  }
  const originalName = 'six-hole-flange.step';
  const inputPath = resolve('public/examples', originalName);
  const result = await withCadJob(directory => convertStepTo3dPdf({ directory, inputPath, originalName }));
  assert.equal(result.metadata.solids, 1);
  assert.ok(result.metadata.triangles > 0);
  console.log('Flange passed linked PRC validation:', result.metadata.triangles, 'triangles');
}

preflight().catch(error => {
  console.error('Flagship preflight failed before deployment:', error);
  process.exitCode = 1;
});
