import { useRef } from "react";
import { useMutation } from "@tanstack/react-query";
import { newRequestId } from "../../lib/requestId";

export type ChatRequest = { text: string; requestId: string };

/** Keep the key across uncertain responses. The ref also covers two events in one render. */
export function useSupportSend<T>(post: (request: ChatRequest) => Promise<T>, saved: (result: T) => void) {
  const attempt = useRef<ChatRequest | null>(null);
  const busy = useRef(false);
  const mutation = useMutation({
    mutationFn: post,
    onSuccess: (result) => {
      attempt.current = null;
      saved(result);
    },
    onSettled: () => { busy.current = false; },
  });
  const send = (value: string) => {
    const text = value.trim();
    if (!text || busy.current) return;
    busy.current = true;
    if (attempt.current?.text !== text) attempt.current = { text, requestId: newRequestId() };
    mutation.mutate(attempt.current);
  };
  return { send, isPending: mutation.isPending, error: mutation.error };
}
