import React from 'react';
import { ErrorState } from './AsyncStates';
import { isChunkLoadError } from '../../utils/lazyWithRetry';

interface ChunkErrorBoundaryProps {
  children: React.ReactNode;
  fallbackMessage?: string;
  onReset?: () => void;
}

interface ChunkErrorBoundaryState {
  hasError: boolean;
  error: Error | null;
}

export class ChunkErrorBoundary extends React.Component<
  ChunkErrorBoundaryProps,
  ChunkErrorBoundaryState
> {
  state: ChunkErrorBoundaryState = { hasError: false, error: null };

  static getDerivedStateFromError(error: Error): ChunkErrorBoundaryState {
    return { hasError: true, error };
  }

  componentDidCatch(error: Error): void {
    console.error('[ChunkErrorBoundary] Failed to load lazy chunk:', error);
  }

  private handleRetry = (): void => {
    if (typeof window !== 'undefined' && isChunkLoadError(this.state.error)) {
      window.location.reload();
      return;
    }
    this.setState({ hasError: false, error: null });
    this.props.onReset?.();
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
