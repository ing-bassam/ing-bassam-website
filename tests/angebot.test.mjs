// Tests für die privaten Angebotsseiten Kaufbegutachtung (angebot/kaufbegutachtung/) und
// Abnahme (angebot/abnahme/), ihren gemeinsamen Code (angebot/gemeinsam/) und das
// Werkzeug tools/angebot_verschluesseln.mjs.
//
// Alle Daten hier sind erfundene Beispiele mit einem Testschlüssel – der echte
// Schlüssel und die echten Inhalte (inhalte.json) liegen nie im Repository.
import test from "node:test";
import assert from "node:assert/strict";
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { pathToFileURL } from "node:url";
import {
  HOECHSTENS_HINWEISE, anfrage, aufAnfrage, auswahlFelder, aufzaehlung, bruttoCent, bytesZuBase64url, eingabeLesen, entschluesseln, euro, euroSpanne,
  fragmentAktion, hinweise, kostenlos, kurzfassung, linkBauen, linkLesen, nettoCent, optionBrutto, optionenGruppen, paketStufen, preisBerechnen, pruefumfang,
  schluesselErzeugen, schluesselForm, sprungZiel, unterlagen, verschluesseln, zuschlaegeFuer,
} from "../angebot/gemeinsam/angebot.js";
import { UI } from "../angebot/kaufbegutachtung/oberflaeche.js";
import { KONFIG as KONFIG_ABNAHME, UI as UI_ABNAHME } from "../angebot/abnahme/oberflaeche.js";
import { PAKET } from "../angebot/kaufbegutachtung/paket.js";
import { PAKET as PAKET_ABNAHME } from "../angebot/abnahme/paket.js";
import {
  SEITEN, WURZEL, adresseFuer, ausgabeFuer, imRepository, kennung, linksDatei, main, paketBauen, paketDatei, versionenSetzen, versionenVeraltet,
} from "../tools/angebot_verschluesseln.mjs";

// Testschlüssel: die Bytes 0, 1, 2, … 31 – nur für diese Tests.
const TESTSCHLUESSEL = bytesZuBase64url(Uint8Array.from({ length: 32 }, (_, i) => i));
const EUROBETRAG = /\d[\d.,]*\s?(?:€|EUR\b)|(?:€|\bEUR)\s?\d/;

const zweisprachig = (de, en = `${de} (EN)`) => ({ de, en });
const nameText = (name, text) => ({ de: { name, text }, en: { name: `${name} EN`, text: `${text} EN` } });
const regel = (id, kategorie, objekt, extra = {}) => ({
  id, kategorie, objekt, ...extra,
  de: { titel: `Titel ${id}`, text: `Erster Satz zu ${id}. Zweiter Satz, z. B. mit Abkürzung. Dritter Satz.` },
  en: { titel: `Title ${id}`, text: `First sentence on ${id}. Second sentence. Third sentence.` },
  quelle: { titel: `Quelle ${id}`, url: `https://example.org/${id}` },
});
const unterlage = (id, prio, extra = {}) => ({ id, prio, ...extra, de: `Unterlage ${id}`, en: `Document ${id}`, wo_de: "Verkäufer", wo_en: "Seller" });

const BEISPIEL = {
  stand: zweisprachig("Januar 2030", "January 2030"),
  mwst: 0.19,
  kontakt: { email: "test@example.org", telefon: "+49 30 000000" },
  pakete: {
    etw: {
      grund: { id: "grund_etw", netto: 600, ...nameText("Grundpaket Wohnung", "Begehung (ca. 2 Std., innen), Bericht mit Mängelliste, Fazit vor Ort.") },
      zuschlaege: [{ id: "gross_etw", netto: 110, auto: { flaeche_ab: 80.01 }, ...nameText("Groß", "Mehr Aufwand.") }],
      optionen: ["foto", "akte", "check", "messung"],
    },
    efh: {
      grund: { id: "grund_efh", netto: 1100, ...nameText("Grundpaket Haus", "Begehung, Bericht.") },
      zuschlaege: [
        { id: "keller", netto: 170, ...nameText("Keller", "Mehr Keller.") },
        { id: "gross_efh", netto: 210, auto: { flaeche_ab: 150.01 }, ...nameText("Groß", "Mehr Haus.") },
      ],
      optionen: ["foto_efh", "akte", "messung"],
    },
  },
  optionen: {
    foto: { netto: 130, ...nameText("Fotos Wohnung", "Bilder.") },
    foto_efh: { netto: 160, ...nameText("Fotos Haus", "Bilder.") },
    akte: { netto_von: 140, netto_bis: 210, ...nameText("Akte", "Nach Aufwand.") },
    check: { netto: 70, ...nameText("Check", "Prüfung.") },
    messung: { netto: 0, kostenlos: true, ...nameText("Messung", "Ohne Aufpreis.") },
  },
  eingaben: {
    heizung: [{ id: "gas", ...zweisprachig("Gas") }, { id: "oel", ...zweisprachig("Öl") }],
    nutzung: [{ id: "selbst", ...zweisprachig("Selbst") }, { id: "vermieten", ...zweisprachig("Vermieten") }],
    region: [{ id: "ost", ...zweisprachig("Ost") }, { id: "west", ...zweisprachig("West") }],
    schalter: { fertig: { objekt: "efh", ...zweisprachig("Fertighaus") } },
  },
  regeln: [
    regel("f1", "foerderung", "beide"),
    regel("r1", "pruefen", "beide", { bis: 2000 }),
    regel("r2", "pruefen", "beide", { bis: 2000 }),
    regel("r3", "pruefen", "beide", { bis: 2000, empfiehlt: ["akte"] }),
    regel("r4", "pruefen", "beide", { bis: 2000 }),
    regel("m1", "miete", "etw", { nutzung: ["vermieten"], empfiehlt: ["check"] }),
    regel("h1", "pruefen", "efh", { fertig: true }),
    regel("g1", "pruefen", "beide", { heizung: ["oel"] }),
    regel("p1", "pflicht", "beide", { bis: 1970 }),
  ],
  unterlagen: {
    etw: [unterlage("a", 2), unterlage("b", 1), unterlage("c", 1, { nutzung: ["vermieten"] }), unterlage("d", 3, { bis: 1970 })],
    efh: [unterlage("e", 1), unterlage("f", 2, { fertig: true })],
  },
  text: {
    de: {
      objekt_etw: "Eigentumswohnung", objekt_efh: "Einfamilienhaus", objekt_etw_unter: "mit WEG", objekt_efh_unter: "auch DHH",
      pauschal_etw: "Pauschal Wohnung.", pauschal_efh: "Pauschal Haus.", ausserhalb: "Außerhalb.", ablauf: [1, 2, 3, 4].map((n) => ({ t: `Schritt ${n}`, w: "bald", d: "Text." })),
      grenzen: ["Keine Öffnung."], beauftragen: "Erst Angebot, dann Auftrag.", rechtsstand: "Stand 2030", prio: { 1: "Muss", 2: "Soll", 3: "Kann" },
      qr_titel: "nicht gebraucht",
    },
    en: {
      objekt_etw: "Flat", objekt_efh: "House", objekt_etw_unter: "with WEG", objekt_efh_unter: "also semi",
      pauschal_etw: "Fixed flat.", pauschal_efh: "Fixed house.", ausserhalb: "Outside.", ablauf: [1, 2, 3, 4].map((n) => ({ t: `Step ${n}`, w: "soon", d: "Text." })),
      grenzen: ["No opening."], beauftragen: "Quote first.", rechtsstand: "As of 2030", prio: { 1: "Must", 2: "Should", 3: "Could" },
    },
  },
};

const DATEN = paketBauen(BEISPIEL);
const e = (roh) => eingabeLesen(roh, DATEN).eingabe;

// Zwei Pakete zum Festpreis: grund = Kompakt, komplett = Grundleistung plus Optionen aus „enthaelt“.
const MIT_PAKETEN = (() => {
  const d = JSON.parse(JSON.stringify(BEISPIEL));
  for (const [objekt, brutto, enthaelt] of [["etw", 1190, ["foto", "akte"]], ["efh", 1785, ["foto_efh"]]]) {
    const p = d.pakete[objekt];
    p.grund.de = { ...p.grund.de, paket: "Kompakt", fuer: "Für die Entscheidung." };
    p.grund.en = { ...p.grund.en, paket: "Compact", fuer: "For the decision." };
    p.komplett = {
      id: `komplett_${objekt}`, netto: brutto / 1.19, enthaelt,
      de: { paket: "Komplett", name: `Komplett ${objekt}`, fuer: "Für die Verhandlung." },
      en: { paket: "Complete", name: `Complete ${objekt}`, fuer: "For negotiating." },
    };
  }
  return d;
})();

test("Zwei Pakete: Komplett ist vorgewählt, Festpreis ohne Extras, Mail nennt Paket und Inhalt", () => {
  const daten = paketBauen(MIT_PAKETEN);
  const ein = (roh) => eingabeLesen(roh, daten).eingabe;
  assert.deepEqual(paketStufen(daten, "etw").map((x) => [x.stufe, x.brutto, x.dazu.map((o) => o.id)]),
    [["kompakt", 71400, []], ["komplett", 119000, ["foto", "akte"]]]);
  assert.equal(ein({ objekt: "etw" }).paket, "komplett");
  assert.equal(ein({ objekt: "etw", paket: "kompakt" }).paket, "kompakt");
  assert.equal(preisBerechnen(daten, ein({ objekt: "efh" })).brutto_bis, 178500);
  const kompakt = preisBerechnen(daten, ein({ objekt: "efh", paket: "kompakt" }));
  assert.deepEqual([kompakt.brutto_von, kompakt.posten.length, kompakt.posten[0].stufe], [130900, 1, "kompakt"]);
  const mail = anfrage({ daten, t: UI.de.mail, eingabe: ein({ objekt: "etw" }), sprache: "de" }).text;
  assert.match(mail, /- Komplett etw: 1\.190,00 €/);
  assert.match(mail, / {2}\+ Fotos Wohnung\n {2}\+ Akte/);
  const mailKompakt = anfrage({ daten, t: UI.de.mail, eingabe: ein({ objekt: "etw", paket: "kompakt" }), sprache: "de" }).text;
  assert.match(mailKompakt, /- Kompakt: Grundpaket Wohnung: 714,00 €/);
  // Ohne Komplett-Paket bleibt es beim Grundpaket.
  assert.equal(e({ objekt: "etw" }).paket, "kompakt");
  assert.deepEqual(paketStufen(DATEN, "etw").map((x) => x.stufe), ["kompakt"]);
});

test("Zwei Pakete: Paketbau prüft Preis, Inhalt und Texte von Komplett", () => {
  const d = JSON.parse(JSON.stringify(MIT_PAKETEN));
  d.pakete.etw.komplett.netto = 100;
  d.pakete.etw.komplett.enthaelt = ["gibtsnicht"];
  delete d.pakete.efh.grund.en.fuer;
  delete d.pakete.efh.komplett.de.name;
  assert.throws(() => paketBauen(d), (f) => ["komplett.netto", "Option gibtsnicht unbekannt", "efh.grund.en: paket/fuer",
    "efh.komplett.de: paket/name/fuer"].every((x) => f.message.includes(x)));
});

test("Prüfumfang: Komplett zählt seine Prüfpunkte auf, Mail nennt sie, Paketbau prüft die Stufe", () => {
  const d = JSON.parse(JSON.stringify(MIT_PAKETEN));
  const punkt = (stufe, t) => ({ stufe, de: { t, d: "" }, en: { t: `${t} en` } });
  d.pakete.etw.pruefumfang = [punkt("kompakt", "Keller"), punkt("komplett", "Dach"), punkt("komplett", "Fassade")];
  const daten = paketBauen(d);
  assert.deepEqual(pruefumfang(daten, "etw").map((x) => x.de.t), ["Keller", "Dach", "Fassade"]);
  assert.deepEqual(pruefumfang(daten, "efh"), []);
  assert.deepEqual(paketStufen(daten, "etw")[1].dazu.map((o) => o.de.name), ["Dach", "Fassade"]);
  const ein = eingabeLesen({ objekt: "etw" }, daten).eingabe;
  const mail = anfrage({ daten, t: UI.de.mail, eingabe: ein, sprache: "de" }).text;
  assert.match(mail, / {2}\+ Dach\n {2}\+ Fassade/);
  assert.doesNotMatch(mail, /\+ Fotos Wohnung/);
  d.pakete.etw.pruefumfang.push({ stufe: "extra", de: { t: "X" }, en: {} });
  assert.throws(() => paketBauen(d), (f) => f.message.includes("pruefumfang[3]: stufe") && f.message.includes("pruefumfang[3].en.t"));
});

// ------------------------------------------------------------ Paketbau

test("Paketbau ergänzt die Merkmale der Zuschläge und lässt Unnötiges weg", () => {
  assert.equal(DATEN.pakete.etw.zuschlaege[0].schalter, "maisonette");
  assert.equal(DATEN.pakete.efh.zuschlaege[0].schalter, "vollkeller");
  assert.equal(DATEN.pakete.efh.zuschlaege[1].schalter, "einlieger");
  assert.deepEqual(DATEN.eingaben.schalter.maisonette, { objekt: "etw", de: "Maisonette oder Dachgeschoss", en: "Maisonette or attic flat", preis: true });
  assert.equal(DATEN.eingaben.schalter.fertig.preis, undefined, "Merkmal ohne Preisbezug");
  assert.equal(DATEN.text.de.qr_titel, undefined);
  assert.deepEqual(DATEN.kontakt, { email: "test@example.org", telefon: "+49 30 000000" });
  // Die Quelle selbst bleibt unverändert.
  assert.equal(BEISPIEL.pakete.etw.zuschlaege[0].schalter, undefined);
});

test("Paketbau meldet alle Lücken auf einmal", () => {
  const kaputt = structuredClone(BEISPIEL);
  kaputt.mwst = 19;
  kaputt.regeln[0].kategorie = "werbung";
  kaputt.regeln[1].empfiehlt = ["gibtsnicht"];
  kaputt.pakete.etw.optionen.push("fehlt");
  kaputt.pakete.etw.zuschlaege.push({ id: "raetsel", netto: 10, ...nameText("X", "Y") });
  kaputt.regeln[2].quelle.url = "http://unsicher.example";
  kaputt.optionen.messung.netto = 50;
  kaputt.optionen.check.netto = 0;
  kaputt.optionen.check.kostenlos = "ja";
  assert.throws(() => paketBauen(kaputt), (fehler) => {
    for (const teil of ["mwst", "Kategorie werbung", "unbekannte Option gibtsnicht", "Option fehlt unbekannt",
      "Zuschlag raetsel: weder Wohnfläche noch Merkmal", "https://", "Option messung: kostenlos, aber mit Preis",
      "Option check: kostenlos muss true oder false sein"]) {
      assert.ok(fehler.message.includes(teil), teil);
    }
    return true;
  });
});

test("Paketbau: Festpreis-Zeile je Objektart ist Pflicht, ein Stundensatz gelangt nicht ins Paket", () => {
  assert.equal(DATEN.text.de.pauschal_etw, "Pauschal Wohnung.");
  assert.equal(DATEN.text.en.pauschal_efh, "Fixed house.");
  const ohne = structuredClone(BEISPIEL);
  delete ohne.text.de.pauschal_efh;
  assert.throws(() => paketBauen(ohne), /text\.de\.pauschal_efh fehlt/);
  // Steht in der Quelle noch ein Stundensatz, zeigt die Seite ihn trotzdem nicht.
  const mitSatz = paketBauen({ ...structuredClone(BEISPIEL), stundensatz_netto: 55 });
  assert.equal(mitSatz.stundensatz_netto, undefined);
  assert.ok(!JSON.stringify(mitSatz).includes("stundensatz"));
});

test("Extras in Gruppen: Überschrift je Gruppe, Reihenfolge wie im Paket; ohne Gruppen eine Liste", () => {
  const kurz = (gruppen) => gruppen.map((g) => [g.id, g.titel, g.optionen.map((o) => o.id)]);
  assert.deepEqual(kurz(optionenGruppen(DATEN, "etw")), [["", "", ["foto", "akte", "check", "messung"]]]);
  assert.equal(DATEN.text.de.gruppen, undefined, "ohne Gruppen keine Überschriften im Paket");

  const quelle = structuredClone(BEISPIEL);
  for (const id of ["foto", "foto_efh"]) quelle.optionen[id].gruppe = "bild";
  for (const id of ["akte", "check", "messung"]) quelle.optionen[id].gruppe = "amt";
  quelle.text.de.gruppen = { bild: "Bilder", amt: "Ämter" };
  quelle.text.en.gruppen = { bild: "Pictures", amt: "Authorities" };
  const daten = paketBauen(quelle);
  assert.deepEqual(kurz(optionenGruppen(daten, "etw")), [["bild", "Bilder", ["foto"]], ["amt", "Ämter", ["akte", "check", "messung"]]]);
  assert.deepEqual(kurz(optionenGruppen(daten, "efh", "en")), [["bild", "Pictures", ["foto_efh"]], ["amt", "Authorities", ["akte", "messung"]]]);

  // Das Werkzeug meldet eine fehlende Überschrift und Gruppen, die nicht hintereinander stehen.
  const kaputt = structuredClone(quelle);
  delete kaputt.text.en.gruppen.amt;
  kaputt.pakete.etw.optionen = ["akte", "foto", "check", "messung"];
  assert.throws(() => paketBauen(kaputt), (fehler) => {
    for (const teil of ["Option akte: Überschrift der Gruppe amt fehlt (text.en.gruppen)",
      "pakete.etw: Extras derselben Gruppe müssen hintereinander stehen"]) {
      assert.ok(fehler.message.includes(teil), teil);
    }
    assert.ok(!fehler.message.includes("pakete.efh: Extras derselben Gruppe"), "Haus ist in Ordnung");
    return true;
  });
});

// ------------------------------------------------- Ver- und Entschlüsselung

test("Verschlüsseln und über die Seitenlogik entschlüsseln", async () => {
  const paket = await verschluesseln(DATEN, TESTSCHLUESSEL);
  assert.equal(paket.v, 1);
  assert.ok(!paket.daten.includes("Grundpaket"), "kein Klartext im Chiffrat");
  assert.deepEqual(await entschluesseln(paket, TESTSCHLUESSEL), DATEN);
  // Jede Verschlüsselung bekommt einen neuen Zufallswert (IV).
  const nochmal = await verschluesseln(DATEN, TESTSCHLUESSEL);
  assert.notEqual(nochmal.iv, paket.iv);
  assert.notEqual(nochmal.daten, paket.daten);
});

test("Falscher, fehlender oder kaputter Schlüssel ergibt nichts", async () => {
  const paket = await verschluesseln(DATEN, TESTSCHLUESSEL);
  assert.equal(await entschluesseln(paket, schluesselErzeugen()), null);
  assert.equal(await entschluesseln(paket, ""), null);
  assert.equal(await entschluesseln(paket, TESTSCHLUESSEL.slice(0, 20)), null);
  assert.equal(await entschluesseln(paket, "nicht base64 !!"), null);
  const veraendert = { ...paket, daten: (paket.daten[0] === "A" ? "B" : "A") + paket.daten.slice(1) };
  assert.equal(await entschluesseln(veraendert, TESTSCHLUESSEL), null, "manipuliertes Chiffrat");
  assert.equal(await entschluesseln({ ...paket, v: 2 }, TESTSCHLUESSEL), null);
  await assert.rejects(() => verschluesseln(DATEN, "zu-kurz"));
});

test("Ausgeliefertes paket.js hat das erwartete Format und ist ohne Schlüssel nicht lesbar", async () => {
  for (const paket of [PAKET, PAKET_ABNAHME]) {
    assert.deepEqual(Object.keys(paket).sort(), ["daten", "iv", "v"]);
    assert.equal(paket.v, 1);
    assert.match(paket.iv, /^[A-Za-z0-9+/]{16}$/);
    assert.match(paket.daten, /^[A-Za-z0-9+/]+={0,2}$/);
    assert.equal(await entschluesseln(paket, TESTSCHLUESSEL), null);
  }
  assert.notEqual(PAKET_ABNAHME.daten, PAKET.daten, "jede Seite hat ihr eigenes Paket");
});

test("Schlüssel ist zufällig, 32 Bytes, Base64url", () => {
  const a = schluesselErzeugen();
  assert.match(a, /^[A-Za-z0-9_-]{43}$/);
  assert.notEqual(a, schluesselErzeugen());
});

// ------------------------------------------------------------------ Link

test("Link: Schlüssel, Objektart und Sprache aus dem Teil nach #", () => {
  assert.deepEqual(linkLesen(`#k=${TESTSCHLUESSEL}&o=haus&l=en`), { schluessel: TESTSCHLUESSEL, objekt: "efh", sprache: "en" });
  assert.deepEqual(linkLesen("#k=abc&o=wohnung&l=de"), { schluessel: "abc", objekt: "etw", sprache: "de" });
  assert.deepEqual(linkLesen("#k=abc&o=house"), { schluessel: "abc", objekt: "efh", sprache: null });
  assert.deepEqual(linkLesen("#o=flat&l=fr"), { schluessel: "", objekt: "etw", sprache: null });
  assert.deepEqual(linkLesen(""), { schluessel: "", objekt: null, sprache: null });
  const link = linkBauen({ basis: "https://ing-bassam.de/angebot/kaufbegutachtung/", schluessel: TESTSCHLUESSEL, objekt: "efh", sprache: "en" });
  assert.equal(link, `https://ing-bassam.de/angebot/kaufbegutachtung/#k=${TESTSCHLUESSEL}&o=haus&l=en`);
  assert.deepEqual(linkLesen(new URL(link).hash), { schluessel: TESTSCHLUESSEL, objekt: "efh", sprache: "en" });
});

test("Schlüsselform: 43 Zeichen Base64url (32 Bytes), sonst nicht", () => {
  assert.equal(schluesselForm(TESTSCHLUESSEL), true);
  assert.equal(schluesselForm(schluesselErzeugen()), true);
  for (const falsch of ["", "abc", `${TESTSCHLUESSEL}A`, TESTSCHLUESSEL.slice(1), `${TESTSCHLUESSEL.slice(0, 42)}+`, null, undefined]) {
    assert.equal(schluesselForm(falsch), false, String(falsch));
  }
});

test("Sprungziel: nur einfache Abschnittsnamen nach #", () => {
  assert.equal(sprungZiel("#senden"), "senden");
  assert.equal(sprungZiel("#inhalt"), "inhalt");
  assert.equal(sprungZiel("#preis"), "preis");
  assert.equal(sprungZiel("#"), null);
  assert.equal(sprungZiel(""), null);
  assert.equal(sprungZiel("senden"), null);
  assert.equal(sprungZiel(`#k=${TESTSCHLUESSEL}&o=haus&l=de`), null);
  assert.equal(sprungZiel("#%E4%"), null, "kaputte Kodierung");
});

// Fehler (Oktober 2026, live): Ein Klick auf „Angebot anfordern“ (damals „Auswahl senden“, href="#senden") ersetzte den Teil
// nach „#“ samt Schlüssel; der hashchange-Handler startete neu und zeigte „Dieser Link ist nicht
// vollständig“. fragmentAktion entscheidet jetzt, was bei einer Änderung passiert.
test("Fragment: „Angebot anfordern“ und Skip-Link auf geöffneter Seite stellen den Link wieder her", () => {
  const offen = { schluessel: TESTSCHLUESSEL, geoeffnet: true };
  assert.deepEqual(fragmentAktion("#senden", offen), { aktion: "wiederherstellen", ziel: "senden" });
  assert.deepEqual(fragmentAktion("#inhalt", offen), { aktion: "wiederherstellen", ziel: "inhalt" });
  assert.deepEqual(fragmentAktion("", offen), { aktion: "wiederherstellen", ziel: null });
  assert.deepEqual(fragmentAktion("#", offen), { aktion: "wiederherstellen", ziel: null });
  assert.deepEqual(fragmentAktion("#o=haus&l=en", offen), { aktion: "wiederherstellen", ziel: null }, "o/l ohne k");
  assert.deepEqual(fragmentAktion("#k=abc&o=haus", offen), { aktion: "wiederherstellen", ziel: null }, "kaputter Schlüssel");

  // Ablauf wie im Browser: Link geöffnet, Klick auf „Angebot anfordern“ setzt „#senden“,
  // die Seite schreibt den alten Teil nach „#“ zurück (history.replaceState).
  const vorher = linkBauen({ schluessel: TESTSCHLUESSEL, objekt: "efh", sprache: "de" });
  assert.equal(fragmentAktion(vorher, offen).aktion, "behalten");
  const { aktion, ziel } = fragmentAktion("#senden", offen);
  assert.deepEqual([aktion, ziel], ["wiederherstellen", "senden"]);
  const nachher = linkBauen({ schluessel: TESTSCHLUESSEL, objekt: "efh", sprache: "de" });
  assert.equal(nachher, vorher);
  assert.deepEqual(linkLesen(nachher), { schluessel: TESTSCHLUESSEL, objekt: "efh", sprache: "de" });
});

test("Fragment: gleicher Schlüssel bleibt, nur ein anderer gültiger Schlüssel startet neu", () => {
  const offen = { schluessel: TESTSCHLUESSEL, geoeffnet: true };
  assert.equal(fragmentAktion(`#k=${TESTSCHLUESSEL}&o=haus&l=en`, offen).aktion, "behalten");
  assert.equal(fragmentAktion(`#k=${TESTSCHLUESSEL}`, offen).aktion, "behalten");
  assert.equal(fragmentAktion(`#k=${schluesselErzeugen()}&o=wohnung&l=de`, offen).aktion, "starten");
  // Noch nicht geöffnet (z. B. erst ein unvollständiger Link, dann der richtige): immer neu starten.
  for (const fragment of ["", "#senden", `#k=${TESTSCHLUESSEL}`]) {
    assert.equal(fragmentAktion(fragment, { schluessel: "", geoeffnet: false }).aktion, "starten", fragment);
  }
});

test("Fragment: Objekt- und Sprachumschalter behalten den Schlüssel", () => {
  for (const objekt of ["etw", "efh"]) {
    for (const sprache of ["de", "en"]) {
      const fragment = linkBauen({ schluessel: TESTSCHLUESSEL, objekt, sprache });
      assert.deepEqual(linkLesen(fragment), { schluessel: TESTSCHLUESSEL, objekt, sprache });
      assert.equal(fragmentAktion(fragment, { schluessel: TESTSCHLUESSEL, geoeffnet: true }).aktion, "behalten");
    }
  }
});

test("Seite: interne Sprünge werden abgefangen, Sprungziele sind fokussierbar", () => {
  const app = readFileSync(join(WURZEL, "angebot", "gemeinsam", "seite.js"), "utf8");
  for (const seite of Object.keys(SEITEN)) {
    const html = readFileSync(join(WURZEL, "angebot", seite, "index.html"), "utf8");
    assert.ok(html.includes('<a class="skip-link" href="#inhalt">'), seite);
    assert.ok(html.includes('<main id="inhalt" tabindex="-1">'), seite);
  }
  assert.ok(app.includes(`closest('a[href^="#"]')`), "Klick auf interne Links wird abgefangen");
  assert.ok(app.includes("ereignis.preventDefault()"));
  assert.ok(app.includes("scrollIntoView"));
  assert.match(app, /addEventListener\("hashchange"[\s\S]*?fragmentAktion\(/, "hashchange entscheidet über fragmentAktion");
  assert.ok(app.includes("if (!schluessel) return;"), "adresseMerken schreibt nie einen Link ohne Schlüssel");
});

// ------------------------------------------------------------------ Preis

test("Beträge: Brutto aus Netto in Cent, deutsches und englisches Format", () => {
  assert.equal(bruttoCent(1000, 0.19), 119000);
  assert.equal(bruttoCent(55, 0.19), 6545);
  assert.equal(bruttoCent(12.34, 0.19), 1468, "auf Cent gerundet");
  assert.equal(bruttoCent(300, 0.19), 35700);
  assert.equal(nettoCent(119000, 0.19), 100000);
  assert.equal(nettoCent(60000, 0.19), 50420, "600 / 1,19 = 504,20");
  assert.equal(euro(119000, "de"), "1.190,00 €");
  assert.equal(euro(119000, "en"), "€1,190.00");
  assert.equal(euroSpanne(16660, 24990, "de"), "166,60 – 249,90 €");
  assert.equal(euroSpanne(16660, 24990, "en"), "€166.60 – €249.90");
  assert.equal(euroSpanne(100, 100, "de"), "1,00 €");
});

test("Preis Wohnung: Grundpaket, Zuschlag über Fläche, Extras mit Spanne", () => {
  const nur = preisBerechnen(DATEN, e({ objekt: "etw" }));
  assert.equal(nur.brutto_von, 71400);
  assert.equal(nur.spanne, false);
  assert.deepEqual(nur.posten.map((p) => p.id), ["grund_etw"]);

  const ein = e({ objekt: "etw", flaeche: "90" });
  const p = preisBerechnen(DATEN, ein, ["foto", "akte", "foto_efh"]);
  assert.deepEqual(p.posten.map((x) => x.id), ["grund_etw", "gross_etw", "foto", "akte"], "foto_efh gehört zum Haus");
  assert.equal(p.netto_von, 98000);
  assert.equal(p.netto_bis, 105000);
  assert.equal(p.brutto_von, 116620);
  assert.equal(p.brutto_bis, 124950);
  assert.equal(p.ust_von, 18620);
  assert.equal(p.spanne, true);
  assert.equal(p.mwst_prozent, 19);
  assert.equal(p.posten.reduce((s, x) => s + x.brutto_bis, 0), p.brutto_bis, "Summe der Posten = Gesamtbrutto");
  assert.equal(p.netto_von + p.ust_von, p.brutto_von);
  assert.deepEqual(p.anteile, { grund: 71400, zuschlag: 13090, option: 40460 });
  assert.deepEqual(p.anteile_von, { grund: 71400, zuschlag: 13090, option: 32130 });
  assert.equal(zuschlaegeFuer(DATEN, ein)[0].grund, "flaeche");
  // Genau an der Grenze (80 m²) noch kein Zuschlag; Merkmal Maisonette löst ihn aus.
  assert.equal(zuschlaegeFuer(DATEN, e({ objekt: "etw", flaeche: "80" }))[0].aktiv, false);
  const maisonette = zuschlaegeFuer(DATEN, e({ objekt: "etw", schalter: { maisonette: true } }))[0];
  assert.deepEqual([maisonette.aktiv, maisonette.grund], [true, "schalter"]);
});

test("Preis Haus: Merkmale Vollkeller und Einliegerwohnung, Merkmale nur für ihre Objektart", () => {
  const haus = e({ objekt: "efh", schalter: { vollkeller: true, einlieger: true, maisonette: true } });
  assert.equal(haus.schalter.maisonette, false, "Maisonette gibt es nur bei Wohnungen");
  const p = preisBerechnen(DATEN, haus, []);
  assert.deepEqual(p.posten.map((x) => x.id), ["grund_efh", "keller", "gross_efh"]);
  assert.equal(p.brutto_von, 176120);
  assert.equal(euro(p.brutto_von, "de"), "1.761,20 €");
});

test("Runde Endpreise: ungerundeter Nettopreis (600 / 1,19) ergibt genau 600,00 €", () => {
  const rund = structuredClone(BEISPIEL);
  rund.pakete.efh.grund.netto = 600 / 1.19;
  rund.pakete.etw.grund.netto = 400 / 1.19;
  rund.optionen.akte = { netto: 300, ...nameText("Bauakte", "Festpreis.") };
  const daten = paketBauen(rund);
  const ein = (roh) => eingabeLesen(roh, daten).eingabe;

  const wohnung = preisBerechnen(daten, ein({ objekt: "etw" }));
  assert.equal(euro(wohnung.brutto_von, "de"), "400,00 €");
  assert.deepEqual([wohnung.netto_von, wohnung.ust_von], [33613, 6387]);
  const haus = preisBerechnen(daten, ein({ objekt: "efh" }));
  assert.equal(euro(haus.brutto_von, "de"), "600,00 €");
  assert.equal(euro(haus.brutto_von, "en"), "€600.00");
  assert.deepEqual([haus.netto_von, haus.ust_von], [50420, 9580]);

  // Bauakte mit Festpreis: 300 € netto = 357,00 € brutto, keine Spanne
  assert.deepEqual(optionBrutto(daten.optionen.akte, daten.mwst), [35700, 35700]);
  const mitAkte = preisBerechnen(daten, ein({ objekt: "efh" }), ["akte"]);
  assert.equal(euro(mitAkte.brutto_von, "de"), "957,00 €");
  assert.equal(mitAkte.spanne, false);
  assert.deepEqual([mitAkte.netto_von, mitAkte.ust_von], [80420, 15280]);
  assert.equal(euroSpanne(mitAkte.brutto_von, mitAkte.brutto_bis, "de"), "957,00 €");
  const mail = anfrage({ daten, t: UI.de.mail, eingabe: ein({ objekt: "efh" }), gewaehlt: ["akte"], sprache: "de" });
  assert.ok(mail.text.includes("- Grundpaket Haus: 600,00 €"));
  assert.ok(mail.text.includes("- Bauakte: 357,00 €"));
  assert.ok(mail.text.includes("Gesamtpreis inkl. 19 % USt: 957,00 €"));

  // Jeder runde Endpreis von 1 bis 3.000 € kommt exakt heraus (keine Rechenungenauigkeit).
  for (let endpreis = 1; endpreis <= 3000; endpreis += 1) {
    assert.equal(bruttoCent(endpreis / 1.19, 0.19), endpreis * 100, `${endpreis} €`);
  }
});

test("Kostenlose Extras: an- und abwählbar, „kostenlos“ statt Betrag, Summe bleibt gleich", () => {
  assert.equal(kostenlos(DATEN.optionen.messung), true);
  assert.equal(kostenlos({ netto: 0 }), true, "Nettopreis 0 reicht");
  assert.equal(kostenlos({ netto: 70 }), false);
  assert.equal(kostenlos({ netto_von: 140, netto_bis: 210 }), false);
  assert.deepEqual(optionBrutto(DATEN.optionen.messung, DATEN.mwst), [0, 0]);

  for (const objekt of ["etw", "efh"]) {
    const ohne = preisBerechnen(DATEN, e({ objekt }), []);
    const mit = preisBerechnen(DATEN, e({ objekt }), ["messung"]);
    assert.equal(mit.brutto_von, ohne.brutto_von, objekt);
    assert.equal(mit.netto_von, ohne.netto_von, objekt);
    assert.equal(mit.spanne, false);
    const posten = mit.posten.find((x) => x.id === "messung");
    assert.deepEqual([posten.kostenlos, posten.brutto_von, posten.brutto_bis], [true, 0, 0]);
    assert.equal(mit.anteile.option, 0);
  }
  assert.equal(preisBerechnen(DATEN, e({ objekt: "etw" }), ["foto"]).posten.find((x) => x.id === "foto").kostenlos, false);

  const de = anfrage({ daten: DATEN, t: UI.de.mail, eingabe: e({ objekt: "etw" }), gewaehlt: ["messung"], sprache: "de" });
  assert.ok(de.text.includes("- Messung: kostenlos"));
  assert.ok(de.text.includes("Gesamtpreis inkl. 19 % USt: 714,00 €"));
  const en = anfrage({ daten: DATEN, t: UI.en.mail, eingabe: e({ objekt: "efh" }), gewaehlt: ["messung"], sprache: "en" });
  assert.ok(en.text.includes("- Messung EN: free of charge"));
  assert.equal(UI.de.kostenlos, "kostenlos");
  assert.equal(UI.en.kostenlos, "free of charge");
});

test("Eingaben: ungültige Zahlen werden als Fehler gemeldet und nicht verwendet", () => {
  const { eingabe, fehler } = eingabeLesen({ objekt: "etw", flaeche: "5", baujahr: "19,5", heizung: "kohle" }, DATEN);
  assert.deepEqual(fehler, { flaeche: true, baujahr: true });
  assert.equal(eingabe.flaeche, null);
  assert.equal(eingabe.baujahr, null);
  assert.equal(eingabe.heizung, "");
  assert.equal(eingabeLesen({ flaeche: "85,5" }, DATEN).eingabe.flaeche, 85.5);
});

// ------------------------------------------------- Hinweise und Unterlagen

test("Hinweise: höchstens sechs, Pflichten zuerst, dann Vermietung, dann Prüfschwerpunkte", () => {
  const h = hinweise(DATEN, e({ objekt: "etw", baujahr: "1960", nutzung: "vermieten", heizung: "oel" }), "de");
  assert.deepEqual(h.alle.map((x) => x.id), ["p1", "m1", "r1", "r2", "r3", "r4", "g1", "f1"]);
  assert.equal(h.kompakt.length, HOECHSTENS_HINWEISE);
  assert.deepEqual(h.kompakt.map((x) => x.id), ["p1", "m1", "r1", "r2", "r3", "r4"]);
  assert.equal(h.anzahl, 8);
  assert.deepEqual([...h.empfohlen].sort(), ["akte", "check"]);
  assert.equal(h.alle[0].kurz, "Erster Satz zu p1. Zweiter Satz, z. B. mit Abkürzung.");
  assert.deepEqual(h.alle[0].quelle, { titel: "Quelle p1", url: "https://example.org/p1" });
  // Ohne Baujahr: keine Regeln mit Baujahr-Grenze; Hausregel nur mit Merkmal.
  assert.deepEqual(hinweise(DATEN, e({ objekt: "efh" })).alle.map((x) => x.id), ["f1"]);
  assert.deepEqual(hinweise(DATEN, e({ objekt: "efh", schalter: { fertig: true } })).alle.map((x) => x.id), ["h1", "f1"]);
  assert.equal(hinweise(DATEN, e({ objekt: "etw" }), "en").alle[0].titel, "Title f1");
});

test("Hinweise: befristete entfallen nach dem letzten Geltungstag, Ausschluss nach Lage nur bei passender Angabe", () => {
  const daten = paketBauen({
    ...structuredClone(BEISPIEL),
    regeln: [
      regel("b1", "pflicht", "beide", { gilt_bis: "2030-12-31" }),
      regel("n1", "miete", "beide", { nicht_region: ["ost"] }),
      regel("o1", "miete", "beide", { region: ["ost"] }),
    ],
  });
  const ids = (roh) => hinweise(daten, eingabeLesen(roh, daten).eingabe).alle.map((x) => x.id);
  assert.deepEqual(ids({ heute: "2030-12-31" }), ["b1", "n1"], "am letzten Tag noch sichtbar, ohne Lage kein Ausschluss");
  assert.deepEqual(ids({ heute: "2031-01-01" }), ["n1"], "am Tag danach entfallen");
  assert.deepEqual(ids({ heute: "2031-01-01", region: "west" }), ["n1"]);
  assert.deepEqual(ids({ heute: "2031-01-01", region: "ost" }), ["o1"], "bei der ausgeschlossenen Lage nur die eigene Fassung");
  // Ohne Vorgabe zählt das heutige Datum; eine unbrauchbare Vorgabe wird übergangen.
  assert.match(eingabeLesen({}, daten).eingabe.heute, /^\d{4}-\d{2}-\d{2}$/);
  assert.match(eingabeLesen({ heute: "morgen" }, daten).eingabe.heute, /^\d{4}-\d{2}-\d{2}$/);
  // Tippfehler in der Quelle fallen beim Paketbau auf.
  const kaputt = structuredClone(BEISPIEL);
  kaputt.regeln[0].gilt_bis = "31.12.2030";
  kaputt.regeln[1].nicht_region = ["mond"];
  assert.throws(() => paketBauen(kaputt), (fehler) => {
    for (const teil of ["gilt_bis muss ein Datum JJJJ-MM-TT sein", "nicht_region mond unbekannt"]) assert.ok(fehler.message.includes(teil), teil);
    return true;
  });
});

test("Hinweise: vor stellt eine Regel direkt vor eine andere, in kompakter und voller Ansicht", () => {
  const sechs = ["p1", "p2", "p3", "p4", "p5", "p6"].map((id) => regel(id, "pflicht", "beide"));
  const daten = paketBauen({
    ...structuredClone(BEISPIEL),
    regeln: [
      ...sechs,
      regel("x1", "pruefen", "efh"),
      regel("r1", "pruefen", "beide", { vor: "p3" }),
      regel("r2", "pruefen", "beide"),
      regel("r3", "pruefen", "beide", { vor: "x1" }),
    ],
  });
  const h = (objekt) => hinweise(daten, eingabeLesen({ objekt }, daten).eingabe);
  assert.deepEqual(h("efh").alle.map((x) => x.id), ["p1", "p2", "r1", "p3", "p4", "p5", "p6", "r3", "x1", "r2"]);
  assert.deepEqual(h("efh").kompakt.map((x) => x.id), ["p1", "p2", "r1", "p3", "p4", "p5"], "kompakt ist der Anfang der vollen Liste");
  assert.equal(h("efh").anzahl, 10);
  // Passt die Zielregel nicht, bleibt die Regel an ihrem üblichen Platz.
  assert.deepEqual(h("etw").alle.map((x) => x.id), ["p1", "p2", "r1", "p3", "p4", "p5", "p6", "r2", "r3"]);
  // Unbekannte oder eigene Zielregel fällt beim Paketbau auf.
  const kaputt = structuredClone(BEISPIEL);
  kaputt.regeln[0].vor = "gibtsnicht";
  kaputt.regeln[1].vor = kaputt.regeln[1].id;
  assert.throws(() => paketBauen(kaputt), (fehler) => {
    for (const teil of ["vor unbekannte Regel gibtsnicht", `vor unbekannte Regel ${kaputt.regeln[1].id}`]) assert.ok(fehler.message.includes(teil), teil);
    return true;
  });
});

test("Kurzfassung: zwei Sätze, Abkürzungen beenden keinen Satz", () => {
  assert.equal(kurzfassung("Eins. Zwei. Drei."), "Eins. Zwei.");
  assert.equal(kurzfassung("Bis 01.02.2030 gilt es, z. B. für Öfen. Danach nicht. Rest."), "Bis 01.02.2030 gilt es, z. B. für Öfen. Danach nicht.");
  assert.equal(kurzfassung("Ca. 2 Std. Arbeit, ca. 10 € Gebühr. Zweiter. Dritter."), "Ca. 2 Std. Arbeit, ca. 10 € Gebühr. Zweiter.");
  assert.equal(kurzfassung("Nur ein Satz."), "Nur ein Satz.");
  assert.equal(kurzfassung("First, e.g. this. Second. Third.", 1), "First, e.g. this.");
});

test("Unterlagen nach Priorität, Bedingungen wie bei den Hinweisen", () => {
  assert.deepEqual(unterlagen(DATEN, e({ objekt: "etw" })).map((u) => u.id), ["b", "a"]);
  assert.deepEqual(unterlagen(DATEN, e({ objekt: "etw", baujahr: "1960", nutzung: "vermieten" })).map((u) => u.id), ["b", "c", "a", "d"]);
  assert.deepEqual(unterlagen(DATEN, e({ objekt: "efh", schalter: { fertig: true } }), "en")[1], { id: "f", prio: 2, text: "Document f", wo: "Seller" });
});

test("Leistungsumfang als Aufzählung, Kommas in Klammern bleiben zusammen", () => {
  assert.deepEqual(aufzaehlung("Begehung (ca. 2 Std., innen), Bericht mit Mängelliste, fazit vor Ort."),
    ["Begehung (ca. 2 Std., innen)", "Bericht mit Mängelliste", "Fazit vor Ort"]);
  // „…, soweit zugänglich“ schränkt ein und bleibt beim Punkt davor.
  assert.deepEqual(aufzaehlung("Vorbereitung, Begehung vom Dach bis zum Keller, soweit zugänglich (ca. 4–5 Std.), mündliches Fazit vor Ort."),
    ["Vorbereitung", "Begehung vom Dach bis zum Keller, soweit zugänglich (ca. 4–5 Std.)", "Mündliches Fazit vor Ort"]);
});

// ---------------------------------------------------------------- E-Mail

test("E-Mail „Angebot anfordern“: Auswahl, Gesamtpreis brutto, Unterlagen, Bitte um verbindliches Angebot", () => {
  const ein = e({ objekt: "etw", flaeche: "90", baujahr: "1960", nutzung: "vermieten" });
  const m = anfrage({
    daten: DATEN, t: UI.de.mail, eingabe: ein, gewaehlt: ["foto", "akte"], vorhanden: ["b"],
    felder: { adresse: "Musterstraße 1, Berlin", termin: "ab Montag", notar: "15. Dezember" }, sprache: "de",
  });
  assert.equal(m.betreff, "Kaufbegutachtung – meine Auswahl: Eigentumswohnung, Musterstraße 1, Berlin");
  for (const teil of [
    "Objekt: Eigentumswohnung", "Wohnfläche: 90 m²", "Baujahr: 1960", "Nutzung: Vermieten",
    "- Grundpaket Wohnung: 714,00 €", "- Zuschlag: Groß: 130,90 €", "- Akte: 166,60 – 249,90 €",
    "Gesamtpreis inkl. 19 % USt: 1.166,20 – 1.249,50 €", "Wunschtermin: ab Montag", "Notartermin: 15. Dezember",
    "Diese Unterlagen liegen vor (im Anhang):\n- Unterlage b", "Noch fehlende unverzichtbare Unterlagen:\n- Unterlage c",
    "Bitte senden Sie mir das verbindliche Angebot mit Bedingungen und Widerrufsbelehrung.",
  ]) {
    assert.ok(m.text.includes(teil), teil);
  }
  assert.ok(m.href.startsWith("mailto:test@example.org?subject="));
  assert.ok(m.href.includes("%0D%0A"), "Zeilenumbrüche als CRLF");
  assert.equal(decodeURIComponent(m.href.split("&body=")[1]), m.text.replace(/\n/g, "\r\n"));

  const en = anfrage({ daten: DATEN, t: UI.en.mail, eingabe: e({ objekt: "efh" }), sprache: "en" });
  assert.ok(en.text.includes("Total price incl. 19% VAT: €1,309.00"));
  assert.ok(en.text.includes("Please send me the binding quote with your terms and information on the right of withdrawal."));
});

test("E-Mail bleibt unter der Längengrenze", () => {
  const lang = structuredClone(DATEN);
  lang.unterlagen.etw = Array.from({ length: 30 }, (_, i) => unterlage(`x${i}`, 1));
  for (const u of lang.unterlagen.etw) u.de = `Sehr lange Unterlage ${u.id} `.repeat(8);
  const m = anfrage({
    daten: lang, t: UI.de.mail, eingabe: eingabeLesen({ objekt: "etw" }, lang).eingabe, gewaehlt: ["foto", "akte", "check"],
    vorhanden: ["x1", "x2", "x3"], felder: { adresse: "A".repeat(500), termin: "B".repeat(500) }, sprache: "de", grenze: 1800,
  });
  assert.ok(m.laenge <= 1800, `Länge ${m.laenge}`);
  assert.match(m.text, /… und \d+ weitere/);
  assert.ok(m.text.includes("Bitte senden Sie mir das verbindliche Angebot"));
});

// ------------------------------------------------------------ Oberfläche

function schluesselPfade(knoten, pfad = "") {
  if (typeof knoten !== "object" || knoten === null) return [pfad];
  return Object.entries(knoten).flatMap(([k, v]) => schluesselPfade(v, `${pfad}.${k}`));
}

test("Oberflächentexte: Deutsch und Englisch vollständig, ohne Beträge (beide Seiten)", () => {
  for (const ui of [UI, UI_ABNAHME]) {
    assert.deepEqual(schluesselPfade(ui.en).sort(), schluesselPfade(ui.de).sort());
    assert.doesNotMatch(JSON.stringify(ui), EUROBETRAG);
    assert.ok(ui.de.mail.bitte === "Bitte senden Sie mir das verbindliche Angebot mit Bedingungen und Widerrufsbelehrung.");
  }
  // Gemeinsame Texte kommen aus angebot/gemeinsam/, die eigenen der Seite gehen vor.
  assert.equal(UI.de.zur_auswahl, UI_ABNAHME.de.zur_auswahl);
  assert.equal(UI_ABNAHME.de.mail.betreff, "Abnahme – meine Auswahl");
  assert.equal(UI.de.mail.betreff, "Kaufbegutachtung – meine Auswahl");
  assert.equal(UI.de.schritt_ende.t, "Notar");
  // Jedes Freitextfeld der Abnahme hat Beschriftung und Mail-Bezeichnung.
  for (const name of KONFIG_ABNAHME.felder) {
    for (const s of ["de", "en"]) {
      assert.ok(UI_ABNAHME[s][`feld_${name}`], `feld_${name} ${s}`);
      if (name !== "adresse") assert.ok(UI_ABNAHME[s].mail[name], `mail.${name} ${s}`);
    }
  }
});

// --------------------------------------------------------------- Werkzeug

test("Werkzeug: Pfade im Repository werden abgelehnt", () => {
  assert.equal(imRepository(join(WURZEL, "angebot", "schluessel.txt")), true);
  assert.equal(imRepository(WURZEL), true);
  assert.equal(imRepository(join(WURZEL, "..", "privat", "schluessel.txt")), false);
});

test("Werkzeug: paket.js und Links-Datei", () => {
  const datei = paketDatei({ v: 1, iv: "AAAA", daten: "BBBB" });
  assert.match(datei, /^\/\/ Kaufbegutachtung/);
  assert.ok(datei.includes('export const PAKET = {\n  "v": 1,\n  "iv": "AAAA",\n  "daten": "BBBB"\n};\n'));
  assert.ok(!datei.includes("\r"));
  const md = linksDatei({ schluessel: TESTSCHLUESSEL, datenPfad: "D:/q/inhalte.json", schluesselPfad: "D:/p/s.txt", linksPfad: "D:/p/l.md" });
  for (const teil of [`#k=${TESTSCHLUESSEL}&o=wohnung&l=de`, `#k=${TESTSCHLUESSEL}&o=haus&l=de`, `#k=${TESTSCHLUESSEL}&o=wohnung&l=en`,
    `#k=${TESTSCHLUESSEL}&o=haus&l=en`, "funktionieren erst", "--schluessel-erzeugen", "--ueberschreiben", "alle alten Links"]) {
    assert.ok(md.includes(teil), teil);
  }
});

test("Werkzeug von Anfang bis Ende: Schlüssel anlegen, verschlüsseln, Seite entschlüsselt", async () => {
  const ordner = mkdtempSync(join(tmpdir(), "angebot-test-"));
  const ausgaben = [];
  const original = console.log;
  console.log = (...teile) => ausgaben.push(teile.join(" "));
  try {
    const schluesselPfad = join(ordner, "privat", "schluessel.txt");
    const datenPfad = join(ordner, "inhalte.json");
    const ausgabe = join(ordner, "paket.js");
    const linksPfad = join(ordner, "privat", "Private_Links.md");
    writeFileSync(datenPfad, JSON.stringify(BEISPIEL));
    await main(["--schluessel-erzeugen", schluesselPfad]);
    await assert.rejects(() => main(["--schluessel-erzeugen", schluesselPfad]), /--ueberschreiben/);
    await main(["--daten", datenPfad, "--schluessel", schluesselPfad, "--ausgabe", ausgabe, "--links", linksPfad]);
    const schluessel = readFileSync(schluesselPfad, "utf8").trim();
    const { PAKET: neu } = await import(pathToFileURL(ausgabe).href);
    assert.deepEqual(await entschluesseln(neu, schluessel), DATEN);
    assert.ok(readFileSync(linksPfad, "utf8").includes(`#k=${schluessel}&o=haus&l=en`));
    for (const zeile of ausgaben) assert.ok(!zeile.includes(schluessel), "Schlüssel nie in der Ausgabe");
    assert.ok(!readFileSync(ausgabe, "utf8").includes(schluessel), "Schlüssel nie in paket.js");
  } finally {
    console.log = original;
    rmSync(ordner, { recursive: true, force: true });
  }
});

// -------------------------------------------------------- Versionskennungen

test("Versionskennungen in index.html und app.js passen zum aktuellen Inhalt", () => {
  assert.deepEqual(versionenVeraltet(), [],
    "Veraltete Versionskennungen – bitte ausführen: node tools/angebot_verschluesseln.mjs --versionen");
});

test("Versionskennungen: jeder Skript- und Style-Verweis beider Seiten ist versioniert", () => {
  const gemeinsam = readFileSync(join(WURZEL, "angebot", "gemeinsam", "seite.js"), "utf8");
  const angebotImport = gemeinsam.match(/from\s*"\.\/(angebot\.js\?v=[0-9a-f]{10})"/)[1];
  for (const seite of Object.keys(SEITEN)) {
    const ordner = join(WURZEL, "angebot", seite);
    const html = readFileSync(join(ordner, "index.html"), "utf8");
    const app = readFileSync(join(ordner, "app.js"), "utf8");
    const verweise = [...html.matchAll(/\b(?:href|src)="([^"]+\.(?:js|css)[^"]*)"/g)].map((t) => t[1]);
    assert.ok(verweise.length >= 5, verweise.join(", "));
    for (const v of verweise) assert.match(v, /^\/(?:angebot|leistungen)\/[\w./-]+\.(?:js|css)\?v=[0-9a-f]{10}$/, v);
    const importe = [...app.matchAll(/\bfrom\s*"([^"]+)"/g)].map((t) => t[1]);
    assert.equal(importe.length, 3, seite);
    for (const v of importe) assert.match(v, /^\.{1,2}\/(?:gemeinsam\/)?[\w-]+\.js\?v=[0-9a-f]{10}$/, v);
    assert.ok(importe.some((v) => v.startsWith("../gemeinsam/seite.js?v=")), `${seite}: gemeinsame Oberfläche`);
    // Vorab geladene Module brauchen genau dieselbe Adresse wie der Import, sonst lädt der Browser doppelt.
    const paket = importe.find((v) => v.startsWith("./paket.js?"));
    assert.ok(html.includes(`<link rel="modulepreload" href="/angebot/${seite}/${paket.slice(2)}">`), `${seite}: paket.js`);
    assert.ok(html.includes(`<link rel="modulepreload" href="/angebot/gemeinsam/${angebotImport}">`), `${seite}: angebot.js`);
    assert.ok(html.includes(`<script type="module" src="/angebot/${seite}/app.js?v=`), `${seite}: eigenes app.js`);
    assert.ok(app.includes("import(`./paket.js?frisch=${Date.now()}`)"), "Notfall-Import bleibt unversioniert");
  }
});

test("Versionskennungen: neue paket.js ändert die Adressen von paket.js und app.js", () => {
  const wurzel = mkdtempSync(join(tmpdir(), "angebot-versionen-"));
  const beide = ["angebot/kaufbegutachtung/app.js", "angebot/kaufbegutachtung/index.html"];
  try {
    const seite = join(wurzel, "angebot", "kaufbegutachtung");
    mkdirSync(seite, { recursive: true });
    mkdirSync(join(wurzel, "leistungen"));
    writeFileSync(join(wurzel, "leistungen", "seiten.css"), "body{}\n");
    writeFileSync(join(seite, "angebot.css"), ".a{}\n");
    writeFileSync(join(seite, "angebot.js"), "export const A = 1;\n");
    writeFileSync(join(seite, "paket.js"), "export const PAKET = { v: 1 };\n");
    writeFileSync(join(seite, "app.js"), 'import { PAKET } from "./paket.js";\nimport { A } from "./angebot.js";\n'
      + "const neu = () => import(`./paket.js?frisch=${Date.now()}`);\n");
    writeFileSync(join(seite, "index.html"), '<link rel="stylesheet" href="/leistungen/seiten.css">\n'
      + '<link rel="stylesheet" href="/angebot/kaufbegutachtung/angebot.css">\n'
      + '<link rel="modulepreload" href="/angebot/kaufbegutachtung/paket.js">\n'
      + '<script type="module" src="/angebot/kaufbegutachtung/app.js"></script>\n'
      + '<link rel="icon" href="/favicon.svg">\n');
    const nur = ["kaufbegutachtung"];
    assert.deepEqual(versionenVeraltet(wurzel, nur).sort(), beide);
    assert.deepEqual(versionenSetzen(wurzel, nur).sort(), beide);
    assert.deepEqual(versionenVeraltet(wurzel, nur), []);
    assert.deepEqual(versionenSetzen(wurzel, nur), [], "zweiter Lauf ändert nichts");
    const lesen = (name) => readFileSync(join(seite, name), "utf8");
    const app1 = lesen("app.js");
    const html1 = lesen("index.html");
    assert.ok(app1.includes(`"./paket.js?v=${kennung("export const PAKET = { v: 1 };\n")}"`));
    assert.ok(html1.includes(`/app.js?v=${kennung(app1)}"`));
    assert.ok(html1.includes(`/seiten.css?v=${kennung("body{}\n")}"`));
    assert.ok(html1.includes('href="/favicon.svg"'), "andere Verweise bleiben unverändert");
    assert.ok(app1.includes("import(`./paket.js?frisch=${Date.now()}`)"));

    // Neu verschlüsselt: paket.js ändert sich → app.js und index.html bekommen neue Kennungen.
    writeFileSync(join(seite, "paket.js"), "export const PAKET = { v: 2 };\n");
    assert.deepEqual(versionenVeraltet(wurzel, nur).sort(), beide);
    versionenSetzen(wurzel, nur);
    const app2 = lesen("app.js");
    assert.notEqual(app2, app1);
    assert.ok(lesen("index.html").includes(`/app.js?v=${kennung(app2)}"`));
    assert.ok(lesen("index.html").includes(`/paket.js?v=${kennung("export const PAKET = { v: 2 };\n")}"`));
    assert.equal(kennung("a\r\nb"), kennung("a\nb"), "CRLF und LF ergeben dieselbe Kennung");
  } finally {
    rmSync(wurzel, { recursive: true, force: true });
  }
});

// ------------------------------------------------------------ Seite Abnahme
//
// Die Abnahme nutzt denselben Code mit eigenen Auswahlfeldern (vertrag, bezug), eigenen
// Kategorien (recht, pruefen, tipp) und Leistungen „auf Anfrage“.

const ABNAHME = (() => {
  const d = JSON.parse(JSON.stringify(MIT_PAKETEN));
  d.seite = "abnahme";
  d.pakete.etw.optionen = ["foto", "weg"];
  d.pakete.etw.zuschlaege = [];
  d.pakete.efh.zuschlaege = [];
  d.optionen.weg = { auf_anfrage: true, ...nameText("Gemeinschaftseigentum", "Je nach Anlage.") };
  d.eingaben = {
    vertrag: [{ id: "bautraeger", ...zweisprachig("Bauträger") }, { id: "vob", ...zweisprachig("VOB/B") }],
    bezug: [{ id: "nein", ...zweisprachig("Nein") }, { id: "ja", ...zweisprachig("Ja") }],
    schalter: { fbh: { objekt: "beide", ...zweisprachig("Fußbodenheizung") } },
  };
  d.regeln = [
    regel("t1", "tipp", "beide"),
    regel("p1", "pruefen", "beide", { fbh: true }),
    regel("v1", "recht", "beide", { vertrag: ["vob"] }),
    regel("w1", "recht", "beide"),
    regel("e1", "recht", "beide", { nicht_bezug: ["ja"], empfiehlt: ["weg"] }),
  ];
  d.unterlagen = { etw: [unterlage("v", 1), unterlage("b", 2, { vertrag: ["bautraeger"] })], efh: [unterlage("v", 1)] };
  return d;
})();
const AB = paketBauen(ABNAHME, "abnahme");
const ea = (roh) => eingabeLesen(roh, AB).eingabe;

test("Abnahme: Paketbau übernimmt Seite, Kategorien und eigene Auswahlfelder", () => {
  assert.equal(AB.seite, "abnahme");
  assert.deepEqual(AB.kategorien, ["recht", "pruefen", "tipp"]);
  assert.deepEqual(auswahlFelder(AB), ["vertrag", "bezug"]);
  assert.deepEqual(Object.keys(AB.eingaben), ["vertrag", "bezug", "schalter"]);
  // Das Paket der Kaufbegutachtung bleibt im alten Format (ohne seite und kategorien).
  assert.equal(DATEN.seite, undefined);
  assert.equal(DATEN.kategorien, undefined);
  assert.deepEqual(auswahlFelder(DATEN), ["heizung", "nutzung", "region"]);
  assert.equal(ausgabeFuer("abnahme"), join(WURZEL, "angebot", "abnahme", "paket.js"));
  assert.equal(adresseFuer("abnahme"), "https://ing-bassam.de/angebot/abnahme/");
});

test("Abnahme: Paketbau lehnt Inhalte der falschen Seite ab", () => {
  assert.throws(() => paketBauen(ABNAHME), /gehört zur Seite abnahme, nicht zu kaufbegutachtung/);
  assert.throws(() => paketBauen({ ...BEISPIEL, seite: "abnahme" }, "abnahme"),
    (fehler) => ["eingaben.vertrag fehlt", "eingaben.heizung gehört nicht zur Seite abnahme", "Kategorie pflicht unbekannt"]
      .every((teil) => fehler.message.includes(teil)));
  assert.throws(() => paketBauen(BEISPIEL, "abnahme"), /gehört zur Seite kaufbegutachtung, nicht zu abnahme/);
  assert.throws(() => paketBauen(ABNAHME, "baubegleitung"), /Unbekannte Seite: baubegleitung/);
  const falsch = structuredClone(ABNAHME);
  falsch.regeln[4].nicht_bezug = ["vielleicht"];
  assert.throws(() => paketBauen(falsch, "abnahme"), /nicht_bezug vielleicht unbekannt/);
});

test("Abnahme: Hinweise nach eigenen Kategorien und Feldern, Merkmal für beide Objektarten", () => {
  const ids = (roh) => hinweise(AB, ea(roh), "de").alle.map((x) => x.id);
  assert.deepEqual(ids({ objekt: "etw" }), ["w1", "e1", "t1"], "Rechtliches zuerst, ohne Angabe bleibt e1");
  assert.deepEqual(ids({ objekt: "etw", vertrag: "vob", bezug: "ja" }), ["v1", "w1", "t1"], "nicht_bezug blendet e1 aus");
  assert.deepEqual(ids({ objekt: "efh", schalter: { fbh: true } }), ["w1", "e1", "p1", "t1"]);
  assert.deepEqual(ids({ objekt: "etw", schalter: { fbh: true } }), ["w1", "e1", "p1", "t1"], "Merkmal „beide“ gilt auch für Wohnungen");
  assert.ok(hinweise(AB, ea({ objekt: "etw" }), "de").empfohlen.has("weg"));
  assert.deepEqual(unterlagen(AB, ea({ objekt: "etw", vertrag: "bautraeger" }), "de").map((u) => u.id), ["v", "b"]);
  assert.equal(ea({ objekt: "etw", vertrag: "gibtsnicht" }).vertrag, "", "unbekannte Auswahl gilt als leer");
});

test("Abnahme: Leistung „auf Anfrage“ ohne Preis, nicht in der Summe, in der E-Mail genannt", () => {
  assert.ok(aufAnfrage(AB.optionen.weg));
  assert.equal(kostenlos(AB.optionen.weg), false);
  assert.deepEqual(optionBrutto(AB.optionen.weg, AB.mwst), [0, 0]);
  const ohne = preisBerechnen(AB, ea({ objekt: "etw" }), ["foto"]);
  const mit = preisBerechnen(AB, ea({ objekt: "etw" }), ["foto", "weg"]);
  assert.equal(mit.brutto_bis, ohne.brutto_bis);
  assert.equal(mit.anfrage, true);
  assert.equal(ohne.anfrage, false);
  assert.ok(mit.posten.find((p) => p.id === "weg").anfrage);

  const m = anfrage({
    daten: AB, t: UI_ABNAHME.de.mail, eingabe: ea({ objekt: "etw", vertrag: "vob", bezug: "nein" }), gewaehlt: ["weg"],
    felder: { adresse: "Neubauweg 2", termin: "12. März", bautraeger: "Muster Bau GmbH" }, sprache: "de",
  });
  assert.equal(m.betreff, "Abnahme – meine Auswahl: Eigentumswohnung, Neubauweg 2");
  for (const teil of ["Vertrag: VOB/B", "Eingezogen: Nein", "- Gemeinschaftseigentum: auf Anfrage", UI_ABNAHME.de.mail.anfrage_hinweis,
    "Abnahmetermin: 12. März", "Bauträger/Baufirma: Muster Bau GmbH"]) {
    assert.ok(m.text.includes(teil), teil);
  }
  assert.ok(!m.text.includes("Notartermin"));
  assert.ok(!m.text.includes("Baujahr"));
  const en = anfrage({ daten: AB, t: UI_ABNAHME.en.mail, eingabe: ea({ objekt: "etw" }), gewaehlt: ["weg"], sprache: "en" });
  assert.ok(en.text.includes("- Gemeinschaftseigentum EN: on request"));

  const falsch = structuredClone(ABNAHME);
  falsch.optionen.weg.netto = 100;
  assert.throws(() => paketBauen(falsch, "abnahme"), /Option weg: auf Anfrage, aber mit Preis/);
});

test("Werkzeug mit --seite abnahme: eigenes Paket, eigene Links, falsche Seite wird abgelehnt", async () => {
  const ordner = mkdtempSync(join(tmpdir(), "angebot-abnahme-"));
  const original = console.log;
  const ausgaben = [];
  console.log = (...teile) => ausgaben.push(teile.join(" "));
  try {
    const schluesselPfad = join(ordner, "schluessel.txt");
    const datenPfad = join(ordner, "inhalte.json");
    const ausgabe = join(ordner, "paket.js");
    const linksPfad = join(ordner, "Private_Links.md");
    writeFileSync(datenPfad, JSON.stringify(ABNAHME));
    await main(["--schluessel-erzeugen", schluesselPfad]);
    await assert.rejects(() => main(["--daten", datenPfad, "--schluessel", schluesselPfad, "--ausgabe", ausgabe]), /gehört zur Seite abnahme/);
    await assert.rejects(() => main(["--seite", "--daten"]), /--seite braucht einen Namen/);
    await assert.rejects(() => main(["--seite", "unbekannt", "--daten", datenPfad]), /Unbekannte Seite/);
    await main(["--seite", "abnahme", "--daten", datenPfad, "--schluessel", schluesselPfad, "--ausgabe", ausgabe, "--links", linksPfad]);
    const schluessel = readFileSync(schluesselPfad, "utf8").trim();
    const datei = readFileSync(ausgabe, "utf8");
    assert.match(datei, /^\/\/ Abnahme – verschlüsseltes Inhaltspaket/);
    const { PAKET: neu } = await import(pathToFileURL(ausgabe).href);
    assert.deepEqual(await entschluesseln(neu, schluessel), AB);
    const md = readFileSync(linksPfad, "utf8");
    assert.ok(md.startsWith("# Private Links – Abnahme"));
    assert.ok(md.includes(`https://ing-bassam.de/angebot/abnahme/#k=${schluessel}&o=haus&l=en`));
    assert.ok(md.includes("angebot_verschluesseln.mjs --seite abnahme --daten"));
    assert.ok(md.includes("`angebot/abnahme/paket.js`"));
    for (const zeile of ausgaben) assert.ok(!zeile.includes(schluessel), "Schlüssel nie in der Ausgabe");
  } finally {
    console.log = original;
    rmSync(ordner, { recursive: true, force: true });
  }
});
