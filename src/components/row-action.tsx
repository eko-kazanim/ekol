"use client";

import type { FormAction } from "@/components/action-state";
import { Button } from "@/components/ui/button";
import { useIdempotentAction } from "@/components/use-idempotent-action";

type Props = {
  action: FormAction;
  id: string;
  label: string;
  confirm?: string;
  variant?: "outline" | "destructive";
};

export function RowAction({ action, id, label, confirm, variant = "outline" }: Props) {
  const [state, onSubmit, pending] = useIdempotentAction(action);

  return (
    <form
      onSubmit={(event) => {
        if (confirm && !window.confirm(confirm)) return event.preventDefault();
        onSubmit(event);
      }}
      className="inline-flex flex-col items-end gap-1"
    >
      <input type="hidden" name="id" value={id} />
      <Button type="submit" size="sm" variant={variant} disabled={pending}>
        {label}
      </Button>
      {state.error && <span className="text-xs text-destructive">{state.error}</span>}
    </form>
  );
}
