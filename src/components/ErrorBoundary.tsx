import { Component, type ErrorInfo, type ReactNode } from "react";

interface ErrorBoundaryProps {
  children: ReactNode;
}

interface ErrorBoundaryState {
  hasError: boolean;
}

export class ErrorBoundary extends Component<ErrorBoundaryProps, ErrorBoundaryState> {
  public state: ErrorBoundaryState = { hasError: false };

  public static getDerivedStateFromError(): ErrorBoundaryState {
    return { hasError: true };
  }

  public componentDidCatch(error: Error, info: ErrorInfo) {
    console.error("Nhịp Cajon runtime error:", error, info);
  }

  private handleReload = () => {
    window.location.reload();
  };

  private handleResetAndReload = () => {
    try {
      window.localStorage.clear();
    } catch {
      // Bỏ qua nếu bộ nhớ bị chặn
    }
    window.location.reload();
  };

  public render() {
    if (!this.state.hasError) {
      return this.props.children;
    }

    return (
      <div className="flex min-h-dvh items-center justify-center bg-background p-4 text-foreground">
        <div className="w-full max-w-md rounded-2xl border border-border bg-surface p-6">
          <h1 className="text-lg font-semibold text-foreground">
            Ứng dụng gặp sự cố hiển thị
          </h1>
          <p className="mt-2 text-sm/6 text-pretty text-muted">
            Một lỗi bất ngờ vừa xảy ra. Bạn có thể tải lại trang để tiếp tục tập, hoặc đặt lại bộ nhớ cục bộ nếu sự cố lặp lại.
          </p>
          <div className="mt-5 flex flex-wrap gap-2">
            <button
              type="button"
              onClick={this.handleReload}
              className="inline-flex min-h-10 cursor-pointer items-center justify-center rounded-xl bg-primary px-4 py-2 text-sm font-medium text-primary-foreground transition-colors hover:bg-primary-hover"
            >
              Tải lại trang
            </button>
            <button
              type="button"
              onClick={this.handleResetAndReload}
              className="inline-flex min-h-10 cursor-pointer items-center justify-center rounded-xl border border-border-strong bg-surface px-4 py-2 text-sm font-medium text-foreground transition-colors hover:bg-button-hover"
            >
              Xoá bộ nhớ tạm &amp; tải lại
            </button>
          </div>
        </div>
      </div>
    );
  }
}
