'use client';

import { BookOpen } from 'lucide-react';

const glossaryTerms = [
  { term: 'CMYK', definition: 'Cyan, magenta, yellow and black inks used in four-colour printing.' },
  { term: 'RGB', definition: 'Red, green and blue light channels used to display colour on a screen.' },
  { term: 'ICC profile', definition: 'A description of how a device or colour space represents colour. For print, use the profile supplied by your printer.' },
  { term: 'Bleed', definition: 'Artwork extending beyond the cut line to prevent white edges after trimming.' },
  { term: 'Trim size', definition: 'The finished width and height of a printed piece after cutting.' },
  { term: 'PDF/X', definition: 'A family of PDF standards for exchanging print files. Ask your printer which version to export.' },
  { term: 'Vector path', definition: 'A shape defined by points, lines and curves that can be scaled without pixelation.' },
  { term: 'CDR', definition: 'The native CorelDRAW document format for artwork including paths, text and placed images.' },
  { term: 'DXF', definition: 'A drawing exchange format used to transfer CAD geometry. Check drawing units before cutting or machining.' },
  { term: 'STEP', definition: 'An ISO 10303 exchange format used to transfer product data such as 3D parts and assemblies between CAD applications.' },
  { term: 'PPI', definition: 'Pixels Per Inch – the number of image pixels used per inch when displaying or printing an image.' },
  { term: 'DPI', definition: 'Dots Per Inch – a printing term that describes printer dot density. It is often used loosely when discussing image print resolution.' },
  { term: 'PDF', definition: 'Portable Document Format – a file format designed to preserve document layout across devices and software.' },
  { term: 'JSON', definition: 'JavaScript Object Notation – a common text format used to store and exchange structured data.' },
  { term: 'JWT', definition: 'JSON Web Token – a compact token format commonly used for authentication and data exchange between systems.' },
  { term: 'Base64', definition: 'A way to represent binary data as text so it can be stored or transmitted in text-based systems.' },
  { term: 'QR Code', definition: 'Quick Response code – a two-dimensional barcode that can store a link, text, contact information, or other data.' },
];

export default function GlossaryPage() {
  return (
    <div className="min-h-screen bg-[var(--background)] text-[var(--foreground)] pt-24 pb-16">
      <div className="max-w-4xl mx-auto px-4 sm:px-6 lg:px-8">
        <div className="flex items-center gap-3 mb-4">
          <div className="p-3 rounded-2xl bg-indigo-500/10 text-indigo-600 dark:text-indigo-400">
            <BookOpen className="h-8 w-8" />
          </div>
          <div>
            <h1 className="text-4xl font-black tracking-tight">Glossary</h1>
            <p className="text-[var(--muted-foreground)] mt-1">
              {glossaryTerms.length} plain-English terms used in CAD, print, image and developer tools
            </p>
          </div>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 gap-4 mt-8">
          {glossaryTerms.map((item, index) => (
            <div key={index} className="p-4 rounded-xl bg-[var(--card)] border border-[var(--border)] hover:border-indigo-500/40 transition-all">
              <h3 className="font-bold text-lg text-indigo-600 dark:text-indigo-400">{item.term}</h3>
              <p className="text-sm text-[var(--muted-foreground)] mt-1">{item.definition}</p>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}
