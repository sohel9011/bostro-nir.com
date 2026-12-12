import { Component, type ErrorInfo, type ReactNode } from 'react';

interface Props {
  children: ReactNode;
}

interface State {
  hasError: boolean;
  message: string;
}

export class ErrorBoundary extends Component<Props, State> {
  state: State = {
    hasError: false,
    message: '',
  };

  static getDerivedStateFromError(error: Error): State {
    return { hasError: true, message: error.message };
  }

  componentDidCatch(error: Error, info: ErrorInfo) {
    console.error('Application error:', error, info);
  }

  render() {
    if (this.state.hasError) {
      return (
        <div className="min-h-screen flex items-center justify-center bg-[#FAFAFA] p-6">
          <div className="max-w-md w-full bg-white border border-slate-200 rounded-xl p-8 text-center">
            <h2 className="text-xl font-bold text-[#111827] mb-2">একটি সাময়িক ত্রুটি হয়েছে</h2>
            <p className="text-sm text-slate-600 mb-6 break-words">
              {this.state.message || 'Please reload the page to continue.'}
            </p>
            <button
              onClick={() => {
                this.setState({ hasError: false, message: '' });
                window.location.hash = '';
                window.location.reload();
              }}
              className="px-5 py-2.5 bg-[#111827] text-white text-sm font-medium rounded-lg hover:bg-slate-800 transition-colors"
            >
              পুনরায় লোড করুন / Reload
            </button>
          </div>
        </div>
      );
    }
    return this.props.children;
  }
}
