"""Linux only. Run after npm run build with a Playwright browser installed."""
import os, time, json, tempfile, subprocess, base64
from pathlib import Path

# Run the actual disposable dashboard worker, including all three exports.
driver = r"""
const {fork}=require("node:child_process"),http=require("node:http")
const limit=10,server=http.createServer((req,res)=>{
 if(req.url==='/robots.txt')return res.end('User-agent: *\\nAllow: /')
 if(req.url==='/sitemap.xml'){
  res.setHeader('Content-Type','application/xml')
  return res.end('<urlset>'+Array.from({length:limit},(_,i)=>'<url><loc>'+url+(i||'')+'</loc></url>').join('')+'</urlset>')
 }
 res.setHeader('Content-Type','text/html')
 res.end('<!doctype html><html lang="en"><title>QA</title><meta name="viewport" content="width=device-width"><main><h1>Launch</h1><input aria-label="test" value="canary_private_447"><script>console.error("canary_private_447")</script></main></html>')
})
let url
server.listen(0,'127.0.0.1',()=>{
 url='http://127.0.0.1:'+server.address().port+'/'
 const worker=fork('build/job.js',[],{execArgv:['--max-old-space-size=512']})
 worker.on('exit',code=>{server.close();process.exitCode=code??1})
 worker.send({root:process.env.OUT,fixture:true,input:{url,limit,id:'trial',images:process.env.SHOTS==='1',authorized:true}})
})
"""
def snapshot():
    rows={}
    for path in Path('/proc').glob('[0-9]*/stat'):
        try:
            name,fields=path.read_text().rsplit(')',1)
            f=fields.split()
            if f[0]!='Z':
                rows[int(path.parent.name)]=(int(f[1]),int(f[21])*os.sysconf('SC_PAGE_SIZE'),sum(map(int,f[11:15])),name.split('(',1)[1])
        except (OSError,ValueError,IndexError):
            continue
    return rows

def trial(images):
    with tempfile.TemporaryDirectory() as out:
        start=prev=time.monotonic()
        proc=subprocess.Popen(['node','-e',driver],env=dict(os.environ,OUT=out,SHOTS=str(images)),start_new_session=True)
        seen={proc.pid}
        peak=browser=cpu=ticks=0
        while proc.poll() is None:
            if time.monotonic()-start>240:
                os.killpg(proc.pid,9)
                proc.wait()
                raise TimeoutError('worker deadline')
            data=snapshot()
            for _ in range(8):
                seen.update(k for k,v in data.items() if v[0] in seen)
            observed=[v for k,v in data.items() if k in seen]
            peak=max(peak,sum(v[1] for v in observed))
            browser=max(browser,sum(v[1] for v in observed if 'chrom' in v[3].lower() or 'headless' in v[3].lower()))
            now=time.monotonic()
            if now-prev>=1:
                n=sum(v[2] for v in observed)
                cpu=max(cpu,100*(n-ticks)/os.sysconf('SC_CLK_TCK')/(now-prev))
                prev,ticks=now,n
            time.sleep(.12)
        elapsed=time.monotonic()-start
        time.sleep(1)
        left=len(seen.intersection(snapshot()))
        assert proc.returncode==0
        files=list(Path(out).iterdir())
        assert {f.suffix for f in files}=={'.pdf','.html','.meta','.json'}
        assert all(f.stat().st_size>0 and b'canary_private_447' not in f.read_bytes() for f in files)
        pages=json.loads((Path(out)/'trial.json').read_text())['pages']
        assert len(pages)==10 and all(p['report']['status']==200 for p in pages)
        shots=[base64.b64decode(v['image']) for p in pages for v in p['report']['views'] if v['image']]
        assert len(shots)==20*images
        print(json.dumps(dict(images=images,seconds=round(elapsed,2),peakMiB=round(peak/1048576,1),
            browserMiB=round(browser/1048576,1),cpuPct=round(cpu,1),left=left,
            pngBytes=sum(map(len,shots)),fileBytes=sum(f.stat().st_size for f in files))),flush=True)
        assert left==0 and browser>0
if __name__=='__main__':
    for mode in [0,1,1,0]:
        trial(mode)
