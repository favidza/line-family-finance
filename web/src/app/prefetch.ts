export const PAGE_PATHS = [
  "index.html",
  "tx.html",
  "debts.html",
  "debt.html",
  "settings.html",
  "admin.html",
  "onboarding.html"
] as const;

const IDLE_TIMEOUT_MS = 1500;

type IdleWindow = Window & {
  requestIdleCallback?: (callback: () => void, options?: { timeout?: number }) => number;
  cancelIdleCallback?: (handle: number) => void;
};

/** Reduces a pathname or href to one of the seven page names. */
function pageName(current: string): string {
  const withoutQuery = current.split(/[?#]/)[0] ?? "";
  const segment = withoutQuery.slice(withoutQuery.lastIndexOf("/") + 1);
  return segment.endsWith(".html") ? segment : "index.html";
}

/** Returns the other six pages in legacy order. */
export function siblingPages(current: string): string[] {
  const self = pageName(current);
  return PAGE_PATHS.filter((page) => page !== self);
}

function hrefPage(href: string): string | null {
  try {
    const pathname = new URL(href, window.location.href).pathname;
    const segment = pathname.slice(pathname.lastIndexOf("/") + 1);
    if (!segment.endsWith(".html")) return null;
    return (PAGE_PATHS as readonly string[]).includes(segment) ? segment : null;
  } catch {
    return null;
  }
}

function knownPrefetchPages(): Set<string> {
  const pages = Array.from(document.querySelectorAll<HTMLLinkElement>('link[rel="prefetch"]'))
    .map((link) => hrefPage(link.getAttribute("href") ?? link.href))
    .filter((page): page is string => page !== null);
  return new Set(pages);
}

/**
 * Adds one `<link rel="prefetch">` per sibling page during an idle period.
 * Returns a cleanup that removes only the links this call created.
 */
export function installPrefetch(current: string): () => void {
  const win = window as unknown as IdleWindow;
  const added: HTMLLinkElement[] = [];
  let idleHandle: number | undefined;
  let timeoutHandle: number | undefined;
  let cleanedUp = false;

  const insertLinks = (): void => {
    idleHandle = undefined;
    timeoutHandle = undefined;
    if (cleanedUp) return;
    const known = knownPrefetchPages();
    for (const page of siblingPages(current)) {
      if (known.has(page)) continue;
      const link = document.createElement("link");
      link.rel = "prefetch";
      link.href = page;
      document.head.appendChild(link);
      added.push(link);
      known.add(page);
    }
  };

  if (typeof win.requestIdleCallback === "function") {
    idleHandle = win.requestIdleCallback(insertLinks, { timeout: IDLE_TIMEOUT_MS });
  } else {
    timeoutHandle = win.setTimeout(insertLinks, IDLE_TIMEOUT_MS);
  }

  return () => {
    if (cleanedUp) return;
    cleanedUp = true;
    if (idleHandle !== undefined && typeof win.cancelIdleCallback === "function") {
      win.cancelIdleCallback(idleHandle);
    }
    if (timeoutHandle !== undefined) win.clearTimeout(timeoutHandle);
    for (const link of added) link.remove();
    added.length = 0;
  };
}
