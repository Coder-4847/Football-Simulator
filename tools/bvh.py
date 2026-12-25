import numpy as np
from scipy.spatial.transform import Rotation as Ro
SC=0.056444
def load(fn):
    L=open(fn).read().split('\n');i=0;J=[];st=[]
    while not L[i].startswith('MOTION'):
        t=L[i].split()
        if t:
            if t[0] in('ROOT','JOINT','End'):J.append(dict(n=t[1],p=st[-1] if st else -1,o=None,c=[]))
            elif t[0]=='{':st.append(len(J)-1)
            elif t[0]=='}':st.pop()
            elif t[0]=='OFFSET':J[-1]['o']=np.array(list(map(float,t[1:4])))*SC
            elif t[0]=='CHANNELS':J[-1]['c']=t[2:]
        i+=1
    M=np.array([list(map(float,x.split())) for x in L[i+3:] if x.strip()]);return J,M
def fk(J,M):
    T=len(M);P=[None]*len(J);Q=[None]*len(J);k=0
    for i,j in enumerate(J):
        c=j['c'];o=np.tile(j['o'],(T,1));ax='';cols=[]
        for n in c:
            if 'position' in n:o[:,'XYZ'.index(n[0])]=M[:,k]*SC
            else:ax+=n[0];cols.append(k)
            k+=1
        r=Ro.from_euler(ax,M[:,cols],degrees=True) if cols else Ro.identity(T)
        if j['p']<0:P[i]=o;Q[i]=r
        else:
            p=j['p'];P[i]=P[p]+Q[p].apply(o);Q[i]=Q[p]*r
    return P,Q
