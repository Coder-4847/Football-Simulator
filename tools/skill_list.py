"""Skill moves, built from the same table the game plays (src/sim/skills.json).
The body follows the table's track, one foot at a time steps under it, the working boot goes where the table says, and the arms come from a captured jog."""
SK=json.load(open('src/sim/skills.json'));TAIL=.24;SKV=(.3,2.0,3.7,5.4)
sstep=lambda u:u*u*(3-2*u)
def keys(ks,t,i):
    """smooth interpolation through [time, value...] rows, same formula as the game"""
    if t<=ks[0][0]:return ks[0][i]
    for a,b in zip(ks,ks[1:]):
        if t<=b[0]:return a[i]+(b[i]-a[i])*sstep((t-a[0])/(b[0]-a[0]))
    return ks[-1][i]
def track(d,s0,n,dt=1/60):
    """body position (right, forward), yaw in degrees to the right"""
    tl=d['k'][-1][0];x=z=0.;P=[];ex=np.radians(d['x'][0]);ve=d['x'][1]*s0+d['x'][2]
    for i in range(n):
        t=i*dt;P.append((x,z,keys(d['y'],t,1)));
        for q in range(4):
            tt=t+(q+.5)*dt/4;w=sstep(min(1,max(0,(tt-tl)/.16)));tk=min(tt,tl);vf=keys(d['b'],tk,1)*s0+keys(d['b'],tk,2);vx=keys(d['b'],tk,3);vx+=(np.sin(ex)*ve-vx)*w;vf+=(np.cos(ex)*ve-vf)*w;x+=vx*dt/4;z+=vf*dt/4
    return np.array(P)
def jogarms():
    root,G=raw('09_01');P=gfk(root,G);hd=YAWF(G);rel=RY(-hd).apply(P[19]-P[0])[:,2];pk=[i for i in range(12,len(rel)-12) if rel[i]==rel[i-12:i+13].max()];a,b=pk[-2],pk[-1]
    L=[(G[k] if k==0 else G[PAR[k]].inv()*G[k])[a:b+1] for k in range(NJ)];return L,b-a
JOGL,JOGN=jogarms()
def pose_from(P,steps,lean,cad,ph0,arms=.18,crouch=.05):
    """whole body from a pelvis track and two foot tracks"""
    n=len(P);yaw=-np.radians(P[:,2]);t=np.arange(n)/60;v=np.gradient(P[:,:2],axis=0)*60;sp=np.hypot(v[:,0],v[:,1]);ac=gf(np.gradient(v,axis=0)*60,4,axis=0)
    ph=((ph0+np.cumsum(cad)/60)%1)*JOGN;Ry=RY(yaw)
    # arms swing less when slow
    amp=np.clip(.35+sp/6,.35,1);L=[]
    for k in range(NJ):
        s=Slerp(np.arange(JOGN+1),JOGL[k])(ph);m=JOGL[k].mean();L.append(m*Ro.from_rotvec((m.inv()*s).as_rotvec()*amp[:,None]))
    ro=np.array([[keys(lean,q,i) for i in(1,2,3)] for q in t]);ro=gf(ro,2.5,axis=0);loc=lambda a:np.c_[-a[:,0],0*a[:,0],a[:,1]]  # right-forward to world
    fw=RY(yaw).inv().apply(loc(ac));roll=np.radians(ro[:,0]);pit=np.radians(ro[:,1])+.03+.028*sp+np.clip(fw[:,2]*.012,-.16,.14);tw=-np.radians(ro[:,2])
    hip=Ro.from_euler('YXZ',np.c_[tw*.35,pit*.35,roll*.45]);L[0]=Ry*hip;up=Ro.from_euler('YXZ',np.c_[tw*.65,pit*.45,roll*.3]);id3=Ro.identity(n)
    L[1]=up*Ro.from_rotvec(L[1].as_rotvec()*.3);L[3]=Ro.from_euler('YXZ',np.c_[-tw*.4,-pit*.35,-roll*.45]);L[4]=Ro.from_euler('X',(-pit*.2+.12)[:,None]);
    b=arms+.5*np.abs(roll)+.03*np.abs(np.gradient(np.unwrap(yaw))*60);L[6]=Ro.from_rotvec(np.c_[0*b,0*b,b])*L[6];L[10]=Ro.from_rotvec(np.c_[0*b,0*b,-b])*L[10]
    G=[]
    for k in range(NJ):G.append(L[k] if k==0 else G[PAR[k]]*L[k])
    w=loc(P[:,:2]);mid=np.zeros((n,2));
    pl=np.stack([steps[0]['c'],steps[1]['c']],1).astype(float);ft=np.stack([steps[0]['p'][:,[0,2]],steps[1]['p'][:,[0,2]]],1);wt=pl.sum(1)[:,None];sup=np.where(wt>0,(ft*pl[:,:,None]).sum(1)/np.maximum(wt,1),w[:,[0,2]])
    off=gf(np.clip((sup-w[:,[0,2]])*.3,-.09,.09),4,axis=0);side=Ry.apply(np.c_[-np.sin(roll)*.1,0*roll,0*roll]);LL=np.linalg.norm(OFF[14])+np.linalg.norm(OFF[15])
    root=w+np.c_[off[:,0],np.full(n,LL+REST_ANK-.015-crouch)-.006*sp,off[:,1]]+side;P_=gfk(root,G);need=np.zeros(n);R_=.97*LL
    for sd in(0,1):d=steps[sd]['p']-P_[13+4*sd];need=np.maximum(need,np.clip(-d[:,1]-np.sqrt(np.maximum(R_*R_-d[:,0]**2-d[:,2]**2,.04)),0,.2))
    from scipy.ndimage import maximum_filter1d
    root[:,1]-=gf(maximum_filter1d(need,5),2.2)
    for sd in(0,1):s=steps[sd];G=ik(root,G,sd,s['p'],Ro.from_euler('YX',np.c_[s['yaw'],s['pitch']]),None)
    return root,G,[steps[0]['c'],steps[1]['c']]
def plan(P,sw,n,hw=.1):
    """fill in ordinary steps between the prescribed swings so the feet keep up with the body"""
    dt=1/60;T=n*dt;loc=lambda x,z:np.array([-x,z]);yaw=lambda t:-np.radians(np.interp(t,np.arange(n)*dt,P[:,2]));bp=lambda t:np.array([-np.interp(t,np.arange(n)*dt,P[:,0]),np.interp(t,np.arange(n)*dt,P[:,1])]) if t<(n-1)*dt else np.array([-P[-1,0],P[-1,1]])+(np.array([-P[-1,0],P[-1,1]])-np.array([-P[-2,0],P[-2,1]]))*(t/dt-n+1)
    hp=lambda f,t:bp(t)+(lambda a:np.array([np.cos(a),-np.sin(a)])*(hw if f==0 else -hw))(yaw(t))
    spd=lambda t:np.linalg.norm(bp(t+.05)-bp(t-.05 if t>.05 else 0))/(.1 if t>.05 else .05+t)
    out=[];done=[[],[]];state=[dict(sw=None,p=None),dict(sw=None,p=None)]
    first=min((s['t0'],f) for f in(0,1) for s in sw[f])[1] if sw[0] or sw[1] else 1;v0=spd(0)
    for f in(0,1):state[f]['p']=hp(f,0)+(bp(.1)-bp(0))/.1*(-.05 if f==first else .06)
    tr=[dict(p=np.zeros((n,3)),yaw=np.zeros(n),pitch=np.zeros(n),c=np.zeros(n,bool)) for _ in(0,1)];y=[yaw(0),yaw(0)]
    nxt=[0,0]
    for i in range(n):
        t=i*dt
        for f in(0,1):
            s=state[f];o=state[1-f]
            if s['sw'] is None:
                pre=sw[f][nxt[f]] if nxt[f]<len(sw[f]) else None
                if pre and t>=pre['t0']-1e-6:s['sw']=dict(pre,a=s['p'].copy(),ya=y[f]);nxt[f]+=1
                else:
                    d=np.linalg.norm(hp(f,t)-s['p']);v=spd(t);dy=abs((yaw(t)-y[f]+np.pi)%(2*np.pi)-np.pi);lim=.16+.04*min(v,4);busy=o['sw'] is not None and t<o['sw']['t1']-.03
                    if (d>lim or dy>.8) and (not busy or d>lim+.06 or v>4 and t>o['sw']['t0']+.12) and (pre is None or pre['t0']-t>.2):
                        du=.27-.012*min(v,6);s['sw']=dict(t0=t,t1=t+du,pts=[],a=s['p'].copy(),ya=y[f])
            q=s['sw']
            if q:
                if 'b' not in q:
                    ahead=min(.13,.34/max(spd(min(q['t1'],T)),.3));q['b']=q['land'] if q.get('land') is not None else hp(f,q['t1']+ahead);q['yb']=yaw(q['t1']+.04)+(-.12 if f else .12)*0;v=spd(t);q['v']=v
                    K=[(q['t0'],q['a'][0],REST_ANK,q['a'][1],q['ya'],0)]
                    if q['pts']:K+=q['pts']
                    else:
                        tm=(q['t0']+q['t1'])/2;m=(q['a']+q['b'])/2;K.append((tm,m[0],REST_ANK+.07+.05*v,m[1],(q['ya']+q['yb'])/2 if abs(q['ya']-q['yb'])<3 else q['yb'],.12*v))
                    K.append((q['t1'],q['b'][0],REST_ANK,q['b'][1],q['yb'],0));K=[list(k) for k in K]
                    for a,b in zip(K,K[1:]):b[4]=a[4]+(b[4]-a[4]+np.pi)%(2*np.pi)-np.pi
                    K=np.array(K);q['K']=K;m=np.zeros_like(K);m[1:-1]=(K[2:]-K[:-2])/(K[2:,0]-K[:-2,0])[:,None];q['M']=m
                K,M=q['K'],q['M'];tt=min(max(t,K[0,0]),K[-1,0]);j=min(len(K)-2,max(0,np.searchsorted(K[:,0],tt,'right')-1));h=K[j+1,0]-K[j,0];u=(tt-K[j,0])/h;pt=(2*u**3-3*u**2+1)*K[j]+(u**3-2*u**2+u)*h*M[j]+(-2*u**3+3*u**2)*K[j+1]+(u**3-u**2)*h*M[j+1]
                tr[f]['p'][i]=[pt[1],max(pt[2],REST_ANK),pt[3]];tr[f]['yaw'][i]=pt[4];tr[f]['pitch'][i]=pt[5];y[f]=pt[4]
                if t>=q['t1']-dt/2:s['p']=q['b'].copy();y[f]=q['yb'];s['sw']=None;tr[f]['c'][i]=True;tr[f]['p'][i]=[s['p'][0],REST_ANK,s['p'][1]]
            else:tr[f]['p'][i]=[s['p'][0],REST_ANK,s['p'][1]];tr[f]['yaw'][i]=y[f];tr[f]['c'][i]=True
    return tr
def skill(d,s0):
    tl=d['k'][-1][0];T=tl+TAIL;n=int(round((T+.42)*60));P=track(d,s0,n);loc=lambda x,z:np.array([-x,z]);at=lambda t:np.array([np.interp(t,np.arange(n)/60,P[:,q]) for q in range(3)])
    ev=[];K=d['k']
    for i,k in enumerate(K):
        t,x,z,f,su=k[:5];b=at(t);c=np.array([b[0]+x,b[1]+z])
        if i+1<len(K):n2=K[i+1];b2=at(n2[0]);out=np.array([b2[0]+n2[1],b2[1]+n2[2]])-c
        else:out=np.array([np.sin(np.radians(d['x'][0])),np.cos(np.radians(d['x'][0]))])
        out=out/max(np.linalg.norm(out),1e-6);sg=1 if f=='R' else -1;fy=b[2]+dict(i=48,o=-18,s=6,h=0,t=0)[su]*sg;pitch=0.;yb=.075
        if su=='s':m=c;yb=.265
        else:m=c-out*.15
        if su=='t' :pitch=.3
        # ankle from the middle of the boot
        a=np.radians(fy);half=np.linalg.norm(OFF[16][[0,2]])/2;m=m-np.array([np.sin(a),np.cos(a)])*half
        ev.append((t,f,m[0],yb+.02 if su!='s' else yb,m[1],fy,pitch,False))
        if su=='s' and len(k)>5:
            b2=at(K[i+1][0]);c2=np.array([b2[0]+K[i+1][1],b2[1]+K[i+1][2]])
            for u in(.33,.67):
                tt=t+(K[i+1][0]-t)*u;e=sstep(u);cc=c+(c2-c)*e;fy=at(tt)[2]+6*sg;a=np.radians(fy);m=cc-np.array([np.sin(a),np.cos(a)])*half;ev.append((tt,f,m[0],yb,m[1],fy,0.,False))
    for t,f,x,yv,z in d['v']:b=at(t);sg=1 if f=='R' else -1;ev.append((t,f,b[0]+x,max(yv,0)+REST_ANK*0,b[1]+z,b[2]+(14*sg),0.,yv==0))
    ev.sort(key=lambda e:e[0]);sw=[[],[]]
    for f,nm in((0,'L'),(1,'R')):
        cur=None
        for e in ev:
            if e[1]!=nm:
                if cur and e[0]-cur['pts'][-1][0]>.0 and cur['pts']:cur['brk']=True
                continue
            pt=(e[0],-e[2],max(e[3],REST_ANK),e[4],-np.radians(e[5]),e[6])
            if cur is None or cur.get('land') is not None or (e[0]-cur['pts'][-1][0]>.24 or cur.get('brk') and e[0]-cur['pts'][-1][0]>.3):cur=dict(pts=[],land=None);sw[f].append(cur)
            if e[7]:cur['land']=np.array([-e[2],e[4]]);cur['t1']=e[0];cur['pts']=cur['pts'] or [(e[0]-.1,-e[2]*.8+0,REST_ANK+.08,e[4]-.05,-np.radians(e[5]),0)]
            else:cur['pts'].append(pt)
        prev=0
        for s in sw[f]:
            s['t0']=max(prev,s['pts'][0][0]-.17)
            if s['pts'][0][0]-s['t0']<.05:s['t0']=max(0,s['pts'][0][0]-.05)
            if 't1' not in s:s['t1']=s['pts'][-1][0]+.13
            prev=s['t1']+.02
        for a,b in zip(sw[f],sw[f][1:]):
            if b['t0']<a['t1']:m=(a['pts'][-1][0]+b['pts'][0][0])/2;a['t1']=m-.01;b['t0']=m+.01
    st=plan(P,sw,n);sp=np.hypot(*(np.gradient(P[:,:2],axis=0)*60).T);cad=.9+.12*sp
    fr=[k[0] for k in K if k[3]=='R'] or [tl];root,G,cs=pose_from(P,st,[[0,0,3,0]]+d['l'],cad,(-fr[0]*(.9+.12*s0))%1)
    pos=np.c_[-P[:,0],P[:,1]];yaw=-np.radians(P[:,2]);nm=f"{d['id']}@{s0}";emit(nm,root,G,cs,'act:sk:'+d['id'],src='built',tr=(pos,yaw));CL[-1]['contact']=int(round(T*60));CL[-1]['exit']=0;CL[-1]['v']=s0;ACT.append((nm,'sk',int(K[-1][0]*60),0,0,root,G));return P
for d in SK:
    for s in SKV:skill(d,s)
