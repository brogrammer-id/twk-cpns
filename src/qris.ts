type Tlv = { tag: string; value: string };

/** CRC16-CCITT (poly 0x1021, init 0xFFFF) sesuai spesifikasi EMVCo/QRIS. */
export function crc16(input: string): string {
  let crc = 0xffff;
  for (let i = 0; i < input.length; i++) {
    crc ^= input.charCodeAt(i) << 8;
    for (let b = 0; b < 8; b++) {
      crc = crc & 0x8000 ? ((crc << 1) ^ 0x1021) & 0xffff : (crc << 1) & 0xffff;
    }
  }
  return crc.toString(16).toUpperCase().padStart(4, "0");
}

function parseTlv(data: string): Tlv[] {
  const out: Tlv[] = [];
  let i = 0;
  while (i < data.length) {
    const tag = data.slice(i, i + 2);
    const len = Number(data.slice(i + 2, i + 4));
    if (!/^\d{2}$/.test(tag) || !Number.isInteger(len) || i + 4 + len > data.length) {
      throw new Error("Format QRIS tidak valid");
    }
    out.push({ tag, value: data.slice(i + 4, i + 4 + len) });
    i += 4 + len;
  }
  return out;
}

const tlv = ({ tag, value }: Tlv) => `${tag}${String(value.length).padStart(2, "0")}${value}`;

/** Ubah QRIS statis menjadi dinamis dengan nominal tertentu (rupiah, bilangan bulat). */
export function toDynamicQris(staticPayload: string, amount: number): string {
  if (!Number.isInteger(amount) || amount <= 0) throw new Error("Nominal tidak valid");
  const payload = staticPayload.trim();
  if (!/6304[0-9A-F]{4}$/.test(payload)) throw new Error("QRIS tidak memiliki CRC");
  if (crc16(payload.slice(0, -4)) !== payload.slice(-4)) throw new Error("CRC QRIS tidak cocok");

  const fields = parseTlv(payload.slice(0, -8)).filter((f) => f.tag !== "54");
  const out: Tlv[] = [];
  for (const f of fields) {
    if (f.tag === "58") out.push({ tag: "54", value: String(amount) });
    out.push(f.tag === "01" ? { tag: "01", value: "12" } : f);
  }
  const body = out.map(tlv).join("") + "6304";
  return body + crc16(body);
}

/** Nama merchant (tag 59) untuk ditampilkan ke pengguna. */
export function merchantName(payload: string): string {
  return parseTlv(payload.slice(0, -8)).find((f) => f.tag === "59")?.value ?? "";
}
