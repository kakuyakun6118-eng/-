#!/bin/bash
# 公開版を作り、ページと絵のファイルの対応表(files)を出す
set -e
cd /home/user/-/game
npm run build:publish >/dev/null 2>&1
S=${S:?公開用の作業フォルダを S に入れて呼ぶ}
python3 - "$S" <<'P'
import re,sys,os,json
S=sys.argv[1]
s=open('dist-publish/index.html',encoding='utf-8').read()
h=s.index('</head>'); s=re.sub(r'<meta\s[^>]*>','',s[:h])+s[h:]
s='<meta name="claude:viewport-fit-sides" content="cover">'+s
open(S+'/goko-ranka.html','w',encoding='utf-8').write(s)
os.system(f'rm -rf {S}/pub && mkdir -p {S}/pub/portraits && cp -r dist-publish/palace2d dist-publish/events dist-publish/treasures {S}/pub/')
# 埋め込んでいない肖像は、1つのまとめファイル portraits/pack.json にする(ファイルの数の上限のため)
import base64
pack={}
for f in sorted(os.listdir('dist-publish/portraits')):
    if f.rsplit('.',1)[-1] not in ('webp','png','jpg','jpeg') or re.match('[a-m]',f): continue  # a〜m はページに埋め込み済み
    mime={'webp':'image/webp','png':'image/png','jpg':'image/jpeg','jpeg':'image/jpeg'}[f.rsplit('.',1)[1]]
    pack[f]=f'data:{mime};base64,'+base64.b64encode(open('dist-publish/portraits/'+f,'rb').read()).decode()
json.dump(pack,open(S+'/pub/portraits/pack.json','w'),separators=(',',':'))
files={'portraits/pack.json':S+'/pub/portraits/pack.json'}
for d in ('palace2d','events','treasures'):
  for root,_,fs in os.walk(S+'/pub/'+d):
    for f in fs:
        if f.rsplit('.',1)[-1] in ('webp','png','jpg','jpeg'):
            full=os.path.join(root,f); files[os.path.relpath(full,S+'/pub')]=full
json.dump(files,open(S+'/pub/files.json','w'))
print(len(files),'files')
P
