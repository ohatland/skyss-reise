import json, time
from entur import q
from net import load
stops,pats=load()
def inbox(sid):
    la,lo=stops[sid][1]; return 60.22<=la<=60.48 and 5.05<=lo<=5.45
area=[p for p in pats if sum(1 for s in p['stops'] if inbox(s))>=2]
print(len(area),'patterns in area,', len({p['line'] for p in area}),'lines')
DATE='2026-11-30'
t=time.time()
first={}
wanted={p['id'] for p in area}
lineIds=sorted({p['lineId'] for p in area})
for i in range(0,len(lineIds),10):
    d=q('query($ids:[ID],$date:Date){ lines(ids:$ids){ journeyPatterns { id serviceJourneysForDate(date:$date) { id } } } }', {'ids':lineIds[i:i+10],'date':DATE})
    for l in d['lines']:
        for jp in l['journeyPatterns']:
            if jp['id'] in wanted:
                sj=jp['serviceJourneysForDate'] or []
                first[jp['id']]=(len(sj), sj[len(sj)//2]['id'] if sj else None)
print('journeys per pattern fetched', round(time.time()-t,1),'s; patterns running on date:', sum(1 for n,_ in first.values() if n))
times={}
todo=[(pid,sj) for pid,(n,sj) in first.items() if sj]
for i in range(0,len(todo),20):
    chunk=todo[i:i+20]
    query='{'+' '.join(f's{k}: serviceJourney(id: "{sj}") {{ passingTimes {{ quay {{ stopPlace {{ id }} }} arrival {{ time dayOffset }} departure {{ time dayOffset }} }} }}' for k,(pid,sj) in enumerate(chunk))+'}'
    d=q(query)
    for k,(pid,sj) in enumerate(chunk):
        pt=(d.get(f's{k}') or {}).get('passingTimes') or []
        def sec(x):
            h,m,s=map(int,x['time'].split(':')); return x.get('dayOffset',0)*86400+h*3600+m*60+s
        times[pid]=[(x['quay']['stopPlace']['id'] if x['quay'].get('stopPlace') else None, sec(x['arrival']), sec(x['departure'])) for x in pt]
json.dump({'count':{pid:n for pid,(n,_) in first.items()}, 'times':times}, open('times.json','w'))
print('done', len(times), round(time.time()-t,1),'s')
