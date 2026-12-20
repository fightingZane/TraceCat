"""Local board library, content packaging, and safe offline HTML export."""
import base64
import gzip
import hashlib
import json
import os
from pathlib import Path
import re
import sys
from PIL import Image
from walk import build_walk
from demo import META, example
from sheet_regions import build_regions

BASE=Path(getattr(sys, "_MEIPASS", Path(__file__).resolve().parent))
ASSETS=BASE/"assets"
HOME=Path(os.environ.get("PCB_LEARN_OPEN_HOME", Path(os.environ.get("LOCALAPPDATA",Path.home()))/"PCB-Learn-Open"))
USER=HOME/"projects"
SCHEMA=4


def dumps(data):
    return json.dumps(data,ensure_ascii=False,allow_nan=False,separators=(',',':'))


def pictures(d, base):
    final={}
    for page,name in d.get('images',{}).items():
        file=(base/name).resolve()
        if not file.is_relative_to(base.resolve()) or not file.is_file():
            continue
        with Image.open(file) as img:
            w,h=img.size
            if img.format not in ('PNG','WEBP','JPEG') or w*h>28_000_000:continue
            mime=img.format.lower()
        src='data:image/'+mime+';base64,'+base64.b64encode(file.read_bytes()).decode('ascii')
        final[page]=[len(final),w,h,src]
    d['images']=final


def packet(d,study,lesson,folder,key,group,title,curated=False):
    pictures(d,folder)
    d.setdefault('mode','board' if d.get('pcb') else 'schematic')
    d['study']=study
    d['explain']={k:lesson.get(k,study.get(k,{})) for k in ['parts','nets']}
    d['lesson']={k:lesson.get(k,[])for k in ['ports','chapters','warnings','sources']}
    d['align']=lesson.get('align',d.get('align',{}))
    d['lesson']['ports']=lesson.get('ports') or study.get('ports',[])
    d['meta']=dict(id=key,group=group,title=title,curated=curated,source=d.get('source',''),count=len(d['parts']),mode=d['mode'])
    return d


def put(folder,key,d):
    b=gzip.compress(dumps(d).encode('utf8'),compresslevel=5,mtime=0)
    (folder/(key+'.json.gz')).write_bytes(b)
    return d['meta']


def entries():
    items=[dict(META)]
    if USER.is_dir():
        for f in sorted(USER.glob('*/catalog.json'),key=lambda p:p.stat().st_mtime,reverse=True):
            if not re.fullmatch('[a-f0-9]{24}',f.parent.name):continue
            try:
                items.extend(json.loads(f.read_text('utf8'))['items'])
            except (OSError,ValueError,KeyError):
                continue
    return items


def lookup(key):
    if not re.fullmatch(r'[a-z0-9_-]{1,52}',key):raise KeyError(key)
    if key==META["id"]:return dict(example())
    if not re.fullmatch(r"[a-f0-9]{24}_[1-9][0-9]*",key):raise KeyError(key)
    folder=USER/key.split('_')[0]
    path=folder/(key+'.json.gz')
    if not path.is_file():raise KeyError(key)
    data=json.loads(gzip.decompress(path.read_bytes()))
    return data


def import_file(name,content):
    import tempfile
    from importer import parse
    from analyze import analyze
    suffix=Path(name).suffix.lower()
    if suffix not in ('.epro2','.epro'):raise ValueError('请选择嘉立创专业版 .epro 或 .epro2 文件。')
    if not content:raise ValueError('文件为空。请选择原始工程文件。')
    token=hashlib.sha256(content).hexdigest()
    ident=token[:24]
    dest=USER/ident
    if (dest/'catalog.json').is_file():
        saved=json.loads((dest/'catalog.json').read_text('utf8'))
        if saved.get('version',0)>=SCHEMA:
            return dict(items=saved['items'],status='cached')
    USER.mkdir(exist_ok=True,parents=True)
    with tempfile.TemporaryDirectory(dir=HOME) as cache:
        temp=Path(cache)
        file=temp/('upload'+suffix)
        file.write_bytes(content)
        views=parse(file,temp/'images')
        if not views:raise ValueError('没找到可分析的原理图或 PCB。')
        result=temp/'ready'
        result.mkdir()
        items=[]
        budget=0
        for i,d in enumerate(views):
            key=f'{ident}_{i+1}'
            d['source']=name
            d['redrawn']=True
            study=analyze(d)
            title=d['board']
            group=re.sub(r'(?i)^ProPrj_|[_.-]\d{4}-\d\d-\d+(\.epro2?)?$|\.epro2?$','',name) or name
            if not title or re.fullmatch('(?i:Board|PCB|Schematic)[ _0-9]*',title):title=group+' · '+(d['pcb'] or title or str(i+1))
            if len(views)>1 and d.get('pcb') and d['pcb'] not in title:title+=' · '+d['pcb']
            obj=packet(d,study,{},temp/'images',key,group,title)
            budget+=len(dumps(obj))
            if budget>160_000_000:raise ValueError('预览数据较大，请拆分工程后再导入。')
            items.append(put(result,key,obj))
        (result/'catalog.json').write_text(dumps(dict(items=items,version=SCHEMA)),'utf8')
        if dest.exists():
            # Refresh a previously imported board only after the new extraction succeeds.
            for path in result.glob('*.json.gz'):path.replace(dest/path.name)
            (result/'catalog.json').replace(dest/'catalog.json')
        else:result.rename(dest)
    return dict(items=items,status='new')


def embed_brand(template):
    """Embed the icon and wordmark in both the reader and standalone HTML."""
    icon = 'data:image/png;base64,' + base64.b64encode((ASSETS / 'icon.png').read_bytes()).decode('ascii')
    wordmark = (ASSETS / 'tracecat.svg').read_text('utf8')
    return template.replace('APP_ICON_URL', icon).replace('<!-- APP_WORDMARK -->', wordmark)


def webpage(key,offline=False,standalone=False):
    data=lookup(key)
    menu=[data['meta']] if offline else entries()
    data['regions']=build_regions(data)
    data.pop('sheetHints',None)
    data.pop('regionNotes',None)
    data.update(catalog=menu,offline=offline,walk=build_walk(data))
    payload=dumps(data).replace('<',r'\u003c').replace('>',r'\u003e').replace('&',r'\u0026')
    def asset(n):return (ASSETS/n).read_text('utf8')
    styles=['app.css','atlas.css','trip.css','schematic.css','pair.css','walk.css','motion.css','titlebar.css','shell.css','query.css','workspace.css','guide.css']
    scripts=['viewer.js','systems.js','atlas.js','trip.js','query.js','app.js','schematic.js','walk.js','pair.js','motion.js','titlebar.js','workspace.js','guide.js']
    css='\n'.join(asset(n) for n in styles)
    code='\n'.join(asset(n) for n in scripts)
    code+='\ntopView();if(location.hash)route();else render();'
    tpl=embed_brand(asset('app.html')).replace('/* THEME */',css).replace('/* CODE */',code)
    return tpl.replace('<!-- DATA -->',payload).encode('utf8')
