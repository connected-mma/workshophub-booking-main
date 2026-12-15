import { BrowserRouter, Link, Route, Routes } from 'react-router-dom'
import TrainingSessionsPage from './pages/TrainingSessionsPage'
import SessionDetailPage from './pages/SessionDetailPage'
import './App.css'

function App() {
  return (
    <BrowserRouter>
      <div className="app">
        <header className="app-header">
          <h1>
            <Link to="/">WorkshopHub</Link>
          </h1>
          <p className="app-tagline">Internal Training Registration System</p>
        </header>
        <main className="app-main">
          <Routes>
            <Route path="/" element={<TrainingSessionsPage />} />
            <Route path="/sessions/:id" element={<SessionDetailPage />} />
          </Routes>
        </main>
      </div>
    </BrowserRouter>
  )
}

export default App
