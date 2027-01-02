import { Component, type ReactNode } from 'react';

/** Shows `fallback`, or nothing, in place of a part that broke. */
export class SceneBoundary extends Component<{ children: ReactNode; onError?: (error: unknown) => void; fallback?: ReactNode }, { failed: boolean }> {
  state = { failed: false };

  static getDerivedStateFromError() {
    return { failed: true };
  }

  componentDidCatch(error: unknown) {
    this.props.onError?.(error);
  }

  render() {
    return this.state.failed ? this.props.fallback ?? null : this.props.children;
  }
}
