'use client';

import { useEffect, useState } from 'react';

export default function ArtworkPreview({ url, format, input, size, locale = 'en' }: {
  url: string; format: string; input: number; size: number; locale?: string;
}) {
  const [pages, setPages] = useState(0);
  const [page, setPage] = useState(1);
  const [zoom, setZoom] = useState(0);
  const [expanded, setExpanded] = useState(false);
  useEffect(() => {
    if (format !== 'pdf') return;
    let active = true;
    Promise.all([import('pdf-lib'), fetch(url).then(r => r.arrayBuffer())])
      .then(([{ PDFDocument }, bytes]) => PDFDocument.load(bytes, { updateMetadata: false }))
      .then(doc => { if (active) setPages(doc.getPageCount()); })
      .catch(() => { /* Retain the browser preview and download if counting fails. */ });
    return () => { active = false; };
  }, [url, format]);
  const fit = locale === 'ru' ? 'Вписать' : locale === 'pt' ? 'Ajustar' : 'Fit';
  const label = (bytes: number) => (bytes / 1024).toLocaleString(locale, { maximumFractionDigits: 1 }) + ' KiB';
  return <section className={expanded ? 'fixed inset-0 z-[120] flex flex-col bg-white p-3 text-slate-900' : 'space-y-2'}>
    <div className="flex flex-wrap items-center gap-3 text-sm [&_button]:rounded [&_button]:border [&_button]:p-2 [&_button:disabled]:opacity-40">
      <span>{label(input)} → {label(size)}</span>
      {pages > 0 && <>
        <button type="button" aria-label="Previous page" disabled={page <= 1} onClick={() => setPage(page-1)}>‹</button>
        <span>{page} / {pages}</span>
        <button type="button" aria-label="Next page" disabled={page >= pages} onClick={() => setPage(page+1)}>›</button>
      </>}
      <button type="button" aria-label="Zoom out" disabled={zoom === 25} onClick={() => setZoom((zoom || 100)-25)}>−</button>
      <button type="button" onClick={() => setZoom(0)}>{fit}{zoom ? ' · ' + zoom + '%' : ''}</button>
      <button type="button" aria-label="Zoom in" disabled={zoom >= 400} onClick={() => setZoom((zoom || 100)+25)}>+</button>
      <button type="button" aria-label="Toggle expanded preview" aria-pressed={expanded} onClick={() => setExpanded(!expanded)}>{expanded ? '✕' : '⛶'}</button>
    </div>
    <div className={'overflow-auto rounded-lg border bg-white ' + (expanded ? 'min-h-0 flex-1' : 'h-[55vh]')}>
      {format === 'pdf'
        ? <iframe key={page + '-' + zoom} src={url + '#page=' + page + (zoom ? '&zoom=' + zoom : '&view=Fit')} title="PDF preview" className="h-full w-full" />
        : <img src={url} alt="CDR preview" style={zoom ? { width: zoom + '%', maxWidth: 'none' } : { width: '100%', height: '100%', objectFit: 'contain' }} />}
    </div>
    {locale === 'en' && format === 'pdf' && <p className="text-xs">PDF controls depend on your browser. If the preview is blank or the controls do not respond, download the PDF and open it in a PDF viewer.</p>}
  </section>;
}
