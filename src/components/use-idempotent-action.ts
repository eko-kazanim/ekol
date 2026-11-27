"use client";

import { useActionState } from "react";
import type { ActionState, FormAction } from "./action-state";
import { useRequestId } from "./use-request-id";

// useActionState wrapper that attaches a request id to every write.
export function useIdempotentAction(action: FormAction) {
  const requestId = useRequestId();
  return useActionState<ActionState, FormData>(async (prev, formData) => {
    formData.set("requestId", requestId.get());
    const result = await action(prev, formData);
    if (result.ok) requestId.reset();
    return result;
  }, {});
}
