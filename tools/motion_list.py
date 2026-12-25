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
