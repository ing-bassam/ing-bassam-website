/**
 * Texte der Oberfläche der Seite Kaufbegutachtung, die von den gemeinsamen Texten
 * (../gemeinsam/oberflaeche.js) abweichen. Hier stehen bewusst keine Inhalte: keine
 * Preise, Leistungsbeschreibungen, Hinweise oder Unterlagen – die kommen allein aus dem
 * verschlüsselten Paket (paket.js). {name} sind Platzhalter.
 */
import { BASIS, uiMischen } from "../gemeinsam/oberflaeche.js?v=3fa05c8e43";

/** Was die Seite zeigt: Baujahr, Freitextfelder (Reihenfolge = Mail), Felder für die Meldung „Hinweise erscheinen, sobald …“. */
export const KONFIG = { baujahr: true, felder: ["adresse", "termin", "notar"], leer_felder: ["baujahr", "heizung", "nutzung"] };

export const UI = uiMischen(BASIS, {
  de: {
    titel_seite: "Kaufbegutachtung – Preise und Leistungen | BIB",
    titel: "Kaufbegutachtung:",
    titel_akzent: "Preise und Leistungen",
    unterzeile: "Zwei Pakete, zwei Festpreise. Verbindlich wird der Preis mit unserem Angebot.",
    objekt_text: "Aus Baujahr, Heizung und Nutzung ergibt sich, was für Ihr Objekt wichtig ist. Alle Angaben sind freiwillig.",
    heizung: "Heizung",
    nutzung: "Nutzung",
    region: "Lage",
    hinweise_leer: "Die Hinweise erscheinen, sobald Sie Baujahr, Heizung oder Nutzung angeben.",
    kategorien: { pflicht: "Pflicht nach dem Kauf", miete: "Vermietung", pruefen: "Prüfschwerpunkt", foerderung: "Gut zu wissen" },
    unterlagen_text: "Haken Sie an, was schon vorliegt – die Liste geht mit Ihrer Auswahl an uns. Anfragen können Sie auch, wenn noch etwas fehlt; wo Sie es bekommen, steht jeweils dabei.",
    schritt_ende: { t: "Notar", w: "", d: "Sie entscheiden mit dem Bericht in der Hand." },
    senden_text: "Der Knopf öffnet Ihr E-Mail-Programm mit Ihrer Auswahl als fertigem Text. Wir erhalten nur die E-Mail, die Sie selbst abschicken; Ihre Eingaben auf dieser Seite werden weder gespeichert noch übertragen. Unterlagen bitte anhängen, Namen und Bankdaten von Mietern schwärzen.",
    feld_termin: "Wunschtermin für die Begehung",
    feld_termin_hilfe: "z. B. „ab übernächster Woche, vormittags“",
    feld_notar: "Geplanter Notartermin",
    mail: {
      betreff: "Kaufbegutachtung – meine Auswahl",
      anhang: "Hinweis: Unterlagen bitte an diese E-Mail anhängen; Namen und Bankdaten von Mietern bitte schwärzen.",
      einleitung: "ich interessiere mich für eine Kaufbegutachtung und habe folgende Auswahl getroffen.",
      heizung: "Heizung",
      nutzung: "Nutzung",
      region: "Lage",
      termin: "Wunschtermin",
      notar: "Notartermin",
      bitte: "Bitte senden Sie mir das verbindliche Angebot mit Bedingungen und Widerrufsbelehrung.",
    },
  },

  en: {
    titel_seite: "Pre-purchase inspection – prices and services | BIB",
    titel: "Pre-purchase inspection:",
    titel_akzent: "prices and services",
    unterzeile: "Two packages, two fixed prices. The price becomes binding with our quote.",
    objekt_text: "Year of construction, heating and use determine what matters for your property. All details are optional.",
    heizung: "Heating",
    nutzung: "Use",
    region: "Location",
    hinweise_leer: "The notes appear once you enter the year of construction, heating or use.",
    kategorien: { pflicht: "Duty after purchase", miete: "Letting", pruefen: "What we look at", foerderung: "Good to know" },
    unterlagen_text: "Tick what you already have – the list is sent to us with your selection. You can send your request even if something is still missing; each item says where to get it.",
    schritt_ende: { t: "Notary", w: "", d: "You decide with the report in hand." },
    senden_text: "The button opens your email program with your selection as ready-made text. We only receive the email you send yourself; your entries on this page are neither stored nor transmitted. Please attach documents and black out tenants’ names and bank details.",
    feld_termin: "Preferred date for the inspection",
    feld_termin_hilfe: "e.g. “from the week after next, mornings”",
    feld_notar: "Planned notary date",
    mail: {
      betreff: "Pre-purchase inspection – my selection",
      anhang: "Note: please attach documents to this email; black out tenants’ names and bank details.",
      einleitung: "I am interested in a pre-purchase inspection and have made the following selection.",
      heizung: "Heating",
      nutzung: "Use",
      region: "Location",
      termin: "Preferred date",
      notar: "Notary date",
      bitte: "Please send me the binding quote with your terms and information on the right of withdrawal.",
    },
  },
});
