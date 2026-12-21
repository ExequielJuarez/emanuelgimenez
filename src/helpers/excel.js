// Lector mínimo de planillas .xlsx (sin librerías): un .xlsx es un ZIP con XML adentro.
// leerExcel(buffer) → [{ nombre: "Usados", filas: [["MARCA", "MODELO / VERSIÓN"], ...] }, ...]
const zlib = require("zlib");

// Archivos del ZIP: lee el directorio central y descomprime cada entrada
function leerZip(buf) {
  // Fin del directorio central: firma 0x06054b50, buscada desde el final
  let fin = -1;
  for (let i = buf.length - 22; i >= Math.max(0, buf.length - 65557); i--) {
    if (buf.readUInt32LE(i) === 0x06054b50) { fin = i; break; }
  }
  if (fin < 0) throw new Error("El archivo no es un Excel (.xlsx) válido");
  const total = buf.readUInt16LE(fin + 10);
  let p = buf.readUInt32LE(fin + 16);
  const archivos = {};
  for (let n = 0; n < total; n++) {
    if (buf.readUInt32LE(p) !== 0x02014b50) throw new Error("El Excel está dañado");
    const metodo = buf.readUInt16LE(p + 10);
    const tamComprimido = buf.readUInt32LE(p + 20);
    const largoNombre = buf.readUInt16LE(p + 28);
    const largoExtra = buf.readUInt16LE(p + 30);
    const largoComentario = buf.readUInt16LE(p + 32);
    const local = buf.readUInt32LE(p + 42);
    const nombre = buf.toString("utf8", p + 46, p + 46 + largoNombre);
    // Encabezado local: ahí empiezan los datos
    const datos = local + 30 + buf.readUInt16LE(local + 26) + buf.readUInt16LE(local + 28);
    const crudo = buf.subarray(datos, datos + tamComprimido);
    if (metodo === 0) archivos[nombre] = crudo;
    else if (metodo === 8) archivos[nombre] = zlib.inflateRawSync(crudo);
    p += 46 + largoNombre + largoExtra + largoComentario;
  }
  return archivos;
}

const decodificar = (s) =>
  s.replace(/&lt;/g, "<").replace(/&gt;/g, ">").replace(/&quot;/g, '"').replace(/&apos;/g, "'").replace(/&#(\d+);/g, (_, n) => String.fromCharCode(n)).replace(/&amp;/g, "&");
const textoDe = (xml) => decodificar([...xml.matchAll(/<t[^>]*>([\s\S]*?)<\/t>/g)].map((t) => t[1]).join(""));
// "C12" → columna 2 (A = 0)
const columna = (ref) => [...ref.replace(/\d+/g, "")].reduce((n, l) => n * 26 + l.charCodeAt(0) - 64, 0) - 1;

function leerExcel(buffer) {
  const zip = leerZip(buffer);
  const leer = (ruta) => (zip[ruta] ? zip[ruta].toString("utf8") : "");
  const compartidos = [...leer("xl/sharedStrings.xml").matchAll(/<si>([\s\S]*?)<\/si>/g)].map((m) => textoDe(m[1]));

  // Hojas en el orden del libro, con su archivo
  const relaciones = Object.fromEntries(
    [...leer("xl/_rels/workbook.xml.rels").matchAll(/<Relationship [^>]*Id="([^"]+)"[^>]*Target="([^"]+)"/g)].map((m) => [m[1], m[2].replace(/^\/?(xl\/)?/, "xl/")])
  );
  const hojas = [...leer("xl/workbook.xml").matchAll(/<sheet [^>]*name="([^"]+)"[^>]*r:id="([^"]+)"/g)];
  if (!hojas.length) throw new Error("El Excel no tiene hojas");

  return hojas.map(([, nombre, id]) => {
    const xml = leer(relaciones[id] || "");
    const filas = [];
    for (const fila of xml.matchAll(/<row\b[^>]*>([\s\S]*?)<\/row>/g)) {
      const valores = [];
      for (const c of fila[1].matchAll(/<c r="([A-Z]+\d+)"([^>]*?)(?:\/>|>([\s\S]*?)<\/c>)/g)) {
        const [, ref, atributos, interior = ""] = c;
        let valor = null;
        if (/t="s"/.test(atributos)) valor = compartidos[Number(interior.match(/<v>([\s\S]*?)<\/v>/)?.[1])] ?? null;
        else if (/t="inlineStr"/.test(atributos)) valor = textoDe(interior);
        else valor = interior.match(/<v>([\s\S]*?)<\/v>/)?.[1] ?? null;
        if (valor != null) valores[columna(ref)] = decodificar(String(valor)).trim();
      }
      if (valores.some((v) => v)) filas.push(Array.from(valores, (v) => v ?? ""));
    }
    return { nombre: decodificar(nombre), filas };
  });
}

module.exports = { leerExcel };
