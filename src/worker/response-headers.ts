const HEADERS_FOR_ALL: Readonly<Record<string, string>> = {
  "strict-transport-security": "max-age=31536000",
  "x-content-type-options": "nosniff",
  "referrer-policy": "strict-origin-when-cross-origin",
  // No other site may show this one inside its own pages.
  "content-security-policy": "frame-ancestors 'none'",
  "permissions-policy": "geolocation=(self), camera=(), microphone=()",
};

/**
 * Adds what every answer carries. Search engines may read the data to draw a page, but not list it as a result.
 * The headers of some answers cannot be changed, so this makes a new one.
 */
export function withCommonHeaders(request: Request, response: Response): Response {
  const headers = new Headers(response.headers);
  for (const [name, value] of Object.entries(HEADERS_FOR_ALL)) headers.set(name, value);
  if (new URL(request.url).pathname.startsWith("/api/")) headers.set("x-robots-tag", "noindex");
  return new Response(response.body, { status: response.status, statusText: response.statusText, headers });
}
