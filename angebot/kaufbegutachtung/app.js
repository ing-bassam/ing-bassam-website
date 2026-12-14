/**
 * Startdatei der privaten Angebotsseite – lädt das verschlüsselte Paket und die Texte
 * dieser Seite und startet die gemeinsame Oberfläche (../gemeinsam/seite.js).
 * Die Adressen tragen Versionskennungen (?v=…), die tools/angebot_verschluesseln.mjs setzt.
 */
import { PAKET } from "./paket.js?v=c5f1d61428";
import { KONFIG, UI } from "./oberflaeche.js?v=9129fe6bfa";
import { angebotStarten } from "../gemeinsam/seite.js?v=4e02011cb2";

angebotStarten({
  PAKET, UI, KONFIG,
  // Nach einem Schlüsselwechsel kann der Browser noch das alte paket.js im Zwischenspeicher haben.
  nachladen: async () => (await import(`./paket.js?frisch=${Date.now()}`)).PAKET,
});
