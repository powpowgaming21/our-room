# Builds the 5 recoloured Noto Emoji 3D variants used by Our Room cards (Noto has no red panda, axolotl, snow leopard, kitsune, moon kitty).
# usage: python3 noto-variants.py <rawdir> <outdir>
import sys, colorsys
from PIL import Image, ImageEnhance, ImageDraw, ImageFilter
import numpy as np
raw, out = sys.argv[1], sys.argv[2]
def load(c): return Image.open(f'{raw}/{c}.png').convert('RGBA')
def hsv(im):
    a = np.array(im).astype(float)/255; rgb=a[...,:3]
    mx=rgb.max(-1); mn=rgb.min(-1); d=mx-mn
    h=np.zeros_like(mx); 
    r,g,b=rgb[...,0],rgb[...,1],rgb[...,2]
    m=d>1e-6
    h=np.where(m&(mx==r),((g-b)/np.where(m,d,1))%6,h)
    h=np.where(m&(mx==g),(b-r)/np.where(m,d,1)+2,h)
    h=np.where(m&(mx==b),(r-g)/np.where(m,d,1)+4,h)
    h=h/6%1; s=np.where(mx>0,d/np.where(mx>0,mx,1),0); return h,s,mx,a[...,3]
def rgb(h,s,v,al):
    i=np.floor(h*6); f=h*6-i; p=v*(1-s); q=v*(1-f*s); t=v*(1-(1-f)*s); i=i.astype(int)%6
    r=np.choose(i,[v,q,p,p,t,v]); g=np.choose(i,[t,v,v,q,p,p]); b=np.choose(i,[p,p,t,v,v,q])
    return Image.fromarray((np.stack([r,g,b,al],-1)*255).clip(0,255).astype('uint8'),'RGBA')
def recolor(im, hue=None, hshift=0, sat=1.0, val=1.0, sat_add=0, only=None):
    h,s,v,al=hsv(im)
    mask = np.ones_like(h,bool) if only is None else only(h,s,v)
    if hue is not None: h=np.where(mask,hue,h)
    h=(h+np.where(mask,hshift,0))%1
    s=np.where(mask,np.clip(s*sat+sat_add*(s>0.05),0,1),s); v=np.where(mask,np.clip(v*val,0,1),v)
    return rgb(h,s,v,al)
import os; os.makedirs(out,exist_ok=True)
# red panda: raccoon (grey, masked, ringed tail) tinted russet red, cream face stays light
rc=load('1f99d'); 
h,s,v,al=hsv(rc)
rp=rgb(np.full_like(h,0.04), np.where(v<0.85,0.62,0.12)*np.clip(v*1.4,0,1)**0.2, np.clip(v*0.95+0.05,0,1)*np.where(v<0.85,1.0,1.0), al)
rp.save(f'{out}/redpanda.png')
# axolotl: frog face tinted pink, plus little coral gills
fr=load('1f438'); h,s,v,al=hsv(fr)
ax=rgb(np.full_like(h,0.93), np.clip(s*0.55,0,0.6), np.clip(v*1.05+0.12,0,1), al)
# gills: three feathery stalks each side
g=Image.new('RGBA',ax.size,(0,0,0,0)); d=ImageDraw.Draw(g); W,H=ax.size
for side in (-1,1):
    for k,(dy,ln) in enumerate([(-0.10,0.13),(0.02,0.15),(0.14,0.12)]):
        x0=W/2+side*W*0.33; y0=H*(0.46+dy); x1=W/2+side*(W*0.33+W*ln*1.2); y1=H*(0.46+dy-0.1+k*0.07)
        d.line([(x0,y0),(x1,y1)],fill=(255,120,165,255),width=int(W*0.035))
        d.ellipse([x1-W*0.03,y1-W*0.03,x1+W*0.03,y1+W*0.03],fill=(255,95,150,255))
g=g.filter(ImageFilter.GaussianBlur(1.2))
base=Image.new('RGBA',ax.size,(0,0,0,0)); base.alpha_composite(g); 
# shrink body slightly so gills fit
ax2=ax.resize((int(W*0.84),int(H*0.84)),Image.LANCZOS); g2=g
canvas=Image.new('RGBA',ax.size,(0,0,0,0)); canvas.alpha_composite(g2.resize((int(W*0.84),int(H*0.84)),Image.LANCZOS) if False else g2.resize(ax2.size), ((W-ax2.size[0])//2,(H-ax2.size[1])//2)); 
# redo: draw gills in the shrunk frame then place body over
canvas=Image.new('RGBA',ax.size,(0,0,0,0)); ox,oy=(W-ax2.size[0])//2,(H-ax2.size[1])//2+int(H*0.04)
gl=Image.new('RGBA',ax.size,(0,0,0,0)); d=ImageDraw.Draw(gl)
bw=ax2.size[0]
for side in (-1,1):
    for dy,ang in [(-0.10,-0.55),(0.0,-0.1),(0.10,0.4)]:
        cx=W/2+side*bw*0.44; cy=H*0.55+dy*H
        ex=cx+side*W*0.13; ey=cy+ang*W*0.12
        d.line([(cx,cy),(ex,ey)],fill=(255,111,166,255),width=int(W*0.055))
        d.ellipse([ex-W*0.042,ey-W*0.042,ex+W*0.042,ey+W*0.042],fill=(255,86,146,255))
gl=gl.filter(ImageFilter.GaussianBlur(1.0))
canvas.alpha_composite(gl); canvas.alpha_composite(ax2,(ox,oy)); canvas.save(f'{out}/axolotl.png')
# snow leopard: leopard in pale frost grey, keeps dark spots
lp=load('1f406'); h,s,v,al=hsv(lp)
sl=rgb(np.full_like(h,0.60), np.where(v>0.5,0.07,0.15), np.where(v>0.5,np.clip(v*0.55+0.5,0,0.98),np.clip(v*1.1+0.12,0,1)), al)
sl.save(f'{out}/snowleopard.png')
# kitsune: white fox with rosy markings
fx=load('1f98a'); h,s,v,al=hsv(fx)
orange=(s>0.45)&(v>0.5)
white=np.where(orange, 0.97, v)
ks=rgb(np.where(orange,0.09,h), np.where(orange,0.05,s*0.4), np.where(orange,np.clip(0.93+0.07*v,0,1),v), al)
ks.save(f'{out}/kitsune.png')
# moon kitty: cat face tinted midnight indigo, with crescent moon and sparkles
ct=load('1f431'); h,s,v,al=hsv(ct)
body=rgb(np.full_like(h,0.66), np.clip(s*0.45+0.0,0,0.6), np.clip(v*0.62+0.12,0,1), al)
W,H=body.size
mn=Image.open(f'{raw}/1f319.png').convert('RGBA').resize((int(W*0.34),int(H*0.34)),Image.LANCZOS).rotate(-20,expand=True)
sp=Image.open(f'{raw}/2728.png').convert('RGBA')
cv=Image.new('RGBA',(W,H),(0,0,0,0)); sc=body.resize((int(W*0.86),int(H*0.86)),Image.LANCZOS)
cv.alpha_composite(sc,(int(W*0.04),int(H*0.12)))
cv.alpha_composite(mn,(int(W*0.64),int(H*0.0)))
s1=sp.resize((int(W*0.22),int(H*0.22)),Image.LANCZOS); cv.alpha_composite(s1,(int(W*0.0),int(H*0.04)))
s2=sp.resize((int(W*0.13),int(H*0.13)),Image.LANCZOS); cv.alpha_composite(s2,(int(W*0.30),int(H*0.0)))
cv.save(f'{out}/moonkitty.png')
