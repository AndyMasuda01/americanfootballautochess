import { lazy, Suspense } from 'react'
import { BrowserRouter, Navigate, Route, Routes } from 'react-router-dom'
import { ErrorBoundary, Preloader } from '../ui/ErrorBoundary.tsx'
import { MainMenu } from '../ui/MainMenu.tsx'
import { LobbyPage, OnlineMenu } from '../ui/OnlinePage.tsx'
import '../ui/styles.css'

const MatchPage = lazy(() => import('../ui/MatchPage.tsx'))

/** Subpath when hosted on GitHub Pages; empty for local `/`. */
const basename = import.meta.env.BASE_URL.replace(/\/$/, '')

export default function App() {
  return (
    <ErrorBoundary>
      <BrowserRouter basename={basename || undefined}>
        <Routes>
          <Route path="/" element={<MainMenu />} />
          <Route path="/online" element={<OnlineMenu />} />
          <Route path="/lobby/:code" element={<LobbyPage />} />
          <Route
            path="/match"
            element={
              <Suspense fallback={<Preloader />}>
                <MatchPage />
              </Suspense>
            }
          />
          <Route path="*" element={<Navigate to="/" replace />} />
        </Routes>
      </BrowserRouter>
    </ErrorBoundary>
  )
}
