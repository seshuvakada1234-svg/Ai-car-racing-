import { describe, expect, it } from "vitest";
import { getAndroidJoinUrl, isLocalAndroidAddress } from "./androidLanJoin";

describe("Android manual LAN join", () => {
  it("adds the Android LAN port to an address without one", () => {
    expect(getAndroidJoinUrl(" 192.168.43.1 ")).toBe("http://192.168.43.1:37655");
    expect(getAndroidJoinUrl("http://192.168.43.1/")).toBe("http://192.168.43.1:37655");
  });

  it("preserves explicit ports, including HTTP's default port", () => {
    expect(getAndroidJoinUrl("192.168.43.1:4000")).toBe("http://192.168.43.1:4000");
    expect(getAndroidJoinUrl("http://192.168.43.1:80/")).toBe("http://192.168.43.1");
  });

  it.each(["localhost", "http://127.0.0.1:37655", "http://[::1]:37655"])(
    "rejects local address %s",
    (address) => {
      expect(isLocalAndroidAddress(address)).toBe(true);
      expect(() => getAndroidJoinUrl(address)).toThrow(/host phone/);
    },
  );

  it.each(["", "not a URL", "http://192.168.43.1/api", "ftp://192.168.43.1"])(
    "rejects invalid host entry %s",
    (address) => {
      expect(() => getAndroidJoinUrl(address)).toThrow();
    },
  );
});
