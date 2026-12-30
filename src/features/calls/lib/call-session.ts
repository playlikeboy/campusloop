import { createSmartInterval, type SmartIntervalController } from "@/ui/hooks/use-smart-interval";
import { type CallEndReason, CallEngine, type CallMediaOptions, type CallState } from "./call-engine";
import { CALL_RING_SECONDS, isFinishedCall } from "@/lib/calls/call-rules";

export type CallType = "audio" | "video";

export interface CallPartner {
  id: string;
  displayName: string;
  avatarUrl?: string | null;
  username?: string;
}

/** What the call screen shows. A new object on every change. */
export interface CallView {
  state: CallState;
  /** When both sides first heard each other, for the timer. */
  connectedAt: number | null;
  localStream: MediaStream | null;
  remoteStream: MediaStream | null;
}

type OnEnd = (message: string | null) => void;

/** How often the server is asked about the call, pausing on hidden tabs. */
const WHILE_CONNECTING = { baseMs: 2000, maxMs: 4000 };
/** WebRTC can take half a minute to notice that the other tab was closed. */
const WHILE_TALKING = { baseMs: 10_000, maxMs: 10_000 };

const ENGINE_MESSAGES: Record<Exclude<CallEndReason, "HUNG_UP">, string> = {
  REMOTE_HUNG_UP: "Call ended",
  MEDIA_REFUSED: "Allow the microphone in your browser, then try again.",
  TIMED_OUT: "The call didn't connect. Try again in a moment.",
  FAILED: "The call was cut off. Check your connection and try again.",
};

/** Stored in `ended_reason`. */
const ENDED_REASONS: Partial<Record<CallEndReason, string>> = {
  HUNG_UP: "USER_HUNG_UP",
  MEDIA_REFUSED: "MEDIA_REFUSED",
  TIMED_OUT: "NETWORK_FAILED",
  FAILED: "NETWORK_FAILED",
};

async function requestError(res: Response, fallback: string): Promise<Error> {
  const body = (await res.json().catch(() => ({}))) as { error?: string };
  return new Error(body.error || fallback);
}

function postAction(callId: string, body: Record<string, string>): Promise<Response> {
  return fetch(`/api/calls/${callId}`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body),
    // Lets the request finish while the tab closes.
    keepalive: true,
  });
}

/**
 * One call from tap to hang-up: the server side (ringing, answering, ending)
 * around a CallEngine (microphone, camera, WebRTC). It lives outside React, so
 * the microphone opens during the tap and re-renders cannot restart a call.
 */
export class CallSession {
  readonly type: CallType;
  readonly partner: CallPartner;
  private readonly engine: CallEngine;
  private readonly media: CallMediaOptions;
  private readonly onEnd: OnEnd;
  private callId: string | null;
  private view: CallView = { state: "IDLE", connectedAt: null, localStream: null, remoteStream: null };
  private listeners = new Set<() => void>();
  private poll: SmartIntervalController | null = null;
  private ringTimer: ReturnType<typeof setTimeout> | null = null;
  /** Someone picked up: the other person after a dial, this person after an answer. */
  private answered = false;
  private over = false;

  private constructor(type: CallType, partner: CallPartner, callId: string | null, onEnd: OnEnd) {
    this.type = type;
    this.partner = partner;
    this.callId = callId;
    this.onEnd = onEnd;
    this.media = { video: type === "video", audio: true };
    this.engine = new CallEngine({
      onStateChange: (state) => {
        // The engine's last state is followed by onEnd, which closes the screen.
        const isFirstConnect = state === "CONNECTED" && this.view.connectedAt === null;
        if (isFirstConnect) this.startChecking(WHILE_TALKING);
        this.update(isFirstConnect ? { state, connectedAt: Date.now() } : { state });
      },
      onLocalStream: (localStream) => this.update({ localStream }),
      onRemoteStream: (remoteStream) => this.update({ remoteStream }),
      onEnd: (reason) => this.finish(this.engineMessage(reason), ENDED_REASONS[reason] ?? null),
    });
    if (typeof window !== "undefined") window.addEventListener("pagehide", this.hangUp);
  }

  /** Call someone. Run this inside the tap handler. */
  static dial(input: { type: CallType; partner: CallPartner; conversationId: string }, onEnd: OnEnd) {
    const session = new CallSession(input.type, input.partner, null, onEnd);
    void session.runOutgoing(input.conversationId);
    return session;
  }

  /** Answer a ringing call. Run this inside the tap handler. */
  static answer(input: { type: CallType; partner: CallPartner; callId: string }, onEnd: OnEnd) {
    const session = new CallSession(input.type, input.partner, input.callId, onEnd);
    void session.runIncoming(input.callId);
    return session;
  }

  subscribe = (listener: () => void) => {
    this.listeners.add(listener);
    return () => {
      this.listeners.delete(listener);
    };
  };

  getView = (): CallView => this.view;

  /** This person ends the call, leaves the chat section or closes the tab. */
  hangUp = () => {
    this.engine.endCall();
  };

  toggleMicrophone = () => this.engine.toggleMicrophone();
  toggleCamera = () => this.engine.toggleCamera();
  switchCamera = () => this.engine.switchCamera();

  private async runOutgoing(conversationId: string) {
    const peerReady = this.engine.initPeer();
    peerReady.catch(() => {}); // The engine reports its own failures through onEnd.
    try {
      // Nobody's phone rings until this person's microphone works.
      await this.engine.requestMedia(this.media);
    } catch {
      return;
    }

    try {
      const callId = await this.createCall(conversationId);
      if (this.over) {
        // Hung up while the request was on its way: stop the ringing.
        await postAction(callId, { action: "END", reason: "USER_HUNG_UP" });
        return;
      }
      this.callId = callId;
      this.update({ state: "CALLING" });
      this.ringTimer = setTimeout(
        () => this.finish(`${this.partner.displayName} didn't pick up.`, "MISSED"),
        CALL_RING_SECONDS * 1000
      );
    } catch (error) {
      this.finish(
        error instanceof Error ? error.message : "Couldn't start the call. Try again in a moment.",
        null
      );
      return;
    }

    await peerReady.catch(() => {});
    if (!this.over) this.startChecking(WHILE_CONNECTING);
  }

  private async createCall(conversationId: string): Promise<string> {
    const fallback = "Couldn't start the call. Try again in a moment.";
    const res = await fetch("/api/calls", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ receiverId: this.partner.id, conversationId, type: this.type, context: "chat" }),
    }).catch(() => {
      throw new Error("Couldn't start the call. Check your connection and try again.");
    });
    if (!res.ok) throw await requestError(res, fallback);
    const { call } = (await res.json()) as { call?: { id: string } };
    if (!call) throw new Error(fallback);
    return call.id;
  }

  /**
   * Runs from the ringing to the end of the call on both sides, because WebRTC
   * does not report someone who gives up before the connection is open, and is
   * slow to report someone who closes the tab later.
   */
  private startChecking(pace: { baseMs: number; maxMs: number }) {
    this.stopChecking();
    this.poll = createSmartInterval(() => this.checkCall(), pace);
    this.poll.start();
  }

  private async checkCall(): Promise<boolean> {
    const res = await fetch(`/api/calls/${this.callId}`);
    if (this.over || !res.ok) return false;
    const { call } = (await res.json()) as { call?: { status: string; receiverPeerId?: string | null } };
    if (this.over || !call) return false;

    if (isFinishedCall(call.status)) {
      this.finish(
        this.answered ? ENGINE_MESSAGES.REMOTE_HUNG_UP : `${this.partner.displayName} didn't pick up.`,
        null
      );
      return true;
    }
    if (!this.answered && call.status === "ACCEPTED" && call.receiverPeerId) {
      this.answered = true;
      this.stopRinging();
      this.engine.callPeer(call.receiverPeerId, this.media).catch(() => {
        this.finish(ENGINE_MESSAGES.FAILED, "NETWORK_FAILED");
      });
      return true;
    }
    return false;
  }

  private async runIncoming(callId: string) {
    // Opens the microphone now and starts the time limit. A refusal comes back through onEnd.
    this.engine.answerIncomingCall(this.media).catch(() => {});
    let receiverPeerId: string;
    try {
      receiverPeerId = await this.engine.initPeer();
    } catch {
      return;
    }
    if (this.over) return;
    try {
      const res = await postAction(callId, { action: "ACCEPT", receiverPeerId });
      if (!res.ok) {
        const error = await requestError(res, "Couldn't answer the call. Try again in a moment.");
        this.finish(error.message, null);
        return;
      }
      this.answered = true;
      if (!this.over && this.view.connectedAt === null) this.startChecking(WHILE_CONNECTING);
    } catch {
      this.finish("Couldn't answer the call. Check your connection and try again.", "NETWORK_FAILED");
    }
  }

  private engineMessage(reason: CallEndReason): string | null {
    return reason === "HUNG_UP" ? null : ENGINE_MESSAGES[reason];
  }

  private update(patch: Partial<CallView>) {
    this.view = { ...this.view, ...patch };
    for (const listener of this.listeners) listener();
  }

  private stopRinging() {
    if (this.ringTimer) clearTimeout(this.ringTimer);
    this.ringTimer = null;
  }

  private stopChecking() {
    this.poll?.stop();
    this.poll = null;
  }

  /** The only way out. `endedReason` tells the server; null when it already knows. */
  private finish(message: string | null, endedReason: string | null) {
    if (this.over) return;
    this.over = true;
    this.stopRinging();
    this.stopChecking();
    if (typeof window !== "undefined") window.removeEventListener("pagehide", this.hangUp);
    this.engine.destroy();
    if (this.callId && endedReason) {
      postAction(this.callId, { action: "END", reason: endedReason }).catch((error) => {
        // The call is over here. The other side sees the connection close or stops ringing on its own.
        console.warn("[calls] Could not report the end of the call:", error);
      });
    }
    this.onEnd(message);
  }
}
