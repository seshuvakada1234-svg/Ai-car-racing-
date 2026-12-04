# Android offline LAN multiplayer

This feature is isolated from online multiplayer. Existing Firebase, Cloudflare, and web/desktop networking are unchanged.

## Android build

Android is generated in CI using Capacitor 7:

1. npm ci
2. python3 scripts/prepare-android-offline-assets.py (downloads and verifies the original race map and three car models, plus local Three.js Draco decoders)
3. npm run build
4. npx cap add android, if not present; then npx cap sync android
5. python3 scripts/configure-android-lan.py
6. cd android && ./gradlew assembleDebug

These scripts are called by .github/workflows/build-android.yml. The website build/deployment is unaffected by the Android-only preparation script. APK size increases to bundle real offline assets. Failed asset verification must fail the Android build.

## How to play

1. Install the new Android APK on every phone while internet is available.
2. Phone 1 enables its Wi-Fi hotspot; mobile data may be turned off.
3. Phones 2–6 connect to the hotspot.
4. Phone 1: Multiplayer > Offline LAN > Create Room on This Phone.
5. Other phones: Find Nearby Rooms and join the host's room.
6. If Android blocks UDP broadcasts, enter the host URL displayed by the host (for example http://192.168.x.x:37655) and its room code.
7. Players ready up, and the host starts the race.

Port 37655/TCP: local REST and vehicle WebSocket. Port 37656/UDP: room discovery. Discovery depends on hotspot broadcast behavior; manual joining is always available.

## Implementation and limitations

- Offline Android hosting uses a native Java LAN server implementing the existing LAN HTTP endpoints and vehicle WebSocket packet format.
- The pre-existing Node.js desktop LAN server remains supported.
- The Android WebView uses the original https://localhost origin and permits mixed content for local HTTP/ws communication; Android cleartext network permission is also needed. This should be narrowed when a fully native network transport is available.
- Host Android must keep the game process running. Android background process termination ends the race; host migration is not implemented.
- There is no offline cross-city multiplayer and no external online server during LAN races.
- Test on at least two physical Android phones with hotspot mobile data OFF: create, discovery, manual-IP join, movement, countdown, reconnection, leaving and online-mode regression. A successful CI build alone does not prove LAN networking works.
