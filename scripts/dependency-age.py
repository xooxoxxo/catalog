"""Check changed, locked registry versions against the five-day policy."""
import concurrent.futures
import datetime as dt
import json
import pathlib
import subprocess
import sys
import tomllib
import urllib.parse

base = sys.argv[1]
cutoff = dt.datetime.now(dt.timezone.utc) - dt.timedelta(days=5)
changes = set()
def packages(name, data):
    if name.endswith('.lock'):
        return {('cargo',p['name'],p['version']) for p in tomllib.loads(data)['package'] if 'source' in p}
    return {('npm',p.get('name',path.split('node_modules/')[-1]),p['version'])
            for path,p in json.loads(data)['packages'].items() if path and 'version' in p and not p.get('link')}

for filename in ('package-lock.json','site/package-lock.json','src-tauri/Cargo.lock'):
    old = subprocess.check_output(['git','show',base+':'+filename], text=True)
    changes |= packages(filename, pathlib.Path(filename).read_text()) - packages(filename,old)

def check(entry):
    source, name, version = entry
    encoded = urllib.parse.quote(name, safe='@')
    if source=='npm':
        url = 'https://registry.npmjs.org/'+encoded
    else:
        prefix = str(len(name)) if len(name)<=2 else '3/'+name[0] if len(name)==3 else name[:2]+'/'+name[2:4]
        url = 'https://index.crates.io/'+prefix+'/'+encoded
    try:
        raw = subprocess.check_output(['curl','-fsS','--max-time','30','--retry','2',url])
        if source=='npm':
            published = json.loads(raw)['time'][version]
        else:
            published = next(p['pubtime'] for p in map(json.loads,raw.splitlines()) if p['vers']==version)
        when = dt.datetime.fromisoformat(published.replace('Z','+00:00'))
        print(source,name,version,published,'OK' if when<=cutoff else 'HOLD',flush=True)
        return when<=cutoff
    except Exception as error:
        print('UNVERIFIED',source,name,version,type(error).__name__,flush=True)
        return False

with concurrent.futures.ThreadPoolExecutor(max_workers=5) as pool:
    results = list(pool.map(check,sorted(changes)))
print(sum(results),'of',len(results),'versions verified')
sys.exit(0 if all(results) else 1)
