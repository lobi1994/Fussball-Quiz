import urllib.request, urllib.error, os
seasons=[f"{y}-{str(y+1)[2:]}" for y in range(2010,2026)]
for lg in ["de.1","en.1","es.1","it.1","fr.1"]:
    ok=[];bad=[]
    for s in seasons:
        u=f"https://raw.githubusercontent.com/openfootball/football.json/master/{s}/{lg}.json"
        try:
            d=urllib.request.urlopen(u,timeout=30).read()
            open(f"raw/{lg}-{s}.json","wb").write(d); ok.append(s)
        except urllib.error.HTTPError as e: bad.append((s,e.code))
        except Exception as e: bad.append((s,str(e)[:40]))
    print(lg,len(ok),"ok; fehlt:",bad)
