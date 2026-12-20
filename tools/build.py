"""Build the local Windows app and independent HTML booklets."""
from pathlib import Path
import sys,subprocess,os
from build_window import build as build_host

root=Path(__file__).resolve().parents[1]
os.chdir(root)
build=root/'build'
build.mkdir(exist_ok=True)
icon=root/'artwork'/'tracecat.ico'
app_name='TraceCat'
build_host()
output=Path(os.environ.get('PCB_LEARN_OPEN_DIST',root/'dist'))
cmd=[sys.executable,'-B','-m','PyInstaller','--windowed','--onefile','--noconfirm',
     '--name',app_name,'--distpath',str(output),'--add-data',str(build/'window')+';host','--specpath','build','--log-level','WARN','--icon',str(icon),
     '--version-file',str(root/'tools/version.txt'),
     '--add-data',str(root/'assets')+';assets']
for mod in ('numpy','matplotlib','tkinter','IPython','pytest','PyQt5','PySide6','scipy','pandas','torch','cv2','sklearn','cryptography'):
    cmd+=['--exclude-module',mod]
subprocess.run(cmd+[str(root/'app.py')],check=True)
subprocess.run([sys.executable,'-B','tools/offline.py'],check=True)
print((output/f'{app_name}.exe').stat().st_size, 'bytes')
