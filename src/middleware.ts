import { NextResponse, type NextRequest } from 'next/server';

/**
 * Next.js Middleware: Public Store Identity Resolution (Phase 4A)
 * Handles both platform subdomains (*.biztrix.in) and external custom domains.
 */
export function middleware(request: NextRequest) {
  const forwardedHost = request.headers.get('x-forwarded-host');
  const rawHost = forwardedHost || request.headers.get('host') || '';
  const hostname = rawHost.split(':')[0].toLowerCase().trim();
  const url = request.nextUrl.clone();

  // Never trust tenant-routing headers sent by the client; only this middleware may set them.
  const requestHeaders = new Headers(request.headers);
  requestHeaders.delete('x-biztrix-slug');
  requestHeaders.delete('x-biztrix-custom-domain');

  // 1. Resolve host metadata
  const isPlatformDomain = ['biztrix.in', 'biztrix.io'].some((d) => hostname === d || hostname.endsWith(`.${d}`));
  
  // 2. Identify and Route Standard Subdomains
  if (isPlatformDomain) {
    const parts = hostname.split('.');
    if (parts.length >= 3) {
      const slug = parts[0].toLowerCase();
      if (!['www', 'app', 'admin', 'api', 'shop', 'owner'].includes(slug)) {
        requestHeaders.set('x-biztrix-slug', slug);

        if (url.pathname === '/') {
          url.pathname = '/shop';
          return NextResponse.rewrite(url, { request: { headers: requestHeaders } });
        }
        
        return NextResponse.next({ request: { headers: requestHeaders } });
      }
    }
  } 

  // 3. Detect and Pass Custom Domain Candidates
  // Only trigger for non-development and non-platform hostnames
  const isDevHost =
    !hostname ||
    !hostname.includes('.') ||
    hostname === '127.0.0.1' ||
    hostname === '0.0.0.0' ||
    hostname === '::1' ||
    hostname === '[::1]' ||
    /^\d{1,3}(\.\d{1,3}){3}$/.test(hostname) ||
    hostname.endsWith('.internal') ||
    hostname.endsWith('.local') ||
    hostname.includes('localhost') ||
    hostname.includes('run.app') ||
    hostname.includes('aistudio') ||
    hostname.includes('cloudworkstations.dev') ||
    hostname.includes('studio-');
  
  if (!isPlatformDomain && !isDevHost) {
    // Pass the full hostname for server-side custom domain lookup
    requestHeaders.set('x-biztrix-custom-domain', hostname);

    if (url.pathname === '/') {
      url.pathname = '/shop';
      return NextResponse.rewrite(url, { request: { headers: requestHeaders } });
    }
    
    return NextResponse.next({ request: { headers: requestHeaders } });
  }

  return NextResponse.next({ request: { headers: requestHeaders } });
}

export const config = {
  matcher: ['/', '/shop/:path*', '/funnel/:path*', '/sitemap.xml'],
};