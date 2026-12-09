import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, test } from "vitest";
import { db } from "@/lib/db";
import { NAV_ITEMS } from "@/app/(app)/nav-items";
import { insertActor } from "@/test/db";
import { markTourSeen, seenTours } from "./service";
import { TOUR_KEYS, TOURS, tourFor } from "./tours";

function sourceFiles(dir: string): string[] {
  return readdirSync(dir, { withFileTypes: true }).flatMap((e) =>
    e.isDirectory() ? sourceFiles(join(dir, e.name)) : e.name.endsWith(".tsx") ? [join(dir, e.name)] : [],
  );
}

describe("guided tours", () => {
  test("a finished tour is remembered per user and marking it twice is harmless", async () => {
    const me = await insertActor(db, "PARENT");
    const other = await insertActor(db, "TEACHER");
    await markTourSeen(db, me, "home");
    await markTourSeen(db, me, "home");
    expect(await seenTours(db, me)).toEqual(["home"]);
    expect(await seenTours(db, other)).toEqual([]);
  });

  test("every screen path maps to its own tour", () => {
    expect(tourFor("/")).toBe("home");
    expect(tourFor("/items")).toBe("items");
    expect(tourFor("/items/intake")).toBe("intake");
    expect(tourFor("/items/01a24ba6-afa5-73de-8e37-f8221c45fd6e")).toBe("item");
    expect(tourFor("/items/corrections")).toBeNull();
  });

  // A renamed or removed marker would silently drop a step, so check them against the code.
  test("every step target is marked in the UI", () => {
    const code = sourceFiles(join(process.cwd(), "src")).map((f) => readFileSync(f, "utf8")).join("\n");
    const marked = new Set([...code.matchAll(/data-tour="([^"]+)"/g)].map((m) => m[1]));
    // Home tiles and admin sections are marked from lists.
    for (const item of NAV_ITEMS) marked.add(`tile-${item.href}`);
    for (const m of code.matchAll(/\{ href: "([^"]+)", title:/g)) marked.add(`admin-${m[1]}`);

    const targets = TOUR_KEYS.flatMap((k) => TOURS[k].steps.flatMap((s) => [s.target ?? []].flat()));
    expect(targets.filter((t) => !marked.has(t))).toEqual([]);
  });
});
