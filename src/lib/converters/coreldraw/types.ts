export type CorelInputFormat = 'pdf' | 'png' | 'jpg' | 'doc' | 'docx' | 'svg' | 'ai' | 'eps' | 'cdr';
export type CorelOutputFormat = 'pdf' | 'svg' | 'eps' | 'png' | 'jpg';

export interface CorelCapabilities {
  docxToPdf: boolean;
  pdfToSvg: boolean;
  pdfToEps: boolean;
  postscriptToPdf: boolean;
  rasterVectorization: boolean;
  cdrRead: boolean;
  cdrWrite: false;
  nativeCdrReason: string;
}

export interface CoralCraftWorkerHealth {
  ok: boolean;
  provider: string;
  upstreamCommit: string;
  patchSeries: string;
  cdrVersion: string;
  textMode: string;
  alphaBitmapPolicy: string;
  binarySha256: string | null;
  binaryExecutable: boolean;
  uid: number;
  euid: number;
  nonRoot: boolean;
  noNewPrivs: boolean;
  capEffZero: boolean;
  memoryLimitBytes: number | null;
  memoryLimitValid: boolean;
  pidsLimit: number | null;
  pidsLimitValid: boolean;
  readOnlyRoot: boolean;
  containerIsolated: boolean;
  activeJobs?: number;
  queuedJobs?: number;
}

export interface CdrWriterProvider {
  available(): Promise<boolean>;
  getHealth?(): Promise<CoralCraftWorkerHealth | null>;
  convert(
    inputPath: string,
    options: Record<string, unknown>,
  ): Promise<{ path: string; version?: string; warnings?: string[] }>;
}

export type ServerConversionKind =
  | 'word-to-corel'
  | 'pdf-to-corel'
  | 'svg-to-corel'
  | 'ai-to-corel'
  | 'eps-to-corel'
  | 'cdr-viewer'
  | 'cdr-to-pdf'
  | 'cdr-to-svg'
  | 'cdr-to-png'
  | 'cdr-to-jpg'
  | 'cdr-to-eps';
