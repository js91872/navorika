import { getCorelCapabilities } from '@/lib/converters/coreldraw/capabilities';
import { getExperimentalCdrCapabilities } from '@/lib/converters/coreldraw/cdr-writer';
import { isAuthorizedNativeCdrTester } from '@/lib/converters/coreldraw/native-cdr-auth';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export async function GET(request: Request = new Request('https://navorika.com/api/coreldraw/capabilities')) {
  const isAuthorizedTester = isAuthorizedNativeCdrTester(request);
  const [baseline, experimental] = await Promise.all([
    getCorelCapabilities(),
    getExperimentalCdrCapabilities(process.env, { isAuthorizedTester }),
  ]);
  return Response.json(
    {
      ...baseline,
      ...experimental,
      nativeCdrReason: experimental.cdrWrite
        ? experimental.experimentalCdrNote
        : baseline.nativeCdrReason,
    },
    {
      headers: {
        'Cache-Control': 'no-store',
        Vary: 'Authorization, X-Navorika-Cdr-Tester-Token',
        'X-Robots-Tag': 'noindex, nofollow, noarchive',
      },
    },
  );
}
