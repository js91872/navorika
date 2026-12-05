import { getCorelCapabilities } from '@/lib/converters/coreldraw/capabilities';
import { getExperimentalCdrCapabilities } from '@/lib/converters/coreldraw/cdr-writer';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export async function GET() {
  const [baseline, experimental] = await Promise.all([
    getCorelCapabilities(),
    getExperimentalCdrCapabilities(),
  ]);
  return Response.json(
    { ...baseline, ...experimental },
    { headers: { 'Cache-Control': 'no-store', 'X-Robots-Tag': 'noindex, nofollow, noarchive' } },
  );
}
