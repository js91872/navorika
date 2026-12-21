'use client';

import { useState } from 'react';
import { sampleInputs } from './sampleInputs';

export default function SampleDownloads({ slug }: { slug: string }) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const step = slug === 'step-to-3d-pdf-converter';
  const image = slug === 'rgb-cmyk-image-checker';
  const input = step ? '/examples/six-hole-flange.step' : sampleInputs.proof;
  const name = step ? 'six-hole-flange.step' : 'flange-proof.pdf';
  async function generate() {
    setBusy(true);
    setError('');
    try {
      const data = new FormData();
      const source = step ? await fetch(input) : null;
      if (source && !source.ok) throw new Error();
      const blob = source ? await source.blob() : Uint8Array.from(atob(input.split(',')[1]), c => c.charCodeAt(0));
      data.append('file', new Blob([blob], { type: step ? 'application/octet-stream' : 'application/pdf' }), name);
      if (!step) {
        data.set('kind', 'pdf-to-corel');
        data.set('inputFormat', 'pdf');
        data.set('output', 'cdr');
      }
      const response = await fetch(step ? '/api/step-to-3d-pdf/convert' : '/api/coreldraw/convert', { method: 'POST', body: data });
      if (!response.ok) throw new Error();
      const result = await response.blob();
      const signature = await result.slice(0, 12).text();
      if (step ? !signature.startsWith('%PDF-') : !(signature.startsWith('RIFF') && signature.slice(8,12) === 'CDR7')) throw new Error();
      const link = document.createElement('a');
      link.href = URL.createObjectURL(result);
      link.download = step ? 'six-hole-flange-3d.pdf' : 'flange-proof.cdr';
      document.body.appendChild(link);
      link.click();
      link.remove();
      setTimeout(() => URL.revokeObjectURL(link.href), 60000);
    } catch {
      setError('Sample conversion unavailable. Download the source to inspect it or try again later.');
    } finally { setBusy(false); }
  }
  return <section className="space-y-3 rounded-xl border p-5 text-sm [&_a]:font-bold [&_a]:underline">
    <h2 className="text-lg font-bold">Try a sample file</h2>
    {image ? <>
      <p>Both color strips contain cyan, magenta, yellow and black patches. Inspect the channels to tell the three-component file from the four-component file.</p>
      <a href={sampleInputs.rgb} download="rgb-strip.jpg">RGB JPEG</a> · <a href={sampleInputs.cmyk} download="cmyk-strip.jpg">CMYK JPEG</a>
    </> : <>
      <p>{step ? 'Rotate the 90 mm flange. Check the 30 mm bore, six bolt holes and 10 mm thickness against the source.' : 'Compare the two pages. Look for six bolt holes, a rotated pattern on page two and open spaces in A08 and B96. Use the generated CDR in the viewer or convert it back to PDF.'}</p>
      <a href={input} download={name}>Download {name}</a>
      <p>The server converts only this public sample when you select the button. {step ? 'Use a desktop viewer with PRC support.' : 'Requires the public CDR7 service.'}</p>
      <button type="button" className="rounded-lg border px-4 py-2 font-semibold" disabled={busy} onClick={generate}>{busy ? 'Generating…' : step ? 'Generate sample 3D PDF' : 'Generate sample CDR7'}</button>
      {error && <p role="alert">{error}</p>}
    </>}
  </section>;
}
