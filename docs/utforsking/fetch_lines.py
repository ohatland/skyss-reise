import json, time
from entur import q
t=time.time()
lines=q('{ lines(authorities: ["SKY:Authority:SKY"]) { id publicCode transportMode } }')['lines']
print(len(lines), 'lines', round(time.time()-t,1),'s')
out=[]
ids=[l['id'] for l in lines]
for i in range(0,len(ids),25):
    d=q('query($ids:[ID]){ lines(ids:$ids){ id publicCode transportMode journeyPatterns { id directionType quays { id stopPlace { id name latitude longitude } } } } }', {'ids':ids[i:i+25]})
    out+=d['lines']
json.dump(out, open('lines.json','w'))
pats=sum(len(l['journeyPatterns']) for l in out)
print(len(out),'lines', pats,'patterns', round(time.time()-t,1),'s')
import collections
print(collections.Counter(l['transportMode'] for l in out))
