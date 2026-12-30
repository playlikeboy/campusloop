import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { FakeCall, FakePeer, permissionDenied, stubMedia } from "./fake-peer";

vi.mock("peerjs", async () => ({ default: (await import("./fake-peer")).FakePeer }));

import { CONNECT_TIMEOUT_MS } from "./call-engine";
import { CALL_RING_SECONDS } from "@/lib/calls/call-rules";
import { CallSession } from "./call-session";

const partner = { id: "them", displayName: "Asha" };
const POLL_MS = 4000;
const TALKING_POLL_MS = 10_000;

let media: ReturnType<typeof stubMedia>;
/** What GET /api/calls/call-1 answers. */
let serverCall: { status: string; receiverPeerId?: string };
let posts: { url: string; body: Record<string, unknown> }[];
let postReply: () => Response;

const endings = () => posts.filter((post) => post.body.action === "END").map((post) => post.body.reason);

/** Lets the pending promises run without moving the clock. */
const settle = () => vi.advanceTimersByTimeAsync(0);

async function openPeer(): Promise<FakePeer> {
  await vi.waitFor(() => expect(FakePeer.instances).toHaveLength(1));
  FakePeer.last.emit("open", "my-peer");
  await settle();
  return FakePeer.last;
}

function dial(onEnd = vi.fn()) {
  const session = CallSession.dial({ type: "audio", partner, conversationId: "chat-1" }, onEnd);
  return { session, onEnd };
}

function answer(onEnd = vi.fn()) {
  const session = CallSession.answer({ type: "audio", partner, callId: "call-1" }, onEnd);
  return { session, onEnd };
}

beforeEach(() => {
  vi.useFakeTimers();
  FakePeer.instances = [];
  media = stubMedia();
  serverCall = { status: "CALLING" };
  posts = [];
  postReply = () => Response.json({ success: true });
  vi.stubGlobal(
    "fetch",
    vi.fn(async (url: string, init?: RequestInit) => {
      if (init?.method !== "POST") return Response.json({ call: serverCall });
      posts.push({ url, body: JSON.parse(String(init.body)) });
      return url === "/api/calls" ? Response.json({ call: { id: "call-1" } }) : postReply();
    })
  );
  vi.spyOn(console, "warn").mockImplementation(() => {});
});

afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

describe("calling someone", () => {
  it("rings, dials once after the answer and connects", async () => {
    const { session, onEnd } = dial();
    const peer = await openPeer();
    expect(posts).toEqual([
      {
        url: "/api/calls",
        body: { receiverId: "them", conversationId: "chat-1", type: "audio", context: "chat" },
      },
    ]);
    expect(session.getView().state).toBe("CALLING");
    expect(peer.call).not.toHaveBeenCalled();

    serverCall = { status: "ACCEPTED", receiverPeerId: "their-peer" };
    await vi.advanceTimersByTimeAsync(POLL_MS * 2);
    expect(peer.call).toHaveBeenCalledTimes(1);
    expect(peer.call.mock.calls[0][0]).toBe("their-peer");

    peer.outgoing!.connect();
    expect(session.getView()).toMatchObject({ state: "CONNECTED", connectedAt: Date.now() });
    expect(session.getView().remoteStream).not.toBeNull();
    expect(onEnd).not.toHaveBeenCalled();
  });

  it("does not ring anyone when the microphone is refused", async () => {
    media.getUserMedia.mockRejectedValue(permissionDenied());
    const { onEnd } = dial();
    await settle();
    expect(posts).toEqual([]);
    expect(onEnd).toHaveBeenCalledExactlyOnceWith("Allow the microphone in your browser, then try again.");
  });

  it("gives up after the ring time and marks the call missed", async () => {
    const { onEnd } = dial();
    await openPeer();
    await vi.advanceTimersByTimeAsync(CALL_RING_SECONDS * 1000);
    expect(onEnd).toHaveBeenCalledExactlyOnceWith("Asha didn't pick up.");
    expect(endings()).toEqual(["MISSED"]);
    expect(media.allStopped()).toBe(true);
  });

  it("stops when the other person declines, without reporting it again", async () => {
    const { onEnd } = dial();
    await openPeer();
    serverCall = { status: "DECLINED" };
    await vi.advanceTimersByTimeAsync(POLL_MS);
    expect(onEnd).toHaveBeenCalledExactlyOnceWith("Asha didn't pick up.");
    expect(endings()).toEqual([]);
    expect(media.allStopped()).toBe(true);
  });

  it("notices someone who answers and gives up before the call connects", async () => {
    const { onEnd } = dial();
    await openPeer();
    serverCall = { status: "ACCEPTED", receiverPeerId: "their-peer" };
    await vi.advanceTimersByTimeAsync(POLL_MS);
    serverCall = { status: "ENDED" };
    await vi.advanceTimersByTimeAsync(POLL_MS);
    expect(onEnd).toHaveBeenCalledExactlyOnceWith("Call ended");
  });

  it("says why when the answer never becomes a connection", async () => {
    const { onEnd } = dial();
    await openPeer();
    serverCall = { status: "ACCEPTED", receiverPeerId: "their-peer" };
    await vi.advanceTimersByTimeAsync(POLL_MS + CONNECT_TIMEOUT_MS);
    expect(onEnd).toHaveBeenCalledExactlyOnceWith("The call didn't connect. Try again in a moment.");
    expect(endings()).toEqual(["NETWORK_FAILED"]);
  });

  it("stops the ringing when the caller hangs up while the call is being created", async () => {
    let created!: (res: Response) => void;
    vi.mocked(fetch).mockImplementationOnce(() => new Promise((resolve) => (created = resolve)));
    const { session, onEnd } = dial();
    await vi.waitFor(() => expect(created).toBeDefined());
    session.hangUp();
    created(Response.json({ call: { id: "call-1" } }));
    await settle();
    expect(endings()).toEqual(["USER_HUNG_UP"]);
    expect(onEnd).toHaveBeenCalledExactlyOnceWith(null);
  });

  it("shows the server's reason when the call is refused", async () => {
    vi.mocked(fetch).mockResolvedValueOnce(Response.json({ error: "Not allowed." }, { status: 403 }));
    const { onEnd } = dial();
    await settle();
    expect(onEnd).toHaveBeenCalledExactlyOnceWith("Not allowed.");
    expect(media.allStopped()).toBe(true);
  });
});

describe("answering", () => {
  it("tells the server where to call, then connects when the call arrives", async () => {
    const { session, onEnd } = answer();
    expect(media.getUserMedia).toHaveBeenCalledTimes(1);
    const peer = await openPeer();
    expect(posts).toEqual([
      { url: "/api/calls/call-1", body: { action: "ACCEPT", receiverPeerId: "my-peer" } },
    ]);

    const call = new FakeCall();
    peer.emit("call", call);
    call.connect();
    expect(session.getView().state).toBe("CONNECTED");
    expect(onEnd).not.toHaveBeenCalled();
  });

  it("closes when the caller has already hung up", async () => {
    postReply = () => Response.json({ error: "This call has already ended." }, { status: 409 });
    const { onEnd } = answer();
    await openPeer();
    expect(onEnd).toHaveBeenCalledExactlyOnceWith("This call has already ended.");
    expect(endings()).toEqual([]);
    expect(media.allStopped()).toBe(true);
  });

  it("closes when the caller gives up before the call connects", async () => {
    const { onEnd } = answer();
    await openPeer();
    serverCall = { status: "ENDED" };
    await vi.advanceTimersByTimeAsync(POLL_MS);
    expect(onEnd).toHaveBeenCalledExactlyOnceWith("Call ended");
  });

  it("ends the call for both when the microphone is refused", async () => {
    media.getUserMedia.mockRejectedValue(permissionDenied());
    const { onEnd } = answer();
    await settle();
    expect(onEnd).toHaveBeenCalledExactlyOnceWith("Allow the microphone in your browser, then try again.");
    expect(endings()).toEqual(["MEDIA_REFUSED"]);
  });
});

describe("hanging up", () => {
  async function connected() {
    const kit = answer();
    const peer = await openPeer();
    const call = new FakeCall();
    peer.emit("call", call);
    call.connect();
    return { ...kit, call };
  }

  it("reports this person's hang-up once and says nothing", async () => {
    const { session, onEnd } = await connected();
    session.hangUp();
    session.hangUp();
    expect(onEnd).toHaveBeenCalledExactlyOnceWith(null);
    expect(endings()).toEqual(["USER_HUNG_UP"]);
    expect(media.allStopped()).toBe(true);
  });

  it("closes when the other person hangs up", async () => {
    const { call, onEnd } = await connected();
    call.close();
    expect(onEnd).toHaveBeenCalledExactlyOnceWith("Call ended");
    expect(media.allStopped()).toBe(true);
  });

  it("closes when the server says the call is over, before WebRTC notices", async () => {
    const { onEnd } = await connected();
    serverCall = { status: "ENDED" };
    await vi.advanceTimersByTimeAsync(TALKING_POLL_MS);
    expect(onEnd).toHaveBeenCalledExactlyOnceWith("Call ended");
    expect(endings()).toEqual([]);
    expect(media.allStopped()).toBe(true);
  });

  it("keeps a call going while the server cannot be reached", async () => {
    const { onEnd } = await connected();
    vi.mocked(fetch).mockRejectedValue(new Error("offline"));
    await vi.advanceTimersByTimeAsync(TALKING_POLL_MS * 3);
    expect(onEnd).not.toHaveBeenCalled();
  });

  it("tells its listeners about every change", async () => {
    const { session } = await connected();
    const listener = vi.fn();
    const stop = session.subscribe(listener);
    session.hangUp();
    expect(listener).toHaveBeenCalled();
    stop();
  });
});
