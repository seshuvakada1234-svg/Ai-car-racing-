package com.seshuvakada.aicaracing;

import org.json.JSONArray;
import org.json.JSONObject;
import java.io.*;
import java.net.*;
import java.nio.charset.StandardCharsets;
import java.security.MessageDigest;
import java.security.SecureRandom;
import java.util.*;
import java.util.concurrent.*;

/**
 * Standalone HTTP/WebSocket LAN room host, running inside the Android process.
 * It implements the existing src/lan/lanApi.ts and lanVehicleSocket.ts wire
 * protocols; cloud/online game networking is not involved.
 */
public final class LocalLanServer {
    public static final int PORT = 37655;
    public static final int DISCOVERY_PORT = 37656;
    private static final int MAX_BODY = 32768;
    private final SecureRandom random = new SecureRandom();
    private final Map<String, Room> rooms = new ConcurrentHashMap<>();
    private final ExecutorService clients = Executors.newCachedThreadPool();
    private volatile boolean running;
    private ServerSocket server;
    private Thread acceptThread;
    private Thread discoveryThread;

    private static final class Player {
        String id, name, token;
        boolean host, ready;
        long joinedAt;
        JSONObject json() {
            JSONObject j = new JSONObject();
            put(j, "playerId", id); put(j, "name", name); put(j, "ready", ready);
            put(j, "isHost", host); put(j, "joinedAt", joinedAt);
            return j;
        }
    }
    private static final class Room {
        String code, status = "waiting", hostId;
        int maxPlayers;
        long raceStartTime;
        Map<String, Player> players = new LinkedHashMap<>();
        Map<String, JSONObject> latestStates = new HashMap<>();
        Set<Peer> sockets = new HashSet<>();
        JSONObject snapshot() {
            if ("countdown".equals(status) && System.currentTimeMillis() >= raceStartTime) status = "racing";
            JSONArray members = new JSONArray();
            for (Player p : players.values()) members.put(p.json());
            JSONObject j = new JSONObject();
            put(j,"roomCode",code); put(j,"status",status); put(j,"hostPlayerId",hostId);
            put(j,"raceStartTime",raceStartTime == 0 ? JSONObject.NULL : raceStartTime);
            put(j,"maxPlayers",maxPlayers); put(j,"players",members);
            put(j,"serverTime",System.currentTimeMillis());
            return j;
        }
    }
    private static final class Peer {
        final Socket socket;
        final OutputStream out;
        Room room;
        Player player;
        Peer(Socket socket) throws IOException { this.socket = socket; out = socket.getOutputStream(); }
        synchronized void send(JSONObject json) throws IOException {
            byte[] data = json.toString().getBytes(StandardCharsets.UTF_8);
            int n = data.length;
            out.write(0x81);
            if (n < 126) out.write(n);
            else if (n < 65536) { out.write(126); out.write((n >>> 8) & 255); out.write(n & 255); }
            else { out.write(127); for (int i = 7; i >= 0; i--) out.write((int)((((long)n) >>> (i * 8)) & 255)); }
            out.write(data);
            out.flush();
        }
    }
    private static void put(JSONObject obj, String key, Object val) {
        try { obj.put(key,val); } catch (Exception ignored) {}
    }
    private static JSONObject obj(Object... pairs) {
        JSONObject j = new JSONObject();
        for (int i=0;i+1<pairs.length;i+=2) put(j,String.valueOf(pairs[i]),pairs[i+1]);
        return j;
    }
    private String token(int bytes) {
        byte[] b = new byte[bytes]; random.nextBytes(b);
        StringBuilder s = new StringBuilder();
        for (byte n : b) s.append(String.format(Locale.US,"%02x",n & 255));
        return s.toString();
    }
    public synchronized void start() throws IOException {
        if (running) return;
        server = new ServerSocket();
        server.setReuseAddress(true);
        server.bind(new InetSocketAddress("0.0.0.0",PORT));
        running = true;
        acceptThread = new Thread(() -> {
            while(running) {
                try {
                    Socket socket = server.accept();
                    socket.setTcpNoDelay(true);
                    clients.execute(() -> handle(socket));
                } catch(IOException | RejectedExecutionException e) {
                    if (running) android.util.Log.w("OfflineLAN","Accept failed",e);
                }
            }
        },"OfflineLanAccept");
        acceptThread.setDaemon(true); acceptThread.start();
        discoveryThread = new Thread(this::beaconLoop,"OfflineLanBeacon");
        discoveryThread.setDaemon(true); discoveryThread.start();
    }
    public synchronized void stop() {
        running = false;
        try { if(server != null) server.close(); } catch(IOException ignored) {}
        for (Room room: rooms.values()) synchronized(room) {
            for(Peer p: room.sockets) try { p.socket.close(); } catch(IOException ignored) {}
        }
        rooms.clear();
        clients.shutdownNow();
    }
    public static List<String> getLanAddresses() {
        ArrayList<String> ips = new ArrayList<>();
        try {
            Enumeration<NetworkInterface> interfaces = NetworkInterface.getNetworkInterfaces();
            while(interfaces.hasMoreElements()) {
                NetworkInterface nif=interfaces.nextElement();
                if (!nif.isUp() || nif.isLoopback()) continue;
                Enumeration<InetAddress> addresses=nif.getInetAddresses();
                while(addresses.hasMoreElements()) {
                    InetAddress a=addresses.nextElement();
                    if(a instanceof Inet4Address && a.isSiteLocalAddress()) ips.add(a.getHostAddress());
                }
            }
        } catch(Exception ignored) {}
        Collections.sort(ips);
        return ips;
    }
    private void beaconLoop() {
        try (DatagramSocket udp = new DatagramSocket()) {
            udp.setBroadcast(true);
            while (running) {
                JSONArray active=new JSONArray();
                for(Room room:rooms.values()) synchronized(room) {
                    if("waiting".equals(room.status)) active.put(obj("roomCode",room.code,
                        "playerCount",room.players.size(),"maxPlayers",room.maxPlayers));
                }
                if(active.length()>0) {
                    byte[] message=obj("service","ai-car-racing-lan-v1","rooms",active)
                        .toString().getBytes(StandardCharsets.UTF_8);
                    Set<String> targets=new HashSet<>();
                    targets.add("255.255.255.255");
                    try {
                        Enumeration<NetworkInterface> interfaces=NetworkInterface.getNetworkInterfaces();
                        while(interfaces.hasMoreElements()) {
                            NetworkInterface nif=interfaces.nextElement();
                            if(!nif.isUp() || nif.isLoopback()) continue;
                            for(InterfaceAddress address:nif.getInterfaceAddresses()) {
                                if(address.getBroadcast()!=null) targets.add(address.getBroadcast().getHostAddress());
                            }
                        }
                    } catch(Exception ignored) {}
                    for(String target:targets) try {
                        udp.send(new DatagramPacket(message,message.length,InetAddress.getByName(target),DISCOVERY_PORT));
                    } catch(Exception ignored) {}
                }
                try { Thread.sleep(900); } catch(InterruptedException ignored) { return; }
            }
        } catch(Exception e) { android.util.Log.w("OfflineLAN","Discovery unavailable",e); }
    }
    private static String readHeaders(InputStream input) throws IOException {
        ByteArrayOutputStream out=new ByteArrayOutputStream();
        int match=0;
        while(out.size()<16384) {
            int b=input.read();
            if(b<0) throw new EOFException();
            out.write(b);
            match = (match==0 && b==13) ? 1 :
                    (match==1 && b==10) ? 2 :
                    (match==2 && b==13) ? 3 :
                    (match==3 && b==10) ? 4 : (b==13?1:0);
            if(match==4) return out.toString("UTF-8");
        }
        throw new IOException("HTTP header too large");
    }
    private static byte[] readFully(InputStream input,int n) throws IOException {
        if(n<0||n>MAX_BODY) throw new IOException("Body too large");
        byte[] data=new byte[n]; int off=0;
        while(off<n) { int k=input.read(data,off,n-off); if(k<0) throw new EOFException(); off+=k; }
        return data;
    }
    private static void respond(OutputStream out,int status,JSONObject body) throws IOException {
        byte[] bytes=body.toString().getBytes(StandardCharsets.UTF_8);
        String reason=status==200?"OK":status==201?"Created":status==403?"Forbidden":
            status==404?"Not Found":status==409?"Conflict":status==400?"Bad Request":"Error";
        String header="HTTP/1.1 "+status+" "+reason+"\r\nContent-Type: application/json\r\n"+
            "Access-Control-Allow-Origin: *\r\nAccess-Control-Allow-Headers: Content-Type\r\n"+
            "Access-Control-Allow-Methods: GET, POST, OPTIONS\r\n"+
            "Cache-Control: no-store\r\nContent-Length: "+bytes.length+"\r\nConnection: close\r\n\r\n";
        out.write(header.getBytes(StandardCharsets.UTF_8));
        out.write(bytes); out.flush();
    }
    private static String clean(String value) { return value==null?"":value.trim().toUpperCase(Locale.ROOT); }
    private static String niceName(String value) {
        String s=value==null?"":value.trim().replaceAll("\\s+"," ");
        return s.isEmpty()?"LAN Racer":s.substring(0,Math.min(24,s.length()));
    }
    private static JSONObject parse(String text) {
        try { return new JSONObject(text); } catch(Exception e) { return new JSONObject(); }
    }
    private static final class Failure extends RuntimeException {
        final int status;
        Failure(int code,String message) { super(message); status=code; }
    }
    private Room room(String code) {
        Room r=rooms.get(clean(code));
        if(r==null) throw new Failure(404,"LAN room not found");
        return r;
    }
    private Player member(Room r,JSONObject body) {
        Player p=r.players.get(body.optString("playerId"));
        if(p==null || !p.token.equals(body.optString("authToken")))
            throw new Failure(403,"Invalid LAN session");
        return p;
    }
    private JSONObject session(Room r,Player p) {
        return obj("room",r.snapshot(),"session",obj("roomCode",r.code,
            "playerId",p.id,"authToken",p.token,"isHost",p.host,"playerName",p.name));
    }
    private JSONObject route(String method,String path,JSONObject body) {
        if("GET".equals(method) && "/api/lan/health".equals(path))
            return obj("status","ok","serverTime",System.currentTimeMillis());
        if("GET".equals(method) && "/api/lan/host-info".equals(path)) {
            JSONArray ips=new JSONArray(),urls=new JSONArray();
            for(String ip:getLanAddresses()) { ips.put(ip); urls.put("http://"+ip+":"+PORT); }
            return obj("hostIps",ips,"suggestedUrls",urls,"port",PORT,"serverTime",System.currentTimeMillis());
        }
        if("POST".equals(method) && "/api/lan/rooms".equals(path)) {
            Room r=new Room();
            r.maxPlayers=Math.max(2,Math.min(6,body.optInt("maxPlayers",6)));
            do { r.code="L"+token(4).substring(0,5).toUpperCase(Locale.ROOT); } while(rooms.containsKey(r.code));
            Player p=new Player(); p.id="lan_"+token(6);p.token=token(16);
            p.name=niceName(body.optString("playerName"));p.host=true;p.ready=true;
            p.joinedAt=System.currentTimeMillis();r.hostId=p.id;r.players.put(p.id,p);
            rooms.put(r.code,r);
            return session(r,p);
        }
        String[] parts=path.split("/");
        if(parts.length<5 || !"api".equals(parts[1]) || !"lan".equals(parts[2]) || !"rooms".equals(parts[3]))
            throw new Failure(404,"Unknown local endpoint");
        Room r=room(parts[4]);
        String action=parts.length>5?parts[5]:"";
        synchronized(r) {
            if("GET".equals(method) && action.isEmpty()) return obj("room",r.snapshot());
            if(!"POST".equals(method)) throw new Failure(404,"Unknown room action");
            if("join".equals(action)) {
                if(!"waiting".equals(r.status)) throw new Failure(409,"Race has already started");
                if(r.players.size()>=r.maxPlayers) throw new Failure(409,"LAN room is full");
                Player p=new Player();p.id="lan_"+token(6);p.token=token(16);
                p.name=niceName(body.optString("playerName"));p.joinedAt=System.currentTimeMillis();
                r.players.put(p.id,p);
                return session(r,p);
            }
            if("reconnect".equals(action)) return session(r,member(r,body));
            Player p=member(r,body);
            if("ready".equals(action)) {
                p.ready=body.optBoolean("ready");return obj("room",r.snapshot());
            }
            if("start".equals(action)) {
                if(!p.host) throw new Failure(403,"Only host may start the race");
                if(r.players.size()<2) throw new Failure(409,"At least two players are required");
                for(Player player:r.players.values())
                    if(!player.ready && !player.host) throw new Failure(409,"All players must be ready");
                if(r.raceStartTime==0) { r.raceStartTime=System.currentTimeMillis()+5000; r.status="countdown"; }
                emit(r,obj("type","race_start","startTime",r.raceStartTime),null);
                return obj("room",r.snapshot());
            }
            if("racing".equals(action)) {
                if(!p.host) throw new Failure(403,"Only host may confirm race");
                r.status="racing";
                return obj("room",r.snapshot());
            }
            if("leave".equals(action)) {
                r.players.remove(p.id);r.latestStates.remove(p.id);
                emit(r,obj("type","playerLeft","playerId",p.id),null);
                if(p.host || r.players.isEmpty()) {
                    rooms.remove(r.code,r);
                    for(Peer peer:new ArrayList<>(r.sockets)) try { peer.socket.close(); } catch(IOException ignored) {}
                }
                return obj("closed",p.host || r.players.isEmpty(),"room",p.host?JSONObject.NULL:r.snapshot());
            }
        }
        throw new Failure(404,"Unknown room action");
    }
    private static void emit(Room room,JSONObject message,Peer except) {
        for(Peer peer:new ArrayList<>(room.sockets)) {
            if(peer==except) continue;
            try { peer.send(message); } catch(IOException ignored) {}
        }
    }
    private void handle(Socket socket) {
        try(Socket close=socket) {
            InputStream in=socket.getInputStream();OutputStream out=socket.getOutputStream();
            String headers=readHeaders(in);
            String[] lines=headers.split("\r\n");
            String[] request=lines[0].split(" ");
            if(request.length<2) { respond(out,400,obj("error","Invalid request"));return; }
            String method=request[0],rawPath=request[1],path=rawPath.split("\\?")[0];
            Map<String,String> fields=new HashMap<>();
            for(int i=1;i<lines.length;i++) {
                int colon=lines[i].indexOf(':');
                if(colon>0) fields.put(lines[i].substring(0,colon).trim().toLowerCase(Locale.ROOT),
                    lines[i].substring(colon+1).trim());
            }
            if("websocket".equalsIgnoreCase(fields.get("upgrade")) && "/ws/vehicle".equals(path)) {
                handleWebsocket(socket,in,out,fields,rawPath);return;
            }
            if("OPTIONS".equals(method)) {respond(out,200,obj());return;}
            int length=0;
            try { length=Integer.parseInt(fields.getOrDefault("content-length","0")); }
            catch(NumberFormatException e) {respond(out,400,obj("error","Invalid length"));return;}
            JSONObject data=parse(new String(readFully(in,length),StandardCharsets.UTF_8));
            try { respond(out,200,route(method,path,data)); }
            catch(Failure e) {respond(out,e.status,obj("error",e.getMessage()));}
        } catch(Exception e) {
            if(running && !(e instanceof EOFException)) android.util.Log.d("OfflineLAN","Client ended: "+e);
        }
    }
    private static String query(String url,String key) {
        int i=url.indexOf('?');
        if(i<0)return "";
        for(String pair:url.substring(i+1).split("&")) {
            String[] kv=pair.split("=",2);
            if(kv.length==2 && kv[0].equals(key)) try { return URLDecoder.decode(kv[1],"UTF-8"); }
            catch(Exception ignored) {}
        }
        return "";
    }
    private void handleWebsocket(Socket socket,InputStream in,OutputStream out,
                                 Map<String,String> fields,String url) throws Exception {
        String key=fields.get("sec-websocket-key");
        if(key==null) return;
        String answer=Base64.getEncoder().encodeToString(MessageDigest.getInstance("SHA-1")
            .digest((key+"258EAFA5-E914-47DA-95CA-C5AB0DC85B11").getBytes(StandardCharsets.UTF_8)));
        out.write(("HTTP/1.1 101 Switching Protocols\r\nUpgrade: websocket\r\nConnection: Upgrade\r\n"+
            "Sec-WebSocket-Accept: "+answer+"\r\n\r\n").getBytes(StandardCharsets.UTF_8));out.flush();
        Peer peer=new Peer(socket);
        try {
            register(peer,query(url,"roomCode"),query(url,"playerId"),query(url,"token"));
            while(running && !socket.isClosed()) {
                int first=in.read(),second=in.read();
                if(first<0||second<0) break;
                int opcode=first&15;
                if(opcode==8) break;
                boolean masked=(second&128)!=0;
                long length=second&127;
                if(length==126) length=((long)in.read()<<8)|in.read();
                else if(length==127) {
                    length=0;
                    for(int i=0;i<8;i++) { int b=in.read();if(b<0)throw new EOFException();length=(length<<8)|b; }
                }
                if(!masked || length>MAX_BODY || length<0) break;
                byte[] mask=readFully(in,4),payload=readFully(in,(int)length);
                for(int i=0;i<payload.length;i++)payload[i]^=mask[i%4];
                if(opcode!=1)continue;
                JSONObject data=parse(new String(payload,StandardCharsets.UTF_8));
                if("join".equals(data.optString("type"))) {
                    register(peer,data.optString("roomCode"),data.optString("playerId"),data.optString("token"));
                } else if("vehicleUpdate".equals(data.optString("type")) ||
                          "vehicle_update".equals(data.optString("type"))) {
                    Room room=peer.room;Player player=peer.player;
                    if(room==null || player==null || !validMovement(data))continue;
                    synchronized(room) {
                        if(!room.players.containsKey(player.id))continue;
                        if(!room.code.equals(clean(data.optString("roomCode",room.code))))continue;
                        if(!player.id.equals(data.optString("playerId",player.id)))continue;
                        put(data,"roomCode",room.code);put(data,"playerId",player.id);
                        room.latestStates.put(player.id,data);
                        emit(room,data,peer);
                    }
                } else if("start_race".equals(data.optString("type"))) {
                    Room room=peer.room;Player player=peer.player;
                    if(room==null || player==null || !player.host)continue;
                    synchronized(room) {
                        if(room.raceStartTime==0) room.raceStartTime=System.currentTimeMillis()+5000;
                        emit(room,obj("type","race_start","startTime",room.raceStartTime),null);
                    }
                }
            }
        } finally {
            Room room=peer.room;
            if(room!=null)synchronized(room) {
                room.sockets.remove(peer);
                if(peer.player!=null) {
                    boolean connected=false;
                    for(Peer other:room.sockets) if(other.player==peer.player) connected=true;
                    if(!connected) {
                        room.latestStates.remove(peer.player.id);
                        emit(room,obj("type","playerLeft","playerId",peer.player.id),null);
                    }
                }
            }
        }
    }
    private static boolean validMovement(JSONObject data) {
        JSONObject p=data.optJSONObject("position"),r=data.optJSONObject("rotation");
        if(p==null||r==null)return false;
        for(String k:new String[]{"x","y","z"})if(!p.has(k)||!Double.isFinite(p.optDouble(k,Double.NaN)))return false;
        for(String k:new String[]{"x","y","z","w"})if(!r.has(k)||!Double.isFinite(r.optDouble(k,Double.NaN)))return false;
        return true;
    }
    private void register(Peer peer,String code,String id,String token) {
        Room room=rooms.get(clean(code));
        if(room==null)return;
        synchronized(room) {
            Player player=room.players.get(id);
            if(player==null || !player.token.equals(token))return;
            if(peer.room!=null && (peer.room!=room || peer.player!=player))return;
            peer.room=room;peer.player=player;room.sockets.add(peer);
            JSONArray players=new JSONArray();
            for(Peer p:room.sockets) if(p.player!=null)players.put(p.player.id);
            JSONObject latest=new JSONObject();
            for(Map.Entry<String,JSONObject> e:room.latestStates.entrySet())put(latest,e.getKey(),e.getValue());
            try {
                peer.send(obj("type","player_list","players",players,"latestStates",latest));
                if(room.raceStartTime>0)peer.send(obj("type","race_start","startTime",room.raceStartTime));
            } catch(IOException ignored) {}
        }
    }
}
