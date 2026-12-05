import React from "react";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  navigate: vi.fn(),
  join: vi.fn(),
  hostInfo: vi.fn(),
  discover: vi.fn(),
  reconnect: vi.fn(),
  fetchRoom: vi.fn(),
  copy: vi.fn(),
}));

vi.mock("react-router-dom", () => ({
  useNavigate: () => mocks.navigate,
  useParams: () => ({ roomCode: "LAN123" }),
}));
vi.mock("../lan/androidLanHost", () => ({
  supportsAndroidLanHost: () => true,
  discoverAndroidLanRooms: mocks.discover,
}));
vi.mock("../lan/lanApi", async (importOriginal) => ({
  ...(await importOriginal<typeof import("../lan/lanApi")>()),
  joinLanRoom: mocks.join,
  fetchLanHostInfo: mocks.hostInfo,
  reconnectLanSession: mocks.reconnect,
  fetchLanRoom: mocks.fetchRoom,
}));

import { LanModePage } from "./LanModePage";
import { LanLobbyPage } from "./LanLobbyPage";
import { saveLanSession } from "../lan/localGuest";
import type { LanRoom, LanSession } from "../lan/types";

const session: LanSession = {
  roomCode: "LAN123",
  playerName: "Host",
  playerId: "host",
  authToken: "test-only",
  isHost: true,
  baseUrl: "http://127.0.0.1:37655",
};
const room = { roomCode: "LAN123", players: [], maxPlayers: 6, status: "waiting" } as LanRoom;

beforeEach(() => {
  vi.clearAllMocks();
  localStorage.clear();
  mocks.discover.mockResolvedValue([]);
  mocks.join.mockResolvedValue({ room, session });
  mocks.hostInfo.mockResolvedValue({
    suggestedUrls: ["http://127.0.0.1:37655", "http://192.168.43.1:37655"],
  });
  mocks.reconnect.mockResolvedValue({ room, session });
  mocks.fetchRoom.mockResolvedValue(room);
  mocks.copy.mockResolvedValue(undefined);
  vi.stubGlobal(
    "navigator",
    Object.create(navigator, { clipboard: { value: { writeText: mocks.copy } } }),
  );
});

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

it("offers manual join after an empty scan and normalizes an IP without a port", async () => {
  render(
    <React.StrictMode>
      <LanModePage />
    </React.StrictMode>,
  );
  expect(await screen.findByText(/No rooms found/)).toHaveTextContent("same Wi-Fi or hotspot");
  expect(mocks.discover).toHaveBeenCalledTimes(1);
  const toggle = screen.getByRole("button", { name: "Manual join" });
  fireEvent.click(toggle);
  expect(toggle).toHaveAttribute("aria-expanded", "true");
  fireEvent.change(screen.getByLabelText("Host URL"), { target: { value: "192.168.43.1" } });
  fireEvent.change(screen.getByLabelText("Room code"), { target: { value: "lan123" } });
  fireEvent.click(screen.getByRole("button", { name: /^Join$/ }));
  await waitFor(() => expect(mocks.navigate).toHaveBeenCalledWith("/lan/room/LAN123"));
  expect(mocks.join).toHaveBeenCalledWith(
    "http://192.168.43.1:37655",
    "LAN123",
    expect.any(String),
  );
});

it("lets the host copy the shareable URL and room code independently", async () => {
  saveLanSession(session);
  render(<LanLobbyPage />);
  const copyUrl = await screen.findByRole("button", { name: "Copy host URL" });
  expect(screen.queryByText("http://127.0.0.1:37655")).not.toBeInTheDocument();
  fireEvent.click(copyUrl);
  expect(await screen.findByText("Host URL copied.")).toBeInTheDocument();
  expect(mocks.copy).toHaveBeenLastCalledWith("http://192.168.43.1:37655");
  fireEvent.click(screen.getByRole("button", { name: "Copy code" }));
  expect(await screen.findByText("Room code copied.")).toBeInTheDocument();
  expect(mocks.copy).toHaveBeenLastCalledWith("LAN123");
});
