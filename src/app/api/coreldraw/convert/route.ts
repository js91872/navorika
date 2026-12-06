import { readFile, stat, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { randomUUID } from 'node:crypto';
import { NextResponse } from 'next/server';
import { convertCorelFile } from '@/lib/converters/coreldraw/conversion-pipeline';
import { convertPdfToExperimentalCdr } from '@/lib/converters/coreldraw/cdr-writer';
import { withCorelJob } from '@/lib/converters/coreldraw/job-manager';
import { isAuthorizedNativeCdrTester } from '@/lib/converters/coreldraw/native-cdr-auth';
import { getRateLimitRetryAfterSeconds, rateLimit } from '@/lib/rateLimit';
import { assertCorelUpload, CorelConversionError } from '@/lib/converters/coreldraw/validation';
import type { CorelInputFormat, CorelOutputFormat, ServerConversionKind } from '@/lib/converters/coreldraw/types';
import { assertSafeZipArchive } from '@/lib/converters/coreldraw/archive-validation';
import { CORELDRAW_MAX_OUTPUT_BYTES } from '@/lib/converters/coreldraw/formats';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';
const kinds = new Set<ServerConversionKind>([
  'word-to-corel',
  'pdf-to-corel',
  'svg-to-corel',
  'ai-to-corel',
  'eps-to-corel',
  'cdr-viewer',
  'cdr-to-pdf',
  'cdr-to-svg',
  'cdr-to-png',
  'cdr-to-jpg',
  'cdr-to-eps',
]);
const outputs = new Set<CorelOutputFormat>(['pdf', 'svg', 'eps', 'png', 'jpg']);
const rules: Record<ServerConversionKind, { inputs: CorelInputFormat[]; outputs: CorelOutputFormat[] }> = {
  'word-to-corel': { inputs: ['doc', 'docx'], outputs: ['pdf', 'svg', 'eps'] },
  'pdf-to-corel': { inputs: ['pdf'], outputs: ['pdf', 'svg', 'eps'] },
  'svg-to-corel': { inputs: ['svg'], outputs: ['svg', 'pdf', 'eps'] },
  'ai-to-corel': { inputs: ['ai'], outputs: ['pdf', 'svg', 'eps'] },
  'eps-to-corel': { inputs: ['eps'], outputs: ['pdf', 'svg', 'eps'] },
  'cdr-viewer': { inputs: ['cdr'], outputs: ['pdf', 'svg', 'png'] },
  'cdr-to-pdf': { inputs: ['cdr'], outputs: ['pdf'] },
  'cdr-to-svg': { inputs: ['cdr'], outputs: ['svg'] },
  'cdr-to-png': { inputs: ['cdr'], outputs: ['png'] },
  'cdr-to-jpg': { inputs: ['cdr'], outputs: ['jpg'] },
  'cdr-to-eps': { inputs: ['cdr'], outputs: ['eps'] },
};

const NOINDEX_HEADERS = {
  'Cache-Control': 'no-store',
  'X-Robots-Tag': 'noindex, nofollow, noarchive',
};

function sanitizeHeaderValue(raw: string): string {
  return raw.replace(/[\r\n]+/g, ' ').replace(/[^\x20-\x7e]/g, '').slice(0, 500);
}

export async function POST(request: Request) {
  const ip =
    request.headers.get('x-forwarded-for')?.split(',')[0]?.trim() ||
    request.headers.get('x-real-ip')?.trim() ||
    'unknown';
  const baseLimit = rateLimit(`coreldraw:${ip}`, 10, 60_000);
  if (!baseLimit.success) {
    return NextResponse.json(
      { error: 'Too many conversion requests. Please wait one minute and try again.' },
      {
        status: 429,
        headers: {
          ...NOINDEX_HEADERS,
          'Retry-After': String(getRateLimitRetryAfterSeconds(baseLimit.resetAt)),
        },
      },
    );
  }

  try {
    const contentLengthHeader = request.headers.get('content-length');
    if (contentLengthHeader && /^\d+$/.test(contentLengthHeader) && Number(contentLengthHeader) > 20_000_000) {
      throw new CorelConversionError('The request exceeds the 15 MB upload limit.', 413);
    }
    const form = await request.formData();
    const file = form.get('file');
    const kind = String(form.get('kind') ?? '') as ServerConversionKind;
    const inputFormat = String(form.get('inputFormat') ?? '') as CorelInputFormat;
    const rawOutput = String(form.get('output') ?? '');
    if (!(file instanceof File)) throw new CorelConversionError('Choose a file to convert.');
    if (!kinds.has(kind)) throw new CorelConversionError('Unsupported conversion request.');
    const password = typeof form.get('password') === 'string' ? String(form.get('password')) : undefined;
    const experimentalNativeCdr = kind === 'pdf-to-corel' && inputFormat === 'pdf' && rawOutput === 'cdr';

    if (!experimentalNativeCdr) {
      const output = rawOutput as CorelOutputFormat;
      if (!outputs.has(output)) throw new CorelConversionError('Unsupported conversion request.');
      if (!rules[kind].inputs.includes(inputFormat) || !rules[kind].outputs.includes(output)) {
        throw new CorelConversionError('The requested input/output combination is not allowed for this tool.');
      }
    } else {
      const nativePerIpLimit = rateLimit(`coreldraw:native-cdr:${ip}`, 5, 60_000);
      const nativeGlobalLimit = rateLimit('coreldraw:native-cdr:__global__', 20, 60_000);
      if (!nativePerIpLimit.success || !nativeGlobalLimit.success) {
        const retryAfter = Math.max(
          getRateLimitRetryAfterSeconds(nativePerIpLimit.resetAt),
          getRateLimitRetryAfterSeconds(nativeGlobalLimit.resetAt),
        );
        return NextResponse.json(
          { error: 'Too many native CDR conversion requests. Please wait briefly or use PDF/SVG fallback.' },
          {
            status: 429,
            headers: {
              ...NOINDEX_HEADERS,
              'Retry-After': String(retryAfter),
            },
          },
        );
      }
    }

    const isAuthorizedTester = isAuthorizedNativeCdrTester(request);
    const bytes = new Uint8Array(await file.arrayBuffer());
    assertCorelUpload(file, inputFormat, bytes);
    if (inputFormat === 'docx' || (inputFormat === 'cdr' && bytes[0] === 0x50 && bytes[1] === 0x4b)) {
      await assertSafeZipArchive(bytes);
    }

    const converted = await withCorelJob(
      async (directory) => {
        const inputPath = join(/* turbopackIgnore: true */ directory, `${randomUUID()}.${inputFormat}`);
        await writeFile(inputPath, bytes);
        const result = experimentalNativeCdr
          ? await convertPdfToExperimentalCdr({
              inputPath,
              originalName: file.name,
              directory,
              password,
              isAuthorizedTester,
              signal: request.signal,
            })
          : await convertCorelFile({
              kind,
              inputPath,
              inputFormat,
              output: rawOutput as CorelOutputFormat,
              originalName: file.name,
              directory,
              quality: Number(form.get('quality') ?? 90),
              resolution: Number(form.get('resolution') ?? 150),
            });
        if ((await stat(result.path)).size > CORELDRAW_MAX_OUTPUT_BYTES) {
          throw new CorelConversionError('The converted output exceeds the 60 MB response limit.', 413);
        }
        return { ...result, bytes: await readFile(result.path) };
      },
      { signal: request.signal },
    );

    const headers: Record<string, string> = {
      'Content-Type': converted.mime,
      'Content-Disposition': `attachment; filename="${converted.fileName}"`,
      ...NOINDEX_HEADERS,
      'X-Conversion-Note': sanitizeHeaderValue(converted.note ?? ''),
      'X-Conversion-Notice-Code': sanitizeHeaderValue(converted.noticeCode ?? ''),
    };
    const warnings = 'warnings' in converted && Array.isArray(converted.warnings) ? converted.warnings : [];
    if (warnings.length > 0) {
      headers['X-Conversion-Warning'] = sanitizeHeaderValue(warnings.join(' | '));
    }

    return new Response(converted.bytes, { headers });
  } catch (error) {
    const known = error instanceof CorelConversionError;
    const status = known ? error.status : 500;
    const headers: Record<string, string> = { ...NOINDEX_HEADERS };
    if (status === 503) {
      headers['Retry-After'] = '5';
    }
    return NextResponse.json(
      {
        error: known ? error.message : 'Conversion failed safely. Please verify the file and try again.',
      },
      { status, headers },
    );
  }
}
