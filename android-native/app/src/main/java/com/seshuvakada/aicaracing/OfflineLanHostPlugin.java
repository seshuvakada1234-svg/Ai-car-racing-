package com.seshuvakada.aicaracing;

import com.getcapacitor.JSArray;
import com.getcapacitor.JSObject;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;
import org.json.JSONArray;
import org.json.JSONObject;
import java.net.*;
import java.util.*;
import java.io.IOException;

@CapacitorPlugin(name = "OfflineLanHost")
public class OfflineLanHostPlugin extends Plugin {
    private static LocalLanServer server;

    @PluginMethod
    public void start(PluginCall call) {
        try {
            synchronized (OfflineLanHostPlugin.class) {
                if (server == null) {
                    server = new LocalLanServer();
                    server.start();
                }
            }
            JSObject out = new JSObject();
            out.put("baseUrl", "http://127.0.0.1:" + LocalLanServer.PORT);
            out.put("port", LocalLanServer.PORT);
            JSArray addresses = new JSArray();
            for (String address : LocalLanServer.getLanAddresses()) {
                addresses.put("http://" + address + ":" + LocalLanServer.PORT);
            }
            out.put("addresses", addresses);
            call.resolve(out);
        } catch (Exception e) {
            call.reject("Could not start offline host: " + e.getMessage(), e);
        }
    }

    @PluginMethod
    public void stop(PluginCall call) {
        synchronized (OfflineLanHostPlugin.class) {
            if (server != null) {
                server.stop();
                server = null;
            }
        }
        call.resolve();
    }

    @PluginMethod
    public void discover(PluginCall call) {
        // Receiving a UDP beacon may take a few seconds; never block the UI.
        new Thread(() -> {
            JSArray result = new JSArray();
            HashSet<String> seen = new HashSet<>();
            try (DatagramSocket socket = new DatagramSocket(null)) {
                socket.setReuseAddress(true);
                socket.bind(new InetSocketAddress("0.0.0.0", LocalLanServer.DISCOVERY_PORT));
                socket.setSoTimeout(500);
                long deadline = System.currentTimeMillis() + 2600;
                byte[] buffer = new byte[4096];
                while (System.currentTimeMillis() < deadline) {
                    try {
                        DatagramPacket packet = new DatagramPacket(buffer, buffer.length);
                        socket.receive(packet);
                        JSONObject data = new JSONObject(new String(packet.getData(), packet.getOffset(), packet.getLength(), "UTF-8"));
                        if (!"ai-car-racing-lan-v1".equals(data.optString("service"))) continue;
                        JSONArray rooms = data.optJSONArray("rooms");
                        if (rooms == null) continue;
                        for (int i = 0; i < rooms.length(); i++) {
                            JSONObject item = rooms.optJSONObject(i);
                            if (item == null) continue;
                            String code = item.optString("roomCode");
                            if (code.isEmpty()) continue;
                            String host = packet.getAddress().getHostAddress();
                            String key = host + ":" + code;
                            if (!seen.add(key)) continue;
                            JSObject found = new JSObject();
                            found.put("host", host);
                            found.put("port", LocalLanServer.PORT);
                            found.put("roomCode", code);
                            found.put("playerCount", item.optInt("playerCount"));
                            found.put("maxPlayers", item.optInt("maxPlayers", 6));
                            result.put(found);
                        }
                    } catch (SocketTimeoutException ignored) {
                    }
                }
                JSObject out = new JSObject();
                out.put("rooms", result);
                getActivity().runOnUiThread(() -> call.resolve(out));
            } catch (Exception e) {
                getActivity().runOnUiThread(() -> call.reject("Nearby room discovery failed: " + e.getMessage(), e));
            }
        }, "LanDiscovery").start();
    }
}
