import { createHash, timingSafeEqual } from 'node:crypto';
import { readFileSync } from 'node:fs';

const MIN_STAGING_TOKEN_LENGTH = 24;

function sha256Buffer(value: string): Buffer {
  return createHash('sha256').update(value, 'utf8').digest();
}

function constantTimeTokenEquals(expected: string, candidate: string): boolean {
  return timingSafeEqual(sha256Buffer(expected), sha256Buffer(candidate));
}

function readConfiguredStagingToken(env: Record<string, string | undefined>): string {
  const tokenFile = env.NAVORIKA_NATIVE_CDR_STAGING_TOKEN_FILE?.trim();
  if (tokenFile) {
    try {
      const val = readFileSync(tokenFile, 'utf8').trim();
      if (val) return val;
    } catch {
      return '';
    }
  }
  return env.NAVORIKA_NATIVE_CDR_STAGING_TOKEN?.trim() ?? '';
}

function extractHeaderToken(request: Request): string {
  const headerToken = request.headers.get('x-navorika-cdr-tester-token')?.trim();
  if (headerToken) return headerToken;
  const auth = request.headers.get('authorization')?.trim() ?? '';
  if (/^Bearer\s+/i.test(auth)) {
    return auth.replace(/^Bearer\s+/i, '').trim();
  }
  return '';
}

/**
 * Restricts unapproved experimental native CDR access strictly to authenticated
 * staging testers supplying the header secret (never URL query parameters).
 */
export function isAuthorizedNativeCdrTester(
  request: Request,
  env: Record<string, string | undefined> = process.env,
): boolean {
  // Explicitly refuse URL-based secrets or query overrides so secrets never leak into logs.
  try {
    const url = new URL(request.url);
    if (
      url.searchParams.has('token') ||
      url.searchParams.has('stagingToken') ||
      url.searchParams.has('testerToken')
    ) {
      return false;
    }
  } catch {
    return false;
  }

  const configuredToken = readConfiguredStagingToken(env);
  if (configuredToken.length < MIN_STAGING_TOKEN_LENGTH) {
    return false;
  }

  const candidateToken = extractHeaderToken(request);
  if (!candidateToken) {
    return false;
  }

  return constantTimeTokenEquals(configuredToken, candidateToken);
}
