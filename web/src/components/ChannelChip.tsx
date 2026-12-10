import { CHANNEL, type ChannelKey } from "../labels";
import { ChatIcon, MailIcon, PdfIcon, PhotoIcon } from "./Icons";

/** 들어온 경로 칩: 메일 / PDF / 사진 / 카카오톡 / WhatsApp */
export function ChannelChip({ ch }: { ch: ChannelKey }) {
  const c = CHANNEL[ch];
  const Icon = ch === "email" ? MailIcon : ch === "pdf" ? PdfIcon : ch === "image" ? PhotoIcon : ChatIcon;
  return (
    <span className={`inline-flex shrink-0 items-center gap-1 rounded-[6px] px-1.5 py-0.5 text-[11px] font-semibold ${c.chip}`}>
      <Icon className="h-3 w-3" />
      {c.label}
    </span>
  );
}
