"use client";

import { useRef } from "react";

// One id per logical submit (AGENTS.md rule 3). A retry after a lost response reuses the id,
// so the server returns the first result instead of writing twice. Reset after success.
// Created lazily on submit, not on render, to avoid a server/client hydration mismatch.
export function useRequestId() {
  const ref = useRef<string | null>(null);
  return {
    get: () => (ref.current ??= crypto.randomUUID()),
    reset: () => {
      ref.current = null;
    },
  };
}
