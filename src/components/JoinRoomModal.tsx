import React, { useRef, useState } from "react";

interface Props {
  onJoin: (code: string) => Promise<void>;
  onClose: () => void;
  isLoading: boolean;
  errorMsg: string | null;
}

export const JoinRoomModal: React.FC<Props> = ({ onJoin, onClose, isLoading, errorMsg }) => {
  const [code, setCode] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState("");
  const pending = useRef(false);
  const busy = isLoading || submitting;

  async function handleSubmit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!code.trim() || busy || pending.current) return;
    pending.current = true;
    setSubmitting(true);
    setError("");
    try {
      await onJoin(code.trim().toUpperCase());
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not join this room.");
    } finally {
      pending.current = false;
      setSubmitting(false);
    }
  }

  return (
    <div className="fixed inset-0 z-[1000] grid place-items-center overflow-y-auto bg-black/75 p-4">
      <form
        role="dialog"
        aria-modal="true"
        aria-labelledby="join-room-title"
        onSubmit={(event) => void handleSubmit(event)}
        className="grid w-full max-w-sm gap-4 rounded-xl border border-slate-700 bg-slate-900 p-5 text-white"
      >
        <h2 id="join-room-title" className="text-lg font-bold">
          Join room
        </h2>
        <label className="grid gap-1 text-sm">
          Room code
          <input
            required
            maxLength={6}
            placeholder="A7K9X2"
            value={code}
            onChange={(event) => {
              setCode(event.target.value.toUpperCase());
              setError("");
            }}
            autoCapitalize="characters"
            spellCheck={false}
            className="min-h-[44px] rounded-lg border border-slate-700 bg-slate-950 px-3 text-base"
          />
        </label>
        {(error || errorMsg) && (
          <p role="alert" className="text-sm text-red-300">
            {error || errorMsg}
          </p>
        )}
        <div className="grid grid-cols-2 gap-2">
          <button
            type="button"
            onClick={onClose}
            disabled={busy}
            className="min-h-[44px] rounded-lg border border-slate-700 disabled:opacity-50"
          >
            Cancel
          </button>
          <button
            type="submit"
            disabled={busy || !code.trim()}
            className="min-h-[44px] rounded-lg bg-cyan-700 font-bold disabled:opacity-50"
          >
            {busy ? "Joining…" : "Join room"}
          </button>
        </div>
      </form>
    </div>
  );
};
