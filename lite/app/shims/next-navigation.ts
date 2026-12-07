// next/navigation for the single-file build (see ../router.ts).
import { useMemo } from "react";
import { getRouteParams, navigate, usePath, useSearch } from "../router";

export function usePathname(): string {
  return usePath();
}

export function useRouter() {
  return useMemo(
    () => ({
      push: (href: string) => navigate(href),
      replace: (href: string) => navigate(href, true),
      back: () => window.history.back(),
      forward: () => window.history.forward(),
      refresh: () => undefined,
      prefetch: () => undefined,
    }),
    []
  );
}

export function useSearchParams(): URLSearchParams {
  const search = useSearch();
  return useMemo(() => new URLSearchParams(search), [search]);
}

export function useParams<T extends Record<string, string>>(): T {
  return getRouteParams() as T;
}

export function redirect(href: string): never {
  navigate(href, true);
  throw new Error(`redirect ${href}`);
}

export function notFound(): never {
  navigate("/dashboard", true);
  throw new Error("not found");
}
