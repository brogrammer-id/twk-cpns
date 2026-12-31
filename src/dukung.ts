import qrcode from "qrcode-generator";
import { MAX_AMOUNT, MIN_AMOUNT, STATIC_QRIS } from "./config";
import { toDynamicQris } from "./qris";

function el<T extends HTMLElement>(id: string): T {
  const node = document.getElementById(id);
  if (!node) throw new Error(`Elemen #${id} tidak ada`);
  return node as T;
}

const rupiah = (n: number) => `Rp${n.toLocaleString("id-ID")}`;

const form = el<HTMLFormElement>("support-form");
const nameInput = el<HTMLInputElement>("name");
const amountInput = el<HTMLInputElement>("amount");
const errorBox = el("amount-error");
const chips = [...document.querySelectorAll<HTMLButtonElement>(".chip")];
const steps = { form: el("step-form"), pay: el("step-pay"), thanks: el("step-thanks") };

let current = { amount: 0, matrix: [] as boolean[][] };

function show(step: keyof typeof steps) {
  for (const [key, node] of Object.entries(steps)) node.hidden = key !== step;
  const heading = steps[step].querySelector<HTMLElement>("h2");
  (heading ?? steps[step]).focus({ preventScroll: false });
  window.scrollTo({ top: 0 });
}

function readAmount(): number {
  return Number(amountInput.value.replace(/\D/g, "") || 0);
}

function syncChips() {
  const value = readAmount();
  for (const chip of chips) chip.setAttribute("aria-pressed", String(Number(chip.dataset.amount) === value));
}

function setError(message: string) {
  errorBox.textContent = message;
  amountInput.setAttribute("aria-invalid", message ? "true" : "false");
}

amountInput.addEventListener("input", () => {
  const raw = amountInput.value.replace(/\D/g, "").slice(0, 8);
  amountInput.value = raw ? Number(raw).toLocaleString("id-ID") : "";
  setError("");
  syncChips();
});

for (const chip of chips) {
  chip.addEventListener("click", () => {
    amountInput.value = Number(chip.dataset.amount).toLocaleString("id-ID");
    setError("");
    syncChips();
  });
}

function buildMatrix(payload: string): boolean[][] {
  const qr = qrcode(0, "M");
  qr.addData(payload);
  qr.make();
  const n = qr.getModuleCount();
  return Array.from({ length: n }, (_, r) => Array.from({ length: n }, (_, c) => qr.isDark(r, c)));
}

const QUIET = 4;

function toSvg(matrix: boolean[][], label: string): string {
  const size = matrix.length + QUIET * 2;
  let d = "";
  matrix.forEach((row, r) =>
    row.forEach((dark, c) => {
      if (dark) d += `M${c + QUIET} ${r + QUIET}h1v1h-1z`;
    }),
  );
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${size} ${size}" shape-rendering="crispEdges" role="img" aria-label="${label}"><rect width="${size}" height="${size}" fill="#ffffff"/><path d="${d}" fill="#000000"/></svg>`;
}

function savePng() {
  const scale = 12;
  const size = (current.matrix.length + QUIET * 2) * scale;
  const canvas = document.createElement("canvas");
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext("2d");
  if (!ctx) return;
  ctx.fillStyle = "#ffffff";
  ctx.fillRect(0, 0, size, size);
  ctx.fillStyle = "#000000";
  current.matrix.forEach((row, r) =>
    row.forEach((dark, c) => {
      if (dark) ctx.fillRect((c + QUIET) * scale, (r + QUIET) * scale, scale, scale);
    }),
  );
  canvas.toBlob((blob) => {
    if (!blob) return;
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `qris-dukungan-${current.amount}.png`;
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  }, "image/png");
}

form.addEventListener("submit", (e) => {
  e.preventDefault();
  const amount = readAmount();
  if (amount < MIN_AMOUNT) return setError(`Nominal minimal ${rupiah(MIN_AMOUNT)}.`), amountInput.focus();
  if (amount > MAX_AMOUNT) return setError(`Nominal maksimal ${rupiah(MAX_AMOUNT)}.`), amountInput.focus();

  const payload = toDynamicQris(STATIC_QRIS, amount);
  const matrix = buildMatrix(payload);
  current = { amount, matrix };

  el("pay-amount").textContent = rupiah(amount);
  el("qr").innerHTML = toSvg(matrix, `Kode QRIS senilai ${rupiah(amount)}`);
  show("pay");
});

el("save-qr").addEventListener("click", savePng);
el("edit-amount").addEventListener("click", () => show("form"));
el("paid").addEventListener("click", () => {
  const name = nameInput.value.trim();
  el("thanks-name").textContent = name ? `, ${name}` : "";
  el("thanks-amount").textContent = rupiah(current.amount);
  show("thanks");
});

document.documentElement.classList.add("support-ready");
syncChips();
