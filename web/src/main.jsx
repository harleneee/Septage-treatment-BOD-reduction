import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import './index.css'
import App from './App.jsx'

// Arriving from the landing page: let the content settle in over the same water.
try {
  if (sessionStorage.getItem('septiclear-arrive')) {
    sessionStorage.removeItem('septiclear-arrive')
    document.body.classList.add('arrive')
    setTimeout(() => document.body.classList.remove('arrive'), 1400)
  }
} catch { /* storage unavailable: no entrance */ }

createRoot(document.getElementById('root')).render(
  <StrictMode>
    <App />
  </StrictMode>,
)
