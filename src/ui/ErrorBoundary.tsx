import { Component, type ErrorInfo, type ReactNode } from 'react'

type State = { error: Error | null }

export class ErrorBoundary extends Component<{ children: ReactNode }, State> {
  state: State = { error: null }

  static getDerivedStateFromError(error: Error): State {
    return { error }
  }

  componentDidCatch(error: Error, info: ErrorInfo): void {
    console.error('Gridiron crashed', error, info.componentStack)
  }

  render() {
    if (!this.state.error) return this.props.children
    return (
      <div className="error" data-testid="error-boundary">
        <div className="panel modal">
          <h2>Fumble! Something broke.</h2>
          <p style={{ margin: 0, color: 'var(--ink-muted)' }}>Your match was saved at the start of the last prep phase. Reload to continue from the main menu.</p>
          <pre>{this.state.error.message}</pre>
          <div className="modal__actions">
            <button className="btn btn--gold" onClick={() => (window.location.href = '/')}>
              Back to menu
            </button>
          </div>
        </div>
      </div>
    )
  }
}

export function Preloader({ label = 'Warming up the stadium…' }: { label?: string }) {
  return (
    <div className="preloader" data-testid="preloader">
      <div>
        <span className="preloader__ball">🏈</span>
        <p>{label}</p>
      </div>
    </div>
  )
}
