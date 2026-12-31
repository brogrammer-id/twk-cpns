import { Glob } from "bun";

for await (const f of new Glob("*.json3").scan()) {
  const { events = [] } = await Bun.file(f).json();
  const text = events
    .flatMap((e: any) => e.segs ?? [])
    .map((s: any) => s.utf8)
    .join("")
    .replace(/\s+/g, " ")
    .trim();
  await Bun.write(f.replace(".json3", ".txt"), text);
}