"""Replot Ghia cavity and thermal creep. Ghia inputs are paired RaySpec
Tecplot exports ('Ghia-Re*.dat' and 'Re*-field.dat' with psiProjected).
Run from repo root after placing these files under data/ or set GHIA_DATA.
"""
from rgb import *
import os
from PIL import Image
from matplotlib.patches import Rectangle
from matplotlib.ticker import FormatStrFormatter
def save(fig,p):
    opts={'pil_kwargs':{'lossless':True,'method':4}} if p.suffix=='.webp' else {'pil_kwargs':{'quality':96,'subsampling':0}} if p.suffix=='.jpg' else {}
    fig.savefig(p,**opts)
    plt.close(fig)
    print(p,Image.open(p).size)
def paint(fig,ax,X,Y,z,lev,ticks,title,cax,lines=True,fmt='%g',fontsize=10):
    norm=BoundaryNorm(lev,256)
    field(ax,X,Y,z,lev,norm,None if lines else [])
    lo,hi=np.nanmin(z)<lev[0]-1e-7,np.nanmax(z)>lev[-1]+1e-7
    ext='both' if lo and hi else ('min' if lo else ('max' if hi else 'neither'))
    cb=fig.colorbar(mpl.cm.ScalarMappable(cmap=JET,norm=norm),cax=cax,ticks=ticks,extend=ext,extendfrac=.027)
    cb.minorticks_off()
    cb.ax.yaxis.set_major_formatter(FormatStrFormatter(fmt))
    cb.ax.tick_params(labelsize=fontsize,length=2.5)
    cb.ax.set_title(title,fontsize=fontsize+1.5,pad=6)
    return cb
def ghia():
    path=Path(os.getenv('GHIA_DATA','data'))
    for re in (100,400,1000,3200,5000,10000):
        a=np.loadtxt(path/f'Ghia-Re{re}.dat',skiprows=3)
        b=np.loadtxt(path/f'Re{re}-field.dat',skiprows=3)
        err=np.abs(a[:,:4]-b[:,:4]).max()
        print(re,err,a[:,[2,3,4,6]].min(0),a[:,[2,3,4,6]].max(0))
        assert err<1e-5
        m=int(len(a)**.5)
        X,Y,U,V,S,R,T=a.T[:7].reshape(7,m,m)
        assert np.max(abs(np.hypot(U,V)-S))<1e-6
        psi=b[:,-1].reshape(m,m)
        home=ROOT/'ghia'
        def stream(ax,lw):
            minus=np.linspace(psi.min()*.98,psi.min()*.05,14)
            plus=psi.max()*np.array([.02,.10,.25,.47,.72,.94])
            levels=np.r_[minus,plus] if psi.max()>1e-8 else minus
            ax.contour(X,Y,psi,levels=levels,colors='black',linewidths=lw,
                       path_effects=[pe.withStroke(linewidth=lw+.72,foreground=(1,1,1,.85))])
        fig=plt.figure(figsize=(6.56,5.104),dpi=250)
        left,bottom,h=.119,.133,.822
        w=h*1276/1640
        ax=fig.add_axes([left,bottom,w,h])
        paint(fig,ax,X,Y,S,np.linspace(0,1,26),np.linspace(0,1,6),r'$|\mathbf{u}|/U$',
            fig.add_axes([left+w+.037,bottom,.031,h]),False,'%.1f',11)
        stream(ax,.47)
        ax.set(xlabel=r'$x/L$',ylabel=r'$y/L$',aspect='equal')
        save(fig,home/f're{re}-speed.webp')
        if re==1000:
            fig=plt.figure(figsize=(4,4),dpi=195)
            ax=fig.add_axes([0,0,1,1])
            field(ax,X,Y,S,np.linspace(0,1,26),BoundaryNorm(np.linspace(0,1,26),256),[])
            stream(ax,.64)
            ax.set_axis_off()
            save(fig,home/'re1000-card.webp')
        fig=plt.figure(figsize=(13.5,3.5),dpi=256)
        for j,(Z,low,high,title,fmt) in enumerate([(U,-.45,1.05,r'$u/U$','%.2f'),(V,-.72,.42,r'$v/U$','%.2f'),(100*(T-1),-.03,.084,r'$100(T/T_0-1)$','%.3f')]):
            # Extend the same boundaries at higher Re if the corner extrema require it.
            step=(high-low)/20
            low-=step*max(0,int(np.ceil((low-Z.min())/step-1e-8)))
            high+=step*max(0,int(np.ceil((Z.max()-high)/step-1e-8)))
            levels=np.linspace(low,high,1+round((high-low)/step))
            ticks=levels[::4]
            x=.041+j*.323
            ax=fig.add_axes([x,.163,.207,.207*13.5/3.5])
            cb=paint(fig,ax,X,Y,Z,levels,ticks,'',fig.add_axes([x+.221,.163,.0095,.207*13.5/3.5]),True,fmt,9)
            cb.set_label(title,fontsize=10.2,labelpad=4)
            ax.set(xlabel='$x/L$',aspect='equal')
            ax.tick_params(labelsize=9,pad=2)
            if j==0:ax.set_ylabel('$y/L$')
        save(fig,home/f're{re}-fields.webp')
def thermal():
    d=ROOT/'thermal-creep/data';out=d.parent/'fig'
    fig2=plt.figure(figsize=(11.2,7.2),dpi=200)
    for j,case in enumerate(['D5','S3']):
        x,y,dx,dy,n,u,v,_,T,P=np.loadtxt(d/(case+'_boltzmann_fields.csv'),delimiter=',',skiprows=1).T
        x=x-10;u=u*353.4764643646427;v=v*353.4764643646427
        T=T*300;P=P*696.749675
        # The finite-volume cells are rectangular. Reconstruct each contiguous
        # region on its own tensor grid, without interpolating across the walls.
        vec=[u,v,T,P]
        X,Y=np.meshgrid(np.linspace(-10,15,1251),np.linspace(-5,5,501))
        def regular(mask,xg,yg):
            xx,ix=np.unique(x[mask],return_inverse=True)
            yy,iy=np.unique(y[mask],return_inverse=True)
            assert len(xx)*len(yy)==mask.sum()
            for k,z in enumerate(vec):
                arr=np.zeros((len(yy),len(xx)));arr[iy,ix]=z[mask]
                full=np.vstack([arr[::-1]*(-1 if k==1 else 1),arr])
                yy0=np.r_[-yy[::-1],yy]
                h=np.array([np.interp(xg,xx,r) for r in full])
                yield np.array([np.interp(yg,yy0,r) for r in h.T]).T
        flow=np.full((4,*X.shape),np.nan)
        for mask,mx,my in [(x<0,X[0]<0,5),((x>=0)&(x<=5),(X[0]>=0)&(X[0]<=5),.5),(x>5,X[0]>5,5)]:
            rows=abs(Y[:,0])<my+1e-7
            for dst,val in zip(flow,regular(mask,X[0,mx],Y[rows,0])):
                dst[np.ix_(rows,mx)]=val
        vel=np.hypot(flow[0],flow[1])
        print(case,'thermal limits',np.nanmin(flow,axis=(1,2)),np.nanmax(flow,axis=(1,2)))
        fig=plt.figure(figsize=(7.82,9.01),dpi=200)
        vmax=10 if j==0 else 22
        def streamline(ax):
            ax.streamplot(X[0],Y[:,0],flow[0],flow[1],color='white',density=(1.47,1.06),linewidth=.46,arrowsize=.55,zorder=3)
            for y0 in (-5,.5):
                ax.add_patch(Rectangle((0,y0),5,4.5,fc='0.77',ec='black',lw=.65,zorder=6))
        for i,(z,lo,hi,txt,unit) in enumerate([(flow[2],300,363,'Temperature','K'),(flow[3],610,700,'Pressure','Pa'),(vel,0,vmax,'Speed and streamlines','m/s')]):
            y0=.688-i*.312
            ax=fig.add_axes([.098,y0,.77,.77*7.82/9.01*.4])
            ticks=np.linspace(lo,hi,6) if i==2 else np.linspace(lo,hi,4)
            paint(fig,ax,X,Y,z,np.linspace(lo,hi,28),ticks,unit,fig.add_axes([.887,y0,.017,.77*7.82/9.01*.4]),i!=2)
            if i==2:
                streamline(ax);ax.set_xlabel('$x/h$  (channel inlet at 0)',labelpad=1)
            else:
                for wall in [-5,.5]:ax.add_patch(Rectangle((0,wall),5,4.5,fc='0.77',ec='black',lw=.65))
            ax.set(xlim=(-10,15),ylim=(-5,5),aspect='equal',ylabel='$y/h$')
            ax.set_title('('+('abc'[i])+')   '+txt,loc='left',fontsize=11,pad=4)
            ax.tick_params(labelsize=9,pad=2)
        save(fig,out/('tc_domain_'+case+'.png'))
        if j==0:
            fig=plt.figure(figsize=(8,3.2),dpi=200)
            ax=fig.add_axes([0,0,1,1]);lev=np.linspace(0,10,27)
            field(ax,X,Y,vel,lev,BoundaryNorm(lev,256),[])
            streamline(ax);ax.set(xlim=(-10,15),ylim=(-5,5));ax.set_axis_off()
            save(fig,out/'tc_hero.jpg')
        ref=np.loadtxt(d/(case+'_dsmc_channel.dat'),comments='%')
        ref=ref[np.lexsort((ref[:,1],ref[:,2]))].reshape(20,100,-1)
        # Use the lower ten rows directly. The data centres straddle y=0.
        xr=ref[0,:,1]*1e6-10;yr=ref[:10,0,2]*1e6-5
        assert np.all(yr<0) and xr[0]>0 and xr[-1]<5
        ranges=[(5.3,9.8),(630.4,681.4),(304.2,357.)] if j==0 else [(18.3,20.7),(647.4,660.1),(317.3,336.2)]
        mask=(x>=0)&(x<=5)
        for i,(field_idx,refcol,unit) in enumerate([(0,3,'Axial velocity (m/s)'),(3,7,'Pressure (Pa)'),(2,6,'Temperature (K)')]):
            xg=np.linspace(0,5,501);yg=np.linspace(0,.5,51)
            z=list(regular(mask,xg,yg))[field_idx]
            low,high=ranges[i]
            lev=np.linspace(low,high,21)
            norm=BoundaryNorm(lev,256)
            x0=.058+.495*j;y0=.713-.318*i
            ax=fig2.add_axes([x0,y0,.327,.243])
            field(ax,xg,yg,z,lev,norm,lev[4:-1:4])
            inner=np.pad(ref[:10,:,refcol],1,mode='edge')
            field(ax,np.r_[0,xr,5],np.r_[-.5,yr,0],inner,lev,norm,[])
            ax.axhline(0,lw=.85,c='white')
            label(ax,.025,.94,'Boltzmann',fontsize=10)
            label(ax,.025,.06,'DSMC',fontsize=10,va='bottom')
            ax.set(ylim=(-.5,.5),xlim=(0,5),yticks=[-.5,0,.5],ylabel='$y/h$')
            if i==0:ax.set_title(('D5    Diffuse walls' if not j else 'S3    Specular walls'),loc='left',pad=5,fontsize=12)
            if i==2:ax.set_xlabel('$x/h$',labelpad=1)
            cb=fig2.colorbar(mpl.cm.ScalarMappable(cmap=JET,norm=norm),cax=fig2.add_axes([x0+.339,y0,.012,.243]),
                ticks=np.linspace(low,high,5),format='%.1f',extend='both',extendfrac=.038)
            cb.minorticks_off()
            cb.ax.tick_params(labelsize=9.5,pad=2)
            cb.set_label(unit,fontsize=10.5,labelpad=3)
    save(fig2,out/'tc_channel.png')
if __name__=='__main__':
    import traceback
    for f in [ghia,thermal]:
        try:f()
        except Exception:traceback.print_exc()
