#!/usr/bin/env node
/*
 * Verschlüsselt die Inhalte der privaten Angebotsseiten: Kaufbegutachtung
 * (angebot/kaufbegutachtung/) und Abnahme (angebot/abnahme/). Welche Seite, sagt
 * --seite kaufbegutachtung|abnahme (ohne Angabe: kaufbegutachtung). Den Code der
 * Seiten teilen sich beide in angebot/gemeinsam/.
 *
 * Warum: Preise, Optionen, Zuschläge, Hinweise nach Baujahr, Pflichten nach dem
 * Kauf, Unterlagen und Texte sollen nicht öffentlich auf ing-bassam.de stehen.
 * Der Inhaber verschickt sie nach einer Anfrage als privaten Link. Die Seite
 * angebot/kaufbegutachtung/ ist zwar abrufbar, ihr Inhalt liegt aber nur
 * verschlüsselt in paket.js (AES-GCM, 256 Bit). Den Schlüssel enthält allein der
 * Link – im Teil nach „#“, den der Browser nie an den Server sendet.
 *
 * Die Klartext-Quelle (inhalte.json) und der Schlüssel liegen NIE im Repository.
 * Das Werkzeug verweigert Pfade innerhalb des Repositorys und gibt den Schlüssel
 * nie aus (die Ausgaben der Workflows sind öffentlich).
 *
 * Aufruf (im Hauptordner des Repositorys, Node 22 oder neuer, ohne Zusatzpakete):
 *
 *   Neuen Schlüssel anlegen (einmalig je Seite oder beim Schlüsselwechsel):
 *     node tools/angebot_verschluesseln.mjs --schluessel-erzeugen <schluessel.txt> [--ueberschreiben]
 *
 *   Inhalte verschlüsseln (nach jeder Änderung an inhalte.json):
 *     node tools/angebot_verschluesseln.mjs [--seite abnahme] --daten <inhalte.json> --schluessel <schluessel.txt>
 *         [--ausgabe angebot/<seite>/paket.js] [--links <Private_Links.md>]
 *
 *   Jede Seite hat ihren eigenen Schlüssel. inhalte.json kann mit "seite": "abnahme"
 *   sagen, wohin sie gehört; passt das nicht zu --seite, bricht das Werkzeug ab.
 *
 *   --links schreibt zusätzlich die vier fertigen Links (Deutsch/Englisch,
 *   Wohnung/Haus) mit einer kurzen Anleitung in eine Datei außerhalb des Repositorys.
 *
 *   Nach dem Verschlüsseln setzt das Werkzeug die Versionskennungen („?v=…“) in
 *   index.html und app.js neu, damit Browser die neue Fassung laden (siehe unten).
 *
 *   Nur die Versionskennungen aller Seiten neu setzen (nach Änderungen an Dateien in
 *   angebot/ oder an leistungen/seiten.css; braucht keinen Schlüssel):
 *     node tools/angebot_verschluesseln.mjs --versionen
 *
 * Neu verschlüsseln mit demselben Schlüssel: Die Links bleiben gültig.
 * Neuer Schlüssel: Alle bisher verschickten Links funktionieren nicht mehr.
 *
 * tests/angebot.test.mjs prüft Paketbau, Ver- und Entschlüsselung mit Beispieldaten.
 */
import { existsSync, readFileSync, writeFileSync, mkdirSync } from "node:fs";
import { createHash } from "node:crypto";
import { dirname, isAbsolute, relative, resolve } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import {
  KATEGORIEN, OBJEKTE, PAKET_VERSION, base64ZuBytes, linkBauen, schluesselErzeugen, verschluesseln,
} from "../angebot/gemeinsam/angebot.js";

export const WURZEL = resolve(dirname(fileURLToPath(import.meta.url)), "..");

/**
 * Die privaten Angebotsseiten. auswahl: Pflicht-Auswahlfelder in „eingaben“ (Reihenfolge
 * wie auf der Seite); kategorien: erlaubte Kategorien der Hinweise in Anzeigereihenfolge.
 */
export const SEITEN = {
  kaufbegutachtung: {
    titel: "Kaufbegutachtung", auswahl: ["heizung", "nutzung", "region"], kategorien: KATEGORIEN,
  },
  abnahme: {
    titel: "Abnahme", auswahl: ["vertrag", "bezug"], kategorien: ["recht", "pruefen", "tipp"],
  },
};
const seiteLesen = (seite) => {
  if (!SEITEN[seite]) throw new Error(`Unbekannte Seite: ${seite} (erlaubt: ${Object.keys(SEITEN).join(", ")})`);
  return SEITEN[seite];
};
/** paket.js der Seite (absolut). */
export const ausgabeFuer = (seite) => (seiteLesen(seite), resolve(WURZEL, "angebot", seite, "paket.js"));
/** Öffentliche Adresse der Seite. */
export const adresseFuer = (seite) => (seiteLesen(seite), `https://ing-bassam.de/angebot/${seite}/`);
export const STANDARD_AUSGABE = ausgabeFuer("kaufbegutachtung");
export const ADRESSE = adresseFuer("kaufbegutachtung");

// Zuschläge, die (auch) über ein Merkmal des Objekts zutreffen. Die Merkmale
// erscheinen auf der Seite als Kästchen beim Zuschlag.
export const PREIS_SCHALTER = {
  gross_etw: { name: "maisonette", objekt: "etw", de: "Maisonette oder Dachgeschoss", en: "Maisonette or attic flat" },
  keller: { name: "vollkeller", objekt: "efh", de: "Voll unterkellert", en: "Full basement" },
  gross_efh: { name: "einlieger", objekt: "efh", de: "Mit Einliegerwohnung", en: "With a granny flat (Einliegerwohnung)" },
};
// Texte, die die Seite aus inhalte.json braucht.
const TEXTE = ["objekt_etw", "objekt_efh", "objekt_etw_unter", "objekt_efh_unter", "pauschal_etw", "pauschal_efh", "ausserhalb", "ablauf",
  "grenzen", "beauftragen", "rechtsstand", "prio"];
// Texte, die fehlen dürfen: Überschriften für Gruppen von Extras ("gruppe" an der Option).
const TEXTE_WAHLWEISE = ["gruppen"];

const kopie = (wert) => JSON.parse(JSON.stringify(wert));
const zahl = (x) => typeof x === "number" && Number.isFinite(x);

/** Liegt der Pfad im Repository? (Dort dürfen Schlüssel und Klartext nie liegen.) */
export function imRepository(pfad, wurzel = WURZEL) {
  const teil = relative(wurzel, resolve(pfad));
  return teil === "" || (!teil.startsWith("..") && !isAbsolute(teil));
}

/**
 * inhalte.json → Inhalt des Pakets. Übernimmt Preise, Optionen, Zuschläge,
 * Eingaben, Regeln, Unterlagen und Texte, ergänzt die Merkmale der Zuschläge
 * und prüft alle Verweise. Wirft einen Fehler mit allen Befunden.
 */
export function paketBauen(inhalte, seite = "kaufbegutachtung") {
  const vorgaben = seiteLesen(seite);
  const d = kopie(inhalte);
  const fehler = [];
  const pruefe = (bedingung, text) => { if (!bedingung) fehler.push(text); };

  // Gehört inhalte.json zu einer anderen Seite? (Ohne Angabe: nur für die Kaufbegutachtung, wie bisher.)
  pruefe(d.seite === seite || (d.seite === undefined && seite === "kaufbegutachtung"),
    `inhalte.json gehört zur Seite ${d.seite || "kaufbegutachtung"}, nicht zu ${seite} ("seite" in inhalte.json oder --seite prüfen)`);

  pruefe(zahl(d.mwst) && d.mwst > 0 && d.mwst < 1, "mwst muss eine Zahl zwischen 0 und 1 sein (z. B. 0.19)");
  pruefe(d.kontakt && /@/.test(d.kontakt.email || ""), "kontakt.email fehlt");
  for (const s of ["de", "en"]) pruefe(d.stand && d.stand[s], `stand.${s} fehlt`);

  const optionen = d.optionen || {};
  for (const [id, o] of Object.entries(optionen)) {
    const fest = zahl(o.netto) && o.netto > 0;
    const spanne = zahl(o.netto_von) && zahl(o.netto_bis) && o.netto_von > 0 && o.netto_bis >= o.netto_von;
    // Kostenlose Extras: "kostenlos": true und/oder "netto": 0 – die Seite zeigt dann „kostenlos“.
    const frei = (o.kostenlos === true && o.netto === undefined) || (o.netto === 0 && o.netto_von === undefined);
    // Ohne Preis „auf Anfrage“ (z. B. Abnahme des Gemeinschaftseigentums): zählt nicht zur Summe.
    const anfrage = o.auf_anfrage === true;
    pruefe(o.auf_anfrage === undefined || typeof o.auf_anfrage === "boolean", `Option ${id}: auf_anfrage muss true oder false sein`);
    pruefe(!anfrage || (!fest && !spanne && o.kostenlos === undefined && o.netto === undefined), `Option ${id}: auf Anfrage, aber mit Preis`);
    pruefe(fest || spanne || frei || anfrage, `Option ${id}: netto oder netto_von/netto_bis fehlt`);
    pruefe(o.kostenlos === undefined || typeof o.kostenlos === "boolean", `Option ${id}: kostenlos muss true oder false sein`);
    pruefe(o.kostenlos !== true || (!fest && !spanne), `Option ${id}: kostenlos, aber mit Preis`);
    for (const s of ["de", "en"]) pruefe(o[s] && o[s].name && o[s].text, `Option ${id}: Name/Text ${s} fehlt`);
    // Gruppe (wahlweise): Die Seite zeigt die Extras einer Gruppe unter einer gemeinsamen Überschrift.
    if (o.gruppe !== undefined) {
      for (const s of ["de", "en"]) {
        const titel = d.text && d.text[s] && d.text[s].gruppen;
        pruefe(Boolean(titel && titel[o.gruppe]), `Option ${id}: Überschrift der Gruppe ${o.gruppe} fehlt (text.${s}.gruppen)`);
      }
    }
  }

  const eingaben = d.eingaben || {};
  const schalter = { ...(eingaben.schalter || {}) };
  for (const objekt of OBJEKTE) {
    const p = d.pakete && d.pakete[objekt];
    if (!p) { fehler.push(`pakete.${objekt} fehlt`); continue; }
    pruefe(p.grund && zahl(p.grund.netto) && p.grund.netto > 0, `pakete.${objekt}.grund.netto fehlt`);
    for (const s of ["de", "en"]) pruefe(p.grund && p.grund[s] && p.grund[s].name && p.grund[s].text, `pakete.${objekt}.grund.${s} fehlt`);
    // Zwei Pakete zum Festpreis (wahlweise): grund ist „Kompakt“, komplett enthält dazu die Optionen aus „enthaelt“.
    const k = p.komplett;
    if (k !== undefined) {
      pruefe(zahl(k.netto) && p.grund && k.netto > p.grund.netto, `pakete.${objekt}.komplett.netto fehlt oder nicht über grund`);
      pruefe(k.id && Array.isArray(k.enthaelt) && k.enthaelt.length > 0, `pakete.${objekt}.komplett: id oder enthaelt fehlt`);
      for (const id of k.enthaelt || []) pruefe(Boolean(optionen[id]), `pakete.${objekt}.komplett: Option ${id} unbekannt`);
      for (const s of ["de", "en"]) {
        pruefe(p.grund && p.grund[s] && p.grund[s].paket && p.grund[s].fuer, `pakete.${objekt}.grund.${s}: paket/fuer fehlt`);
        pruefe(k[s] && k[s].paket && k[s].name && k[s].fuer, `pakete.${objekt}.komplett.${s}: paket/name/fuer fehlt`);
      }
    }
    // Prüfumfang (wahlweise): Prüfpunkte mit Stufe kompakt oder komplett, Titel je Sprache.
    if (p.pruefumfang !== undefined) {
      pruefe(Array.isArray(p.pruefumfang) && p.pruefumfang.length > 0, `pakete.${objekt}.pruefumfang muss eine Liste sein`);
      for (const [i, x] of (Array.isArray(p.pruefumfang) ? p.pruefumfang : []).entries()) {
        pruefe(x && (x.stufe === "kompakt" || (x.stufe === "komplett" && k !== undefined)), `pakete.${objekt}.pruefumfang[${i}]: stufe muss kompakt oder komplett sein`);
        for (const s of ["de", "en"]) pruefe(x && x[s] && x[s].t, `pakete.${objekt}.pruefumfang[${i}].${s}.t fehlt`);
      }
    }
    for (const z of p.zuschlaege || []) {
      const ps = PREIS_SCHALTER[z.id];
      if (!z.schalter && ps) z.schalter = ps.name;
      if (z.schalter && !schalter[z.schalter] && ps) schalter[z.schalter] = { objekt: ps.objekt, de: ps.de, en: ps.en };
      if (z.schalter && schalter[z.schalter]) schalter[z.schalter].preis = true;
      pruefe(zahl(z.netto) && z.netto > 0, `Zuschlag ${z.id}: netto fehlt`);
      pruefe(Boolean(z.schalter) || (z.auto && zahl(z.auto.flaeche_ab)), `Zuschlag ${z.id}: weder Wohnfläche noch Merkmal`);
      pruefe(!z.schalter || Boolean(schalter[z.schalter]), `Zuschlag ${z.id}: Merkmal ${z.schalter} unbekannt`);
      for (const s of ["de", "en"]) pruefe(z[s] && z[s].name, `Zuschlag ${z.id}: Name ${s} fehlt`);
    }
    p.zuschlaege = p.zuschlaege || [];
    for (const id of p.optionen || []) pruefe(Boolean(optionen[id]), `pakete.${objekt}: Option ${id} unbekannt`);
    // Sonst stünde dieselbe Gruppenüberschrift zweimal auf der Seite.
    const folge = (p.optionen || []).map((id) => (optionen[id] && optionen[id].gruppe) || "");
    pruefe(folge.every((g, i) => i === 0 || g === folge[i - 1] || !folge.slice(0, i).includes(g)),
      `pakete.${objekt}: Extras derselben Gruppe müssen hintereinander stehen`);
  }
  eingaben.schalter = schalter;
  for (const [name, x] of Object.entries(schalter)) {
    pruefe((OBJEKTE.includes(x.objekt) || x.objekt === "beide") && x.de && x.en, `Merkmal ${name}: objekt/de/en fehlt`);
  }

  const ids = (feld) => new Set((eingaben[feld] || []).map((x) => x.id));
  const auswahl = Object.fromEntries(vorgaben.auswahl.map((feld) => [feld, ids(feld)]));
  for (const feld of Object.keys(auswahl)) pruefe(auswahl[feld].size > 0, `eingaben.${feld} fehlt`);
  for (const feld of Object.keys(eingaben)) {
    pruefe(feld === "schalter" || vorgaben.auswahl.includes(feld), `eingaben.${feld} gehört nicht zur Seite ${seite}`);
  }
  // Die Seite zeigt die Auswahlfelder in der Reihenfolge von „eingaben“.
  const geordnet = { ...Object.fromEntries(vorgaben.auswahl.filter((f) => eingaben[f]).map((f) => [f, eingaben[f]])), schalter };
  const regelIds = new Set();
  for (const r of d.regeln || []) {
    const ort = `Regel ${r.id}`;
    pruefe(r.id && !regelIds.has(r.id), `${ort}: ID fehlt oder doppelt`);
    regelIds.add(r.id);
    pruefe(vorgaben.kategorien.includes(r.kategorie), `${ort}: Kategorie ${r.kategorie} unbekannt`);
    pruefe(["etw", "efh", "beide"].includes(r.objekt), `${ort}: objekt ${r.objekt} unbekannt`);
    for (const feld of Object.keys(auswahl)) {
      for (const wert of r[feld] || []) pruefe(auswahl[feld].has(wert), `${ort}: ${feld} ${wert} unbekannt`);
    }
    for (const feld of Object.keys(auswahl)) {
      for (const wert of r[`nicht_${feld}`] || []) pruefe(auswahl[feld].has(wert), `${ort}: nicht_${feld} ${wert} unbekannt`);
    }
    pruefe(r.gilt_bis === undefined || (/^\d{4}-\d{2}-\d{2}$/.test(r.gilt_bis) && !Number.isNaN(Date.parse(r.gilt_bis))),
      `${ort}: gilt_bis muss ein Datum JJJJ-MM-TT sein`);
    for (const id of r.empfiehlt || []) pruefe(Boolean(optionen[id]), `${ort}: empfiehlt unbekannte Option ${id}`);
    if (r.von !== undefined && r.bis !== undefined) pruefe(r.von <= r.bis, `${ort}: von > bis`);
    for (const s of ["de", "en"]) pruefe(r[s] && r[s].titel && r[s].text, `${ort}: Titel/Text ${s} fehlt`);
    pruefe(r.quelle && r.quelle.titel, `${ort}: Quelle fehlt`);
    pruefe(!r.quelle || !r.quelle.url || r.quelle.url.startsWith("https://"), `${ort}: Quelle muss mit https:// beginnen`);
  }
  pruefe(regelIds.size > 0, "regeln fehlen");
  for (const r of d.regeln || []) {
    if (r.vor !== undefined) pruefe(r.vor !== r.id && regelIds.has(r.vor), `Regel ${r.id}: vor unbekannte Regel ${r.vor}`);
  }
  for (const objekt of OBJEKTE) {
    const liste = (d.unterlagen && d.unterlagen[objekt]) || [];
    pruefe(liste.length > 0, `unterlagen.${objekt} fehlt`);
    const gesehen = new Set();
    for (const u of liste) {
      pruefe(u.id && !gesehen.has(u.id), `Unterlage ${objekt}/${u.id}: ID fehlt oder doppelt`);
      gesehen.add(u.id);
      pruefe([1, 2, 3].includes(u.prio), `Unterlage ${objekt}/${u.id}: prio 1–3`);
      pruefe(u.de && u.en && u.wo_de && u.wo_en, `Unterlage ${objekt}/${u.id}: Texte fehlen`);
    }
  }
  for (const s of ["de", "en"]) {
    for (const k of TEXTE) pruefe(d.text && d.text[s] && d.text[s][k] !== undefined, `text.${s}.${k} fehlt`);
  }
  pruefe(d.text && Array.isArray(d.text.de.ablauf) && d.text.de.ablauf.length >= 4, "text.de.ablauf braucht 4 Schritte");

  if (fehler.length) throw new Error(`inhalte.json ist nicht vollständig:\n- ${fehler.join("\n- ")}`);

  const text = {};
  for (const s of ["de", "en"]) {
    text[s] = Object.fromEntries(TEXTE.map((k) => [k, d.text[s][k]]));
    for (const k of TEXTE_WAHLWEISE) if (d.text[s][k] !== undefined) text[s][k] = d.text[s][k];
  }
  const paket = {
    format: PAKET_VERSION,
    stand: d.stand,
    mwst: d.mwst,
    kontakt: { email: d.kontakt.email, telefon: d.kontakt.telefon || "" },
    pakete: d.pakete,
    optionen,
    eingaben: geordnet,
    regeln: d.regeln,
    unterlagen: d.unterlagen,
    text,
  };
  // Andere Seiten bringen ihre Kategorien mit; das Paket der Kaufbegutachtung bleibt wie bisher.
  if (seite !== "kaufbegutachtung") {
    paket.seite = seite;
    paket.kategorien = vorgaben.kategorien;
  }
  return paket;
}

/** Inhalt von paket.js (LF, ohne Klartext). */
export function paketDatei(paket, seite = "kaufbegutachtung") {
  return [
    `// ${seiteLesen(seite).titel} – verschlüsseltes Inhaltspaket der privaten Angebotsseite.`,
    "// AES-GCM mit 256-Bit-Schlüssel; iv und daten sind Base64. Ohne den Schlüssel aus",
    "// dem privaten Link ist der Inhalt nicht lesbar.",
    "// Erzeugt mit tools/angebot_verschluesseln.mjs – nicht von Hand ändern.",
    `export const PAKET = ${JSON.stringify({ v: paket.v, iv: paket.iv, daten: paket.daten }, null, 2)};`,
    "",
  ].join("\n");
}

// ------------------------------------------------------------ Versionskennungen
//
// Browser und der Zwischenspeicher von GitHub Pages heben Skripte und Stylesheets auf.
// Damit Besucher nach neuen Preisen nicht die alte Fassung sehen, hängt jeder Verweis
// der Seite eine Kennung an, z. B. „paket.js?v=3f9a0c12de“: die ersten 10 Zeichen des
// SHA-256 über den Dateiinhalt. Ändert sich eine Datei, ändert sich ihre Adresse – und
// der Browser lädt sie neu. app.js trägt die Kennungen seiner Importe in sich; deshalb
// ändert sich mit paket.js auch die Kennung von app.js und damit index.html.
// Die Kennungen setzt das Werkzeug selbst (nach dem Verschlüsseln oder mit --versionen);
// tests/angebot.test.mjs prüft, dass sie zum aktuellen Inhalt passen.

/** Seite, deren Verweise versioniert werden (Pfad relativ zum Hauptordner). */
export const seiteHtml = (seite) => (seiteLesen(seite), `angebot/${seite}/index.html`);
export const SEITE = seiteHtml("kaufbegutachtung");
const KENNUNG = "[0-9a-f]{10}";
// index.html: href/src auf eigene .js/.css-Dateien unter /angebot/ und /leistungen/
// (leistungen/seiten.css ist das gemeinsame Stylesheet der Leistungsseiten).
const HTML_VERWEIS = new RegExp(`(\\b(?:href|src)=")(/(?:angebot|leistungen)/[\\w./-]+\\.(?:js|css))(?:\\?v=${KENNUNG})?(")`, "g");
// Module: statische Importe „from "./name.js"“ (der Notfall-Import „./paket.js?frisch=…“ bleibt unberührt).
const JS_VERWEIS = new RegExp(`(\\bfrom\\s*")(\\.{1,2}/[\\w./-]+\\.js)(?:\\?v=${KENNUNG})?(")`, "g");

const lf = (text) => text.replace(/\r\n/g, "\n");
/** Kurze Kennung eines Inhalts (unabhängig von CRLF/LF). */
export function kennung(text) {
  return createHash("sha256").update(lf(text), "utf8").digest("hex").slice(0, 10);
}

/**
 * Berechnet die Dateien aller Seiten (oder der genannten) mit aktuellen Kennungen, ohne
 * etwas zu schreiben. Gemeinsame Dateien (angebot/gemeinsam/) kommen einmal vor.
 * Ergebnis: Map absoluter Pfad → { alt, neu } für jede Datei, die Verweise enthält.
 */
export function versionenBerechnen(wurzel = WURZEL, seiten = Object.keys(SEITEN)) {
  const fassungen = new Map(); // Pfad → Inhalt mit aktuellen Kennungen
  const ergebnis = new Map();
  const fassung = (pfad, kette = []) => {
    if (fassungen.has(pfad)) return fassungen.get(pfad);
    if (kette.includes(pfad)) throw new Error(`Kreisverweis: ${[...kette, pfad].map((p) => relative(wurzel, p)).join(" → ")}`);
    if (!existsSync(pfad)) throw new Error(`Verweis auf fehlende Datei: ${relative(wurzel, pfad)}`);
    const alt = readFileSync(pfad, "utf8");
    // .html verweist absolut (ab Hauptordner), .js relativ zum eigenen Ordner; .css bleibt, wie es ist.
    const muster = pfad.endsWith(".html") ? HTML_VERWEIS : pfad.endsWith(".js") ? JS_VERWEIS : null;
    const ziel = (name) => (name.startsWith("/") ? resolve(wurzel, `.${name}`) : resolve(dirname(pfad), name));
    let neu = alt;
    if (muster && alt.match(muster)) {
      neu = alt.replace(muster, (_, vor, name, nach) => `${vor}${name}?v=${kennung(fassung(ziel(name), [...kette, pfad]))}${nach}`);
      ergebnis.set(pfad, { alt, neu });
    }
    fassungen.set(pfad, neu);
    return neu;
  };
  for (const seite of seiten) fassung(resolve(wurzel, seiteHtml(seite)));
  return ergebnis;
}

/** Dateien, deren Kennungen nicht zum aktuellen Inhalt passen (relative Pfade). */
export function versionenVeraltet(wurzel = WURZEL, seiten = undefined) {
  return [...versionenBerechnen(wurzel, seiten)].filter(([, x]) => x.alt !== x.neu).map(([p]) => relative(wurzel, p).replace(/\\/g, "/"));
}

/** Schreibt die aktuellen Kennungen in index.html und app.js. Gibt die geänderten Dateien zurück. */
export function versionenSetzen(wurzel = WURZEL, seiten = undefined) {
  const geaendert = [];
  for (const [pfad, x] of versionenBerechnen(wurzel, seiten)) {
    if (x.alt === x.neu) continue;
    schreiben(pfad, x.neu);
    geaendert.push(relative(wurzel, pfad).replace(/\\/g, "/"));
  }
  return geaendert;
}

/** Die vier privaten Links. */
export function links(schluessel, basis = ADRESSE) {
  return [
    { sprache: "Deutsch", objekt: "Wohnung", link: linkBauen({ basis, schluessel, objekt: "etw", sprache: "de" }) },
    { sprache: "Deutsch", objekt: "Haus", link: linkBauen({ basis, schluessel, objekt: "efh", sprache: "de" }) },
    { sprache: "Englisch", objekt: "Wohnung (flat)", link: linkBauen({ basis, schluessel, objekt: "etw", sprache: "en" }) },
    { sprache: "Englisch", objekt: "Haus (house)", link: linkBauen({ basis, schluessel, objekt: "efh", sprache: "en" }) },
  ];
}

/** Private_Links.md: Links und Anleitung (enthält den Schlüssel – nur außerhalb des Repositorys). */
export function linksDatei({ schluessel, datenPfad, schluesselPfad, linksPfad, seite = "kaufbegutachtung" }) {
  const zeilen = links(schluessel, adresseFuer(seite)).map((x) => `| ${x.sprache} | ${x.objekt} | ${x.link} |`);
  const opt = seite === "kaufbegutachtung" ? "" : ` --seite ${seite}`;
  return `# Private Links – ${seiteLesen(seite).titel}: Preise und Optionen

**Vertraulich.** Jeder Link enthält den Schlüssel (der Teil nach \`#k=\`). Wer den Link hat, sieht
Preise, Optionen, Hinweise und Unterlagenliste. Nur an Interessenten nach einer Anfrage schicken,
nie öffentlich posten und diese Datei nie ins Repository legen.

Die Links funktionieren erst, wenn der Pull Request mit der Angebotsseite gemergt und die Website
ausgeliefert ist (Workflow „Website ausliefern“).

| Sprache | Objekt | Link |
|---|---|---|
${zeilen.join("\n")}

Der Teil \`&o=wohnung\` oder \`&o=haus\` wählt nur vor, welches Objekt beim Öffnen gezeigt wird;
\`&l=de\` oder \`&l=en\` die Sprache. Beides lässt sich auf der Seite umschalten.

## Preise oder Texte geändert – neu verschlüsseln

1. \`inhalte.json\` ändern (Preise netto, Optionen, Regeln, Unterlagen, Texte).
2. Im Hauptordner des Repositorys ausführen:

   \`\`\`
   node tools/angebot_verschluesseln.mjs${opt} --daten "${datenPfad}" --schluessel "${schluesselPfad}"
   \`\`\`

3. Die geänderten Dateien \`angebot/${seite}/paket.js\`, \`index.html\` und \`app.js\` per Pull Request
   einreichen und mergen. (Das Werkzeug hat in \`index.html\` und \`app.js\` neue Versionskennungen gesetzt, damit
   Browser nicht die alte Fassung aus dem Zwischenspeicher zeigen.) Der Schlüssel bleibt gleich – alle verschickten Links funktionieren weiter und zeigen die neuen Preise.

## Schlüssel wechseln (z. B. wenn ein Link in falsche Hände geraten ist)

1. Neuen Schlüssel erzeugen (der alte wird überschrieben):

   \`\`\`
   node tools/angebot_verschluesseln.mjs --schluessel-erzeugen "${schluesselPfad}" --ueberschreiben
   \`\`\`

2. Neu verschlüsseln und diese Datei mit den neuen Links neu schreiben:

   \`\`\`
   node tools/angebot_verschluesseln.mjs${opt} --daten "${datenPfad}" --schluessel "${schluesselPfad}" --links "${linksPfad}"
   \`\`\`

3. \`paket.js\`, \`index.html\` und \`app.js\` per Pull Request einreichen und mergen. Danach funktionieren **alle alten Links nicht mehr**;
   wer noch einen alten Link hat, sieht nur den Hinweis „Dieser Link ist nicht vollständig“.
`;
}

function schreiben(pfad, inhalt) {
  mkdirSync(dirname(pfad), { recursive: true });
  writeFileSync(pfad, inhalt, { encoding: "utf8" });
}

function argumente(liste) {
  const a = { ueberschreiben: false, versionen: false, seite: "kaufbegutachtung" };
  for (let i = 0; i < liste.length; i += 1) {
    const name = liste[i];
    if (name === "--ueberschreiben") a.ueberschreiben = true;
    else if (name === "--versionen") a.versionen = true;
    else if (name === "--seite") {
      const wert = liste[i + 1];
      if (!wert || wert.startsWith("--")) throw new Error("--seite braucht einen Namen (kaufbegutachtung oder abnahme)");
      seiteLesen(wert);
      a.seite = wert;
      i += 1;
    }
    else if (["--daten", "--schluessel", "--ausgabe", "--links", "--schluessel-erzeugen"].includes(name)) {
      const wert = liste[i + 1];
      if (!wert || wert.startsWith("--")) throw new Error(`${name} braucht einen Pfad`);
      a[name.slice(2).replace(/-(\w)/g, (_, x) => x.toUpperCase())] = resolve(wert);
      i += 1;
    } else throw new Error(`Unbekannte Angabe: ${name}`);
  }
  return a;
}

function schluesselLesen(pfad) {
  if (!existsSync(pfad)) throw new Error(`Schlüsseldatei fehlt: ${pfad} (erst --schluessel-erzeugen ausführen)`);
  const text = readFileSync(pfad, "utf8").trim();
  const bytes = base64ZuBytes(text);
  if (!bytes || bytes.length !== 32 || !/^[A-Za-z0-9_-]{43}$/.test(text)) {
    throw new Error("Schlüsseldatei ungültig: erwartet werden 32 Bytes als Base64url (43 Zeichen).");
  }
  return text;
}

export async function main(liste = process.argv.slice(2)) {
  const a = argumente(liste);
  for (const [name, pfad] of [["--schluessel", a.schluessel], ["--schluessel-erzeugen", a.schluesselErzeugen],
    ["--daten", a.daten], ["--links", a.links]]) {
    if (pfad && imRepository(pfad)) {
      throw new Error(`${name}: ${pfad} liegt im Repository. Schlüssel, Klartext und Links gehören nach außerhalb.`);
    }
  }

  if (a.schluesselErzeugen) {
    if (existsSync(a.schluesselErzeugen) && !a.ueberschreiben) {
      throw new Error(`${a.schluesselErzeugen} gibt es schon. Mit --ueberschreiben ersetzen (alte Links werden ungültig).`);
    }
    schreiben(a.schluesselErzeugen, `${schluesselErzeugen()}\n`);
    console.log(`Neuer Schlüssel gespeichert: ${a.schluesselErzeugen} (Inhalt wird nicht angezeigt).`);
    if (!a.daten) return 0;
  }

  if (a.versionen && !a.daten) {
    const geaendert = versionenSetzen();
    console.log(geaendert.length ? `Versionskennungen neu gesetzt: ${geaendert.join(", ")}.` : "Versionskennungen sind aktuell.");
    return 0;
  }

  if (!a.daten || !a.schluessel) {
    throw new Error("Aufruf: [--seite kaufbegutachtung|abnahme] --daten <inhalte.json> --schluessel <schluessel.txt> [--ausgabe <paket.js>] [--links <Private_Links.md>]"
      + " oder --versionen");
  }
  const schluessel = schluesselLesen(a.schluessel);
  const inhalt = paketBauen(JSON.parse(readFileSync(a.daten, "utf8")), a.seite);
  const paket = await verschluesseln(inhalt, schluessel);
  const ausgabe = a.ausgabe || ausgabeFuer(a.seite);
  schreiben(ausgabe, paketDatei(paket, a.seite));
  const optionen = Object.keys(inhalt.optionen).length;
  console.log(`Paket geschrieben: ${imRepository(ausgabe) ? relative(WURZEL, ausgabe) : ausgabe} (${inhalt.regeln.length} Regeln, ${optionen} Optionen, `
    + `${Math.round(paket.daten.length / 1024)} KB verschlüsselt).`);
  if (ausgabe === ausgabeFuer(a.seite)) {
    const geaendert = versionenSetzen();
    if (geaendert.length) console.log(`Versionskennungen neu gesetzt: ${geaendert.join(", ")}.`);
  }
  if (a.links) {
    schreiben(a.links, linksDatei({ schluessel, datenPfad: a.daten, schluesselPfad: a.schluessel, linksPfad: a.links, seite: a.seite }));
    console.log(`Links geschrieben: ${a.links} (Inhalt wird nicht angezeigt).`);
  }
  return 0;
}

if (process.argv[1] && import.meta.url === pathToFileURL(resolve(process.argv[1])).href) {
  main().then((code) => process.exit(code)).catch((fehler) => {
    console.error(`FEHLER: ${fehler.message}`);
    process.exit(1);
  });
}
