"""Copy publicly readable Drive image links into the deployment artifact."""
import hashlib
import json
from pathlib import Path
import re
import urllib.parse
import urllib.request

ROOT=Path(__file__).resolve().parents[1]
MIME_EXTENSIONS={'image/png':'png','image/jpeg':'jpg','image/webp':'webp','image/gif':'gif','image/svg+xml':'svg','image/x-icon':'ico','image/vnd.microsoft.icon':'ico'}
MAX_BYTES=5*1024*1024

def drive_file(value):
    url=urllib.parse.urlsplit(value)
    if url.scheme!='https' or url.hostname not in ('drive.google.com','docs.google.com'):
        return None
    query=urllib.parse.parse_qs(url.query)
    path=re.search(r'/file/d/([\w-]+)',url.path)
    file_id=path.group(1) if path else query.get('id',[''])[0]
    if not re.fullmatch(r'[\w-]{10,}',file_id):
        return None
    return file_id,query.get('resourcekey',[''])[0]

def download_drive_image(source,slot):
    file_id,resourcekey=drive_file(source)
    query={'export':'download','id':file_id}
    if resourcekey:
        query['resourcekey']=resourcekey
    request=urllib.request.Request('https://drive.google.com/uc?'+urllib.parse.urlencode(query),headers={'User-Agent':'Junglemaker-Website/1.0'})
    with urllib.request.urlopen(request,timeout=30) as response:
        mime=response.headers.get('Content-Type','').split(';')[0].lower()
        if mime not in MIME_EXTENSIONS:
            raise ValueError(f'{slot}: Drive must return an image. Check public download access.')
        content=response.read(MAX_BYTES+1)
    if not content or len(content)>MAX_BYTES:
        raise ValueError(f'{slot}: use an image smaller than 5 MB.')
    extension=MIME_EXTENSIONS[mime]
    signature_ok=(extension=='png' and content.startswith(b'\x89PNG\r\n\x1a\n')) or (extension=='jpg' and content.startswith(b'\xff\xd8\xff')) or (extension=='gif' and content.startswith((b'GIF87a',b'GIF89a'))) or (extension=='webp' and content.startswith(b'RIFF') and content[8:12]==b'WEBP') or (extension=='ico' and content.startswith(b'\x00\x00\x01\x00')) or (extension=='svg' and b'<svg' in content[:4096].lower())
    if not signature_ok:
        raise ValueError(f'{slot}: the response does not match its image type.')
    digest=hashlib.sha256(content).hexdigest()[:12]
    relative=f'assets/managed/{slot}-{digest}.{extension}'
    destination=ROOT/relative
    destination.parent.mkdir(parents=True,exist_ok=True)
    destination.write_bytes(content)
    return {'source':source,'path':relative}

def main():
    config=json.loads((ROOT/'data/site-config.json').read_text())
    manifest={'version':1,'assets':{}}
    for slot in ('logo','favicon','homeHero','ctaBackground'):
        source=config.get('images',{}).get(slot,{}).get('url','')
        if drive_file(source):
            manifest['assets'][slot]=download_drive_image(source,slot)
    (ROOT/'data/asset-manifest.json').write_text(json.dumps(manifest,ensure_ascii=False,indent=2)+'\n',encoding='utf-8')
    print(f"Prepared {len(manifest['assets'])} Drive images. External image URLs remain external.")

if __name__=='__main__':
    main()
