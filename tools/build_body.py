"""Builds the footballer mesh (skin, hair, eyes, shirt, shorts, socks, boots) and its 21-joint skeleton
from MakeHuman's CC0 base mesh. Output: public/assets/player.bin + skin.jpg  (all rest rotations are identity)."""
import json, struct, numpy as np
from collections import defaultdict
C='tools/.cache/'
JN=['hips','spine','chest','neck','head','shL','armL','foreL','handL','shR','armR','foreR','handR','upLegL','legL','footL','toeL','upLegR','legR','footR','toeR']
PAR=[-1,0,1,2,3,2,5,6,7,2,9,10,11,0,13,14,15,0,17,18,19]
HEIGHT=1.82

# ---------- load ----------
V=[];VT=[];F=defaultdict(list);g=''
for l in open(C+'mh_base.obj'):
    if l.startswith('v '):V.append([float(x) for x in l.split()[1:4]])
    elif l.startswith('vt '):VT.append([float(x) for x in l.split()[1:3]])
    elif l.startswith('g '):g=l[2:].strip()
    elif l.startswith('f '):F[g].append([tuple(int(y) if y else 0 for y in (x.split('/')+['0'])[:2]) for x in l.split()[1:]])
V=np.array(V);VT=np.array(VT)
def target(n,w):
    for l in open(C+'tg/%s.target'%n):
        if l[0]=='#' or not l.strip():continue
        a=l.split();V[int(a[0])]+=w*np.array([float(x) for x in a[1:4]])
target('caucasian-male-young',.55);target('african-male-young',.3);target('asian-male-young',.15)
target('universal-male-young-averagemuscle-averageweight',.35);target('universal-male-young-maxmuscle-averageweight',.35);target('universal-male-young-averagemuscle-minweight',.3)
target('male-young-averagemuscle-averageweight-idealproportions',.7)
MORPHS=dict(african=[('african-male-young',.75),('caucasian-male-young',-.55),('asian-male-young',-.15)],asian=[('asian-male-young',.85),('caucasian-male-young',-.55),('african-male-young',-.3)],european=[('caucasian-male-young',.45),('african-male-young',-.3),('asian-male-young',-.15)],
 round=[('head-round',.8)],oval=[('head-oval',.8)],square=[('head-square',.8)],long=[('head-rectangular',.8)],full=[('head-fat-incr',.55)],age=[('head-age-incr',.6)],nosewide=[('nose-scale-horiz-incr',.7),('nose-width1-incr',.5)],nosebig=[('nose-volume-incr',.55),('nose-scale-vert-incr',.45)],hump=[('nose-hump-incr',.8)],
 lips=[('mouth-upperlip-volume-incr',.6),('mouth-lowerlip-volume-incr',.6)],mouth=[('mouth-scale-horiz-incr',.6)],chin=[('chin-prominent-incr',.6),('chin-height-incr',.4),('chin-width-incr',.5)],brow=[('eyebrows-trans-down',.5),('eyebrows-angle-down',.4),('forehead-trans-forward',.35)],cheek=[('l-cheek-bones-incr',.8),('r-cheek-bones-incr',.8)],neck=[('neck-scale-horiz-incr',.8)])
def delta(l):
    d=np.zeros_like(V)
    for n,w in l:
        for q in open(C+'tg/%s.target'%n):
            if q[0]=='#' or not q.strip():continue
            a=q.split();d[int(a[0])]+=w*np.array([float(x) for x in a[1:4]])
    return d
MD={k:delta(l) for k,l in MORPHS.items()}
body=np.arange(13380);lo=V[body,1].min();s=HEIGHT/np.ptp(V[body,1])
V=(V-[0,lo,0])*s
MD={k:d*s for k,d in MD.items()}
# ---------- skeleton ----------
sk=json.load(open(C+'default.mhskel'));B=sk['bones'];J={k:V[v].mean(0) for k,v in sk['joints'].items()}
head=lambda b:J[B[b]['head']];tail=lambda b:J[B[b]['tail']]
own={'root':0,'spine05':0,'spine04':1,'spine03':1,'spine02':2,'spine01':2,'neck01':3,'head':4,'clavicle.L':5,'upperarm01.L':6,'lowerarm01.L':7,'wrist.L':8,
 'clavicle.R':9,'upperarm01.R':10,'lowerarm01.R':11,'wrist.R':12,'upperleg01.L':13,'lowerleg01.L':14,'foot.L':15,'upperleg01.R':17,'lowerleg01.R':18,'foot.R':19}
for sd,i in(('L',16),('R',20)):
    for t in range(1,6):own[f'toe{t}-1.{sd}']=i
def bone(b):
    while b not in own:b=B[b]['parent']
    return own[b]
W=np.zeros((len(V),21));wt=json.load(open(C+'default_weights.mhw'))['weights'];fw={}
for b,l in wt.items():
    a=np.array(l);i=a[:,0].astype(int);np.add.at(W[:,bone(b)],i,a[:,1])
    if b.startswith('finger') or b.startswith('metac'):fw[b]=(i,a[:,1])
JP=np.array([head('upperleg01.L')*.5+head('upperleg01.R')*.5,head('spine04'),head('spine02'),head('neck01'),head('head'),head('clavicle.L'),head('upperarm01.L'),head('lowerarm01.L'),head('wrist.L'),
 head('clavicle.R'),head('upperarm01.R'),head('lowerarm01.R'),head('wrist.R'),head('upperleg01.L'),head('lowerleg01.L'),head('foot.L'),head('toe2-1.L'),head('upperleg01.R'),head('lowerleg01.R'),head('foot.R'),head('toe2-1.R')])
JP[0,0]=0
# helper shells have no weights of their own in places: borrow from nearest body vertex
from scipy.spatial import cKDTree
tree=cKDTree(V[:13380]);bad=np.where(W.sum(1)<.5)[0];W[bad]=W[tree.query(V[bad])[1]]
W/=W.sum(1,keepdims=True)
# ---------- relaxed fingers ----------
from scipy.spatial.transform import Rotation as Ro
for sd in 'LR':
    palm=np.cross(head(f'finger2-1.{sd}')-head(f'wrist.{sd}'),head(f'finger5-1.{sd}')-head(f'wrist.{sd}'));palm/=np.linalg.norm(palm)
    if sd=='L':palm=-palm       # palm normal pointing out of the palm on both hands
    V0=V.copy();acc=np.zeros_like(V);tot=np.zeros(len(V))
    for f in range(1,6):
        M=[]
        for k in range(1,4):
            b=f'finger{f}-{k}.{sd}';d=tail(b)-head(b);d/=np.linalg.norm(d);ax=np.cross(d,palm);ax/=np.linalg.norm(ax)
            ang=(.16 if f==1 else [.38,.62,.42][k-1]+.06*(f-2))
            r=Ro.from_rotvec(ax*ang);p=head(b);L=(r,p);M.append(L)
            i,w=fw[b];x=V0[i]
            for (r2,p2) in reversed(M):x=r2.apply(x-p2)+p2
            acc[i]+=x*w[:,None];tot[i]+=w
    m=tot>1e-6;V[m]=V0[m]*(1-np.clip(tot[m],0,1))[:,None]+acc[m]*(np.clip(tot[m],0,1)/tot[m])[:,None]

_t=np.clip((V[:,1]-(JP[3,1]-.015))/.07,0,1);_t=(_t*_t*(3-2*_t))*(np.abs(V[:,0])<.14)
MD={k:d*_t[:,None] for k,d in MD.items()}
# ---------- mesh helpers ----------
def grab(groups,fmask=None):
    q=[f for g in groups for f in F[g]];key={};P=[];tri=[]
    for f in q:
        ids=[]
        for c in f:
            if c not in key:key[c]=len(P);P.append(c)
            ids.append(key[c])
        for k in range(1,len(ids)-1):tri.append((ids[0],ids[k],ids[k+1]))
    P=np.array(P);v=P[:,0]-1
    return dict(b=v,p=V[v].copy(),w=W[v].copy(),uv=VT[np.maximum(P[:,1]-1,0)].copy(),t=np.array(tri),a=np.zeros((len(v),4)))
def clip(m,f):
    """keep the part of the mesh where f>=0, cutting triangles exactly"""
    X=np.hstack([m['p'],m['w'],m['uv'],m['a']]);X=[*X];f=list(f);cut={};T=[]
    def mid(a,b):
        k=(min(a,b),max(a,b))
        if k not in cut:
            u=f[a]/(f[a]-f[b]);cut[k]=len(X);X.append(X[a]*(1-u)+X[b]*u);f.append(0.)
        return cut[k]
    for t in m['t']:
        poly=[]
        for i in range(3):
            a,b=t[i],t[(i+1)%3]
            if f[a]>=0:poly.append(a)
            if (f[a]>=0)!=(f[b]>=0):poly.append(mid(a,b))
        for k in range(1,len(poly)-1):T.append((poly[0],poly[k],poly[k+1]))
    X=np.array(X);T=np.array(T);T=T[(T[:,0]!=T[:,1])&(T[:,1]!=T[:,2])&(T[:,0]!=T[:,2])];u,inv=np.unique(T,return_inverse=True);X=X[u]
    return dict(p=X[:,:3],w=X[:,3:24],uv=X[:,24:26],a=X[:,26:30],t=inv.reshape(-1,3))
def weld(m):
    k=np.round(m['p']*2e4).astype(int);_,i,inv=np.unique(k,axis=0,return_index=True,return_inverse=True);inv=inv.ravel()
    t=inv[m['t']];t=t[(t[:,0]!=t[:,1])&(t[:,1]!=t[:,2])&(t[:,0]!=t[:,2])]
    return dict(p=m['p'][i],w=m['w'][i],uv=m['uv'][i],a=m['a'][i],t=t)
def normals(p,t):
    n=np.zeros_like(p);fn=np.cross(p[t[:,1]]-p[t[:,0]],p[t[:,2]]-p[t[:,0]])
    for k in range(3):np.add.at(n,t[:,k],fn)
    return n/np.maximum(np.linalg.norm(n,axis=1,keepdims=True),1e-12)
def posnormals(m):
    w=weld(m);n=normals(w['p'],w['t']);return n[cKDTree(w['p']).query(m['p'])[1]]
def smooth(m,it,lam=.5):
    n=len(m['p']);e=np.unique(np.sort(np.vstack([m['t'][:,[0,1]],m['t'][:,[1,2]],m['t'][:,[2,0]]]),1),axis=0)
    cnt=defaultdict(int)
    for t in m['t']:
        for a,b in((0,1),(1,2),(2,0)):cnt[(min(t[a],t[b]),max(t[a],t[b]))]+=1
    bd=np.zeros(n,bool)
    for (a,b),c in cnt.items():
        if c==1:bd[a]=bd[b]=True
    be=np.array([bd[a] and bd[b] and cnt[(a,b)]==1 for a,b in e])
    for _ in range(it):
        s=np.zeros((n,3));d=np.zeros(n)
        for q,mk in((e,None),):
            for a,b in((0,1),(1,0)):
                ok=~bd[q[:,a]]|be
                np.add.at(s,q[ok,a],m['p'][q[ok,b]]);np.add.at(d,q[ok,a],1)
        m['p']=np.where(d[:,None]>0,m['p']*(1-lam)+lam*s/np.maximum(d,1)[:,None],m['p'])
    return m
def subdiv(m):
    X=np.hstack([m['p'],m['w'],m['uv'],m['a']]);t=m['t'];E=np.sort(np.vstack([t[:,[0,1]],t[:,[1,2]],t[:,[2,0]]]),1)
    u,inv=np.unique(E,axis=0,return_inverse=True);inv=inv.ravel()+len(X);k=len(t);a,b,c=inv[:k],inv[k:2*k],inv[2*k:]
    X=np.vstack([X,(X[u[:,0]]+X[u[:,1]])/2]);T=np.vstack([np.c_[t[:,0],a,c],np.c_[a,t[:,1],b],np.c_[c,b,t[:,2]],np.c_[a,b,c]])
    return dict(p=X[:,:3],w=X[:,3:24],uv=X[:,24:26],a=X[:,26:30],t=T)
def axis_t(p,a,b):d=b-a;return ((p-a)@d)/(d@d)
# parametric positions
def armt(p):return np.where(p[:,0]>0,axis_t(p,JP[6],JP[7]),axis_t(p,JP[10],JP[11]))
def legt(p):return np.where(p[:,0]>0,axis_t(p,JP[13],JP[14]),axis_t(p,JP[17],JP[18]))
def shint(p):return np.where(p[:,0]>0,axis_t(p,JP[14],JP[15]),axis_t(p,JP[18],JP[19]))
isarm=lambda m:(m['w'][:,[6,7,8,10,11,12]].sum(1)>.5)
hipY=JP[13,1];neckY=JP[3,1]
SLEEVE=.66;SHORT=.70;SOCK=.13
tights=weld(grab(['helper-tights']))
def loose(m,off):m['p']=m['p']+normals(m['p'],m['t'])*(off if np.isscalar(off) else off[:,None]);return m

# shirt: torso + sleeves, untucked
aw=lambda m:m['w'][:,[6,7,8]].sum(1)+m['w'][:,[10,11,12]].sum(1)
sh=clip(tights,np.where(aw(tights)>.5,SLEEVE-armt(tights['p']),1.));sh=clip(sh,sh['p'][:,1]-(hipY-.035))
sh=subdiv(smooth(sh,5));sh=smooth(sh,2)
lw=sh['w'][:,13:].sum(1);sh['w'][:,0]+=lw*.8;sh['w'][:,13:]*=.2   # the hem hangs from the waist, not the thighs
p=sh['p'];h=np.clip((JP[2,1]-p[:,1])/(JP[2,1]-hipY),0,1);A=np.clip(aw(sh),0,1);T=np.clip(armt(p),0,1)
loose(sh,.007+.012*h*(1-A)+.017*A*T+.004)
col=np.linalg.norm((sh['p']-[0,neckY+.015,JP[3,2]])*[1,1.2,1],axis=1)
# collar line: open the neck slightly
sh=clip(sh,np.linalg.norm((sh['p']-[0,neckY+.045,JP[3,2]+.012])*[1.0,1.0,1.0],axis=1)-.083)
d=np.linalg.norm((sh['p']-[0,neckY+.045,JP[3,2]+.012]),axis=1)-.083
sh['a'][:,0]=np.clip(d/.05,0,1);sh['a'][:,1]=np.where(aw(sh)>.35,np.clip((SLEEVE-armt(sh['p']))/.2,0,1),1);sh['a'][:,2]=np.clip((sh['p'][:,1]-sh['p'][:,1].min())/.06,0,1)
# shorts
so=clip(tights,(JP[1,1]+.0)-tights['p'][:,1]);so=clip(so,np.where(so['p'][:,1]<hipY,SHORT-legt(so['p']),1.)) 
so=subdiv(smooth(so,6));so=smooth(so,2);t=np.clip(legt(so['p']),0,1);loose(so,.007+.006*(so['p'][:,1]<hipY+.05))
for i,(a,b) in enumerate(((13,14),(17,18))):
    m=(so['p'][:,0]>0)==(i==0);d=JP[b]-JP[a];q=JP[a]+t[:,None]*d;r=so['p']-q;r-=np.outer(r@d/(d@d),d);r[:,0]*=np.where(np.sign(r[:,0])==(1 if i==0 else -1),1,.35)
    so['p']+=np.where(m[:,None],r*(.34*t**1.3)[:,None],0)
so['a'][:,0]=1;so['a'][:,1]=np.clip((SHORT-legt(so['p']))/.15,0,1);so['a'][:,2]=1
bod=grab(['body']);N=posnormals(bod)
# socks: calf surface, slightly inflated
ft=tights
sk_=clip(ft,np.where(ft['p'][:,1]<hipY-.2,shint(ft['p'])-SOCK,-1.));sk_=clip(sk_,sk_['p'][:,1]-.075)
sk_=subdiv(sk_);loose(sk_,.0035);sk_['a'][:,1]=np.clip((shint(sk_['p'])-SOCK)/.25,0,1);sk_['a'][:,0]=sk_['a'][:,2]=1
# boots
bo=clip(ft,.098+.02*np.clip((-ft['p'][:,2]+JP[15,2])/.05,-1,1)-ft['p'][:,1]);bo=subdiv(smooth(bo,3));bo=smooth(bo,2);loose(bo,.0065)
y=bo['p'][:,1];bo['p'][:,1]=np.where(y<.012,.0+(y-y.min())*.25,y);bo['a'][:,0]=np.clip(bo['p'][:,1]/.1,0,1);bo['a'][:,1:3]=1
# skin: head/neck, arms below sleeve, legs between shorts and socks
P=bod['p'];arm=aw(bod)>.5;keep=np.where(arm,armt(P)-(SLEEVE-.14),np.where(P[:,1]>neckY-.07,1.,np.where(P[:,1]<hipY,np.minimum(legt(P)-(SHORT-.07),SOCK+.05-shint(P)),-1.)))
bod['n']=N
torso=~arm&(P[:,1]>hipY);keep=np.where(torso,P[:,1]-(neckY-.06),keep)
keepf=(keep[bod['t']]>0).all(1);bod['t']=bod['t'][keepf]
# drop the hidden shoulder strip
c=P[bod['t']].mean(1);r=np.linalg.norm(c[:,[0,2]]-[0,JP[3,2]],axis=1);ia=arm[bod['t']].all(1);bod['t']=bod['t'][ia|(c[:,1]<hipY)|((r<.13)|((c[:,1]>neckY+.0)&(r<.2)&(np.abs(c[:,0])<.06)&(c[:,2]>JP[3,2])))|(c[:,1]>neckY+.06)]
# ---------- skin masks painted per texel in UV space ----------
S=2048
def raster(m):
    pos=np.full((S,S,3),np.nan);uv=m['uv']*[S,-S]+[0,S]
    for t in m['t']:
        a,b,c=uv[t];x0,y0=np.floor(np.minimum(np.minimum(a,b),c)-1).astype(int);x1,y1=np.ceil(np.maximum(np.maximum(a,b),c)+1).astype(int)
        x0,y0=max(x0,0),max(y0,0);x1,y1=min(x1,S-1),min(y1,S-1);X,Y=np.meshgrid(np.arange(x0,x1+1)+.5,np.arange(y0,y1+1)+.5)
        D=(b[0]-a[0])*(c[1]-a[1])-(c[0]-a[0])*(b[1]-a[1])
        if abs(D)<1e-9:continue
        u=((X-a[0])*(c[1]-a[1])-(c[0]-a[0])*(Y-a[1]))/D;v=((b[0]-a[0])*(Y-a[1])-(X-a[0])*(b[1]-a[1]))/D
        k=(u>=-.08)&(v>=-.08)&(u+v<=1.08);p=m['p'][t];q=p[0]+u[...,None]*(p[1]-p[0])+v[...,None]*(p[2]-p[0])
        pos[y0:y1+1,x0:x1+1][k]=q[k]
    return pos
pos=raster(bod);ok=~np.isnan(pos[...,0]);pp=np.nan_to_num(pos)
eyeL=V[14598:14670].mean(0);eyeR=V[14670:14742].mean(0);mouth=(J['oris05____head'] if 'oris05____head' in J else V[15060:15128].mean(0))
top=V[body,1].max();x,y,z=pp[...,0],pp[...,1],pp[...,2];ax=np.abs(x);ey=eyeL[1];ex=eyeL[0]
from scipy.ndimage import gaussian_filter,zoom
rng=np.random.default_rng(4);nz=lambda s:(lambda q:(q-q.mean())/q.std())(gaussian_filter(rng.standard_normal((S,S)),s,mode='wrap'))
n1,n2,n3=nz(1.2),nz(6),nz(30);ss=lambda a,b,v:(lambda t:t*t*(3-2*t))(np.clip((v-a)/(b-a),0,1))
faceZ=eyeL[2]
# brows
bx=(ax-ex)/.026;by=y-(ey+.0225+.004*(1-bx**2)-.003*np.maximum(bx,0));brow=ss(1.05,.75,np.abs(bx))*ss(.0062,.003,np.abs(by))*(z>faceZ-.03)
# hairline on the scalp
fr=ey+.062-.012*ss(.02,.05,ax);side=ey+.02;back=ey-.055;zf=ss(faceZ-.075,faceZ-.02,z);zb=ss(faceZ-.13,faceZ-.17,z)
line=fr*zf+(1-zf)*(side*(1-zb)+back*zb);hair=ss(-.008,.012,y-line+.0025*n2)*(y>back-.02)
stub=ss(.012,-.03,y-(mouth[1]+.012))*ss(mouth[1]-.075,mouth[1]-.05,y)*ss(faceZ-.09,faceZ-.05,z)*(ax<.075)
stub=np.maximum(stub,ss(.030,.02,ax)*ss(.009,.003,np.abs(y-mouth[1]-.017))*(z>faceZ))
lipd=((ax/.026)**2+((y-mouth[1])/.0095)**2);lips=ss(1.15,.75,lipd)*(z>faceZ-.005);stub*=(1-lips)
brow0,hair0,stub0=brow*.9*(.8+.2*n1),hair*.95,np.clip(stub*(.86+.2*n1),0,1)
red=.55*lips+.25*ss(.03,.0,np.hypot(ax-.036,y-(ey-.04)))*(z>faceZ-.03)+.3*ss(.017,.004,np.hypot(ax,y-(ey-.043)))*(z>faceZ)
dark=.35*ss(.02,.008,np.hypot((ax-ex)*.7,(y-ey)*1.4))*(z>faceZ-.03)
lum=.5+.030*n1+.035*n2+.05*n3-.14*dark-.1*lips
hm=np.maximum(np.maximum(brow*.9*(.8+.2*n1),hair*.95),stub*(.24+.1*n1))
img=np.stack([lum,red,np.clip(hm,0,1)],-1);img[~ok]=[.5,0,0]
from PIL import Image
img[...,2]=0
Image.fromarray((np.clip(img,0,1)*255).astype(np.uint8)).save('public/assets/skin.jpg',quality=88)
m2=np.stack([brow0,hair0,stub0],-1);m2[~ok]=0;Image.fromarray((np.clip(m2,0,1)*255).astype(np.uint8)).resize((1024,1024),Image.LANCZOS).save('public/assets/hair.jpg',quality=90,subsampling=0)
# ---------- hair shells: one mesh per style ----------
hp=P;hz=hp[:,2];hy=hp[:,1];hx=np.abs(hp[:,0]);zf=ss(faceZ-.075,faceZ-.02,hz);zb=ss(faceZ-.13,faceZ-.17,hz)
ctr=np.array([0,ey+.035,faceZ-.085])
def shell(side,back,front,thick,ears=True,relax=1,push=None):
    ln=(ey+front-.012*ss(.02,.05,hx))*zf+(1-zf)*((ey+side)*(1-zb)+(ey+back)*zb)
    m=dict(p=bod['p'],w=bod['w'],uv=bod['uv'],a=bod['a'].copy(),t=bod['t']);f=np.where(hy>ey-.12,hy-ln,-1);f=np.where(~arm,f,-1)
    if ears:f=np.where((hx>.074)&(hy<ey+.03),-1,f)
    else:f=np.where((hz>faceZ-.062)&(hy<ey+.045),-1,f)
    m['a'][:,3]=f;m=clip(m,f);m=weld(m);m=subdiv(m);f=m['a'][:,3];m=smooth(m,relax);n=normals(m['p'],m['t']);m['p']=m['p']+n*(.001+thick(m['p'],f))[:,None]
    if push is not None:m['p']=push(m['p'],f)
    m['a'][:,0]=np.clip(f/.02,0,1);m['a'][:,1:3]=1;m['uv']=np.c_[m['p'][:,0]*8,m['p'][:,2]*8+m['p'][:,1]*4];return m
up=lambda p:ss(ey+.05,ey+.09,p[:,1]);grow=lambda p,f:ss(0,.045,f)*(.35+.65*ss(ey+.03,ey+.085,p[:,1]))
sweep=lambda k,z:(lambda p,f:p+np.array([0,k,z])*(ss(0,.045,f)*up(p))[:,None])
def ball(m,c,r,w):
    """a bun: a sphere that rides on the head"""
    U,Vv=np.meshgrid(np.linspace(0,2*np.pi,17),np.linspace(0,np.pi,11));q=np.c_[(np.sin(Vv)*np.cos(U)).ravel(),np.cos(Vv).ravel(),(np.sin(Vv)*np.sin(U)).ravel()]*r+c;T=[]
    for i in range(10):
        for j in range(16):a=i*17+j;T+=[(a,a+1,a+17),(a+1,a+18,a+17)]
    k=len(m['p']);W1=np.zeros((len(q),21));W1[:,4]=1;A=np.ones((len(q),4))
    return dict(p=np.vstack([m['p'],q]),w=np.vstack([m['w'],W1]),uv=np.vstack([m['uv'],np.zeros((len(q),2))]),a=np.vstack([m['a'],A]),t=np.vstack([m['t'],np.array(T)[:,[0,2,1]]+k]))
HAIR=dict(
 short=shell(.03,-.045,.064,lambda p,f:.015*grow(p,f),push=sweep(.0036,.003)),
 crop=shell(.05,.0,.066,lambda p,f:.0225*ss(0,.03,f)*ss(ey+.055,ey+.085,p[:,1]),push=sweep(.012,.001)),
 medium=shell(.0,-.085,.052,lambda p,f:.021*ss(-.002,.035,f)*(.75+.25*up(p)),ears=False,relax=9,push=lambda p,f:p+np.array([0,.004,-.004])*(up(p))[:,None]),
 afro=shell(.024,-.05,.062,lambda p,f:0*f,relax=2,push=lambda p,f:p+(p-ctr)/np.linalg.norm(p-ctr,axis=1,keepdims=True)*(.046*np.sqrt(np.clip(f/.05,0,1)))[:,None]),
 bun=ball(shell(.022,-.05,.066,lambda p,f:.0065*ss(0,.03,f),relax=2),np.array([0,ey+.078,faceZ-.192]),.031,0))
ey_=grab(['helper-l-eye','helper-r-eye']);c=np.where(ey_['p'][:,:1]>0,eyeL,eyeR);ey_['uv']=(ey_['p']-c)[:,:2]/.0145;ey_['a'][:,0]=(ey_['p'][:,2]>c[:,2])
HT=cKDTree(V[:13380])
for k in HAIR:
    d,i=HT.query(HAIR[k]['p'],k=5);w=1/(d+.004);HAIR[k]['mix']=(i,w/w.sum(1,keepdims=True))
# ---------- write ----------
bod['uv'][:,1]=1-bod['uv'][:,1]
parts=dict(skin=bod,eyes=ey_,**{'hair_'+k:m for k,m in HAIR.items()},shirt=sh,shorts=so,socks=sk_,boots=bo);buf=b'';hd=dict(joints=JN,parents=PAR,rest=JP.round(5).tolist(),morphs=list(MORPHS),parts={})
def put(a):
    global buf
    o=len(buf);buf+=a.tobytes();buf+=b'\0'*(-len(buf)%4);return o
for k,m in parts.items():
    n=m.get('n');n=posnormals(m) if n is None else n
    if k in('shirt','shorts','socks','boots'):m['uv']=np.c_[m['p'][:,0],m['p'][:,1]]
    u,inv=np.unique(m['t'],return_inverse=True);w=m['w'][u];i=np.argsort(-w,1)[:,:4];w=np.take_along_axis(w,i,1);w/=w.sum(1,keepdims=True)
    hd['parts'][k]=dict(n=len(u),t=len(m['t']),pos=put(m['p'][u].astype('<f4')),nor=put(n[u].astype('<f4')),uv=put(m['uv'][u].astype('<f4')),si=put(i.astype('<u1')),sw=put(w.astype('<f4')),aux=put((np.clip(m['a'][u],0,1)*255).astype('<u1')),idx=put(inv.reshape(-1).astype('<u4')))
    if k=='skin' or k=='eyes' or k.startswith('hair_'):
        D=[(MD[q][m['b']] if 'b' in m else (MD[q][m['mix'][0]]*m['mix'][1][...,None]).sum(1)) for q in MORPHS]
        NN=[]
        for d in D:q=dict(m);q['p']=m['p']+d;NN.append(posnormals(q)-n)
        D=np.array(D)[:,u];NN=np.array(NN)[:,u];hv=np.where(np.abs(D).max((0,2))>2e-5)[0];mx=float(np.abs(D).max());NN=np.clip(NN[:,hv],-1,1)
        hd['parts'][k].update(mn=len(hv),mscale=mx/32767,mi=put(hv.astype('<u2')),mp=put(np.round(D[:,hv]/mx*32767).astype('<i2')),md=put(np.round(NN*127).astype('i1')))
    print(k,len(u),len(m['t']),m['p'][u].min(0).round(2),m['p'][u].max(0).round(2))
h=json.dumps(hd,separators=(',',':')).encode();h+=b' '*(-len(h)%4)
open('public/assets/player.bin','wb').write(struct.pack('<I',len(h))+h+buf)
json.dump(dict(names=JN,parents=PAR,rest=JP.tolist()),open('tools/.cache/skel.json','w'))
for a,b in zip(JN,JP.round(3).tolist()):print(a,b)
