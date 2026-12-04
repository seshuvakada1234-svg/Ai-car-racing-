#!/usr/bin/env python3
"""Apply Android-only offline LAN overlay to a freshly generated Capacitor app.

The repository intentionally does not commit the generated android/ directory.
Running this after cap sync keeps online web/Cloudflare code untouched.
"""
from pathlib import Path
import re
import shutil

root = Path(__file__).resolve().parents[1]
android = root / "android"
overlay = root / "android-native"
source = overlay / "app/src/main/java/com/seshuvakada/aicaracing"
target = android / "app/src/main/java/com/seshuvakada/aicaracing"
if not (android / "app/src/main/AndroidManifest.xml").exists():
    raise SystemExit("Expected Capacitor Android project; run npx cap add android first")
if not source.exists():
    raise SystemExit("Offline LAN native overlay missing")
target.mkdir(parents=True, exist_ok=True)
for file in source.glob("*.java"):
    shutil.copy2(file, target / file.name)

manifest_path = android / "app/src/main/AndroidManifest.xml"
manifest = manifest_path.read_text()
for permission in (
    "android.permission.INTERNET",
    "android.permission.ACCESS_NETWORK_STATE",
    "android.permission.ACCESS_WIFI_STATE",
):
    if f'android:name="{permission}"' not in manifest:
        idx = manifest.find("<application")
        if idx == -1:
            raise SystemExit("Could not locate manifest application tag")
        manifest = manifest[:idx] + (
            f'    <uses-permission android:name="{permission}" />\n    '
        ) + manifest[idx:]

tag = re.search(r"<application\b[^>]*>", manifest, flags=re.DOTALL)
if not tag:
    raise SystemExit("Could not locate manifest application attributes")
opening = tag.group()
if "android:usesCleartextTraffic" in opening:
    opening = re.sub(
        r'android:usesCleartextTraffic="[^"]*"',
        'android:usesCleartextTraffic="true"',
        opening,
    )
else:
    opening = opening.replace("<application", '<application android:usesCleartextTraffic="true"', 1)
manifest = manifest[:tag.start()] + opening + manifest[tag.end():]
# Lock the launcher activity before Android displays the first app frame.
activity = re.search(r'<activity\b[^>]*android:name="(?:\.MainActivity|com\.seshuvakada\.aicaracing\.MainActivity|MainActivity)"[^>]*>', manifest, flags=re.DOTALL)
if not activity:
    raise SystemExit("Could not locate MainActivity in Android manifest")
opening = activity.group()
if "android:screenOrientation" in opening:
    opening = re.sub(r'android:screenOrientation="[^"]*"', 'android:screenOrientation="sensorLandscape"', opening)
else:
    opening = opening.replace("<activity", '<activity android:screenOrientation="sensorLandscape"', 1)
manifest = manifest[:activity.start()] + opening + manifest[activity.end():]
manifest_path.write_text(manifest)
print("Offline Android LAN server and manifest settings installed")
