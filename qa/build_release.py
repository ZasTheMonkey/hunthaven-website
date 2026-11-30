from pathlib import Path
import argparse,re,shutil,os
p=argparse.ArgumentParser();p.add_argument('--environment',choices=['production','sandbox'],default='production');p.add_argument('--output',default='dist');a=p.parse_args()
root=Path(__file__).resolve().parents[1];out=(root/a.output).resolve();assert out.is_relative_to(root) and out!=root
out.mkdir(exist_ok=True)
production='teohfzegpoxzimfsmviy';sandbox='kbkdfpmlyggfijkyjxoi'
key='sb_publishable_Q_jURQQCTqad2iY5KXXEew_-s70fPLm'
for f in root.iterdir():
 if f.is_file() and f.suffix in ['.html','.js','.css','.png','.ico','.xml','.txt'] and f.name not in ['supabase-schema.sql','server.js']:
  if f.suffix in ['.png','.ico']:shutil.copy2(f,out/f.name);continue
  text=f.read_text(encoding='utf-8')
  if a.environment=='sandbox':
   text=text.replace(production,sandbox).replace('https://leasewild.com','https://leasewild-sandbox.pages.dev')
   text=re.sub(r'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9\.[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+',key,text)
   if f.suffix=='.html':text=text.replace('<head>','<head><meta name="robots" content="noindex,nofollow">',1)
  else:
   assert sandbox not in text and 'leasewild-sandbox.pages.dev' not in text,f'Unexpected sandbox reference: {f.name}'
  (out/f.name).write_text(text,encoding='utf-8')
if (root/'_headers').exists():
 headers=(root/'_headers').read_text(encoding='utf-8')
 if a.environment=='sandbox':headers=headers.replace(production,sandbox).replace('https://leasewild.com','https://leasewild-sandbox.pages.dev')
 (out/'_headers').write_text(headers,encoding='utf-8')
if a.environment=='sandbox':(out/'robots.txt').write_text('User-agent: *\nDisallow: /\n')
print('Built',a.environment,'artifact:',len(list(out.iterdir())),'public files')
