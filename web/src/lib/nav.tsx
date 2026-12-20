// Links for the whole site.
//
// In a normal browser tab these are react-router's own links. When the site is shown inside another page
// (the Claude preview viewer, a file preview, any iframe), the viewer treats every <a href> as a link to
// somewhere else and asks to open it in a new tab, which lands on a page that doesn't exist. There, the
// same links carry no address and just move to the next page inside the site.
import { forwardRef, type KeyboardEvent, type MouseEvent } from 'react';
import { Link as RouterLink, NavLink as RouterNavLink, useMatch, useNavigate, useResolvedPath, type LinkProps, type NavLinkProps } from 'react-router-dom';

/** True when the site is shown inside another page or in a frame that has no real web address. */
export const embedded: boolean = (() => {
  try { return window.self !== window.top || window.origin === 'null' || window.location.protocol === 'about:'; } catch { return true; }
})();

const isPlainClick = (e: MouseEvent) => e.button === 0 && !e.metaKey && !e.ctrlKey && !e.shiftKey && !e.altKey;

const InPageLink = forwardRef<HTMLAnchorElement, LinkProps>(function InPageLink(
  { to, replace, state, onClick, reloadDocument: _r, preventScrollReset: _p, relative: _rel, viewTransition: _v, unstable_viewTransition: _u, ...rest }: LinkProps & { unstable_viewTransition?: boolean }, ref,
) {
  const navigate = useNavigate();
  const go = (e: MouseEvent<HTMLAnchorElement> | KeyboardEvent<HTMLAnchorElement>) => { e.preventDefault(); navigate(to, { replace, state }); };
  return (
    <a {...rest} ref={ref} role="link" tabIndex={0} data-nav="in-page"
      onClick={(e) => { onClick?.(e); if (!e.defaultPrevented && isPlainClick(e)) go(e); }}
      onKeyDown={(e) => { if (e.key === 'Enter') go(e); }} />
  );
});

const InPageNavLink = forwardRef<HTMLAnchorElement, NavLinkProps>(function InPageNavLink(
  { to, end, caseSensitive, className, style, children, replace, state, onClick, reloadDocument: _r, preventScrollReset: _p, relative: _rel, viewTransition: _v, ...rest }, ref,
) {
  const navigate = useNavigate();
  const target = useResolvedPath(to);
  const isActive = !!useMatch({ path: target.pathname, end: !!end, caseSensitive });
  const st = { isActive, isPending: false, isTransitioning: false };
  const cls = typeof className === 'function' ? className(st) : [className, isActive ? 'active' : ''].filter(Boolean).join(' ');
  const go = (e: MouseEvent<HTMLAnchorElement> | KeyboardEvent<HTMLAnchorElement>) => { e.preventDefault(); navigate(to, { replace, state }); };
  return (
    <a {...rest} ref={ref} role="link" tabIndex={0} data-nav="in-page" className={cls || undefined} aria-current={isActive ? 'page' : undefined}
      style={typeof style === 'function' ? style(st) : style}
      onClick={(e) => { onClick?.(e); if (!e.defaultPrevented && isPlainClick(e)) go(e); }}
      onKeyDown={(e) => { if (e.key === 'Enter') go(e); }}>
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
