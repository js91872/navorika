import type { Metadata } from 'next';
import Link from 'next/link';
import { ArrowRight, BookOpen, Box, FileCode2, FileText, Layers, Palette, Printer } from 'lucide-react';
import { getRouteIndexability } from '@/lib/seo/indexability';

const canonicalUrl = 'https://navorika.com/hubs/cad-print-vector';

export const metadata: Metadata = {
  title: 'CAD, CorelDRAW, Print & Vector Tools Hub',
  description:
    'Focused engineering, CorelDRAW interchange, vector inspection, color-profile, and print prepress utilities on Navorika with technical guides and practical workflows.',
  keywords: [
    'cad conversion tools',
    'coreldraw tools online',
    'step to 3d pdf',
    'print prepress checker',
    'rgb cmyk image checker',
    'pdf bleed trim checker',
    'vector conversion tools',
  ],
  alternates: { canonical: canonicalUrl },
  robots: getRouteIndexability('/hubs/cad-print-vector').robots,
  openGraph: {
    type: 'website',
    url: canonicalUrl,
    title: 'CAD, CorelDRAW, Print & Vector Tools Hub | Navorika',
    description:
      'CorelDRAW interchange, STEP 3D PDF, vector tracing, color-mode inspection, and PDF print-box prepress tools.',
    siteName: 'Navorika',
  },
};

interface HubSection {
  id: string;
  number: string;
  title: string;
  summary: string;
  explanation: string[];
  workflow: string;
  tools: Array<{ slug: string; name: string; note: string }>;
  guides: Array<{ slug: string; name: string }>;
  icon: 'corel' | 'cad' | 'vector' | 'print' | 'color' | 'pdf';
}

const sections: HubSection[] = [
  {
    id: 'coreldraw-compatibility',
    number: '01',
    title: 'CorelDRAW conversion and compatibility',
    summary:
      'Prepare PDF, Word, AI, EPS, SVG, PNG, and JPG files for CorelDRAW import, inspect legacy RIFF vs modern ZIP CDR containers, and export supported CDR artwork to open formats.',
    explanation: [
      'CorelDRAW (.cdr) files exist across two distinct container eras: legacy RIFF binary streams used by CorelDRAW 3 through X3, and ZIP-compressed XML/object packages introduced in X4 and used through modern CorelDRAW Graphics Suite releases.',
      'Because no verified open-source native CDR writer exists for automated server pipelines, Navorika produces clean standards-compliant PDF, SVG, or EPS interchange files when converting into CorelDRAW, and uses sandboxed open-source import filters (libcdr / LibreOffice Draw) when inspecting or exporting supported CDR drawings.',
    ],
    workflow:
      'Check unknown files with the CDR Version Checker first, preview supported drawings in the CDR Viewer, or prepare incoming client PDFs and logos with PDF to CDR and EPS to CDR before importing via File → Import in CorelDRAW.',
    tools: [
      { slug: 'coreldraw-tools', name: 'CorelDRAW Tools Directory', note: 'Overview of all 16 CDR import, export, and inspection utilities.' },
      { slug: 'pdf-to-cdr-converter', name: 'PDF to CDR Converter', note: 'Prepare multi-page PDF or first-page SVG/EPS for CorelDRAW import.' },
      { slug: 'cdr-version-converter', name: 'CDR Version Checker', note: 'Detect RIFF vs ZIP CDR container versions and plan compatibility.' },
      { slug: 'cdr-viewer', name: 'CDR Viewer', note: 'Inspect supported CDR artwork online as PDF, SVG, or PNG.' },
      { slug: 'word-to-cdr-converter', name: 'Word to CDR Converter', note: 'Convert DOC/DOCX layouts into importable PDF, SVG, or EPS.' },
      { slug: 'jpg-to-cdr-converter', name: 'JPG to CDR Converter', note: 'Vectorize clean raster logos or prepare embedded raster PDF/SVG.' },
      { slug: 'png-to-cdr-converter', name: 'PNG to CDR Converter', note: 'Prepare transparent or crisp PNG graphics for CorelDRAW.' },
      { slug: 'eps-to-cdr-converter', name: 'EPS to CDR Converter', note: 'Normalize PostScript/EPS artwork into PDF, SVG, or EPS.' },
      { slug: 'ai-to-cdr-converter', name: 'AI to CDR Converter', note: 'Convert Illustrator AI files (PDF or PostScript streams) for CorelDRAW.' },
      { slug: 'svg-to-cdr-converter', name: 'SVG to CDR Converter', note: 'Sanitize SVG paths and export PDF/SVG/EPS interchange files.' },
      { slug: 'cdr-to-pdf-converter', name: 'CDR to PDF Converter', note: 'Export supported CDR drawings to portable PDF.' },
      { slug: 'cdr-to-svg-converter', name: 'CDR to SVG Converter', note: 'Extract first-page vector SVG from supported CDR files.' },
    ],
    guides: [
      { slug: 'open-cdr-without-coreldraw', name: 'How to Open CDR Files Without CorelDRAW' },
      { slug: 'newer-cdr-older-coreldraw', name: 'Open Newer CDR in Older CorelDRAW Versions' },
      { slug: 'pdf-to-cdr-editing-guide', name: 'PDF to CorelDRAW Editing Guide' },
      { slug: 'preserve-fonts-coreldraw-conversion', name: 'Preserve Fonts & Curves in CorelDRAW' },
    ],
    icon: 'corel',
  },
  {
    id: 'cad-step',
    number: '02',
    title: 'STEP and CAD file conversion',
    summary:
      'Convert ISO 10303-21 STEP (.stp / .step) assemblies into interactive 3D PDFs and trace 2D raster sketches into editable DXF polylines.',
    explanation: [
      'Engineering exchange commonly relies on ISO 10303-21 ASCII STEP files following AP203 (configuration-controlled 3D design), AP214 (automotive mechanical design), or AP242 (managed model-based 3D engineering).',
      'Navorika parses STEP boundary-representation (B-rep) solids and faces via OpenCASCADE, tessellates geometry into mesh primitives, and embeds interactive PRC 3D geometry inside a standard PDF so stakeholders can orbit, pan, and zoom in desktop PDF readers without installing CAD software.',
    ],
    workflow:
      'Upload AP203/AP214/AP242 STEP assemblies to the STEP to 3D PDF Converter for client design reviews, or use the browser-local JPG to DXF tracer to convert clean black-and-white drawings into AutoCAD/CNC DXF polylines.',
    tools: [
      { slug: 'step-to-3d-pdf-converter', name: 'STEP to 3D PDF Converter', note: 'Convert .step/.stp CAD solids into interactive PRC 3D PDFs.' },
      { slug: 'jpg-to-dxf', name: 'JPG to DXF Converter', note: 'Trace high-contrast raster sketches into DXF polylines locally.' },
    ],
    guides: [
      { slug: 'step-to-3d-pdf-conversion-guide', name: 'STEP to 3D PDF Conversion & Viewer Guide' },
      { slug: 'how-to-convert-jpg-to-dxf', name: 'How to Convert JPG to DXF for AutoCAD & CNC' },
    ],
    icon: 'cad',
  },
  {
    id: 'vector-inspection',
    number: '03',
    title: 'Vector file conversion and inspection',
    summary:
      'Inspect SVG viewBox coordinates, width/height attributes, aspect ratios, and convert clean vector artwork into PNG or ICO deliverables.',
    explanation: [
      'Vector files define paths mathematically so artwork scales cleanly across business cards, signage, and web viewports—provided the SVG root attributes (width, height, and viewBox) and coordinate units are consistent.',
      'Unlike raster PNG/JPG files made of fixed pixel grids, SVG and EPS documents depend on explicit viewport bounds and clean path definitions to avoid clipping or unexpected scaling during CAD, web, or print placement.',
    ],
    workflow:
      'Verify SVG viewBox and intrinsic dimensions with the SVG Dimensions Checker before exporting raster PNGs, generating 64px ICO favicons, or preparing CorelDRAW/DXF assets.',
    tools: [
      { slug: 'svg-dimensions-checker', name: 'SVG Dimensions Checker', note: 'Inspect SVG width, height, viewBox, and aspect ratio.' },
      { slug: 'svg-to-png', name: 'SVG to PNG Converter', note: 'Rasterize SVG artwork at clean pixel dimensions in your browser.' },
      { slug: 'svg-to-ico', name: 'SVG to ICO Converter', note: 'Export crisp 64×64 ICO favicons from vector SVGs.' },
      { slug: 'cdr-to-eps-converter', name: 'CDR to EPS Converter', note: 'Convert supported CDR drawings to PostScript EPS.' },
      { slug: 'cdr-to-png-converter', name: 'CDR to PNG Converter', note: 'Render CDR artwork to raster PNG for quick previews.' },
      { slug: 'cdr-to-jpg-converter', name: 'CDR to JPG Converter', note: 'Render CDR artwork to compressed JPEG previews.' },
    ],
    guides: [
      { slug: 'svg-vs-cdr-guide', name: 'SVG vs CDR: Vector Formats Compared' },
      { slug: 'eps-vs-cdr-guide', name: 'EPS vs CDR for Print & Sign Making' },
      { slug: 'raster-image-to-cdr-guide', name: 'Raster Image to CorelDRAW Vector Workflow' },
    ],
    icon: 'vector',
  },
  {
    id: 'print-prepress',
    number: '04',
    title: 'Print and prepress preparation',
    summary:
      'Audit PDF MediaBox, CropBox, TrimBox, and BleedBox geometry, calculate physical bleed allowances, and verify print DPI sizing before sending jobs to press.',
    explanation: [
      'Commercial print presses guillotine stacks of printed sheets down to the finished TrimBox. Artwork without an external BleedBox (typically 3 mm in ISO workflows or 0.125 in in North American print) risks showing thin white paper edges after cutting.',
      'Pixel dimensions alone do not determine physical print sharpness: effective print resolution equals pixel count divided by physical output inches. Prepress teams target 300 PPI at final trim size for magazines and brochures, while large-format banners viewed from a distance often print cleanly at lower effective PPI.',
    ],
    workflow:
      'Run PDF Bleed & Trim Checker to verify box hierarchy (MediaBox ≥ BleedBox ≥ TrimBox), compute bleed-adjusted canvas sizes with Print Bleed Calculator, and confirm effective PPI via Image Print Size Calculator.',
    tools: [
      { slug: 'pdf-bleed-trim-checker', name: 'PDF Bleed & Trim Checker', note: 'Inspect MediaBox, CropBox, TrimBox, and BleedBox per page.' },
      { slug: 'cdr-print-readiness-checker', name: 'CDR Print Readiness Checker', note: 'Check CorelDRAW exports for bleed, fonts, and color mode.' },
      { slug: 'print-bleed-calculator', name: 'Print Bleed Calculator', note: 'Compute full bleed canvas dimensions in mm or inches.' },
      { slug: 'image-print-size-calculator', name: 'Image Print Size Calculator', note: 'Calculate physical print dimensions from pixels and DPI.' },
      { slug: 'ppi-calculator', name: 'PPI Calculator', note: 'Check effective pixels per inch for target print dimensions.' },
    ],
    guides: [
      { slug: 'print-bleed-trim-safe-area-guide', name: 'Print Bleed, Trim & Safe Area Guide' },
      { slug: 'best-coreldraw-print-format', name: 'Best CorelDRAW Export Format for Print' },
    ],
    icon: 'print',
  },
  {
    id: 'color-icc',
    number: '05',
    title: 'Color models and ICC profiles',
    summary:
      'Detect whether image assets use RGB, CMYK, or Grayscale color channels, inspect embedded ICC profile metadata, and convert color values for print specs.',
    explanation: [
      'Screens emit light using additive RGB (Red, Green, Blue) channels, whereas commercial offset and digital presses deposit subtractive CMYK (Cyan, Magenta, Yellow, Key/Black) inks on paper.',
      'Checking whether a JPG, PNG, TIFF, or WebP file carries RGB or CMYK channels—and whether an ICC profile such as sRGB IEC61966-2.1 or U.S. Web Coated (SWOP) v2 is embedded—prevents unexpected hue shifts and dull saturated blues or greens on press.',
    ],
    workflow:
      'Test every print image with the RGB or CMYK Image Checker before placing it into a layout, verify embedded ICC profile tags with Image Metadata Viewer, and approximate CMYK ink mixes in the CMYK Color Converter.',
    tools: [
      { slug: 'rgb-cmyk-image-checker', name: 'RGB or CMYK Image Checker', note: 'Detect RGB vs CMYK channels and color mode locally.' },
      { slug: 'cmyk-color-converter', name: 'CMYK Color Converter', note: 'Convert approximate CMYK, RGB, and HEX color values.' },
      { slug: 'image-metadata-viewer', name: 'Image Metadata Viewer', note: 'Inspect EXIF, dimensions, and embedded color profile headers.' },
      { slug: 'image-color-picker', name: 'Image Color Picker', note: 'Sample HEX/RGB values directly from artwork.' },
    ],
    guides: [
      { slug: 'rgb-vs-cmyk-for-printing', name: 'RGB vs CMYK for Commercial Printing' },
      { slug: 'word-to-cdr-formatting-guide', name: 'Preparing Office & Word Files for Print/CDR' },
    ],
    icon: 'color',
  },
  {
    id: 'pdf-production',
    number: '06',
    title: 'PDF production and document inspection',
    summary:
      'Inspect exact PDF page dimensions, compare document revisions, merge or split production packs, crop margins, and compress or edit metadata locally.',
    explanation: [
      'Print-ready PDFs and engineering packets often mix page sizes (A4 specs combined with A3 or Tabloid schematics) or carry stale metadata and bloated embedded rasters.',
      'Browser-local PDF utilities let you verify per-page MediaBox/CropBox sizes, compare text across revisions, crop printer marks, and merge or split multi-page packets without uploading confidential drawings to third-party servers.',
    ],
    workflow:
      'Check mixed page sizes with PDF Page Size Checker, combine sheets with Merge PDF, remove unwanted pages with Split PDF, and verify revisions with Compare PDF.',
    tools: [
      { slug: 'pdf-page-size-checker', name: 'PDF Page Size Checker', note: 'Inspect page width, height, orientation, and ISO/US paper match.' },
      { slug: 'merge-pdf', name: 'Merge PDF', note: 'Combine multiple PDF drawings or documents locally.' },
      { slug: 'split-pdf', name: 'Split PDF', note: 'Extract page ranges or split multi-page PDFs.' },
      { slug: 'crop-pdf', name: 'Crop PDF', note: 'Trim margins or standardize visible CropBox bounds.' },
      { slug: 'compress-pdf', name: 'Compress PDF', note: 'Reduce PDF file size for email and client handoff.' },
      { slug: 'pdf-metadata-editor', name: 'PDF Metadata Editor', note: 'Inspect or update document title, author, and subject.' },
      { slug: 'compare-pdf', name: 'Compare PDF', note: 'Review text and page differences between two PDF versions.' },
    ],
    guides: [
      { slug: 'how-to-compare-pdf-files', name: 'How to Compare Two PDF Files' },
      { slug: 'image-compression-guide', name: 'Image & Document Compression Guide' },
    ],
    icon: 'pdf',
  },
];

function renderIcon(kind: HubSection['icon']) {
  const cls = 'h-5 w-5 text-[#e5322d] shrink-0';
  switch (kind) {
    case 'corel':
      return <Layers className={cls} aria-hidden="true" />;
    case 'cad':
      return <Box className={cls} aria-hidden="true" />;
    case 'vector':
      return <FileCode2 className={cls} aria-hidden="true" />;
    case 'print':
      return <Printer className={cls} aria-hidden="true" />;
    case 'color':
      return <Palette className={cls} aria-hidden="true" />;
    case 'pdf':
      return <FileText className={cls} aria-hidden="true" />;
  }
}

export default function CadPrintVectorHubPage() {
  return (
    <div className="pb-16 pt-6 text-[#18181b] dark:text-[#f4f4f5]">
      <div className="max-w-6xl mx-auto px-4 sm:px-6 lg:px-8">
        <nav aria-label="Breadcrumb" className="mb-5 text-xs sm:text-sm text-[#5b5b63] dark:text-[#a1a1aa]">
          <Link href="/" className="hover:text-[#e5322d] transition-colors">
            Home
          </Link>
          <span className="mx-2">/</span>
          <span className="font-semibold text-[#18181b] dark:text-white">CAD, Print &amp; Vector Hub</span>
        </nav>

        {/* Hero */}
        <header className="rounded-2xl border border-[#e4e4e8] dark:border-[#27272a] bg-white dark:bg-[#18181b] p-6 sm:p-10 shadow-xs mb-8">
          <p className="text-xs font-bold uppercase tracking-wider text-[#e5322d] mb-2">
            Navorika Topical Authority Hub
          </p>
          <h1 className="text-3xl sm:text-4xl lg:text-5xl font-black tracking-tight text-[#18181b] dark:text-white leading-tight">
            CAD, CorelDRAW, Print &amp; Vector Tools
          </h1>
          <p className="mt-4 max-w-3xl text-sm sm:text-base leading-relaxed text-[#5b5b63] dark:text-[#a1a1aa]">
            Navorika&apos;s core engineering and prepress workstation. Prepare standards-compliant CorelDRAW interchange files, convert ISO 10303-21 STEP models to interactive 3D PDFs, trace raster sketches to DXF, audit PDF TrimBox/BleedBox geometry, and verify RGB vs CMYK color spaces—with transparent format limits.
          </p>

          {/* Jump Links */}
          <div className="mt-6 flex flex-wrap gap-2">
            {sections.map((section) => (
              <a
                key={section.id}
                href={`#${section.id}`}
                className="inline-flex items-center gap-1.5 rounded-lg border border-[#e4e4e8] dark:border-[#27272a] bg-[#f7f7f8] dark:bg-[#202023] px-3 py-1.5 text-xs font-semibold text-[#18181b] dark:text-white hover:border-[#e5322d] hover:text-[#e5322d] transition-colors"
              >
                <span className="text-[#e5322d] font-mono">{section.number}</span>
                <span>{section.title}</span>
              </a>
            ))}
          </div>
        </header>

        {/* 6 Organized Sections */}
        <div className="space-y-8">
          {sections.map((section) => (
            <section
              key={section.id}
              id={section.id}
              aria-labelledby={`${section.id}-heading`}
              className="scroll-mt-24 rounded-2xl border border-[#e4e4e8] dark:border-[#27272a] bg-white dark:bg-[#18181b] p-6 sm:p-8 shadow-xs"
            >
              <div className="flex items-start gap-3 mb-4">
                <div className="p-2.5 rounded-xl bg-[#fff1f1] dark:bg-[#e5322d]/10 mt-0.5">
                  {renderIcon(section.icon)}
                </div>
                <div>
                  <p className="text-xs font-mono font-bold uppercase tracking-wider text-[#e5322d]">
                    Section {section.number}
                  </p>
                  <h2 id={`${section.id}-heading`} className="text-xl sm:text-2xl font-bold text-[#18181b] dark:text-white">
                    {section.title}
                  </h2>
                  <p className="mt-1.5 text-sm text-[#5b5b63] dark:text-[#a1a1aa] leading-relaxed">
                    {section.summary}
                  </p>
                </div>
              </div>

              <div className="grid gap-4 md:grid-cols-2 mb-6 text-sm leading-relaxed text-[#5b5b63] dark:text-[#a1a1aa]">
                {section.explanation.map((paragraph) => (
                  <p key={paragraph}>{paragraph}</p>
                ))}
              </div>

              <div className="mb-6 rounded-xl border border-[#e5322d]/20 bg-[#fff1f1]/60 dark:bg-[#e5322d]/5 p-4 text-xs sm:text-sm leading-relaxed text-[#18181b] dark:text-[#f4f4f5]">
                <strong className="font-bold text-[#e5322d]">Recommended workflow: </strong>
                {section.workflow}
              </div>

              <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3 mb-5">
                {section.tools.map((tool) => (
                  <Link
                    key={tool.slug}
                    href={`/tools/${tool.slug}`}
                    className="group flex flex-col justify-between rounded-xl border border-[#e4e4e8] dark:border-[#27272a] bg-[#f7f7f8] dark:bg-[#202023] p-4 hover:border-[#e5322d] transition-colors"
                  >
                    <div>
                      <h3 className="text-sm font-bold text-[#18181b] dark:text-white group-hover:text-[#e5322d] flex items-center justify-between gap-2">
                        <span>{tool.name}</span>
                        <ArrowRight className="h-3.5 w-3.5 text-[#e5322d] shrink-0" aria-hidden="true" />
                      </h3>
                      <p className="mt-1 text-xs text-[#5b5b63] dark:text-[#a1a1aa] leading-relaxed">
                        {tool.note}
                      </p>
                    </div>
                  </Link>
                ))}
              </div>

              {section.guides.length > 0 && (
                <div className="pt-4 border-t border-[#e4e4e8] dark:border-[#27272a] flex flex-wrap items-center gap-2.5 text-xs">
                  <span className="inline-flex items-center gap-1.5 font-bold uppercase tracking-wider text-[#5b5b63] dark:text-[#a1a1aa]">
                    <BookOpen className="h-3.5 w-3.5 text-[#e5322d]" aria-hidden="true" />
                    Supporting guides:
                  </span>
                  {section.guides.map((guide) => (
                    <Link
                      key={guide.slug}
                      href={`/guides/${guide.slug}`}
                      className="rounded-lg border border-[#e4e4e8] dark:border-[#27272a] px-2.5 py-1 font-semibold text-[#18181b] dark:text-white hover:border-[#e5322d] hover:text-[#e5322d] transition-colors"
                    >
                      {guide.name}
                    </Link>
                  ))}
                </div>
              )}
            </section>
          ))}
        </div>

        {/* Secondary Access Footer Callout */}
        <section className="mt-10 rounded-2xl border border-[#e4e4e8] dark:border-[#27272a] bg-white dark:bg-[#18181b] p-6 sm:p-8 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div>
            <h2 className="text-lg font-bold text-[#18181b] dark:text-white">
              Looking for PDF, image, XML, audio, or developer utilities?
            </h2>
            <p className="mt-1 text-sm text-[#5b5b63] dark:text-[#a1a1aa]">
              Browse Navorika&apos;s complete tool directory or jump to focused workflow toolkits.
            </p>
          </div>
          <div className="flex flex-wrap gap-3 shrink-0">
            <Link
              href="/tools"
              className="inline-flex items-center gap-1.5 rounded-xl bg-[#e5322d] px-4 py-2.5 text-xs sm:text-sm font-bold text-white hover:bg-[#c92823] transition-colors"
            >
              All Tools Directory <ArrowRight className="h-4 w-4" />
            </Link>
            <Link
              href="/toolkits/pdf-document-workflows"
              className="inline-flex items-center gap-1.5 rounded-xl border border-[#e4e4e8] dark:border-[#27272a] px-4 py-2.5 text-xs sm:text-sm font-semibold text-[#18181b] dark:text-white hover:border-[#e5322d] hover:text-[#e5322d] transition-colors"
            >
              PDF Workflows
            </Link>
          </div>
        </section>
      </div>
    </div>
  );
}
