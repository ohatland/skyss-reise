import json, time, gzip
from entur import q
from search import byline, P
s={tuple(k.split('|')):v for k,v in json.load(open('seqs.json')).items()}
best=min(s.values())
lines={l for k,v in s.items() if v<=best*2.25 for l in k}
from net import load
stops,pats=load()
lineIds=sorted({p['lineId'] for p in pats if p['line'] in lines})
print(len(lines),'lines',len(lineIds),'line ids')
DATE='2026-11-30'
t=time.time(); raw=0
journeys=[]
for i in range(0,len(lineIds),4):
    d=q('query($ids:[ID],$date:Date){ lines(ids:$ids){ publicCode journeyPatterns { serviceJourneysForDate(date:$date) { id passingTimes { quay { stopPlace { id } } arrival { time dayOffset } departure { time dayOffset } } } } } }', {'ids':lineIds[i:i+4],'date':DATE})
    raw+=len(json.dumps(d))
    for l in d['lines']:
        for jp in l['journeyPatterns']:
            for sj in jp['serviceJourneysForDate'] or []:
                def sec(x):
                    h,m,sx=map(int,x['time'].split(':')); return x.get('dayOffset',0)*86400+h*3600+m*60+sx
                journeys.append([l['publicCode'], sj['id'], [[x['quay']['stopPlace']['id'], sec(x['arrival']), sec(x['departure'])] for x in sj['passingTimes'] if x['quay'].get('stopPlace')]])
print('fetched in', round(time.time()-t,1),'s; raw response', round(raw/1e6,1),'MB;', len(journeys),'journeys,', sum(len(j[2]) for j in journeys),'stop times')
# compact: stop index table, journeys as flat arrays
ids=sorted({s for j in journeys for s,_,_ in j[2]})
idx={s:i for i,s in enumerate(ids)}
compact={'stops':ids,'journeys':[[j[0],j[1],[v for s,a,dp in j[2] for v in (idx[s],a,dp)]] for j in journeys]}
b=json.dumps(compact,separators=(',',':')).encode()
open('day.json','wb').write(b)
print('compact JSON', round(len(b)/1e6,2),'MB; gzipped', round(len(gzip.compress(b))/1e6,2),'MB;', len(ids),'stops')
