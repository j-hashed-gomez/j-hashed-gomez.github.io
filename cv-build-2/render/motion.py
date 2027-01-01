import subprocess, sys, glob, os
import numpy as np, imageio_ffmpeg
FF = imageio_ffmpeg.get_ffmpeg_exe(); FPS = 24
W, H = 192, 144
def frames(f):
    raw = subprocess.run(['nice','-n','10',FF,'-loglevel','error','-i',f,'-vf',f'scale={W}:{H}:in_color_matrix=bt709','-f','rawvideo','-pix_fmt','rgb24','-'],capture_output=True,check=True).stdout
    return np.frombuffer(raw,np.uint8).reshape(-1,H,W,3).astype(np.float32)/255
def lin(c): return np.where(c<=0.04045,c/12.92,((c+0.055)/1.055)**2.4)
def flashes(sig, ok):
    # count opposing swings of >= 0.1 per pixel in time; returns reversal times
    T = sig.shape[0]; ref = sig[0].copy(); direction = np.zeros(sig.shape[1:],np.int8); ev = np.zeros(sig.shape,bool)
    for t in range(1,T):
        d = sig[t]-ref
        up = (d>=0.1)&ok[t]; dn = (d<=-0.1)&ok[t]
        ev[t] = (up&(direction!=1))|(dn&(direction!=-1))
        direction[up]=1; direction[dn]=-1
        ref = np.where(up|dn, sig[t], np.where((direction==1)&(sig[t]>ref), sig[t], np.where((direction==-1)&(sig[t]<ref), sig[t], ref)))
    return ev
for f in sys.argv[1:]:
    a = frames(f); n = len(a)
    loop = np.concatenate([a,a[:FPS]])
    L = lin(loop); Y = L@np.array([.2126,.7152,.0722],np.float32)
    ev = flashes(Y, (np.minimum(Y, np.roll(Y,1,0))<0.8))
    red = ((L[...,0]/(L.sum(-1)+1e-6))>=0.8).astype(np.float32)*np.maximum(0,(L[...,0]-L[...,1]-L[...,2]))
    evr = flashes(red, np.ones(Y.shape,bool))
    def worst(e):
        best = 0
        for s in range(0, loop.shape[0]-FPS+1):
            # a flash is a pair of opposing changes: more than three a second is over 6 changes
            m = e[s:s+FPS].sum(0) > 6
            # worst 341x256 CSS px window, the frame shown about 835 px wide
            ii = np.pad(m.astype(np.float32),((1,0),(1,0))).cumsum(0).cumsum(1); a_,b_ = 59,78
            win = ii[a_:,b_:]-ii[:-a_,b_:]-ii[a_:,:-b_]+ii[:-a_,:-b_]
            best = max(best, win.max()/(a_*b_))
        return best
    d = np.abs(np.diff(a,axis=0)).mean((1,2,3)); seam = np.abs(a[0]-a[-1]).mean()
    print(f'{os.path.basename(f):22s} frames {n} step median {np.median(d)*255:.2f} max {d.max()*255:.2f} seam {seam*255:.2f} | worst 10-degree window over 3 flashes/s: general {worst(ev)*100:.1f}% red {worst(evr)*100:.1f}%')
