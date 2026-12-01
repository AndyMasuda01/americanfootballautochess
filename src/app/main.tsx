import { createRoot } from 'react-dom/client'
import App from './App.tsx'

// No StrictMode: the arena owns imperative three.js actors whose dispose-on-unmount would break under double mounting.
createRoot(document.getElementById('root')!).render(<App />)
