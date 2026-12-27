const hex = (b: ArrayBuffer) => Array.from(new Uint8Array(b), (x) => x.toString(16).padStart(2, "0")).join("");
export const marcaDe = async (t: string) => hex(await crypto.subtle.digest("SHA-256", new TextEncoder().encode(t)));
/** Compara sem dar pista pelo tempo. */
export function igual(a: string, b: string): boolean {
  let d = a.length ^ b.length;
  for (let i = 0; i < Math.max(a.length, b.length); i++) d |= (a.charCodeAt(i) || 0) ^ (b.charCodeAt(i) || 0);
  return d === 0;
}
/** Só a Meta sabe o segredo do app: sem ele salvo, ninguém entra. */
export async function assinaturaOk(bruto: string, recebida: string, segredo: string): Promise<boolean> {
  if (!segredo) return false;
  const k = await crypto.subtle.importKey("raw", new TextEncoder().encode(segredo), { name: "HMAC", hash: "SHA-256" }, false, ["sign"]);
  return igual(recebida, `sha256=${hex(await crypto.subtle.sign("HMAC", k, new TextEncoder().encode(bruto)))}`);
}
