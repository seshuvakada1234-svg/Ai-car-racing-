import React from "react";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";
import { JoinRoomModal } from "./JoinRoomModal";

afterEach(cleanup);

it("submits the existing player's room code and shows a failed join", async () => {
  const join = vi.fn().mockRejectedValue(new Error("Room not found"));
  render(<JoinRoomModal onJoin={join} onClose={vi.fn()} isLoading={false} errorMsg={null} />);
  const button = screen.getByRole("button", { name: "Join room" });
  expect(button).toBeDisabled();
  fireEvent.change(screen.getByLabelText("Room code"), { target: { value: "abc123" } });
  fireEvent.click(button);
  expect(await screen.findByRole("alert")).toHaveTextContent("Room not found");
  expect(join).toHaveBeenCalledWith("ABC123");
  expect(button).toBeEnabled();
});
