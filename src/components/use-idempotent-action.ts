"use client";

import { startTransition, useActionState, useRef, type FormEvent } from "react";
import type { ActionState } from "./action-state";
import { useRequestId } from "./use-request-id";

/**
 * Submits through onSubmit instead of the form's `action` prop. React 19 resets a form after an
 * `action` submission even when the server answered with an error, which would wipe what staff
 * typed (e.g. a whole item entry after a quota error). Here nothing is cleared on error.
 */
export function submitHandler(dispatch: (formData: FormData) => void) {
  return (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const submitter = (event.nativeEvent as SubmitEvent).submitter;
    const formData = new FormData(event.currentTarget, submitter);
    startTransition(() => dispatch(formData));
  };
}

/**
 * Action state for a write form that sends a one-time request id (AGENTS.md rule 3).
 * Returns [state, onSubmit, pending, dispatch]; pass `resetOnSuccess` to clear the form after a
 * successful write (for "add another" forms).
 */
export function useIdempotentAction<S extends ActionState>(
  action: (prev: S, formData: FormData) => Promise<S>,
  { resetOnSuccess = false } = {},
) {
  const requestId = useRequestId();
  const form = useRef<HTMLFormElement | null>(null);
  const [state, dispatch, pending] = useActionState<S, FormData>(async (prev, formData) => {
    formData.set("requestId", requestId.get());
    const result = await action(prev, formData);
    if (result.ok) {
      requestId.reset();
      if (resetOnSuccess) form.current?.reset();
    }
    return result as Awaited<S>;
  }, {} as Awaited<S>);

  const submit = submitHandler(dispatch);
  const onSubmit = (event: FormEvent<HTMLFormElement>) => {
    form.current = event.currentTarget;
    submit(event);
  };
  return [state, onSubmit, pending, dispatch] as const;
}
