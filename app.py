"""Desktop launcher and loopback-only local study application."""
import argparse
import gzip
import json
import os
from pathlib import Path
from http.server import BaseHTTPRequestHandler,ThreadingHTTPServer
from urllib.parse import urlsplit,parse_qs,unquote,quote
import socket
import threading
import time
import sys
from desktop import open_app, open_secondary, open_browser
import traceback
from library import HOME,entries,webpage,import_file,dumps
VERSION=9
MAX_SIZE=64*1024**2
gate=threading.Lock()


class BoardServer(ThreadingHTTPServer):
    window_icons=None
    # On Windows SO_REUSEADDR can put two listeners on the same port.
    allow_reuse_address=False
    allow_reuse_port=False

    def server_bind(self):
        if hasattr(socket,'SO_EXCLUSIVEADDRUSE'):
            self.socket.setsockopt(socket.SOL_SOCKET,socket.SO_EXCLUSIVEADDRUSE,1)
        super().server_bind()


class LocalHandler(BaseHTTPRequestHandler):
    def log_message(self, *args):pass

    def send_data(self,content,status=200,mime='application/json; charset=utf-8',filename=None):
        if not isinstance(content,bytes):content=dumps(content).encode('utf8')
        self.send_response(status)
        self.send_header('Content-Type',mime)
        self.send_header('Cache-Control','no-store')
        self.send_header('X-Content-Type-Options','nosniff')
        self.send_header('Referrer-Policy','no-referrer')
        self.send_header('Content-Security-Policy',"default-src 'none'; img-src data:; style-src 'unsafe-inline'; script-src 'unsafe-inline'; connect-src 'self'; frame-ancestors 'none'; base-uri 'none'; form-action 'none'")
        if filename:self.send_header('Content-Disposition',"attachment; filename*=UTF-8''"+quote(filename))
        # Inline previews are already compressed. On loopback a second gzip pass
        # delays the first paint more than transferring the original bytes.
        if not mime.startswith('text/html') and len(content)>10000 and 'gzip' in self.headers.get('Accept-Encoding',''):
            content=gzip.compress(content,compresslevel=3)
            self.send_header('Content-Encoding','gzip')
        self.send_header('Content-Length',str(len(content)))
        self.end_headers()
        try:self.wfile.write(content)
        except OSError:pass

    def allowed(self):
        netloc='127.0.0.1:'+str(self.server.server_port)
        if self.headers.get('Host')!=netloc:return False
        if self.headers.get('Origin','http://'+netloc)!='http://'+netloc:return False
        return self.headers.get('Sec-Fetch-Site','none') in ('none','same-origin')

    def do_GET(self):
        if not self.allowed():return self.send_data({},403)
        self.server.active=time.monotonic()
        url=urlsplit(self.path)
        if url.path=='/ping':return self.send_data({'app':'PCB-Learn-Open','version':VERSION})
        if url.path=='/favicon.ico':
            from library import ASSETS
            return self.send_data((ASSETS/'icon.png').read_bytes(),200,'image/png')
        if url.path not in ['/','/export']:return self.send_data({},404)
        q=parse_qs(url.query)
        key=q.get('b',['demo'])[0]
        export=url.path=='/export'
        try:
            body=webpage(key,export,standalone=export)
            if not export and self.server.window_icons:
                self.server.window_icons.page_loaded()
            return self.send_data(body,200,'text/html; charset=utf-8',('PCB Learn_'+key+'.html') if export else None)
        except KeyError:
            return self.send_data({'error':'未找到这份板图。请回到应用首页。'},404)

    def do_POST(self):
        if not self.allowed() or self.headers.get('X-PCB-Learn')!='1':return self.send_data({},403)
        if self.path!='/import':return self.send_data({},404)
        if not gate.acquire(blocking=False):return self.send_data({'error':'有一份工程正在处理，请稍后再试。'},409)
        try:
            self.server.active=time.monotonic()
            size=int(self.headers.get('Content-Length','0'))
            if size<1 or size>MAX_SIZE:return self.send_data({'error':'请选择非空且不超过 64 MB 的工程文件。'},413)
            name=Path(unquote(self.headers.get('X-File-Name',''))).name[:240]
            self.connection.settimeout(60)
            content=self.rfile.read(size)
            if len(content)!=size:raise ValueError('文件读取不完整，请重新选择。')
            self.send_data(import_file(name,content))
        except (ValueError,OSError) as exc:
            detail=str(exc)[:180] if isinstance(exc,ValueError) else '请检查磁盘空间与文件读取权限。'
            self.send_data(dict(error='无法导入。'+detail),400)
        except Exception:
            (HOME/'import-error.log').write_text(traceback.format_exc(),encoding='utf8')
            self.send_data(dict(error='暂时读不懂这份工程。请核对文件版本、是否完整，原文件不会被修改。'),400)
        finally:
            self.server.active=time.monotonic()
            gate.release()


def main():
    args=argparse.ArgumentParser()
    args.add_argument('--port',type=int,default=18726)
    args.add_argument('--no-open',action='store_true')
    args.add_argument('--status',type=Path)
    args.add_argument('files',nargs='*')
    opt=args.parse_args()
    HOME.mkdir(parents=True,exist_ok=True)
    key='demo'
    for s in opt.files:
        f=Path(s)
        if f.is_file() and f.stat().st_size<=MAX_SIZE:
            key=import_file(f.name,f.read_bytes())['items'][0]['id']
    # A window left open by a previous release may still own the default port.
    # Reuse only a server of this release, keeping existing reading sessions intact.
    candidates=[opt.port]
    if opt.port==18726 and not opt.no_open:candidates.extend([18727,18728])
    for port in candidates:
        try:
            server=BoardServer(('127.0.0.1',port),LocalHandler)
            break
        except OSError:
            if opt.no_open:continue
            import http.client
            conn=http.client.HTTPConnection('127.0.0.1',port,timeout=1)
            try:
                conn.request('GET','/ping')
                peer=json.loads(conn.getresponse().read(1000))
                if peer.get('app')=='PCB-Learn-Open' and peer.get('version')==VERSION:
                    open_secondary(f'http://127.0.0.1:{port}/?b={key}')
                    return
            except (OSError,ValueError,AttributeError,http.client.HTTPException):pass
            finally:conn.close()
    else:server=BoardServer(('127.0.0.1',0),LocalHandler)
    server.active=time.monotonic()
    server.timeout=2
    url=f'http://127.0.0.1:{server.server_port}/?b={key}'
    if opt.status:opt.status.write_text(url,encoding='utf8')
    window=None if opt.no_open else open_app(url)
    if window is None and not opt.no_open and sys.platform=='win32':
        try:
            from window_icons import ReaderIcons
            server.window_icons=ReaderIcons()
        except (ImportError,OSError,AttributeError):
            pass
    try:
        while opt.no_open or window or gate.locked() or time.monotonic()-server.active<180:
            if window and window.poll() is not None:
                if window.returncode:
                    open_browser(url)
                window=None
                server.active=time.monotonic()
            if server.window_icons:
                server.timeout=server.window_icons.poll()
            server.handle_request()
    finally:
        server.server_close()


if __name__=='__main__':
    try:main()
    except Exception as e:
        if sys.platform=='win32' and getattr(sys,'frozen',False):
            import ctypes
            ctypes.windll.user32.MessageBoxW(None,'无法启动。'+str(e)[:180],'PCB Learn',16)
        else:raise
