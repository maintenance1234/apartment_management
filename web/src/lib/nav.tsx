// Links for the whole site.
//
// In a normal browser tab these are react-router's own links. When the site is shown inside another page
// (the Claude preview viewer, a file preview, any iframe), the viewer treats every <a href> as a link to
// somewhere else and asks to open it in a new tab, which lands on a page that doesn't exist. There, the
// same links carry no address and just move to the next page inside the site.
import { forwardRef, type KeyboardEvent, type MouseEvent, type MouseEventHandler, type SyntheticEvent } from 'react';
import { Link as RouterLink, NavLink as RouterNavLink, useMatch, useNavigate, useResolvedPath, type LinkProps, type NavLinkProps, type To } from 'react-router-dom';

/** True when the site is shown inside another page or in a frame that has no real web address. */
export const embedded: boolean = (() => {
  try { return window.self !== window.top || window.origin === 'null' || window.location.protocol === 'about:'; } catch { return true; }
})();

const isPlainClick = (e: MouseEvent) => e.button === 0 && !e.metaKey && !e.ctrlKey && !e.shiftKey && !e.altKey;

/** The props react-router's links accept that mean nothing on a plain in-page link. */
function withoutRouterProps<T extends object>(props: T): Omit<T, 'reloadDocument' | 'preventScrollReset' | 'relative' | 'viewTransition' | 'unstable_viewTransition'> {
  const rest = { ...props } as Record<string, unknown>;
  for (const k of ['reloadDocument', 'preventScrollReset', 'relative', 'viewTransition', 'unstable_viewTransition']) delete rest[k];
  return rest as never;
}

/** Click and keyboard handling shared by both in-page links: move to `to` without leaving the page. */
function useInPageNavigation(to: To, replace: boolean | undefined, state: unknown, onClick: MouseEventHandler<HTMLAnchorElement> | undefined) {
  const navigate = useNavigate();
  const go = (e: SyntheticEvent) => { e.preventDefault(); navigate(to, { replace, state }); };
  return {
    onClick: (e: MouseEvent<HTMLAnchorElement>) => { onClick?.(e); if (!e.defaultPrevented && isPlainClick(e)) go(e); },
    onKeyDown: (e: KeyboardEvent<HTMLAnchorElement>) => { if (e.key === 'Enter') go(e); },
  };
}

const InPageLink = forwardRef<HTMLAnchorElement, LinkProps>(function InPageLink(props, ref) {
  const { to, replace, state, onClick, ...rest } = withoutRouterProps(props);
  return <a {...rest} ref={ref} role="link" tabIndex={0} data-nav="in-page" {...useInPageNavigation(to, replace, state, onClick)} />;
});

const InPageNavLink = forwardRef<HTMLAnchorElement, NavLinkProps>(function InPageNavLink(props, ref) {
  const { to, end, caseSensitive, className, style, children, replace, state, onClick, ...rest } = withoutRouterProps(props);
  const target = useResolvedPath(to);
  const isActive = !!useMatch({ path: target.pathname, end: !!end, caseSensitive });
  const st = { isActive, isPending: false, isTransitioning: false };
  const cls = typeof className === 'function' ? className(st) : [className, isActive ? 'active' : ''].filter(Boolean).join(' ');
  return (
    <a {...rest} ref={ref} role="link" tabIndex={0} data-nav="in-page" className={cls || undefined} aria-current={isActive ? 'page' : undefined}
      style={typeof style === 'function' ? style(st) : style} {...useInPageNavigation(to, replace, state, onClick)}>
      {typeof children === 'function' ? children(st) : children}
    </a>
  );
});

export const Link = forwardRef<HTMLAnchorElement, LinkProps>(function Link(props, ref) {
  return embedded ? <InPageLink ref={ref} {...props} /> : <RouterLink ref={ref} {...props} />;
});

export const NavLink = forwardRef<HTMLAnchorElement, NavLinkProps>(function NavLink(props, ref) {
  return embedded ? <InPageNavLink ref={ref} {...props} /> : <RouterNavLink ref={ref} {...props} />;
});
