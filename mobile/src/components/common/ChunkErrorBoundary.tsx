import React from 'react';
import { ErrorState } from './AsyncStates';

interface ChunkErrorBoundaryProps {
  children: React.ReactNode;
  fallbackMessage?: string;
}

interface ChunkErrorBoundaryState {
  hasError: boolean;
}

export class ChunkErrorBoundary extends React.Component<
  ChunkErrorBoundaryProps,
  ChunkErrorBoundaryState
> {
  state: ChunkErrorBoundaryState = { hasError: false };

  static getDerivedStateFromError(): ChunkErrorBoundaryState {
    return { hasError: true };
  }

  componentDidCatch(error: Error): void {
    console.error('[ChunkErrorBoundary] Failed to load lazy chunk:', error);
  }

  private handleRetry = (): void => {
    if (typeof window !== 'undefined') {
      window.location.reload();
      return;
    }
    this.setState({ hasError: false });
  };

  render(): React.ReactNode {
    if (this.state.hasError) {
      return (
        <ErrorState
          message={this.props.fallbackMessage ?? '页面加载失败，请重试'}
          onRetry={this.handleRetry}
        />
      );
    }
    return this.props.children;
  }
}
