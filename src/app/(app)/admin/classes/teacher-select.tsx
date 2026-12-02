"use client";

import { Button } from "@/components/ui/button";
import { useIdempotentAction } from "@/components/use-idempotent-action";
import { setClassTeacherAction } from "./actions";

type Teacher = { id: string; name: string; email: string };

export function TeacherSelect({ classroomId, current, teachers }: { classroomId: string; current: string | null; teachers: Teacher[] }) {
  const [state, onSubmit, pending] = useIdempotentAction(setClassTeacherAction);

  return (
    <form onSubmit={onSubmit} className="flex flex-wrap items-center gap-2">
      <input type="hidden" name="id" value={classroomId} />
      <select
        name="teacherUserId"
        defaultValue={current ?? ""}
        aria-label="Öğretmen hesabı"
        className="h-11 sm:h-8 min-w-56 rounded-lg border border-input bg-transparent px-2.5 text-sm"
      >
        <option value="">— Bağlı değil —</option>
        {teachers.map((t) => (
          <option key={t.id} value={t.id}>
            {t.name} ({t.email})
          </option>
        ))}
      </select>
      <Button type="submit" size="sm" variant="outline" disabled={pending}>
        Kaydet
      </Button>
      {state.error && <span className="text-xs text-destructive">{state.error}</span>}
      {state.ok && <span className="text-xs text-muted-foreground">{state.message}</span>}
    </form>
  );
}
