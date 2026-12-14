/**
 * Texte der Oberfläche der Seite Abnahme (Neubau), die von den gemeinsamen Texten
 * (../gemeinsam/oberflaeche.js) abweichen. Hier stehen bewusst keine Inhalte: keine
 * Preise, Leistungsbeschreibungen, Hinweise oder Unterlagen – die kommen allein aus dem
 * verschlüsselten Paket (paket.js). {name} sind Platzhalter.
 */
import { BASIS, uiMischen } from "../gemeinsam/oberflaeche.js?v=3fa05c8e43";

/** Was die Seite zeigt: kein Baujahr (Neubau), Freitextfelder (Reihenfolge = Mail), keine Meldung „Hinweise erscheinen, sobald …“. */
export const KONFIG = { baujahr: false, felder: ["adresse", "termin", "bautraeger"], leer_felder: [] };

export const UI = uiMischen(BASIS, {
  de: {
    titel_seite: "Abnahme – Preise und Leistungen | BIB",
    titel: "Abnahme Ihres Neubaus:",
    titel_akzent: "Preise und Leistungen",
    unterzeile: "Zwei Pakete, zwei Festpreise. Verbindlich wird der Preis mit unserem Angebot.",
    objekt_titel: "Hinweise zur Abnahme",
    objekt_text: "Vertrag und Einzug bestimmen, worauf es bei Ihrer Abnahme ankommt. Alle Angaben sind freiwillig.",
    vertrag: "Vertrag",
    bezug: "Eingezogen?",
    hinweise_leer: "",
    kategorien: { recht: "Rechtliches zur Abnahme", pruefen: "Prüfschwerpunkt", tipp: "Gut zu wissen" },
    unterlagen_text: "Haken Sie an, was schon vorliegt – die Liste geht mit Ihrer Auswahl an uns. Anfragen können Sie auch, wenn noch etwas fehlt; wo Sie es bekommen, steht jeweils dabei.",
    schritt_ende: { t: "Mängelbeseitigung", w: "", d: "Die vorbehaltenen Mängel werden beseitigt; auf Wunsch prüfen wir nach." },
    senden_text: "Der Knopf öffnet Ihr E-Mail-Programm mit Ihrer Auswahl als fertigem Text. Wir erhalten nur die E-Mail, die Sie selbst abschicken; Ihre Eingaben auf dieser Seite werden weder gespeichert noch übertragen. Unterlagen bitte anhängen.",
    summe_anfrage: "Leistungen „auf Anfrage“ sind im Gesamtpreis nicht enthalten; den Preis nennen wir im Angebot.",
    feld_termin: "Abnahmetermin",
    feld_termin_hilfe: "falls schon bekannt, z. B. „12. März, 10 Uhr“",
    feld_bautraeger: "Bauträger oder Baufirma",
    mail: {
      betreff: "Abnahme – meine Auswahl",
      anhang: "Hinweis: Unterlagen bitte an diese E-Mail anhängen.",
      einleitung: "ich möchte meinen Neubau abnehmen und habe folgende Auswahl getroffen.",
      vertrag: "Vertrag",
      bezug: "Eingezogen",
      termin: "Abnahmetermin",
      bautraeger: "Bauträger/Baufirma",
      bitte: "Bitte senden Sie mir das verbindliche Angebot mit Bedingungen und Widerrufsbelehrung.",
    },
  },

  en: {
    titel_seite: "Acceptance inspection – prices and services | BIB",
    titel: "Acceptance of your new build:",
    titel_akzent: "prices and services",
    unterzeile: "Two packages, two fixed prices. The price becomes binding with our quote.",
    objekt_titel: "Notes on acceptance",
    objekt_text: "Your contract and whether you have moved in determine what matters at acceptance. All details are optional.",
    vertrag: "Contract",
    bezug: "Moved in?",
    hinweise_leer: "",
    kategorien: { recht: "Acceptance and the law", pruefen: "What we look at", tipp: "Good to know" },
    unterlagen_text: "Tick what you already have – the list is sent to us with your selection. You can send your request even if something is still missing; each item says where to get it.",
    schritt_ende: { t: "Remedy of defects", w: "", d: "The reserved defects are remedied; on request we check again." },
    senden_text: "The button opens your email program with your selection as ready-made text. We only receive the email you send yourself; your entries on this page are neither stored nor transmitted. Please attach documents.",
    summe_anfrage: "Services “on request” are not included in the total; we state the price in our quote.",
    feld_termin: "Acceptance date",
    feld_termin_hilfe: "if already known, e.g. “12 March, 10 am”",
    feld_bautraeger: "Developer or builder",
    mail: {
      betreff: "Acceptance inspection – my selection",
      anhang: "Note: please attach documents to this email.",
      einleitung: "I would like to have my new build inspected for acceptance and have made the following selection.",
      vertrag: "Contract",
      bezug: "Moved in",
      termin: "Acceptance date",
      bautraeger: "Developer/builder",
      bitte: "Please send me the binding quote with your terms and information on the right of withdrawal.",
    },
  },
});
