"""Render Boltzmann-SI's scalar sections from the site's CSV exports.
Run from the repository root with python tools/rgb.py (requires numpy,
matplotlib, pillow, opencv-python-headless). No solver or fitted field.
Design reference: E. Roohi and A. Shoja-Sani, JFM 1283 R1, Fig. 14.
"""
import sys
from pathlib import Path
from functools import lru_cache
import numpy as np
import matplotlib as mpl
mpl.use("Agg")
from matplotlib import pyplot as plt, tri, patheffects as pe
from matplotlib.colors import BoundaryNorm
from matplotlib.patches import Polygon
from matplotlib.ticker import MaxNLocator, FuncFormatter
from matplotlib.path import Path as PolyPath
import cv2

cv2.setNumThreads(1)
mpl.rcParams.update({'font.family':'serif','font.serif':['STIXGeneral','DejaVu Serif'],
    'mathtext.fontset':'stix','font.size':11,'axes.linewidth':0.72,'xtick.major.width':0.65,
    'ytick.major.width':0.65,'xtick.major.size':3,'ytick.major.size':3,
    'xtick.major.pad':3,'ytick.major.pad':3,'contour.negative_linestyle':'solid',
    'savefig.facecolor':'white','axes.unicode_minus':True})
ROOT=Path('docs') if Path('docs').is_dir() else Path('web/docs')
D=ROOT/'boltzmannFoam/fields-0.14'
JET=mpl.colormaps['jet']
CASES={'c10fine':'Q-cylinder01','c10k05':'Q-cylinder05','c10k25':'Q-cylinder25',
       'c25k25':'Q-cylinderM25k25','split25':'wedgeHS','split05':'hs05','xnew':'Q-x38new'}
KNS={'01':'0.01','002':'0.002','05':'0.05','25':'0.25','HS':'0.25'}
@lru_cache(None)
def data(name):
    return np.loadtxt(D/name,delimiter=',',skiprows=1)
def kind(case):
    if 'cyl' in case:return 'cyl'
    if 'x38' in case:return 'x'
    if case in ['Q-orion','Q-eft1']:return 'ori'
    return 'wedge'
def kn(case):
    return next((v for k,v in KNS.items() if case.endswith(k)),None)
def mach(case):return 25 if 'M25' in case else (8 if kind(case) in ('ori','x') else 10)
@lru_cache(None)
def body(case):
    # Planar coordinates in mm. Draw the section of each computed wall.
    g=kind(case)
    if g=='cyl':
        t=np.linspace(0,2*np.pi,721)
        return np.c_[152.4*(1-np.cos(t)),152.4*np.sin(t)]
    if g=='wedge':
        return np.array([[0,0],[864.3,152.4],[864.3,-152.4]])
    if g=='ori':
        f=data(('Q-EFT1' if case=='Q-eft1' else case)+'-profile.csv')[:,:2]*280
        return np.vstack((f,f[::-1]*[1,-1]))
    # Innermost strip of faces on the half model, sorted around its section.
    f=data(case+'-wall.csv')[:,:3]*1000
    xy=f[f[:,1]<(2.5 if case=='Q-x38new' else 3.0)][:,[0,2]]
    return xy[np.argsort(np.arctan2(xy[:,1]+10,xy[:,0]-216))]
def inside(case,x,y):
    g=kind(case)
    if g=='cyl': return ((x-152.4)**2+y**2<152.4**2)
    if g=='wedge':return (x<=864.3)&(np.abs(y)<=x*(152.4/864.3))
    path=PolyPath(body(case))
    return path.contains_points(np.c_[x.ravel(),y.ravel()]).reshape(x.shape)
def exchange(a,case,n):
    # One simultaneous conservative 1/8 exchange along every valid gas edge.
    x,y=a[:,:2].T*1000
    _,i=np.unique(x,return_inverse=True)
    _,j=np.unique(y,return_inverse=True)
    b=np.full((j.max()+1,i.max()+1),-1,dtype=int)
    b[j,i]=np.arange(len(x))
    assert len(set(zip(i,j)))==len(x)
    edges=[]
    for p,q in [(b[1:],b[:-1]),(b[:,1:],b[:,:-1])]:
        valid=(p>=0)&(q>=0)
        p,q=p[valid],q[valid]
        for w in (.25,.5,.75):
            ok=~inside(case,w*x[p]+(1-w)*x[q],w*y[p]+(1-w)*y[q])
            p,q=p[ok],q[ok]
        edges.append((p,q))
    f=a[:,2:4].copy()
    for _ in range(n):
        old=f.copy()
        for p,q in edges:
            df=(old[p]-old[q])*.125
            f[p]-=df
            f[q]+=df
    assert np.allclose(f.sum(0),a[:,2:4].sum(0))
    return np.c_[a[:,:2],f]
def display_grid(case,mode):
    g=kind(case)
    box={'cyl':(-160,492,206),'wedge':(-145,1060,385),
         'ori':(-64,466,168),'x':(-133,428,179)}[g]
    if mode=='x':box=(-82,410,120)
    if mode=='ori':box=(-74,430,157)
    x0,x1,h=box
    nx=901
    ny=round(h*(nx-1)/(x1-x0))
    xs=np.linspace(x0,x1,nx)
    ys=np.linspace(-h,h,2*ny+1)
    if g in ('cyl','wedge'):ys=ys[ny:]
    return np.meshgrid(xs,ys)
def interp(a,case,X,Y,cols=(2,3),blur=0):
    # Linear interpolation on the solver's own grid. Mirror symmetric cells only.
    xy=a[:,:2]*1000
    v=a[:,list(cols)]
    if kind(case) in ('cyl','wedge'):
        close=xy[:,1]<max(50,Y.max()*.2)
        xy=np.vstack((xy,xy[close]*[1,-1]));v=np.vstack((v,v[close]))
    keep=~inside(case,*xy.T)
    xy=xy[keep];v=v[keep]
    mesh=tri.Triangulation(*xy.T)
    triangles=mesh.triangles
    # Mask chords that cut the body. At the surface use a nearest gas-side
    # extension across the unpopulated fraction of the last cell.
    cx=xy[triangles].mean(1)
    bad=inside(case,*cx.T)
    for i in range(3):
        mid=.5*(xy[triangles[:,i]]+xy[triangles[:,i-1]])
        bad |= inside(case,*mid.T)
    mesh.set_mask(bad)
    wall=inside(case,X,Y)
    fields=[]
    finder=mesh.get_trifinder()
    ids=finder(X,Y)
    valid=(ids>=0)&~wall
    missing=(~valid)&~wall
    dist,labels=cv2.distanceTransformWithLabels((~valid).astype('uint8'),cv2.DIST_L2,5,labelType=cv2.DIST_LABEL_PIXEL)
    if np.any(missing):
        assert dist[missing].max()<45,(case,dist[missing].max())
    for col in v.T:
        f=tri.LinearTriInterpolator(mesh,col,trifinder=finder)(X,Y).filled(np.nan)
        f[missing]=f[valid][labels[missing]-1]
        if blur:
            def smooth(arr):return cv2.GaussianBlur(arr,(0,0),blur,borderType=cv2.BORDER_REFLECT)
            num=smooth(np.where(wall,0.,f))
            den=smooth((~wall).astype(float))
            f=np.where(dist<1e-6,num/np.maximum(den,1e-12),f)
        f[wall]=np.nan
        assert np.isfinite(f[~wall]).all()
        fields.append(f)
    return fields
def bounds(case,pair,c):
    g=kind(case)
    if c==0:
        if g=='x':return 1000
        if g=='ori':return 1300
        if g=='cyl':
            if mach(case)==25:return 35000
            return 6000 if pair and kn(case)=='0.25' else 7000
        return 4000 if pair or case=='wedgeHS' else 3500 if kn(case) in ['0.002','0.01'] else 4000
    if g=='x':return 8
    if g=='ori':return 8.5
    if pair and g=='cyl':return {'0.01':10,'0.05':6,'0.25':3}[kn(case)]
    return mach(case)
def scale(hi):
    n={1300:26,8.5:17,3500:28,35000:28,7000:28,10:25,25:25,1000:25,4000:25}.get(hi,24)
    lev=np.linspace(0,hi,n+1)
    return lev,BoundaryNorm(lev,256)
def tick(x,_=0):return f'{x:g}'.replace('-','−')
def bar(fig,cax,levels,norm,name,ticks=None,extend='neither',marked=()):
    hi=levels[-1]
    if ticks is None:
        count={7000:7,3500:7,35000:7,8:4,8.5:5,3:6,6:6,6000:6,1300:5}.get(hi,5)
        ticks=np.linspace(0,hi,count+1)
        if hi==1300:ticks=[0,250,500,750,1000,1300]
    cb=fig.colorbar(mpl.cm.ScalarMappable(norm=norm,cmap=JET),cax=cax,ticks=ticks,
                    extend=extend,extendfrac=.026,spacing='proportional')
    cb.ax.yaxis.set_major_formatter(FuncFormatter(tick))
    cb.ax.set_title(name,pad=7,fontsize=12)
    cb.ax.tick_params(labelsize=10.4,length=3,pad=3)
    for v in marked:cb.ax.axhline(v,color='k',lw=.5)
    return cb
def field(ax,X,Y,f,lev,norm,lines=None,colors='k',lw=.31):
    ax.contourf(X,Y,np.clip(f,lev[0],lev[-1]),levels=lev,cmap=JET,norm=norm,
                corner_mask=True,antialiased=False)
    if lines is None:lines=lev[2:-1:2]
    if len(lines):ax.contour(X,Y,f,levels=lines,colors=colors,linewidths=lw,alpha=.92)
def silhouette(ax,case,unit=1):
    ax.add_patch(Polygon(body(case)/unit,fc='0.77',ec='black',lw=.74,zorder=7,joinstyle='round'))
def label(ax,x,y,s,**kw):
    opts=dict(fontsize=11,color='white',va='top',weight='bold',zorder=10,
              path_effects=[pe.withStroke(linewidth=1.1,foreground=(0,0,0,.72))])
    opts.update(kw)
    ax.text(x,y,s,transform=ax.transAxes,**opts)
def plot(case,X,Y,values,out,c,aux=None,mode='',uv=None):
    g=kind(case); ispair=mode=='pair'
    v=values[c]; hi=bounds(case,ispair,c)
    lev,norm=scale(hi)
    # Use the published file dimensions so fixed-aspect page layouts stay put.
    w,h=(2039,1270) if mode in ('x','ori') else (1996,1248)
    dpi=260
    fig=plt.figure(figsize=(w/dpi,h/dpi),dpi=dpi)
    unit=280 if mode=='ori' else 1
    dx=X.max()-X.min();dy=2*Y.max()
    top=.89 if mode in ('x','ori') else .93
    height=min(top-.145,.763*w/h*dy/dx)
    width=height*h/w*dx/dy
    left=.102+(.763-width)*.5
    bottom=.145+(top-.145-height)*.5
    ax=fig.add_axes([left,bottom,width,height])
    ax.set_xlim(X.min()/unit,X.max()/unit);ax.set_ylim(-Y.max()/unit,Y.max()/unit)
    ax.set_aspect('equal')
    ax.set_facecolor('0.77')
    ax.tick_params(labelsize=10.5)
    ax.xaxis.set_major_locator(MaxNLocator(7,steps=[1,2,2.5,5,10]))
    ax.yaxis.set_major_locator(MaxNLocator(7,steps=[1,2,2.5,5,10]))
    name=r'$T\;(\mathrm{K})$' if c==0 else r'$Ma$'
    under,over=np.nanmin(v)<0,np.nanmax(v)>hi
    marked=()
    if mode=='x' and aux is not None:
        marked=([150,250,400,550,700,850] if c==0 else [1,2,3,4,5,6,7])
        field(ax,X,Y,v,lev,norm,[])
        ax.contour(X,Y,aux[c],levels=marked,colors='black',linewidths=.65)
        ax.set_title('Boltzmann  (colour)      DSMC  (isolines)',loc='left',pad=8,fontsize=11.5)
    elif mode=='ori':
        field(ax,X/unit,Y/unit,v,lev,norm,[])
        name0='Q-EFT1' if case=='Q-eft1' else 'Q-orion'
        z,xref,xb,_=data(name0+'-shock.csv').T
        a,=ax.plot(xb,z,color='k',lw=.86,label='Boltzmann')
        b,=ax.plot(xref,z,color='k',lw=.86,ls=(0,(4,3)),label='UGKS  (Fig. 21)')
        for line in [a,b]:line.set_path_effects([pe.withStroke(linewidth=1.6,foreground='white')])
        ax.legend(loc='lower left',bbox_to_anchor=(0,1.006),frameon=False,ncol=2,fontsize=10.8,borderaxespad=0)
    else:
        field(ax,X,Y,v,lev,norm,[] if uv is not None else None)
        if g in ('wedge','cyl'):
            lower=aux[c] if ispair else v
            field(ax,X,-Y,lower,lev,norm)
            over |= np.nanmax(lower)>hi
        if uv is not None:
            ax.streamplot(X[0,:],Y[:,0],uv[0],uv[1],color='white',density=.94,
                          linewidth=.42,arrowsize=.57,minlength=.13,zorder=5)
    if ispair:
        ax.axhline(0,lw=.72,c='white',zorder=6)
        label(ax,.024,.961,'Boltzmann' + ('  (HS)' if g=='wedge' else ''))
        label(ax,.024,.039,'DSMC  (SPARTA)',va='bottom')
        s=rf'$Ma_\infty={mach(case)}$' + ('     ' if g=='wedge' else '\n')+rf'$Kn_\infty={kn(case)}$'
        ax.text(152.4 if g=='cyl' else 545,0,s,ha='center',va='center',fontsize=11.8,zorder=10,linespacing=1.32)
    elif mode=='x':
        if aux is None:ax.set_title('SPARTA  DSMC' if '-sp-' in out or '-unfiltered-' in out else 'Boltzmann',loc='left',pad=8,fontsize=11.5)
        ax.set_title(r'$Ma_\infty=8,\quad\alpha=20^\circ$',loc='right',pad=8,fontsize=11.5)
    elif mode!='ori':
        if g in ('x','ori'):
            ax.annotate('',(.135,.872),(.045,.822),xycoords='axes fraction',
                        arrowprops=dict(arrowstyle='-|>',lw=.8,color='white'))
            label(ax,.026,.961,r'$Ma_\infty=8$')
        else:
            ax.text(152.4 if g=='cyl' else 545,0,rf'$Ma_\infty={mach(case)}$' + ('     ' if g=='wedge' else '\n')+rf'$Kn_\infty={kn(case)}$',ha='center',va='center',fontsize=11.8,zorder=10,linespacing=1.32)
    silhouette(ax,case,unit)
    axis='y' if g in ('cyl','wedge') else 'z'
    unitlabel=r'/D$' if unit!=1 else r'$  (mm)'
    ax.set_xlabel('$x'+unitlabel,fontsize=12.5,labelpad=2)
    ax.set_ylabel('$'+axis+unitlabel,fontsize=12.5,labelpad=3)
    bar(fig,fig.add_axes([left+width+.025,bottom,.019,height]),lev,norm,name,
        extend='max' if over else 'neither',marked=marked)
    fig.savefig(D/out)
    plt.close(fig)
    print(out,'OK',hi,'extend' if over else '')
def run(series):
    for key in series:
        case=CASES.get(key,key)
        mode=('x' if key=='xnew' else 'pair') if key in CASES else 'ori' if key.startswith('orion-') else ''
        if mode=='ori':case='Q-eft1' if key=='orion-eft' else 'Q-orion'
        X,Y=display_grid(case,mode)
        a=data(case+'-section.csv')
        values=interp(a,case,X,Y)
        if mode=='ori':
            plot(case,X,Y,values,'comparisons/'+key+'.png',0,mode=mode)
            continue
        if mode:
            wedge=key.startswith('split')
            stem=key if wedge else 'comparisons/'+key
            b=data(stem+('-DSMC.csv.gz' if wedge else '-gas.csv.gz'))
            for raw in ([False] if wedge else [False,True]):
                b1=b if raw or wedge else exchange(b,case,2 if mode=='x' else 1)
                aux=interp(b1,case,X,Y)
                for c,f in enumerate(['temperature','mach']):
                    tag='-direct' if raw else '-overlay' if mode=='x' else ''
                    plot(case,X,Y,values,stem+tag+'-'+f+'.png',c,aux,mode)
                    if mode=='x':
                        tag='-unfiltered' if raw else '-sp'
                        plot(case,X,Y,aux,stem+tag+'-'+f+'.png',c,mode=mode)
                        if not raw:plot(case,X,Y,values,stem+'-bf-'+f+'.png',c,mode=mode)
            continue
        for smooth in [False,True]:
            base=('smooth/' if smooth else '')+key
            if smooth:values=interp(a,case,X,Y,blur=2.4)
            for c,f in enumerate(['temperature','mach']):
                plot(case,X,Y,values,base+'-'+f+'.png',c)
            if smooth and (D/(key+'-flow.csv')).exists():
                vel=data(key+'-flow.csv')
                uv=interp(vel,case,X,Y,blur=2.4)
                plot(case,X,Y,values,base+'-streamlines.png',0,uv=uv)
if __name__=='__main__':
    cases=[p.name.split('-section')[0] for p in sorted(D.glob('*-section.csv')) if not p.name.startswith('hs05')]
    run(sys.argv[1:] or list(CASES)+['orion-eft','orion-original']+cases)
