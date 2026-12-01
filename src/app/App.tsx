import { lazy, Suspense } from 'react'
import { BrowserRouter, Navigate, Route, Routes } from 'react-router-dom'
import { ErrorBoundary, Preloader } from '../ui/ErrorBoundary.tsx'
import { MainMenu } from '../ui/MainMenu.tsx'
import '../ui/styles.css'

const MatchPage = lazy(() => import('../ui/MatchPage.tsx'))

export default function App() {
  return (
    <ErrorBoundary>
      <BrowserRouter>
        <Routes>
          <Route path="/" element={<MainMenu />} />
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
