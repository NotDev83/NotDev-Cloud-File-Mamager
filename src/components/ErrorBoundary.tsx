import React, { Component, ErrorInfo, ReactNode } from "react";

interface Props {
  children?: ReactNode;
  fallback?: ReactNode;
  name?: string;
}

interface State {
  hasError: boolean;
  error: Error | null;
  errorInfo: ErrorInfo | null;
}

export class ErrorBoundary extends React.Component<Props, State> {
  public state: State = {
    hasError: false,
    error: null,
    errorInfo: null,
  };

  public static getDerivedStateFromError(error: Error): State {
    return { hasError: true, error, errorInfo: null };
  }

  public componentDidCatch(error: Error, errorInfo: ErrorInfo) {
    console.error("Uncaught error:", error, errorInfo);
    this.setState({ errorInfo });
  }

  public render() {
    if (this.state.hasError) {
      if (this.props.fallback) {
        return this.props.fallback;
      }
      return (
        <div className="fixed inset-0 z-50 p-8 bg-red-100/90 backdrop-blur border-4 border-red-500 text-red-900 overflow-auto text-left flex flex-col items-center justify-center" style={{ direction: 'ltr' }}>
          <div className="max-w-3xl w-full bg-white p-6 rounded-2xl shadow-2xl">
            <h2 className="font-bold text-2xl mb-4 text-red-600">Error in {this.props.name || "Component"}</h2>
            <p className="font-mono text-sm mb-4 bg-red-50 p-3 rounded font-bold border border-red-200">
              {this.state.error?.toString()}
            </p>
            <details className="w-full">
              <summary className="cursor-pointer font-bold mb-2 outline-none">Show Component Stack</summary>
              <pre className="text-xs bg-slate-900 text-slate-100 p-4 rounded-xl whitespace-pre-wrap overflow-x-auto">
                {this.state.errorInfo?.componentStack}
              </pre>
            </details>
            <button 
              onClick={() => window.location.reload()} 
              className="mt-6 px-4 py-2 bg-red-600 text-white font-bold rounded hover:bg-red-700"
            >
              Reload Page
            </button>
          </div>
        </div>
      );
    }

    return this.props.children;
  }
}
