import {StrictMode, Suspense, lazy} from 'react';
import {createRoot} from 'react-dom/client';
import App from './App';
import './index.css';

// Open the invitation from the top instead of restoring the last scroll position.
if ('scrollRestoration' in window.history) window.history.scrollRestoration = 'manual';

/** /film → Netflix-style slideshow for projecting at the venue (its own chunk). */
const isFilm = window.location.pathname.toLowerCase().replace(/\/+$/, '') === '/film';
const FilmShow = lazy(() => import('./film/FilmShow'));

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    {isFilm ? (
      <Suspense fallback={<div style={{ position: 'fixed', inset: 0, background: '#000' }} />}>
        <FilmShow />
      </Suspense>
    ) : (
      <App />
    )}
  </StrictMode>,
);
