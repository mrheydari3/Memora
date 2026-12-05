/**
 * Hash routing.
 *
 * A hash route gives the prototype real deep links (`#/learn/A1/u-a1-1`), real
 * browser back/forward, and a refresh that keeps the learner where they were —
 * with no routing dependency and no server rewrite rules. Query parameters ride
 * along for filters and onboarding steps.
 */

import { useCallback, useEffect, useState } from 'react';
import type { MouseEvent, ReactNode } from 'react';

export type Route = {
  /** Path segments without the leading slash, e.g. ['learn','A1']. */
  segments: string[];
  path: string;
  query: URLSearchParams;
  hash: string;
};

function readRoute(): Route {
  const raw = window.location.hash.replace(/^#/, '') || '/home';
  const [pathPart, queryPart = ''] = raw.split('?');
  const path = pathPart.startsWith('/') ? pathPart : `/${pathPart}`;
  const segments = path.split('/').filter(Boolean);
  return { segments, path, query: new URLSearchParams(queryPart), hash: raw };
}

export function useRoute(): Route {
  const [route, setRoute] = useState<Route>(readRoute);

  useEffect(() => {
    const onChange = () => setRoute(readRoute());
    window.addEventListener('hashchange', onChange);
    return () => window.removeEventListener('hashchange', onChange);
  }, []);

  return route;
}

export function navigate(to: string, options: { replace?: boolean; keepScroll?: boolean } = {}): void {
  const target = to.startsWith('/') ? to : `/${to}`;
  const next = `#${target}`;
  if (window.location.hash === next) return;

  if (options.replace) {
    const url = `${window.location.pathname}${window.location.search}${next}`;
    window.history.replaceState(null, '', url);
    window.dispatchEvent(new HashChangeEvent('hashchange'));
  } else {
    window.location.hash = target;
  }

  if (!options.keepScroll) {
    window.scrollTo({ top: 0, behavior: 'auto' });
  }
}

/** Anchor that behaves like a link but keeps the SPA hash contract. */
export function Link({
  to,
  children,
  className,
  onNavigate,
  ...rest
}: {
  to: string;
  children: ReactNode;
  className?: string;
  onNavigate?: () => void;
} & Omit<React.AnchorHTMLAttributes<HTMLAnchorElement>, 'href'>) {
  const href = `#${to.startsWith('/') ? to : `/${to}`}`;
  const handleClick = useCallback(
    (event: MouseEvent<HTMLAnchorElement>) => {
      if (event.metaKey || event.ctrlKey || event.shiftKey || event.button !== 0) return;
      event.preventDefault();
      navigate(to);
      onNavigate?.();
    },
    [to, onNavigate]
  );
  return (
    <a href={href} className={className} onClick={handleClick} {...rest}>
      {children}
    </a>
  );
}
