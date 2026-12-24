import { Component, ErrorInfo, ReactNode } from 'react';

interface ErrorBoundaryProps {
  children: ReactNode;
}

interface ErrorBoundaryState {
  hasError: boolean;
  message: string;
}

export class ErrorBoundary extends Component<ErrorBoundaryProps, ErrorBoundaryState> {
  state: ErrorBoundaryState = {
    hasError: false,
    message: '',
  };

  static getDerivedStateFromError(error: Error): ErrorBoundaryState {
    return {
      hasError: true,
      message: error?.message || 'Ocorreu um erro inesperado.',
    };
  }

  componentDidCatch(error: Error, info: ErrorInfo) {
    console.error('Uncaught app error:', error, info.componentStack);
  }

  render() {
    if (this.state.hasError) {
      return (
        <div className="min-h-screen bg-[#0B0D12] text-[#F5F7FA] flex items-center justify-center p-6">
          <div className="max-w-md w-full rounded-2xl bg-[#121620] border border-white/12 p-6 space-y-4 text-center">
            <h1 className="text-xl font-bold">Algo deu errado</h1>
            <p className="text-sm text-[#94A3B8] leading-relaxed">
              Não foi possível concluir a ação agora. Recarregue a página para continuar dançando.
            </p>
            <button
              type="button"
              onClick={() => window.location.reload()}
              className="min-h-[44px] px-5 rounded-xl bg-[#FF4D5A] text-sm font-semibold text-[#0B0D12] hover:bg-[#FF636E] transition cursor-pointer"
            >
              Recarregar página
            </button>
          </div>
        </div>
      );
    }
    return this.props.children;
  }
}
