// 에이전트 답변 화면 표시용 정리(원본 데이터는 건드리지 않는다)

// /Users/..., /home/..., app/data/biz/..., data/biz/..., app/inbox/... 경로에서 파일 이름 앞 디렉터리만 제거
const PATH_PREFIX =
  /(?:\/(?:Users|home|private|tmp|var|opt)\/|(?:\.\/)?(?:app\/)?(?:data|inbox)\/)(?:[^\s'"()[\]{}<>,;/]+\/)*(?=[^\s'"()[\]{}<>,;/])/g;

/** 마크다운 강조(**)·백틱(`)·로컬 전체 경로를 화면에 읽기 좋게 다듬는다 */
export function cleanAgentText(text: string | undefined | null): string {
  if (!text) return "";
  return text
    .replace(/`+/g, "")
    .replace(/\*\*/g, "")
    .replace(PATH_PREFIX, "");
}
