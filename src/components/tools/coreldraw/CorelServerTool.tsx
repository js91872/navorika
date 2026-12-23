'use client';

import ArtworkPreview from './ArtworkPreview';
import { useEffect, useRef, useState } from 'react';
import { Download, LoaderCircle, RotateCcw } from 'lucide-react';
import CorelFileDropzone from './CorelFileDropzone';
import { CorelError, NativeCdrNotice, ServerPrivacyNotice } from './CorelNotices';
import type { CorelCapabilitiesWithExperimental } from '@/lib/converters/coreldraw/cdr-writer';
import type { CorelCapabilities, CorelInputFormat, CorelOutputFormat, ServerConversionKind } from '@/lib/converters/coreldraw/types';
import { CORELDRAW_MAX_UPLOAD_BYTES } from '@/lib/converters/coreldraw/formats';

interface OutputChoice {
  value: CorelOutputFormat | 'cdr';
  label: string;
  capability?: keyof CorelCapabilities;
  note?: string;
}

export interface CorelServerConfig {
  kind: ServerConversionKind;
  inputFormats: CorelInputFormat[];
  outputChoices: OutputChoice[];
  defaultOutput: CorelOutputFormat;
  uploadLabel: string;
  uploadHelp: string;
  showNativeNotice?: boolean;
  requiredCapability?: keyof CorelCapabilities;
  modes?: Array<{ value: string; label: string; help: string }>;
  viewer?: boolean;
  rasterControls?: boolean;
}

const TESTER_TOKEN_STORAGE_KEY = 'navorika_cdr_staging_token';

export default function CorelServerTool({ config }: { config: CorelServerConfig }) {
  const [file, setFile] = useState<File | null>(null);
  const [output, setOutput] = useState<CorelOutputFormat | 'cdr'>(config.defaultOutput);
  const picked = useRef(false);
  const [mode, setMode] = useState(config.modes?.[0]?.value ?? 'preserve');
  const [quality, setQuality] = useState(90);
  const [resolution, setResolution] = useState(150);
  const [pdfPassword, setPdfPassword] = useState('');
  const [stagingUiVisible, setStagingUiVisible] = useState(false);
  const [testerToken, setTesterToken] = useState('');
  const [checkFailed, setCheckFailed] = useState(false);
  const [retry, setRetry] = useState(0);
  const [capabilities, setCapabilities] = useState<CorelCapabilitiesWithExperimental | null>(null);
  const [busy, setBusy] = useState(false);
  const [progressStage, setProgressStage] = useState('');
  const [error, setError] = useState('');
  const [result, setResult] = useState<{ url: string; name: string; size: number; note: string; warning: string } | null>(null);

  useEffect(() => {
    if (typeof window === 'undefined') return;
    const params = new URLSearchParams(window.location.search);
    const saved = window.sessionStorage.getItem(TESTER_TOKEN_STORAGE_KEY) ?? '';
    if (params.get('cdrStaging') === '1' || saved) {
      setStagingUiVisible(true);
      setTesterToken(saved);
    }
  }, []);

  useEffect(() => {
    const controller = new AbortController();
    const headers: Record<string, string> = {};
    if (testerToken.trim()) {
      headers['x-navorika-cdr-tester-token'] = testerToken.trim();
    }
    const timeout = window.setTimeout(() => {
      controller.abort();
      setCapabilities(null);
      setCheckFailed(true);
    }, 15000);
    fetch('/api/coreldraw/capabilities', {
      signal: controller.signal,
      cache: 'no-store',
      headers,
    })
      .then((response) => (response.ok ? response.json() : null))
      .then(caps => {
        if (controller.signal.aborted) return;
        setCapabilities(caps);
        setCheckFailed(!caps);
        if (config.kind === 'pdf-to-corel' && !picked.current && caps?.publicEnabled) setOutput('cdr');
      })
      .catch(() => {
        if (controller.signal.aborted) return;
        setCapabilities(null);
        setCheckFailed(true);
      })
      .finally(() => window.clearTimeout(timeout));
    return () => {
      window.clearTimeout(timeout);
      controller.abort();
    };
  }, [testerToken, config.kind, retry]);

  useEffect(() => {
    return () => {
      if (result?.url) URL.revokeObjectURL(result.url);
    };
  }, [result]);

  const choose = (next: File) => {
    setError('');
    setResult(null);
    const extension = next.name.toLowerCase().split('.').pop() as CorelInputFormat;
    if (!config.inputFormats.includes(extension)) {
      setFile(null);
      setError(`Choose ${config.inputFormats.map((item) => `.${item}`).join(' or ')}.`);
      return;
    }
    if (!next.size || next.size > CORELDRAW_MAX_UPLOAD_BYTES) {
      setFile(null);
      setError(next.size ? 'The file exceeds the 15 MB upload limit.' : 'Choose a non-empty file.');
      return;
    }
    setPdfPassword('');
    setFile(next);
  };

  const updateTesterToken = (value: string) => {
    setTesterToken(value);
    if (typeof window !== 'undefined') {
      if (value.trim()) {
        window.sessionStorage.setItem(TESTER_TOKEN_STORAGE_KEY, value.trim());
      } else {
        window.sessionStorage.removeItem(TESTER_TOKEN_STORAGE_KEY);
      }
    }
  };

  const convert = async () => {
    if (!file) return;
    picked.current = true;
    setBusy(true);
    setProgressStage(
      output === 'cdr'
        ? 'Inspecting PDF structure inside isolated non-root sandbox…'
        : 'Preparing conversion job in isolated workspace…',
    );
    setError('');
    if (result?.url) URL.revokeObjectURL(result.url);
    setResult(null);

    try {
      const inputFormat = file.name.toLowerCase().split('.').pop() as CorelInputFormat;
      const form = new FormData();
      form.set('file', file);
      form.set('kind', config.kind);
      form.set('inputFormat', inputFormat);
      form.set('output', output);
      form.set('mode', mode);
      form.set('quality', String(quality));
      form.set('resolution', String(resolution));
      if (output === 'cdr' && pdfPassword) {
        form.set('password', pdfPassword);
      }

      const headers: Record<string, string> = {};
      if (testerToken.trim()) {
        headers['x-navorika-cdr-tester-token'] = testerToken.trim();
      }

      const response = await fetch('/api/coreldraw/convert', {
        method: 'POST',
        body: form,
        headers,
      });
      if (!response.ok) {
        const body = (await response.json().catch(() => null)) as { error?: string } | null;
        throw new Error(body?.error ?? 'Conversion failed safely.');
      }

      setProgressStage('Preparing download…');
      const blob = await response.blob();
      const disposition = response.headers.get('content-disposition') ?? '';
      const name = disposition.match(/filename="([^"]+)"/)?.[1] ?? `coreldraw-ready.${output}`;
      setResult({
        url: URL.createObjectURL(blob), size: blob.size,
        name,
        note: response.headers.get('x-conversion-note') ?? '',
        warning: response.headers.get('x-conversion-warning') ?? '',
      });
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'Conversion failed safely.');
    } finally {

      setBusy(false);
      setProgressStage('');
    }
  };

  const reset = () => {
    if (result?.url) URL.revokeObjectURL(result.url);
    setFile(null);
    setPdfPassword('');
    setResult(null);
    setError('');
    setProgressStage('');
  };

  const accept = config.inputFormats.map((item) => `.${item}`).join(',');
  const backendUnavailable = Boolean(config.requiredCapability && capabilities?.[config.requiredCapability] === false);
  const showNativeCdr = Boolean(
    config.kind === 'pdf-to-corel' &&
      (capabilities?.publicEnabled || (capabilities?.experimentalCdrWrite && capabilities?.experimentalEnabled)),
  );
  const allOutputChoices: OutputChoice[] = showNativeCdr
    ? [
        {
          value: 'cdr',
          label: capabilities?.publicEnabled
            ? 'CDR — Native CorelDRAW 7 (.cdr)'
            : 'CDR — Staging native CorelDRAW 7 (.cdr · desktop unverified)',
        },
        ...config.outputChoices,
      ]
    : config.outputChoices;

  return (
    <section className="mx-auto max-w-5xl space-y-5 rounded-3xl border border-slate-200 bg-white p-4 shadow-xl dark:border-slate-800 dark:bg-slate-900 sm:p-6">
      {backendUnavailable && (
        <CorelError message="The required conversion backend is not installed on this server. The tool is disabled rather than producing a misleading file." />
      )}

      {stagingUiVisible && config.kind === 'pdf-to-corel' && !capabilities?.publicEnabled && (
        <div className="rounded-xl border border-slate-300 bg-slate-50 p-3 text-xs dark:border-slate-700 dark:bg-slate-950">
          <label className="block font-bold text-slate-800 dark:text-slate-200">
            Authenticated staging tester token (hidden from public users)
            <input
              type="password"
              value={testerToken}
              onChange={(event) => updateTesterToken(event.target.value)}
              placeholder="Paste NAVORIKA_NATIVE_CDR_STAGING_TOKEN to test native CDR"
              autoComplete="off"
              className="mt-1.5 min-h-10 w-full rounded-lg border border-slate-300 bg-white px-3 text-xs font-normal dark:border-slate-700 dark:bg-slate-900"
            />
          </label>
        </div>
      )}

      <CorelFileDropzone accept={accept} file={file} label={config.uploadLabel} help={config.uploadHelp} onFile={next => { if (!busy) choose(next); }} />

      {config.modes && (
        <fieldset>
          <legend className="mb-2 font-bold">Conversion mode</legend>
          <div className="grid gap-2 md:grid-cols-3">
            {config.modes.map((item) => (
              <label
                key={item.value}
                className={`rounded-xl border p-3 text-sm ${
                  mode === item.value
                    ? 'border-red-600 bg-red-50 text-slate-900 dark:border-red-400 dark:bg-red-950/40 dark:text-white'
                    : 'border-slate-300 dark:border-slate-700'
                }`}
              >
                <input
                  type="radio"
                  name="corel-mode"
                  checked={mode === item.value}
                  onChange={() => setMode(item.value)}
                  className="mr-2 accent-red-600"
                />
                <span className="font-bold">{item.label}</span>
                <span className="mt-1 block text-slate-700 dark:text-slate-200">{item.help}</span>
              </label>
            ))}
          </div>
        </fieldset>
      )}

      <div className="grid gap-4 sm:grid-cols-2">
        <label className="font-bold">
          Output format
          <select
            value={output}
            disabled={busy}
            onChange={(event) => {
              picked.current = true;
              setResult(null);
              setError('');
              setOutput(event.target.value as CorelOutputFormat | 'cdr');
            }}
            className="mt-2 min-h-11 w-full rounded-xl border border-slate-300 bg-white px-3 dark:border-slate-700 dark:bg-slate-950"
          >
            {config.kind === 'pdf-to-corel' && !showNativeCdr && (
              <option value="cdr" disabled>
                CDR — Native CorelDRAW 7 (.cdr) — {capabilities ? 'unavailable' : checkFailed ? 'unverified' : 'checking availability'}
              </option>
            )}
            {allOutputChoices.map((choice) => (
              <option
                key={choice.value}
                value={choice.value}
                disabled={choice.capability ? capabilities?.[choice.capability] === false : false}
              >
                {choice.label}
                {choice.capability && capabilities?.[choice.capability] === false ? ' — unavailable' : ''}
              </option>
            ))}
          </select>
        </label>

        {output === 'cdr' && config.kind === 'pdf-to-corel' && (
          <label className="font-bold">
            PDF open password (optional)
            <input
              type="password"
              value={pdfPassword}
              onChange={(event) => setPdfPassword(event.target.value)}
              placeholder="Only needed for password-protected PDFs"
              autoComplete="off"
              className="mt-2 min-h-11 w-full rounded-xl border border-slate-300 bg-white px-3 font-normal dark:border-slate-700 dark:bg-slate-950"
            />
          </label>
        )}

        {config.rasterControls && (
          <>
            <label className="font-bold">
              Resolution: {resolution} DPI
              <input
                type="range"
                min="72"
                max="600"
                step="1"
                value={resolution}
                onChange={(event) => setResolution(Number(event.target.value))}
                className="mt-3 w-full"
              />
            </label>
            {output === 'jpg' && (
              <label className="font-bold">
                JPEG quality: {quality}%
                <input
                  type="range"
                  min="20"
                  max="100"
                  value={quality}
                  onChange={(event) => setQuality(Number(event.target.value))}
                  className="mt-3 w-full"
                />
              </label>
            )}
          </>
        )}
      </div>

      {config.kind === 'pdf-to-corel' && checkFailed && (
        <p role="status">
          Could not check native CDR availability.{' '}
          <button type="button" className="underline" disabled={busy} onClick={() => { setCheckFailed(false); setRetry(n => n + 1); }}>
            Retry check
          </button>
        </p>
      )}
      {config.kind === 'pdf-to-corel' && capabilities && !showNativeCdr &&
        <p role="status">Native CDR is currently unavailable. Choose an import format and save as CDR in CorelDRAW.</p>}
      {output === 'cdr' && showNativeCdr && (
        <div className="rounded-xl border border-amber-300 bg-amber-50 p-3 text-xs leading-5 text-amber-950 dark:border-amber-800 dark:bg-amber-950/40 dark:text-amber-100">
          <p className="font-bold">Native CDR v7 limitations and curve fidelity</p>
          <p className="mt-1">
            {capabilities?.experimentalCdrNote ||
              'Text is converted to editable vector curves (outlines), not live re-typeable text. Up to 50 pages / 15 MB are supported.'}{' '}
            Transparent PNG/raster alpha masks are rejected or flagged rather than producing black boxes; use CorelDRAW-ready PDF or SVG if rejected.
          </p>
        </div>
      )}

      {error && (
        <div className="space-y-2">
          <CorelError message={error} />
          {output === 'cdr' && (
            <div className="flex flex-wrap gap-2 text-xs">
              <button
                type="button"
                onClick={() => {
                  setOutput('pdf');
                  setError('');
                }}
                className="rounded-lg border border-slate-300 bg-white px-3 py-1.5 font-semibold text-slate-800 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100"
              >
                Switch to CorelDRAW-ready PDF fallback
              </button>
              <button
                type="button"
                onClick={() => {
                  setOutput('svg');
                  setError('');
                }}
                className="rounded-lg border border-slate-300 bg-white px-3 py-1.5 font-semibold text-slate-800 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100"
              >
                Switch to SVG fallback
              </button>
            </div>
          )}
        </div>
      )}

      {busy && progressStage && (
        <p aria-live="polite" className="text-xs font-medium text-slate-600 dark:text-slate-300">
          {progressStage}
        </p>
      )}

      {result ? (
        <div aria-live="polite" className="space-y-3 rounded-2xl border border-emerald-200 bg-emerald-50 p-4 dark:border-emerald-900 dark:bg-emerald-950/30">
          <p className="break-words font-black">Ready: {result.name}</p>
          {result.note && <p className="text-sm text-amber-800 dark:text-amber-200">{result.note}</p>}
          {result.warning && (
            <p className="rounded-lg border border-amber-300 bg-amber-100/70 px-3 py-2 text-xs font-medium text-amber-950 dark:border-amber-800 dark:bg-amber-950/50 dark:text-amber-100">
              Conversion warning: {result.warning}
            </p>
          )}
          {(config.viewer || config.kind === 'cdr-to-pdf') && file && (
            <ArtworkPreview key={result.url} input={file.size} format={output} size={result.size} url={result.url} />
          )}
          <div className="flex flex-col gap-2 sm:flex-row">
            <a
              href={result.url}
              download={result.name}
              className="inline-flex min-h-11 items-center justify-center gap-2 rounded-xl bg-emerald-600 px-4 py-2 font-bold text-white"
            >
              <Download className="size-4" /> Download {output.toUpperCase()}
            </a>
            <button
              type="button"
              onClick={reset}
              className="inline-flex min-h-11 items-center justify-center gap-2 rounded-xl bg-white px-4 py-2 font-bold text-slate-800 ring-1 ring-slate-300 dark:bg-slate-900 dark:text-white dark:ring-slate-700"
            >
              <RotateCcw className="size-4" /> Reset
            </button>
          </div>
        </div>
      ) : (
        <button
          type="button"
          onClick={convert}
          disabled={!file || busy || backendUnavailable || (output === 'cdr' && !showNativeCdr) || allOutputChoices.some(c => c.value === output && c.capability && capabilities?.[c.capability] === false)}
          className="inline-flex min-h-12 w-full items-center justify-center gap-2 rounded-xl bg-red-600 px-5 py-3 font-black text-white hover:bg-red-700 disabled:cursor-not-allowed disabled:opacity-50"
        >
          {busy ? <LoaderCircle className="size-5 animate-spin" /> : null}
          {busy
            ? 'Converting securely…'
            : output === 'cdr'
              ? capabilities?.publicEnabled
                ? 'Generate native CDR (.cdr)'
                : 'Generate staging CDR (.cdr)'
              : config.viewer ? 'Open CDR file'
              : config.kind === 'cdr-to-pdf' ? 'Convert CDR to PDF'
              : config.kind === 'pdf-to-corel' ? 'Prepare ' + output.toUpperCase()
              : 'Create CorelDRAW-ready output'}
        </button>
      )}

      <div className="space-y-3 border-t border-slate-200 pt-5 dark:border-slate-700" aria-label="Privacy and file format information">
        <ServerPrivacyNotice />
        {config.showNativeNotice && <NativeCdrNotice />}
      </div>
    </section>
  );
}
