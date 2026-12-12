import { lazy, Suspense } from 'react';
import { createRoot } from 'react-dom/client';
import { BrowserRouter, Routes, Route } from 'react-router-dom';
import { ClientProvider } from './client';
import { Shell } from './components/Shell';
import Home from './pages/Home';
import Create from './pages/Create';
import Discover from './pages/Discover';
import { Loading } from './components/common';
import Experience from './pages/Experience';
import { Friends, UserProfile } from './pages/Social';
import Settings from './pages/Settings';
import Diagnostics from './pages/Diagnostics';
import DownloadPage from './pages/Download';
import Wallet from './pages/Wallet';
import Search from './pages/Search';
import './base.css';
import './shell.css';
import './games.css';
import './pages.css';
const Studio = lazy(() => import('./pages/Studio'));
const Play = lazy(() => import('./pages/Play'));
const Avatar = lazy(() => import('./pages/Avatar'));
const Marketplace = lazy(() => import('./pages/Marketplace'));

const Practice = lazy(() => import('./pages/Practice'));
function App() {
  if (location.pathname === '/practice')
    return (
      <Suspense fallback={<Loading />}>
        <Practice />
      </Suspense>
    );
  return (
    <BrowserRouter>
      <ClientProvider>
        <Suspense fallback={<Loading />}>
          <Routes>
            <Route path="/studio/:id" element={<Studio />} />
            <Route path="/play/:id" element={<Play />} />
            <Route element={<Shell />}>
              <Route index element={<Home />} />
              <Route path="/discover" element={<Discover />} />
              <Route path="/favorites" element={<Discover library="favorites" />} />
              <Route path="/create" element={<Create />} />
              <Route path="*" element={<Home />} />
              <Route path="/history" element={<Discover library="history" />} />
              <Route path="/avatar" element={<Avatar />} />
              <Route path="/marketplace" element={<Marketplace />} />
              <Route path="/games/:id" element={<Experience />} />
              <Route path="/profile/:id" element={<UserProfile />} />
              <Route path="/friends" element={<Friends />} />
              <Route path="/search" element={<Search />} />
              <Route path="/settings" element={<Settings />} />
              <Route path="/diagnostics" element={<Diagnostics />} />
              <Route path="/download" element={<DownloadPage />} />
              <Route path="/wallet" element={<Wallet />} />
            </Route>
          </Routes>
        </Suspense>
      </ClientProvider>
    </BrowserRouter>
  );
}
createRoot(document.getElementById('root')!).render(<App />);
