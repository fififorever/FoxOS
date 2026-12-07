import { Component, type ReactNode } from 'react'
import { Bug } from 'lucide-react'
import { Button } from '../ui/controls'

type Props = { appName: string; children: ReactNode }

/** Keeps a crashing app from taking down the whole desktop. */
export class AppErrorBoundary extends Component<Props, { error: Error | null }> {
  state = { error: null as Error | null }

  static getDerivedStateFromError(error: Error) {
    return { error }
  }

  render() {
    if (!this.state.error) return this.props.children
    return (
      <div className="flex h-full flex-col items-center justify-center gap-3 p-6 text-center">
        <Bug className="text-accent" size={28} />
        <div className="font-medium">{this.props.appName} stopped working</div>
        <pre className="selectable max-w-full overflow-auto rounded-lg bg-input p-3 text-left font-mono text-xs text-muted">
          {this.state.error.message}
        </pre>
        <Button variant="primary" onClick={() => this.setState({ error: null })}>
          Restart app
        </Button>
      </div>
    )
  }
}
