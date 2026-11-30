"use client";

import { useActionState } from "react";
import { FormMessage } from "@/components/form-message";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { submitHandler } from "@/components/use-idempotent-action";
import { useRequestId } from "@/components/use-request-id";
import { uploadCatalogAction, type UploadState } from "./actions";

export function CatalogUploadForm() {
  const requestId = useRequestId();
  const [state, formAction, pending] = useActionState<UploadState, FormData>(async (prev, formData) => {
    formData.set("requestId", requestId.get());
    const result = await uploadCatalogAction(prev, formData);
    requestId.reset();
    return result;
  }, {});

  return (
    // A rejected file keeps its stored result under the request id, hence a fresh id every time.
    <form onSubmit={submitHandler(formAction)} className="flex flex-col gap-3">
      <Input name="file" type="file" accept=".xlsx" required />
      <FormMessage state={state} />
      {state.errors && (
        <ul className="max-h-64 overflow-auto rounded-lg border p-3 text-sm">
          {state.errors.map((e, i) => (
            <li key={i}>
              {e.line ? `${e.line}. satır: ` : ""}
              {e.message}
            </li>
          ))}
        </ul>
      )}
      <Button type="submit" disabled={pending} className="self-start">
        {pending ? "Kontrol ediliyor…" : "Yükle ve kontrol et"}
      </Button>
    </form>
  );
}
