// v2.11.0: Fag-farger - samme fag far samme fargeprikk overalt (prover, lekser, I dag).
const PALETTE = ["#e11d48", "#d97706", "#059669", "#0284c7", "#7c3aed", "#db2777", "#65a30d", "#ea580c", "#0d9488", "#4f46e5"];

export function subjectColor(s: string): string {
  let h = 0;
  for (const ch of s.trim().toLowerCase()) h = (h * 31 + (ch.codePointAt(0) ?? 0)) >>> 0;
  return PALETTE[h % PALETTE.length];
}

export default function SubjectDot({ subject }: { subject: string }) {
  return <span data-subject={subject.trim().toLowerCase()} className="h-2 w-2 flex-none rounded-full" style={{ backgroundColor: subjectColor(subject) }} />;
}
