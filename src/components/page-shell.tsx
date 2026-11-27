import type { ReactNode } from "react";

export function PageShell({ title, actions, children }: { title: string; actions?: ReactNode; children: ReactNode }) {
  return (
    <main className="mx-auto flex w-full max-w-6xl flex-col gap-6 p-4 sm:p-6">
      <div className="flex flex-wrap items-center justify-between gap-2 print:hidden">
        <h1 className="text-xl font-semibold">{title}</h1>
        {actions}
      </div>
      {children}
    </main>
  );
}

export function ComingSoon({ title, when }: { title: string; when: string }) {
  return (
    <PageShell title={title}>
      <div className="rounded-xl border border-dashed p-8 text-center text-muted-foreground">
        Bu ekran yakında geliyor ({when}).
      </div>
    </PageShell>
  );
}
