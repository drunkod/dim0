"""Loopback-only bridge for the fixed, authorized synthetic 1C fixture."""
import argparse, contextlib, hashlib, importlib.util, json, os, re, runpy, shutil, signal, stat, subprocess, sys, tempfile, time, uuid
from http.server import BaseHTTPRequestHandler, HTTPServer
from pathlib import Path
from urllib.parse import parse_qs, urlsplit

FILES = ('impact.json','impact-report.html','impact-details.json','bsl-analysis.json','bsl-analysis.html')
BSL = ('metadata_bsl_analysis.py','metadata_bsl_report.py','metadata_bsl_template.html')
PIN = '5c6578e4b753be9441619ea4b7baa28d34c9fffb'
ASSETS = {'/':'index.html','/index.html':'index.html','/app.js':'app.js','/variants.js':'variants.js','/style.css':'style.css'}

def child():
    # Invoked only inside the macOS sandbox with fixed scripts and input.
    bsl, work, mode, portable = (Path(arg) for arg in sys.argv[2:6])
    mode = str(mode)
    sys.path.insert(0,str(bsl))
    sys.path.insert(0,str(portable.parent))
    sys.argv = [str(portable), 'demo' if mode=='demo' else 'run', str(work)]
    try: runpy.run_path(str(portable),run_name='__main__')
    except SystemExit as exc:
        if exc.code not in (0,None): raise
    from metadata_bsl_analysis import main as lexical
    from metadata_bsl_report import main as render
    assert lexical(['--run',str(work),'--output',str(work/'bsl-analysis.json')]) == 0
    assert render(['--run',str(work),'--source',str(work/'bsl-analysis.json'),'--output',str(work/'bsl-analysis.html')]) == 0

def digest(data): return hashlib.sha256(data).hexdigest()

def serve(args):
    if sys.platform != 'darwin': raise SystemExit('Live bridge requires macOS and the approved local fixture.')
    fixture, runner, upstream = (Path(p).expanduser().resolve(strict=True) for p in (args.fixture,args.runner,args.upstream))
    root=Path(__file__).resolve().parent
    os.environ['DIM0_268_PORTABLE_ROOT']=str(fixture)
    os.environ['DIM0_268_PORTABLE_MANIFEST_SHA256']='48f6965db21f1dfe74e69ed3822fe5a590864ecab3970062ecb8409013303aad'
    spec=importlib.util.spec_from_file_location('dim0_pinned_fixture',runner)
    verifier=importlib.util.module_from_spec(spec); spec.loader.exec_module(verifier)
    verifier.validate_source(); verifier.validate_prepared()
    def git(*words): return subprocess.check_output(['/usr/bin/git','-C',str(upstream),*words],timeout=10)
    if git('rev-parse','HEAD').decode().strip()!=PIN: raise SystemExit('Unexpected upstream revision.')
    scripts = {name: git('show',f'{PIN}:scripts/{name}') for name in BSL}
    results = {}
    state=Path(args.state).expanduser().resolve(); state.mkdir(parents=True, mode=0o700,exist_ok=True)
    for mode in ('demo','prepared'):
        f=state/(mode+'.json')
        if f.is_file() and not f.is_symlink():
            obj=json.loads(f.read_text())
            if obj.get('mode')==mode and [x.get('name') for x in obj.get('files',[])]==list(FILES):
                results[mode]=obj

    def execute(mode):
        verifier.validate_source()
        if mode=='prepared': verifier.validate_prepared()
        rid=str(uuid.uuid4())
        with tempfile.TemporaryDirectory(prefix='vlad-ux-run-',dir=state) as d:
            base=Path(d); work=base/'input'; bsl=base/'scripts'; bsl.mkdir()
            for name,data in scripts.items(): (bsl/name).write_bytes(data)
            if mode=='prepared': shutil.copytree(fixture/'synthetic-prepared',work,copy_function=shutil.copy2)
            else: work.mkdir()
            worker=base/'worker.py'; worker.write_bytes(Path(__file__).read_bytes())
            # Reuse the qualified runner's closed sandbox; add only read access to these immutable local helpers.
            profile=base/'sandbox.sb'
            profile.write_text(verifier.profile(work)+'\n(allow file-read* (subpath '+json.dumps(str(bsl))+') (literal '+json.dumps(str(worker))+'))\n(allow file-read-data (literal '+json.dumps(str(base))+'))\n')
            env={'PATH':'/usr/bin:/bin','HOME':str(work),'TMPDIR':str(work),'LANG':'en_US.UTF-8','LC_ALL':'en_US.UTF-8','PYTHONUTF8':'1'}
            cmd=['/usr/bin/sandbox-exec','-f',str(profile),str(Path(sys.executable).resolve()),'-I','-B',str(worker),'--worker',str(bsl),str(work),mode,str(fixture/'source'/'portable.py')]
            p=subprocess.Popen(cmd,cwd=work,env=env,stdout=subprocess.PIPE,stderr=subprocess.PIPE,preexec_fn=verifier.limits,start_new_session=True)
            try: out,err=p.communicate(timeout=40)
            except subprocess.TimeoutExpired:
                os.killpg(p.pid,signal.SIGKILL);p.communicate();raise RuntimeError('Python timed out.')
            if p.returncode: raise RuntimeError(f'Python exit {p.returncode}: '+err.decode('utf-8','replace')[-600:])
            reports=[]
            for name in FILES:
                fd=os.open(work/name,os.O_RDONLY|os.O_NOFOLLOW)
                with os.fdopen(fd,'rb') as f:
                    if not stat.S_ISREG(os.fstat(f.fileno()).st_mode): raise ValueError('Not a regular report.')
                    data=f.read(1024*1024+1)
                if not 0<len(data)<=1024*1024: raise ValueError('Invalid report length.')
                reports.append({'name':name,'producer':'BSL' if name.startswith('bsl-') else 'Python','content':data.decode('utf-8'),'bytes':len(data),'sha256':digest(data)})
        result={'id':rid,'mode':mode,'createdAt':time.strftime('%Y-%m-%dT%H:%M:%SZ',time.gmtime()),'files':reports,'summary':'Данные синтетические. Анализ Python и BSL выполнен локально; код 1С не исполнялся.'}
        tmp=state/(rid+'.json'); tmp.write_text(json.dumps(result,ensure_ascii=False),encoding='utf-8'); os.chmod(tmp,0o600); tmp.replace(state/(mode+'.json'))
        results[mode]=result
        print('ANALYSIS_PASS',mode,rid,len(reports),flush=True)
        return result

    class Handler(BaseHTTPRequestHandler):
        def send(self,data,code=200,typ='application/json; charset=utf-8'):
            payload=data if isinstance(data,bytes) else json.dumps(data,ensure_ascii=False).encode()
            self.send_response(code);self.send_header('Content-Type',typ);self.send_header('Content-Length',str(len(payload)))
            self.send_header('Cache-Control','no-store');self.send_header('X-Content-Type-Options','nosniff')
            self.send_header('Content-Security-Policy',"default-src 'self'; style-src 'self' 'unsafe-inline'; object-src 'none'; base-uri 'none'; frame-ancestors 'none'");self.end_headers();self.wfile.write(payload)
        def allowed_host(self): return self.headers.get('Host') in (f'127.0.0.1:{args.port}',f'localhost:{args.port}')
        def do_GET(self):
            if not self.allowed_host(): return self.send({'error':'Invalid host'},403)
            u=urlsplit(self.path)
            if u.path=='/api/health': return self.send({'ready':True,'fixture':'approved-synthetic','upstream':PIN})
            if u.path=='/api/receipt':
                mode=parse_qs(u.query).get('mode',[''])[0]
                return self.send(results.get(mode))
            name=ASSETS.get(u.path)
            if not name: return self.send({'error':'Not found'},404)
            self.send((root/name).read_bytes(),typ={'html':'text/html','js':'text/javascript','css':'text/css'}[name.rsplit('.',1)[1]]+'; charset=utf-8')
        def do_POST(self):
            if not self.allowed_host() or self.headers.get('Origin') not in (f'http://127.0.0.1:{args.port}',f'http://localhost:{args.port}'):
                return self.send({'error':'Invalid origin'},403)
            if self.path!='/api/run': return self.send({'error':'Not found'},404)
            try:
                n=int(self.headers.get('Content-Length','0')); assert 0<n<=128
                body=json.loads(self.rfile.read(n)); assert set(body)=={'mode'} and body['mode'] in ('demo','prepared')
            except Exception: return self.send({'error':'Expected an approved synthetic mode.'},400)
            try: return self.send(execute(body['mode']))
            except Exception as e:
                print('ANALYSIS_FAILED',str(e),flush=True);return self.send({'error':'Python did not complete. Inspect the local bridge log.'},500)
    print(f'Vlad analyst UX: http://127.0.0.1:{args.port}/?live=1',flush=True)
    HTTPServer(('127.0.0.1',args.port),Handler).serve_forever()

if __name__=='__main__':
    if len(sys.argv)>1 and sys.argv[1]=='--worker': child()
    else:
        p=argparse.ArgumentParser()
        for name in ('fixture','runner','upstream','state'):p.add_argument('--'+name,required=True)
        p.add_argument('--port',type=int,default=61057)
        serve(p.parse_args())
