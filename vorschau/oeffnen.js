/* Entschlüsselt die Vorschau mit dem Schlüssel aus dem Link (#…&k=…) und startet sie. */
import paket from "./paket.js?v=e6b003243d";

const bytes = (text) => Uint8Array.from(atob(text), (z) => z.charCodeAt(0));
const melden = () => { document.getElementById("stand").hidden = true; document.getElementById("fehlt").hidden = false; };

async function oeffnen() {
  const teil = location.hash.slice(1).split("&").find((t) => t.startsWith("k="));
  if (!teil) return melden();
  let inhalt;
  try {
    const roh = bytes(teil.slice(2).replace(/-/g, "+").replace(/_/g, "/"));
    const schluessel = await crypto.subtle.importKey("raw", roh, "AES-GCM", false, ["decrypt"]);
    const klartext = await crypto.subtle.decrypt({ name: "AES-GCM", iv: bytes(paket.iv) }, schluessel, bytes(paket.daten));
    inhalt = JSON.parse(new TextDecoder().decode(klartext));
  } catch { return melden(); }
  const stil = new CSSStyleSheet();
  stil.replaceSync(inhalt.css);
  document.adoptedStyleSheets = [stil];
  document.querySelector('link[rel="stylesheet"]').remove();
  document.body.innerHTML = inhalt.html;
  const adresse = URL.createObjectURL(new Blob([inhalt.js], { type: "text/javascript" }));
  await import(adresse);
  URL.revokeObjectURL(adresse);
}
oeffnen();
