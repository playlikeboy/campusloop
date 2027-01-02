"use client";

import { CameraOff, ShieldAlert, Volume2 } from "lucide-react";
import { useEffect, useRef, useState, useSyncExternalStore } from "react";
import { Avatar, AvatarFallback, AvatarImage } from "@/ui/avatar";
import { Button } from "@/ui/button";
import { toast } from "sonner";
import type { CallState } from "@/features/calls/lib/call-engine";
import type { CallSession } from "@/features/calls/lib/call-session";
import { haptics } from "@/lib/browser/haptics";
import { initialOf } from "@/lib/utils";
import { CallControls } from "./call-controls";
import { CallSafetyDialog } from "./call-safety-dialog";

const STATE_LABEL: Record<CallState, string> = {
  IDLE: "Starting…",
  CALLING: "Calling…",
  RINGING: "Ringing…",
  ACCEPTED: "Connecting…",
  CONNECTING: "Connecting…",
  CONNECTED: "",
  RECONNECTING: "Reconnecting…",
  ENDED: "Call ended",
  FAILED: "Call failed",
};

function formatSeconds(secs: number) {
  const m = Math.floor(secs / 60);
  const s = secs % 60;
  return `${m.toString().padStart(2, "0")}:${s.toString().padStart(2, "0")}`;
}

/** Whole seconds since the call connected. Zero until then. */
function useCallSeconds(connectedAt: number | null) {
  const [seconds, setSeconds] = useState(0);
  useEffect(() => {
    if (connectedAt === null) return;
    const tick = () => setSeconds(Math.floor((Date.now() - connectedAt) / 1000));
    tick();
    const interval = setInterval(tick, 1000);
    return () => clearInterval(interval);
  }, [connectedAt]);
  return seconds;
}

/**
 * Plays the other person. Sound always comes from this element, in voice and
 * video calls, so they are heard even when a camera was refused.
 */
function RemoteAudio({ stream }: { stream: MediaStream | null }) {
  const audioRef = useRef<HTMLAudioElement | null>(null);
  const [blocked, setBlocked] = useState(false);

  const play = () => {
    audioRef.current?.play().then(
      () => setBlocked(false),
      (error: DOMException) => {
        // AbortError only means a newer stream replaced this one.
        if (error.name === "NotAllowedError") setBlocked(true);
      }
    );
  };

  useEffect(() => {
    if (!audioRef.current) return;
    audioRef.current.srcObject = stream;
    if (stream) play();
  }, [stream]);

  return (
    <>
      {/* biome-ignore lint/a11y/useMediaCaption: live WebRTC stream */}
      <audio ref={audioRef} autoPlay />
      {blocked && (
        <Button className="relative z-20 mx-auto" onClick={play}>
          <Volume2 aria-hidden="true" />
          Turn on sound
        </Button>
      )}
    </>
  );
}

/** Full-screen call in the night palette: remote video (or avatar), self view, timer, controls. */
export function ActiveCallOverlay({ session }: { session: CallSession }) {
  const { type, partner } = session;
  const view = useSyncExternalStore(session.subscribe, session.getView, session.getView);
  const { state: callState, connectedAt, localStream, remoteStream } = view;
  const seconds = useCallSeconds(connectedAt);
  const [micMuted, setMicMuted] = useState(false);
  const [cameraMuted, setCameraMuted] = useState(false);
  const [safetyOpen, setSafetyOpen] = useState(false);

  const localVideoRef = useRef<HTMLVideoElement | null>(null);
  const remoteVideoRef = useRef<HTMLVideoElement | null>(null);

  // A refused camera leaves a video call with sound only, on either side.
  const hasCamera = Boolean(localStream?.getVideoTracks().length);
  const cameraOff = cameraMuted || !hasCamera;
  const showRemoteVideo = type === "video" && Boolean(remoteStream?.getVideoTracks().length);

  useEffect(() => {
    if (localVideoRef.current) localVideoRef.current.srcObject = localStream;
  }, [localStream]);
  useEffect(() => {
    if (remoteVideoRef.current) remoteVideoRef.current.srcObject = remoteStream;
  }, [remoteStream, showRemoteVideo]);

  const status = callState === "CONNECTED" ? formatSeconds(seconds) : STATE_LABEL[callState];
  const initials = initialOf(partner.displayName);

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label={`${type === "video" ? "Video" : "Voice"} call with ${partner.displayName}`}
      className="dark fixed inset-0 z-(--z-modal) flex h-dvh w-full flex-col justify-between overflow-hidden bg-bg text-fg select-none"
    >
      <div className="absolute inset-0 flex items-center justify-center">
        {showRemoteVideo ? (
          // Muted: RemoteAudio plays the sound.
          <video ref={remoteVideoRef} autoPlay playsInline muted className="size-full object-cover" />
        ) : (
          <div className="flex flex-col items-center gap-4 p-6 text-center">
            <Avatar className="size-32">
              <AvatarImage src={partner.avatarUrl || ""} alt="" />
              <AvatarFallback className="bg-brand-subtle text-4xl font-bold text-brand-text">
                {initials}
              </AvatarFallback>
            </Avatar>
            <h2 className="max-w-full font-display text-3xl font-bold break-words">{partner.displayName}</h2>
            <p className="text-lg text-fg-muted tabular-nums" aria-live={connectedAt ? "off" : "polite"}>
              {status}
            </p>
          </div>
        )}

        {type === "video" && (
          <div className="absolute top-20 right-4 z-20 aspect-3/4 w-28 overflow-hidden rounded-lg border border-border bg-surface shadow-lg sm:top-6 sm:right-6 sm:w-36">
            <video
              ref={localVideoRef}
              autoPlay
              playsInline
              muted
              className="size-full scale-x-[-1] object-cover"
            />
            {localStream && cameraOff && (
              <div className="absolute inset-0 flex items-center justify-center bg-surface text-fg-muted">
                <CameraOff className="size-6" aria-label="Your camera is off" />
              </div>
            )}
          </div>
        )}
      </div>

      <header className="relative z-20 flex items-center justify-between p-4 pt-[max(1rem,env(safe-area-inset-top))]">
        {showRemoteVideo ? (
          <div className="flex min-w-0 items-center gap-3 rounded-full bg-surface py-1.5 pr-4 pl-1.5 shadow-lg">
            <Avatar className="size-9">
              <AvatarImage src={partner.avatarUrl || ""} alt="" />
              <AvatarFallback className="bg-brand-subtle text-xs font-bold text-brand-text">
                {initials}
              </AvatarFallback>
            </Avatar>
            <div className="min-w-0">
              <p className="truncate text-sm leading-tight font-semibold">{partner.displayName}</p>
              <p className="text-xs text-fg-muted tabular-nums">{status}</p>
            </div>
          </div>
        ) : (
          <span />
        )}
        <button
          type="button"
          onClick={() => setSafetyOpen(true)}
          aria-label="Safety options"
          className="flex size-11 cursor-pointer items-center justify-center rounded-full bg-surface text-fg shadow-lg transition-ui outline-none hover:bg-surface-muted focus-visible:ring-2 focus-visible:ring-ring"
        >
          <ShieldAlert className="size-5" />
        </button>
      </header>

      <RemoteAudio stream={remoteStream} />

      <div className="relative z-20 flex justify-center px-4 pb-[max(1.5rem,env(safe-area-inset-bottom))]">
        <CallControls
          isVideo={type === "video" && (hasCamera || !localStream)}
          ready={Boolean(localStream)}
          micMuted={micMuted}
          cameraOff={cameraOff}
          onToggleMic={() => setMicMuted(!session.toggleMicrophone())}
          onToggleCamera={() => setCameraMuted(!session.toggleCamera())}
          onSwitchCamera={() => {
            haptics.medium();
            void session.switchCamera().then((switched) => {
              if (!switched) toast.error("Couldn't switch the camera.");
            });
          }}
          onEnd={() => {
            haptics.medium();
            session.hangUp();
          }}
        />
      </div>

      <CallSafetyDialog
        open={safetyOpen}
        onOpenChange={setSafetyOpen}
        partner={partner}
        callType={type}
        onHangUp={session.hangUp}
      />
    </div>
  );
}
