import os, json, subprocess, numpy as np, concurrent.futures as cf
src=open('tts.py',encoding='utf-8').read(); cut=src.index('if __name__')
ns={'__name__':'ttsmod','__file__':os.path.abspath('tts.py')}; exec(compile(src[:cut],'tts.py','exec'),ns)
D='narration3'; os.makedirs(D+'/takes',exist_ok=True)
L=json.load(open('narration2/lines.json'))
L+= [{'id':'t1','sub':'일반 RAG는 비슷한 문단 몇 개를 붙여, 판단을 LLM에 맡깁니다.','say':'일반 래그는 비슷한 문단 몇 개를 붙여, 판단을 엘엘엠에 맡깁니다.'},
     {'id':'t2','sub':'엑셀 대장과 규칙만 쓰면, 공문과 전화 확인을 못 봐서 정상 송금도 막습니다.','say':None},
     {'id':'t3','sub':'송금지기는 송장을 사실 여섯 개로 쪼개, 사실마다 AutoRAG로 회사 기록 전체를 찾습니다.','say':'송금지기는 송장을 사실 여섯 개로 쪼개, 사실마다 오토랙으로 회사 기록 전체를 찾습니다.'},
     {'id':'t4','sub':'등급은 규칙이 정하고, 근거 문장은 모두 원문과 대조합니다.','say':None}]
def pcm(f):
    r=subprocess.run(['ffmpeg','-v','error','-i',f,'-ac','1','-ar','16000','-f','s16le','-'],capture_output=True).stdout
    return np.frombuffer(r,np.int16).astype(float)
def f0(x):
    out=[]
    for i in range(0,len(x)-640,160):
        w=x[i:i+640]
        if np.sqrt((w**2).mean())<600: out.append(np.nan); continue
        w=w-w.mean(); c=np.correlate(w,w,'full')[639:]; lo,hi=16000//320,16000//65
        k=lo+np.argmax(c[lo:hi]); out.append(16000/k if c[k]>0.35*c[0] else np.nan)
    return np.array(out)
def rise(f):
    p=f0(pcm(f)); v=np.where(~np.isnan(p))[0]
    if len(v)<40: return 9
    tail=np.nanmedian(p[v[-15:]]); before=np.nanmedian(p[v[-60:-15]])
    return tail/before
def take(args):
    x,k=args; p=f'{D}/takes/{x["id"]}_{k}.wav'
    ok=ns['tts'](x.get('say') or x['sub'],'Roy',p)
    return (x['id'],k,p,rise(p) if ok else 9)
jobs=[(x,k) for x in L for k in range(4)]
with cf.ThreadPoolExecutor(6) as ex: res=list(ex.map(take,jobs))
out=[]
for x in L:
    r=sorted([t for t in res if t[0]==x['id']],key=lambda t:t[3]); best=r[0]
    subprocess.run(['cp',best[2],f'{D}/{x["id"]}.wav'])
    d=ns['dur'](f'{D}/{x["id"]}.wav'); out.append({'id':x['id'],'sub':x['sub'],'say':x.get('say') or x['sub'],'dur':d,'rise':round(best[3],3),'all':[round(t[3],3) for t in r]})
    print(x['id'],'best',round(best[3],3),'takes',[round(t[3],3) for t in r])
json.dump(out,open(f'{D}/lines.json','w'),ensure_ascii=False,indent=1)
