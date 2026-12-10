import { Component, Suspense, lazy, type ReactNode } from "react";

// 지기(three)가 무거워도 첫 화면을 막지 않게 따로 불러온다. 깨지면(WebGL 없음 등) 자리만 비운다.
const Jigi = lazy(() => import("./Jigi"));

export type JigiState = "idle" | "inspecting" | "green" | "yellow" | "red" | "gray";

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

export function JigiSlot({
  state,
  size,
  onClick,
  className,
  pulseAt,
  clipHeight,
  lift,
}: {
  /** 캔버스는 size×size로 그리되 보이는 높이만 줄인다(아래쪽 투명 여백이 내용을 덮지 않게) */
  clipHeight?: number;
  lift?: number;
  state: JigiState;
  size: number;
  onClick?: () => void;
  className?: string;
  pulseAt?: number;
}) {
  return (
    <div className={className} style={{ width: size, height: clipHeight ?? size, overflow: "hidden" }} data-jigi-state={state}>
      <Quiet>
        <Suspense fallback={null}>
          <Jigi state={state} size={size} onClick={onClick} pulseAt={pulseAt} lift={lift} />
        </Suspense>
      </Quiet>
    </div>
  );
}
