import './styles.css'

export default function App() {
  return (
    <div className="app">
      <header className="header">
        <div className="brand">
          <svg className="brand-mark" viewBox="0 0 32 32" aria-hidden>
            <rect width="32" height="32" rx="6" fill="#2a2e39" />
            <path
              d="M7 21l6-7 5 4 7-9"
              fill="none"
              stroke="#26a69a"
              strokeWidth="3"
              strokeLinecap="round"
              strokeLinejoin="round"
            />
          </svg>
          SkySpread
        </div>
      </header>
      <main className="workspace" />
    </div>
  )
}
