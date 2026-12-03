import type { ToolPageContent } from '@/lib/seo/toolPage';

export const cadToolPages: Record<string, ToolPageContent> = {
  'step-to-3d-pdf-converter': {
    slug: 'step-to-3d-pdf-converter',
    name: 'Free STEP to 3D PDF Converter Online (STEP/STP to Interactive 3D PDF)',
    category: 'Developer Tools',
    applicationCategory: 'DesignApplication',
    description:
      'Convert STEP or STP files to interactive 3D PDF online for free. Embedded PRC geometry, 25 MB limit, temporary server processing. No CAD software required.',
    longTailKeywords: [
      'step to pdf',
      'stp to pdf',
      'convert step to pdf online',
      'convert stp to pdf online',
      'step file to pdf',
      'stp file to pdf',
      'interactive prc 3d pdf',
      'step cad to pdf',
      'step to 3d pdf',
      'step to 3d pdf converter',
      'step to 3d pdf converter online',
      'step to 3d pdf converter online free',
      'convert step to 3d pdf',
      'convert step file to 3d pdf',
      'stp to 3d pdf',
      'stp to 3d pdf converter',
      'step file to interactive pdf',
      'step to interactive 3d pdf',
      '3d pdf from step file',
      'free step to 3d pdf converter',
      'online step 3d pdf converter',
    ],
    intro: [
      'Transform 3D engineering models from standardized STEP and STP formats into shareable PDF documents containing embedded interactive 3D geometry. Navorika provides a free online STEP to 3D PDF converter designed for engineers, machinists, designers, and project stakeholders who need to share interactive 3D CAD data without requiring recipients to install specialized CAD software or purchase proprietary licenses.',
      'A critical distinction exists between generating an ordinary static PDF and creating a genuine interactive 3D PDF. While basic converters flatten 3D models into a single 2D raster snapshot or isometric line drawing, this tool embeds complete 3D PRC (Product Representation Compact) mesh data directly into the PDF container. Recipients using a compatible desktop PDF viewer can freely orbit, pan, zoom, and evaluate part geometry from any angle.',
      'Privacy and file handling: STEP and STP files are uploaded to an isolated temporary server workspace for conversion, not converted entirely in your browser. Temporary files are removed after the conversion job finishes. The maximum upload size is 25 MB.',
    ],
    formula: [
      {
        title: 'Open CASCADE B-Rep Import',
        body: 'The native converter parses the ISO 10303-21 text stream using Open CASCADE Technology (OCCT 7.6), extracting solids, topological faces, edges, and transformation locations from your STEP or STP file.',
      },
      {
        title: 'Deflection-Based Incremental Tessellation',
        body: 'Exact boundary representation (B-Rep) surfaces are discretized into high-density triangle meshes using controlled linear and angular deflection parameters optimized for visual fidelity and file size.',
      },
      {
        title: 'Asymptote PRC 3D Embedding',
        body: 'The tessellated mesh is compiled into a Product Representation Compact (PRC) 3D stream and embedded into a PDF 1.4 container with 3D and RichMedia annotations.',
      },
      {
        title: 'Interactive 3D PDF vs Static 2D Rendering',
        body: 'Unlike tools that only export a flat 2D screenshot or static drawing sheet, Navorika generates a genuine 3D PDF with embedded interactive geometry that can be rotated, panned, and inspected in 3D in compatible desktop viewers.',
      },
    ],
    examples: [
      {
        title: 'AP214 / AP242 Mechanical Bracket (.step)',
        input: '1.8 MB ISO 10303-21 AP214 STEP solid part (1 solid, 64 faces)',
        result: 'Interactive PRC 3D PDF with computed bounding box and centered orbit camera',
        note: 'Opens in Adobe Acrobat Reader desktop for full 360-degree rotation, pan, and zoom.',
      },
      {
        title: 'Multi-Solid Subassembly (.stp)',
        input: '6.4 MB AP203 STEP assembly exported from SolidWorks or Fusion',
        result: 'Unified 3D PDF mesh combining all positioned solids into one rotatable scene',
        note: 'Positioned components remain correctly located in 3D space, though individual part-tree toggling and PMI callouts are omitted in V1.',
      },
    ],
    specifications: [
      { label: 'Accepted Formats', value: 'ISO 10303-21 ASCII STEP (.step, .stp) including AP203, AP214, and AP242 B-rep geometry' },
      { label: 'Upload & Resource Limits', value: 'Maximum 25 MB upload; isolated temporary server workspace deleted after each conversion' },
      { label: 'Geometry Engine', value: 'Open CASCADE Technology (STEPControl_Reader + BRepMesh_IncrementalMesh) + Asymptote PRC compiler' },
      { label: 'Output Specification', value: 'PDF with embedded interactive /Subtype/3D PRC mesh annotation (requires PRC-capable desktop viewer)' },
      { label: 'Assembly & Data Scope', value: 'Transfers all root solids and positioned subassemblies into unified mesh; omits PMI, GD&T, shaders, and feature trees' },
    ],
    troubleshooting: [
      {
        issue: 'The downloaded PDF looks blank or does not rotate in Chrome, Edge, or Firefox',
        solution: 'Built-in browser PDF engines (PDF.js / PDFium) only render 2D PDF streams and ignore PRC 3D annotations. Download the PDF and open it in Adobe Acrobat Reader desktop (Windows or macOS) with 3D content enabled.',
      },
      {
        issue: 'Upload rejected for missing ISO-10303-21 header',
        solution: 'Only ASCII Part 21 STEP files starting with ISO-10303-21 and HEADER; are supported. Binary STEP/STP variants, compressed ZIPs, or renamed STL/IGES/SLDPRT files cannot be parsed—re-export as STEP AP214 or AP203 from your CAD system.',
      },
      {
        issue: 'STEP transfer produced an empty shape or missing surfaces',
        solution: 'Verify that your CAD export includes solid bodies or stitched surfaces (not solely wireframe sketches, construction points, or empty assembly containers) before exporting.',
      },
    ],
    steps: [
      'Select or drop a 3D CAD model with a .step or .stp file extension (up to 25 MB).',
      'The server validates the ISO 10303-21 header and transfers root entities in an isolated sandbox.',
      'Open CASCADE tessellates the B-Rep topology into triangle geometry and computes the model center and bounding diagonal.',
      'Asymptote compiles the geometry into an interactive 3D PRC object with dynamic camera perspective.',
      'Download your genuine 3D PDF and open it in Adobe Acrobat Reader desktop for full interactive inspection.',
    ],
    interpretation: [
      'The output document is a standard PDF containing genuine /Subtype/3D and RichMedia annotation streams with embedded PRC geometry.',
      'To activate interactive 3D rotation, panning, zooming, and camera presets, open the downloaded PDF in Adobe Acrobat Reader desktop (Windows or macOS) or another PRC-compatible PDF reader.',
      'Standard web browser PDF viewers (such as Google Chrome, Mozilla Firefox, Microsoft Edge, and Apple Safari) use 2D-only rendering engines that do not execute Adobe PRC 3D runtime modules, displaying a blank canvas or fallback preview instead of an interactive viewport.',
    ],
    limitations: [
      'Tessellation Conversion: V1 converts exact mathematical CAD B-Rep surfaces into triangle polygon meshes; original parametric feature trees are not editable in the PDF.',
      'Metadata Scope: Product and Manufacturing Information (PMI), Geometric Dimensioning and Tolerancing (GD&T), and custom material shaders are omitted in V1.',
      'Viewer Environment: Interactive 3D manipulation requires a PDF viewer with PRC support, notably Adobe Acrobat Reader desktop on Windows or macOS.',
      'File Size: Uploads are bounded at 25 MB to maintain responsive server processing.',
    ],
    faqs: [
      {
        question: 'Can I convert STEP or STP to an ordinary 2D PDF drawing?',
        answer: 'This converter is designed to create interactive 3D PDFs, not dimensioned 2D drawing sheets. For a flat engineering drawing, first generate and export the required orthographic views in CAD software.',
      },
      {
        question: 'Does STEP to PDF conversion happen locally in my browser?',
        answer: 'No. The STEP or STP file is uploaded to an isolated temporary server workspace for conversion. The temporary files are removed when the conversion job finishes. The maximum supported upload is 25 MB.',
      },
      {
        question: 'How do I convert a STEP file to a 3D PDF?',
        answer:
          'Upload your .step or .stp file into the converter dropzone, wait a few moments while Open CASCADE parses the geometry and Asymptote compiles the PRC stream, then click Download 3D PDF. Once downloaded, open the file in Adobe Acrobat Reader desktop to orbit and inspect the 3D model.',
      },
      {
        question: 'Can I convert STP to 3D PDF online for free?',
        answer:
          'Yes. STP and STEP files represent the exact same ISO 10303-21 standard. You can upload either .stp or .step files up to 25 MB directly in your browser. You can convert STEP or STP files to an interactive 3D PDF online for free.',
      },
      {
        question: 'What is the difference between STEP to PDF and STEP to 3D PDF?',
        answer:
          'A standard STEP-to-PDF conversion produces a flat 2D document containing static raster images or 2D vector line drawings. A STEP to 3D PDF conversion embeds complete Product Representation Compact (PRC) mesh geometry inside the PDF, allowing viewers to dynamically rotate, pan, zoom, and inspect the CAD assembly in 3D.',
      },
      {
        question: 'Is the resulting PDF actually interactive?',
        answer:
          'Yes. Navorika embeds genuine 3D PRC geometry and Adobe 3D annotation structures into the PDF. When opened in a compatible desktop viewer like Adobe Acrobat Reader, you can click on the model to activate the 3D canvas, orbit around the assembly, zoom in on components, and examine geometry from any perspective.',
      },
      {
        question: 'Why does the 3D model not rotate inside my web browser?',
        answer:
          'Built-in web browser PDF viewers (such as PDF.js in Firefox or Chromium PDF in Google Chrome and Microsoft Edge) only support standard 2D vector and raster PDF elements. They lack the Adobe PRC 3D parsing engine needed to render interactive 3D viewports. To interact with the 3D model, download the PDF and open it in the free Adobe Acrobat Reader desktop application.',
      },
      {
        question: 'What software can open and interact with the 3D PDF?',
        answer:
          'Adobe Acrobat Reader desktop (available free for Windows and macOS) is the recommended viewer with native support for PRC-based 3D PDF annotations. Some third-party engineering viewers also support PRC 3D PDFs. Standard mobile PDF readers and web browser viewers currently do not support 3D interaction.',
      },
      {
        question: 'Are STEP and STP the same format?',
        answer:
          'Yes. STEP and STP are identical formats representing ISO 10303-21 Product Data Representation and Exchange. The ".step" extension is standard on modern Unix and CAD platforms, while ".stp" arose from legacy 3-character Windows file extension conventions.',
      },
      {
        question: 'Can I convert multi-solid STEP assemblies?',
        answer:
          'Yes. The Open CASCADE transfer reader traverses all topological solids and meshed faces present in the STEP root structure, merging the tessellated triangles into the unified 3D scene.',
      },
      {
        question: 'Is my CAD file stored or shared after conversion?',
        answer:
          'No. All conversions take place in isolated temporary server directories created with mkdtemp. The uploaded STEP file and generated artifacts are deleted immediately after the conversion job concludes. Navorika does not retain, inspect, or share your CAD files.',
      },
    ],
    relatedTools: [
      { slug: 'pdf-to-cdr-converter', name: 'PDF to CDR Converter' },
      { slug: 'compress-pdf', name: 'Compress PDF' },
      { slug: 'merge-pdf', name: 'Merge PDF' },
    ],
    relatedGuides: ['step-to-3d-pdf-conversion-guide'],
  },
};
