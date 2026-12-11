import { NextResponse } from 'next/server';
import type { NextRequest } from 'next/server';
import { createServerClient } from '@supabase/ssr';

function withTimeout<T>(promise: Promise<T>, ms: number): Promise<T> {
  return new Promise((resolve, reject) => {
    const timer = setTimeout(() => reject(new Error(`auth timeout after ${ms}ms`)), ms);
    promise.then((value) => { clearTimeout(timer); resolve(value); }, (error) => { clearTimeout(timer); reject(error); });
  });
}

const PUBLIC_PREFIXES = ['/auth', '/api', '/_next', '/favicon', '/images', '/fonts', '/download'];
function isPublic(pathname: string): boolean {
  return PUBLIC_PREFIXES.some((prefix) => pathname === prefix || pathname.startsWith(`${prefix}/`));
}

function safeRedirectTarget(req: NextRequest): string {
  return `${req.nextUrl.pathname}${req.nextUrl.search}`;
}

export async function proxy(req: NextRequest): Promise<NextResponse> {
  const { pathname } = req.nextUrl;

  // CRITICAL: the first document must never wait for Supabase. The root page
  // is public and can decide what to do after it has rendered.
  if (pathname === '/' || isPublic(pathname)) return NextResponse.next();

  let response = NextResponse.next({ request: req });
  const supabase = createServerClient(
    process.env.NEXT_PUBLIC_SUPABASE_URL!,
    process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!,
    {
      cookies: {
        getAll: () => req.cookies.getAll(),
        setAll: (cookiesToSet) => {
          cookiesToSet.forEach(({ name, value }) => req.cookies.set(name, value));
          response = NextResponse.next({ request: req });
          cookiesToSet.forEach(({ name, value, options }) => response.cookies.set(name, value, options));
        },
      },
    },
  );

  try {
    // getClaims verifies the access-token signature locally against Supabase's
    // cached JWKS when asymmetric signing is enabled. Unlike getUser, it avoids
    // an Auth network round-trip on every protected page request.
    const { data, error } = await withTimeout(supabase.auth.getClaims(), 3000);
    const userId = typeof data?.claims?.sub === "string" ? data.claims.sub : null;
    if (error || !userId) {
      const url = req.nextUrl.clone();
      url.pathname = '/auth/login';
      url.searchParams.set('redirect', safeRedirectTarget(req));
      const redirect = NextResponse.redirect(url);
      response.cookies.getAll().forEach((cookie) => redirect.cookies.set(cookie));
      return redirect;
    }
    return response;
  } catch (error) {
    // Auth timeouts are expected transient failures; avoid emitting one log per
    // navigation while preserving the existing safe redirect behaviour.
    if (!(error instanceof Error && error.message.includes("auth timeout"))) {
      console.error('[proxy] protected auth verification failed:', error);
    }
    const url = req.nextUrl.clone();
    url.pathname = '/auth/login';
    url.searchParams.set('redirect', safeRedirectTarget(req));
    url.searchParams.set('error', 'session_check');
    const redirect = NextResponse.redirect(url);
    response.cookies.getAll().forEach((cookie) => redirect.cookies.set(cookie));
    return redirect;
  }
}

export const config = {
  matcher: [
    '/((?!api(?:/|$)|auth(?:/|$)|_next(?:/|$)|favicon(?:/|$)|images(?:/|$)|fonts(?:/|$)|download(?:/|$)|manifest\\.json$|.*\\.(?:svg|png|jpg|jpeg|gif|webp|ico|css|js)$).*)',
  ],
};
