// next/link for the single-file build: a plain anchor on the hash route.
import { forwardRef, type AnchorHTMLAttributes, type MouseEvent } from "react";
import { navigate } from "../router";

type Props = Omit<AnchorHTMLAttributes<HTMLAnchorElement>, "href"> & {
  href: string | { pathname: string };
  prefetch?: boolean;
  replace?: boolean;
  scroll?: boolean;
};

const Link = forwardRef<HTMLAnchorElement, Props>(function Link({ href, prefetch, replace, scroll, onClick, ...rest }, ref) {
  void prefetch;
  void scroll;
  const path = typeof href === "string" ? href : href.pathname;
  const external = /^(https?:|mailto:)/.test(path);
  return (
    <a
      ref={ref}
      href={external ? path : `#${path}`}
      onClick={(e: MouseEvent<HTMLAnchorElement>) => {
        onClick?.(e);
        if (external || e.defaultPrevented || e.metaKey || e.ctrlKey || e.shiftKey || e.button !== 0) return;
        e.preventDefault();
        navigate(path, replace);
      }}
      {...rest}
    />
  );
});

export default Link;
