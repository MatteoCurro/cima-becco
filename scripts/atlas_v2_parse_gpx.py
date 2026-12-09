"""Parse a single continuous GPX without joining segments or resampling."""
import sys,json,math,xml.etree.ElementTree as ET
def parse(raw):
 if len(raw)>8388608 or b'<!DOCTYPE' in raw.upper() or b'<!ENTITY' in raw.upper(): raise ValueError('Unsafe GPX')
 root=ET.fromstring(raw)
 tag=lambda n:n.tag.split('}')[-1]
 if tag(root)!='gpx': raise ValueError('GPX root required')
 tracks=[n for n in root if tag(n)=='trk']; routes=[n for n in root if tag(n)=='rte']
 if tracks:
  if len(tracks)!=1 or routes: raise ValueError('One continuous GPX track required')
  seg=[n for n in tracks[0] if tag(n)=='trkseg']
  if len(seg)!=1: raise ValueError('Disconnected segments cannot be joined')
  nodes=[n for n in seg[0] if tag(n)=='trkpt']
 else:
  if len(routes)!=1: raise ValueError('One GPX route required')
  nodes=[n for n in routes[0] if tag(n)=='rtept']
 if not 2<=len(nodes)<=250000: raise ValueError('GPX point count')
 points=[];elevation=True
 for n in nodes:
  lat=float(n.attrib['lat']);lon=float(n.attrib['lon'])
  if not (math.isfinite(lat) and math.isfinite(lon) and 35<=lat<=49 and 5<=lon<=20): raise ValueError('GPX coordinate outside scope')
  eles=[x for x in n if tag(x)=='ele']
  z=float(eles[0].text) if eles and eles[0].text else None
  if z is None:elevation=False
  elif not math.isfinite(z) or not -500<=z<=9000:raise ValueError('GPX elevation')
  points.append([lon,lat,z])
 def distance(a,b):
  p,q=math.radians(a[1]),math.radians(b[1]);dl=math.radians(b[0]-a[0])
  h=math.sin((q-p)/2)**2+math.cos(p)*math.cos(q)*math.sin(dl/2)**2
  return 12742000*math.asin(math.sqrt(min(1,h)))
 steps=[distance(a,b) for a,b in zip(points,points[1:])]
 if max(steps)>5000 or sum(steps)<10:raise ValueError('Discontinuous or empty track')
 gain=loss=0
 if elevation:
  for a,b in zip(points,points[1:]):
   d=b[2]-a[2];gain+=max(0,d);loss+=max(0,-d)
 else:
  for p in points:
   if p[2] is None:p[2]=0
 return dict(coordinates=points,distanceM=round(sum(steps)),gainM=round(gain),lossM=round(loss),elevationAvailable=elevation,loop=distance(points[0],points[-1])<=50)
if __name__=='__main__':
 try: print(json.dumps(parse(sys.stdin.buffer.read()),separators=(',',':'),allow_nan=False))
 except Exception as e: print(str(e),file=sys.stderr);sys.exit(1)
