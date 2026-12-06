import { createHash, timingSafeEqual } from 'node:crypto';

const MIN_STAGING_TOKEN_LENGTH = 24;

function sha256Buffer(value: string): Buffer {
  return createHash('sha256').update(value, 'utf8').digest();
}

function constantTimeTokenEquals(expected: string, candidate: string): boolean {
  return timingSafeEqual(sha256Buffer(expected), sha256Buffer(candidate));
}

function extractRequestToken(request: Request): string {
  const headerToken = request.headers.get('x-navorika-cdr-tester-token')?.trim();
  if (headerToken) return headerToken;
  const auth = request.headers.get('authorization')?.trim() ?? '';
  if (/^Bearer\s+/i.test(auth)) {
    return auth.replace(/^Bearer\s+/i, '').trim();
  }
  return '';
}

function isUnproxiedLoopbackRequest(request: Request): boolean {
  // Never treat forwarded proxy requests as direct loopback staging connections.
  if (request.headers.get('x-forwarded-for') || request.headers.get('x-real-ip')) {
    return false;
  }
  const host = (request.headers.get('host') ?? '').toLowerCase();
  if (
    host.startsWith('127.0.0.1:') ||
    host === '127.0.0.1' ||
    host.startsWith('localhost:') ||
    host === 'localhost' ||
    host.startsWith('[::1]')
  ) {
    return true;
  }
  try {
    const parsed = new URL(request.url);
    return parsed.hostname === '127.0.0.1' || parsed.hostname === 'localhost' || parsed.hostname === '::1';
  } catch {
    return false;
  }
}

/**
 * Restricts unapproved experimental native CDR endpoints to authenticated testers
 * (constant-time comparison against NAVORIKA_NATIVE_CDR_STAGING_TOKEN) or explicit
 * unproxied loopback staging when NAVORIKA_NATIVE_CDR_ALLOW_LOOPBACK_STAGING=true.
 */
export function isAuthorizedNativeCdrTester(
  request: Request,
  env: Record<string, string | undefined> = process.env,
): boolean {
  const configuredToken = env.NAVORIKA_NATIVE_CDR_STAGING_TOKEN?.trim() ?? '';
  const candidateToken = extractRequestToken(request);
  if (configuredToken.length >= MIN_STAGING_TOKEN_LENGTH && candidateToken.length > 0) {
    if (constantTimeTokenEquals(configuredToken, candidateToken)) {
      return true;
    }
  }

  if (env.NAVORIKA_NATIVE_CDR_ALLOW_LOOPBACK_STAGING === 'true' && isUnproxiedLoopbackRequest(request)) {
    return true;
  }

  return false;
}
