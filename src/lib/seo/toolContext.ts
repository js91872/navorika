interface ToolContext { label: string; method: string; href: string; hub: string }
export const toolContext: Partial<Record<string, ToolContext>> = {
  "pdf-to-cdr-converter": {
    "label": "PDF to CDR Converter",
    "method": "How PDF artwork becomes CDR",
    "href": "/tools/coreldraw-tools",
    "hub": "CorelDRAW Tools"
  },
  "cdr-to-pdf-converter": {
    "label": "CDR to PDF Converter",
    "method": "How CDR to PDF conversion works",
    "href": "/tools/coreldraw-tools",
    "hub": "CorelDRAW Tools"
  },
  "step-to-3d-pdf-converter": {
    "label": "STEP to 3D PDF Converter",
    "method": "How STEP models become interactive PDFs",
    "href": "/hubs/cad-print-vector#cad-step",
    "hub": "CAD & 3D Tools"
  },
  "rgb-cmyk-image-checker": {
    "label": "RGB or CMYK Image Checker",
    "method": "How image color mode is detected",
    "href": "/hubs/cad-print-vector#print-prepress",
    "hub": "Print & Prepress"
  },
  "cdr-viewer": {
    "label": "CDR Viewer",
    "method": "How the CDR preview is rendered",
    "href": "/tools/coreldraw-tools",
    "hub": "CorelDRAW Tools"
  }
};
