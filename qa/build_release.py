from pathlib import Path
import argparse,re,shutil,os,json
p=argparse.ArgumentParser();p.add_argument('--environment',choices=['production','sandbox'],default='production');p.add_argument('--output',default='dist');a=p.parse_args()
root=Path(__file__).resolve().parents[1];out=(root/a.output).resolve();assert out in {(root/'dist').resolve(),(root/'dist-sandbox').resolve()}
out.mkdir(exist_ok=True)
public_files=json.loads((root/'qa/public-files.json').read_text(encoding='utf-8'))
assert all((root/name).is_file() and '/' not in name and '\\' not in name for name in public_files)
for previous in out.iterdir():
 assert previous.is_file(), 'Unexpected directory in generated artifact'
 if previous.name not in public_files+['_headers']:previous.unlink()
production='teohfzegpoxzimfsmviy';sandbox='kbkdfpmlyggfijkyjxoi'
key='sb_publishable_Q_jURQQCTqad2iY5KXXEew_-s70fPLm'
for f in root.iterdir():
 if f.name in public_files:
  if f.suffix in ['.png','.ico','.jpg','.jpeg','.webp']:shutil.copy2(f,out/f.name);continue
  text=f.read_text(encoding='utf-8')
  if a.environment=='sandbox':
   text=text.replace(production,sandbox).replace('https://leasewild.com','https://leasewild-sandbox.pages.dev')
   text=re.sub(r'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9\.[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+',key,text)
   if f.suffix=='.html':
    text=re.sub(r'<meta\b[^>]*\bname\s*=\s*["\']robots["\'][^>]*>','',text,flags=re.I)
    text=re.sub(r'<head\b[^>]*>',lambda m:m.group(0)+'<meta name="robots" content="noindex,nofollow">',text,count=1,flags=re.I)
  else:
   assert sandbox not in text and 'leasewild-sandbox.pages.dev' not in text,f'Unexpected sandbox reference: {f.name}'
  (out/f.name).write_text(text,encoding='utf-8')
if (root/'_headers').exists():
 headers=(root/'_headers').read_text(encoding='utf-8')
 if a.environment=='sandbox':headers=headers.replace(production,sandbox).replace('https://leasewild.com','https://leasewild-sandbox.pages.dev')
 (out/'_headers').write_text(headers,encoding='utf-8')
if a.environment=='sandbox':(out/'robots.txt').write_text('User-agent: *\nDisallow: /\n')
print('Built',a.environment,'artifact:',len(list(out.iterdir())),'public files')
