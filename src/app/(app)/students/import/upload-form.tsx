"use client";

import { FormMessage } from "@/components/form-message";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { useIdempotentAction } from "@/components/use-idempotent-action";
import { uploadAction } from "./actions";

export function UploadForm() {
  const [state, onSubmit, pending] = useIdempotentAction(uploadAction);

  return (
    <form onSubmit={onSubmit} data-tour="import-upload" className="flex flex-col gap-3">
      <Input
        name="file"
        type="file"
        accept=".xlsx,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet"
        required
      />
      <FormMessage state={state} />
      <Button type="submit" disabled={pending} className="self-start">
        {pending ? "Kontrol ediliyor…" : "Yükle ve kontrol et"}
      </Button>
    </form>
  );
}
