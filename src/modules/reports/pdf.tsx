import { Document, Page, renderToBuffer, StyleSheet, Text, View } from "@react-pdf/renderer";
import { PDF_FONT } from "@/lib/pdf-fonts";
import { formatDateTime } from "@/lib/time";
import type { Cell, Column, ReportResult, Section } from "./types";

const s = StyleSheet.create({
  page: { fontFamily: PDF_FONT, fontSize: 8, paddingTop: 64, paddingBottom: 36, paddingHorizontal: 32 },
  header: { position: "absolute", top: 24, left: 32, right: 32, borderBottom: "1pt solid #94a3b8", paddingBottom: 4 },
  brand: { fontSize: 7, color: "#475569" },
  title: { fontSize: 12, fontWeight: 700 },
  scope: { fontSize: 7, color: "#475569" },
  footer: { position: "absolute", bottom: 16, left: 32, right: 32, fontSize: 7, color: "#64748b", flexDirection: "row", justifyContent: "space-between" },
  tiles: { flexDirection: "row", flexWrap: "wrap", gap: 6, marginBottom: 10 },
  tile: { border: "0.5pt solid #cbd5e1", borderRadius: 3, padding: 5, minWidth: 110 },
  tileLabel: { fontSize: 6.5, color: "#475569" },
  tileValue: { fontSize: 10, fontWeight: 700 },
  sectionTitle: { fontSize: 10, fontWeight: 700, marginTop: 8, marginBottom: 4 },
  row: { flexDirection: "row", borderBottom: "0.5pt solid #e2e8f0" },
  head: { flexDirection: "row", backgroundColor: "#f1f5f9", borderBottom: "0.5pt solid #94a3b8" },
  cell: { padding: 2.5 },
  bold: { fontWeight: 700 },
  note: { fontSize: 7, color: "#64748b", marginTop: 3 },
  empty: { fontSize: 7.5, color: "#64748b" },
  sub: { fontSize: 5, verticalAlign: "sub" },
});

// The "₂" glyph is not in the font subsets, so it is drawn as a real subscript 2 (as on labels).
function Txt({ children }: { children: string }) {
  const parts = children.split("₂");
  return (
    <>
      {parts.map((p, i) => (
        <Text key={i}>
          {p}
          {i < parts.length - 1 && <Text style={s.sub}>2</Text>}
        </Text>
      ))}
    </>
  );
}

const show = (v: Cell, numeric?: boolean) =>
  v === null || v === "" ? "—" : numeric && typeof v === "number" ? v.toLocaleString("tr-TR", { maximumFractionDigits: 2 }) : String(v);
const width = (c: Column) => ({ flexGrow: c.numeric ? 1 : 2, flexBasis: 0 });

function Table({ section }: { section: Section }) {
  return (
    <View>
      <Text style={s.sectionTitle} minPresenceAhead={40}>
        <Txt>{section.title}</Txt>
      </Text>
      {section.rows.length === 0 ? (
        <Text style={s.empty}>Kayıt yok.</Text>
      ) : (
        <>
          <View style={s.head} fixed>
            {section.columns.map((c) => (
              <Text key={c.key} style={[s.cell, s.bold, width(c), c.numeric ? { textAlign: "right" } : {}]}>
                <Txt>{c.label}</Txt>
              </Text>
            ))}
          </View>
          {section.rows.map((row, i) => (
            <View key={i} style={s.row} wrap={false}>
              {section.columns.map((c) => (
                <Text key={c.key} style={[s.cell, width(c), c.numeric ? { textAlign: "right" } : {}]}>
                  <Txt>{show(row[c.key] ?? null, c.numeric)}</Txt>
                </Text>
              ))}
            </View>
          ))}
        </>
      )}
      {section.note && <Text style={s.note}>{section.note}</Text>}
    </View>
  );
}

export async function renderReportPdf(report: ReportResult): Promise<Buffer> {
  const wide = report.sections.some((x) => x.columns.length > 6);
  const generated = formatDateTime(new Date());

  return renderToBuffer(
    <Document title={report.title}>
      <Page size="A4" orientation={wide ? "landscape" : "portrait"} style={s.page} wrap>
        <View style={s.header} fixed>
          <Text style={s.brand}>Muhsin Yazıcıoğlu İlkokulu · EKO-KÜLTÜR Eko-Kazanım Merkezi</Text>
          <Text style={s.title}>{report.title}</Text>
          <Text style={s.scope}>
            <Txt>{report.scope}</Txt>
          </Text>
        </View>
        <View style={s.tiles}>
          {report.summary.map((t) => (
            <View key={t.label} style={s.tile}>
              <Text style={s.tileLabel}>
                <Txt>{t.label}</Txt>
              </Text>
              <Text style={s.tileValue}>{t.value}</Text>
            </View>
          ))}
        </View>
        {report.sections.map((section) => (
          <Table key={section.title} section={section} />
        ))}
        <View style={s.footer} fixed>
          <Text>Oluşturulma: {generated}</Text>
          <Text render={({ pageNumber, totalPages }) => `Sayfa ${pageNumber} / ${totalPages}`} />
        </View>
      </Page>
    </Document>,
  );
}
