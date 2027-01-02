"""Matched-solver comparison at nominal Kn for the home page.
The only inputs are Q-cylinder*-section.csv, from Boltzmann-SI v0.14.
Use the prescribed argon mass, speed, temperature and nominal densities.
"""
from rgb import *
from matplotlib.ticker import FixedLocator
from matplotlib import cm
from PIL import Image
ASSETS=ROOT/'assets'
def make_fields():
    sets=[]
    for key,rho0,x0,x1 in [('01',2.818e-5,-.84,1.33),('05',5.636e-6,-1.17,1.33),('25',1.127e-6,-2.42,1.42)]:
        case='Q-cylinder'+key
        a=data(case+'-section.csv').copy()
        a[:,3]=a[:,4]*(6.63e-26/1.380649e-23)/(a[:,2]*rho0)
        a[:,2]/=200.
        height=.39*(x1-x0)
        X,Y=np.meshgrid(np.linspace(x0,x1,781),np.linspace(0,height,305))
        t,n=interp(a,case,X*304.8,Y*304.8,blur=2.2)
        print(case,'window',x0,x1,height,'density',np.nanmin(n),np.nanmax(n),'T',np.nanmin(t),np.nanmax(t))
        sets.append((case,X,Y,n,t))
    return sets
levn=np.geomspace(1,25,25)
levt=np.arange(35.)
normn=BoundaryNorm(levn,256,extend='max')
normt=BoundaryNorm(levt,256,extend='max')
def draw(entries,filename):
    wide=len(entries)>1
    w,h=(11.8,3.72) if wide else (4.65,3.67)
    fig=plt.figure(figsize=(w,h),dpi=225)
    pw=3.2 if wide else 3.06
    ph=.78*pw
    y0=.58
    for j,(case,X,Y,n,t) in enumerate(entries):
        x0=.59+j*(pw+.42)
        ax=fig.add_axes([x0/w,y0/h,pw/w,ph/h])
        ax.contourf(X,Y,np.maximum(n,1),levels=levn,cmap=JET,norm=normn,extend='max')
        ax.contour(X,Y,n,levels=levn[3::2],colors='k',linewidths=.30)
        ax.contourf(X,-Y,t,levels=levt,cmap=JET,norm=normt,extend='max')
        ax.contour(X,-Y,t,levels=levt[6::3],colors='k',linewidths=.30)
        ax.axhline(0,color='white',lw=.74,zorder=5)
        silhouette(ax,case,304.8)
        ax.set(xlim=(X.min(),X.max()),ylim=(-Y.max(),Y.max()),aspect='equal')
        ax.tick_params(labelsize=9.6,length=2.7,pad=2)
        ax.set_title(r'$Kn_\infty='+kn(case)+'$',fontsize=13.5,pad=7)
        ax.set_xlabel('$x/D$',fontsize=11.8,labelpad=1)
        if j==0:ax.set_ylabel('$y/D$',fontsize=11.8,labelpad=1)
        ax.xaxis.set_major_locator(MaxNLocator(5,steps=[1,2,5,10]))
        ax.yaxis.set_major_locator(MaxNLocator(4,steps=[1,2,5,10]))
        for row,formula in [(0,r'$\rho/\rho_\infty$'),(1,r'$T/T_\infty$')]:
            label(ax,.035,.946 if row==0 else .054,formula,va='top' if row==0 else 'bottom',fontsize=11.8,
                  path_effects=[pe.withStroke(linewidth=.62,foreground=(0,0,0,.65))])
    for y,norm,ticks,title in [(y0+.53*ph,normn,[1,2,5,10,25],r'$\rho/\rho_\infty$'),
                                (y0,normt,[0,10,20,30],r'$T/T_\infty$')]:
        cax=fig.add_axes([(x0+pw+.12)/w,y/h,.125/w,.47*ph/h])
        cb=fig.colorbar(cm.ScalarMappable(cmap=JET,norm=norm),cax=cax,ticks=ticks,extendfrac=.055)
        cb.ax.set_yticklabels([str(x) for x in ticks])
        cb.ax.tick_params(labelsize=9,length=2,pad=2.5)
        cb.set_label(title,fontsize=10,labelpad=3)
        cb.minorticks_off()
    fig.savefig(ASSETS/filename)
    plt.close(fig)
sets=make_fields()
draw(sets,'cylinder-kn.png')
for entry in sets:
    draw([entry],'cylinder-kn'+entry[0][-2:]+'.png')
