D=np.radians
# --- cycles: speed x turn grid ---
walk=cycle('35_01',lo=.8,hi=1.4);jog=cycle('09_01');jog2=cycle('35_22');run=cycle('127_06');run2=cycle('16_55');fast=half('143_01');fast2=half('141_01');run3=half('127_06');jog3=half('09_01')
for v in(.9,1.4,1.9,2.4):
    for w in(0,45,-45,100,-100):build_loop(walk,v,D(w),'walk')
for v in(2.6,3.2,3.9,4.6):
    for w in(0,40,-40,85,-85,140,-140):build_loop(jog,v,D(w),'jog')
for v in(5.3,6.1):
    for w in(0,35,-35,75,-75):build_loop(run3,v,D(w),'run')
for v in(6.9,):
    for w in(0,35,-35,75,-75):build_loop(fast,v,D(w),'run')
for v in(7.6,8.3,9.0,9.7):
    for w in(0,30,-30,60,-60):build_loop(fast,v,D(w),'sprint')
# --- captured clips ---
V2=((1,1),(1.12,1.12),(1.25,1.25))
for c in'03 04 05 06 07 08 09 10 11 12 13 14 15 16 17 18 19 20'.split():real('127_'+c,'run',var=V2)
for c in'08 37 38 39 40 41 42 43 44 48 49 50 51 52 53 54 57'.split():real('16_'+c,'run',var=((1,1),(1.15,1.15)))
for c in'02 03 04 42'.split():real('143_'+c,'run',var=V2)
for c in'03 34'.split():real('141_'+c,'run',var=V2)
for c in'01 02 03 04 06 07 08 13 14 16 17 18 19 30 31 32 33'.split():real('102_'+c,'run',var=((1,1),(1.15,1.15)))
for c in'22 23 24 25 26 27 28'.split():real('102_'+c,'strafe',var=((1,1),(1.15,1.1)))
real('38_03','run')
for c in'11 13 17 18 19 20 33 34'.split():real('16_'+c,'walk',var=((1.1,1),))
for c in'08 13 16 18 20 24 34 39 42 48'.split():real('69_'+c,'walk',var=((1.2,1),))
real('141_31','strafe',var=((1.2,1.1),));real('143_39','strafe',var=((1.2,1.1),));real('143_40','strafe',var=((1.2,1.1),));real('141_33','strafe',var=((1.2,1.1),))
def idle(name,a,b,drop=.035,lean=.05):
    """seamless standing loop: feet pinned, knees soft, slow breathing"""
    root,G=raw(name,a,b);root=ground(root,G);n=len(root)-1;u=np.arange(n)/n;f=G[0].apply([0,0,1]).mean(0);h=np.arctan2(f[0],f[2]);iy=RY(np.full(n+1,-h));c=root.mean(0)*[1,0,1]
    root=iy.apply(root-c);G=[iy*g for g in G];P=gfk(root,G);A=[P[k].mean(0) for k in(15,19)];F=[Ro.from_quat(np.tile(G[k].mean().as_quat(),(n,1))) for k in(15,19)]
    # shoulder-width stance, eyes front
    for sd in(0,1):A[sd]=np.array([.155 if sd==0 else -.155,0,(.03 if sd==0 else -.03)]);q=F[sd][0].apply([0,0,1]);F[sd]=RY(np.full(n,(.2 if sd==0 else -.2)-np.arctan2(q[0],q[2])))*F[sd]
    root=root-root.mean(0)*[1,0,1];hf=G[4].apply([0,0,1]).mean(0);hy=np.arctan2(hf[0],hf[2]);G[4]=RY(np.full(n+1,-hy*.95))*G[4];G[3]=RY(np.full(n+1,-hy*.5))*G[3]
    r=root[:n]+u[:,None]*(root[0]-root[n]);L=[]
    for k in range(NJ):
        l=G[0] if k==0 else G[PAR[k]].inv()*G[k];L.append(l[np.arange(n)]*Ro.from_rotvec((l[n].inv()*l[0]).as_rotvec()[None]*u[:,None]))
    br=np.sin(2*np.pi*u*max(1,round(n/FPS/3)));r[:,1]-=drop-.003*br;H=[]
    for k in range(NJ):
        l=L[k]
        if k==1:l=Ro.from_rotvec([lean,0,0])*l
        if k==2:l=_r(.012*br,0)*l
        if k==4:l=Ro.from_rotvec([-lean*1.2,0,0])*l
        H.append(l if k==0 else H[PAR[k]]*l)
    for sd in(0,1):
        t=np.tile(A[sd],(n,1));t[:,1]=REST_ANK;H[13+4*sd]=H[14+4*sd]=RY(np.full(n,.22 if sd==0 else -.22));H=ik(r,H,sd,t,F[sd])
    q=H[4].apply([0,0,1]).mean(0);print('  idle',name,'head yaw',round(float(np.degrees(np.arctan2(q[0],q[2])))),'chest',round(float(np.degrees(np.arctan2(*H[2].apply([0,0,1]).mean(0)[[0,2]])))))
    z=np.zeros(n);emit(name+'~idle',r,H,[np.ones(n,bool)]*2,'idle',True,name,(np.zeros((n,2)),z,np.zeros((n,2)),z))
idle('105_34',0,2.4);idle('105_24',2.1,4.9)
for c in'29 30 31 34 10 17 22'.split():real('105_'+c,'walk',0,3.5,var=((1,1),(1.2,1.1)))
# --- driving: runs that start, brake, cut and turn exactly the way the game moves its players ---
def steer(v0,deg,sprint,T,go=True):
    """speed, heading and body angle over time: the same rules as src/sim/player.ts, for a quick player"""
    dt=1/120;v,h,f=v0,0.,0.;want=D(deg);O=[];cl=lambda x,a,b:max(a,min(b,x));sm=lambda a,b,x:(lambda t:t*t*(3-2*t))(cl((x-a)/(b-a),0,1));vm=8.8
    for i in range(int(T*120)):
        if i>=12:   # a few frames of running as before
            if not go:v-=min(v,8*(.55+.45*cl(v/4,0,1))*dt)
            else:
                tg=vm if sprint else 5.4;tu=(want-h+np.pi)%(2*np.pi)-np.pi if abs(deg)<180 else want-h;at=abs(tu)
                if v>1.5:tg=min(tg,vm+(1.5-vm)*sm(.45,2.3,at))
                h+=cl(tu,-1,1)*0+cl(tu,-min(10,11.8/max(v,.8))*dt,min(10,11.8/max(v,.8))*dt)
                if v<tg:v=min(tg,v+7.6*(1 if sprint else .92)*max(.05,1-v/(vm*1.04 if sprint else max(tg*1.12,2.5)))*dt)
                else:v=max(tg,v-10.5*(1 if at>.45 else .5)*dt)
        fr=(9-3.5*cl(v/8,0,1))*1.1;f+=cl(h-f,-fr*dt,fr*dt)
        if i%2==0:O.append((v,h,f))
    return [gf(np.array(x),2,mode='nearest') for x in zip(*O)]
def drive(c,name,v,h,f,ph=0,tag='run',tf0=1.):
    n0=c['n'];k=np.arange(n0+1);N=len(v);r=np.maximum(v,.9)/c['sp'];tf=r**.5*tf0;st=np.maximum(v,.25)/c['sp']/tf;t=(ph*n0+np.r_[0,np.cumsum(tf[:-1])])%n0
    wrap=lambda a:np.concatenate([a,a[:1]]);hp=np.stack([np.interp(t,k,wrap(c['hp'])[:,i]) for i in range(3)],1);L=[Slerp(k,Ro.concatenate([g,g[:1]]))(t) for g in c['g']];G=[]
    for i in range(NJ):G.append(L[i] if i==0 else G[PAR[i]]*L[i])
    sp=np.interp(t,k,np.r_[c['s'],c['s'][:1]])*v;z=np.r_[0,np.cumsum(sp[:-1])]/FPS;P=gfk(hp,G);om=np.gradient(h)*FPS;acc=gf(np.gradient(v)*FPS,3)
    # the path itself, run on a little at both ends for feet ahead of and behind the body
    M=60;hh=np.r_[np.full(M,h[0]),h,np.full(M,h[-1])];zz=np.r_[z[0]-np.arange(M,0,-1)*.02,z+np.arange(N)*1e-6,z[-1]+1e-3+np.arange(1,M+1)*.02];cx=np.r_[0,np.cumsum(np.diff(zz)*np.sin(hh[:-1]))];cz=np.r_[0,np.cumsum(np.diff(zz)*np.cos(hh[:-1]))]
    def warp(x,y,s):a=np.interp(s,zz,hh);return np.c_[np.interp(s,zz,cx)+x*np.cos(a),y,np.interp(s,zz,cz)-x*np.sin(a)],a
    roll=gf(-.62*np.arctan(v*om/9.81),4);pit=np.clip(gf(np.where(acc<0,.95,.5)*np.arctan(acc/9.81),4),-.42,.26);low=.05*np.clip(-acc/9,0,1)+.03*np.clip(np.abs(v*om)/11,0,1)
    fw=Ro.from_rotvec(np.c_[pit,0*v,0*v]);w,a=warp(hp[:,0],hp[:,1]-gf(low,3),z+hp[:,2]);H=w[:,1].copy();Yf=RY(f);Yh=RY(h)
    w=w+Yh.apply(np.c_[-np.sin(roll),np.cos(roll)-1,.55*np.sin(pit)]*H[:,None]);W=[]
    for i,g in enumerate(G):W.append((Yf if i<13 else Yh)*RZ(roll*(1 if i in(0,1,2) or i>12 else .15 if i==4 else .55))*(fw if i in(0,1,2) or i>12 else Ro.from_rotvec(np.c_[pit*(.2 if i==4 else .6),0*v,0*v]))*g)
    for sd in(0,1):
        q=P[15+4*sd];x,b=warp(q[:,0],q[:,1],z+q[:,2]*np.maximum(st,.2)-.12*np.sin(pit)*0);W=ik(w,W,sd,x,RY(b)*ftG(L,15+4*sd))
    w,W,cs=clean(w,W);ctr,_=warp(0*z,0*z,z);emit(name,w,W,cs,tag,False,name,(ctr[:,[0,2]],f))
for ph in(0,.27):
    for v0,sprint in((8.6,1),(6.6,1),(5.2,0),(3.6,0)):
        for deg in(40,85,130,178):drive(run3 if v0>4 else jog,f'cut{v0}/{deg}+{ph}',*steer(v0,deg,sprint,1.05 if deg<60 else 1.3 if deg<120 else 1.55),ph)
    for v0 in(8.6,6.6,5.2):drive(run3,f'stop{v0}+{ph}',*steer(v0,0,0,v0/7.2+.25,False),ph)
    for v0 in(1.,3.2,5.2):
        for deg in(0,60) if v0<5 else(0,):drive(run3,f'go{v0}/{deg}+{ph}',*steer(v0,deg,1,1.4),ph)
