# App icons + splash from the title art (crop on the bunny pouring tea).
# usage: python tools/app_icons.py   (needs Pillow; writes app/ and android/app/src/main/res/)
import glob, os, subprocess
from PIL import Image, ImageDraw

ART = Image.open('public/art/title.webp').convert('RGB')
CX, CY = 1480, 520  # the bunny's face in the 2400x1340 art


def crop(size):
    x, y = CX - size // 2, max(0, CY - size // 2)
    return ART.crop((x, y, x + size, y + size))


def rounded(im, r):
    m = Image.new('L', im.size, 0)
    ImageDraw.Draw(m).rounded_rectangle((0, 0, im.size[0] - 1, im.size[1] - 1), r, fill=255)
    out = Image.new('RGBA', im.size, (0, 0, 0, 0))
    out.paste(im, (0, 0), m)
    return out


def circle(im):
    m = Image.new('L', im.size, 0)
    ImageDraw.Draw(m).ellipse((0, 0, im.size[0] - 1, im.size[1] - 1), fill=255)
    out = Image.new('RGBA', im.size, (0, 0, 0, 0))
    out.paste(im, (0, 0), m)
    return out


os.makedirs('app', exist_ok=True)
icon = crop(700).resize((1024, 1024), Image.LANCZOS)
# desktop: macOS-style rounded square with a margin, Windows ico from the same
desk = Image.new('RGBA', (1024, 1024), (0, 0, 0, 0))
desk.paste(rounded(icon.resize((824, 824), Image.LANCZOS), 185), (100, 100))
desk.save('app/icon.png')
desk.save('app/icon.ico', sizes=[(16, 16), (24, 24), (32, 32), (48, 48), (64, 64), (128, 128), (256, 256)])
iconset = 'app/icon.iconset'
os.makedirs(iconset, exist_ok=True)
for s in (16, 32, 128, 256, 512):
    desk.resize((s, s), Image.LANCZOS).save(f'{iconset}/icon_{s}x{s}.png')
    desk.resize((s * 2, s * 2), Image.LANCZOS).save(f'{iconset}/icon_{s}x{s}@2x.png')
subprocess.run(['iconutil', '-c', 'icns', iconset, '-o', 'app/icon.icns'], check=True)
for f in glob.glob(f'{iconset}/*.png'):
    os.remove(f)
os.rmdir(iconset)

# android: legacy square/round icons (48dp) and adaptive foreground (108dp, the art fills it; the mask shows the middle 2/3)
RES = 'android/app/src/main/res'
fg = crop(1050)
for d, k in (('mdpi', 1), ('hdpi', 1.5), ('xhdpi', 2), ('xxhdpi', 3), ('xxxhdpi', 4)):
    s, f = round(48 * k), round(108 * k)
    rounded(icon.resize((s, s), Image.LANCZOS), round(s * .18)).save(f'{RES}/mipmap-{d}/ic_launcher.png')
    circle(icon.resize((s, s), Image.LANCZOS)).save(f'{RES}/mipmap-{d}/ic_launcher_round.png')
    fg.resize((f, f), Image.LANCZOS).save(f'{RES}/mipmap-{d}/ic_launcher_foreground.png')

# splash (before Android 12): the title art, cropped to each folder's shape
for p in glob.glob(f'{RES}/drawable*/splash.png'):
    w, h = Image.open(p).size
    sc = max(w / ART.width, h / ART.height)
    big = ART.resize((round(ART.width * sc), round(ART.height * sc)), Image.LANCZOS)
    x = max(0, min(big.width - w, round(CX * sc - w / 2)))
    y = (big.height - h) // 2
    big.crop((x, y, x + w, y + h)).save(p)
print('icons + splash written')

# web app (PWA): home-screen icons; maskable = full-bleed art, the platform crops it
os.makedirs('public/icons', exist_ok=True)
for s in (192, 512):
    rounded(icon.resize((s, s), Image.LANCZOS), round(s * .2)).save(f'public/icons/icon-{s}.png')
crop(900).resize((512, 512), Image.LANCZOS).save('public/icons/maskable-512.png')
icon.resize((180, 180), Image.LANCZOS).save('public/icons/apple-touch-icon.png')  # iOS rounds it itself
print('web icons written')
