"""CMU mocap (BVH) -> public/assets/motion.bin : 60 fps retargeted, foot-cleaned clips for motion matching.
Two kinds: real captured clips (starts, stops, cuts, shuffles...) and seamless cycles extracted from real runs/walks,
which are speed-scaled and bent along arcs. Both warps act on world space, so a planted foot stays planted."""
import json,struct,sys,numpy as np
from scipy.spatial.transform import Rotation as Ro, Slerp
from scipy.ndimage import gaussian_filter1d as gf
sys.path.insert(0,'tools');from bvh import load,fk
C='tools/.cache/';SK=json.load(open(C+'skel.json'));JN,PAR,JP=SK['names'],SK['parents'],np.array(SK['rest']);NJ=21;FPS=60
OFF=np.array([JP[i]-(JP[PAR[i]] if PAR[i]>=0 else 0) for i in range(NJ)])
SRC=['Hips','LowerBack','Spine1','Neck1','Head','LeftShoulder','LeftArm','LeftForeArm','LeftHand','RightShoulder','RightArm','RightForeArm','RightHand','LeftUpLeg','LeftLeg','LeftFoot','LeftToeBase','RightUpLeg','RightLeg','RightFoot','RightToeBase']
def _r(a,k):
    a=np.asarray(a,float);v=np.zeros(a.shape+(3,));v[...,k]=a;return Ro.from_rotvec(v)
RY=lambda a:_r(a,1)
RZ=lambda a:_r(a,2)
unit=lambda v:v/np.linalg.norm(v)
def frame(d,ax):
    d=unit(d);ax=unit(ax-d*(ax@d));return np.stack([d,ax,np.cross(d,ax)],1)
def align(d1,a1,d2,a2):return Ro.from_matrix(frame(d2,a2)@frame(d1,a1).T)
CAL={}
def flex(Q,a,b,da,db,n):
    v=Q[n[a]].inv().apply(np.cross(Q[n[a]].apply(da),Q[n[b]].apply(db)));return unit(v.sum(0))
def calibrate(J,Q,n):
    o=lambda c:J[n[c]]['o'];A=[Ro.identity()]*NJ;off=lambda i:OFF[i]
    for s,k,side in(('Left',0,1),('Right',4,-1)):
        ar,fo,ha=6+k,7+k,8+k;da,df=o(s+'ForeArm'),o(s+'Hand');ax=flex(Q,s+'Arm',s+'ForeArm',da,df,n);mx=np.cross(off(fo),off(ha))
        A[ar]=align(off(fo),mx,da,ax);A[fo]=align(off(ha),mx,df,ax);A[ha]=A[fo]
        u=13+k;dt,ds=o(s+'Leg'),o(s+'Foot');kx=flex(Q,s+'UpLeg',s+'Leg',dt,ds,n)
        A[u]=align(off(u+1),np.array([1.,0,0]),dt,kx);A[u+1]=align(off(u+2),np.array([1.,0,0]),ds,kx)
        A[u+2]=align(off(u+3),np.array([1.,0,0]),o(s+'ToeBase'),np.array([1.,0,0]));A[u+3]=A[u+2]
    leg=lambda P,s:np.linalg.norm(o(s+'Leg'))+np.linalg.norm(o(s+'Foot'))
    mh=np.linalg.norm(OFF[14])+np.linalg.norm(OFF[15]);return A,mh/leg(None,'Left')
def gfk(root,G):
    P=[None]*NJ
    for i in range(NJ):P[i]=root if i==0 else P[PAR[i]]+G[PAR[i]].apply(OFF[i])
    return P
def sm(v,s):return gf(v,s,axis=0,mode='nearest')
def raw(name,a=0,b=None):
    J,M=load(C+f'cmu/{name}.bvh');M=M[1:];M=M[::2]
    a=int(a*FPS);b=len(M) if b is None else int(b*FPS);M=M[a:b]
    P,Q=fk(J,M);n={j['n']:i for i,j in reversed(list(enumerate(J)))};sub=name.split('_')[0]
    if sub not in CAL:
        ref={'10':'10_05','11':'11_01','102':'102_30','104':'104_53','127':'127_06','141':'141_03','143':'143_42','16':'16_56','35':'35_20','09':'09_01','38':'38_03','69':'69_01','08':'08_01','105':'105_29'}.get(sub,name)
        J2,M2=load(C+f'cmu/{ref}.bvh');P2,Q2=fk(J2,M2[1::4]);CAL[sub]=calibrate(J2,Q2,{j['n']:i for i,j in reversed(list(enumerate(J2)))})
    A,k=CAL[sub];G=[Q[n[SRC[i]]]*A[i] for i in range(NJ)]
    root=(P[n['LeftUpLeg']]+P[n['RightUpLeg']])*.5*k
    # actors often watched the floor: level the average gaze, keep the movement around it
    p=np.arcsin(np.clip(G[4].apply([0,0,1])[:,1].mean(),-1,1));e=np.clip(p+.06,-.6,.6);G[4]=G[4]*Ro.from_rotvec([e,0,0]);G[3]=G[3]*Ro.from_rotvec([e*.5,0,0])
    return root,G
# ---- foot handling ----
REST_TOE,REST_ANK=JP[16,1],JP[15,1]
def contacts(P,fps=FPS):
    r=[]
    for t,a in((16,15),(20,19)):
        v=np.linalg.norm(np.gradient(P[t],axis=0)*fps,axis=1);v=gf(v,1.2);h=P[t][:,1]-REST_TOE
        c=(v<1.15)&(h<.055);
        # close 2-frame holes, drop blips
        for i in range(2,len(c)-2):
            if not c[i] and c[i-2:i].any() and c[i+1:i+3].any():c[i]=True
        i=0
        while i<len(c):
            if c[i]:
                j=i
                while j<len(c) and c[j]:j+=1
                if j-i<3:c[i:j]=False
                i=j
            else:i+=1
        r.append(c)
    return r
def ground(root,G):
    P=gfk(root,G);m=np.minimum(np.minimum(P[16][:,1]-REST_TOE,P[20][:,1]-REST_TOE),np.minimum(P[15][:,1]-REST_ANK,P[19][:,1]-REST_ANK))
    root=root.copy();root[:,1]-=np.percentile(m,12);return root
def ik(root,G,side,ankle,footG,knee=None):
    """two-bone leg IK, vectorised; keeps the knee plane of the source pose"""
    u=13+4*side;P=gfk(root,G);hip=P[u];L1,L2=np.linalg.norm(OFF[u+1]),np.linalg.norm(OFF[u+2])
    d=ankle-hip;D=np.linalg.norm(d,axis=1);L=L1+L2;da=.965*L;m=.998*L-da;Dc=np.where(D>da,da+m*(1-np.exp(-(D-da)/m)),np.maximum(D,.25));dn=d/D[:,None]
    kn=P[u+1]-hip;pole=kn-dn*np.sum(kn*dn,1)[:,None];hinge=np.cross(dn,G[u].apply([1,0,0]));pole=pole+hinge*.07 if knee is None else np.tile(np.asarray(knee,float),(len(root),1));pole-=dn*np.sum(pole*dn,1)[:,None];pole/=np.linalg.norm(pole,axis=1)[:,None]
    ca=np.clip((L1**2+Dc**2-L2**2)/(2*L1*Dc),-1,1);knee=hip+dn*(ca*L1)[:,None]+pole*(np.sqrt(1-ca**2)*L1)[:,None];ank=hip+dn*Dc[:,None]
    def swing(Gb,frm,to):
        f=frm/np.linalg.norm(frm,axis=1)[:,None];t=to/np.linalg.norm(to,axis=1)[:,None];ax=np.cross(f,t);s=np.linalg.norm(ax,axis=1);c=np.sum(f*t,1);an=np.arctan2(s,c);return Ro.from_rotvec(ax/np.maximum(s,1e-9)[:,None]*an[:,None])*Gb
    G=list(G);G[u]=swing(G[u],P[u+1]-hip,knee-hip);G[u+1]=swing(G[u+1],G[u+1].apply(OFF[u+2]),ank-knee)
    if footG is not None:
        rel=G[u+2].inv()*G[u+3];G[u+2]=footG;G[u+3]=footG*rel
    return G
def clean(root,G,cyc=False):
    """make planted toes truly still and keep soles out of the ground"""
    P=gfk(root,G);cs=contacts(P)
    # sink the pelvis smoothly wherever a planted leg would otherwise over-extend
    R=.972*(np.linalg.norm(OFF[14])+np.linalg.norm(OFF[15]));need=np.zeros(len(root))
    for sd,a in enumerate((15,19)):
        d=P[a]-P[13+4*sd];fl=np.hypot(d[:,0],d[:,2]);need=np.maximum(need,np.where(cs[sd],np.clip(-d[:,1]-np.sqrt(np.maximum(R*R-fl**2,.04)),0,.09),0))
    from scipy.ndimage import maximum_filter1d
    root=root.copy();root[:,1]-=gf(maximum_filter1d(need,9),3);P=gfk(root,G)
    for sd,(t,a) in enumerate(((16,15),(20,19))):
        c=cs[sd];T=len(c);d=np.zeros((T,3));w=np.zeros(T);i=0
        while i<T:
            if c[i]:
                j=i
                while j<T and c[j]:j+=1
                tgt=np.median(P[t][i:j],0);tgt[1]=min(max(tgt[1],REST_TOE-.004),REST_TOE+.008);d[i:j]=tgt-P[t][i:j];w[i:j]=1
                for q in range(1,7):
                    f=.5+.5*np.cos(np.pi*q/7)
                    if i-q>=0 and not c[i-q] and w[i-q]<f:d[i-q]=(tgt-P[t][i])*f;w[i-q]=f
                    if j-1+q<T and not c[j-1+q] and w[j-1+q]<f:d[j-1+q]=(tgt-P[t][j-1])*f;w[j-1+q]=f
                i=j
            else:i+=1
        ny=P[t][:,1]+d[:,1];d[:,1]+=np.maximum(REST_TOE-.004-ny,0);ay=P[a][:,1]+d[:,1];d[:,1]+=np.maximum(REST_ANK-.012-ay,0)*.9
        G=ik(root,G,sd,P[a]+d,G[a])
    return root,G,cs
MIR=[0,1,2,3,4,9,10,11,12,5,6,7,8,17,18,19,20,13,14,15,16]
def mq(r):return Ro.from_quat(r.as_quat()*[1,-1,-1,1])
def mirror(root,G):return root*[-1,1,1],[mq(G[MIR[i]]) for i in range(NJ)]
# ---- root (what the game moves) ----
def make_root(root,G,sig=.13):
    f=G[0].apply([0,0,1]);f=sm(np.c_[f[:,0],f[:,2]]/np.maximum(np.hypot(f[:,0],f[:,2]),1e-6)[:,None],sig*FPS)
    return np.c_[sm(root[:,0],.09*FPS),sm(root[:,2],.09*FPS)],np.unwrap(np.arctan2(f[:,0],f[:,1]))
CL=[];DATA=[]
def emit(name,root,G,cs,tag,loop=False,src='',tr=None):
    pos,yaw=tr[:2] if tr else make_root(root,G);T=len(root);iy=RY(-yaw)
    v=np.gradient(pos,axis=0)*FPS if not loop else tr[2];w=np.gradient(yaw)*FPS if not loop else tr[3]
    lv=iy.apply(np.c_[v[:,0],np.zeros(T),v[:,1]]);hip=iy.apply(root-np.c_[pos[:,0],np.zeros(T),pos[:,1]])
    q=np.zeros((T,NJ,4))
    for i in range(NJ):q[:,i]=((iy*G[0]) if i==0 else (G[PAR[i]].inv()*G[i])).as_quat()
    q*=np.where(q[...,3:]<0,-1,1)
    CL.append(dict(name=name,start=sum(len(d[0]) for d in DATA),n=T,loop=loop,tag=tag,src=src));DATA.append((np.c_[lv[:,0],lv[:,2],w],hip,q,np.c_[cs[0],cs[1]]))
def rs(root,G,f):
    """resample in time (f>1 = faster)"""
    T=len(root);t=np.arange(0,T-1,f);k=np.arange(T);return np.stack([np.interp(t,k,root[:,i]) for i in range(3)],1),[Slerp(k,g)(t) for g in G]
def stride(root,G,s):
    """scale travel; feet scale with it in world space so plants stay planted"""
    if s==1:return root,G
    P=gfk(root,G);r=root*[s,1,s];r[:,1]-=.018*max(s-1,0)*2
    for sd,a in((0,15),(1,19)):G=ik(r,G,sd,P[a]*[s,1,s]+0*r,G[a])
    return r,G
def real(name,tag,a=0,b=None,var=((1,1),)):
    r0,G0=raw(name,a,b);r0=ground(r0,G0)
    for f,s in var:
        r,G=rs(r0,G0,f);r,G=stride(r,G,s);r,G,cs=clean(r,G);emit(f'{name}@{f*s:.2f}',r,G,cs,tag,src=name)
# ---- cycles ----
def cycle(name,a=0,b=None,lo=.5,hi=1.35):
    root,G=raw(name,a,b);root=ground(root,G);pos,yaw=make_root(root,G,.25);T=len(root)
    iy=RY(-yaw);P=gfk(root,G);L=np.hstack([iy.apply(P[j]-np.c_[pos[:,0],np.zeros(T),pos[:,1]]) for j in(0,15,16,19,20,14,18,7,11,8,12)]);X=np.hstack([L,np.gradient(L,axis=0)*FPS*.08])
    best=(9e9,0,0)
    for i in range(4,T-int(lo*FPS)-4):
        for j in range(i+int(lo*FPS),min(T-4,i+int(hi*FPS))):
            d=np.linalg.norm(X[i]-X[j])+ .0*(j-i)
            if d<best[0]:best=(d,i,j)
    d,i,j=best;n=j-i;dy=yaw[j]-yaw[i];sp=np.linalg.norm(pos[j]-pos[i])/n*FPS
    # local (heading-free) cycle with the seam error spread over the whole cycle
    u=np.arange(n)/n;head=np.arctan2(*(pos[j]-pos[i]));loc=[];face=RY(-(yaw[i:j]))
    hp=(face.apply(root[i:j]-np.c_[pos[i:j,0],np.zeros(n),pos[i:j,1]]));hj=RY(-yaw[j]).apply(root[j]-[pos[j,0],0,pos[j,1]]);hp+=u[:,None]*(hp[0]-hj)
    g=[]
    for k in range(NJ):
        L=(face*G[0][i:j]) if k==0 else G[PAR[k]][i:j].inv()*G[k][i:j];e=(RY(-yaw[j])*G[0][j]) if k==0 else G[PAR[k]][j].inv()*G[k][j]
        g.append(L*Ro.from_rotvec((e.inv()*L[0]).as_rotvec()[None]*u[:,None]))
    s=np.linalg.norm(np.diff(pos[i:j+1],axis=0),axis=1);s=s/s.mean();s=1+(s-1)*.6
    print(f'  cycle {name} {n/FPS:.2f}s {sp:.2f}m/s seam {d:.2f}');return dict(n=n,hp=hp,g=g,sp=sp,s=s/s.mean(),name=name)
def half(name,lo=.22,hi=.5):
    """cycle from a single step plus its mirror image - for sprints shorter than a full captured stride"""
    root,G=raw(name);root=ground(root,G);pos,yaw=make_root(root,G,.3);T=len(root)
    d=pos[-1]-pos[0];h=np.arctan2(d[0],d[1]);iy=RY(np.full(T,-h));root=iy.apply(root-[pos[0,0],0,pos[0,1]]);G=[iy*g for g in G]
    fx=np.polyfit(np.arange(T),root[:,0],1);root[:,0]-=np.polyval(fx,np.arange(T))
    tz=np.polyval(np.polyfit(np.arange(T),root[:,2],2),np.arange(T))
    def feat(r,g):
        P=gfk(r,g);X=np.hstack([P[j]-np.c_[np.zeros(T),np.zeros(T),tz] for j in(0,15,16,19,20,14,18,7,11,8,12)]);return np.hstack([X,np.gradient(X,axis=0)*FPS*.05])
    A=feat(root,G);mr,mG=mirror(root,G);Bf=feat(mr,mG);best=(9e9,0,0)
    for i in range(2,T-int(lo*FPS)-2):
        for j in range(i+int(lo*FPS),min(T-2,i+int(hi*FPS))):
            e=np.linalg.norm(A[j]-Bf[i])
            if e<best[0]:best=(e,i,j)
    e,i,j=best;n=j-i;u=np.arange(n)/n;sp=(tz[j]-tz[i])/n*FPS
    hp=(root-np.c_[np.zeros(T),np.zeros(T),tz]);mh=hp*[-1,1,1];H=hp[i:j]+u[:,None]*(mh[i]-hp[j]);g1=[]
    lo_=lambda GG,k,s:GG[0][s] if k==0 else GG[PAR[k]][s].inv()*GG[k][s]
    for k in range(NJ):
        L=lo_(G,k,slice(i,j));g1.append(L*Ro.from_rotvec((lo_(G,k,j).inv()*lo_(mG,k,i)).as_rotvec()[None]*u[:,None]))
    g=[Ro.concatenate([g1[k],mq(g1[MIR[k]])]) for k in range(NJ)]
    print(f'  half-cycle {name} {2*n/FPS:.2f}s {sp:.2f}m/s seam {e:.2f}');return dict(n=2*n,hp=np.vstack([H,H*[-1,1,1]]),g=g,sp=sp,s=np.ones(2*n),name=name)
def build_loop(c,v,om,tag,tf=None,lean=.62):
    """replay the cycle at speed v (m/s) along an arc of yaw rate om (rad/s)"""
    r=v/c['sp'];tf=tf or r**.52;st=r/tf;n0=c['n'];n=max(12,int(round(n0/tf)));R=5;N=n*R;t=(np.arange(N)*n0/n)%n0;k=np.arange(n0+1)
    wrap=lambda a:np.concatenate([a,a[:1]]);ip=lambda a:np.stack([np.interp(t,k,wrap(a)[:,i]) for i in range(a.shape[1])],1)
    sp=np.interp(t,k,np.r_[c['s'],c['s'][:1]])*v;z=np.cumsum(sp)/FPS;L=[Slerp(k,Ro.concatenate([g,g[:1]]))(t) for g in c['g']];hp=ip(c['hp'])
    G=[]
    for i in range(NJ):G.append(L[i] if i==0 else G[PAR[i]]*L[i])
    z0=z/st;root=hp.copy();root[:,2]+=z0;root[:,1]-=.012*max(st-1,0)*2   # source-stride world
    P=gfk(root,G);r2=root.copy();r2[:,2]=hp[:,2]+z
    fw=Ro.from_rotvec([max(v-5,0)*.022,0,0]) # sprint lean from the hips
    G=[fw*g if i<13 and i>0 else g for i,g in enumerate(G)];G[3]=fw.inv()*G[3];G[4]=fw.inv()*G[4]
    tgt=[P[a]*[1,1,st] for a in(15,19)];kap=om/v if v>0 else 0;roll=-lean*np.arctan(v*om/9.81)
    def warp(p):
        a=kap*p[:,2]
        if abs(kap)<1e-6:return p.copy(),a*0
        R_=1/kap;return np.c_[R_-(R_-p[:,0])*np.cos(a),p[:,1],(R_-p[:,0])*np.sin(a)],a
    w,a=warp(r2);Ya=RY(a);lr=RZ(roll);h=r2[:,1]
    w=w+Ya.apply(np.tile([-np.sin(roll),np.cos(roll)-1,0],(N,1)))*h[:,None]
    G=[Ya*(lr if i in(0,1,2) else RZ(roll*(.55 if i in(3,)+tuple(range(5,13)) else .15 if i==4 else 1)))*g for i,g in enumerate(G)]
    for sd,tg in enumerate(tgt):
        q,b=warp(tg);u=15+4*sd;G=ik(w,G,sd,q,RY(b)*ftG(L,u))
    w,G,cs=clean(w,G);m=slice(2*n,3*n);ctr=np.zeros((N,3));ctr[:,2]=z;cw,ca=warp(ctr);vv=np.c_[np.sin(ca),np.cos(ca)]*sp[:,None]
    emit(f'{c["name"]}~{v:.1f}/{np.degrees(om):.0f}',w[m],[g[m] for g in G],[x[m] for x in cs],tag,True,c['name'],(cw[m][:,[0,2]],ca[m],vv[m],(kap*sp)[m]))
def ftG(L,u):
    ch=[];i=u
    while i>=0:ch.append(i);i=PAR[i]
    g=None
    for i in reversed(ch):g=L[i] if g is None else g*L[i]
    return g
exec(open('tools/motion_list.py').read())
exec(open('tools/action_list.py').read())
exec(open('tools/skill_list.py').read())
exec(open('tools/play_list.py').read())
n=sum(len(d[0]) for d in DATA);R=np.vstack([d[0] for d in DATA]);H=np.vstack([d[1] for d in DATA]);Q=np.vstack([d[2] for d in DATA]);K=np.vstack([d[3] for d in DATA])
R16=np.round(np.clip(R/[16,16,20],-1,1)*32767).astype('<i2');H16=np.round(np.clip(H/2,-1,1)*32767).astype('<i2');Q16=np.round(Q*32767).astype('<i2')
h=json.dumps(dict(fps=FPS,frames=n,joints=NJ,rootScale=[16,16,20],hipScale=2,clips=CL),separators=(',',':')).encode();h+=b' '*(-len(h)%4)
b=b''.join(x+b'\0'*(-len(x)%4) for x in(R16.tobytes(),H16.tobytes(),Q16.tobytes(),K.astype('u1').tobytes()))
open('public/assets/motion.bin','wb').write(struct.pack('<I',len(h))+h+b);print('clips',len(CL),'frames',n,'sec',n/FPS,'MB',(len(h)+len(b))/1e6)
