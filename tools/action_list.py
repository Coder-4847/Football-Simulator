"""Whole-body actions with a moment of contact: kicks, headers, chest and thigh control, keeper saves.
Built from captured kicks, jumps and get-ups. Edits rotate joints or steer a hand or foot over time around contact."""
bump_=lambda t,c,a,b:np.where(t<c,np.exp(-((t-c)/a)**2*2),np.exp(-((t-c)/b)**2*2))   # smooth window: rise a, fall b (seconds)
ramp_=lambda t,a,b:(lambda u:u*u*(3-2*u))(np.clip((t-a)/(b-a),0,1))
YAWF=lambda G:np.arctan2(G[0].apply([0,0,1])[:,0],G[0].apply([0,0,1])[:,2])
def turn(G,j,ax,ang,desc=True):
    """rotate joint j (and everything below it) by ang(t) about a body-space axis"""
    h=RY(YAWF(G));a=h.apply(np.array(ax,float));r=Ro.from_rotvec(a*np.asarray(ang)[:,None]);G=list(G);ch={j}
    for k in range(NJ):
        if PAR[k] in ch and desc:ch.add(k)
    for k in ch:G[k]=r*G[k]
    return G
def arm(root,G,side,target,w):
    """two-bone arm IK pulling the hand towards target (world) with weight w"""
    u=6+4*side;P=gfk(root,G);s=P[u];L1,L2=np.linalg.norm(OFF[u+1]),np.linalg.norm(OFF[u+2]);t=P[u+2]+(target-P[u+2])*w[:,None];d=t-s;D=np.linalg.norm(d,axis=1);Dc=np.clip(D,.12,(L1+L2)*.985);dn=d/np.maximum(D,1e-6)[:,None]
    el=P[u+1]-s;pole=el-dn*np.sum(el*dn,1)[:,None]+np.array([0,-.06,0])+RY(YAWF(G)).apply([.05*(1 if side==0 else -1),0,-.05]);pole-=dn*np.sum(pole*dn,1)[:,None];pole/=np.linalg.norm(pole,axis=1)[:,None]
    ca=np.clip((L1**2+Dc**2-L2**2)/(2*L1*Dc),-1,1);e=s+dn*(ca*L1)[:,None]+pole*(np.sqrt(1-ca**2)*L1)[:,None];h=s+dn*Dc[:,None]
    def sw(Gb,f,t):
        f=f/np.linalg.norm(f,axis=1)[:,None];t=t/np.linalg.norm(t,axis=1)[:,None];ax=np.cross(f,t);q=np.linalg.norm(ax,axis=1);an=np.arctan2(q,np.sum(f*t,1));return Ro.from_rotvec(ax/np.maximum(q,1e-9)[:,None]*an[:,None])*Gb
    G=list(G);rel=G[u+1].inv()*G[u+2];G[u]=sw(G[u],P[u+1]-s,e-s);G[u+1]=sw(G[u+1],G[u+1].apply(OFF[u+2]),h-e);G[u+2]=G[u+1]*rel;return G
def cut(name,a,b):
    root,G=raw(name);root=ground(root,G);s=slice(a,b);return root[s],[g[s] for g in G]
def out(name,root,G,c,kind,sc=1,tail=0,noclean=False,y=None,r=None):
    if sc!=1:root,G=stride(root,G,sc)
    if noclean:cs=contacts(gfk(root,G))
    else:root,G,cs=clean(root,G)
    P=gfk(root,G);pos,yaw=make_root(root,G,.16);emit(name,root,G,cs,'act:'+kind,src=name);CL[-1]['contact']=c;CL[-1]['exit']=tail
    if y is not None:CL[-1]['y']=y;CL[-1]['r']=r or 0
    f=RY(-yaw[c:c+1]).apply((P[20][c]-[pos[c,0],0,pos[c,1]])[None])[0]
    ACT.append((name,kind,c,f.round(2),round(float(P[0][c][1]),2),root,G))
ACT=[]
PRE,POST=34,46
def kick(tag,src,f,kind,open_=0,lean=0,low=0,follow=1,sc=(1,),lat=.22,fwd=.32,h=.10,arms=0,across=0,pre=PRE,post=POST,tail=14,d=0,p=None,hips=.45,give=0):
    """captured strike, re-aimed. open_: turn the leg out for the inside of the boot; follow: size of the follow-through; low: smaller backswing;
    d: where the ball goes, degrees off straight ahead, positive across the body; the hips turn part of the way and the swing the rest; p: how hard it looks, 0 to 1;
    give: a first touch, the boot drawing back this far with the ball instead of swinging through it"""
    dr=np.radians(d)
    a=max(0,f-pre);r0,G0=cut(src,a,f+post);n=len(r0);c=f-a;t=(np.arange(n)-c)/FPS
    # square the body up to the ball, then steer the boot through it
    hy=YAWF(G0)[c];iy=RY(np.full(n,-hy));o=r0[c]*[1,0,1];r0=iy.apply(r0-o);G0=[iy*g for g in G0]
    for s in sc:
        root,G=stride(r0,G0,s)
        if lean:G=turn(G,1,[1,0,0],-lean*bump_(t,.03,.22,.25))
        if across:G=turn(G,1,[0,1,0],across*bump_(t,.12,.2,.3))
        if arms:G=turn(G,6,[0,0,1],arms*bump_(t,-.02,.22,.3))
        P=gfk(root,G);pl=P[15].copy();pf=G[15]
        if dr:w=bump_(t,.02,.26,.3)*dr*hips;G=turn(G,0,[0,1,0],w);G=turn(G,2,[0,1,0],-.55*w);P=gfk(root,G)
        ank=P[19].copy();tgt=ank.copy()
        if low:w=ramp_(-t,.02,.16)*low;tgt+=((P[17]+[0,-.78,0])-ank)*w[:,None]*[.3,.35,.55]
        if follow<1:w=ramp_(t,.03,.16)*(1-follow)*(1-ramp_(t,.3,.62));base=P[17]+RY(YAWF(G)).apply([.32*np.sin(dr),-.72,.32*np.cos(dr)]);tgt+=(base-tgt)*w[:,None]
        mid=(P[19][c]+P[20][c])/2;want=np.array([-lat,h,fwd]);tgt+=(want-mid)[None]*bump_(t,0,.16,.16)[:,None];fg=G[19]
        # swing the path of the boot round the ball until it travels the way the ball will go
        v=tgt[c+1]-tgt[c-1];fix=np.arctan2(np.sin(dr-np.arctan2(v[0],v[2])),np.cos(dr-np.arctan2(v[0],v[2])));wr=bump_(t,0,.2,.24)*(0 if give else fix);tgt=tgt[c]+RY(wr).apply(tgt-tgt[c]);fg=RY(wr)*fg
        if give:tgt=tgt-np.array([np.sin(dr),-.1,np.cos(dr)])[None]*(give*ramp_(t,0,.14)*(1-ramp_(t,.2,.4)))[:,None]
        op=open_*np.interp(np.degrees(dr),[-45,-20,0,60],[-.35,.25,1,1.05])
        if open_:w=op*bump_(t,0,.2,.22);G=turn(G,17,[0,1,0],-w*.45);fg=RY(wr)*Ro.from_rotvec(np.c_[0*w,-w,0*w])*G[19]
        # settle the hips so the striking leg truly reaches, plant foot unmoved
        R_=.965*(np.linalg.norm(OFF[14])+np.linalg.norm(OFF[15]));P=gfk(root,G);d=tgt-P[17];need=gf(np.clip(-d[:,1]-np.sqrt(np.maximum(R_*R_-d[:,0]**2-d[:,2]**2,.05)),0,.2)*bump_(t,0,.14,.12),2.5)*1.25;root=root.copy();root[:,1]-=need;G=ik(root,G,0,pl,pf)
        G=ik(root,G,1,tgt,fg);out(f'{tag}x{s}',root,G,c,kind,1,tail);CL[-1]['d']=round(float(np.degrees(dr)));CL[-1]['p']=p if p is not None else .7
S1=(.75,1.25,1.8)
WAYS=(-42,-20,0,22,46)
for i,(s,f) in enumerate((('10_05',149),('10_03',68),('10_06',204),('74_03',107))):
    for d in WAYS:
        kick(f'pass{i}{d:+}s',s,f,'pass',open_=1.05,low=.85,follow=.3,sc=S1,tail=8,d=d,p=.3,post=38)
        kick(f'pass{i}{d:+}f',s,f,'pass',open_=.8,low=.35,follow=.8,sc=S1,tail=11,d=d,p=.85,arms=.2)
for i,(s,f) in enumerate((('10_02',175),('10_06',204),('11_01',202),('74_04',80))):
    for d in WAYS:kick(f'shot{i}{d:+}',s,f,'shot',sc=(.9,1.35,1.9),lat=.24,fwd=.34,lean=-.08 if i<3 else 0,arms=.25,tail=15,d=d,p=.9)
for i,(s,f) in enumerate((('10_06',204),('11_01',202))):
    for d in WAYS:kick(f'finesse{i}{d:+}',s,f,'finesse',open_=.8,low=.2,follow=.85,sc=(.9,1.4,1.9),lat=.24,fwd=.34,across=.35,arms=.35,tail=15,d=d)
for i,(s,f) in enumerate((('74_06',85),('74_03',107))):
    for d in(-28,0,30):kick(f'chip{i}{d:+}',s,f,'chip',low=.55,follow=.35,lean=.16,sc=(.9,1.6),lat=.24,fwd=.34,h=.08,tail=12,d=d)
for i,(s,f) in enumerate((('10_03',68),('11_01',202),('10_01',298))):
    for d in WAYS:kick(f'lob{i}{d:+}',s,f,'lob',open_=.35,lean=.18,sc=(.9,1.4,1.9),arms=.3,tail=14,d=d)
for i,(s,f) in enumerate((('74_04',80),('74_05',86))):
    for d in(-28,0,30):kick(f'volley{i}{d:+}',s,f,'volley',lean=.22,lat=.3,fwd=.44,h=.62,sc=(1,1.5),arms=.45,tail=16,d=d)
# --- first touches: cushion, across the body, on the turn, outside of the boot ---
for i,(s,f) in enumerate((('10_05',149),('10_03',68),('74_03',107))):
    for d,op in((-55,.9),(-25,.5),(0,1.),(35,1.1),(75,1.15)):kick(f'trap{i}{d:+}',s,f,'trap',open_=op,low=1,follow=.05,sc=(.45,.95,1.6),lat=.2 if d<40 else .12,fwd=.33 if d<60 else .28,h=.09,tail=12,d=d,p=.1,give=.1,pre=26,post=32,hips=.35)
# --- back-heel: a stride with the boot flicked behind ---
def heel():
    root,G=raw('35_01');root=ground(root,G);P=gfk(root,G);k=None;c0=contacts(P)
    hd=YAWF(G);loc=RY(-hd).apply(P[19]-P[15])
    for q in range(40,len(root)-50):
        if c0[0][q] and not c0[1][q] and loc[q-1,2]<.0<=loc[q,2]:k=q;break
    a=k-30;s=slice(a,k+46);root=root[s];G=[g[s] for g in G];c=34;n=len(root);t=(np.arange(n)-c)/FPS;hy=YAWF(G)[c];iy=RY(np.full(n,-hy));o=root[c]*[1,0,1];root=iy.apply(root-o);G=[iy*g for g in G]
    P=gfk(root,G);tgt=P[19].copy();w=bump_(t,0,.1,.12)[:,None];fw=bump_(t,-.16,.12,.1)[:,None];tgt+=(np.array([-.13,.17,-.1])-P[19][c])*w+(np.array([0,.1,.12]))*fw+(np.array([0,.16,-.12]))*bump_(t,.12,.1,.18)[:,None]
    G=turn(G,1,[1,0,0],.1*bump_(t,0,.2,.25));G=turn(G,3,[0,1,0],-.5*bump_(t,0,.2,.3));G=ik(root,G,1,tgt,Ro.from_rotvec(np.c_[.35*w[:,0],0*w[:,0],0*w[:,0]])*G[19])
    for q in(1,1.8,2.6):out(f'heelx{q}',root,G,c,'backheel',q,12)
heel()
# --- headers and body control ---
def body(tag,src,a,b,c,kind,fn,sc=(1,),tail=14,rate=1):
    root,G=cut(src,a,b)
    if rate!=1:root,G=rs(root,G,rate);c=a+int((c-a)/rate)
    n=len(root);c=c-a;t=(np.arange(n)-c)/FPS;hy=YAWF(G)[c];iy=RY(np.full(n,-hy));o=root[c]*[1,0,1];root=iy.apply(root-o);G=[iy*g for g in G];root,G=fn(root,G,t,c)
    for q in sc:out(f'{tag}x{q}',root,G,c,kind,q,tail)
def nod(amp):
    def f(root,G,t,c):
        # arch back, then snap the trunk and neck through the ball; arms out for balance
        w=-amp*bump_(t,-.13,.14,.09)+amp*1.15*bump_(t,.03,.09,.2);G=turn(G,1,[1,0,0],w*.45);G=turn(G,2,[1,0,0],w*.4);G=turn(G,3,[1,0,0],w*.55);b=bump_(t,-.05,.25,.3)
        G=turn(G,6,[0,0,1],.75*b);G=turn(G,10,[0,0,1],-.75*b);G=turn(G,7,[0,1,0],-.6*b);G=turn(G,11,[0,1,0],.6*b);return root,G
    return f
body('head0','16_02',102,166,125,'header',nod(.42));body('head1','16_01',50,112,74,'header',nod(.42));body('head2','13_39',72,136,95,'header',nod(.38));body('head3','75_01',42,112,75,'header',nod(.4),sc=(1,1.4))
body('nod0','16_18',20,90,54,'nod',nod(.5),sc=(1,1.6));body('nod1','105_34',0,80,34,'nod',nod(.55),sc=(1,))
def chest(root,G,t,c):
    b=bump_(t,.02,.2,.3);G=turn(G,1,[1,0,0],-.34*b);G=turn(G,2,[1,0,0],-.2*b);G=turn(G,3,[1,0,0],.62*b);G=turn(G,6,[0,0,1],.7*b);G=turn(G,10,[0,0,1],-.7*b);G=turn(G,7,[0,1,0],-.5*b);G=turn(G,11,[0,1,0],.5*b);root=root.copy();root[:,1]-=.05*b;return root,G
body('chest0','16_18',20,90,54,'chest',chest,sc=(1,1.7));body('chest1','105_34',0,80,34,'chest',chest)
def thigh(root,G,t,c):
    b=bump_(t,0,.17,.2);G=turn(G,1,[1,0,0],-.12*b);P=gfk(root,G);hip=P[17];k=hip+np.array([-.02,-.02,.42]);tg=k+np.array([0,-.40,.02]);G=ik(root,G,1,P[19]+(tg-P[19])*b[:,None],G[19]);G=turn(G,6,[0,0,1],.5*b);G=turn(G,10,[0,0,1],-.5*b);return root,G
body('thigh0','16_18',20,90,54,'thigh',thigh,sc=(1,1.7));body('thigh1','105_34',0,80,34,'thigh',thigh)
# --- goalkeeper ---
def ready(root,G,t,k=1.):
    P=gfk(root,G);w=np.full(len(t),k);A=[P[15].copy(),P[19].copy()]
    for sd in(0,1):A[sd]=A[sd]+(np.array([.24 if sd==0 else -.24,REST_ANK,.02])-A[sd])
    r=root.copy();r[:,0]=0;r[:,2]=-.06;r[:,1]-=.13*k;G=turn(G,1,[1,0,0],.32*w);G=turn(G,3,[1,0,0],-.26*w)
    for sd in(0,1):G=ik(r,G,sd,A[sd],RY(np.full(len(t),.3 if sd==0 else -.3))*G[15+4*sd]*Ro.identity(len(t)),[.45 if sd==0 else -.45,0,1])
    for sd in(0,1):G=arm(r,G,sd,np.tile([.3 if sd==0 else -.3,1.0,.38],(len(t),1)),w)
    return r,G
def save(tag,kind,hy,hz,crouch,c=22,n=72,wide=.09):
    root,G=raw('105_34',0,3);root=ground(root,G);root,G=root[:n],[g[:n] for g in G];t=(np.arange(n)-c)/FPS;h=YAWF(G)[0];iy=RY(np.full(n,-h));root=iy.apply(root-root[0]*[1,0,1]);G=[iy*g for g in G];r,G=ready(root,G,t)
    b=ramp_(t,-.3,-.02)*(1-ramp_(t,.45,.8));P=gfk(r,G);A=[P[15].copy(),P[19].copy()];FG=[G[15],G[19]];r=r.copy();r[:,1]-=crouch*b;r[:,2]-=crouch*.35*b;G=turn(G,1,[1,0,0],crouch*1.7*b);G=turn(G,3,[1,0,0],-crouch*1.0*b)
    for sd in(0,1):G=ik(r,G,sd,A[sd],FG[sd],[.5 if sd==0 else -.5,0,1])
    hold=ramp_(t,.02,.24);
    for sd in(0,1):
        tg=np.tile([wide if sd==0 else -wide,hy,hz],(n,1))+(np.c_[np.full(n,wide if sd==0 else -wide),np.minimum(1.05,gfk(r,G)[3][:,1]-.3),np.full(n,.3)]-np.array([wide if sd==0 else -wide,hy,hz]))*hold[:,None];G=arm(r,G,sd,tg,ramp_(t,-.3,-.01))
    out(tag,r,G,c,kind,1,40,y=hy)
save('catch0','catch',1.25,.42,.02);save('catch1','catch',1.75,.36,.0);save('catch2','catch',2.1,.3,.0);save('catch3','catch',.95,.42,.12);save('scoop0','scoop',.2,.42,.42);save('scoop1','scoop',.5,.42,.3)
def dive(tag,hh,reach,c=26):
    """built by hand: load the near leg, drive sideways, stretch flat with both hands to the ball, land on the side and slide. Goes to the keeper's right (-x); mirrored for the left."""
    n=c+44;root,G=raw('105_34',0,3);root=ground(root,G);root,G=root[:n],[g[:n] for g in G];t=(np.arange(n)-c)/FPS;h=YAWF(G)[0];iy=RY(np.full(n,-h));root=iy.apply(root-root[0]*[1,0,1]);G=[iy*g for g in G];r,G=ready(root,G,t);P0=gfk(r,G);T0=-c/FPS
    u=ramp_(t,T0+.06,0);land=ramp_(t,.04,.26);r=r.copy();top=np.interp(hh,[.15,1.2,2.2],[.42,.85,1.16]);y0=r[0,1]
    fl=np.interp(hh,[.15,1.2,2.2],[1.38,1.2,.92]);roll=fl*ramp_(t,T0+.1,.0)+(1.50-fl)*land
    r[:,1]=y0-.12*bump_(t,T0+.1,.09,.08);r[:,1]+=(top-r[:,1])*ramp_(t,T0+.12,0);r[:,1]+=(.17-r[:,1])*land
    r[:,0]-=u*max(0,reach-.95)+.3*ramp_(t,0,.45)
    G=turn(G,0,[0,0,1],roll) # feet leave last, body lays out to the right
    G=turn(G,1,[0,0,1],.22*bump_(t,0,.2,.25));G=turn(G,1,[1,0,0],-.22*ramp_(t,T0+.1,0));P=gfk(r,G)
    ax=np.stack([-np.sin(roll),np.cos(roll),0*roll],1) # body's own up axis
    sh=P[3];tip=sh+ax*.62+np.array([0,0,.16]);want=tip.copy();want[:,1]=np.where(t<.02,want[:,1]+(hh-want[:,1])*ramp_(t,-.2,0),want[:,1]);want[:,1]=np.maximum(want[:,1],.1)
    for sd in(0,1):G=arm(r,G,sd,want+np.array([0,.07 if sd==0 else -.07,0]),ramp_(t,T0+.12,-.02))
    # legs trail: push-off (right) leg stays long, the other knee tucks
    dn=-ax;push=ramp_(t,T0+.02,T0+.2)
    for sd in(0,1):
        P=gfk(r,G);hip=P[13+4*sd];plant=P0[15+4*sd];free=hip+dn*(.80 if sd==1 else .62)+np.array([0,.10 if sd==0 else 0,.02 if sd==1 else .22]);free[:,1]=np.maximum(free[:,1],.10+(.14 if sd==0 else 0));k=ramp_(t,(-.12 if sd==1 else -.2),(.02 if sd==1 else -.02))[:,None];tg=plant*(1-k)+free*k;G=ik(r,G,sd,tg,None,[.3 if sd==0 else -.1,.15,1])
        G=list(G);G[15+4*sd]=Slerp([0,1],Ro.concatenate([Ro.identity(),Ro.identity()]))([0]*n)*G[15+4*sd]
    out(tag,r,G,c,'dive',1,44,noclean=True,y=hh,r=reach)
for i,(hh,re) in enumerate(((.18,1.5),(.18,2.5),(.7,1.7),(.8,2.7),(1.3,1.5),(1.35,2.6),(1.9,1.4),(2.05,2.4))):dive(f'dive{i}',hh,re)
def rise(tag,src,a,b,rate):
    root,G=cut(src,a,b);root,G=rs(root,G,rate);n=len(root);h=YAWF(G)[-1];iy=RY(np.full(n,-h));root=iy.apply(root-root[-1]*[1,0,1]);G=[iy*g for g in G];out(tag,root,G,n-2,'getup',1,2,noclean=True)
rise('up0','140_04',255,415,2.3);rise('up1','140_03',235,378,2.1)

def stance():
    root,G=raw('105_34',0,2.4);root=ground(root,G);n=len(root)-1;u=np.arange(n+1)/n;t=u*0
    h=YAWF(G)[0];iy=RY(np.full(n+1,-h));root=iy.apply(root-root[0]*[1,0,1]);G=[iy*g for g in G];root=root+u[:,None]*(root[0]-root[n]);L=[]
    for k in range(NJ):l=G[0] if k==0 else G[PAR[k]].inv()*G[k];L.append(l*Ro.from_rotvec((l[n].inv()*l[0]).as_rotvec()[None]*u[:,None]))
    H=[]
    for k in range(NJ):H.append(L[k] if k==0 else H[PAR[k]]*L[k])
    r,H=ready(root,H,t);r[:,1]+=.012*np.sin(2*np.pi*u*2);r=r[:n];H=[g[:n] for g in H];P=gfk(r,H)
    for sd in(0,1):H=ik(r,H,sd,np.tile([.24 if sd==0 else -.24,REST_ANK,.02],(n,1)),RY(np.full(n,.3 if sd==0 else -.3)),[.45 if sd==0 else -.45,0,1])
    z=np.zeros(n);emit('ready',r,H,[np.ones(n,bool)]*2,'act:ready',True,'ready',(np.zeros((n,2)),z,np.zeros((n,2)),z))
stance()
