// Hash router for the single-file build: the page lives in one HTML file,
// so the route is kept after "#" (file://…/CAMP-Lite.html#/demand).
import { useSyncExternalStore } from "react";

function currentPath(): string {
  const raw = window.location.hash.replace(/^#/, "");
  const path = raw.split("?")[0] || "/dashboard";
  return path.startsWith("/") ? path : `/${path}`;
}

function currentSearch(): string {
  const raw = window.location.hash.replace(/^#/, "");
  const q = raw.indexOf("?");
  return q === -1 ? "" : raw.slice(q + 1);
}

const listeners = new Set<() => void>();
window.addEventListener("hashchange", () => listeners.forEach((l) => l()));

function subscribe(cb: () => void) {
  listeners.add(cb);
  return () => listeners.delete(cb);
}

export function navigate(href: string, replace = false): void {
  const target = `#${href.startsWith("/") ? href : `/${href}`}`;
  if (replace) {
    window.history.replaceState(null, "", target);
    listeners.forEach((l) => l());
  } else if (window.location.hash !== target) {
    window.location.hash = target;
  }
  window.scrollTo(0, 0);
}

export function usePath(): string {
  return useSyncExternalStore(subscribe, currentPath, () => "/dashboard");
}

export function useSearch(): string {
  return useSyncExternalStore(subscribe, currentSearch, () => "");
}

/** Matches "/projects/:id" style patterns. */
export function matchRoute(pattern: string, path: string): Record<string, string> | null {
  const a = pattern.split("/").filter(Boolean);
  const b = path.split("/").filter(Boolean);
  if (a.length !== b.length) return null;
  const params: Record<string, string> = {};
  for (let i = 0; i < a.length; i++) {
    if (a[i].startsWith(":")) params[a[i].slice(1)] = decodeURIComponent(b[i]);
    else if (a[i] !== b[i]) return null;
  }
  return params;
}

let routeParams: Record<string, string> = {};
export function setRouteParams(p: Record<string, string>): void {
  routeParams = p;
}
export function getRouteParams(): Record<string, string> {
  return routeParams;
}
