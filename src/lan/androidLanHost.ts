import { Capacitor, registerPlugin } from "@capacitor/core";

/**
 * This bridge is Android-only. Web and desktop LAN hosting continue to use
 * their existing Node.js server, so online networking is unchanged.
 */
export interface NearbyLanRoom {
  host: string;
  port: number;
  roomCode: string;
  playerCount: number;
  maxPlayers: number;
}
interface NativeLanHost {
  start(): Promise<{ baseUrl: string; addresses: string[]; port: number }>;
  stop(): Promise<void>;
  discover(): Promise<{ rooms: NearbyLanRoom[] }>;
}
const nativeHost = registerPlugin<NativeLanHost>("OfflineLanHost");

export function supportsAndroidLanHost(): boolean {
  return Capacitor.isNativePlatform() && Capacitor.getPlatform() === "android";
}
export async function startAndroidLanHost(): Promise<{ baseUrl: string; addresses: string[]; port: number }> {
  if (!supportsAndroidLanHost()) throw new Error("Phone hosting requires the Android APK.");
  return nativeHost.start();
}
export async function discoverAndroidLanRooms(): Promise<NearbyLanRoom[]> {
  if (!supportsAndroidLanHost()) return [];
  const result = await nativeHost.discover();
  return result.rooms || [];
}
