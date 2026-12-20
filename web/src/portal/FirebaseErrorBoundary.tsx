import { Component, type ErrorInfo, type ReactNode } from 'react';

interface State {
  hasError: boolean;
  message: string;
}

export class FirebaseErrorBoundary extends Component<{ children: ReactNode }, State> {
  state: State = { hasError: false, message: '' };

  static getDerivedStateFromError(error: Error): State {
    let message = 'Something went wrong while talking to Firebase.';
    try {
      const parsed = JSON.parse(error.message) as { error?: string; operationType?: string; path?: string | null };
      if (parsed && typeof parsed.error === 'string') {
        message = parsed.error.includes('Quota exceeded')
          ? 'Daily database quota exceeded. It resets at midnight Pacific time.'
          : `${parsed.error}${parsed.path ? ` (${parsed.operationType ?? 'request'} on ${parsed.path})` : ''}`;
      }
    } catch {
      if (error.message) message = error.message;
    }
    return { hasError: true, message };
  }

  componentDidCatch(_error: Error, _info: ErrorInfo) {
    // Error details are already captured by handleFirestoreError.
  }

  render() {
    if (!this.state.hasError) return this.props.children;
    return (
      <div className="p-center p-tone-mgmt">
        <main className="p-card" role="alert">
          <h1>Unable to complete request</h1>
          <p>{this.state.message}</p>
          <button
            type="button"
            className="p-primary"
            onClick={() => this.setState({ hasError: false, message: '' })}
          >
            Try again
          </button>
        </main>
      </div>
    );
  }
}
