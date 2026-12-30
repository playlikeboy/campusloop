import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { FakeCall, FakePeer, FakeStream, FakeTrack, permissionDenied, stubMedia } from "./fake-peer";

vi.mock("peerjs", async () => ({ default: (await import("./fake-peer")).FakePeer }));

import {
  type CallEndReason,
  CallEngine,
  CallOverError,
  type CallState,
  CONNECT_TIMEOUT_MS,
} from "./call-engine";

const AUDIO = { video: false, audio: true };
const VIDEO = { video: true, audio: true };

let media: ReturnType<typeof stubMedia>;

function setup() {
  const states: CallState[] = [];
  const ends: CallEndReason[] = [];
  const onRemoteStream = vi.fn();
  const onLocalStream = vi.fn();
  const engine = new CallEngine({
    onStateChange: (state) => states.push(state),
    onEnd: (reason) => ends.push(reason),
    onRemoteStream,
    onLocalStream,
  });
  return { engine, states, ends, onRemoteStream, onLocalStream };
}

/** Opens the peer the way the PeerJS server does, and returns it. */
async function openPeer(engine: CallEngine): Promise<FakePeer> {
  const before = FakePeer.instances.length;
  const ready = engine.initPeer();
  await vi.waitFor(() => expect(FakePeer.instances.length).toBe(before + 1));
  FakePeer.last.emit("open", "peer-1");
  await expect(ready).resolves.toBe("peer-1");
  return FakePeer.last;
}

/** A caller whose call is connected. */
async function connectedCaller() {
  const kit = setup();
  const peer = await openPeer(kit.engine);
  await kit.engine.callPeer("peer-2", AUDIO);
  peer.outgoing!.connect();
  return { ...kit, peer, call: peer.outgoing! };
}

beforeEach(() => {
  FakePeer.instances = [];
  media = stubMedia();
  vi.spyOn(console, "warn").mockImplementation(() => {});
  vi.spyOn(console, "error").mockImplementation(() => {});
});

afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

describe("answering", () => {
  it("answers a call that arrives after the person accepted", async () => {
    const { engine, states } = setup();
    const peer = await openPeer(engine);
    await engine.answerIncomingCall(AUDIO);
    expect(states).toEqual(["ACCEPTED"]);

    const call = new FakeCall();
    peer.emit("call", call);
    expect(call.answer).toHaveBeenCalledTimes(1);

    call.connect();
    expect(states).toEqual(["ACCEPTED", "CONNECTING", "CONNECTED"]);
  });

  it("answers a call that arrived before the person accepted, and not earlier", async () => {
    const { engine, states } = setup();
    const peer = await openPeer(engine);
    const call = new FakeCall();
    peer.emit("call", call);
    expect(states).toEqual(["RINGING"]);
    expect(call.answer).not.toHaveBeenCalled();
    expect(media.getUserMedia).not.toHaveBeenCalled();

    await engine.answerIncomingCall(AUDIO);
    expect(call.answer).toHaveBeenCalledTimes(1);
  });

  it("waits for the microphone when the call arrives during the permission prompt", async () => {
    let allow!: (stream: FakeStream) => void;
    media.getUserMedia.mockImplementationOnce(() => new Promise((resolve) => (allow = resolve)));
    const { engine } = setup();
    const accepting = engine.answerIncomingCall(AUDIO);
    const peer = await openPeer(engine);
    const call = new FakeCall();
    peer.emit("call", call);
    expect(call.answer).not.toHaveBeenCalled();

    const stream = new FakeStream([new FakeTrack("audio")]);
    allow(stream);
    await accepting;
    expect(call.answer).toHaveBeenCalledExactlyOnceWith(stream);
  });

  it("asks for the microphone during the tap, before the peer server answers", async () => {
    const { engine } = setup();
    const accepting = engine.answerIncomingCall(AUDIO);
    expect(media.getUserMedia).toHaveBeenCalledTimes(1);
    await accepting;
  });

  it("refuses a second call and keeps the first", async () => {
    const { engine, ends } = setup();
    const peer = await openPeer(engine);
    await engine.answerIncomingCall(AUDIO);
    const first = new FakeCall();
    const second = new FakeCall();
    peer.emit("call", first);
    peer.emit("call", second);
    expect(second.close).toHaveBeenCalled();
    expect(second.answer).not.toHaveBeenCalled();
    first.connect();
    expect(ends).toEqual([]);
  });
});

describe("connecting", () => {
  it("is connected only when the media path is up and there is a stream", async () => {
    const { engine, states, onRemoteStream } = setup();
    const peer = await openPeer(engine);
    await engine.callPeer("peer-2", AUDIO);
    peer.outgoing!.emit("stream", new FakeStream([new FakeTrack("audio")]));
    expect(onRemoteStream).toHaveBeenCalledTimes(1);
    expect(states).toEqual(["CONNECTING"]);
    peer.outgoing!.emit("iceStateChanged", "connected");
    expect(states).toEqual(["CONNECTING", "CONNECTED"]);
  });

  it("times out 30 seconds after accepting when no call arrives", async () => {
    const { engine, ends, states } = setup();
    await openPeer(engine);
    vi.useFakeTimers();
    await engine.answerIncomingCall(AUDIO);
    vi.advanceTimersByTime(CONNECT_TIMEOUT_MS - 1);
    expect(ends).toEqual([]);
    vi.advanceTimersByTime(1);
    expect(ends).toEqual(["TIMED_OUT"]);
    expect(states.at(-1)).toBe("FAILED");
    expect(media.allStopped()).toBe(true);
  });

  it("times out for the caller when the other side never picks up the call", async () => {
    const { engine, ends } = setup();
    await openPeer(engine);
    vi.useFakeTimers();
    await engine.callPeer("peer-2", AUDIO);
    vi.advanceTimersByTime(CONNECT_TIMEOUT_MS);
    expect(ends).toEqual(["TIMED_OUT"]);
  });

  it("does not time out once connected", async () => {
    const { engine, ends } = setup();
    const peer = await openPeer(engine);
    vi.useFakeTimers();
    await engine.callPeer("peer-2", AUDIO);
    peer.outgoing!.connect();
    vi.advanceTimersByTime(CONNECT_TIMEOUT_MS * 2);
    expect(ends).toEqual([]);
  });

  it("shows a short network drop as reconnecting", async () => {
    const { call, states, ends } = await connectedCaller();
    call.emit("iceStateChanged", "disconnected");
    expect(states.at(-1)).toBe("RECONNECTING");
    call.emit("iceStateChanged", "connected");
    expect(states.at(-1)).toBe("CONNECTED");
    expect(ends).toEqual([]);
  });

  it("reconnects to the peer server a few times before giving up", async () => {
    const { engine, ends } = setup();
    const peer = await openPeer(engine);
    vi.useFakeTimers();
    for (let attempt = 1; attempt <= 3; attempt += 1) {
      peer.drop();
      vi.advanceTimersByTime(3000);
      expect(peer.reconnect).toHaveBeenCalledTimes(attempt);
    }
    peer.drop();
    expect(ends).toEqual(["FAILED"]);
  });

  it("fails when the peer server cannot be reached", async () => {
    const { engine, ends } = setup();
    const ready = engine.initPeer();
    await vi.waitFor(() => expect(FakePeer.instances.length).toBe(1));
    FakePeer.last.emit("error", Object.assign(new Error("Lost connection"), { type: "network" }));
    await expect(ready).rejects.toThrow("Lost connection");
    expect(ends).toEqual(["FAILED"]);
  });
});

describe("ending", () => {
  it("stops the microphone and reports once when this person hangs up", async () => {
    const { engine, call, peer, states, ends } = await connectedCaller();
    engine.endCall();
    engine.endCall();
    expect(ends).toEqual(["HUNG_UP"]);
    expect(states.at(-1)).toBe("ENDED");
    expect(call.close).toHaveBeenCalled();
    expect(peer.destroyed).toBe(true);
    expect(media.allStopped()).toBe(true);
  });

  it("stops the microphone and reports once when the other person hangs up", async () => {
    const { call, peer, ends } = await connectedCaller();
    call.close();
    expect(ends).toEqual(["REMOTE_HUNG_UP"]);
    expect(peer.destroyed).toBe(true);
    expect(media.allStopped()).toBe(true);
  });

  it("reports a lost connection once, although PeerJS sends an error and a close", async () => {
    const { call, ends } = await connectedCaller();
    call.emit("error", new Error("Negotiation of connection failed"));
    call.emit("close");
    expect(ends).toEqual(["FAILED"]);
    expect(media.allStopped()).toBe(true);
  });

  it("is silent when destroyed, and still stops the microphone", async () => {
    const { engine, states, ends } = await connectedCaller();
    const before = [...states];
    engine.destroy();
    engine.destroy();
    engine.endCall();
    expect(ends).toEqual([]);
    expect(states).toEqual(before);
    expect(media.allStopped()).toBe(true);
  });

  it("does not start again after it is over", async () => {
    const { engine } = setup();
    engine.endCall();
    await expect(engine.initPeer()).rejects.toBeInstanceOf(CallOverError);
    await expect(engine.answerIncomingCall(AUDIO)).rejects.toBeInstanceOf(CallOverError);
    expect(FakePeer.instances).toHaveLength(0);
  });
});

describe("permission", () => {
  it("falls back to sound when the camera is refused", async () => {
    media.getUserMedia.mockRejectedValueOnce(permissionDenied());
    const { engine, onLocalStream, ends } = setup();
    const peer = await openPeer(engine);
    await engine.answerIncomingCall(VIDEO);
    const call = new FakeCall();
    peer.emit("call", call);

    const sent = call.answer.mock.calls[0][0] as FakeStream;
    expect(sent.getAudioTracks()).toHaveLength(1);
    expect(sent.getVideoTracks()).toHaveLength(0);
    expect(onLocalStream).toHaveBeenCalledWith(sent);
    expect(ends).toEqual([]);
  });

  it("ends the call when the microphone is refused", async () => {
    media.getUserMedia.mockRejectedValue(permissionDenied());
    const { engine, ends } = setup();
    await expect(engine.answerIncomingCall(VIDEO)).rejects.toThrow("Permission denied");
    expect(media.getUserMedia).toHaveBeenCalledTimes(2);
    expect(ends).toEqual(["MEDIA_REFUSED"]);
  });

  it("switches off a microphone that is allowed after the call is over", async () => {
    let allow!: (stream: FakeStream) => void;
    media.getUserMedia.mockImplementationOnce(() => new Promise((resolve) => (allow = resolve)));
    const { engine, onLocalStream } = setup();
    const accepting = engine.answerIncomingCall(AUDIO);
    engine.endCall();
    const track = new FakeTrack("audio");
    allow(new FakeStream([track]));
    await expect(accepting).rejects.toBeInstanceOf(CallOverError);
    expect(track.stop).toHaveBeenCalled();
    expect(onLocalStream).not.toHaveBeenCalled();
  });
});

describe("controls", () => {
  it("mutes and unmutes", async () => {
    const { engine } = await connectedCaller();
    expect(engine.toggleMicrophone()).toBe(false);
    expect(engine.toggleMicrophone()).toBe(true);
  });

  it("keeps a camera that was off switched off after a flip, and stops the old one", async () => {
    const { engine, onLocalStream } = setup();
    const peer = await openPeer(engine);
    await engine.callPeer("peer-2", VIDEO);
    const stream = onLocalStream.mock.calls[0][0] as FakeStream;
    const [front] = stream.getVideoTracks();
    expect(engine.toggleCamera()).toBe(false);

    await expect(engine.switchCamera()).resolves.toBe(true);
    const [back] = stream.getVideoTracks();
    expect(back).not.toBe(front);
    expect(back.enabled).toBe(false);
    expect(front.stop).toHaveBeenCalled();
    expect(peer.outgoing!.replaceTrack).toHaveBeenCalledWith(back);

    engine.endCall();
    expect(back.stop).toHaveBeenCalled();
  });
});
