import json, heapq, collections, sys, time
from net import load, dist, WORK, HOME_ID
stops,pats=load()
T=json.load(open('times.json'))
P=[]
for p in pats:
    tt=T['times'].get(p['id'])
    if not tt: continue
    seq=[(s,a,d) for s,a,d in tt if s]
    # collapse consecutive same stop place
    out=[]
    for s,a,d in seq:
        if out and out[-1][0]==s: out[-1]=(s,out[-1][1],d)
        else: out.append((s,a,d))
    if len(out)>1: P.append({'line':p['line'],'mode':p['mode'],'n':T['count'][p['id']],'seq':out})
used={s for p in P for s,_,_ in p['seq']}
coords={s:stops[s][1] for s in used}
WALK_M=300; XFER=60
def walk_s(m): return m*1.3/1.25
# walk neighbours via grid
grid=collections.defaultdict(list)
for s,c in coords.items(): grid[(int(c[0]*200),int(c[1]*100))].append(s)
nb=collections.defaultdict(list)
for s,c in coords.items():
    gx,gy=int(c[0]*200),int(c[1]*100)
    for dx in (-1,0,1):
        for dy in (-1,0,1):
            for o in grid[(gx+dx,gy+dy)]:
                if o!=s:
                    m=dist(c,coords[o])
                    if m<=WALK_M: nb[s].append((o,walk_s(m)))
target={s:walk_s(dist(c,WORK)) for s,c in coords.items() if dist(c,WORK)<=2000}
byline=collections.defaultdict(list)
for p in P: byline[p['line']].append(p)
linesAt=collections.defaultdict(set)
for p in P:
    for s,_,_ in p['seq'][:-1]: linesAt[s].add(p['line'])
# reverse lower bound to work
radj=collections.defaultdict(list)
for p in P:
    q=p['seq']
    for i in range(len(q)-1):
        radj[q[i+1][0]].append((q[i][0], max(0,q[i+1][1]-q[i][2])))
for s,l in nb.items():
    for o,w in l: radj[o].append((s,w))
lb={}
h=[(w,s) for s,w in target.items()]; heapq.heapify(h)
while h:
    d,s=heapq.heappop(h)
    if s in lb: continue
    lb[s]=d
    for o,w in radj[s]:
        if o not in lb: heapq.heappush(h,(d+w,o))
print('stops',len(coords),'patterns',len(P),'lines',len(byline),'targets',len(target))
print('lower bound home->work (no waiting, any number of vehicles): %.0f min'%(lb[HOME_ID]/60))

def ride(reach, line, limit):
    # reach: stop->time arrived (ready to board after XFER). returns stop->time after riding `line`
    out={}
    for p in byline[line]:
        best=None
        for s,a,d in p['seq']:
            if best is not None:
                t=best+a
                if t+lb.get(s,1e9)<=limit and t<out.get(s,1e9): out[s]=t
            r=reach.get(s)
            if r is not None:
                b=r-d
                if best is None or b<best: best=b
    return out
def ready(arr, first=False):
    # after alighting: can board at same stop after XFER, or walk to neighbours
    out={}
    for s,t in arr.items():
        t0=t if first else t+XFER
        if t0<out.get(s,1e9): out[s]=t0
        for o,w in nb[s]:
            if t+w+ (0 if first else XFER) < out.get(o,1e9): out[o]=t+w+(0 if first else XFER)
    return out
def enumerate_seqs(K, limit, minDep=0):
    found={}
    def dfs(prefix, arr):
        fin=min((t+target[s] for s,t in arr.items() if s in target), default=None)
        if prefix and fin is not None and fin<=limit:
            found[tuple(prefix)]=min(found.get(tuple(prefix),1e9),fin)
        if len(prefix)==K: return
        rd=ready(arr, first=not prefix)
        cand=set()
        for s in rd: cand|=linesAt[s]
        for line in cand:
            if prefix and line==prefix[-1]: continue
            if minDep and max(p['n'] for p in byline[line])<minDep: continue
            nxt=ride(rd,line,limit)
            if nxt: dfs(prefix+[line], nxt)
    dfs([], {HOME_ID:0})
    return found
if __name__=='__main__':
    base=enumerate_seqs(4, 1e9 if False else lb[HOME_ID]*3)
    best=min(base.values())
    print('fastest sequence, no waiting: %.0f min'%(best/60), min(base,key=base.get))
    json.dump({'|'.join(k):v for k,v in base.items()}, open('seqs.json','w'))
    for K in (2,3,4):
        for f in (1.2,1.35,1.5,2.0):
            n=sum(1 for k,v in base.items() if len(k)<=K and v<=best*f)
            n10=sum(1 for k,v in base.items() if len(k)<=K and v<=best*f and all(max(p['n'] for p in byline[l])>=10 for l in k))
            print(f'max {K} vehicles, within {f:.2f}x fastest ({best*f/60:.0f} min): {n} sequences; {n10} where every line runs 10+ times a day')
