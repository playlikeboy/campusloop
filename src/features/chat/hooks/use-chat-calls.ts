"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { toast } from "sonner";
import { useSmartInterval } from "@/ui/hooks/use-smart-interval";
import { type CallPartner, CallSession, type CallType } from "@/features/calls/lib/call-session";
import { haptics } from "@/lib/browser/haptics";
import { sounds } from "@/lib/browser/sounds";

export interface IncomingCall {
  callId: string;
  status: string;
  type: CallType;
  caller: CallPartner;
}

/**
 * Rings for incoming calls and starts outgoing ones for a 1:1 chat. The pane
 * that uses it is mounted on every page of the chat section, with or without an
 * open chat, so calls ring on all of them.
 */
export function useChatCalls({
  currentUserId,
  conversationId,
  receiverId,
}: {
  currentUserId: string;
  conversationId: string | null;
  /** Null for groups: calls are 1:1 only. */
  receiverId: string | null;
}) {
  const [session, setSession] = useState<CallSession | null>(null);
  const [incomingCall, setIncomingCall] = useState<IncomingCall | null>(null);
  // Read synchronously, so a double tap cannot open two calls.
  const sessionRef = useRef<CallSession | null>(null);
  // A check already on its way can still report a call that was just answered or declined.
  const handledCallId = useRef<string | null>(null);

  // Leaving the chat section ends the call and turns the microphone off.
  useEffect(() => () => sessionRef.current?.hangUp(), []);

  // Incoming-call check: 8s, backing off to 20s while nothing rings, stopped during
  // a call and on hidden tabs (one check runs as soon as the tab is visible again).
  useSmartInterval(
    async () => {
      const res = await fetch("/api/calls");
      if (!res.ok) return false;
      const data = (await res.json()) as { incomingCall?: IncomingCall | null };
      const call = data?.incomingCall;
      const ringing = call?.status === "CALLING" && call.callId !== handledCallId.current ? call : null;
      setIncomingCall(ringing);
      return Boolean(ringing);
    },
    { baseMs: 8000, maxMs: 20000, enabled: Boolean(currentUserId) && !session }
  );

  const open = useCallback((start: (onEnd: (message: string | null) => void) => CallSession) => {
    if (sessionRef.current) return;
    const next = start((message) => {
      sessionRef.current = null;
      setSession(null);
      sounds.pop();
      if (message) toast.info(message);
    });
    sessionRef.current = next;
    setSession(next);
  }, []);

  // Both run inside the tap, which is when browsers allow the microphone prompt.
  const startCall = useCallback(
    (type: CallType, partner: CallPartner) => {
      if (!conversationId || !receiverId) return;
      haptics.medium();
      open((onEnd) => CallSession.dial({ type, partner, conversationId }, onEnd));
    },
    [conversationId, receiverId, open]
  );

  const acceptIncoming = useCallback(() => {
    if (!incomingCall) return;
    const { callId, type, caller } = incomingCall;
    handledCallId.current = callId;
    setIncomingCall(null);
    open((onEnd) => CallSession.answer({ callId, type, partner: caller }, onEnd));
  }, [incomingCall, open]);

  const declineIncoming = useCallback(async () => {
    if (!incomingCall) return;
    const { callId } = incomingCall;
    handledCallId.current = callId;
    setIncomingCall(null);
    try {
      await fetch(`/api/calls/${callId}`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action: "DECLINE" }),
      });
    } catch {
      // The caller's side times out on its own.
    }
  }, [incomingCall]);

  return { session, incomingCall, startCall, acceptIncoming, declineIncoming };
}
