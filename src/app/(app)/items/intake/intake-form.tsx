"use client";

import { useRef, useState, useTransition } from "react";
import { FormMessage } from "@/components/form-message";
import { ScanButton } from "@/components/scanner/scan-button";
import { shrinkPhoto } from "@/components/shrink-photo";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { useIdempotentAction } from "@/components/use-idempotent-action";
import { isbnFromEan } from "@/lib/isbn";
import type { ProductCategory } from "@/modules/catalog/schema";
import { registerItemAction, searchReferencesAction, type ReferenceMatch } from "./actions";

const CATEGORIES: { value: ProductCategory; label: string }[] = [
  { value: "book", label: "Kitap" },
  { value: "toy", label: "Oyuncak" },
  { value: "clothing", label: "Kıyafet" },
];

type Field = { name: string; label: string; options?: [string, string][] };
const UNKNOWN: [string, string] = ["unknown", "Bilinmiyor"];

// FA §5.3 fixed fields per category.
const FIELDS: Record<ProductCategory, Field[]> = {
  book: [
    { name: "title", label: "Kitap adı" },
    { name: "author", label: "Yazar" },
    { name: "publisher", label: "Yayınevi" },
    { name: "isbn", label: "ISBN" },
  ],
  toy: [
    { name: "material", label: "Ana malzeme" },
    { name: "electronic", label: "Pilli / elektronik", options: [UNKNOWN, ["yes", "Evet"], ["no", "Hayır"]] },
    {
      name: "size_group",
      label: "Boyut",
      options: [UNKNOWN, ["small", "Küçük"], ["medium", "Orta"], ["large", "Büyük"]],
    },
  ],
  clothing: [
    { name: "clothing_type", label: "Kıyafet türü" },
    { name: "size", label: "Beden" },
    { name: "material", label: "Ana malzeme" },
  ],
};

const selectClass = "h-11 sm:h-8 rounded-lg border border-input bg-transparent px-2.5 text-sm";

export function IntakeForm({ studentId }: { studentId: string }) {
  // Remount after each save: the student stays, the item fields clear (FR-IT-02).
  const [round, setRound] = useState(0);
  const [last, setLast] = useState<{ itemId: string; code: string } | null>(null);

  return (
    <div className="flex flex-col gap-4">
      {last && (
        <div className="flex flex-wrap items-center gap-3 rounded-lg border border-green-600/40 bg-green-600/5 p-3 text-sm">
          <span>
            <strong className="font-mono">{last.code}</strong> kaydedildi.
          </span>
          <a href={`/items/labels/pdf?ids=${last.itemId}`} target="_blank" rel="noreferrer" className="underline">
            Etiketi aç ve yazdır
          </a>
        </div>
      )}
      <ItemFields
        key={round}
        studentId={studentId}
        onSaved={(item) => {
          // FR-LB-04: the label link is shown right away. Not opened automatically: a window opened
          // after an await is blocked as a popup.
          setLast(item);
          setRound((r) => r + 1);
        }}
      />
    </div>
  );
}

function ItemFields({ studentId, onSaved }: { studentId: string; onSaved: (item: { itemId: string; code: string }) => void }) {
  const [category, setCategory] = useState<ProductCategory>("book");
  const [query, setQuery] = useState("");
  const [matches, setMatches] = useState<ReferenceMatch[] | null>(null);
  const [searchError, setSearchError] = useState<string | null>(null);
  const [selected, setSelected] = useState<ReferenceMatch | null>(null);
  const [editEco, setEditEco] = useState(false);
  const [searching, startSearch] = useTransition();
  const form = useRef<HTMLFormElement>(null);

  const [state, onSubmit, pending] = useIdempotentAction(async (prev, formData) => {
    const photo = formData.get("photo");
    if (photo instanceof File && photo.size > 0) formData.set("photo", await shrinkPhoto(photo));
    const result = await registerItemAction(prev, formData);
    if (result.ok && result.itemId && result.code) onSaved({ itemId: result.itemId, code: result.code });
    return result;
  });

  function search(q = query) {
    startSearch(async () => {
      const result = await searchReferencesAction(category, q);
      setSearchError(result.error ?? null);
      setMatches(result.matches);
      setSelected(null);
    });
  }

  // A scanned book barcode fills the ISBN field and runs the reference search (FR-EC-03).
  function onBookBarcode(text: string) {
    const isbn = isbnFromEan(text);
    if (!isbn) return setSearchError("Okutulan barkod bir kitap ISBN'i değil.");
    const field = form.current?.elements.namedItem("attr_isbn");
    if (field instanceof HTMLInputElement) field.value = isbn;
    setQuery(isbn);
    search(isbn);
  }

  const hasRange = selected?.bringMin != null;

  return (
    <form ref={form} onSubmit={onSubmit} className="flex flex-col gap-5">
      <input type="hidden" name="studentId" value={studentId} />
      <input type="hidden" name="category" value={category} />
      {selected && <input type="hidden" name="referenceId" value={selected.id} />}

      <fieldset className="flex flex-wrap gap-2">
        <legend className="mb-2 text-sm font-medium">1. Kategori</legend>
        {CATEGORIES.map((c) => (
          <Button
            key={c.value}
            type="button"
            variant={category === c.value ? "default" : "outline"}
            onClick={() => {
              setCategory(c.value);
              setMatches(null);
              setSelected(null);
            }}
          >
            {c.label}
          </Button>
        ))}
      </fieldset>

      {/* For books the barcode is the fastest start: it fills the ISBN and finds the reference. */}
      {category === "book" && (
        <ScanButton formats={["ean_13"]} onDetect={onBookBarcode} label="Kitap barkodunu okut" title="Arka kapaktaki barkodu gösterin" />
      )}

      <div className="grid gap-3 sm:grid-cols-2">
        <div className="flex flex-col gap-2 sm:col-span-2">
          <Label htmlFor="name">2. Ürün adı</Label>
          <Input id="name" name="name" required placeholder="Etikette görünecek ad" />
        </div>
        {FIELDS[category].map((f) => (
          <div key={f.name} className="flex flex-col gap-2">
            <Label htmlFor={`attr_${f.name}`}>{f.label}</Label>
            {f.options ? (
              <select id={`attr_${f.name}`} name={`attr_${f.name}`} className={selectClass} defaultValue="unknown">
                {f.options.map(([v, l]) => (
                  <option key={v} value={v}>
                    {l}
                  </option>
                ))}
              </select>
            ) : (
              <Input id={`attr_${f.name}`} name={`attr_${f.name}`} placeholder="Bilinmiyorsa boş bırakın" />
            )}
          </div>
        ))}
      </div>

      <div className="flex flex-col gap-2">
        <Label htmlFor="refQuery">3. Çevresel referans</Label>
        <div className="flex gap-2">
          <Input
            id="refQuery"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === "Enter") {
                e.preventDefault();
                search();
              }
            }}
            placeholder={category === "book" ? "ISBN veya kitap adı" : "Ürün tipi, örn. tişört"}
          />
          <Button type="button" variant="outline" onClick={() => search()} disabled={searching}>
            Ara
          </Button>
        </div>
        {searchError && <p className="text-sm text-destructive">{searchError}</p>}
        {matches && (
          <div className="flex flex-col gap-1">
            {matches.map((m) => (
              <label
                key={m.id}
                className="flex cursor-pointer items-center gap-3 rounded-lg border p-2 text-sm has-checked:border-foreground"
              >
                <input type="radio" name="_ref" checked={selected?.id === m.id} onChange={() => setSelected(m)} />
                <span className="flex-1">{m.name}</span>
                <span className="text-xs text-muted-foreground">
                  {m.bringMin == null ? "puan aralığı tanımsız" : `getirme ${m.bringMin}–${m.bringMax} · alma ${m.takeMin}–${m.takeMax}`}
                </span>
              </label>
            ))}
          </div>
        )}
      </div>

      {selected && (
        <div className="grid gap-3 rounded-lg border p-3 sm:grid-cols-2">
          <div className="text-sm sm:col-span-2">
            <span className="font-medium">Çevresel değer:</span> CO₂e {selected.co2Kg} kg · Su {selected.waterLiter} L · Enerji{" "}
            {selected.energyKwh} kWh · Atık {selected.wasteKg} kg
            <label className="ml-3 inline-flex items-center gap-1 text-xs">
              <input type="checkbox" name="ecoEdited" checked={editEco} onChange={(e) => setEditEco(e.target.checked)} />
              Bu ürün için düzelt
            </label>
          </div>
          {editEco &&
            (
              [
                ["co2Kg", "CO₂e kg", selected.co2Kg],
                ["waterLiter", "Su L", selected.waterLiter],
                ["energyKwh", "Enerji kWh", selected.energyKwh],
                ["wasteKg", "Atık kg", selected.wasteKg],
              ] as const
            ).map(([name, label, value]) => (
              <div key={name} className="flex flex-col gap-1">
                <Label htmlFor={name}>{label}</Label>
                <Input id={name} name={name} defaultValue={value} inputMode="decimal" required />
              </div>
            ))}
          {hasRange ? (
            <>
              <div className="flex flex-col gap-1">
                <Label htmlFor="bringPoints">
                  4. Getirme puanı ({selected.bringMin}–{selected.bringMax})
                </Label>
                <Input
                  id="bringPoints"
                  name="bringPoints"
                  type="number"
                  min={selected.bringMin!}
                  max={selected.bringMax!}
                  defaultValue={selected.bringMin!}
                  required
                />
              </div>
              <div className="flex flex-col gap-1">
                <Label htmlFor="takePoints">
                  Alma puanı ({selected.takeMin}–{selected.takeMax})
                </Label>
                <Input
                  id="takePoints"
                  name="takePoints"
                  type="number"
                  min={selected.takeMin!}
                  max={selected.takeMax!}
                  defaultValue={selected.takeMin!}
                  required
                />
              </div>
            </>
          ) : (
            <p className="text-sm text-destructive sm:col-span-2">
              Bu ürün tipinin puan aralığı tanımlı değil; yöneticinize bildirin.
            </p>
          )}
        </div>
      )}

      <div className="flex flex-col gap-2">
        <Label htmlFor="photo">Fotoğraf (isteğe bağlı)</Label>
        {/* capture opens the back camera directly on phones. */}
        <Input id="photo" name="photo" type="file" accept="image/*" capture="environment" />
        <p className="text-xs text-muted-foreground">Yalnız ürünü çekin; fotoğrafta öğrenci görünmemeli.</p>
      </div>

      <FormMessage state={state.ok ? {} : state} />
      <Button type="submit" size="lg" disabled={pending || !hasRange} className="w-full sm:w-auto sm:self-start">
        {pending ? "Kaydediliyor…" : "Kaydet"}
      </Button>
    </form>
  );
}
