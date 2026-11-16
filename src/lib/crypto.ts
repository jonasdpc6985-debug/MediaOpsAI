import crypto from "node:crypto";

/** AES-256-GCM. Formato: v1:<iv b64>:<tag b64>:<dados b64> */
function key(): Buffer {
  const k = process.env.ENCRYPTION_KEY;
  if (!k) throw new Error("ENCRYPTION_KEY não configurada. Veja .env.example.");
  const buf = Buffer.from(k, "base64");
  if (buf.length === 32 && /^[A-Za-z0-9+/]+=*$/.test(k)) return buf;
  // Aceita qualquer segredo longo (ex.: gerado pelo Render) derivando 32 bytes via SHA-256.
  if (k.length < 32) throw new Error("ENCRYPTION_KEY muito curta (mínimo 32 caracteres).");
  return crypto.createHash("sha256").update(k, "utf8").digest();
}

export function encrypt(plain: string): string {
  const iv = crypto.randomBytes(12);
  const c = crypto.createCipheriv("aes-256-gcm", key(), iv);
  const data = Buffer.concat([c.update(plain, "utf8"), c.final()]);
  return ["v1", iv.toString("base64"), c.getAuthTag().toString("base64"), data.toString("base64")].join(":");
}

export function decrypt(payload: string): string {
  const [v, iv, tag, data] = payload.split(":");
  if (v !== "v1") throw new Error("Formato de credencial desconhecido");
  const d = crypto.createDecipheriv("aes-256-gcm", key(), Buffer.from(iv, "base64"));
  d.setAuthTag(Buffer.from(tag, "base64"));
  return Buffer.concat([d.update(Buffer.from(data, "base64")), d.final()]).toString("utf8");
}

export function encryptJson(o: unknown) { return encrypt(JSON.stringify(o)); }
export function decryptJson<T>(s: string): T { return JSON.parse(decrypt(s)) as T; }

export function hmacSha256Hex(secret: string, body: string) {
  return crypto.createHmac("sha256", secret).update(body).digest("hex");
}

export function safeEqual(a: string, b: string) {
  const A = Buffer.from(a); const B = Buffer.from(b);
  return A.length === B.length && crypto.timingSafeEqual(A, B);
}
