from pathlib import Path
import sys, hashlib, os
donor=Path(sys.argv[1]).resolve(); candidate=Path(sys.argv[2]).resolve()
for f in ['pnpm-lock.yaml','package.json','pnpm-workspace.yaml','apps/server/package.json','apps/web/package.json','packages/jazz-schema/package.json','packages/account-domain/package.json']:
 assert hashlib.sha256((donor/f).read_bytes()).digest()==hashlib.sha256((candidate/f).read_bytes()).digest(),f
def rebind(src,dst):
 dst.mkdir(parents=True,exist_ok=False)
 for entry in src.iterdir():
  if entry.name in ['.cache','.vite','.vite-temp']: continue
  new=dst/entry.name
  real=entry.resolve(strict=True)
  if entry.is_symlink():
   if real.is_relative_to(donor/'packages'):
    target=candidate/real.relative_to(donor)
    assert target.exists(),target
   elif real.is_relative_to(donor/'node_modules'):
    target=real
   else:
    raise RuntimeError('Unexpected donor link '+str(real))
   new.symlink_to(target,target_is_directory=target.is_dir())
  elif entry.name == '.bin':
   new.symlink_to(real,target_is_directory=True)
  elif entry.name.startswith('@') and entry.is_dir():
   rebind(entry,new)
  elif entry.name in ['.modules.yaml','.pnpm-workspace-state-v1.json','.pnpm']:
   new.symlink_to(real,target_is_directory=real.is_dir())
  elif entry.name.startswith('.'):
   continue
  else:
   raise RuntimeError('Unexpected dependency entry '+str(entry))
for f in ['','apps/server','apps/web','packages/jazz-schema','packages/account-domain']:
 source=donor/f/'node_modules'
 if source.exists(): rebind(source,candidate/f/'node_modules')
for app,dep in [('apps/server','jazz-schema'),('apps/server','account-domain'),('apps/web','jazz-schema')]:
 actual=(candidate/app/'node_modules/@patchboard'/dep).resolve(strict=True)
 assert actual==candidate/'packages'/dep,actual
 print('WORKSPACE_LOCAL',app,dep,str(actual))
print('LOCK_MATCH',hashlib.sha256((candidate/'pnpm-lock.yaml').read_bytes()).hexdigest())
