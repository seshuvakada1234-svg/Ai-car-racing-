import React, { useEffect, useMemo, useState } from "react";
import { useNavigate } from "react-router-dom";
import { AlertCircle, ArrowRight, RefreshCw, Router, Wifi } from "lucide-react";
import { createLanRoom, fetchLanHostInfo, joinLanRoom, normalizeLanBaseUrl } from "../lan/lanApi";
import { discoverAndroidLanRooms, startAndroidLanHost, supportsAndroidLanHost, type NearbyLanRoom } from "../lan/androidLanHost";
import { loadLanBaseUrl, loadLanGuestName, saveLanBaseUrl, saveLanGuestName, saveLanSession } from "../lan/localGuest";

export const LanModePage: React.FC = () => {
  const navigate = useNavigate();

  const defaultBaseUrl = useMemo(() => {
    if (typeof window === "undefined") return "http://localhost:3000";
    return window.location.origin;
  }, []);

  const [playerName, setPlayerName] = useState(loadLanGuestName());
  const [hostBaseUrl, setHostBaseUrl] = useState(loadLanBaseUrl() || defaultBaseUrl);
  const [joinBaseUrl, setJoinBaseUrl] = useState(() => { const saved = loadLanBaseUrl() || ""; return /^(https?:\/\/)?(localhost|127\.\d+\.\d+\.\d+)([:/]|$)/i.test(saved) ? "" : saved; });
  const [joinRoomCode, setJoinRoomCode] = useState("");

  const [hostInfoLoading, setHostInfoLoading] = useState(false);
  const [hostInfoError, setHostInfoError] = useState<string | null>(null);
  const [hostInfo, setHostInfo] = useState<{ hostIps: string[]; suggestedUrls: string[] } | null>(null);

  const [busyAction, setBusyAction] = useState<"host" | "join" | null>(null);
  const [actionError, setActionError] = useState<string | null>(null);
  const [nearbyRooms, setNearbyRooms] = useState<NearbyLanRoom[]>([]);
  const [discovering, setDiscovering] = useState(false);
  const [manualJoin, setManualJoin] = useState(false);
  const androidHost = supportsAndroidLanHost();

  useEffect(() => {
    saveLanGuestName(playerName);
  }, [playerName]);

  useEffect(() => {
    const run = async () => {
      setHostInfoLoading(true);
      setHostInfoError(null);
      if (androidHost) {
        setHostInfoLoading(false);
        return;
      }
      try {
        const info = await fetchLanHostInfo(defaultBaseUrl);
        setHostInfo({ hostIps: info.hostIps, suggestedUrls: info.suggestedUrls });
      } catch (err: any) {
        setHostInfoError(err?.message || "Unable to fetch LAN host information.");
      } finally {
        setHostInfoLoading(false);
      }
    };

    run();
  }, [defaultBaseUrl, androidHost]);

  const discoverNearby = async () => {
    if (!androidHost) return;
    setDiscovering(true);
    setActionError(null);
    try {
      setNearbyRooms(await discoverAndroidLanRooms());
    } catch (err: any) {
      setActionError(err?.message || "Could not discover nearby LAN rooms.");
    } finally {
      setDiscovering(false);
    }
  };

  useEffect(() => {
    if (!androidHost) return;
    void discoverNearby();
    // Do not continuously scan/bind UDP sockets while racing.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [androidHost]);

  const handleHostCreate = async () => {
    setActionError(null);
    setBusyAction("host");

    try {
      let base = normalizeLanBaseUrl(hostBaseUrl || defaultBaseUrl);
      if (androidHost) {
        const started = await startAndroidLanHost();
        base = started.baseUrl;
        setHostBaseUrl(base);
        setHostInfo({ hostIps: started.addresses, suggestedUrls: started.addresses });
      }
      const result = await createLanRoom(base, playerName || "LAN Host", 6);
      if (!androidHost) saveLanBaseUrl(base);
      saveLanSession(result.session);
      navigate(`/lan/room/${result.room.roomCode}`);
    } catch (err: any) {
      setActionError(err?.message || "Failed to create LAN room.");
    } finally {
      setBusyAction(null);
    }
  };

  const handleJoin = async (selected?: NearbyLanRoom) => {
    setActionError(null);
    setBusyAction("join");

    try {
      const roomCode = (selected?.roomCode || joinRoomCode).toUpperCase().trim();
      if (!roomCode) throw new Error("Enter a LAN room code.");

      const base = selected
        ? normalizeLanBaseUrl(`http://${selected.host}:${selected.port}`)
        : normalizeLanBaseUrl(joinBaseUrl);
      if (androidHost && (!selected && !joinBaseUrl.trim() || /^(https?:\/\/)?(localhost|127\.\d+\.\d+\.\d+)([:/]|$)/i.test(base))) throw new Error("Enter the host phone Wi-Fi IP shown in its lobby, not localhost.");
      const result = await joinLanRoom(base, roomCode, playerName || "LAN Racer");
      saveLanBaseUrl(base);
      saveLanSession(result.session);
      navigate(`/lan/room/${result.room.roomCode}`);
    } catch (err: any) {
      setActionError(err?.message || "Failed to join LAN room.");
    } finally {
      setBusyAction(null);
    }
  };

  if (androidHost) return (
    <main className="h-[100dvh] overflow-y-auto bg-slate-950 text-white px-4 py-2" style={{paddingTop:"max(8px, env(safe-area-inset-top))",paddingBottom:"max(8px, env(safe-area-inset-bottom))",paddingLeft:"max(16px, env(safe-area-inset-left))",paddingRight:"max(16px, env(safe-area-inset-right))"}}>
      <div className="max-w-5xl mx-auto flex flex-col gap-2">
        <header className="flex flex-wrap items-center gap-2">
          <button className="border border-slate-700 rounded-lg px-3 min-h-[40px] text-xs" onClick={()=>navigate("/multiplayer-mode")}>Back</button>
          <h1 className="text-lg font-black flex-1">LOCAL MULTIPLAYER</h1>
          <label className="flex items-center gap-2 text-xs text-slate-300">Name <input className="w-28 min-h-[40px] bg-slate-900 border border-slate-700 rounded-lg px-2 text-white" value={playerName} maxLength={24} onChange={e=>setPlayerName(e.target.value)}/></label>
        </header>
        {actionError && <p role="alert" className="text-xs text-red-300">{actionError}</p>}
        <div className="grid grid-cols-2 gap-3">
          <section className="border border-emerald-500/30 bg-emerald-950/20 rounded-xl p-3 flex flex-col gap-2">
            <h2 className="flex items-center gap-2 font-bold text-sm"><Router className="w-5 h-5 text-emerald-300"/> Host game</h2>
            <p className="text-xs text-slate-400">Turn on hotspot and let friends connect. No mobile data needed.</p>
            <button disabled={busyAction!==null} onClick={handleHostCreate} className="mt-auto min-h-[44px] rounded-lg bg-emerald-600 font-black text-sm disabled:opacity-50">{busyAction==="host"?"Creating…":"CREATE ROOM"}</button>
          </section>
          <section className="border border-cyan-500/30 bg-cyan-950/20 rounded-xl p-3 flex flex-col gap-2">
            <h2 className="flex items-center gap-2 font-bold text-sm"><Wifi className="w-5 h-5 text-cyan-300"/> Nearby games</h2>
            <button disabled={discovering||busyAction!==null} onClick={()=>void discoverNearby()} className="min-h-[44px] rounded-lg bg-cyan-700 font-black text-sm disabled:opacity-50">{discovering?"Scanning…":"FIND ROOMS"}</button>
            {!discovering && nearbyRooms.length===0 && <p className="text-xs text-slate-400">No rooms found. Connect to the host hotspot, then scan again.</p>}
            <div className="max-h-24 overflow-y-auto space-y-1">{nearbyRooms.map(room=><button key={room.host+room.roomCode} disabled={busyAction!==null} onClick={()=>void handleJoin(room)} className="w-full min-h-[40px] rounded-lg bg-slate-900 px-2 text-xs flex items-center justify-between"><span>{room.roomCode} · {room.playerCount}/{room.maxPlayers}</span><strong>JOIN</strong></button>)}</div>
            <button onClick={()=>setManualJoin(v=>!v)} className="text-xs text-cyan-300 min-h-[32px]">{manualJoin?"Hide manual join":"Manual join"}</button>
          </section>
        </div>
        {manualJoin && <section className="flex flex-wrap gap-2 items-center text-xs"><input aria-label="Host URL" placeholder="http://192.168.43.1:37655" value={joinBaseUrl} onChange={e=>setJoinBaseUrl(e.target.value)} className="flex-1 min-w-[160px] min-h-[40px] rounded-lg bg-slate-900 px-2"/><input aria-label="Room code" placeholder="Room code" value={joinRoomCode} onChange={e=>setJoinRoomCode(e.target.value.toUpperCase())} className="w-28 min-h-[40px] rounded-lg bg-slate-900 px-2"/><button disabled={busyAction!==null} onClick={()=>void handleJoin()} className="min-h-[40px] bg-cyan-700 rounded-lg px-4">JOIN</button></section>}
      </div>
    </main>
  );

  return (
    <div className="min-h-screen bg-slate-950 text-white px-6 py-8 md:px-10">
      <div className="max-w-5xl mx-auto space-y-6">
        <div className="space-y-2">
          <h1 className="text-3xl font-black tracking-tight">Offline LAN Multiplayer</h1>
          <p className="text-sm text-slate-400">
            {androidHost
              ? "Host on this Android phone or discover nearby games over Wi-Fi/hotspot. Mobile data is not needed."
              : "Host on a local computer and join from devices on the same Wi-Fi/hotspot. No cloud services required."}
          </p>
        </div>

        {actionError && (
          <div className="rounded-2xl border border-red-500/30 bg-red-950/30 px-4 py-3 flex items-start gap-2 text-red-200 text-sm">
            <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
            <span>{actionError}</span>
          </div>
        )}

        <div className="rounded-2xl border border-slate-800 bg-slate-900/40 p-4 space-y-2">
          <label className="text-xs uppercase tracking-wide text-slate-400">Guest Name</label>
          <input
            value={playerName}
            onChange={(e) => setPlayerName(e.target.value)}
            className="w-full rounded-xl bg-slate-950 border border-slate-700 px-3 py-2 text-sm"
            maxLength={24}
            placeholder="LAN Racer"
          />
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 gap-5">
          <div className="rounded-3xl border border-emerald-500/30 bg-emerald-950/10 p-5 space-y-4">
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2">
                <Router className="w-5 h-5 text-emerald-300" />
                <h2 className="font-black text-lg">Host LAN Room</h2>
              </div>
            </div>

            <div className="space-y-2">
              <label className="text-xs uppercase tracking-wide text-slate-400">Host Server URL</label>
              <input
                disabled={androidHost}
                value={hostBaseUrl}
                onChange={(e) => setHostBaseUrl(e.target.value)}
                className="w-full rounded-xl bg-slate-950 border border-slate-700 px-3 py-2 text-sm"
                placeholder={androidHost ? "Automatically starts on this phone" : "http://192.168.1.10:3000"}
              />
            </div>

            <button
              onClick={handleHostCreate}
              disabled={busyAction !== null}
              className="w-full rounded-2xl py-3 text-xs font-black uppercase tracking-wider bg-emerald-600 hover:bg-emerald-500 disabled:opacity-50 cursor-pointer"
            >
              {busyAction === "host" ? "Creating Room..." : androidHost ? "Create Room on This Phone" : "Create LAN Room"}
            </button>

            <div className="text-xs text-slate-300 space-y-1">
              <div className="font-semibold text-slate-200">Friends connect using one of these host URLs:</div>
              {hostInfoLoading && <div className="text-slate-400">Detecting LAN IP...</div>}
              {hostInfoError && <div className="text-red-300">{hostInfoError}</div>}
              {!hostInfoLoading && !hostInfoError && hostInfo?.suggestedUrls?.length ? (
                hostInfo.suggestedUrls.map((url) => <div key={url}>{url}</div>)
              ) : null}
            </div>
          </div>

          <div className="rounded-3xl border border-cyan-500/30 bg-cyan-950/10 p-5 space-y-4">
            <div className="flex items-center gap-2">
              <Wifi className="w-5 h-5 text-cyan-300" />
              <h2 className="font-black text-lg">Join LAN Room</h2>
            </div>

            <div className="space-y-2">
              <label className="text-xs uppercase tracking-wide text-slate-400">Host URL (manual fallback)</label>
              <input
                value={joinBaseUrl}
                onChange={(e) => setJoinBaseUrl(e.target.value)}
                className="w-full rounded-xl bg-slate-950 border border-slate-700 px-3 py-2 text-sm"
                placeholder={androidHost ? "http://192.168.43.1:37655" : "http://192.168.1.10:3000"}
              />
            </div>

            <div className="space-y-2">
              <label className="text-xs uppercase tracking-wide text-slate-400">Room Code</label>
              <input
                value={joinRoomCode}
                onChange={(e) => setJoinRoomCode(e.target.value.toUpperCase())}
                className="w-full rounded-xl bg-slate-950 border border-slate-700 px-3 py-2 text-sm uppercase"
                placeholder="LXXXXX"
              />
            </div>

            <button
              onClick={() => void handleJoin()}
              disabled={busyAction !== null}
              className="w-full rounded-2xl py-3 text-xs font-black uppercase tracking-wider bg-cyan-600 hover:bg-cyan-500 disabled:opacity-50 cursor-pointer"
            >
              {busyAction === "join" ? "Joining..." : "Join LAN Room"}
            </button>
            {androidHost && (
              <div className="space-y-3 border-t border-cyan-700/30 pt-4">
                <button type="button" onClick={() => void discoverNearby()} disabled={discovering || busyAction !== null}
                  className="flex w-full items-center justify-center gap-2 rounded-2xl border border-cyan-500/40 px-4 py-3 text-xs font-black uppercase tracking-wider text-cyan-200 disabled:opacity-50">
                  <RefreshCw className={`h-4 w-4 ${discovering ? "animate-spin" : ""}`} />
                  {discovering ? "Finding Nearby Rooms..." : "Find Nearby Rooms"}
                </button>
                {!discovering && nearbyRooms.length === 0 && (
                  <p className="text-xs text-slate-400">No rooms found yet. Connect to the host hotspot and scan again, or enter the host IP and room code above.</p>
                )}
                {nearbyRooms.map((nearby) => (
                  <button type="button" key={`${nearby.host}:${nearby.roomCode}`}
                    disabled={busyAction !== null} onClick={() => void handleJoin(nearby)}
                    className="flex w-full items-center justify-between rounded-xl border border-slate-700 bg-slate-950 px-4 py-3 text-left text-xs disabled:opacity-50">
                    <span><strong>{nearby.roomCode}</strong><span className="block text-slate-400">{nearby.host} · {nearby.playerCount}/{nearby.maxPlayers} players</span></span>
                    <span className="font-bold text-cyan-300">Join</span>
                  </button>
                ))}
              </div>
            )}
          </div>
        </div>

        <div className="flex gap-3">
          <button
            onClick={() => navigate("/multiplayer-mode")}
            className="rounded-xl border border-slate-700 px-4 py-2 text-xs font-bold uppercase tracking-wide text-slate-300 hover:text-white"
          >
            Back To Mode Select
          </button>
          <button
            onClick={() => navigate("/garage")}
            className="rounded-xl border border-slate-700 px-4 py-2 text-xs font-bold uppercase tracking-wide text-slate-300 hover:text-white flex items-center gap-1"
          >
            Garage <ArrowRight className="w-3 h-3" />
          </button>
        </div>
      </div>
    </div>
  );
};
