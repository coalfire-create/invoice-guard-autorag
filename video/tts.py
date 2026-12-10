#!/usr/bin/env python3
"""video/tts.py — 데모 내레이션을 Qwen TTS(DashScope 네이티브 multimodal-generation)로 만든다.
키·Base URL은 ~/autorag-hackathon/app/.env 에서 읽고 어디에도 출력하지 않는다.
  python3 tts.py probe                 # 모델 목록(tts 계열 이름만)·엔드포인트 응답 코드
  python3 tts.py samples V1 V2 V3      # 첫 줄을 목소리별로 samples/에
  python3 tts.py all VOICE             # 33줄 전체 → narration/<seg>_<nn>.wav (48kHz 스테레오) + durations.json
"""
import json, os, sys, subprocess, time, urllib.request, urllib.error
from urllib.parse import urlparse

HERE = os.path.dirname(os.path.abspath(__file__))
NAR = os.path.join(HERE, "narration")
MODEL = os.environ.get("TTS_MODEL", "qwen3-tts-flash")

def env():
    v = {}
    for line in open(os.path.join(os.path.dirname(os.path.abspath(__file__)), "..", ".env"), encoding="utf-8"):
        line = line.strip()
        if "=" in line and not line.startswith("#"):
            k, x = line.split("=", 1); v[k.strip()] = x.strip().strip('"').strip("'")
    return v

E = env()
KEY = E.get("QWEN_API_KEY", "")
BASE = E.get("QWEN_BASE_URL", "")
u = urlparse(BASE)
ROOT = f"{u.scheme}://{u.netloc}"                       # 같은 호스트
NATIVE = ROOT + "/api/v1/services/aigc/multimodal-generation/generation"

def scrub(s):  # 오류 문자열에서 키·주소 제거
    s = str(s)
    for x in (KEY, BASE, ROOT, u.netloc):
        if x: s = s.replace(x, "[hidden]")
    return s[:300]

def req(url, body=None, method="POST", timeout=90):
    data = json.dumps(body).encode() if body is not None else None
    r = urllib.request.Request(url, data=data, method=method, headers={"Authorization": f"Bearer {KEY}", "Content-Type": "application/json"})
    with urllib.request.urlopen(r, timeout=timeout) as resp:
        return resp.status, resp.read()

def tts(text, voice, out_wav):
    body = {"model": MODEL, "input": {"text": text, "voice": voice, "language_type": "Korean"}}
    last = None
    for attempt in range(3):
        try:
            st, raw = req(NATIVE, body)
            d = json.loads(raw)
            url = (d.get("output") or {}).get("audio", {}).get("url")
            if not url: raise RuntimeError("audio url 없음: " + scrub(json.dumps(d, ensure_ascii=False)[:200]))
            tmp = out_wav + ".src"
            with urllib.request.urlopen(url, timeout=90) as a: open(tmp, "wb").write(a.read())
            # 48kHz 스테레오 wav로 통일
            subprocess.run(["ffmpeg", "-y", "-loglevel", "error", "-i", tmp, "-ar", "48000", "-ac", "2", "-c:a", "pcm_s16le", out_wav], check=True)
            os.remove(tmp)
            return True
        except urllib.error.HTTPError as e:
            last = f"HTTP {e.code}: {scrub(e.read().decode('utf-8', 'ignore'))}"
        except Exception as e:
            last = scrub(e)
        time.sleep(2 * (attempt + 1))
    print("  실패:", os.path.basename(out_wav), last)
    return False

def dur(path):
    o = subprocess.run(["ffprobe", "-v", "error", "-show_entries", "format=duration", "-of", "csv=p=0", path], capture_output=True, text=True)
    return round(float(o.stdout.strip()), 3)

def lines():
    return json.load(open(os.path.join(NAR, "lines.json"), encoding="utf-8"))

if __name__ == "__main__":
    cmd = sys.argv[1] if len(sys.argv) > 1 else "probe"
    if not KEY or not BASE: sys.exit("app/.env에 QWEN_API_KEY/QWEN_BASE_URL 없음")
    if cmd == "probe":
        try:
            st, raw = req(BASE.rstrip("/") + "/models", method="GET")
            ids = [m["id"] for m in json.loads(raw).get("data", [])]
            print("tts 계열 모델:", " ".join(i for i in ids if "tts" in i.lower()) or "(없음)")
        except Exception as e: print("models 실패:", scrub(e))
        ok = tts("안녕하세요.", sys.argv[2] if len(sys.argv) > 2 else "Cherry", os.path.join(NAR, "samples", "_probe.wav"))
        print("네이티브 TTS:", "성공" if ok else "실패")
    elif cmd == "samples":
        first = lines()[0]["text"]
        for v in sys.argv[2:]:
            p = os.path.join(NAR, "samples", f"sample_{v}.wav")
            print(v, "성공" if tts(first, v, p) else "실패", f"{dur(p) if os.path.exists(p) else 0}s")
    elif cmd == "all":
        voice = sys.argv[2]
        counts, durations, fails = {}, {}, []
        for L in lines():
            counts[L["seg"]] = counts.get(L["seg"], 0) + 1
            name = f"{L['seg']}_{counts[L['seg']]:02d}.wav"
            p = os.path.join(NAR, name)
            if tts(L["text"], voice, p): durations[name] = dur(p)
            else: fails.append(name)
        json.dump(durations, open(os.path.join(NAR, "durations.json"), "w"), ensure_ascii=False, indent=1)
        print(f"생성 {len(durations)} / 실패 {len(fails)} {fails} / 총 {round(sum(durations.values()), 1)}초")
