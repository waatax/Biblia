"""Fetch Commons images. See app/architecture.js for authors and licenses."""
import hashlib, subprocess, io
from pathlib import Path
from urllib.parse import quote
from PIL import Image, ImageOps
files=["Tabernacle_timna.jpg","Tel-arad-sanctuary-reconstruktion.JPG","Excavations_in_the_City_of_David_(6388957223).jpg","Robinson's_Arch,_Jerusalem.jpg","Holy_Land_2016_P0226_Caesarea_Maritima_Harbour.jpg","Bema_of_Corinth,_203028.jpg","Great_Theatre,_Ephesus.jpg"]
root=Path(__file__).resolve().parents[1]/'app/assets/architecture'
root.mkdir(exist_ok=True)
for i,f in enumerate(files):
    target=root/f'{i}-site.jpg'
    if target.exists(): continue
    h=hashlib.md5(f.encode()).hexdigest()
    url='https://upload.wikimedia.org/wikipedia/commons/thumb/'+h[0]+'/'+h[:2]+'/'+quote(f)+'/960px-'+quote(f)
    print(i,url,flush=True)
    res=subprocess.run(['curl.exe','-fLsS','--max-time','50',url],stdout=subprocess.PIPE)
    if res.returncode: continue
    im=ImageOps.exif_transpose(Image.open(io.BytesIO(res.stdout))).convert('RGB')
    im.thumbnail((1440,1200),Image.Resampling.LANCZOS)
    im.save(target,quality=88,optimize=True)
