import { lazy, Suspense, useCallback, useEffect, useState } from 'react';
import Landing from './landing/Landing';

const Workspace = lazy(() => import('./workspace/Workspace'));

type Route = '/' | '/app';

const BASE_PATH = import.meta.env.BASE_URL.replace(/\/+$/, '');

function normalizeRoute(pathname: string): Route {
  let relative = pathname;
  if (BASE_PATH) {
    if (relative === BASE_PATH) relative = '/';
    else if (relative.startsWith(`${BASE_PATH}/`)) relative = relative.slice(BASE_PATH.length);
  }
  return relative === '/app' || relative.startsWith('/app/') ? '/app' : '/';
}

function routeHref(route: Route): string {
  return `${BASE_PATH}${route === '/app' ? '/app' : '/'}`;
}

export default function App() {
  const [route, setRoute] = useState<Route>(() => normalizeRoute(window.location.pathname));

  useEffect(() => {
    const onPopState = () => setRoute(normalizeRoute(window.location.pathname));
    window.addEventListener('popstate', onPopState);
    return () => window.removeEventListener('popstate', onPopState);
  }, []);

  useEffect(() => {
    document.title =
      route === '/app'
        ? 'Local workspace — Nestmark'
        : 'Nestmark — Your X bookmarks, finally yours';
  }, [route]);

  const navigate = useCallback((to: Route) => {
    const nextUrl = routeHref(to);
    if (window.location.pathname + window.location.search !== nextUrl) {
      window.history.pushState({}, '', nextUrl);
    }
    setRoute(to);
    window.scrollTo(0, 0);
  }, []);

  const openWorkspace = useCallback(() => navigate('/app'), [navigate]);
  const goHome = useCallback(() => navigate('/'), [navigate]);

  if (route === '/app') {
    return (
      <Suspense
        fallback={
          <div className="route-loading" role="status" aria-live="polite">
            <span className="route-loading__spinner" aria-hidden="true" />
            <p>Opening your local workspace…</p>
          </div>
        }
      >
        <Workspace onNavigateHome={goHome} />
      </Suspense>
    );
  }

  return <Landing onOpenWorkspace={openWorkspace} />;
}
