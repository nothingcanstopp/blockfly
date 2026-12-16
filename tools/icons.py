"""Cuts the site's icons from brand/blockfly-logo.png."""
from pathlib import Path
import numpy as np
from PIL import Image
R = Path(__file__).parent.parent; P = R / "public"; m = Image.open(R / "brand/blockfly-logo.png").convert("RGB")
icon = m.crop((4, 12, 488, 496))
for n, s in (("icon-512.png", 512), ("icon-192.png", 192), ("apple-touch-icon.png", 180)): icon.resize((s, s), Image.LANCZOS).save(P / n, optimize=True)
icon.save(P / "favicon.ico", sizes=[(16, 16), (32, 32), (48, 48)])
# header mark: the dark ground becomes transparency
a = np.asarray(m.crop((10, 112, 482, 396))).astype(float) / 255; al = np.clip((a.max(2) - .085) / .3, 0, 1)
Image.fromarray((np.dstack([a, al]) * 255).astype("uint8")).resize((236, 142), Image.LANCZOS).save(P / "mark.png", optimize=True)
card = Image.new("RGB", (1200, 630), m.getpixel((2, 2))); card.paste(m.resize((630, 630), Image.LANCZOS), (285, 0)); card.save(P / "card.jpg", quality=92)
