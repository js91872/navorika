import { PDFArray, PDFDict, PDFDocument, PDFName, PDFRawStream } from 'pdf-lib';
import { inflateSync } from 'node:zlib';

export const STEP_MAX_UPLOAD_BYTES = 25 * 1024 * 1024; // 25 MB
export const STEP_ACCEPTED_EXTENSIONS = ['step', 'stp'] as const;

export class StepConversionError extends Error {
  constructor(message: string, public status = 400) {
    super(message);
    this.name = 'StepConversionError';
  }
}

export function extensionOf(filename: string): string {
  const parts = filename.toLowerCase().split('.');
  return parts.length > 1 ? parts.pop()! : '';
}

export function safeOutputStem(name: string): string {
  return name
    .replace(/^.*[/\\]/, '')
    .replace(/\.[^.]+$/, '')
    .replace(/[^a-z0-9_-]+/gi, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 80) || 'cad-model';
}

export function assertStepUpload(
  file: Pick<File, 'name' | 'size' | 'type'>,
  bytes: Uint8Array
): void {
  if (!file.size || bytes.length === 0) {
    throw new StepConversionError('Choose a non-empty STEP or STP CAD file.');
  }

  if (file.size > STEP_MAX_UPLOAD_BYTES || bytes.length > STEP_MAX_UPLOAD_BYTES) {
    throw new StepConversionError('The CAD file exceeds the 25 MB upload limit.', 413);
  }

  const ext = extensionOf(file.name);
  if (ext !== 'step' && ext !== 'stp') {
    throw new StepConversionError('Please select a file with a .step or .stp extension.');
  }

  // Inspect first 1024 bytes for ISO-10303-21 Part 21 marker
  const headerSlice = bytes.slice(0, Math.min(bytes.length, 1024));
  const decoded = new TextDecoder('latin1')
    .decode(headerSlice)
    .replace(/^\uFEFF/, '')
    .trimStart();

  if (!decoded.includes('ISO-10303-21;') && !decoded.includes('ISO-10303-21')) {
    throw new StepConversionError(
      'The file does not contain a valid ISO 10303-21 STEP header signature. Renaming a file does not make it a valid CAD model.'
    );
  }

  if (!decoded.includes('HEADER;')) {
    throw new StepConversionError('The STEP file is missing the required HEADER section marker.');
  }
}

export async function assertValidPdfOutput(bytes: Uint8Array, minBytes = 50): Promise<void> {
  if (bytes.length < minBytes) {
    throw new StepConversionError('Generated 3D PDF file is unexpectedly small or corrupted.', 500);
  }

  const header = new TextDecoder('ascii').decode(bytes.slice(0, 10));
  if (!header.startsWith('%PDF-')) {
    throw new StepConversionError('The conversion output is not a valid PDF document.', 500);
  }

  try {
    const doc = await PDFDocument.load(bytes, { updateMetadata: false });
    const key = PDFName.of;
    function hasPrc(value: unknown): boolean {
      if (!(value instanceof PDFRawStream)) return false;
      const filter = value.dict.lookup(key('Filter'));
      const codec = filter instanceof PDFArray && filter.size() === 1 ? filter.lookup(0) : filter;
      const raw = value.getContents();
      if (codec && codec !== key('FlateDecode')) return false;
      const data = codec ? inflateSync(raw, { maxOutputLength: 128 * 1024 * 1024 }) : raw;
      return data.length > 32 && data[0] === 80 && data[1] === 82 && data[2] === 67;
    }
    for (const page of doc.getPages()) {
      const annotations = page.node.Annots();
      if (!annotations) continue;
      for (let i = 0; i < annotations.size(); i++) {
        const annotation = annotations.lookup(i);
        if (!(annotation instanceof PDFDict)) continue;
        const subtype = annotation.lookup(key('Subtype'));
        if (subtype === key('3D')) {
          const data = annotation.lookup(key('3DD'));
          const stream = data instanceof PDFDict ? data.lookup(key('3DD')) : data;
          if (stream instanceof PDFRawStream && stream.dict.lookup(key('Subtype')) === key('PRC') && hasPrc(stream)) return;
        }
        if (subtype === key('RichMedia')) {
          const media = annotation.lookupMaybe(key('RichMediaContent'), PDFDict);
          const configs = media?.lookupMaybe(key('Configurations'), PDFArray);
          for (let j = 0; configs && j < configs.size(); j++) {
            const config = configs.lookup(j, PDFDict);
            const instances = config.lookupMaybe(key('Instances'), PDFArray);
            for (let k = 0; instances && k < instances.size(); k++) {
              const instance = instances.lookup(k, PDFDict);
              if (instance.lookup(key('Subtype')) !== key('3D') && config.lookup(key('Subtype')) !== key('3D')) continue;
              const asset = instance.lookupMaybe(key('Asset'), PDFDict);
              const files = asset?.lookupMaybe(key('EF'), PDFDict);
              if (hasPrc(files?.lookup(key('F'))) || hasPrc(files?.lookup(key('UF')))) return;
            }
          }
        }
      }
    }
  } catch {
    throw new StepConversionError('Unable to read generated 3D PDF structures.', 500);
  }
  throw new StepConversionError('No page references an embedded 3D PRC model.', 500);
}
