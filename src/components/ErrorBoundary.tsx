import React from 'react';

interface ErrorBoundaryState {
  hasError: boolean;
  message: string;
}

export class ErrorBoundary extends React.Component<
  { children: React.ReactNode },
  ErrorBoundaryState
> {
  constructor(props: { children: React.ReactNode }) {
    super(props);
    this.state = { hasError: false, message: '' };
  }

  static getDerivedStateFromError(error: Error): ErrorBoundaryState {
    return {
      hasError: true,
      message: error?.message || '应用发生未知错误',
    };
  }

  componentDidCatch(error: Error, info: React.ErrorInfo): void {
    console.error('ErrorBoundary caught:', error, info);
  }

  render() {
    if (!this.state.hasError) return this.props.children;
    return (
      <div className="flex h-full w-full items-center justify-center bg-[#f6f8fb] p-6 text-[#0f172a]">
        <div className="w-full max-w-md rounded-xl border border-[#d8e0e8] bg-white p-6">
          <h1 className="text-[18px] font-semibold tracking-tight">页面遇到异常</h1>
          <p className="mt-2 text-[13.5px] leading-relaxed text-[#475569]">
            云端同步或渲染过程出现错误，你可以刷新页面重试。若持续出现，请检查网络连接或重新登录。
          </p>
          <p className="mt-3 rounded-lg bg-[#f1f5f9] p-2.5 text-[12px] font-mono-num text-[#64748b] break-all">
            {this.state.message}
          </p>
          <button
            type="button"
            onClick={() => window.location.reload()}
            className="mt-5 w-full rounded-lg bg-[#1d4ed8] px-4 py-2.5 text-[13px] font-semibold text-white transition-colors hover:bg-[#1e40af]"
          >
            重新加载页面
          </button>
        </div>
      </div>
    );
  }
}
