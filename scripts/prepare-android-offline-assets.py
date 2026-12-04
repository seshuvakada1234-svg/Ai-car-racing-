#!/usr/bin/env python3
"""Package original GLB assets in the Android APK for genuine offline LAN play.

Only called from the Android APK GitHub Action, not the web deployment.
Downloads are verified against the repository's asset metadata; an incomplete
APK must fail the build instead of silently depending on cloud URLs.
"""
import json
import shutil
import urllib.request
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
DEST = ROOT / "public/assets/offline"
DEST.mkdir(parents=True, exist_ok=True)
ASSET_ORIGIN = "https://4b7da1fe-c92c-4725-9976-10cbed037ebf.lovableproject.com"
MAP_URL = "https://pub-a248afed72844944a7565dc9cbaacbb0.r2.dev/map/Untitled12.glb"

models = [
    ("src/assets/cars/ferrari_purosangue.glb.asset.json", "ferrari_purosangue.glb"),
    ("src/assets/cars/bugatti_chiron.glb.asset.json", "bugatti_chiron.glb"),
    ("src/assets/cars/porsche_911_gt3.glb.asset.json", "porsche_911_gt3.glb"),
]
files = []
map_meta = json.loads((ROOT / "src/assets/racing2.glb.asset.json").read_text())
files.append((MAP_URL, ROOT / "public/assets/racing2.glb", map_meta["size"]))
for meta_path, name in models:
    meta = json.loads((ROOT / meta_path).read_text())
    files.append((ASSET_ORIGIN + meta["url"], DEST / name, meta["size"]))

for url, destination, expected in files:
    if destination.exists() and destination.stat().st_size == expected:
        with destination.open("rb") as f:
            if f.read(4) == b"glTF":
                print("Verified existing:", destination.relative_to(ROOT))
                continue
    temp = destination.with_name(destination.name + ".part")
    print("Fetching required offline asset:", destination.name, flush=True)
    try:
        request = urllib.request.Request(url, headers={"User-Agent": "AI-Car-Racing-Android-Build/1.0"})
        with urllib.request.urlopen(request, timeout=120) as response, temp.open("wb") as output:
            shutil.copyfileobj(response, output, length=1024 * 1024)
        with temp.open("rb") as f:
            magic = f.read(4)
        if temp.stat().st_size != expected or magic != b"glTF":
            raise RuntimeError(
                f"Invalid GLB {destination.name}: size={temp.stat().st_size}, "
                f"expected={expected}, header={magic!r}"
            )
        temp.replace(destination)
    finally:
        temp.unlink(missing_ok=True)

decoder_root = ROOT / "node_modules/three/examples/jsm/libs/draco/gltf"
if not decoder_root.is_dir():
    raise RuntimeError("Three.js DRACO decoder package missing")
decoder_dest = DEST / "draco"
decoder_dest.mkdir(exist_ok=True)
for filename in ("draco_decoder.js", "draco_decoder.wasm", "draco_wasm_wrapper.js"):
    source = decoder_root / filename
    if not source.is_file():
        raise RuntimeError(f"DRACO decoder missing: {source}")
    shutil.copy2(source, decoder_dest / filename)
print("Android offline car, map, and decoder assets prepared")
