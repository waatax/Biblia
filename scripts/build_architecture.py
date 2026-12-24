"""Blender -b --factory-startup -P scripts/build_architecture.py [-- 0 1 ...]"""
import bpy, sys, json, random
from math import cos,sin,pi,hypot
from mathutils import Vector, Quaternion
from pathlib import Path
root=Path(__file__).resolve().parents[1]/'app/assets/architecture'
root.mkdir(exist_ok=True)
palette=dict(sand='c5a478',stone='e8cda2',white='fff1d2',clay='b96043',gold='e3aa41',bronze='9a592b',cedar='683e2c',blue='194765',purple='722f50',red='ba3931',dark='2c2829',olive='667341',sea='25858c',foam='87d3c9',earth='a27b56',linen='fff7db',grey='897e70')
palette.update(ashlar='dfc19b',lime='f3dfbd',brass='bb7328',gold='efb642',bronze='965025',sea='177981')
def solid(points,z,h,m):
    n=len(points)
    vs=[(x,y,k) for k in (z,z+h) for x,y in points]
    fs=[tuple(reversed(range(n))),tuple(range(n,n*2))]+[(i,(i+1)%n,n+(i+1)%n,n+i) for i in range(n)]
    verts,faces=batches.setdefault((group,m),([],[]))
    offset=len(verts)
    verts.extend(vs);faces.extend([tuple(v+offset for v in face) for face in fs])
    (shell if group.name=='Removable shell' else shapes).append([m,round(z,4),round(h,4),[[round(x,4),round(y,4)] for x,y in points]])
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
            for sign in [-1,1]:
                box(X+sign*1.4*s,Y-2.26*s,.5*s,.16*s,.65*s,'dark',z+1.38*s)
                box(X+sign*2.27*s,Y,.18*s,4.6*s,.38*s,'lime',z+h+.2*s)
            if i%2:box(X+s,Y-s,1.5*s,1.4*s,s,'stone',z+h)
def tree(x,y,z=0):
    cyl(x,y,.25,3,'cedar',z,7)
    for j in range(4):cyl(x,y,1.1-j*.2,1,'olive',z+1.6+j*.8,8)
def label(name):
    global group
    group=bpy.data.collections.new(name);sc.collection.children.link(group)
def tent():
    box(0,0,108,58,1,'sand',-1)
    for sign in [-1,1]:
        for i in range(20):box(-47.5+i*5,25*sign,4.97,.28,.15,'bronze',4.87)
        for i in range(10):cyl(-34.25+i*3,sign*5,.2,.45,'grey')

    for x in range(10):box(-20,2.6+x*.22,30,.19,.11,'blue' if x%2 else 'purple',10.02)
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
    for i in range(16):
        box(-5.3,-4.8+i*.64,.16,.6,9.85,['blue','red','linen','purple'][i%4])
    for j in range(4):cyl(-25,-5+j*10/3,.24,10,'gold')
    box(-25,0,.2,10,10,'purple')
    for i,m in enumerate(['linen','cedar','red','earth']):box(-20,4+i*.52,31,4-i,.19,m,10+i*.2)
    box(-30,0,2.5,1.5,1.5,'gold');box(-30,0,2.8,1.8,.18,'gold',1.5)
    box(-21.4375,0,1,1,2,'gold');box(-15,3,2,1,1.5,'gold')
    for j in range(-3,4):cyl(-15+j*.4,-3,.11,2.1,'gold')
    label('Basin and altar')
    cyl(5,0,1.1,1,'bronze');cyl(5,0,2,1,'bronze',1);cyl(5,0,1.8,.08,'sea',2)
    box(24,0,5,5,3,'bronze');box(24,0,4.6,4.6,.1,'dark',3)
    for x in [21.8,26.2]:
        for y in [-2.2,2.2]:box(x,y,.5,.5,.7,'bronze',3)
def paving(x,y,cols,rows,w,d,z):
    for i in range(cols):
        for j in range(rows):
            box(x+(i-(cols-1)/2)*w,y+(j-(rows-1)/2)*d,w-.042,d-.04,.12,random.choice(['stone','ashlar','lime']),z-.12)

def ox(x,y,a):
    def piece(dx,dy,w,d,h,z,m='bronze'):
        box(x+dx*cos(a)-dy*sin(a),y+dx*sin(a)+dy*cos(a),w,d,h,m,z,a)
    piece(0,0,2.9,1.25,1.34,1.26)
    piece(1.44,0,.95,.86,1.06,1.55)
    piece(1.94,0,.45,.69,.45,1.53)
    for s in (-1,1):
        piece(1.33,.49*s,.22,.3,.53,2.42,'brass')
        for t in (-1,1):piece(t,.41*s,.33,.29,1.36,0)
def basin(x,y,r,z,h):
    for i in range(9):
        t=(i+1)/9
        cyl(x,y,r*(.51+.49*(2*t-t*t)),h/9-(.12 if i==8 else 0),'bronze',z+i*h/9,32)
    cyl(x,y,r,.08,'brass',z+h-.16,40)
    cyl(x,y,r-.18,.02,'sea',z+h-.07,40)
    for k in range(48):
        a=2*pi*k/48
        box(x+(r-.09)*cos(a),y+(r-.09)*sin(a),.18,r*.132,.12,'gold',z+h-.12,a)
def finish(mat,key,bs):
    # Object-space grain stays at a constant scale across the whole building.
    metal=key in ('gold','brass','bronze')
    if not metal and key not in ('cedar','ashlar','lime','stone','sea','sand'):return
    nodes=mat.node_tree.nodes;connect=mat.node_tree.links.new
    def node(kind,x,y):
        n=nodes.new('ShaderNode'+kind);n.location=(x,y);return n
    tex=node('TexCoord',-1160,150)
    noise=node('TexNoise',-940,150)
    noise.inputs['Scale'].default_value=3 if metal else 1.6
    noise.inputs['Detail'].default_value=5
    connect(tex.outputs['Object'],noise.inputs['Vector'])
    ramp=node('ValToRGB',-690,220)
    for stop,k,t in zip(ramp.color_ramp.elements,[.54,1.32],[.24,.76]):
        stop.position=t;stop.color=tuple(min(1,c*k) for c in mat.diffuse_color[:3])+(1,)
    connect(noise.outputs['Fac'],ramp.inputs[0])
    connect(ramp.outputs[0],bs.inputs['Base Color'])
    bump=node('Bump',-360,-120)
    bump.inputs['Strength'].default_value=.23
    bump.inputs['Distance'].default_value=.036 if metal else .105
    connect(noise.outputs['Fac'],bump.inputs['Height'])
    connect(bump.outputs[0],bs.inputs['Normal'])
    bs.inputs['Metallic'].default_value=.78 if metal else 0
    bs.inputs['Roughness'].default_value=.32 if metal else .12 if key=='sea' else .7

def temple():
    box(9,0,132,76,.87,'sand',-1)
    paving(9,0,33,19,4,4,0)
    label('House · 60 x 20 x 30 cubits')
    box(-10,0,60,20,2,'cedar')

    box(-10,0,60,20,.03,'gold',2)
    for j in range(19):box(-10,j-9,60,.025,.016,'brass',2.031)
    for i in range(10):box(32.35+i*.7,0,.7,19,2-i*.2,'lime')
    box(25,0,10,20,2,'lime')
    box(31,0,2,20,2,'ashlar')
    box(-40.55,0,1.1,20,30,'stone',2)
    box(-39.94,0,.12,20,20,'gold',2)
    for j in range(-9,10,2):
        box(-39.8,j,.15,.15,19,'brass',2)
        for z in [5,16]:
            for i in range(8):
                box(-39.66,j+1+.48*cos(i*pi/4),.16,.24,.24,'brass',z+.5*sin(i*pi/4))
    for z in [3,7,14,18,20]:box(-39.72,0,.27,20,.28,'brass',z)
    box(-10,10.55,60,1.1,30,'stone',2)
    box(-10,9.92,60,.16,30,'gold',2)
    for i in range(12):
        x=-37.5+5*i
        for z in [3,6,17,20,30]:box(x,9.72,4.96,.28,.32,'brass',z)
        box(x-2.39,9.67,.22,.27,26,'brass',4)
        box(x,9.54,.32,.23,7,'brass',7)
        for tier in range(3):
            for j in range(12):
                t=j/11
                for sign in (-1,1):
                    box(x+sign*(.12+t*(2-.35*tier)),9.43,.26,.25,.17+.16*sin(pi*t),'brass',14+1.1*sin(pi*t)+tier*t)
        for z in (5,18.5):
            for j in range(8):
                box(x+.52*cos(j*pi/4),9.41,.32,.23,.32,'brass',z+.52*sin(j*pi/4))
        box(x,9.67,1.8,.25,4,'cedar',23)
        for j in [-.55,0,.55]:box(x+j,9.48,.09,.12,4,'brass',23)
        for j in [23,25,27]:box(x,9.42,2,.19,.13,'brass',j)
        box(x,7.5,.45,5,.7,'cedar',31.3)
    for x,opening in [(-20,4),(20,5)]:
        for sign in [-1,1]:
            if sign<0:continue  # Near jamb belongs to the removable section.
            side=10-opening/2
            box(x,sign*(5+opening/4),.6,side,30,'gold',2)
            for j in range(4):box(x+.34,sign*(opening/2+.25+j*.38),.23,.19,14+j*.35,'brass',2)
        for j in range(4):box(x+.4,0,.32,opening+1+j*.72,.23,'brass',15+.4*j)
        box(x,0,.6,opening,17,'gold',15)
    for k in [-1,1]:
        for i in range(4):box(-19.58,k*(1.05+.23*i),.19,.23,12.9,['purple','blue','red','linen'][i],2)
    box(-30,0,20,20,.55,'lime',22.16)
    box(-30,0,20,20,.16,'gold',22)
    label('Oracle · paired ten-cubit wingspans')
    box(-30,0,2.5,1.5,1.5,'gold',2.04)
    box(-30,0,2.5,1.5,.18,'brass',3.54)
    for y in [-5,5]:
        box(-30,y,3.7,1.8,2.4,'gold',4.5)
        for a in [-1,1]:
            for b in [-1,1]:cyl(-30+a*1.35,y+b*.62,.28,2.8,'brass',2,8)
            for i in range(10):
                box(-30,y+a*(i+.5)*.5,.75,.5,3.3-i*.2,'gold' if i%2 else 'brass',6+.5*i)
        cyl(-28.5,y,.7,2.2,'brass',6)
        cyl(-28.48,y,.9,1.35,'gold',8)
        cyl(-28.48,y,1,.35,'brass',9.35)
        for k in range(8):
            cyl(-30,y,1.15-.065*k,.35,'gold',4.7+k*.35,16)
        for side in [-1,1]:
            cyl(-27.83,y+.34*side,.12,.19,'cedar',8.74,8)
            box(-28.2,y+.84*side,.31,.32,.96,'brass',8.91)
        for k in range(6):box(-28.44,y,1.64-.2*k,1.64-.2*k,.3,'brass',9.68+.3*k)
    for y in (-4,4):
        for x in [-12,-5,2,9,16]:
            box(x,y,1.8,.9,.22,'brass',3.55)
            for t in [-.55,.55]:box(x+t,y,.15,.8,1.54,'gold',2.02)
    label('Ten lamps and incense altar')
    for sign in [-1,1]:
        for x in [-15,-8,-1,6,13]:
            y=sign*7
            cyl(x,y,.8,.25,'brass',2.03)
            cyl(x,y,.22,3.6,'bronze',2.2)
            for j in range(4):cyl(x,y,.38,.18,'brass',2.6+j*.8)
            for j in range(-3,4):
                box(x+j*.38,y,.13,.16,1.25-abs(j)*.22,'brass',4.65+abs(j)*.22)
                box(x+j*.19,y,abs(j)*.38+.13,.15,.15,'gold',4.65+abs(j)*.22)
                cyl(x+j*.38,y,.19,.32,'bronze',5.9,8)
                cyl(x+j*.38,y,.11,.28,'white',6.22,8)
    box(-14,0,2.3,2.3,3,'gold',2)
    for z in [2,4.7]:box(-14,0,2.65,2.65,.32,'brass',z)
    label('Storage galleries · stepped widths')
    for j in range(3):
        z=j*5+2;w=5+j
        for i in range(10):
            box(-37+6*i,18-w/2,.35,w,5,'cedar',z)
        box(-10,18-w/2,60,w,.25,'lime',z+4.75)
        box(-10,18,60,.5,5,'stone',z)
        box(-48+w/2,0,w,36,.25,'white',z+4.75)
        for row in range(3):
            for col in range(8):
                box(-48,-15.75+col*4.5,.5,4.45,1.63,random.choice(['ashlar','lime','stone']),z+row*5/3)
        for i in range(6):
            box(-48+w/2,-17.8+i*6,w,.38,5,'stone',z)
            cyl(-45,-15+i*6,1,1.65,'clay',z,10)
            cyl(-45,-15+i*6,.63,.5,'cedar',z+1.65,10)
    for i in range(10):box(-37+6*i,-14,.45,7,1,'ashlar',2)
    box(-10,-14,60,7,2,'stone')
    for j in range(3):
        for i in range(15):box(-38+4*i,-17.6,3.96,.62,.97,random.choice(['stone','ashlar','lime']),j)
    label('Portico · 20 x 10, roof aligned by convention')
    for side in [-1,1]:
        for j in range(15 if side>0 else 1):
            for i in range(3):box(21.67+3.33*i,side*10.68,3.31,1.36,1.98,random.choice(['lime','stone','ashlar']),2+j*2)
        y=side*6
        cyl(29,y,6/pi,18,'bronze',2,36)
        for z in [2,2.5,19.5]:cyl(29,y,2,.3,'brass',z,36)
        for j in range(10):cyl(29,y,1.55+.45*sin(j*pi/6)**2,.5,'brass' if j%3==0 else 'bronze',20+j*.5,32)
        for j in range(16):
            a=2*pi*j/16
            cyl(29+1.84*cos(a),y+1.84*sin(a),.17,1.2,'brass',23.8,6)
        for j in range(7):cyl(29,y,1.96,.09,'gold',20.8+j*.32,32)
        for j in range(100):
            a=2*pi*j/100
            for z in (20.45,23.3):
                cyl(29+1.97*cos(a),y+1.97*sin(a),.058,.18,'gold',z,6)
        for j in range(16):
            a=j*pi/8
            for i in range(6):
                r=1.78+.024*i*i
                box(29+r*cos(a),y+r*sin(a),.32,.62-.085*i,.21,'gold',23.74+.21*i,a)
    for z,w in [(25,10),(31.4,10.8),(32,11.6)]:box(25,0,w,23,.6,'lime',z)
    box(29.6,0,1,21,6,'ashlar',25.5)
    for j in range(4):box(30.18,0,.34,22,.3,'stone',25.5+j*1.8)
    box(-10,7.5,60,6,.61,'lime',32)
    for j in range(12):box(-37.5+j*5,10.2,4.97,.6,.66,'stone',32.61)
    label('Sea · twelve oxen')
    for i in range(4):
        a=i*pi/2
        for j in [-1,0,1]:ox(39+3.2*cos(a)-j*1.65*sin(a),-23+3.2*sin(a)+j*1.65*cos(a),a)
    basin(39,-23,5,2.65,5)
    label('Ten bronze carts')
    for sign in [-1,1]:
        for x in [-32,-19,-6,7,20]:
            y=sign*25
            box(x,y,4,4,1.95,'bronze',.9)
            for side in [-1,1]:
                for j in range(-2,3):
                    cyl(x+.68*j,y+side*2,.12,1.55,'gold',1.3,8)
                for j in [-1,1]:
                    for i in range(10):
                        t=(i+.5)*pi/10
                        box(x+j*1.25,y+side*2.05,1.5*sin(t),.21,.15,'brass',i*.15)
                    box(x+j*1.25,y+side*2.17,.34,.12,.34,'gold',.58)
            for z in [1.1,2.85]:box(x,y,4,4,.15,'brass',z)
            for a in [-1,1]:
                for b in [-1,1]:
                    box(x+a*1.3,y+b*1.76,.26,.26,1,'brass',.6)
            cyl(x,y,.75,1,'brass',3)
            basin(x,y,2,3.5,1.4)
    label('Bronze altar · 2 Chronicles 4:1')
    altar_x=30+22+10  # porch edge + adopted Middot gap + half the altar
    box(altar_x,0,20,20,10,'bronze')
    for z in [.1,2,7.8,9.6]:box(altar_x,0,20,20,.32,'brass',z)
    for k in range(10):
        for x,y in [(altar_x-9+2*k,-10),(altar_x+10,-9+2*k)]:
            cyl(x,y,.16,5.5,'brass',2.32)
    for j in range(17):box(altar_x,-8+j,18,.12,.13,'bronze',10.13)
    box(altar_x,0,18,18,.12,'dark',10)
    for j in range(17):box(altar_x-8+j,0,.13,18,.14,'brass',10.12)
    for a in [-1,1]:
        for b in [-1,1]:box(altar_x+a*9.5,b*9.5,1,1,1.15,'brass',10)
    for j in range(12):
        box(altar_x,-10.5-j,10,1,10-j*.79,'ashlar')
        box(altar_x,-10.5-j,10.1,1.06,.1,'lime',9.91-j*.79)
    label('Removable shell')
    for x,opening in [(-20,4),(20,5)]:
        box(x,-(5+opening/4),.6,10-opening/2,30,'gold',2)
    for j in range(1,15):
        for i in range(3):box(21.67+3.33*i,-10.68,3.31,1.36,1.98,'stone',2+j*2)
    box(-10,-10.5,60,1,30,'stone',2)
    box(-10,0,61,22,.85,'lime',32.6)
    for j in range(3):
        box(-10,-18+(5+j)/2,60,5+j,5,'ashlar',2+5*j)
        box(-10,-15,61,7,.28,'white',6.8+5*j)

def wall(pts,height=5,z=0):
    for a,b in zip(pts,pts[1:]):
        bar(a,b,2,height,'stone',z)
        bar(a,b,2.3,.36,'white',z+height)
        box(*a,4,4,height+2,'sand',z)
        box(*a,4.4,4.4,.5,'white',z+height+2)
        n=max(2,round(hypot(a[0]-b[0],a[1]-b[1])/2.1))
        for j in range(1,n):
            t=j/n
            box(a[0]*(1-t)+b[0]*t,a[1]*(1-t)+b[1]*t,1.12,1.12,.92,'lime',z+height+.35)
        for j in range(1,4):bar(a,b,2.052,.094,'sand',z+j*height/4)
        for side in [-1,1]:
            for t in [-1,1]:box(a[0]+side*1.55,a[1]+t*1.55,.96,.96,.84,'lime',z+height+2.5)
def city(roman):
    grid=json.loads((Path(__file__).parent/'jerusalem-dem.json').read_text())[4]
    def z(x,y):return (grid[52-round(y)][52+round(x)]-600)/11
    label('Modern terrain • Terrarium 13/4897/3332')
    for i,col in enumerate(['809781','94a37b','acb181','c1ba87','d1c190','d9bd8c','dbb382','cda477','c49b70','b3906b']):
        key=f'hill{i}'
        palette[key]=col
        mat=bpy.data.materials.new(key)
        mat.diffuse_color=tuple((c/255)**2.2 for c in bytes.fromhex(col))+(1,)
        mat.use_nodes=True
        mat.node_tree.nodes.get("Principled BSDF").inputs[0].default_value=mat.diffuse_color
        mats[key]=mat
    def face(p,m):
        verts,faces=batches.setdefault((group,m),([],[]))
        faces.append(tuple(range(len(verts),len(verts)+3)))
        verts.extend(p)
    for x in range(-52,52):
        for y in range(-52,52):
            a,b,c,d=[(i,j,z(i,j)) for i,j in [(x,y),(x+1,y),(x+1,y+1),(x,y+1)]]
            m='hill'+str(max(0,min(9,int((a[2]+c[2])*11/40)-1)))
            face([a,b,c],m);face([a,c,d],m)
            for u,v in [(a,b),(b,c),(c,d),(d,a)]:
                if any(abs(u[k])==52 and u[k]==v[k] for k in [0,1]):
                    l=(*u[:2],-1);r=(*v[:2],-1)
                    face([u,l,r],'earth');face([u,r,v],'earth')
    box(0,0,104,104,.3,'earth',-1.3)
    label('Eastern ridge')
    def block(x,y):
        base=z(x,y)+.15
        box(x,y,2.6,2.6,3,'sand',base-3)
        houses(x,y,1,1,base,.49)
    for j in range(9):
        for i in range(2 if j<7 else 1):block(4-j*.69+i*3,-3-j*3.25)
    def circuit(path):
        for a,b in zip(path,path[1:]):
            n=round(hypot(a[0]-b[0],a[1]-b[1]))
            for i in range(n):
                u,v=[tuple(p+(q-p)*t/n for p,q in zip(a,b)) for t in [i,i+1]]
                h=z(*u)
                bar(u,v,.76,4.1,'stone',h-2.6)
                box(*u,.81,.81,.37,'lime',h+1.5)
            box(*a,1.6,1.6,5,'ashlar',z(*a)-2.5)
    east=[(0,1),(0,17),(2,25),(12,25),(14,1),(9,-9),(4,-24),(0,-34),(-5,-34),(-4,-22),(0,1)]
    circuit(east[1:9]+[(-17,-31),(-30,-18),(-39,3),(-39,19),(-20,19),east[1]] if roman else east)
    label('Temple precinct')
    h=14
    w,d=(18,29) if roman else (11,14)
    box(6,15,w,d,6,'ashlar',h-6)
    box(6,15,w,d,.28,'white',h)
    for y in [16-d/2,14+d/2]:
        if roman:stoa(6,y,w,1.6,10,h+.28)
    box(5,15,5,3,3,'white',h+.28)
    box(7,15,1,4,4,'stone',h+.28)
    box(7.55,15,.2,1.5,3,'gold',h+.28)
    box(5,15,5.2,3.2,.25,'gold',h+3.28)
    if roman:
        for j in range(9):box(6,.5-j*.53,5,.55,4.25-j*.28,'lime',10)
        label('Western hill')
        for x in range(-32,-9,4):
            for y in range(-18,16,4):
                if x+y>-47:block(x,y)
        box(-36,9,5,13,4,'white',14)
        for x in [-37,-34,-31]:box(x,16,2.5,2.5,7,'stone',14)
    else:
        label('Gate and pool • conjectural')
        for y in [-14,-10]:box(7,y,2.6,2.6,6,'stone',z(7,y)-3)
        box(7,-12,1,2,3,'cedar',z(7,-12)-1)
        for y in range(-9,-2):box(12,y,1.4,.75,1.6,'lime',z(12,y)-1)
        box(-2,-31,4,3,2.5,'stone',z(-2,-31)-2)
        box(-2,-31,3.5,2.5,.2,'sea',z(-2,-31)+.5)
    for i in range(120):
        x=random.randint(21,49);y=random.randint(-42,42)
        cyl(x,y,.12,1,'cedar',z(x,y)-.3,6)
        cyl(x,y,.55,1,'olive',z(x,y)+.5,7)
def port():
    box(0,0,112,90,2,'sea',-2)
    box(34,0,44,90,2,'sand')
    label('Harbour basins')
    for path in [[(14,-28),(-20,-30),(-40,-23),(-44,-6),(-44,11),(-39,15)],[(12,29),(-30,21)],[(12,-10),(-1,-10),(-1,4)]]:
        for a,b in zip(path,path[1:]):bar(a,b,5,2,'stone')
        box(*path[-1],5,5,8,'white');box(*path[-1],6,6,.65,'clay',8)
    for y in [-21,21]:bar((8,y),(-4,y*.68),2,1.45,"ashlar")
    for i in range(9):box(10,-24+i*6,5,5.8,1.2,'stone')
    label('Promontory and warehouses')
    houses(21,-35,6,3,2);houses(21,19,6,4,2)
    for y in [-16,15]:stoa(29,y,30,5,11,2)
    box(29,0,21,19,4,'stone',2);stoa(29,-5,21,8,8,6)
    for x,y in [(-28,6),(-22,-12),(-9,12),(4,-18),(-41,32)]:
        solid([(x-6,y),(x-3,y-1.7),(x+4,y-1.7),(x+6,y),(x+4,y+1.7),(x-3,y+1.7)],0,1.5,'cedar')
        cyl(x,y,.2,10,'cedar')
        for i in range(8):box(x,y+.38*sin(i*pi/8),5.2+.8*i/8,.14,.64,'linen' if i!=3 else 'clay',4+.625*i,.6)
        box(x,y,6.4,.23,.2,'cedar',9,.6)
        for s in [-1,1]:
            box(x,y+1.6*s,7,.2,.4,'brass',1.42)
            for j in range(6):box(x-2+j,y+s*2.3,.11,2.9,.13,'cedar',1.22,.36)
    label('Quays, mooring and ship rigging')
    for j in range(20):
        cyl(8,-25+j*2.62,.36,1.85,'cedar',0,8)
        box(12,-25+j*2.62,3,.14,.13,'cedar',2)
    for j in range(12):box(13.1+j*.79,0,.8,9,.35+j*.32,'lime',2)
    for i in range(110):
        x=random.uniform(-54,5);y=random.uniform(-42,42)
        box(x,y,random.uniform(.3,2.4),.055,.02,'foam')
    for i in range(16):bar((-50,i*5-40),(-47,i*5-39),.16,.03,'foam')
def forum():
    box(0,0,100,76,1,'sand',-1)
    for j in range(16):
        for i in range(20):box(i*4-38,j*3-25,3.95,2.95,.15,random.choice(['white','stone']))
    for i in range(8):
        box(0,-37+i,9,.96,.19,'lime')
    for x in [-46,46]:
        box(x,-7,5,37,.35,'ashlar')
        box(x,-7,5,37,.55,'white',6.1)
        for j in range(8):column(x,-23+j*4,6,.35)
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
    label('Retaining wall, shop fronts and speakers platform')
    for side in [-1,1]:
        for j in range(6):
            x=side*(16.8+j*4.7)
            box(x,10.38,3.25,.3,2.1,'cedar',.16)
            box(x,10.15,3.65,.55,.24,'white',2.2)
            for s in [-1,1]:box(x+s*1.7,10.17,.32,.44,2.1,'lime',.16)
        for j in range(3):box(side*8,6.6+j*1.2,1.1,1.2,.55,'white',.15)
        box(side*5.5,7,2,.75,.87,'white',2.8)
        box(side*5.5,7.38,2,.18,.72,'stone',3.67)
    for j in range(9):box(-7.5+j*1.875,4.78,.2,.23,2.11,'white',.25)
    box(0,4.75,15.6,.5,.22,'white',2.27)
    for x in [-35,35]:tree(x,-22);tree(x,-17)
def theatre():
    box(0,7,110,84,1,'sand',-1)
    label('Cavea • axial aisles')
    cyl(0,0,12,.18,'white')
    for j in range(25):
        r=12+j*1.25+(j>=8)*1+(j>=16)*1
        for i in range(48):
            a=i*pi/48+.002;b=(i+1)*pi/48-.002
            h=.74*(j+1)
            solid([(t*cos(k),t*sin(k)) for t,k in [(r,a),(r+1.26,a),(r+1.26,b),(r,b)]],0,h,'white' if i%6 else 'sand')
        if j in (7,15):
            for i in range(48):bar(((r+1.75)*cos(i*pi/48),(r+1.75)*sin(i*pi/48)),((r+1.75)*cos((i+1)*pi/48),(r+1.75)*sin((i+1)*pi/48)),1.05,h,'stone')
    label('Stage and city street')
    box(0,-7,52,10,1.65,'stone')
    box(0,-7,52,10,.35,'cedar',1.65)
    stoa(0,-14,54,8,16,2)
    for i in range(-2,3):box(i*10,-12.1,3,.22,5,'dark',2)
    for x in [-37,37]:houses(x-4,-23,3,2);tree(x,-6)
    label('Radial passages, stage niches and upper circuit')
    for j in range(9):
        a=(j*5.85+.6)*pi/48
        for i in range(50):
            r=12+(i+.5)*.625+(i>=16)*1+(i>=32)*1
            box(r*cos(a),r*sin(a),.64,1.05,.39,'sand',i*.37,a)
    for j in range(48):
        a=j*pi/48;b=(j+1)*pi/48
        bar((45.5*cos(a),45.5*sin(a)),(45.5*cos(b),45.5*sin(b)),1.45,18.6,'ashlar')
        if j%4==0:
            box(46*cos(a),46*sin(a),2.4,3.8,16,'stone',0,a)
            box(47.24*cos(a),47.24*sin(a),.16,2.1,6,'dark',0,a)
        bar((45.5*cos(a),45.5*sin(a)),(45.5*cos(b),45.5*sin(b)),1.7,.48,'white',18.6)
    for i in range(-2,3):
        box(i*10,-11.29,3,.15,5,'cedar',2)
        for side in [-1,1]:column(i*10+side*2.5,-10.8,6,2)
        box(i*10,-10.8,6.4,1.2,.62,'lime',8)
    for i in range(18):column(-42+i*5,-29,4)
def render(idx):
    global sc,shapes,mats,batches,shell
    batches={};shell=[]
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
        if idx==1:finish(mat,key,bs)
        mats[key]=mat
    label('Ground')
    [tent,temple,lambda:city(False),lambda:city(True),port,forum,theatre][idx]()
    terrain=[]
    for (collection,key),(vs,faces) in batches.items():
        if collection.name.startswith("Modern terrain"):
            terrain.append([key,[[round(v,3) for v in pt] for pt in vs]])
        mesh=bpy.data.meshes.new(key)
        mesh.from_pydata(vs,[],faces);mesh.update()
        obj=bpy.data.objects.new(key,mesh)
        collection.objects.link(obj);mesh.materials.append(mats[key])
        if idx==1:
            mod=obj.modifiers.new('Dressed edges','BEVEL')
            mod.width=.046;mod.segments=2;mod.limit_method='ANGLE'
    if shell:
        assert sum(m=='bronze' and h==18 for m,z,h,p in shapes)==2
        assert max(v[2] for (g,m),(vs,_) in batches.items() if g.name.startswith('Oracle') for v in vs)==12
        (root/'1-shell.json').write_text(json.dumps(shell,separators=(',',':')))
        cover=bpy.data.collections['Removable shell']
        cover.hide_render=True;cover.hide_viewport=True
    (root/f'{idx}.json').write_text(json.dumps([palette,shapes,terrain],separators=(',',':')))
    sc.render.engine='CYCLES';sc.cycles.samples=12 if idx==1 else 7;sc.cycles.use_denoising=True
    sc.render.use_persistent_data=True
    sc.cycles.max_bounces=3
    bpy.context.preferences.filepaths.save_version=0
    prefs=bpy.context.preferences.addons['cycles'].preferences
    prefs.compute_device_type='CUDA';prefs.refresh_devices()
    for d in prefs.devices:
        d.use=d.type=='CUDA'
        if d.use:sc.cycles.device='GPU'
    sc.world=bpy.data.worlds.new('Soft daylight');sc.world.use_nodes=True
    sc.world.node_tree.nodes.get('Background').inputs[0].default_value=(.81,.77,.68,1)
    bpy.ops.object.light_add(type='SUN',location=(45,-40,80))
    sun=bpy.context.object;sun.data.energy=3.5;sun.data.angle=.13
    sun.rotation_euler=Vector((-.57,.79,-1)).to_track_quat('-Z','Y').to_euler()
    if idx==1:
        bpy.ops.object.light_add(type='AREA',location=(0,-31,36))
        fill=bpy.context.object;fill.data.energy=17500;fill.data.shape='DISK';fill.data.size=38
        fill.rotation_euler=Vector((0,1,-.66)).to_track_quat('-Z','Y').to_euler()
    bpy.ops.object.camera_add();cam=sc.camera=bpy.context.object;cam.data.type='ORTHO'
    sc.render.resolution_percentage=100;sc.render.resolution_x=1440;sc.render.resolution_y=1000
    sc.render.image_settings.file_format='JPEG';sc.render.image_settings.quality=91
    sc.view_settings.view_transform='AgX'
    sc.view_settings.look='AgX - Medium High Contrast'
    pts=[Vector((x,y,z+k)) for m,z,h,p in shapes for x,y in p for k in (0,h)]
    pts.extend(Vector(pt) for _,vs in terrain for pt in vs)
    front,side=((0,-1,0),(1,0,0)) if idx in (5,6) else ((1,0,0),(0,-1,0))
    if idx in (2,3):front=(1,0,.38)
    if idx==4: front=(-1,0,0)
    for name,d in [('top',(0,0,1)),('side',side),('front',front),('view',(.88,-1.56,.93) if idx==1 else (-1.2,-1.3,1.4) if idx==4 else (1.05,-1.42,1.18) if idx!=6 else (.7,-1.65,1.38))]:
        if idx==1 and '--preview' in sys.argv and name!='view':continue
        if shell:
            cover.hide_render=name!='front'
            cover.hide_viewport=cover.hide_render
        q=Quaternion() if name=='top' else Vector(d).to_track_quat('Z','Y')
        cam.rotation_euler=q.to_euler()
        co=[q.inverted()@p for p in pts]
        lo=Vector(tuple(min(p[i] for p in co) for i in range(3)));hi=Vector(tuple(max(p[i] for p in co) for i in range(3)))
        cam.location=q@((lo+hi)/2+Vector((0,0,300)))
        sc.render.resolution_y=1000 if name in ('top','view') else max(320,round(1440*(hi.y-lo.y)/(hi.x-lo.x))+60)
        cam.data.ortho_scale=max(hi.x-lo.x,(hi.y-lo.y)*1440/sc.render.resolution_y)*1.09
        sc.render.filepath=str(root/f'{idx}-{name}.jpg')
        if idx==1 and name=='view':
            q=Vector((.52,-1,.48)).to_track_quat('Z','Y')
            cam.rotation_euler=q.to_euler()
            cam.location=Vector((10,-3,11))+q@Vector((0,0,300))
            cam.data.ortho_scale=131
            sc.render.resolution_x=2400;sc.render.resolution_y=1440
            sc.cycles.samples=24
            if '--preview' in sys.argv:
                sc.render.resolution_percentage=40;sc.cycles.samples=3
                sc.render.filepath=str(root.parents[2]/'proof.jpg')
                bpy.ops.render.render(write_still=True)
                return
        if name=='view':
            bpy.context.view_layer.update()
            bpy.ops.wm.save_as_mainfile(filepath=str(root/f'{idx}.blend'),compress=True)
        bpy.ops.render.render(write_still=True)
        if shell and name=='view':
            cover.hide_render=False
            sc.render.filepath=str(root/'1-exterior.jpg')
            bpy.ops.render.render(write_still=True)
args=sys.argv[sys.argv.index('--')+1:] if '--' in sys.argv else range(7)
for i in args:
    if i!='--preview':render(int(i))
