import type { MediaConnection, Peer } from "peerjs";
import { getIceServers } from "./ice-servers";

export type CallState =
  | "IDLE"
  | "CALLING"
  | "RINGING"
  | "ACCEPTED"
  | "CONNECTING"
  | "CONNECTED"
  | "RECONNECTING"
  | "ENDED"
  | "FAILED";

/** Why a call is over. */
export type CallEndReason = "HUNG_UP" | "REMOTE_HUNG_UP" | "MEDIA_REFUSED" | "TIMED_OUT" | "FAILED";

export interface CallEngineCallbacks {
  onStateChange: (state: CallState) => void;
  onRemoteStream: (stream: MediaStream) => void;
  onLocalStream: (stream: MediaStream) => void;
  /** Runs once, however the call ends. Never runs after `destroy()`. */
  onEnd: (reason: CallEndReason) => void;
}

export interface CallMediaOptions {
  video: boolean;
  audio: boolean;
  facingMode?: "user" | "environment";
}

/** Thrown to callers still waiting when the call is over. The reason went to `onEnd`. */
export class CallOverError extends Error {
  constructor() {
    super("The call is already over");
    this.name = "CallOverError";
  }
}

/** Longest wait between answering (or dialing) and hearing each other. */
export const CONNECT_TIMEOUT_MS = 30_000;
const MAX_RECONNECTS = 3;
/** Waits 1, 2, then 3 seconds, so a short network drop does not end the call. */
const RECONNECT_STEP_MS = 1000;

/**
 * PeerJS errors that end a call which has not connected yet. The others are
 * about the link to the PeerJS server, which reconnects, or are caught by the
 * connect timeout. A call that is connected no longer needs that server.
 */
const FATAL_PEER_ERRORS = new Set([
  "browser-incompatible",
  "invalid-id",
  "invalid-key",
  "peer-unavailable",
  "ssl-unavailable",
  "unavailable-id",
]);

function stopTracks(stream: MediaStream | null) {
  for (const track of stream?.getTracks() ?? []) track.stop();
}

/**
 * CallEngine: Encapsulates PeerJS & WebRTC media lifecycle for CampusLoop.
 * Prevents direct coupling between UI components and raw WebRTC APIs.
 *
 * One engine is one call. It ends once, through `endCall()`, the other person,
 * a failure or `destroy()`, and every ending stops the camera and microphone.
 */
export class CallEngine {
  private peer: Peer | null = null;
  private currentCall: MediaConnection | null = null;
  private localStream: MediaStream | null = null;
  private remoteStream: MediaStream | null = null;
  private mediaRequest: Promise<MediaStream> | null = null;
  private callbacks: CallEngineCallbacks;
  private currentFacingMode: "user" | "environment" = "user";
  private state: CallState = "IDLE";
  /** The person tapped Answer. The call itself may still be on its way. */
  private accepted = false;
  private answered = false;
  private iceConnected = false;
  private over = false;
  private reconnects = 0;
  private connectTimer: ReturnType<typeof setTimeout> | null = null;

  constructor(callbacks: CallEngineCallbacks) {
    this.callbacks = callbacks;
  }

  /** Connects to the PeerJS server and resolves with this browser's peer id. */
  async initPeer(): Promise<string> {
    const PeerClass = (await import("peerjs")).default;
    if (this.over) throw new CallOverError();

    const peer = new PeerClass("", {
      config: { iceServers: getIceServers() },
      debug: process.env.NODE_ENV === "development" ? 1 : 0,
    });
    this.peer = peer;
    peer.on("call", (call) => this.receiveCall(call));
    peer.on("disconnected", () => this.reconnectPeer());

    return new Promise((resolve, reject) => {
      let opened = false;
      peer.on("open", (id) => {
        opened = true;
        resolve(id);
      });
      peer.on("close", () => reject(new CallOverError()));
      peer.on("error", (error) => {
        if (this.over) return;
        console.warn("[CallEngine] PeerJS error:", error.type, error.message);
        reject(error);
        const isFatal = !opened || (!this.iceConnected && FATAL_PEER_ERRORS.has(error.type));
        if (isFatal) this.finish("FAILED");
      });
    });
  }

  /**
   * Opens the microphone, and the camera for a video call. Call it during the
   * tap: some browsers only show the permission prompt then. A refused camera
   * falls back to audio. Asking again returns the same stream.
   */
  requestMedia(options: CallMediaOptions): Promise<MediaStream> {
    this.mediaRequest ??= this.openMedia(options);
    return this.mediaRequest;
  }

  private async openMedia(options: CallMediaOptions): Promise<MediaStream> {
    let stream: MediaStream;
    try {
      stream = await this.captureMedia(options);
    } catch (error) {
      if (this.over) throw new CallOverError();
      console.warn("[CallEngine] No microphone:", error);
      this.finish("MEDIA_REFUSED");
      throw error;
    }
    // Permission can be given after the call is over. Nothing would stop these tracks later.
    if (this.over) {
      stopTracks(stream);
      throw new CallOverError();
    }
    this.localStream = stream;
    this.currentFacingMode = options.facingMode || "user";
    this.callbacks.onLocalStream(stream);
    return stream;
  }

  private async captureMedia(options: CallMediaOptions): Promise<MediaStream> {
    if (options.video) {
      try {
        return await navigator.mediaDevices.getUserMedia({
          audio: true,
          video: { facingMode: options.facingMode || "user" },
        });
      } catch {
        if (this.over) throw new CallOverError();
        console.warn("[CallEngine] Video failed, attempting audio-only fallback...");
      }
    }
    return navigator.mediaDevices.getUserMedia({ audio: true, video: false });
  }

  /** Outgoing call to a destination peer ID. */
  async callPeer(remotePeerId: string, options: CallMediaOptions) {
    const stream = await this.requestMedia(options);
    if (this.over) throw new CallOverError();
    if (!this.peer) throw new Error("Peer not initialized");

    this.setState("CONNECTING");
    this.startConnectTimer();
    // PeerJS returns nothing while its server link is down. The timeout covers that.
    const call = this.peer.call(remotePeerId, stream) as MediaConnection | undefined;
    if (call) this.bindCall(call);
  }

  /**
   * The person tapped Answer. The caller dials only after it sees the answer,
   * so its call usually arrives later: whichever comes last picks up.
   */
  async answerIncomingCall(options: CallMediaOptions) {
    if (this.over) throw new CallOverError();
    this.accepted = true;
    this.setState("ACCEPTED");
    this.startConnectTimer();
    await this.requestMedia(options);
    this.pickUpWhenReady();
  }

  private receiveCall(call: MediaConnection) {
    // One call per engine. A second one is refused so it cannot replace the first.
    if (this.over || this.currentCall) {
      call.close();
      return;
    }
    this.bindCall(call);
    if (!this.accepted) this.setState("RINGING");
    this.pickUpWhenReady();
  }

  private pickUpWhenReady() {
    if (this.over || this.answered || !this.accepted || !this.currentCall || !this.localStream) return;
    this.answered = true;
    this.setState("CONNECTING");
    this.currentCall.answer(this.localStream);
  }

  private bindCall(call: MediaConnection) {
    this.currentCall = call;

    call.on("stream", (stream) => {
      if (this.over) return;
      this.remoteStream = stream;
      this.callbacks.onRemoteStream(stream);
      this.updateConnection();
    });
    call.on("iceStateChanged", (iceState) => {
      if (this.over) return;
      if (iceState === "connected" || iceState === "completed") this.iceConnected = true;
      else if (iceState === "disconnected") this.iceConnected = false;
      this.updateConnection();
    });
    call.on("close", () => this.finish("REMOTE_HUNG_UP"));
    call.on("error", (error) => {
      if (this.over) return;
      console.error("[CallEngine] Media connection error:", error);
      this.finish("FAILED");
    });
  }

  /** Connected means the media path is up and there is something to play. */
  private updateConnection() {
    if (this.iceConnected && this.remoteStream) {
      this.clearConnectTimer();
      this.setState("CONNECTED");
    } else if (this.state === "CONNECTED") {
      this.setState("RECONNECTING");
    }
  }

  /** The PeerJS server link dropped. An open call does not need it; one being set up does. */
  private reconnectPeer() {
    if (this.over || this.iceConnected) return;
    if (this.reconnects >= MAX_RECONNECTS) {
      this.finish("FAILED");
      return;
    }
    this.reconnects += 1;
    setTimeout(() => {
      if (!this.over && this.peer?.disconnected && !this.peer.destroyed) this.peer.reconnect();
    }, this.reconnects * RECONNECT_STEP_MS);
  }

  private startConnectTimer() {
    this.clearConnectTimer();
    this.connectTimer = setTimeout(() => this.finish("TIMED_OUT"), CONNECT_TIMEOUT_MS);
  }

  private clearConnectTimer() {
    if (this.connectTimer) clearTimeout(this.connectTimer);
    this.connectTimer = null;
  }

  private setState(state: CallState) {
    if (this.state === state) return;
    this.state = state;
    this.callbacks.onStateChange(state);
  }

  toggleMicrophone(): boolean {
    if (!this.localStream) return false;
    const audioTrack = this.localStream.getAudioTracks()[0];
    if (audioTrack) {
      audioTrack.enabled = !audioTrack.enabled;
      return audioTrack.enabled;
    }
    return false;
  }

  toggleCamera(): boolean {
    if (!this.localStream) return false;
    const videoTrack = this.localStream.getVideoTracks()[0];
    if (videoTrack) {
      videoTrack.enabled = !videoTrack.enabled;
      return videoTrack.enabled;
    }
    return false;
  }

  async switchCamera(): Promise<boolean> {
    const stream = this.localStream;
    const oldVideoTrack = stream?.getVideoTracks()[0];
    if (!stream || !oldVideoTrack) return false;

    const newFacingMode = this.currentFacingMode === "user" ? "environment" : "user";
    try {
      const newStream = await navigator.mediaDevices.getUserMedia({
        video: { facingMode: newFacingMode },
        audio: false,
      });
      if (this.over) {
        stopTracks(newStream);
        return false;
      }

      const newVideoTrack = newStream.getVideoTracks()[0];
      // A camera that was off stays off after the flip.
      newVideoTrack.enabled = oldVideoTrack.enabled;
      stream.removeTrack(oldVideoTrack);
      oldVideoTrack.stop();
      stream.addTrack(newVideoTrack);
      this.currentFacingMode = newFacingMode;

      // Replace track on the active WebRTC peer connection
      const senders = this.currentCall?.peerConnection?.getSenders() ?? [];
      await senders.find((s) => s.track?.kind === "video")?.replaceTrack(newVideoTrack);

      if (this.over) return false;
      this.callbacks.onLocalStream(stream);
      return true;
    } catch {
      return false;
    }
  }

  /** This person hangs up. */
  endCall() {
    this.finish("HUNG_UP");
  }

  /** Ends the call without telling anyone: the owner is going away. */
  destroy() {
    this.over = true;
    this.release();
  }

  private finish(reason: CallEndReason) {
    if (this.over) return;
    // Set first: closing the connection below reports "close" straight away.
    this.over = true;
    this.release();
    this.setState(reason === "HUNG_UP" || reason === "REMOTE_HUNG_UP" ? "ENDED" : "FAILED");
    this.callbacks.onEnd(reason);
  }

  private release() {
    this.clearConnectTimer();
    stopTracks(this.localStream);
    this.localStream = null;
    this.remoteStream = null;
    const { currentCall, peer } = this;
    this.currentCall = null;
    this.peer = null;
    try {
      currentCall?.close();
      peer?.destroy();
    } catch (error) {
      console.warn("[CallEngine] Closing the connection failed:", error);
    }
  }
}
