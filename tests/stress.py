"""Linux-only opt-in measurement. Run from the repository root."""
import subprocess,os,time,resource,json,sys
def snapshot():
    result={}
    for pid in os.listdir('/proc'):
        if not pid.isdigit():continue
        try:
            with open('/proc/'+pid+'/stat') as f:
                stats=f.read().rsplit(')',1)[1].split()
            if stats[0]=='Z':continue
            result[int(pid)]=(int(stats[1]),int(stats[21])*os.sysconf('SC_PAGE_SIZE'),sum(map(int,stats[11:15])))
        except (OSError,ValueError,IndexError):pass
    return result
for pages in list(map(int,sys.argv[1:])) or [10,50,100,200]:
    before=snapshot()
    start=time.monotonic()
    p=subprocess.Popen(['node','tests/measure.mjs','crawl',str(pages)],stdout=subprocess.PIPE)
    tree={p.pid}
    peak=cpu=0
    previous=0
    while p.poll() is None:
        data=snapshot()
        for i in range(8):tree.update(k for k,v in data.items() if v[0] in tree)
        peak=max(peak,sum(v[1] for k,v in data.items() if k in tree))
        ticks=sum(v[2] for k,v in data.items() if k in tree)
        now=time.monotonic()
        if now-start>=1:
            cpu=max(cpu,(ticks-previous)*100/(os.sysconf('SC_CLK_TCK')*(now-start)))
            previous=ticks
            start=now
        time.sleep(.12)
    time.sleep(.7)
    print(json.dumps(dict(requested=pages,exit=p.returncode,peakRSSMiB=round(peak/1048576,1),peakCpuPct1s=round(cpu,1),remaining=len((tree-set(before))&set(snapshot())),result=p.stdout.read().decode().strip())),flush=True)
