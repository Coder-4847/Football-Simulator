"""Tackles, falls, throws, celebrations and reactions. Captured where a good take exists, built on the step planner where it does not."""
def face0(root,G,c):
    n=len(root);iy=RY(np.full(n,-YAWF(G)[c]));return iy.apply(root-root[c]*[1,0,1]),[iy*g for g in G]
def take(tag,kind,src,a,b,c=None,rate=1.,back=False,tail=0,fn=None,noclean=False,y=None,r=None,find=None):
    """a stretch of capture; back plays it in reverse (getting up backwards is lying down); find: pick the contact by hand speed"""
    root,G=cut(src,a,b)
    if back:root=root[::-1].copy();G=[Ro.from_quat(g.as_quat()[::-1]) for g in G]
    if rate!=1:root,G=rs(root,G,rate)
    n=len(root)
    if find is not None:
        P=gfk(root,G)[find];h=RY(-YAWF(G)).apply(np.gradient(sm(P,1.5),axis=0))[:,2];c=int(np.argmax(h))
    c=2 if c is None else c;root,G=face0(root,G,min(c,n-1));t=(np.arange(n)-c)/FPS
    if fn:root,G=fn(root,G,t)
    out(tag,root,G,c,kind,1,tail or n-c-3,noclean=noclean,y=y,r=r)
def built(tag,kind,b,y,sw,lean,T,c,s0=0,fn=None,tail=10,cad=1.,arms=.25,noclean=False,vy=None):
    """b,y: body track as in the skill table; sw: [t, foot, x, y, z, yaw, pitch, plant]"""
    n=int(T*60);d=dict(k=[[99]],b=b,y=y,x=[0,1,0]);P=track(d,s0,n);at=lambda t:np.array([np.interp(t,np.arange(n)/60,P[:,q]) for q in range(3)]);W=[[],[]]
    for grp in sw:
        f=0 if grp[0][1]=='L' else 1;pts=[]
        for t,_,x,h,z,yw,pt,pl in grp:q=at(t);pts.append((t,-(q[0]+x),max(h,REST_ANK),q[1]+z,-np.radians(q[2]+yw),pt))
        e=dict(pts=pts,t0=max(0,pts[0][0]-.17),t1=pts[-1][0]+.16,land=None)
        if grp[-1][7]:e['land']=np.array([pts[-1][1],pts[-1][3]]);e['t1']=pts[-1][0];e['pts']=pts[:-1]
        W[f].append(e)
    st=plan(P,W,n);root,G,cs=pose_from(P,st,lean,np.full(n,cad),.2,arms);t=np.arange(n)/60-c
    if fn:root,G=fn(root,G,t)
    pos=np.c_[-P[:,0],P[:,1]];ci=int(round(c*60))
    if noclean:cs=contacts(gfk(root,G))
    emit(tag,root,G,cs,'act:'+kind,src='built',tr=(pos,-np.radians(P[:,2])));CL[-1]['contact']=ci;CL[-1]['exit']=tail
    if vy:CL[-1]['y'],CL[-1]['r']=vy
    ACT.append((tag,kind,ci,0,0,root,G))
# --- winning the ball ---
for s in(1.,3.5,5.5):
    # poke: a long reach with the toe, hips sinking between the feet
    built(f'poke{s}','tackle',[[0,1,0,0],[.26,.9,.6,0],[.5,.35,0,0],[.9,.2,0,0]],[[0,0],[1,0]],[[[.16,'R',-.0,.16,.45,8,0,0],[.26,'R',.04,.1,.78,14,.1,0],[.33,'R',.06,.1,.72,14,0,0],[.44,'R',.12,0,.42,8,0,1]]],[[0,0,4,0],[.26,-6,16,-12],[.6,0,6,0]],.95,.26,s,tail=12,arms=.45)
    # block: side of the boot, body over the ball
    built(f'block{s}','tackle',[[0,1,0,0],[.26,.7,.3,0],[.5,.3,0,0],[.9,.2,0,0]],[[0,0],[1,0]],[[[.13,'R',.2,.2,-.12,30,0,0],[.26,'R',.02,.11,.5,62,0,0],[.34,'R',-.02,.11,.55,62,0,0],[.46,'R',.12,0,.3,14,0,1]]],[[0,0,4,0],[.26,6,20,10],[.6,0,6,0]],.95,.26,s,tail=12,arms=.4)
def slidepose(hook):
    def f(root,G,t):
        n=len(t);w=ramp_(t,-.24,.02);end=ramp_(t,.62,.95);root=root.copy();fy=RY(YAWF(G));P=gfk(root,G);A=[P[15].copy(),P[19].copy()]
        root[:,1]+=(.2-root[:,1])*w;G=turn(G,0,[1,0,0],-.82*w+.2*end);G=turn(G,0,[0,0,1],-.42*w);G=turn(G,1,[1,0,0],.5*w);G=turn(G,3,[1,0,0],.35*w)
        base=root*[1,0,1];b=lambda v:base+fy.apply(np.tile(v,(n,1)))
        reach=b([-.10+(.16 if hook else 0),.13,.93]);tuck=b([.36,.11,.14])
        G=ik(root,G,1,A[1]+(reach-A[1])*w[:,None],fy*Ro.from_euler('YX',np.tile([-.35 if not hook else .6,-.75],(n,1))),None);G=ik(root,G,0,A[0]+(tuck-A[0])*w[:,None],fy*Ro.from_euler('YXZ',np.tile([1.0,.6,.5],(n,1))),[.85,.25,.55])
        G=arm(root,G,0,b([.42,.12,-.42]),w);G=arm(root,G,1,b([-.5,.72,.1]),w*.85);return root,G
    return f
for i,s in enumerate((3.5,6.)):
    for hook in(0,1):built(f'slide{i}{hook}','slide',[[0,1,0,0],[.3,1,.9,0],[.75,.45,0,0],[1.15,0,0,0],[1.4,0,0,0]],[[0,0],[2,0]],[],[[0,0,4,0],[.3,0,4,0]],1.4,.3,s,fn=slidepose(hook),tail=48,noclean=True)
# --- losing your feet ---
take('trip0','fall','77_16',98,228,rate=3.1,back=True,c=27,tail=30,noclean=True);take('trip1','fall','114_02',395,640,rate=5.4,back=True,c=30,tail=30,noclean=True);take('swept','fallback','90_18',27,150,c=34,tail=40,noclean=True)
take('rise0','getupf','77_16',98,232,rate=2.2,c=58,tail=1,noclean=True);take('rise1','getupf','114_02',330,640,rate=4.4,c=66,tail=1,noclean=True)
for i,(a,b,rt) in enumerate(((20,112,1.75),(180,272,1.75))):take(f'stagger{i}','stumble','104_13',a,b,rate=rt,c=10,tail=26)
def shove(sg):
    def f(root,G,t):
        w=bump_(t,.02,.12,.2)*sg;G=turn(G,1,[0,0,1],.42*w);G=turn(G,1,[0,1,0],.3*w);b=bump_(t,.02,.14,.25);G=turn(G,6,[0,0,1],.9*b);G=turn(G,10,[0,0,1],-.55*b);return root,G
    return f
for i,q in enumerate(('16_36','35_17')):
    for sg in(1,-1):
        root,G=cut(q,8,74);root,G=face0(root,G,16);t=(np.arange(len(root))-16)/FPS;root,G=shove(sg)(root,G,t);
        for s in(1,1.6):out(f'barge{i}{sg}x{s}',root,G,16,'barge',s,10)
# --- throws ---
take('over0','throw','124_01',184,268,find=12,tail=18);take('over1','throw','124_02',160,262,rate=1.15,find=12,tail=18);take('bowl0','bowl','124_12',36,128,rate=1.25,find=12,tail=16);take('bowl1','bowl','124_12',270,372,rate=1.25,find=12,tail=16)
for i,(s,f) in enumerate((('10_02',175),('74_04',80))):kick(f'punt{i}',s,f,'punt',lat=.2,fwd=.58,h=.5,lean=.12,arms=.35,sc=(.8,1.5),tail=18)
def overhead(step):
    def f(root,G,t):
        n=len(t);back=bump_(t,-.3,.25,.2);go=ramp_(t,-.2,.0);w=1-ramp_(t,.25,.6);G=turn(G,1,[1,0,0],(-.42*back+.42*bump_(t,.06,.12,.25)));G=turn(G,2,[1,0,0],(-.2*back+.2*bump_(t,.06,.12,.25)));P=gfk(root,G);h=RY(YAWF(G));tg=lambda sd:P[4]+h.apply(np.c_[np.full(n,.12 if sd==0 else -.12),.26-.06*back-.42*ramp_(t,.04,.3),-.16*back+.42*go+.0*t])
        for sd in(0,1):G=arm(root,G,sd,tg(sd),w)
        return root,G
    return f
for i,s in enumerate((0,1.4)):built(f'throwin{i}','throwin',[[0,1,0,0],[.5,.6,.2,0],[.8,.1,0,0]],[[0,0],[2,0]],[[[.42,'L',-.06,.12,.3,0,0,0],[.56,'L',-.1,0,.42,0,0,1]]],[[0,0,0,0],[.35,0,-6,0],[.62,0,10,0],[.95,0,3,0]],1.25,.6,s,fn=overhead(i),tail=20,arms=.1)
# --- celebrations: cele clips keep their order, the game picks by number ---
def armsup(l,r,w0=.0,w1=.25):
    def f(root,G,t):
        n=len(t);P=gfk(root,G);h=RY(YAWF(G));w=ramp_(t,w0,w1)
        for sd,q in((0,l),(1,r)):
            if q is not None:tg=P[3]+h.apply(np.tile(q,(n,1))+np.c_[.03*np.sin(t*9),.04*np.sin(t*11+sd),0*t]);G=arm(root,G,sd,tg,w)
        return root,G
    return f
def kneeslide(root,G,t):
    n=len(t);w=ramp_(t,-.22,.04);up=ramp_(t,1.35,1.8);root=root.copy();fy=RY(YAWF(G));P=gfk(root,G);A=[P[15].copy(),P[19].copy()];k=w*(1-up);root[:,1]+=(.5-root[:,1])*k;G=turn(G,0,[1,0,0],-.3*k);G=turn(G,1,[1,0,0],-.16*k);G=turn(G,3,[1,0,0],-.2*k);b=lambda v:root*[1,0,1]+fy.apply(np.tile(v,(n,1)))
    for sd in(0,1):x=.17 if sd==0 else -.17;tg=b([x*1.2,.1,-.36]);G=ik(root,G,sd,A[sd]+(tg-A[sd])*k[:,None],Ro.from_quat(Slerp([0,1],Ro.concatenate([Ro.identity(),Ro.from_rotvec([1.45,0,0])]))(k).as_quat())if False else fy*Ro.from_rotvec(np.c_[1.45*k,0*k,0*k]),[.12 if sd==0 else -.12,-.25,1])
    P=gfk(root,G)
    for sd in(0,1):x=1 if sd==0 else -1;G=arm(root,G,sd,P[3]+fy.apply(np.tile([.62*x,.28,.12],(n,1))),k)
    return root,G
built('kneeslide','cele',[[0,1,0,0],[.3,1,.3,0],[1.2,.05,0,0],[2.1,0,0,0]],[[0,0],[3,0]],[],[[0,0,3,0],[2,0,0,0]],2.1,.3,5.,fn=kneeslide,tail=100,noclean=True)
take('happy','cele','79_69',52,300,rate=1.15);take('leap','cele','33_02',70,205);take('backflip','cele','87_03',44,123,noclean=False);take('cartwheel','cele','49_06',46,226,rate=1.15,noclean=True);take('flex','cele','79_94',228,312)
def punchair(root,G,t):
    b=bump_(t,.0,.24,.5);P=gfk(root,G);h=RY(YAWF(G));n=len(t);G=arm(root,G,1,P[3]+h.apply(np.tile([-.2,.62,.12],(n,1))),b);G=arm(root,G,0,P[3]+h.apply(np.tile([.24,-.1,.28],(n,1))),b*.8);G=turn(G,3,[1,0,0],-.25*b);return root,G
take('punch','cele','16_02',96,170,c=29,fn=punchair)
built('plane','cele',[[0,1,0,0],[1,1,0,1.2],[2,1,0,-1.2],[2.6,.7,0,0]],[[0,0],[.8,-24],[1.7,26],[2.6,0]],[],[[0,0,4,0],[.8,-16,6,0],[1.7,16,6,0],[2.6,0,4,0]],2.6,.1,4.2,fn=armsup([.78,-.02,-.02],[-.78,-.02,-.02]),tail=130)
built('point','cele',[[0,1,0,0],[2.2,.8,0,0]],[[0,0],[3,0]],[],[[0,0,2,0],[2,0,0,0]],2.2,.1,2.6,fn=armsup([.2,.6,.16],[-.2,.6,.16]),tail=110)
def hands_head(root,G,t):
    n=len(t);w=ramp_(t,.1,.5)*(1-ramp_(t,1.5,1.9));P=gfk(root,G);h=RY(YAWF(G));G=turn(G,3,[1,0,0],.2*w)
    for sd in(0,1):G=arm(root,G,sd,P[4]+h.apply(np.tile([.13 if sd==0 else -.13,.17,.0],(n,1))),w)
    return root,G
take('head','sad','105_34',0,124,fn=hands_head);take('face','sad','79_71',62,230,rate=1.3);take('upset','sad','79_74',92,262,rate=1.25);take('despair','sad','80_46',70,260,rate=1.3)
