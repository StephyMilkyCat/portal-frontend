/** A short "Browser on OS" description of a User-Agent string, with matching Bootstrap Icons. */
export interface UserAgentInfo {
  browser: string;
  os: string;
  browserIcon: string;
  osIcon: string;
}

export function describeUserAgent(userAgent: string | null | undefined): UserAgentInfo {
  const ua = userAgent ?? '';
  const browser =
    /Edg\//.test(ua) ? 'Edge'
    : /OPR\//.test(ua) ? 'Opera'
    : /Firefox\//.test(ua) ? 'Firefox'
    : /Chrome\//.test(ua) ? 'Chrome'
    : /Safari\//.test(ua) ? 'Safari'
    : /curl\//i.test(ua) ? 'curl'
    : ua ? 'Other client' : 'Unknown client';
  const os =
    /iPhone|iPad|iPod/.test(ua) ? 'iOS'
    : /Android/.test(ua) ? 'Android'
    : /Mac OS X|Macintosh/.test(ua) ? 'macOS'
    : /Windows/.test(ua) ? 'Windows'
    : /Linux/.test(ua) ? 'Linux'
    : 'Unknown OS';
  const browserIcon =
    browser === 'Edge' ? 'bi-browser-edge'
    : browser === 'Firefox' ? 'bi-browser-firefox'
    : browser === 'Chrome' || browser === 'Opera' ? 'bi-browser-chrome'
    : browser === 'Safari' ? 'bi-browser-safari'
    : 'bi-terminal';
  const osIcon =
    os === 'iOS' || os === 'macOS' ? 'bi-apple'
    : os === 'Android' ? 'bi-android2'
    : os === 'Windows' ? 'bi-windows'
    : os === 'Linux' ? 'bi-ubuntu'
    : 'bi-pc-display';
  return { browser, os, browserIcon, osIcon };
}
