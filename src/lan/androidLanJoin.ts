const ANDROID_LAN_PORT = "37655";

function parseHostAddress(input: string): URL {
  const value = input.trim();
  return new URL(/^[a-z][a-z\d+.-]*:\/\//i.test(value) ? value : `http://${value}`);
}

export function isLocalAndroidAddress(input: string): boolean {
  try {
    const hostname = parseHostAddress(input).hostname.toLowerCase().replace(/\.$/, "");
    return (
      hostname === "localhost" || hostname === "[::1]" || /^127\.\d+\.\d+\.\d+$/.test(hostname)
    );
  } catch {
    return false;
  }
}

export function getAndroidJoinUrl(input: string): string {
  if (!input.trim()) throw new Error("Enter the host URL shown in the lobby.");
  let url: URL;
  try {
    url = parseHostAddress(input);
  } catch {
    throw new Error("Enter a valid host URL, such as http://192.168.43.1:37655.");
  }
  if (
    !["http:", "https:"].includes(url.protocol) ||
    !url.hostname ||
    url.username ||
    url.password ||
    url.pathname !== "/" ||
    url.search ||
    url.hash
  ) {
    throw new Error("Enter only the host URL shown in the lobby.");
  }
  if (isLocalAndroidAddress(url.origin)) {
    throw new Error("Use the host phone’s Wi-Fi or hotspot address shown in its lobby.");
  }
  const authority = input
    .trim()
    .replace(/^[a-z][a-z\d+.-]*:\/\//i, "")
    .replace(/\/$/, "");
  if (!/:\d+$/.test(authority)) url.port = ANDROID_LAN_PORT;
  return url.origin;
}
