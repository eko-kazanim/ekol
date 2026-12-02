"use client";

import { Camera } from "lucide-react";
import { startTransition, useRef } from "react";
import { shrinkPhoto } from "@/components/shrink-photo";
import { useIdempotentAction } from "@/components/use-idempotent-action";
import { setPhotoAction } from "./intake/actions";

// Picking a file submits right away; there is nothing else to fill in.
export function PhotoButton({ id, hasPhoto }: { id: string; hasPhoto: boolean }) {
  const [state, , pending, dispatch] = useIdempotentAction(setPhotoAction);
  const input = useRef<HTMLInputElement>(null);

  return (
    <span className="inline-flex flex-col items-end gap-1">
      <span className="inline-flex items-center gap-2 text-sm">
        {hasPhoto && (
          <a href={`/items/${id}/photo`} target="_blank" rel="noreferrer" className="underline">
            Fotoğraf
          </a>
        )}
        <button
          type="button"
          onClick={() => input.current?.click()}
          disabled={pending}
          className="rounded-md p-2.5 hover:bg-muted sm:p-1"
          aria-label={hasPhoto ? "Fotoğrafı değiştir" : "Fotoğraf ekle"}
          title={hasPhoto ? "Fotoğrafı değiştir" : "Fotoğraf ekle"}
        >
          <Camera className="size-4" />
        </button>
      </span>
      <input
        ref={input}
        type="file"
        accept="image/*"
        capture="environment"
        hidden
        onChange={async (event) => {
          const file = event.target.files?.[0];
          event.target.value = "";
          if (!file) return;
          const formData = new FormData();
          formData.set("id", id);
          formData.set("photo", await shrinkPhoto(file));
          startTransition(() => dispatch(formData));
        }}
      />
      {state.error && <span className="text-xs text-destructive">{state.error}</span>}
    </span>
  );
}
