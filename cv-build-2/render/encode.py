import sys, os, subprocess, glob, shutil
from PIL import Image
import imageio_ffmpeg
FF = imageio_ffmpeg.get_ffmpeg_exe()
FPS = 24
OUT = 'media'
os.makedirs(OUT, exist_ok=True)
LIMIT = 490_000
# seconds into the rendered loop of the frame that is read at a glance
POSTER = {'route': 0, 'city': 1.7, 'mono': 2.0, 'mail': 4.0, 'mail-en': 4.0, 'tape': 0.5}

def run(args): subprocess.run(['nice','-n','10',FF,'-y','-hide_banner','-loglevel','error']+args, check=True, stdout=subprocess.DEVNULL, stderr=subprocess.PIPE if False else None, env={**os.environ,'SVT_LOG':'1'})

for d in sys.argv[1:]:
    name, st = d.rsplit('-', 1)
    frames = sorted(glob.glob(f'frames/{d}/f*.jpg')); pre = sorted(glob.glob(f'frames/{d}/pre*.jpg'))
    n, x = len(frames), len(pre)
    loop = f'frames/{d}/loop'; os.makedirs(loop, exist_ok=True)
    for i, f in enumerate(frames):
        im = Image.open(f).convert('RGB')
        k = i - (n - x)
        if k >= 0:
            a = (k + 1) / (x + 1); a = a * a * (3 - 2 * a)
            im = Image.blend(im, Image.open(pre[k]).convert('RGB'), a)
        im.save(f'{loop}/{i:04d}.png', compress_level=1)
    # the loop has no seam, so it can be turned to open on its poster frame
    off = round(POSTER.get(name, 0) * FPS) % n
    turned = f'frames/{d}/turned'; shutil.rmtree(turned, ignore_errors=True); os.makedirs(turned)
    for i in range(n): os.link(f'{loop}/{(i+off)%n:04d}.png', f'{turned}/{i:04d}.png')
    Image.open(f'{turned}/0000.png').save(f'{OUT}/{d}.webp', quality=76, method=6)
    loop = turned
    src = ['-framerate', str(FPS), '-i', f'{loop}/%04d.png']
    vf = ['-vf', 'scale=out_color_matrix=bt709:out_range=tv,format=yuv420p', '-colorspace','bt709','-color_primaries','bt709','-color_trc','bt709','-an','-movflags','+faststart']
    # AV1: the best quality that fits (binary search on CRF)
    av1 = f'{OUT}/{d}.av1.mp4'
    lo, hi, crf = 24, 63, None
    while lo <= hi:
        mid = (lo+hi)//2
        run(src + vf + ['-c:v','libsvtav1','-preset','6','-crf',str(mid),'-g','240', av1 + '.try.mp4'])
        if os.path.getsize(av1 + '.try.mp4') <= LIMIT: crf, hi = mid, mid-1; os.replace(av1 + '.try.mp4', av1)
        else: lo = mid+1; os.remove(av1 + '.try.mp4')
    assert crf is not None, d
    # H.264 for what cannot play AV1: two passes on the size
    h264 = f'{OUT}/{d}.mp4'
    kbps = int(LIMIT*8/(n/FPS)/1000*0.96)
    while True:
        com = src + vf + ['-c:v','libx264','-preset','slower','-profile:v','high','-b:v',f'{kbps}k','-passlogfile',f'frames/{d}/pass']
        run(com + ['-pass','1','-f','mp4','/dev/null']); run(com + ['-pass','2', h264])
        if os.path.getsize(h264) <= LIMIT: break
        kbps = int(kbps*0.92)
    print(d, n, 'av1', os.path.getsize(av1), 'crf', crf, 'h264', os.path.getsize(h264), flush=True)
