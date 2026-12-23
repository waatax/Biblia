"""Blender -b --factory-startup -P scripts/build_architecture.py [-- 0 1 ...]"""
import bpy, sys, json, random
from math import cos,sin,pi,hypot
from mathutils import Vector, Quaternion
from pathlib import Path
root=Path(__file__).resolve().parents[1]/'app/assets/architecture'
root.mkdir(exist_ok=True)
palette=dict(sand='c5a478',stone='e8cda2',white='fff1d2',clay='b96043',gold='e3aa41',bronze='9a592b',cedar='683e2c',blue='194765',purple='722f50',red='ba3931',dark='2c2829',olive='667341',sea='25858c',foam='87d3c9',earth='a27b56',linen='fff7db',grey='897e70')
def solid(points,z,h,m):
    n=len(points)
    vs=[(x,y,k) for k in (z,z+h) for x,y in points]
    fs=[tuple(reversed(range(n))),tuple(range(n,n*2))]+[(i,(i+1)%n,n+(i+1)%n,n+i) for i in range(n)]
    mesh=bpy.data.meshes.new(m)
    mesh.from_pydata(vs,[],fs);mesh.update()
    ob=bpy.data.objects.new(m,mesh);group.objects.link(ob);mesh.materials.append(mats[m])
    shapes.append([m,round(z,4),round(h,4),[[round(x,4),round(y,4)] for x,y in points]])
def box(x,y,w,d,h,m='stone',z=0,a=0):
    solid([(x+i*w*cos(a)-j*d*sin(a),y+i*w*sin(a)+j*d*cos(a)) for i,j in [(-.5,-.5),(.5,-.5),(.5,.5),(-.5,.5)]],z,h,m)
def cyl(x,y,r,h,m='stone',z=0,n=16):
    solid([(x+r*cos(i*2*pi/n),y+r*sin(i*2*pi/n)) for i in range(n)],z,h,m)
def bar(a,b,w,h,m='stone',z=0):
    from math import atan2
    x,y=a;u,v=b
    box((x+u)/2,(y+v)/2,hypot(x-u,y-v),w,h,m,z,atan2(v-y,u-x))
def column(x,y,h,z=0,m='white'):
    r=h*.066
    cyl(x,y,r,h,m,z)
    for t in [0,.9]:
        cyl(x,y,r*1.45,h*.1,m,z+t*h)
        box(x,y,r*3,r*3,h*.035,m,z+(t+.04)*h)
def stoa(x,y,w,h,n,z=0):
    box(x,y,w,5,.65,'stone',z)
    box(x,y+2,w,.55,h,'stone',z)
    for i in range(n):column(x-w/2+1+i*(w-2)/(n-1),y-1.8,h-.5,z+.6)
    box(x,y,w+.6,5.5,.55,'white',z+h)
    for j in range(6):box(x,y,w+.9,5.8-j*.9,.24,'clay',z+h+.55+j*.24)
def houses(x,y,n,k,z=0,s=1):
    for j in range(k):
        for i in range(n):
            X=x+i*s*6;Y=y+j*s*6;h=random.uniform(2.2,5)*s
            box(X,Y,4.7*s,4.5*s,h,random.choice(['stone','sand','white']),z)
            box(X,Y,4.9*s,4.7*s,.25*s,'white',z+h)
            box(X,Y-2.26*s,s,.08*s,1.8*s,'cedar',z)
            if i%2:box(X+s,Y-s,1.5*s,1.4*s,s,'stone',z+h)
def tree(x,y,z=0):
    cyl(x,y,.25,3,'cedar',z,7)
    for j in range(4):cyl(x,y,1.1-j*.2,1,'olive',z+1.6+j*.8,8)
def label(name):
    global group
    group=bpy.data.collections.new(name);sc.collection.children.link(group)
def tent():
    box(0,0,108,58,1,'sand',-1)
    label('Court • Exodus 27')
    for sign in (-1,1):
        box(0,sign*25,100,.16,5,'linen')
        for x in range(-50,51,5):cyl(x,sign*25,.22,5.45,'bronze')
        for x in [-50,50]:
            box(x,sign*17.5,.16,15,5,'linen')
            for i in range(1,5):cyl(x,sign*i*5,.22,5.45,'bronze')
    box(-50,0,.16,20,5,'linen');cyl(-50,0,.22,5.45,'bronze')
    for j in range(20):box(50,-9.5+j,.22,1,5,['blue','purple','red','linen'][j%4])
    cyl(50,0,.22,5.45,'bronze')
    label('Sanctuary • cutaway')
    for i in range(20):
        box(-34.25+1.5*i,5,1.46,.38,10,'gold')
        if i<4:box(-34.25+1.5*i,-5,1.46,.38,10,'gold')
    box(-35,0,.4,10,10,'gold')
    for j in range(5):cyl(-5,-5+j*2.5,.24,10,'gold')
    for j in range(4):cyl(-25,-5+j*10/3,.24,10,'gold')
    box(-25,0,.2,10,10,'purple')
    for i,m in enumerate(['linen','cedar','red','earth']):box(-20,4+i*.52,31,4-i,.19,m,10+i*.2)
    box(-30,0,2.5,1.5,1.5,'gold');box(-30,0,2.8,1.8,.18,'gold',1.5)
    box(-22,0,1,1,2,'gold');box(-15,3,2,1,1.5,'gold')
    for j in range(-3,4):cyl(-15+j*.4,-3,.11,2.1,'gold')
    label('Basin and altar')
    cyl(5,0,1.1,1,'bronze');cyl(5,0,2,1,'bronze',1);cyl(5,0,1.8,.08,'sea',2)
    box(24,0,5,5,3,'bronze');box(24,0,4.6,4.6,.1,'dark',3)
    for x in [21.8,26.2]:
        for y in [-2.2,2.2]:box(x,y,.5,.5,.7,'bronze',3)
def temple():
    box(5,0,111,66,1,'sand',-1)
    label('House • 1 Kings 6')
    box(-5,0,80,39,1,'stone')
    for j in range(10):box(35+j,0,1,20,1-j*.1,'stone')
    box(-10,0,60,20,.2,'cedar',1)
    box(-40,0,1,20,30,'stone',1)
    box(-10,10,60,1,30,'stone',1)
    for x in [-20,20]:
        for side in [-1,1]:box(x,6*side,1,8,20 if x<0 else 30,'gold' if x<0 else 'stone',1)
        box(x,0,1,4,12,'cedar',19)
        box(x,0,1,4,6,'cedar',13)
    box(-30,0,20,20,.45,'gold',21)
    box(-30,0,2.5,1.5,1.5,'gold',1.2)
    for y in [-5,5]:
        cyl(-30,y,.85,10,'gold',1.2);box(-30,y,.9,10,.65,'gold',10)
    for i in range(10):box(-37+i*5.8,9.43,1,.2,3,'dark',24)
    for j in range(3):
        box(-10,13.5,60,5+j,5,'earth',1+5*j)
        box(-10,13.5,61,5.3+j,.28,'white',6+5*j)
    box(-10,8,62,6,.85,'white',31)
    label('Porch and sea • 1 Kings 7')
    for sign in [-1,1]:
        box(25,sign*10,10,.85,24,'stone',1)
        cyl(29,sign*6,6/pi,18,'bronze',1)
        for j in range(5):cyl(29,sign*6,2.25+.42*sin(j),1,'gold' if j in [1,3] else 'bronze',19+j)
    box(25,0,11,22,.8,'white',25)
    for j in range(12):
        a=2*pi*j/12;box(44+3*cos(a),-16+3*sin(a),4,1.2,2.6,'bronze',0,a)
    cyl(44,-16,5,5,'bronze',2.6,36);cyl(44,-16,4.7,.12,'sea',7.6,36)
def wall(pts,height=5,z=0):
    for a,b in zip(pts,pts[1:]):
        bar(a,b,2,height,'stone',z)
        bar(a,b,2.3,.36,'white',z+height)
        box(*a,4,4,height+2,'sand',z)
        box(*a,4.4,4.4,.5,'white',z+height+2)
def city(roman):
    box(0,0,104,108,2,'earth',-2)
    label('Eastern ridge')
    for i in range(4):box(8,0,47-i*3,99-i*2,1,'sand',i)
    houses(-1,-25,4,6,4)
    houses(3,-33,1,1,4)
    houses(-5,13,1,4,4)
    wall([(-9,40),(-9,0),(-6,-28),(2,-43),(12,-43),(22,-29),(25,-8),(25,14),(25,40),(-9,40)],4,4)
    label('Temple precinct')
    box(12,25,24,29,6,'stone',4)
    box(12,25,24,29,.35,'white',10)
    box(10,25,11,7,8,'white',10.35)
    box(15,25,3,10,11,'stone',10.35)
    box(16.6,25,.3,3,7,'gold',10.35)
    box(10,25,12,8,.36,'gold',18.35)
    if roman:
        for y in [12,38]:stoa(12,y,24,3,12,10.35)
        for i in range(10):box(10,9-i*.7,8,.72,6-i*.6,'white',4)
        label('Upper city and palace')
        box(-31,6,36,79,6,'sand')
        houses(-43,-25,5,10,6)
        wall([(-10,40),(-27,42),(-47,39),(-47,12),(-46,-22),(-32,-32),(-10,-32)],5,6)
        for x in [-44,-38,-32]:box(x,15,5,5,12,'stone',6)
        box(-38,5,16,14,8,'white',6);stoa(-38,0,16,7,6,6)
        box(0,10,4,5,11,'stone',10)
    else:
        label('Gate study and work site')
        for j in range(14):box(30,-27+j*3,3,2,1.3,'stone')
        for y in [-15,-8]:box(24,y,6,5,8,'stone',4)
        box(25.6,-11.5,.35,3,4.2,'cedar',4)
        box(24,-11.5,5,4,1,'white',8)
        cyl(11,-36,3.6,.42,'white',4)
        cyl(11,-36,3,.18,'sea',4.42)
        for i in range(7):box(11,-32+i*.6,4,.6,.38-.05*i,'stone',4)
    for y in range(-40,40,5):tree(37+random.uniform(-2,2),y)
def port():
    box(0,0,112,90,2,'sea',-2)
    box(34,0,44,90,2,'sand')
    label('Harbour basins')
    for path in [[(14,-28),(-20,-30),(-40,-23),(-44,-6),(-44,11),(-38,16)],[(12,29),(-11,29),(-28,21)],[(12,-10),(-1,-10),(-1,4)]]:
        for a,b in zip(path,path[1:]):bar(a,b,5,2,'stone')
        box(*path[-1],5,5,8,'white');box(*path[-1],6,6,.65,'clay',8)
    for i in range(9):box(10,-24+i*6,5,5.8,1.2,'stone')
    label('Promontory and warehouses')
    houses(21,-35,6,3,2);houses(21,19,6,4,2)
    for y in [-16,15]:stoa(29,y,30,5,11,2)
    box(29,0,21,19,4,'stone',2);stoa(29,-5,21,8,8,6)
    for x,y in [(-28,6),(-22,-12),(-9,12),(4,-18),(-34,27)]:
        solid([(x-6,y),(x-3,y-1.7),(x+4,y-1.7),(x+6,y),(x+4,y+1.7),(x-3,y+1.7)],0,1.5,'cedar')
        cyl(x,y,.2,10,'cedar');box(x,y,6,.14,5,'linen',4,.6)
    for i in range(16):bar((-50,i*5-40),(-47,i*5-39),.16,.03,'foam')
def forum():
    box(0,0,100,76,1,'sand',-1)
    for j in range(16):
        for i in range(20):box(i*4-38,j*3-25,3.95,2.95,.15,random.choice(['white','stone']))
    label('South terrace')
    box(0,23,90,25,2.3,'stone')
    stoa(0,29,88,8,24,2.3)
    for s in [-1,1]:
        stoa(s*29,14,28,5,10,2.3)
        for i in range(9):box(s*11,10-i*.6,5,.6,2.3-i*.24,'white')
        for j in range(8):column(s*42,-23+j*4,6)
    label('Bema • forum level')
    box(0,8,15,6,2.45,'stone')
    box(0,8,15.4,6.3,.35,'white',2.45)
    for i in range(8):box(i*1.9-6.65,4.96,1.65,.17,1.95,'sand',.25)
    for i in [-6,6]:cyl(i,7,.5,1.4,'white',2.8)
    for x in [-35,35]:tree(x,-22);tree(x,-17)
def theatre():
    box(0,4,110,77,1,'sand',-1)
    label('Cavea • axial aisles')
    cyl(0,0,12,.18,'white')
    for j in range(25):
        r=12+j*1.25+(j>=12)*2
        for i in range(48):
            a=i*pi/48+.002;b=(i+1)*pi/48-.002
            h=.74*(j+1)
            solid([(t*cos(k),t*sin(k)) for t,k in [(r,a),(r+1.26,a),(r+1.26,b),(r,b)]],0,h,'white' if i%6 else 'sand')
        if j==11:
            for i in range(48):bar((28*cos(i*pi/48),28*sin(i*pi/48)),(28*cos((i+1)*pi/48),28*sin((i+1)*pi/48)),2.4,h,'stone')
    label('Stage and city street')
    box(0,-7,52,10,1.65,'stone')
    box(0,-7,52,10,.35,'cedar',1.65)
    stoa(0,-14,54,8,16,2)
    for i in range(-2,3):box(i*10,-12.1,3,.22,5,'dark',2)
    for x in [-37,37]:houses(x-4,-23,3,2);tree(x,-6)
    for i in range(18):column(-42+i*5,-29,4)
def render(idx):
    global sc,shapes,mats
    bpy.ops.wm.read_factory_settings(use_empty=True)
    random.seed(72);shapes=[];mats={}
    sc=bpy.context.scene
    for key,value in palette.items():
        mat=bpy.data.materials.new(key);mat.diffuse_color=tuple((c/255)**2.2 for c in bytes.fromhex(value))+(1,)
        mat.use_nodes=True
        bs=mat.node_tree.nodes.get('Principled BSDF')
        bs.inputs['Base Color'].default_value=mat.diffuse_color
        bs.inputs['Roughness'].default_value=.75
        if key in ('bronze','gold'):bs.inputs['Metallic'].default_value=.45
        mats[key]=mat
    label('Ground')
    [tent,temple,lambda:city(False),lambda:city(True),port,forum,theatre][idx]()
    (root/f'{idx}.json').write_text(json.dumps([palette,shapes],separators=(',',':')))
    sc.render.engine='CYCLES';sc.cycles.samples=6;sc.cycles.use_denoising=True
    sc.render.use_persistent_data=True
    sc.cycles.max_bounces=3
    bpy.context.preferences.filepaths.save_version=0
    prefs=bpy.context.preferences.addons['cycles'].preferences
    prefs.compute_device_type='CUDA';prefs.refresh_devices()
    for d in prefs.devices:
        d.use=d.type=='CUDA'
        if d.use:sc.cycles.device='GPU'
    sc.world=bpy.data.worlds.new('Soft daylight');sc.world.use_nodes=True
    sc.world.node_tree.nodes.get('Background').inputs[0].default_value=(.48,.59,.69,1)
    bpy.ops.object.light_add(type='SUN',location=(45,-40,80))
    sun=bpy.context.object;sun.data.energy=3.5;sun.data.angle=.13
    sun.rotation_euler=Vector((-.48,.52,-1)).to_track_quat('-Z','Y').to_euler()
    bpy.ops.object.camera_add();cam=sc.camera=bpy.context.object;cam.data.type='ORTHO'
    sc.render.resolution_percentage=100;sc.render.resolution_x=1440;sc.render.resolution_y=1000
    sc.render.image_settings.file_format='JPEG';sc.render.image_settings.quality=91
    sc.view_settings.view_transform='AgX'
    sc.view_settings.look='AgX - Medium High Contrast'
    pts=[Vector((x,y,z+k)) for m,z,h,p in shapes for x,y in p for k in (0,h)]
    front,side=((0,-1,0),(1,0,0)) if idx in (5,6) else ((1,0,0),(0,-1,0))
    if idx==4: front=(-1,0,0)
    for name,d in [('top',(0,0,1)),('side',side),('front',front),('view',(-1.2,-1.3,1.4) if idx==4 else (1.05,-1.42,1.18) if idx!=6 else (.7,-1.65,1.38))]:
        q=Quaternion() if name=='top' else Vector(d).to_track_quat('Z','Y')
        cam.rotation_euler=q.to_euler()
        co=[q.inverted()@p for p in pts]
        lo=Vector(tuple(min(p[i] for p in co) for i in range(3)));hi=Vector(tuple(max(p[i] for p in co) for i in range(3)))
        cam.location=q@((lo+hi)/2+Vector((0,0,300)))
        sc.render.resolution_y=1000 if name in ('top','view') else max(320,round(1440*(hi.y-lo.y)/(hi.x-lo.x))+60)
        cam.data.ortho_scale=max(hi.x-lo.x,(hi.y-lo.y)*1440/sc.render.resolution_y)*1.09
        sc.render.filepath=str(root/f'{idx}-{name}.jpg')
        if name=='view':
            bpy.context.view_layer.update()
            bpy.ops.wm.save_as_mainfile(filepath=str(root/f'{idx}.blend'),compress=True)
        bpy.ops.render.render(write_still=True)
for i in (map(int,sys.argv[sys.argv.index('--')+1:]) if '--' in sys.argv else range(7)):render(i)
