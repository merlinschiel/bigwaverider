"""Build the seafloor depth grids for the surf spots in the web game.

Each spot gets a local metric frame (x east, y north, true north up) and is written as

  web/data/<id>/bathymetry.bin   little-endian int16, depth in decimetres (negative on land),
                                 row-major from the south-west corner, rows south to north
  web/data/<id>/bathymetry.json  grid origin, spacing, size, credit, source and an anchor
                                 point that ties the frame to latitude / longitude

Real grids come from EMODnet (Nazare) or the NOAA NCEI DEM mosaic (CUDEM, US coasts).
Where no detailed survey is freely available (J-Bay, Teahupo'o) the coarse NOAA mosaic sets
the coastline, land relief and offshore depths and the nearshore is built from simple
parametric shapes after nautical charts.

Run:  uv run --no-project --with numpy --with scipy --with tifffile python tools/build_bathymetry.py [spot]
With no argument every spot except Nazare is built.
"""

import io
import json
import pathlib
import sys
import urllib.parse
import urllib.request

import numpy as np
import tifffile
from scipy import ndimage
from scipy.interpolate import RegularGridInterpolator

OUT = pathlib.Path(__file__).resolve().parent.parent / "web" / "data"
UNITS = "int16 decimetres of water depth, negative on land, rows south to north"
NOAA_CREDIT = "Depths: NOAA NCEI CUDEM (public domain)"

# anchor: (lat, lon, x, y), a geographic point and its position in the local frame.
# extent: (x0, x1, y0, y1) in metres. pixel: download resolution in metres.
SPOTS = {
    "nazare": dict(
        anchor=(39.6047, -9.0858, -390.0, -950.0),   # Farol da Nazare
        extent=(-22000, 5000, -17000, 17000), dx=80, kind="emodnet", mainland_only=True,
        shoreline=True,
        credit="Bathymetry: EMODnet Bathymetry Consortium, EMODnet Digital Terrain Model (CC BY 4.0)",
    ),
    "pipeline": dict(
        anchor=(21.6658, -158.0524, 0.0, 0.0),        # First Reef, off Ehukai Beach Park
        extent=(-4000, 2000, -2000, 4000), dx=25, kind="noaa", pixel=6, credit=NOAA_CREDIT,
    ),
    "mavericks": dict(
        anchor=(37.4918, -122.5038, 0.0, 0.0),        # peak where the reef ridge west of Pillar Point shoals
        extent=(-7000, 3000, -5500, 4500), dx=40, kind="noaa", pixel=10, credit=NOAA_CREDIT,
    ),
    "jbay": dict(
        anchor=(-34.0305, 24.9330, 0.0, 0.0),         # Supertubes
        extent=(-3000, 5000, -4000, 4000), dx=40, kind="noaa", pixel=200, model="jbay",
        credit="Depths: simplified model, coast and offshore after ETOPO 2022",
    ),
    "teahupoo": dict(
        anchor=(-17.8656, -149.2533, 0.0, 0.0),       # outer reef edge west of Havae pass
        extent=(-3000, 2500, -3000, 2500), dx=25, kind="noaa", pixel=30, model="teahupoo",
        credit="Depths: simplified model, coast after NOAA Society Islands DEM",
    ),
}

NOAA_URL = "https://gis.ngdc.noaa.gov/arcgis/rest/services/DEM_mosaics/DEM_all/ImageServer/exportImage"
EMODNET_URL = ("https://ows.emodnet-bathymetry.eu/wcs?service=WCS&version=2.0.1&request=GetCoverage"
               "&coverageId=emodnet__mean&subset=Lat({:.4f},{:.4f})&subset=Long({:.4f},{:.4f})&format=image/tiff")


class Frame:
    def __init__(self, anchor):
        self.lat, self.lon, self.x, self.y = anchor
        self.m_lat = 110574.0
        self.m_lon = 111320.0 * np.cos(np.radians(self.lat))

    def to_lonlat(self, x, y):
        return self.lon + (x - self.x) / self.m_lon, self.lat + (y - self.y) / self.m_lat


def read_tiff(data):
    page = tifffile.TiffFile(io.BytesIO(data)).pages[0]
    z = page.asarray().astype(float)
    if "ModelTransformationTag" in page.tags:
        tr = page.tags["ModelTransformationTag"].value
        west, north, sx, sy = tr[3], tr[7], tr[0], -tr[5]
    else:
        tp = page.tags["ModelTiepointTag"].value
        sx, sy = page.tags["ModelPixelScaleTag"].value[:2]
        west, north = tp[3], tp[4]
    ny, nx = z.shape
    lons = west + (np.arange(nx) + 0.5) * sx
    lats = north - (np.arange(ny) + 0.5) * sy
    z[z < -15000] = np.nan
    if np.isnan(z).any():
        print("filling", int(np.isnan(z).sum()), "missing cells")
        idx = ndimage.distance_transform_edt(np.isnan(z), return_distances=False, return_indices=True)
        z = z[tuple(idx)]
    return z, lons, lats


def download(url):
    print("downloading", url)
    with urllib.request.urlopen(url, timeout=300) as r:
        return r.read()


def fetch(spot, frame, margin):
    x0, x1, y0, y1 = spot["extent"]
    lon0, lat0 = frame.to_lonlat(x0 - margin, y0 - margin)
    lon1, lat1 = frame.to_lonlat(x1 + margin, y1 + margin)
    if spot["kind"] == "emodnet":
        url = EMODNET_URL.format(lat0, lat1, lon0, lon1)
        return read_tiff(download(url)) + (url,)
    # finest DEM first, so CUDEM wins over the tsunami DEMs and ETOPO where it exists
    rule = {"mosaicMethod": "esriMosaicAttribute", "sortField": "CellsizeArcseconds", "ascending": True}
    w = int(np.ceil((x1 - x0 + 2 * margin) / spot["pixel"]))
    h = int(np.ceil((y1 - y0 + 2 * margin) / spot["pixel"]))
    url = NOAA_URL + "?" + urllib.parse.urlencode({
        "bbox": f"{lon0:.6f},{lat0:.6f},{lon1:.6f},{lat1:.6f}", "bboxSR": 4326, "imageSR": 4326,
        "size": f"{w},{h}", "format": "tiff", "pixelType": "F32",
        "mosaicRule": json.dumps(rule, separators=(",", ":")),
        "interpolation": "RSP_BilinearInterpolation", "f": "image"})
    z, lons, lats = read_tiff(download(url))
    # anti-alias before sampling the coarser game grid
    z = ndimage.gaussian_filter(z, max(0.0, 0.5 * spot["dx"] / spot["pixel"] - 0.5))
    return z, lons, lats, url


def smoothstep(t):
    t = np.clip(t, 0.0, 1.0)
    return t * t * (3 - 2 * t)


def noise(shape, sigma, seed):
    """Smooth random field with unit standard deviation; sigma in cells."""
    n = ndimage.gaussian_filter(np.random.default_rng(seed).standard_normal(shape), sigma, mode="reflect")
    return n / n.std()


def densify(pts, step=10.0, smooth=4.0):
    """Resample a polyline every `step` metres and round off its corners."""
    pts = np.asarray(pts, float)
    seg = np.hypot(*np.diff(pts, axis=0).T)
    s = np.concatenate([[0], np.cumsum(seg)])
    t = np.arange(0, s[-1], step)
    out = np.stack([np.interp(t, s, pts[:, 0]), np.interp(t, s, pts[:, 1])], axis=1)
    return ndimage.gaussian_filter1d(out, smooth, axis=0, mode="nearest")


def polyline_distance(gx, gy, pts):
    """Unsigned distance to a dense polyline and the arc length of the nearest point."""
    seg = np.hypot(*np.diff(pts, axis=0).T)
    s = np.concatenate([[0], np.cumsum(seg)])
    best = np.full(gx.shape, np.inf)
    arc = np.zeros(gx.shape)
    for i in range(len(pts) - 1):
        (ax, ay), (bx, by) = pts[i], pts[i + 1]
        vx, vy = bx - ax, by - ay
        t = np.clip(((gx - ax) * vx + (gy - ay) * vy) / (vx * vx + vy * vy), 0, 1)
        d = np.hypot(gx - ax - t * vx, gy - ay - t * vy)
        m = d < best
        best[m] = d[m]
        arc[m] = s[i] + t[m] * seg[i]
    return best, arc


def inside(gx, gy, poly):
    res = np.zeros(gx.shape, bool)
    for (x1, y1), (x2, y2) in zip(poly, np.roll(poly, -1, axis=0)):
        if y1 == y2:
            continue
        cross = (y1 > gy) != (y2 > gy)
        res ^= cross & (gx < x1 + (gy - y1) * (x2 - x1) / (y2 - y1))
    return res


def model_jbay(gx, gy, coarse, dx):
    """Right-hand point break: rocky reef shelf along a NNE-running coast, sand bay to the north."""
    # coastline south to north, traced over the ETOPO coast and refined after charts;
    # Boneyards is the slight point just south-west of the peak, the Point is where the
    # coast turns into the sandy bay of Jeffreys Bay town and Kabeljous
    coast = densify([
        (-3900, -5200), (-2900, -3800), (-1900, -2500), (-1050, -1350), (-560, -620),
        (-330, -330), (-185, -95), (-55, 270), (110, 780), (270, 1290), (420, 1760),
        (560, 2120), (820, 2520), (1250, 2900), (1900, 3260), (2700, 3560), (3600, 3800),
        (4700, 4020), (6200, 4300)])
    dist, arc = polyline_distance(gx, gy, coast)
    big = 1e5
    land = inside(gx, gy, np.vstack([coast, [(coast[-1, 0], big), (-big, big), (-big, coast[0, 1])]]))
    d = np.where(land, -dist, dist) + 20 * noise(gx.shape, 3, 1)   # metres offshore, wiggled
    s = arc - polyline_distance(np.zeros(1), np.zeros(1), coast)[1][0]  # along-coast, 0 at the peak

    # rocky from Magnatubes to the Point, sand in the bay beyond
    rock = smoothstep((2300 - s) / 500) * smoothstep((s + 3200) / 600)
    # the reef ledge the wave peels along: from Boneyards (s about -400) to the Point (s 1900),
    # strongest along Supertubes, about 115 m out and reaching further off the point
    ledge_at = 115 + 60 * np.exp(-((s + 380) / 260) ** 2) + 15 * noise(gx.shape, 6, 2)
    ledge = smoothstep((s + 600) / 250) * smoothstep((2000 - s) / 300) * (1 + 0.2 * noise(gx.shape, 5, 3))
    dp = np.maximum(d, 0)
    rock_depth = (0.4 + 2.0 * (1 - np.exp(-dp / 40)) - 0.6 * ledge * np.exp(-((dp - ledge_at) / 45) ** 2)
                  + 5.5 * smoothstep((dp - ledge_at) / 150) + 0.004 * np.maximum(dp - ledge_at, 0))
    sand_depth = 0.3 + 0.09 * dp ** (2 / 3) - 0.8 * np.exp(-((dp - 180) / 60) ** 2)
    depth = rock * rock_depth + (1 - rock) * sand_depth
    depth += (0.2 + 0.03 * depth) * noise(gx.shape, 1.5, 4) + 0.6 * noise(gx.shape, 8, 5) * smoothstep(dp / 300)
    w = smoothstep((d - 1500) / 2500)                              # ETOPO depths far out
    depth = (1 - w) * depth + w * np.maximum(coarse, 1)

    # land: steep rocky shore and the slope of the town, rising into the ETOPO hills
    dl = np.maximum(-d, 0)
    h = (1.0 + (2.5 * rock + 5 * (1 - rock)) * (1 - np.exp(-dl / 40)) + 0.03 * dl
         + 1.5 * noise(gx.shape, 4, 6) * smoothstep(dl / 200))
    h = np.maximum(h, smoothstep((dl - 300) / 1200) * -coarse)
    return np.where(d > 0, np.maximum(depth, 0.3), -h)


def model_teahupoo(gx, gy, coarse, dx):
    """Barrier reef with a shallow lagoon, the Havae pass, and a near vertical outer slope."""
    land = ndimage.gaussian_filter(coarse, 2) < 0                  # Tahiti Iti coast from the DEM
    labels, n = ndimage.label(land)
    land = labels == 1 + int(np.argmax(ndimage.sum(land, labels, range(1, n + 1))))
    dc = ndimage.distance_transform_edt(~land) * dx                # distance from the shore
    dc = ndimage.gaussian_filter(dc, 1.5)
    peak = np.unravel_index(np.argmin(gx ** 2 + gy ** 2), gx.shape)

    # reef crest through the peak, its distance from shore wandering by a few hundred metres
    wander = noise(gx.shape, 18, 11)
    reef_at = dc[peak] + 150 * (wander - wander[peak])
    t = dc - reef_at                                               # metres seaward of the crest
    rough = noise(gx.shape, 1.2, 12)

    # lagoon: about 1 m at the shore, 5 to 10 m in the middle, a reef flat 150 to 250 m wide
    flat = 200 + 50 * noise(gx.shape, 6, 13)
    u = np.clip(dc / np.maximum(reef_at - flat, 50), 0, 1)
    lagoon = 0.8 + (7.5 + 2 * noise(gx.shape, 10, 14)) * np.sin(np.pi * u) ** 0.8 + 0.8 * rough
    lagoon = np.where(dc < reef_at - flat, lagoon, 0.6 + 0.3 * rough)
    lagoon = np.where(t < 0, lagoon, 0.5)
    # fore reef: from the crest straight down to tens of metres, then the DEM's deep slope
    tp = np.maximum(t, 0)
    outer = 0.5 + 40 * (1 - np.exp(-tp / 60)) + 0.35 * tp + 2 * rough * smoothstep(tp / 50)
    depth = np.where(t < 0, lagoon, np.minimum(np.maximum(outer, coarse * smoothstep((t - 50) / 500)), 1500))

    # Havae pass: a winding channel through the reef just east of the peak, 30 to 40 m deep
    # in the reef gap, shoaling to about 12 m where it opens into the lagoon
    a = np.radians(119)                                            # bearing of the reef line
    along = np.array([np.sin(a), np.cos(a)])
    off = np.array([along[1], -along[0]])                          # towards the open sea
    centre = 420 * along - 110 * off                               # where it cuts the crest
    k = np.linspace(-700, 700, 40)                                 # k > 0 towards the shore
    line = centre - np.outer(k, off) + np.outer(60 * np.sin(k / 300) - 40 * smoothstep(k / 700), along)
    dpass, arc = polyline_distance(gx, gy, densify(line, 20, 3))
    dpass = np.maximum(dpass + 30 * noise(gx.shape, 3, 15), 0)
    kk = arc - 700
    floor = np.where(kk < 0, 38 + 0.03 * -kk, 38 - 26 * smoothstep(kk / 700))
    half = 130 + 50 * smoothstep(kk / 700)
    pass_depth = floor * np.cos(np.clip(dpass / half, 0, 1) * np.pi / 2) ** 1.5
    depth = np.where(land, depth, np.maximum(depth, pass_depth))

    h = np.maximum(-coarse, 0.5 + 0.02 * ndimage.distance_transform_edt(land) * dx)
    return np.where(land, -h, np.maximum(depth, 0.3))


MODELS = {"jbay": model_jbay, "teahupoo": model_teahupoo}


def drop_islands(depth, mainland_only=False, min_cells=12):
    land = depth <= 0
    labels, n = ndimage.label(land)
    if n <= 1:
        return depth, land
    sizes = ndimage.sum(land, labels, range(1, n + 1))
    keep = np.isin(labels, 1 + np.flatnonzero(sizes >= (sizes.max() if mainland_only else min_cells)))
    depth = depth.copy()
    depth[land & ~keep] = 0.5
    return depth, keep


def shoreline(depth, land, xs, dx):
    """Mainland shore per row: first land cell seen from the west, refined to the zero crossing."""
    shore = []
    for j in range(depth.shape[0]):
        hit = np.where(land[j])[0]
        if len(hit) == 0:
            shore.append(float(xs[-1]))
            continue
        i = int(hit[0])
        if i == 0:
            shore.append(float(xs[0]))
            continue
        h0, h1 = depth[j, i - 1], depth[j, i]
        shore.append(float(xs[i - 1] + h0 / max(h0 - h1, 1e-6) * dx))
    return ndimage.gaussian_filter1d(np.array(shore), 1.0)


def build(sid):
    spot = SPOTS[sid]
    frame = Frame(spot["anchor"])
    x0, x1, y0, y1 = spot["extent"]
    dx = spot["dx"]
    z, lons, lats, url = fetch(spot, frame, 500)

    xs = np.arange(x0, x1 + dx / 2, dx)
    ys = np.arange(y0, y1 + dx / 2, dx)
    gx, gy = np.meshgrid(xs, ys)
    glon, glat = frame.to_lonlat(gx, gy)
    interp = RegularGridInterpolator((lats[::-1], lons), z[::-1], bounds_error=False, fill_value=None)
    depth = -interp(np.stack([glat, glon], axis=-1))
    if "model" in spot:
        depth = MODELS[spot["model"]](gx, gy, depth, dx)
    depth = ndimage.gaussian_filter(depth, 0.7)
    depth, land = drop_islands(depth, spot.get("mainland_only", False))

    meta = {"x0": x0, "y0": y0, "dx": dx, "nx": len(xs), "ny": len(ys), "units": UNITS}
    if spot.get("shoreline"):
        meta["shoreline"] = [round(v, 1) for v in shoreline(depth, land, xs, dx).tolist()]
    meta["credit"] = spot["credit"]
    meta["source"] = url if "model" not in spot else (
        "Nearshore modelled after nautical charts; coast, land and offshore depths from " + url)
    meta["modelled"] = "model" in spot
    meta["anchor"] = dict(zip(("lat", "lon", "x", "y"), spot["anchor"]))

    out = OUT / sid
    out.mkdir(parents=True, exist_ok=True)
    dm = np.clip(np.round(depth * 10), -32000, 32000).astype("<i2")
    (out / "bathymetry.bin").write_bytes(dm.tobytes())
    (out / "bathymetry.json").write_text(json.dumps(meta))
    print(f"{sid}: {len(xs)} x {len(ys)} grid, {dm.nbytes / 1024:.0f} KB,",
          f"depth {depth.min():.0f} to {depth.max():.0f} m")


if __name__ == "__main__":
    ids = sys.argv[1:] or [s for s in SPOTS if s != "nazare"]
    for sid in ids:
        build(sid)
