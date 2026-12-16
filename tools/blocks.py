"""Saves the last 1,001 Bitcoin blocks from blockstream.info: python3 tools/blocks.py blocks.json"""
import json,time,subprocess,sys
def get(u):
    for k in range(5):
        r=subprocess.run(['curl','-s','-m','15',u],capture_output=True,text=True)
        try: return json.loads(r.stdout)
        except Exception: print('retry',k,r.stdout[:60],flush=True); time.sleep(4*(k+1))
    sys.exit('failed '+u)
out={};h=None;t=time.time()
while len(out)<1001:
    for b in get('https://blockstream.info/api/blocks'+(f'/{h}' if h else '')): out[b['height']]=dict(height=b['height'],hash=b['id'],time=b['timestamp'],weight=b['weight'],size=b['size'],tx=b['tx_count'])
    h=min(out)-1; time.sleep(.6)
L=[out[k] for k in sorted(out)][-1001:]; json.dump(L,open(sys.argv[1],'w'))
import statistics as s
print(len(L),L[0]['height'],L[-1]['height'],round(time.time()-t),'s')
for n,v in [('weight',[b['weight'] for b in L]),('tx',[b['tx'] for b in L]),('gap s',[b['time']-a['time'] for a,b in zip(L,L[1:])])]:
    q=s.quantiles(v,n=20);print(n,'min',min(v),'p5',q[0],'p25',q[4],'med',q[9],'p75',q[14],'p95',q[18],'max',max(v))
print('empty',sum(b['tx']==1 for b in L),'under half full',sum(b['weight']<2e6 for b in L))
