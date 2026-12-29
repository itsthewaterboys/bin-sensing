// Security headers for every page. Nothing loads from another site.
import { NextResponse, type NextRequest } from 'next/server'

export function proxy(request: NextRequest) {
  try { decodeURIComponent(request.nextUrl.pathname) } catch { return new Response('That address is not valid.', { status: 400 }) }
  const nonce = Buffer.from(crypto.randomUUID()).toString('base64')
  const dev = process.env.NODE_ENV === 'development'
  const csp = [
    `default-src 'self'`, `script-src 'self' 'nonce-${nonce}' 'strict-dynamic'${dev ? ` 'unsafe-eval'` : ''}`,
    `style-src 'self' 'unsafe-inline'`, `img-src 'self' blob: data:`, `media-src 'self' blob:`, `font-src 'self'`, `connect-src 'self'${dev ? ' ws:' : ''}`,
    `object-src 'none'`, `base-uri 'none'`, `form-action 'self'`, `frame-ancestors 'none'`,
  ].join('; ')
  const headers = new Headers(request.headers)
  headers.set('x-nonce', nonce)
  headers.set('content-security-policy', csp)
  const response = NextResponse.next({ request: { headers } })
  response.headers.set('content-security-policy', csp)
  response.headers.set('x-content-type-options', 'nosniff')
  response.headers.set('referrer-policy', 'same-origin')
  response.headers.set('permissions-policy', 'camera=(self), microphone=(), geolocation=()')
  response.headers.set('strict-transport-security', 'max-age=31536000')
  return response
}
export const config = { matcher: ['/((?!_next/static|_next/image|model/).*)'] }
