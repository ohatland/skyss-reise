import json, math, collections
WORK=(60.283051, 5.242414)
HOME_ID='NSR:StopPlace:32541'
def dist(a,b):
    la1,lo1,la2,lo2=map(math.radians,(a[0],a[1],b[0],b[1]))
    x=(lo2-lo1)*math.cos((la1+la2)/2); y=la2-la1
    return 6371000*math.hypot(x,y)
def load():
    lines=json.load(open('lines.json'))
    stops={}
    pats=[]
    for l in lines:
        for p in l['journeyPatterns']:
            seq=[]
            for qy in p['quays']:
                sp=qy.get('stopPlace')
                if not sp or sp['latitude'] is None: continue
                stops[sp['id']]=(sp['name'],(sp['latitude'],sp['longitude']))
                if not seq or seq[-1]!=sp['id']: seq.append(sp['id'])
            if len(seq)>1: pats.append({'id':p['id'],'line':l['publicCode'],'lineId':l['id'],'mode':l['transportMode'],'dir':p['directionType'],'stops':seq})
    return stops,pats
if __name__=='__main__':
    stops,pats=load()
    print(len(stops),'stops',len(pats),'patterns')
    print('home',stops[HOME_ID], round(dist(stops[HOME_ID][1],WORK)/1000,1),'km to work')
    near=sorted((dist(c,WORK),n,i) for i,(n,c) in stops.items() if dist(c,WORK)<2000)
    for d,n,i in near: print(round(d),n,i)
    # distinct stop sequences per line
    per=collections.defaultdict(set)
    for p in pats: per[p['line']].add(tuple(p['stops']))
    for code in ['400','410','403','23E','23','24','50E','51','53','57','67','600','1']:
        print(code, 'patterns', sum(1 for p in pats if p['line']==code), 'distinct sequences', len(per[code]))
