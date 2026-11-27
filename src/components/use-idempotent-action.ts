"use client";

import { useActionState } from "react";
import type { ActionState } from "./action-state";
import { useRequestId } from "./use-request-id";

// useActionState wrapper that attaches a request id to every write.
export function useIdempotentAction<S extends ActionState>(action: (prev: S, formData: FormData) => Promise<S>) {
  const requestId = useRequestId();
  return useActionState<S, FormData>(async (prev, formData) => {
    formData.set("requestId", requestId.get());
    const result = await action(prev, formData);
    if (result.ok) requestId.reset();
    return result as Awaited<S>;
  }, {} as Awaited<S>);
}
