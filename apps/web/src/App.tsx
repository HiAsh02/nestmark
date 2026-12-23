import { lazy, Suspense, useCallback, useEffect, useState } from 'react';
import Landing from './landing/Landing';

const Workspace = lazy(() => import('./workspace/Workspace'));

type Route = '/' | '/app';

function normalizeRoute(pathname: string): Route {
  return pathname === '/app' || pathname.startsWith('/app/') ? '/app' : '/';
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
    if (window.location.pathname !== to) {
      window.history.pushState({}, '', to);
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
