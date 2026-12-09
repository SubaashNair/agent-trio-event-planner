/**
 * Cross-site POST check for the API routes.
 *
 * Browsers send an `Origin` header on cross-site (and same-origin) POSTs. If it is present and its
 * host differs from the host the request was sent to (`x-forwarded-host`, else `Host`), the request
 * came from another site and is refused. Requests with no `Origin` (curl, server-to-server, tests)
 * are allowed, so this never blocks same-origin browser use or non-browser clients.
 *
 * @param req The incoming request.
 * @returns `true` when the request is same-site or has no Origin; `false` when it is cross-site.
 */
export function isSameOrigin(req: Request): boolean {
  const origin = req.headers.get("origin");
  if (!origin) return true;
  const host = (req.headers.get("x-forwarded-host") ?? req.headers.get("host") ?? "")
    .split(",")[0]
    .trim()
    .toLowerCase();
  let originHost: string;
  try {
    originHost = new URL(origin).host.toLowerCase();
  } catch {
    return false; // "null" or a malformed Origin: not a same-site browser request
  }
  return host !== "" && originHost === host;
}

/** The error message returned with a 403 for a cross-site request. */
export const CROSS_SITE_ERROR = "Cross-site requests are not allowed.";
