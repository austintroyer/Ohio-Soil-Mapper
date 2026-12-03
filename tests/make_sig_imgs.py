# Makes made-up signature and stamp photos for tests/sign.py (never a real evaluator's): /tmp/testimg/signature.jpg, stamp.jpg
import random, math, os
from PIL import Image, ImageDraw, ImageFont, ImageFilter
os.makedirs("/tmp/testimg", exist_ok=True)
W, H = 1400, 700; im = Image.new("RGB", (W, H)); px = im.load()
for y in range(H):
  for x in range(W):   # paper photographed in uneven light, with grain
    l = int(232 - 40*(x/W) - 25*(y/H) + random.randint(-6, 6)); px[x, y] = (l, l - 3, l - 10)
d = ImageDraw.Draw(im)
d.line([(250 + i*6, 380 + int(70*math.sin(i/7.0)) + int(30*math.sin(i/2.3))) for i in range(150)], fill=(25, 30, 70), width=7)
d.line([(320, 300), (360, 470), (420, 320), (470, 460)], fill=(25, 30, 70), width=6)
im.filter(ImageFilter.GaussianBlur(1.2)).save("/tmp/testimg/signature.jpg", quality=88)
S = 900; st = Image.new("RGB", (S, S), (246, 244, 240)); d = ImageDraw.Draw(st)
d.ellipse((150, 150, 750, 750), outline=(190, 30, 40), width=14); d.ellipse((210, 210, 690, 690), outline=(190, 30, 40), width=6)
try: f = ImageFont.truetype("/usr/share/fonts/truetype/dejavu/DejaVuSans-Bold.ttf", 60)
except Exception: f = None
d.text((300, 380), "TEST", fill=(190, 30, 40), font=f); d.text((260, 460), "STAMP", fill=(190, 30, 40), font=f)
st.save("/tmp/testimg/stamp.jpg", quality=90)
