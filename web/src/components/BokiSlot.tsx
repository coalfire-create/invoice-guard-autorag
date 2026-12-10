import { Component, Suspense, lazy, type ReactNode } from "react";

// 교체된 Boki가 무거워도 첫 화면을 막지 않게 따로 불러온다. 깨지면(WebGL 없음 등) 자리만 비운다.
const Boki = lazy(() => import("./Boki"));

export type BokiState = "idle" | "inspecting" | "green" | "yellow" | "red" | "gray";

class Quiet extends Component<{ children: ReactNode }, { failed: boolean }> {
  state = { failed: false };
  static getDerivedStateFromError() {
    return { failed: true };
  }
  componentDidCatch() {
    /* 마스코트 오류는 화면을 멈추지 않는다 */
  }
  render() {
    return this.state.failed ? null : this.props.children;
  }
}

export function BokiSlot({ state, size, onClick, className }: { state: BokiState; size: number; onClick?: () => void; className?: string }) {
  return (
    <div className={className} style={{ width: size, height: size }} data-boki-state={state} aria-hidden>
      <Quiet>
        <Suspense fallback={null}>
          <Boki state={state} size={size} onClick={onClick} />
        </Suspense>
      </Quiet>
    </div>
  );
}
