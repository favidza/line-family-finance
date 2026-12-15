export function go(url: string): void {
  window.location.assign(url);
}

export function replace(url: string): void {
  window.location.replace(url);
}

export function goAfter(url: string, ms: number): void {
  window.setTimeout(() => go(url), ms);
}
