"use client";

import { useRef } from "react";
import { Button } from "@/components/ui/button";
import { useIdempotentAction } from "@/components/use-idempotent-action";
import { dropItemAction } from "./actions";

// FR-IT-05: dropping needs a reason (lost, damaged, withdrawn).
export function DropButton({ id, code }: { id: string; code: string }) {
  const [state, formAction, pending] = useIdempotentAction(dropItemAction);
  const reason = useRef<HTMLInputElement>(null);

  return (
    <form
      action={formAction}
      onSubmit={(event) => {
        const answer = window.prompt(`${code} neden merkezden çıkarılıyor? (kayıp, hasarlı, çekildi…)`);
        if (!answer?.trim()) return event.preventDefault();
        reason.current!.value = answer;
      }}
      className="inline-flex flex-col items-end gap-1"
    >
      <input type="hidden" name="id" value={id} />
      <input type="hidden" name="reason" ref={reason} />
      <Button type="submit" size="sm" variant="destructive" disabled={pending}>
        Düş
      </Button>
      {state.error && <span className="text-xs text-destructive">{state.error}</span>}
    </form>
  );
}
