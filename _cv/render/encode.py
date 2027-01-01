# python encode.py <clip-d|clip-p>... : frames/<clip>/*.jpg -> media/<clip>.{av1.mp4,mp4,webp}
# Nothing is blended or looped: a fragment plays once. Dark clips are lifted as a whole, so that
# the poster (frame 0) and the video are the same picture.
import sys, os, subprocess, glob, math
from PIL import Image, ImageChops, ImageEnhance, ImageFilter
import imageio_ffmpeg

FF = imageio_ffmpeg.get_ffmpeg_exe()
FPS = 24
OUT = 'media'
AV1_LIMIT, H264_LIMIT = 400_000, 485_000
MEDIAN = 0.157          # luma the middle pixel of a poster should reach
FIXED = {'route': (1.35, 1.1), 'arrival': (1.35, 1.1), 'redhat': (1.3, 1.05)}   # gamma, gain
GROUND = (4, 6, 13)
QUALITY = {'route': 40, 'arrival': 50, 'fleet': 48}      # posters the first view pays for
os.makedirs(OUT, exist_ok=True)

def run(args):
    subprocess.run(['nice', '-n', '10', FF, '-y', '-hide_banner', '-loglevel', 'error'] + args, check=True,
                   stdout=subprocess.DEVNULL, env={**os.environ, 'SVT_LOG': '1'})

def median(im):
    h = im.convert('L').histogram(); n = sum(h); c = 0
    for v, k in enumerate(h):
        c += k
        if c >= n / 2: return v / 255

for d in sys.argv[1:]:
    name = d.rsplit('-', 1)[0].removesuffix('-en')   # a language's footage is graded like the other
    frames = sorted(glob.glob(f'frames/{d}/[0-9]*.jpg'))
    n = len(frames)
    first = Image.open(frames[0]).convert('RGB')
    gamma, gain = FIXED.get(name, (None, 1.0))
    if gamma is None:
        m = median(first)
        gamma = max(1.0, math.log(m) / math.log(MEDIAN)) if m < MEDIAN else 1.0
        gamma = min(gamma * (1.03 if gamma > 1 else 1), 1.7)
    lut = [min(255, round(255 * min(1, v / 255 * gain) ** (1 / gamma))) for v in range(256)] * 3
    if d == 'route-p':
        # the phone's map: the drawing brighter, its ground exactly the page's, so that it has no box
        corner = sorted(list(zip(*[iter(first.crop((0, first.height // 2, 60, first.height)).tobytes())] * 3)), key=sum)  # the ground: the median pixel of the empty corner
        bg = corner[len(corner) // 2]
        lut = [round(g + (255 - g) * min(1, max(0, v - b - 9) / (255 - b - 9)) ** (1 / 1.9)) for b, g in zip(bg, GROUND) for v in range(256)]
    def grade(im):
        im = im.point(lut)
        if d != 'route-p':
            return im
        # on a phone the line is hair-thin: more colour, and a glow round it. Only what stands
        # out of the ground glows, so the ground stays exactly the page's; and none of it over
        # what is already bright, which would burn the scene to white
        im = ImageEnhance.Color(im).enhance(1.15)
        lit = ImageChops.subtract(im, Image.new('RGB', im.size, (10, 12, 22)))
        r, g, b = im.split()
        room = ImageChops.invert(ImageChops.lighter(ImageChops.lighter(r, g), b)).convert('RGB')
        for radius, gain in ((3, 1.4), (14, 1.4)):
            halo = lit.filter(ImageFilter.GaussianBlur(radius)).point(lambda v: min(255, int(v * gain)))
            im = ImageChops.screen(im, ImageChops.multiply(halo, room))
        return im
    if n == 1:
        first.save(f'{OUT}/{d}.webp', quality=72, method=6)
        print(d, 'still', os.path.getsize(f'{OUT}/{d}.webp'), flush=True)
        continue
    graded = f'frames/{d}/graded'; os.makedirs(graded, exist_ok=True)
    for i, f in enumerate(frames):
        grade(Image.open(f).convert('RGB')).save(f'{graded}/{i:04d}.png', compress_level=1)
    Image.open(f'{graded}/0000.png').save(f'{OUT}/{d}.webp', quality=QUALITY.get(name, 66), method=6)
    src = ['-framerate', str(FPS), '-i', f'{graded}/%04d.png', '-frames:v', str(n)]
    vf = ['-vf', 'scale=out_color_matrix=bt709:out_range=tv,format=yuv420p', '-colorspace', 'bt709',
          '-color_primaries', 'bt709', '-color_trc', 'bt709', '-an', '-movflags', '+faststart']
    # AV1: the best quality that fits (binary search on CRF)
    av1 = f'{OUT}/{d}.av1.mp4'
    lo, hi, crf = 24, 63, None
    attempt = f'frames/{d}/attempt.av1.mp4'  # in the work folder: nothing to leave behind
    while lo <= hi:
        mid = (lo + hi) // 2
        run(src + vf + ['-c:v', 'libsvtav1', '-preset', '6', '-crf', str(mid), '-g', str(n), attempt])
        if os.path.getsize(attempt) <= AV1_LIMIT:
            crf, hi = mid, mid - 1; os.replace(attempt, av1)
        else:
            lo = mid + 1
    assert crf is not None, d
    # H.264 for what cannot play AV1: two passes on the size
    h264 = f'{OUT}/{d}.mp4'
    kbps = int(H264_LIMIT * 8 / (n / FPS) / 1000 * 0.97)
    while True:
        com = src + vf + ['-c:v', 'libx264', '-preset', 'slower', '-tune', 'film', '-profile:v', 'high', '-g', str(n),
                          '-b:v', f'{kbps}k', '-passlogfile', f'frames/{d}/pass']
        run(com + ['-pass', '1', '-f', 'mp4', '/dev/null']); run(com + ['-pass', '2', h264])
        if os.path.getsize(h264) <= H264_LIMIT: break
        kbps = int(kbps * 0.93)
    print(d, n, 'gamma', round(gamma, 2), 'poster median', round(median(Image.open(f'{OUT}/{d}.webp')) * 100, 1),
          'av1', os.path.getsize(av1), 'crf', crf, 'h264', os.path.getsize(h264), flush=True)
