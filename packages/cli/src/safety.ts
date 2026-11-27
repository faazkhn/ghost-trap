// Target safety: GHOST TRAP only haunts apps you run. Non-local hosts need --i-own-this-target.

/** True for loopback, RFC 1918 / unique-local private ranges, link-local and *.localhost names. */
export function isLocalHost(hostname: string): boolean {
  const h = hostname.toLowerCase().replace(/^\[|\]$/g, "");
  if (h === "localhost" || h.endsWith(".localhost")) return true;
  if (h === "::1" || h === "0:0:0:0:0:0:0:1") return true;
  if (/^(fc|fd)[0-9a-f]{2}:/.test(h) || h.startsWith("fe80:")) return true;
  const m = /^(\d{1,3})\.(\d{1,3})\.(\d{1,3})\.(\d{1,3})$/.exec(h);
  if (!m) return false;
  const [a, b] = [Number(m[1]), Number(m[2])];
  if ([a, b, Number(m[3]), Number(m[4])].some((x) => x > 255)) return false;
  return a === 127 || a === 10 || (a === 172 && b >= 16 && b <= 31) || (a === 192 && b === 168) || (a === 169 && b === 254);
}

export interface TargetDecision {
  allowed: boolean;
  reason: string;
}

export function checkTarget(rawUrl: string, opts: { iOwnThisTarget?: boolean; allowHosts?: string[] } = {}): TargetDecision {
  let url: URL;
  try {
    url = new URL(rawUrl);
  } catch {
    return { allowed: false, reason: `not a valid URL: ${rawUrl}` };
  }
  if (url.protocol !== "http:" && url.protocol !== "https:") return { allowed: false, reason: `only http(s) targets are supported, got ${url.protocol}` };
  if (isLocalHost(url.hostname)) return { allowed: true, reason: "local or private host" };
  if (opts.allowHosts?.map((h) => h.toLowerCase()).includes(url.hostname.toLowerCase())) return { allowed: true, reason: "host listed in config allowHosts" };
  if (opts.iOwnThisTarget) return { allowed: true, reason: "--i-own-this-target" };
  return { allowed: false, reason: `${url.hostname} is not local. GHOST TRAP refuses non-local targets unless you pass --i-own-this-target (only for systems you own or are authorised to test).` };
}
