import sys, math, xml.etree.ElementTree as ET
# WGS84 -> UTM zone 54 -> MGRS 54SVE local (easting - 400000, northing - 3900000)
def utm(lat, lon, zone=54):
    a, f = 6378137.0, 1/298.257223563
    e2 = f*(2-f); ep2 = e2/(1-e2); k0 = 0.9996
    lam0 = math.radians((zone-1)*6-180+3)
    phi, lam = math.radians(lat), math.radians(lon)
    N = a/math.sqrt(1-e2*math.sin(phi)**2); T = math.tan(phi)**2; C = ep2*math.cos(phi)**2; A = math.cos(phi)*(lam-lam0)
    M = a*((1-e2/4-3*e2**2/64-5*e2**3/256)*phi-(3*e2/8+3*e2**2/32+45*e2**3/1024)*math.sin(2*phi)+(15*e2**2/256+45*e2**3/1024)*math.sin(4*phi)-(35*e2**3/3072)*math.sin(6*phi))
    x = k0*N*(A+(1-T+C)*A**3/6+(5-18*T+T**2+72*C-58*ep2)*A**5/120)+500000
    y = k0*(M+N*math.tan(phi)*(A**2/2+(5-T+9*C+4*C**2)*A**4/24+(61-58*T+T**2+600*C-330*ep2)*A**6/720))
    return x-400000, y-3900000
root = ET.parse(sys.argv[1]).getroot()
nodes = {}
for n in root.iter('node'):
    t = {tg.get('k'): tg.get('v') for tg in n.findall('tag')}
    x, y = utm(float(n.get('lat')), float(n.get('lon')))
    nodes[n.get('id')] = (x, y, float(t.get('ele', 0)))
ways = {w.get('id'): [nd.get('ref') for nd in w.findall('nd')] for w in root.iter('way')}
lanelets = []
for r in root.iter('relation'):
    t = {tg.get('k'): tg.get('v') for tg in r.findall('tag')}
    if t.get('type') != 'lanelet' or t.get('subtype') != 'road': continue
    m = {mm.get('role'): mm.get('ref') for mm in r.findall('member') if mm.get('type') == 'way'}
    if 'left' not in m or 'right' not in m: continue
    L = [nodes[i] for i in ways[m['left']]]; R = [nodes[i] for i in ways[m['right']]]
    c0 = tuple((a+b)/2 for a, b in zip(L[0], R[0])); c1 = tuple((a+b)/2 for a, b in zip(L[-1], R[-1]))
    lanelets.append((r.get('id'), c0, c1, math.hypot(c1[0]-c0[0], c1[1]-c0[1]), t.get('speed_limit')))
print(len(nodes), 'nodes;', len(lanelets), 'road lanelets')
xs = [c[0] for _, c, _, _, _ in lanelets]; ys = [c[1] for _, c, _, _, _ in lanelets]
print('x %.1f..%.1f  y %.1f..%.1f' % (min(xs), max(xs), min(ys), max(ys)))
print('node 1 mgrs check: expected ~036xx/736xx ->', '%.1f %.1f' % nodes['1'][:2])
lanelets.sort(key=lambda l: -l[3])
for lid, c0, c1, length, sp in lanelets[:6]:
    yaw = math.atan2(c1[1]-c0[1], c1[0]-c0[0])
    print(f'lanelet {lid}: start=({c0[0]:.2f},{c0[1]:.2f},{c0[2]:.2f}) end=({c1[0]:.2f},{c1[1]:.2f},{c1[2]:.2f}) len={length:.1f}m yaw={yaw:.3f} qz={math.sin(yaw/2):.4f} qw={math.cos(yaw/2):.4f} speed={sp}')
