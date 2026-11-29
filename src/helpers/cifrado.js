// Cifra los tokens de los canales antes de guardarlos en la base (AES-256-GCM).
// La clave sale de CANALES_SECRETO (o SESSION_SECRET). Si la cambiás, hay que
// volver a cargar los tokens de cada canal.
const crypto = require("crypto");

const clave = () =>
  crypto
    .createHash("sha256")
    .update(process.env.CANALES_SECRETO || process.env.SESSION_SECRET || "clave-solo-para-desarrollo-local")
    .digest();

function cifrar(objeto) {
  const iv = crypto.randomBytes(12);
  const c = crypto.createCipheriv("aes-256-gcm", clave(), iv);
  const datos = Buffer.concat([c.update(JSON.stringify(objeto), "utf8"), c.final()]);
  return [iv, c.getAuthTag(), datos].map((b) => b.toString("base64")).join(".");
}

// Devuelve el objeto o {} si no se puede descifrar (clave cambiada o vacío)
function descifrar(texto) {
  if (!texto) return {};
  try {
    const [iv, tag, datos] = texto.split(".").map((p) => Buffer.from(p, "base64"));
    const d = crypto.createDecipheriv("aes-256-gcm", clave(), iv);
    d.setAuthTag(tag);
    return JSON.parse(Buffer.concat([d.update(datos), d.final()]).toString("utf8"));
  } catch {
    return {};
  }
}

// Firma corta para validar los webhooks de Telegram (secret_token)
const firmaCanal = (id) =>
  crypto.createHmac("sha256", clave()).update(`telegram-${id}`).digest("hex").slice(0, 48);

module.exports = { cifrar, descifrar, firmaCanal };
