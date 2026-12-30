import { EventEmitter } from "node:events";
import { vi } from "vitest";

/**
 * Test stand-ins for PeerJS and the browser's media devices. They copy the
 * PeerJS 1.5 behaviour the engine depends on: "close" is only reported for a
 * connection that was open, and a peer closes its calls when it is destroyed.
 */

export class FakeTrack {
  enabled = true;
  stop = vi.fn();
  constructor(readonly kind: "audio" | "video") {}
}

export class FakeStream {
  constructor(private tracks: FakeTrack[]) {}
  getTracks = () => this.tracks;
  getAudioTracks = () => this.tracks.filter((track) => track.kind === "audio");
  getVideoTracks = () => this.tracks.filter((track) => track.kind === "video");
  addTrack = (track: FakeTrack) => {
    this.tracks = [...this.tracks, track];
  };
  removeTrack = (track: FakeTrack) => {
    this.tracks = this.tracks.filter((other) => other !== track);
  };
}

export class FakeCall extends EventEmitter {
  open = false;
  answer = vi.fn();
  replaceTrack = vi.fn(async () => {});
  peerConnection = { getSenders: () => [{ track: { kind: "video" }, replaceTrack: this.replaceTrack }] };

  close = vi.fn(() => {
    if (!this.open) return;
    this.open = false;
    this.emit("close");
  });

  /** Both sides hear each other. */
  connect(stream: FakeStream = new FakeStream([new FakeTrack("audio")])) {
    this.open = true;
    this.emit("stream", stream);
    this.emit("iceStateChanged", "connected");
  }
}

export class FakePeer extends EventEmitter {
  static instances: FakePeer[] = [];
  static get last(): FakePeer {
    return FakePeer.instances[FakePeer.instances.length - 1];
  }

  disconnected = false;
  destroyed = false;
  outgoing: FakeCall | null = null;

  constructor(
    readonly id: string,
    readonly options: { config: RTCConfiguration }
  ) {
    super();
    FakePeer.instances = [...FakePeer.instances, this];
  }

  call = vi.fn((_remoteId: string, _stream: unknown): FakeCall | undefined => {
    if (this.disconnected) return undefined;
    this.outgoing = new FakeCall();
    return this.outgoing;
  });

  reconnect = vi.fn(() => {
    this.disconnected = false;
  });

  destroy = vi.fn(() => {
    if (this.destroyed) return;
    this.disconnected = true;
    this.emit("disconnected", this.id);
    this.destroyed = true;
    this.outgoing?.close();
    this.emit("close");
  });

  /** The PeerJS server link drops. */
  drop() {
    this.disconnected = true;
    this.emit("disconnected", this.id);
  }
}

/** Replaces `navigator.mediaDevices.getUserMedia`. By default every request is allowed. */
export function stubMedia() {
  const opened: FakeStream[] = [];
  const getUserMedia = vi.fn(async (constraints: MediaStreamConstraints) => {
    const kinds: ("audio" | "video")[] = [];
    if (constraints.audio) kinds.push("audio");
    if (constraints.video) kinds.push("video");
    const stream = new FakeStream(kinds.map((kind) => new FakeTrack(kind)));
    opened.push(stream);
    return stream;
  });
  vi.stubGlobal("navigator", { mediaDevices: { getUserMedia } });
  return {
    getUserMedia,
    /** Every camera and microphone that was opened has been switched off. */
    allStopped: () =>
      opened.flatMap((stream) => stream.getTracks()).every((track) => track.stop.mock.calls.length > 0),
    openedCount: () => opened.length,
  };
}

export function permissionDenied(): Error {
  return Object.assign(new Error("Permission denied"), { name: "NotAllowedError" });
}
