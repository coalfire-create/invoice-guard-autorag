import type { SourceKind } from "../types";

type P = { className?: string; title?: string };

function Svg({ className, title, children }: P & { children: React.ReactNode }) {
  return (
    <svg
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth={1.7}
      strokeLinecap="round"
      strokeLinejoin="round"
      className={className ?? "h-4 w-4"}
      role={title ? "img" : undefined}
      aria-hidden={title ? undefined : true}
    >
      {title ? <title>{title}</title> : null}
      {children}
    </svg>
  );
}

export const MailIcon = (p: P) => (
  <Svg {...p}>
    <rect x="3" y="5" width="18" height="14" rx="1.5" />
    <path d="m3.5 6 8.5 7 8.5-7" />
  </Svg>
);
export const InvoiceIcon = (p: P) => (
  <Svg {...p}>
    <path d="M6 3h12v18l-3-2-3 2-3-2-3 2z" />
    <path d="M9 8h6M9 12h6M9 15.5h3" />
  </Svg>
);
export const NoticeIcon = (p: P) => (
  <Svg {...p}>
    <path d="M5 3h10l4 4v14H5z" />
    <path d="M15 3v4h4" />
    <circle cx="12" cy="14" r="3" />
  </Svg>
);
export const ChatIcon = (p: P) => (
  <Svg {...p}>
    <path d="M12 4c4.97 0 9 3.13 9 7s-4.03 7-9 7c-.9 0-1.8-.1-2.6-.3L5 20l1-3.6C4.2 15.2 3 13.2 3 11c0-3.87 4.03-7 9-7z" />
  </Svg>
);
export const LedgerIcon = (p: P) => (
  <Svg {...p}>
    <rect x="3" y="4" width="18" height="16" rx="1" />
    <path d="M3 9h18M3 14h18M9 4v16" />
  </Svg>
);

export function SourceIcon({ kind, ...p }: P & { kind: SourceKind }) {
  switch (kind) {
    case "invoice":
      return <InvoiceIcon {...p} />;
    case "notice":
      return <NoticeIcon {...p} />;
    case "chat":
      return <ChatIcon {...p} />;
    case "ledger":
      return <LedgerIcon {...p} />;
    default:
      return <MailIcon {...p} />;
  }
}

/** Qwen: 모델 호출 */
export const QwenIcon = (p: P) => (
  <Svg {...p}>
    <path d="M12 3v3M12 18v3M3 12h3M18 12h3" />
    <rect x="7" y="7" width="10" height="10" rx="2" />
    <path d="M10 10h4v4h-4z" />
  </Svg>
);
/** AutoRAG 검색 (Lite) */
export const SearchIcon = (p: P) => (
  <Svg {...p}>
    <circle cx="10.5" cy="10.5" r="6" />
    <path d="m15 15 5.5 5.5" />
  </Svg>
);
/** AutoRAG 에이전트 */
export const AgentIcon = (p: P) => (
  <Svg {...p}>
    <circle cx="6" cy="6" r="2.2" />
    <circle cx="18" cy="6" r="2.2" />
    <circle cx="12" cy="18" r="2.2" />
    <path d="M7.6 7.6 10.6 16M16.4 7.6 13.4 16M8.2 6h7.6" />
  </Svg>
);
/** AutoRAG 폴더 감시 */
export const WatchIcon = (p: P) => (
  <Svg {...p}>
    <path d="M3 7a1 1 0 0 1 1-1h5l2 2h9a1 1 0 0 1 1 1v9a1 1 0 0 1-1 1H4a1 1 0 0 1-1-1z" />
    <path d="M8 13.5s1.6-2.5 4-2.5 4 2.5 4 2.5-1.6 2.5-4 2.5-4-2.5-4-2.5z" />
    <circle cx="12" cy="13.5" r=".8" />
  </Svg>
);

export const PhotoIcon = (p: P) => (
  <Svg {...p}>
    <rect x="3" y="5" width="18" height="14" rx="2" />
    <circle cx="9" cy="10" r="1.6" />
    <path d="m21 16-5-5-7 7" />
  </Svg>
);
export const PdfIcon = (p: P) => (
  <Svg {...p}>
    <path d="M6 3h9l4 4v14H6z" />
    <path d="M15 3v4h4" />
    <path d="M9 13h6M9 16.5h4" />
  </Svg>
);
