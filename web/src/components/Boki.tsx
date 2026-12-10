// 임시 자리: 마스코트 '복이'는 다른 작업에서 만든 진짜 파일로 통째 교체된다.
export type BokiState = "idle" | "inspecting" | "green" | "yellow" | "red" | "gray";

export default function Boki(_props: { state: BokiState; size?: number; onClick?: () => void }) {
  return null;
}
