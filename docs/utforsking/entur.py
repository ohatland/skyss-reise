import json, urllib.request, time
URL='https://api.entur.io/journey-planner/v3/graphql'
def q(query, variables=None, tries=3):
    body=json.dumps({'query':query,'variables':variables or {}}).encode()
    for i in range(tries):
        try:
            r=urllib.request.Request(URL, body, {'Content-Type':'application/json','ET-Client-Name':'privat-reiseapp-utforsking'})
            d=json.load(urllib.request.urlopen(r, timeout=90))
            if d.get('errors'): raise RuntimeError(str(d['errors'])[:300])
            return d['data']
        except Exception as e:
            if i==tries-1: raise
            time.sleep(2)
