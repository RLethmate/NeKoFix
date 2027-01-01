/* NeKoFix – Rechenkern (Verteilung der Nebenkosten).
   Reine Funktionen ohne Seiteneffekte, damit sie sowohl im Browser (index.html)
   als auch in den Tests (Node) verwendet werden können. */

/* US-37: zentrale fachliche Konstanten (eine Quelle statt verstreuter Magic Numbers). */
const NK_UST_SATZ = 19;          // Umsatzsteuersatz in Prozent (gewerbliche Mieter)
const NK_LEERSTAND_EPS = 0.0001; // Schwelle, ab der Leerstand angezeigt/ausgewiesen wird

/* US-48: Geldbeträge in deutscher Schreibweise (Tausenderpunkt, Komma, 2 Nachkommastellen).
   nkFmtBetrag: Zahl → "1.000,10"; nkParseBetrag: Eingabe-String → Zahl (tolerant). Reine Funktionen. */
function nkFmtBetrag(n) {
  return (Number(n) || 0).toLocaleString("de-DE", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
}
function nkParseBetrag(s) {
  if (typeof s === "number") return isFinite(s) ? s : 0; /* US-195: 12.345 als Zahl ist kein Text mit Tausenderpunkt */
  /* US-171: Komma ist Dezimalzeichen. Ein einzelner Punkt ist nur dann eines, wenn dahinter nicht genau drei
     Ziffern stehen ("1234.56"); "12.345" bleibt zwölftausend (so schreibt es nkFmtZahl). Stehen Punkt und Komma
     im Text, trennt das letzte Zeichen die Nachkommastellen. Minus auch nachgestellt ("600,00-"). */
  let t = String(s == null ? "" : s).replace(/[\s\u00a0\u202f€]|EUR/gi, "").replace(/[\u2212\u2013]/g, "-").replace(/(\d[.,]?)[^\d.,-][^\d]*$/, "$1"); /* Einheit am Ende ("2.000 kWh") weg, sonst greift die Tausenderregel nicht */
  t = t.replace(/,-+$/, ""); /* "2.000,-" heißt glatte 2.000, nicht minus */
  if (/^[^-].*-$/.test(t)) t = "-" + t.slice(0, -1);
  const p = t.lastIndexOf("."), k = t.lastIndexOf(",");
  if (p >= 0 && k >= 0) t = k > p ? t.replace(/\./g, "").replace(",", ".") : t.replace(/,/g, "");
  else if (k >= 0) t = t.indexOf(",") === k ? t.replace(",", ".") : t.replace(/,/g, "");
  else if (p >= 0 && (t.indexOf(".") !== p || (/^[-+]?[1-9]\d{0,2}\.\d{3}$/.test(t)))) t = t.replace(/\./g, "");
  const n = parseFloat(t);
  return isNaN(n) ? 0 : n;
}
/* US-121-Nachschliff: Mengen-/Zähler-Felder (m², m³, kWh, kg, Personen …) – Tausenderpunkt wie bei
   Geld, aber OHNE erzwungene Nachkommastellen (kein ",00" bei ganzen Zahlen). nkParseBetrag parst
   auch diese Werte korrekt (generischer de-DE-Zahlenparser, kein Geld-spezifisches Verhalten). */
function nkFmtZahl(n) {
  return (Number(n) || 0).toLocaleString("de-DE", { maximumFractionDigits: 2 });
}
/* US-195: Anzeige in bearbeitbaren Mengenfeldern. Wie nkFmtZahl, aber ohne Verlust von Nachkommastellen beim Wiedereinlesen. */
function nkFmtFeld(n) { return (Number(n) || 0).toLocaleString("de-DE", { maximumFractionDigits: 6 }); }
/* US-195: Eingabe streng lesen. {ok, leer, wert}: ok=false heißt nicht eindeutig lesbar, dann darf nichts gespeichert werden. leer = keine
   Ziffern, höchstens die Einheit des Felds. Lässt nur vollständige Schreibweisen zu, den Wert liefert nkParseBetrag. Reine Funktion. */
function nkZahlLesen(text, einheit) {
  const eng = x => String(x == null ? "" : x).replace(/[\s\u00a0\u202f]/g, ""), ohneEuro = x => eng(x).replace(/€|EUR/gi, "");
  const roh = String(text == null ? "" : text).trim(), ende = /\/?[\p{L}%°²³][\p{L}%°²³\/.]*$/u, voll = ohneEuro(roh).replace(/[\u2212\u2013]/g, "-");
  const t = voll.replace(ende, ""), rest = voll.slice(t.length);
  if (t === "") return { ok: rest === "" || rest === ohneEuro(einheit), leer: true, wert: 0 };
  const z = t.replace(/,-+$/, "").replace(/^[-+]/, "").replace(/-$/, ""), luecke = /\d[\s\u00a0\u202f]+\d/.test(roh) && !/^[^\d]*\d{1,3}([\s\u00a0\u202f]\d{3})+(?!\d)/.test(roh);
  const ok = !luecke && !/^\d{4,}\.\d{3}$/.test(z) && [/^\d+$/, /^(\d+,\d*|,\d+)$/, /^\d{1,3}(\.\d{3})+(,\d*)?$/, /^(\d+\.\d*|\.\d+)$/, /^\d{1,3}(,\d{3})+\.\d+$/, /^\d{1,3}(,\d{3}){2,}$/].some(m => m.test(z));
  return { ok, leer: false, wert: ok ? nkParseBetrag(t) : 0 };
}
/* US-195: Unterscheiden sich zwei Werte etwa um das Tausendfache? Typisch für einen falsch gelesenen Punkt. Reine Funktion. */
function nkTausenderSprung(a, b) { const x = Math.abs(+a || 0), y = Math.abs(+b || 0), q = x && y ? Math.max(x, y) / Math.min(x, y) : 1; return q >= 500 && q <= 2000; }
/* US-195: Werte, die etwa um das Tausendfache vom Vorjahr abweichen. Rückgabe: Hinweistexte. Reine Funktion. */
function nkTausenderVerdacht(s, vj) {
  const out = [], K = (s && s.kosten) || [], V = (vj && vj.kosten) || [], E = (s && s.einheiten) || [], VE = (vj && vj.einheiten) || [], gleich = (a, b) => !!nkNormName(a) && nkNormName(a) === nkNormName(b);
  const pruefe = (wo, was, neu, alt) => { if (nkTausenderSprung(neu, alt)) out.push("„" + wo + "“: " + was + " " + nkFmtZahl(neu) + ", im Vorjahr " + nkFmtZahl(alt) + ". Das ist etwa das Tausendfache Unterschied. Bitte prüfen, ob ein Punkt falsch gelesen wurde."); };
  E.forEach(e => { const v = VE.find(x => gleich(x.name, e.name)); if (v) pruefe(e.name, "Fläche", e.flaeche, v.flaeche); });
  K.forEach(k => { const v = V.find(x => gleich(x.bez, k.bez)); if (!v) return;
    [["betrag", "Betrag"], ["menge", "Verbrauch"], ["gesamtmenge", "Gesamtmenge"], ["co2Kg", "CO₂-Emissionen"], ["co2Kosten", "CO₂-Kosten"], ["arbeitskosten", "Arbeitskosten"]].forEach(f => pruefe(k.bez, f[1], k[f[0]], v[f[0]]));
    E.forEach(e => { const x = VE.find(y => gleich(y.name, e.name)); if (x) pruefe(k.bez, "Verbrauch " + e.name, (k.verbrauch || {})[e.id], (v.verbrauch || {})[x.id]); }); });
  return out;
}
/* Tausenderpunkte beim Tippen nachziehen: Wird in "20.000 kWh" eine Ziffer gelöscht, entstünde "20.00", gelesen als 20 statt 2.000.
   alt/neu = Feldinhalt vor und nach dem Tastendruck, pos = Schreibmarke danach. Greift nur, wenn alt richtig gesetzte Tausenderpunkte
   hatte; frisch getippte Punkte ("20.5") bleiben, wie sie sind. Rückgabe {text, pos} oder null (nichts zu tun). Reine Funktion. */
function nkPunkteNachziehen(alt, neu, pos) {
  const teile = s => String(s == null ? "" : s).match(/^([^\d.,]*)([\d.]*)([\s\S]*)$/) || ["", "", "", ""], ziffern = s => s.replace(/\./g, "");
  const a = teile(alt)[2], [, vor, n, rest] = teile(neu);
  if (!/^\d{1,3}(\.\d{3})+$/.test(a) || n === a || !n.includes(".")) return null;
  const z = ziffern(n), ohne = z === ziffern(a) || /^0\d/.test(z); /* nur ein Punkt gelöscht oder führende Null: ohne Punkte weiterschreiben */
  const t = ohne ? z : z.replace(/\B(?=(\d{3})+$)/g, "."); if (t === n) return null;
  let p = pos + t.length - n.length;
  if (pos <= vor.length + n.length) { let links = ziffern(n.slice(0, Math.max(0, pos - vor.length))).length; p = vor.length; for (let i = 0; links > 0; i++) { if (t[i] !== ".") links--; p++; } if (pos < vor.length) p = pos; }
  return { text: vor + t + rest, pos: p };
}
/* IBAN in 4er-Gruppen (Standard-Lesart), unabhängig von Groß-/Kleinschreibung oder vorhandenen
   Leerzeichen der Eingabe. nkIbanGueltig/nkGiroCode entfernen Leerzeichen ohnehin vor der Prüfung
   bzw. dem Zahlungscode, das Speichern mit Leerzeichen ändert an deren Verhalten nichts. */
function nkFmtIban(s) {
  const clean = String(s || "").replace(/\s+/g, "").toUpperCase();
  return clean.replace(/(.{4})(?=.)/g, "$1 ");
}
/* Ralf-Feedback 2026-07-06: Straße/PLZ/Ort als getrennte Eingabefelder statt einem Freitextfeld
   ("Straße, PLZ Ort") – ändert NICHT das Speicherformat (weiterhin eine kombinierte Adresszeile in
   state.objekt.addr / state.zahlung.anschrift, da diese an vielen Stellen – PDF, Verwendungszweck,
   Objekt-Erkennung über Jahre, Excel-Export – als EINE Zeichenkette gebraucht wird). nkSplitAdresse
   zerlegt nur für die Anzeige in den drei Feldern, nkJoinAdresse setzt beim Tippen wieder zusammen. */
function nkSplitAdresse(addr) {
  const s = String(addr || "").trim();
  if (!s) return { strasse: "", plz: "", ort: "" };
  const komma = s.indexOf(",");
  const strasse = (komma >= 0 ? s.slice(0, komma) : s).trim();
  const rest = (komma >= 0 ? s.slice(komma + 1) : "").trim();
  const m = rest.match(/^(\d{4,5})\s*(.*)$/);
  return m ? { strasse, plz: m[1], ort: m[2].trim() } : { strasse, plz: "", ort: rest };
}
function nkJoinAdresse(strasse, plz, ort) {
  const stadt = [String(plz || "").trim(), String(ort || "").trim()].filter(Boolean).join(" ");
  return [String(strasse || "").trim(), stadt].filter(Boolean).join(", ");
}

/* US-05: Energiearten mit typischem Heizwert Hi (kWh je Einheit) und Brennstoff-Einheit.
   fossil = relevant für die spätere CO2-Aufteilung (US-07). Werte sind Vorbelegungen, überschreibbar. */
/* faktorTyp: "hi" = Heizwert (kWh je Brennstoffeinheit) · "jaz" = Arbeitszahl der Wärmepumpe
   (kWh Wärme je kWh Strom) · "direkt" = Verbrauch ist bereits in kWh, kein Faktor nötig. */
const NK_ENERGIEARTEN = [
  { key: "erdgas_kwh",  label: "Erdgas (kWh)",        einheit: "kWh", hi: 1,    faktorTyp: "direkt", fossil: true },
  { key: "erdgas_m3",   label: "Erdgas (m³)",          einheit: "m³",  hi: 10.5, faktorTyp: "hi",     fossil: true },
  { key: "heizoel",     label: "Heizöl",               einheit: "l",   hi: 10,   faktorTyp: "hi",     fossil: true },
  { key: "fluessiggas", label: "Flüssiggas",           einheit: "l",   hi: 6.57, faktorTyp: "hi",     fossil: true },
  { key: "pellets",     label: "Pellets",              einheit: "kg",  hi: 5,    faktorTyp: "hi",     fossil: false },
  { key: "fernwaerme",  label: "Fernwärme",            einheit: "kWh", hi: 1,    faktorTyp: "direkt", fossil: false },
  { key: "waerme_kwh",  label: "Wärme (kWh)",          einheit: "kWh", hi: 1,    faktorTyp: "direkt", fossil: false },
  { key: "strom_wp",    label: "Strom (Wärmepumpe)",   einheit: "kWh", hi: 3.5,  faktorTyp: "jaz",    fossil: false }
];
function nkEnergieart(key) { return NK_ENERGIEARTEN.find(e => e.key === key) || NK_ENERGIEARTEN[0]; }
/* US-109: dateisystem-sicherer Ordnername (verbotene Zeichen -> _, Whitespace normalisiert,
   gekappt). Leere Eingabe -> "_". Reine Funktion. */
function nkDokSegment(s) {
  return String(s == null ? "" : s).replace(/[\/\\:*?"<>|]/g, "_").replace(/\s+/g, " ").trim().slice(0, 80) || "_";
}
/* US-109/US-141: Ordnerpfad-Segmente je Mieter innerhalb des Objektordners: Einheit / Mieter /
   Jahr (bereinigt). Das Objekt IST der Ordner (seit US-141 einziges Ablageschema, der frühere
   globale Ordner mit Objekt-Segment entfiel). Ralf-Vorgabe 2026-07-10: Jahr ans Ende – die meisten
   Mietverhältnisse laufen über mehrere Jahre, ein Jahresordner ganz oben hätte den Mieter-Ordner
   bei jedem Jahreswechsel dupliziert statt seine Belege fortzuführen. Reine Funktion. */
function nkDokPfadObjekt(jahr, einheit, mieter) {
  return [nkDokSegment(einheit), nkDokSegment(mieter), nkDokSegment(jahr || "ohne Jahr")];
}
/* US-117: Spaltenbuchstabe (1-basiert) für Excel-Formeln – 1→A, 26→Z, 27→AA. Reine Funktion. */
function nkColLetter(n) {
  let s = ""; n = Math.max(1, Math.floor(n));
  while (n > 0) { const r = (n - 1) % 26; s = String.fromCharCode(65 + r) + s; n = Math.floor((n - 1) / 26); }
  return s;
}
/* US-106: Nebenkosten je m² (Marktvergleich, z. B. Betriebskostenspiegel) – je Kostenart und gesamt,
   bezogen auf die Gesamtfläche des Objekts. Reine Anzeige-Kennzahl (ändert keine Verteilung).
   Liefert Jahres- und Monatswert (€/m²). Reine Funktion. */
function nkEurProQm(kosten, flaeche) {
  const f = +flaeche || 0;
  const q = (b) => f > 0 ? Math.round(b / f * 100) / 100 : 0;
  const qm = (b) => f > 0 ? Math.round(b / f / 12 * 100) / 100 : 0;
  let sum = 0;
  const zeilen = (kosten || []).map(k => { const b = +k.betrag || 0; sum += b; return { bez: k.bez, betrag: b, jahr: q(b), monat: qm(b) }; });
  return { flaeche: f, zeilen: zeilen, gesamt: { betrag: sum, jahr: q(sum), monat: qm(sum) } };
}
function nkMengeZuKwh(menge, heizwert) { return (+menge || 0) * (+heizwert || 0); }
function nkHeizkosten(menge, preis) { return (+menge || 0) * (+preis || 0); }
/* US-95: mittlerer Energiepreis (€/kWh) aus direkt eingetragener Heizkostensumme und der
   verbrauchten Energie (kWh). Nur Kennzahl (Energieträger-/Heizungsvergleich), keine
   Rechengrundlage. Liefert null, wenn keine sinnvolle kWh-Menge vorliegt. Reine Funktion. */
function nkEurProKwh(betrag, kwh) {
  const b = +betrag, k = +kwh;
  if (!isFinite(b) || !isFinite(k) || k <= 0) return null;
  return Math.round((b / k) * 1000) / 1000;
}

/* US-07: CO2-Kostenaufteilung nach CO2KostAufG (seit 2023).
   Wohngebäude: 10-Stufen-Modell nach spez. Ausstoß (kg CO2/m²·a) → Vermieteranteil %.
   Nichtwohngebäude (gewerblich): pauschal 50/50. Denkmal-/Milieuschutz: Anteil halbiert.
   Datengrundlage sind CO2-Menge (kg) und CO2-Kosten (€) von der Brennstoffrechnung. */
const NK_CO2_STUFEN = [
  { bis: 12,       vermieter: 0  }, // < 12 kg/m²·a
  { bis: 17,       vermieter: 10 },
  { bis: 22,       vermieter: 20 },
  { bis: 27,       vermieter: 30 },
  { bis: 32,       vermieter: 40 },
  { bis: 37,       vermieter: 50 },
  { bis: 42,       vermieter: 60 },
  { bis: 47,       vermieter: 70 },
  { bis: 52,       vermieter: 80 },
  { bis: Infinity, vermieter: 95 }  // >= 52 kg/m²·a
];
function nkSpezCo2(kgSumme, flaecheSumme) {
  return (+flaecheSumme > 0) ? (+kgSumme || 0) / (+flaecheSumme) : 0;
}
function nkCo2Stufe(spez) {
  for (let i = 0; i < NK_CO2_STUFEN.length; i++) if ((+spez || 0) < NK_CO2_STUFEN[i].bis) return i + 1;
  return NK_CO2_STUFEN.length;
}
function nkCo2StufeProzent(spez) {
  for (const s of NK_CO2_STUFEN) if ((+spez || 0) < s.bis) return s.vermieter;
  return 95;
}
/* Effektiver Vermieteranteil in % für ein Mietverhältnis: gewerblich → 50 (statt Stufe);
   override (falls gesetzt) ersetzt den Stufenwert (nur Wohnen); denkmal → Ergebnis halbiert. */
function nkCo2Vermieterprozent(spez, opts) {
  const o = opts || {};
  let p = (o.override != null && o.override !== "") ? Math.min(100, Math.max(0, +o.override || 0)) : nkCo2StufeProzent(spez);
  if (o.gewerblich) p = 50;
  if (o.denkmal) p = p / 2;
  return p;
}
/* Summe der CO2-Emissionen (kg) über alle fossilen Heizblöcke. */
function nkCo2KgSumme(kosten) {
  return (kosten || []).reduce((s, k) =>
    s + ((k.typ === "heizung" && nkEnergieart(k.energieart).fossil) ? (+k.co2Kg || 0) : 0), 0);
}
/* AC7/AC9: Klartext-Erläuterung, welcher Fall greift. co2 = Teilobjekt aus nkMieterAbrechnung. */
function nkCo2Erklaerung(co2) {
  if (!co2 || !co2.aktiv) return "Keine CO2-Aufteilung (keine fossile Heizung in diesem Mietverhältnis).";
  let s = (co2.fall === "gewerbe")
    ? "Gewerbe (Nichtwohngebäude): pauschale 50/50-Aufteilung. Vermieteranteil " + co2.vermieterProzent + " %."
    : "Wohngebäude, Stufe " + co2.stufe + " von 10 (" + nkFmtBetrag(co2.spez) + " kg/m²·a). Vermieteranteil " + co2.vermieterProzent + " %.";
  if (co2.denkmal) s += " Anteil wegen Denkmal-/Milieuschutz halbiert.";
  return s;
}
/* Ralf-Vorgabe 2026-07-13: der Satz "Davon trägt der Vermieter: X €" darf bei 0 % Vermieteranteil
   (Stufe 1, sehr effizientes Gebäude) nicht erscheinen ("davon trägt der Vermieter 0,00 €" ist kein
   sinnvoller Hinweis). Liefert null, wenn nichts anzuzeigen ist, sonst den Erläuterungstext für den
   jeweils passenden Fall – "bereits enthalten" bei informativer CO2 (Techem-Import, s. co2Informativ
   in nkMieterAbrechnung), "bereits abgezogen" wenn NeKoFix den Betrag selbst abzieht. */
function nkCo2VermieterHinweis(co2) {
  if (!co2 || !(co2.abzugGesamt > 0.004)) return null;
  return co2.informativ ? "bereits in Ihren Heizkosten/Warmwasserkosten enthalten" : "in Ihrem Anteil oben bereits abgezogen";
}

/* US-53: Briefanrede aus Mietverhältnis (anrede: "herr"/"frau"/sonst neutral). Bei Herr/Frau wird
   eine bereits im Namen enthaltene Anrede entfernt (kein „Frau Frau …"). Reine Funktion. */
function nkAnrede(m) {
  const name = String((m && m.mieter) || "").trim();
  const a = (m && m.anrede) || "";
  const clean = name.replace(/^(Herrn?|Frau|Familie|Fam\.)\s+/i, "");
  if (a === "herr") return "Sehr geehrter Herr " + clean;
  if (a === "frau") return "Sehr geehrte Frau " + clean;
  return "Guten Tag " + name;
}

/* US-51: IBAN-Prüfung – Länge (15–34) und ISO-7064-Prüfziffer (mod 97 == 1). Reine Funktion. */
function nkIbanGueltig(iban) {
  const s = String(iban || "").replace(/\s+/g, "").toUpperCase();
  if (!/^[A-Z]{2}[0-9A-Z]+$/.test(s)) return false;
  if (s.length < 15 || s.length > 34) return false;
  const rearr = s.slice(4) + s.slice(0, 4);
  let rem = 0;
  for (let i = 0; i < rearr.length; i++) {
    const c = rearr[i];
    const code = (c >= "0" && c <= "9") ? c : String(c.charCodeAt(0) - 55); // A=10 … Z=35
    for (let j = 0; j < code.length; j++) rem = (rem * 10 + (code.charCodeAt(j) - 48)) % 97;
  }
  return rem === 1;
}

/* US-55: GiroCode-Datensatz (EPC069-12, Version 002, UTF-8). Reine Funktion; gibt den
   QR-Text zurück oder "" wenn IBAN fehlt/Betrag <= 0 (dann kein QR). Beträge mit Punkt. */
function nkGiroCode(o) {
  o = o || {};
  const iban = String(o.iban || "").replace(/\s+/g, "").toUpperCase();
  const betrag = +o.betrag || 0;
  if (!iban || !(betrag > 0)) return "";
  return [
    "BCD", "002", "1", "SCT",
    String(o.bic || "").replace(/\s+/g, "").toUpperCase(),
    String(o.empfaenger || "").substring(0, 70),
    iban,
    "EUR" + betrag.toFixed(2),
    "", "",
    String(o.zweck || "").substring(0, 140)
  ].join("\n");
}

/* US-96: beheizte Fläche einer Einheit = Gesamtfläche minus unbeheizte Fläche (z. B. Terrasse,
   Balkon). Ohne gesetzte unbeheizte Fläche identisch zur Gesamtfläche (rückwärtskompatibel). */
function nkBeheizteFlaeche(e) {
  return Math.max(0, (+(e && e.flaeche) || 0) - (+(e && e.unbeheizt) || 0));
}
function nkTotals(einheiten) {
  return {
    flaeche: einheiten.reduce((s, e) => s + (+e.flaeche || 0), 0),
    beheizt: einheiten.reduce((s, e) => s + nkBeheizteFlaeche(e), 0), // US-96
    personen: einheiten.reduce((s, e) => s + (+e.personen || 0), 0),
    einheiten: einheiten.length
  };
}

function nkFactor(e, schluessel, t) {
  if (schluessel === "flaeche") return t.flaeche ? (e.flaeche / t.flaeche) : 0;
  if (schluessel === "beheizt") return t.beheizt ? (nkBeheizteFlaeche(e) / t.beheizt) : 0; // US-96
  if (schluessel === "person")  return t.personen ? (e.personen / t.personen) : 0;
  return t.einheiten ? (1 / t.einheiten) : 0;
}

/* US-50: Einheiten-Teilnahme je Kostenart. Eine Einheit nimmt an Kostenart k teil, wenn ihre
   ID NICHT in k.ausgeschlossen steht (Default: alle nehmen teil). Der Verteilerfaktor wird
   über die Summe NUR der teilnehmenden Einheiten gebildet; Nicht-Teilnehmer erhalten 0. */
function nkTeilnahme(e, k) {
  const aus = (k && k.ausgeschlossen) || [];
  return aus.indexOf(e.id) < 0;
}
/* US-57: Summe der erfassten Verbräuche über die teilnehmenden Einheiten. */
function nkVerbrauchSumme(k, einheiten) {
  const vb = (k && k.verbrauch) || {};
  return (einheiten || []).filter(x => nkTeilnahme(x, k)).reduce((s, x) => s + (+vb[x.id] || 0), 0);
}
/* Ralf-Vorgabe 2026-07-13: Gesamtmenge für schluessel="verbrauch" – bevorzugt die beim Techem-
   Import gespeicherte Gesamtmenge der Liegenschaft (k.gesamtmenge), die schon auf dem ERSTEN
   importierten Mieter-PDF steht (jedes Techem-PDF nennt den Gebäude-Gesamtwert, nicht nur den
   eigenen Anteil) – anders als bei Fläche/Nutzeinheiten (Stammdaten, die schon vor jedem Import
   vollständig sein sollten) kommen Verbrauchswerte sukzessive an, ein Mieter-PDF nach dem anderen;
   die Live-Summe der bislang erfassten Einzelverbräuche (nkVerbrauchSumme) wäre bis zum letzten
   Import zwangsläufig zu niedrig. Ohne gespeicherte Gesamtmenge (manuell gepflegte, nicht
   importierte Verbrauchs-Kostenarten) bleibt die Live-Summe wie bisher die Grundlage. */
function nkVerbrauchGesamt(k, einheiten) {
  const g = +(k && k.gesamtmenge) || 0;
  return g > 0 ? g : nkVerbrauchSumme(k, einheiten);
}
/* US-124: Ein nicht erfasster Verbrauch zählt bei der Verteilung als 0. Ohne Gesamtmenge zahlen dann die übrigen
   Einheiten den Anteil mit, mit Gesamtmenge bleibt er beim Vermieter. Eine eingetragene 0 gilt als erfasst. */
function nkVerbrauchErfasst(k, e) { const v = ((k && k.verbrauch) || {})[e.id]; return v != null && v !== ""; }
function nkVerbrauchLuecke(k, einheiten) {
  if (!k || k.schluessel === "direkt" || !(k.schluessel === "verbrauch" || k.typ === "heizung")) return null;
  const summe = nkVerbrauchSumme(k, einheiten), gesamt = +k.gesamtmenge || 0;
  if (!(summe > 0)) { // gar kein Verbrauch: „nicht verteilbar“ meldet die Prüfliste selbst; ein Heizblock, der nach Verbrauch abgerechnet wurde, fiele still auf die Fläche zurück
    if (k.schluessel === "verbrauch" || !k.verbrauch) return null;
    return { fehlt: [], zuViel: false, summe, gesamt, text: "Noch kein Verbrauch erfasst. Bisher wird alles nach Fläche verteilt. Bitte Verbrauch je Einheit eintragen." };
  }
  const teil = (einheiten || []).filter(e => nkTeilnahme(e, k)), fehlt = teil.filter(e => !nkVerbrauchErfasst(k, e)).map(e => e.name);
  const zuViel = gesamt > 0 && summe > gesamt * 1.005; // 0,5 % Spielraum für gerundete Ablesewerte
  if (!fehlt.length && !zuViel) return null;
  const liste = fehlt.slice(0, 3).join(", ") + (fehlt.length > 3 ? " und " + (fehlt.length - 3) + " weitere" : "");
  const text = zuViel
    ? "Die Verbräuche der Einheiten ergeben zusammen mehr als die Gesamtmenge. Damit wird mehr verteilt, als angefallen ist. Bitte Verbräuche und Gesamtmenge prüfen."
    : "Verbrauch erst für " + (teil.length - fehlt.length) + " von " + teil.length + " Einheiten erfasst, es fehlt: " + liste + ". " +
      (gesamt > 0 ? "Der fehlende Anteil bleibt bisher bei dir." : "Den fehlenden Anteil zahlen bisher die anderen Mieter mit.") + " Bitte nachtragen, bei keinem Verbrauch eine 0.";
  return { fehlt, zuViel, summe, gesamt, text };
}
/* US-105: auffällig niedrigen Verbrauch je Einheit erkennen. Heuristik: je verbrauchsbasierter
   Position (bzw. Heizblock mit Verbrauch) den Verbrauch je m² bilden und Einheiten melden, deren
   Wert deutlich unter dem Median liegt (Default < 30 %). Nur bei genügend Einheiten (Default ≥ 3),
   damit der Median aussagekräftig ist – Hinweis auf mögliche Zähler-/Erfassungsfehler, kein Tor.
   Reine Funktion. */
function nkVerbrauchAusreisser(einheiten, kosten, opts) {
  const schwelle = (opts && opts.schwelle != null) ? +opts.schwelle : 0.3;
  const minEinh = (opts && opts.minEinheiten != null) ? +opts.minEinheiten : 3;
  const median = arr => { const a = arr.slice().sort((x, y) => x - y), m = a.length; return m ? (m % 2 ? a[(m - 1) / 2] : (a[m / 2 - 1] + a[m / 2]) / 2) : 0; };
  const out = [];
  (kosten || []).forEach(k => {
    if (!(nkVerbrauchSumme(k, einheiten) > 0)) return;
    const vb = k.verbrauch || {};
    const teil = (einheiten || []).filter(e => nkTeilnahme(e, k) && (+e.flaeche || 0) > 0 && nkVerbrauchErfasst(k, e)); // US-124: fehlende Werte meldet nkVerbrauchLuecke
    if (teil.length < minEinh) return;
    const perQm = teil.map(e => ({ name: e.name, q: (+vb[e.id] || 0) / (+e.flaeche || 1) }));
    const med = median(perQm.map(x => x.q));
    if (!(med > 0)) return;
    perQm.forEach(x => { if (x.q < schwelle * med) out.push({ einheit: x.name, kostenart: k.bez, perQm: Math.round(x.q * 1000) / 1000, median: Math.round(med * 1000) / 1000 }); });
  });
  return out;
}
/* US-94: Grundkostenanteil eines Heizblocks in Prozent (Default 30). Gesetzlich zulässig ist ein
   Verbrauchsanteil von 50–70 % (§ 7/§ 8 HeizkostenV), also ein Grundanteil von 30–50 %; Werte
   außerhalb werden in diesen Rahmen geklemmt. */
function nkHeizGrundProzent(k) {
  let g = k && k.grundProzent;
  g = (g == null || isNaN(+g)) ? 30 : +g;
  return Math.max(30, Math.min(50, g));
}
/* US-94: Ist für diesen Heizblock die Grund-/Verbrauchsaufteilung aktiv? Nur wenn es ein Heizblock
   ist, noch keine Teilposition (_split), und tatsächlich Verbrauch je Einheit erfasst wurde – sonst
   Fallback auf die bisherige Verteilung (mit Plausi-Warnung, siehe nkHeizOhneVerbrauch). */
function nkHeizSplitAktiv(k, einheiten) {
  return !!(k && k.typ === "heizung" && !k._split && nkVerbrauchSumme(k, einheiten) > 0);
}
/* US-94: Heizblöcke in zwei Teilpositionen aufteilen – Grundkosten (nach Fläche) und
   Verbrauchskosten (nach erfasstem Verbrauch). Betrag, CO2 (kg/€) und begünstigte Arbeitskosten
   werden anteilig auf beide Teile verteilt (Summe bleibt erhalten). Idempotent (Teilpositionen
   tragen _split und werden nicht erneut geteilt). Nicht aufzuteilende Positionen bleiben unverändert. */
function nkExpandHeizSplit(kosten, einheiten) {
  const out = [];
  (kosten || []).forEach(k => {
    if (!nkHeizSplitAktiv(k, einheiten)) { out.push(k); return; }
    const g = nkHeizGrundProzent(k), gf = g / 100, vf = 1 - gf;
    const betrag = +k.betrag || 0, grundBetrag = nkCentRund(betrag * gf); // US-142: beide Teile in ganzen Cent, Summe bleibt der Betrag
    const teil = (suffix, frac, schluessel, neuBetrag) => Object.assign({}, k, {
      _split: suffix,
      bez: k.bez + (suffix === "grund" ? " – Grundkosten (" + g + " %)" : " – Verbrauch (" + (100 - g) + " %)"),
      betrag: neuBetrag, schluessel: schluessel,
      co2Kg: (+k.co2Kg || 0) * frac, co2Kosten: (+k.co2Kosten || 0) * frac, arbeitskosten: (+k.arbeitskosten || 0) * frac
    });
    out.push(teil("grund", gf, "beheizt", grundBetrag)); // US-96: Grundkosten nach beheizter Fläche
    out.push(teil("verbrauch", vf, "verbrauch", betrag - grundBetrag));
  });
  return out;
}
/* US-94: Heizblöcke, bei denen die gesetzliche Aufteilung mangels erfasstem Verbrauch (noch) nicht
   greift – für eine Plausi-Warnung. */
function nkHeizOhneVerbrauch(kosten, einheiten) {
  return (kosten || []).filter(k => k && k.typ === "heizung" && !k._split && nkVerbrauchSumme(k, einheiten) <= 0);
}
/* US-103: Kleinreparaturen/Direktkosten je Einheit gegen die zulässigen Grenzen prüfen.
   Datenbasis sind „direkt" einer Einheit zugeordnete Positionen. Anerkannte Grenzen (Rechtsprechung):
   Jahresdeckel i. d. R. 6–8 % der Jahres(netto)kaltmiete (Default 8 %) und Einzelgrenze ~100 €.
   Hinweis: Kleinreparaturen sind NICHT über die Betriebskosten umlagefähig – die Prüfung dient dem
   Tracking der Kleinreparaturklausel. Liefert eine Liste von Warnungen (reine Funktion). */
function nkKleinrepWarnungen(einheiten, kosten, objekt, opts) {
  const prozent = (opts && opts.prozent != null) ? +opts.prozent : 8;
  const einzel = (opts && opts.einzel != null) ? +opts.einzel : 100;
  const o = objekt || {}, warn = [];
  (einheiten || []).forEach(e => {
    const direkt = (kosten || []).filter(k => k && k.schluessel === "direkt" && k.direktEinheit === e.id);
    if (!direkt.length) return;
    const summe = direkt.reduce((s, k) => s + (+k.betrag || 0), 0);
    const jahresKalt = (e.mv || []).reduce((s, m) => {
      const za = nkZeitanteil(m.von, nkMvEnde(m, o.bis), o.von, o.bis);
      const mon = nkAktiveMonate(m.von, nkMvEnde(m, o.bis), o.von, o.bis); /* US-185: Mittel der im Zeitraum gültigen Mieten */
      return s + (mon.length ? mon.reduce((x, k) => x + nkMieteAm(m, k + "-01"), 0) / mon.length : +m.grundmiete || 0) * 12 * za;
    }, 0);
    const grenze = jahresKalt > 0 ? Math.round(jahresKalt * prozent / 100 * 100) / 100 : null;
    const einzelUeber = direkt.filter(k => (+k.betrag || 0) > einzel).map(k => k.bez || "(ohne Bezeichnung)");
    if (grenze != null && summe > grenze + 0.005) warn.push({ einheit: e.name, art: "jahr", summe: summe, grenze: grenze, prozent: prozent, jahresKalt: Math.round(jahresKalt * 100) / 100 });
    if (einzelUeber.length) warn.push({ einheit: e.name, art: "einzel", einzel: einzel, positionen: einzelUeber });
  });
  return warn;
}
function nkFaktorFuer(e, k, einheiten) {
  if (k && k.schluessel === "direkt") return e.id === k.direktEinheit ? 1 : 0; // US-22: 100 % auf eine Einheit
  if (!nkTeilnahme(e, k)) return 0;
  if (k && k.schluessel === "verbrauch") { // US-57: Anteil = Einheit-Verbrauch ÷ Gesamtverbrauch
    const total = nkVerbrauchGesamt(k, einheiten);
    return total > 0 ? ((+(k.verbrauch || {})[e.id] || 0) / total) : 0;
  }
  const teil = (einheiten || []).filter(x => nkTeilnahme(x, k));
  return nkFactor(e, k.schluessel, nkTotals(teil));
}
function nkAusschlussNamen(k, einheiten) {
  const aus = (k && k.ausgeschlossen) || [];
  if (!aus.length) return [];
  return (einheiten || []).filter(e => aus.indexOf(e.id) >= 0).map(e => e.name);
}

/* US-142: kaufmännisch auf ganze Cent; die winzige Korrektur gleicht Rechenungenauigkeiten wie 1,005 → 1,00499… aus. */
function nkCentRund(n) { const v = (+n || 0) * 100; return (Math.sign(v) * Math.round(Math.abs(v) + 1e-6)) / 100 || 0; }
/* US-142: Größte-Reste-Verfahren. Verteilt zielCent auf die exakten Cent-Werte: erst abrunden, dann bekommen die größten
   Reste je einen Cent. Bei gleichem Rest gewinnt die frühere Stelle. Wer nichts zu tragen hat (0), bekommt keinen Restcent. */
function nkRestcents(exakt, zielCent) {
  const w = exakt.map(x => Math.round((+x || 0) * 1e6) / 1e6), aus = w.map(Math.floor);
  let rest = zielCent - aus.reduce((s, x) => s + x, 0);
  const rang = w.map((x, i) => ({ i: i, r: Math.round((x - aus[i]) * 1e6), aktiv: x !== 0 })).filter(x => x.aktiv).sort((a, b) => b.r - a.r || a.i - b.i);
  for (let n = 0; rest > 0 && rang.length; n++, rest--) aus[rang[n % rang.length].i]++;
  return aus;
}
/* US-142: centgenaue Verteilung jeder Kostenposition auf alle Mietverhältnisse und den Leerstand (Vermieter).
   K = Positionen NACH nkExpandHeizSplit. Liefert je Position { mv: [je Einheit][je Mietverhältnis] in €, leer: [je Einheit] in € }.
   Reihenfolge bei gleichem Rest: Einheiten wie erfasst, darin die Mietverhältnisse, zuletzt der Leerstand.
   Ziel ist der Betrag der Position. Geht rechnerisch nicht alles auf (Hauptzähler größer als die Summe der Wohnungszähler,
   überschneidende Mietzeiten, eigener Heizzeitraum), ist es die auf Cent gerundete Summe der exakten Anteile. */
function nkCentVerteilung(K, einheiten, objekt) {
  const o = objekt || {}, E = einheiten || [];
  return (K || []).map(k => {
    const gesamt = +k.betrag || 0, exakt = [], orte = [], leere = [];
    E.forEach((e, ei) => {
      const voll = gesamt * nkFaktorFuer(e, k, E) * 100; let belegt = 0;
      (e.mv || []).forEach((m, mi) => {
        const bis = nkMvEnde(m, o.bis), za = nkZeitanteil(m.von, bis, o.von, o.bis); belegt += za;
        exakt.push(voll * ((k.von && k.bis) ? nkZeitanteil(m.von, bis, k.von, k.bis) : za)); orte.push([ei, mi]);
      });
      leere.push([ei, voll * Math.max(0, 1 - belegt)]);
    });
    leere.forEach(l => { exakt.push(l[1]); orte.push([l[0], -1]); });
    const summe = exakt.reduce((s, x) => s + x, 0), ziel = Math.round(nkCentRund(Math.abs(summe / 100 - gesamt) < 1e-6 ? gesamt : summe / 100) * 100);
    const cent = nkRestcents(exakt, ziel), aus = { mv: E.map(() => []), leer: E.map(() => 0) };
    orte.forEach((p, i) => { if (p[1] < 0) aus.leer[p[0]] = cent[i] / 100; else aus.mv[p[0]][p[1]] = cent[i] / 100; });
    return aus;
  });
}

function nkAnteilOf(e, kosten, einheiten) {
  return nkExpandHeizSplit(kosten || [], einheiten).reduce((s, k) => s + (+k.betrag || 0) * nkFaktorFuer(e, k, einheiten), 0);
}
/* US-07 Fix 2026-07-13 (Ralf-Fund anhand einer echten Techem-Abrechnung): der Mieteranteil an den
   CO2-Kosten EINER Heizungs-Position darf NICHT über den HeizkostenV-Grundkosten/Verbrauchskosten-
   Split (Fläche/Verbrauch, s. nkExpandHeizSplit) berechnet werden – der teilt nur die Energiekosten
   auf, nicht das CO2. Techem selbst wendet auf die CO2-Kosten direkt "Ihr Anteil an den
   Gesamtkosten" DIESER Position an (Ihre Heizkosten ÷ Gesamtheizkosten), unabhängig von jeder
   Grund-/Verbrauchs-Aufteilung. Reine Prozentzahl (0..1) – nkAnteilOf(e,[k],einheiten) kennt den
   Split intern bereits (für die € -Verteilung), hier nur durch k.betrag geteilt, um die reine
   Anteils-Prozentzahl zu gewinnen, auf die dann k.co2Kosten (unangetastet vom Split) angewendet
   wird, s. nkMieterAbrechnung. */
function nkHeizBlockMieterProzent(k, e, einheiten) {
  const gesamt = +(k && k.betrag) || 0;
  return gesamt > 0 ? (nkAnteilOf(e, [k], einheiten) / gesamt) : 0;
}

/* US-59: Anzeige-Einheit je Verteilerschlüssel (kurz, ohne Zusatztext). Bei Verbrauch aus der
   Position (k.einheit), z. B. „kWh" oder „m³". */
function nkSchluesselEinheit(k) {
  const s = k && k.schluessel;
  if (s === "flaeche" || s === "beheizt") return "m²";
  if (s === "person") return "Pers.";
  if (s === "einheit") return "Whg.";
  if (s === "verbrauch") return (k && k.einheit) || "Einh.";
  return ""; // direkt
}
function nkLineItemsFor(e, kosten, einheiten) {
  return (kosten || []).map(k => {
    const f = nkFaktorFuer(e, k, einheiten);
    const gesamt = +k.betrag || 0;
    const teil = (einheiten || []).filter(x => nkTeilnahme(x, k));
    // US-59: Spaltenwerte für den Rechenweg (Gesamteinheiten, Ihre Einheiten, Preis je Einheit).
    let basis = 0, ihre = 0;
    if (k.schluessel === "flaeche") { basis = nkTotals(teil).flaeche; ihre = nkTeilnahme(e, k) ? (+e.flaeche || 0) : 0; }
    else if (k.schluessel === "beheizt") { basis = nkTotals(teil).beheizt; ihre = nkTeilnahme(e, k) ? nkBeheizteFlaeche(e) : 0; } // US-96
    else if (k.schluessel === "person") { basis = nkTotals(teil).personen; ihre = nkTeilnahme(e, k) ? (+e.personen || 0) : 0; }
    else if (k.schluessel === "einheit") { basis = nkTotals(teil).einheiten; ihre = nkTeilnahme(e, k) ? 1 : 0; }
    else if (k.schluessel === "verbrauch") { basis = nkVerbrauchGesamt(k, einheiten); ihre = nkTeilnahme(e, k) ? (+(k.verbrauch || {})[e.id] || 0) : 0; }
    else if (k.schluessel === "direkt") { basis = 0; ihre = (e.id === k.direktEinheit) ? 1 : 0; }
    const preisJeEinheit = basis > 0 ? gesamt / basis : 0;
    return {
      bez: k.bez, gesamt: gesamt, schluessel: k.schluessel, vorsteuer: +k.vorsteuer || 0,
      faktor: f, anteil: gesamt * f, von: k.von, bis: k.bis,
      basis: basis, ihreEinheiten: ihre, preisJeEinheit: preisJeEinheit, einheitLabel: nkSchluesselEinheit(k),
      /* Fund im Code-Review 2026-07-10: die Rubrik wurde bislang von den Aufrufern über den
         Index im ORIGINAL-kosten-Array nachgeschlagen (state.kosten[ix]). nkExpandHeizSplit teilt
         Heizblöcke aber in zwei Zeilen auf, wodurch alle nachfolgenden Indizes gegenüber dem
         Original-Array verschoben sind -> falsche Rubrik-Zuordnung/Zwischensummen im Rechenweg und
         im versendeten PDF. Rubrik/Typ hier direkt am Zeilen-Objekt mitgeben (nkRubrik(o.i) statt
         nkRubrik(state.kosten[o.ix]) in view-abrechnung.js/pdf.js), damit kein Index mehr nötig ist. */
      rubrik: k.rubrik, typ: k.typ
    };
  });
}

/* Umsatzsteuer (US-20). Reine Funktionen. Hinweis: steuerlich noch zu verifizieren. */
function nkNetto(brutto, satz) {
  return (+brutto || 0) / (1 + (+satz || 0) / 100);
}
function nkVorschlagVorsteuer(bez) {
  const b = String(bez || "").toLowerCase();
  if (b.includes("grundsteuer") || b.includes("versicherung")) return 0;
  if (b.includes("müll") || b.includes("mull") || b.includes("wasser") || b.includes("abwasser")) return 7;
  return 19;
}
/* Mieterbetrag je Typ: privat = brutto wie erfasst; gewerblich = Positionen netto stellen,
   summieren, am Ende einheitlich 19 % aufschlagen. items: [{anteil, vorsteuer}]. */
function nkMieterBetrag(items, gewerblich) {
  if (!gewerblich) {
    const b = nkCentRund((items || []).reduce((s, i) => s + (+i.anteil || 0), 0));
    return { netto: b, ust: 0, brutto: b, gewerblich: false };
  }
  // US-99/US-20: Nebenkosten sind bei umsatzsteueroptierter Gewerbevermietung eine unselbständige
  // Nebenleistung der Vermietung und unterliegen EINHEITLICH dem Regelsatz (19 %) – unabhängig vom
  // Vorsteuersatz der Eingangskosten (auch 7 %-Positionen wie Wasser und USt-freie wie Grundsteuer).
  // Also: je Position den Netto-Wert bilden (Vorsteuer der Kostenart herausrechnen, da der Vermieter
  // sie zieht) und auf die Netto-Summe 19 % USt aufschlagen. (BGH; Haufe/IVD.)
  // US-142: jede Zeile und die Umsatzsteuer in ganzen Cent, damit die gedruckten Beträge aufgehen.
  const netto = nkCentRund((items || []).reduce((s, i) => s + nkCentRund(nkNetto(i.anteil, i.vorsteuer)), 0));
  const ust = nkCentRund(netto * (NK_UST_SATZ / 100));
  return { netto: netto, ust: ust, brutto: nkCentRund(netto + ust), gewerblich: true };
}

/* Eigentümer-Gesamtübersicht (US-18): je Mieter Anteil, Vorauszahlung, Saldo plus Summen. */
function nkOwnerOverview(einheiten, kosten) {
  const rows = einheiten.map(e => {
    const anteil = nkAnteilOf(e, kosten, einheiten);
    const voraus = +e.voraus || 0;
    return { name: e.name, mieter: e.mieter, anteil, voraus, saldo: anteil - voraus };
  });
  const totalAnteil = rows.reduce((s, r) => s + r.anteil, 0);
  const totalVoraus = rows.reduce((s, r) => s + r.voraus, 0);
  return { rows, totalAnteil, totalVoraus, totalSaldo: totalAnteil - totalVoraus };
}

/* Verteilerschlüssel-Vorschlag je Kostenart (US-03). Reine Funktion; in der UI überschreibbar.
   Reihenfolge beachten: spezifischere Begriffe (warmwasser, abwasser) vor allgemeineren (wasser). */
const NK_SCHLUESSEL_VORSCHLAG = [
  ["grundsteuer", "flaeche"],
  ["versicherung", "flaeche"],
  ["allgemeinstrom", "flaeche"],
  ["strom", "flaeche"],
  ["hauswart", "flaeche"],
  ["hausmeister", "flaeche"],
  ["garten", "flaeche"],
  ["reinigung", "flaeche"],
  ["schornstein", "flaeche"],
  ["aufzug", "flaeche"],
  ["heizung", "flaeche"],
  ["warmwasser", "flaeche"],
  ["abwasser", "person"],
  ["wasser", "person"],
  ["müll", "einheit"],
  ["mull", "einheit"]
];
function nkVorschlagSchluessel(bez) {
  const b = String(bez || "").toLowerCase();
  for (const [key, sch] of NK_SCHLUESSEL_VORSCHLAG) {
    if (b.includes(key)) return sch;
  }
  return "flaeche";
}

/* US-58: Rubriken (Kostengruppen) in fester Reihenfolge wie bei Messdienst-Abrechnungen.
   nkRubrik liefert die explizit gesetzte Rubrik (k.rubrik) oder einen Vorschlag aus Typ,
   Schlüssel und Bezeichnung. Reine Funktion. */
const NK_RUBRIKEN = ["Heizkosten", "Warmwasserkosten", "Kaltwasserkosten", "Betriebskosten", "Direktkosten", "Sonstige"];
function nkRubrik(k) {
  if (k && k.rubrik) return k.rubrik;
  if (k && k.typ === "heizung") return "Heizkosten";
  if (k && k.schluessel === "direkt") return "Direktkosten";
  const b = String((k && k.bez) || "").toLowerCase();
  if (b.includes("heiz")) return "Heizkosten";
  if (b.includes("warmwasser")) return "Warmwasserkosten";
  if (b.includes("kaltwasser") || b.includes("schmutzwasser") || b.includes("abwasser") || b.includes("wasser")) return "Kaltwasserkosten";
  return "Betriebskosten";
}
/* US-89: effektive, geordnete Rubriken-Liste eines Objekts. objekt.rubriken (falls gesetzt),
   sonst die typischen NK_RUBRIKEN. Tatsächlich verwendete Rubriken, die in der Liste fehlen,
   werden hinten ergänzt – so verliert keine Position ihre Gruppe. Reine Funktion. */
function nkRubrikenListe(objekt, kosten) {
  const basis = (objekt && Array.isArray(objekt.rubriken) && objekt.rubriken.length) ? objekt.rubriken.slice() : NK_RUBRIKEN.slice();
  (kosten || []).forEach(k => { const r = nkRubrik(k); if (r && basis.indexOf(r) < 0) basis.push(r); });
  return basis;
}
/* US-89: Element in einem Array von Index `from` nach `to` verschieben (neue Kopie, keine
   Mutation). Ungültiges `from` lässt das Array unverändert; `to` wird in die Grenzen geklemmt. */
function nkArrMove(arr, from, to) {
  const a = (arr || []).slice();
  if (from < 0 || from >= a.length) return a;
  to = Math.max(0, Math.min(to, a.length - 1));
  const el = a.splice(from, 1)[0];
  a.splice(to, 0, el);
  return a;
}
/* US-89 (Phase 2): Element (per id) vor das Ziel-Element (per id) einsortieren – Grundlage des
   Drag & Drop in der Kostenliste. zielId null/unbekannt => ans Ende. Erwartet Objekte mit `id`.
   Neue Array-Kopie (keine Mutation). Reine Funktion. */
function nkListeEinsortieren(items, dragId, zielId) {
  const a = (items || []).slice();
  const di = a.findIndex(x => x && x.id === dragId);
  if (di < 0) return a;
  const el = a.splice(di, 1)[0];
  const zi = (zielId == null) ? -1 : a.findIndex(x => x && x.id === zielId);
  if (zi < 0) a.push(el); else a.splice(zi, 0, el);
  return a;
}

/* US-32: §35a EStG – begünstigter Arbeitskosten-Anteil je Position, getrennt nach
   haushaltsnahen Dienstleistungen und Handwerkerleistungen. Elster-Zeilen als pflegbarer
   Referenztext (Steuerjahr), da sich die Formularzeilen jährlich ändern können.
   Hinweis: keine Steuerberatung; gilt nur für private (nicht gewerbliche) Mietverhältnisse. */
const NK_P35A_STEUERJAHR = "2024";
const NK_P35A = {
  dienstleistung: { label: "Haushaltsnahe Dienstleistungen", elster: "Anlage Haushaltsnahe Aufwendungen, Zeile 5", satz: 20, maxErmaessigung: 4000 },
  handwerker:     { label: "Handwerkerleistungen", elster: "Anlage Haushaltsnahe Aufwendungen, Zeilen 6–9 (Summe in Zeile 9)", satz: 20, maxErmaessigung: 1200 }
};
function nkP35aKategorieVorschlag(bez) {
  const b = String(bez || "").toLowerCase();
  if (/(wartung|reparatur|schornstein|instandhalt|instandsetz)/.test(b)) return "handwerker";
  if (/(hauswart|hausmeister|garten|reinig|winterdienst|treppen)/.test(b)) return "dienstleistung";
  return "";
}
/* Effektive Kategorie: explizit gesetzt (k.p35a) sticht; "keine" = nicht begünstigt; sonst Vorschlag. */
function nkP35aKategorie(k) {
  if (k && k.p35a) return k.p35a === "keine" ? "" : k.p35a;
  return nkP35aKategorieVorschlag(k && k.bez);
}

/* Notizen-System (US-19): Anzahl noch nicht geprüfter Kostenpositionen. */
function nkUngeprueftAnzahl(kosten) {
  return (kosten || []).filter(k => (k.status || "vorlaeufig") !== "geprueft").length;
}

/* Persistenz (US-27): State aus JSON laden und grob prüfen. Gibt Objekt oder null zurück. */
function nkParseState(json) {
  try {
    const o = JSON.parse(json);
    if (o && typeof o === "object" && Array.isArray(o.einheiten) && Array.isArray(o.kosten)) return o;
    return null;
  } catch (e) { return null; }
}

/* Mietanpassung (US-21): ist die nächste Anpassung in <= schwelleMonate ab heute fällig? */
function nkBaldFaellig(zielDatum, heuteDatum, schwelleMonate) {
  const ziel = nkDatum(zielDatum), heute = nkDatum(heuteDatum);
  if (!ziel || !heute) return false;
  const grenze = new Date(Date.UTC(heute.getUTCFullYear(), heute.getUTCMonth() + (+schwelleMonate || 0), heute.getUTCDate()));
  return ziel >= heute && ziel <= grenze;
}

/* Zahlungseingänge (US-28): monatlicher Soll-Betrag und aktive Monate. */
function nkSollMonat(grundmiete, nkMonat, stellplaetze) {
  return nkCentRund((+grundmiete || 0) + (+nkMonat || 0) + (+stellplaetze || 0));
}
/* ---------- US-202: Stellplätze ----------
   Ein Gesamtpreis für alle Stellplätze (m.stellGesamt) und ihre Anzahl, ab Beginn. m.stellAb = [{ab:"JJJJ-MM", anzahl, betrag}] ab dem
   jeweiligen Monat. Ältere Stände kennen nur den Preis je Stellplatz (m.stellPreis), daraus ergibt sich die Summe. */
function nkStellStart(m) {
  const anzahl = +(m && m.stellAnzahl) || 0;
  return { anzahl, betrag: !anzahl ? 0 : m.stellGesamt != null ? +m.stellGesamt || 0 : nkCentRund(anzahl * (+m.stellPreis || 0)) };
}
function nkStellListe(m) { return nkVorausListe({ vorausAb: m && m.stellAb }); }
function nkStellAm(m, monat) {
  return nkStellListe(m).reduce((v, a) => monat && a.ab <= monat ? { anzahl: +a.anzahl || 0, betrag: +a.betrag || 0 } : v, nkStellStart(m));
}
/* Eingabe übernehmen: Ohne Stellplatz kein Preis, mit Preis mindestens ein Stellplatz. */
function nkStellSetzen(s, feld, wert) {
  const w = Math.max(0, +wert || 0);
  if (feld === "anzahl") { const a = Math.round(w); return { anzahl: a, betrag: a ? s.betrag : 0 }; }
  return { anzahl: w && !s.anzahl ? 1 : s.anzahl, betrag: nkCentRund(w) };
}
function nkStellText(anzahl) { return +anzahl > 1 ? "Stellplätze (" + (+anzahl) + ")" : "Stellplatz"; }
/* Soll eines Monats aus den dort gültigen Beträgen, ohne eingefrorenen Wert. */
function nkSollLive(m, monat) { return nkSollMonat(nkMieteAm(m, monat + "-01"), nkMonatNK(m, monat), nkStellAm(m, monat).betrag); }
/* US-201: Verlauf eines Werts im Abrechnungszeitraum: [{ab, w}], eine Zeile je Änderung. */
function nkVerlauf(m, objekt, wert) {
  const o = objekt || {}, out = []; let zuletzt;
  nkAktiveMonate(m.von, nkMvEnde(m, o.bis), o.von, o.bis).forEach(k => { const w = wert(m, k), j = JSON.stringify(w); if (!out.length || j !== zuletzt) out.push({ ab: k, w }); zuletzt = j; });
  return out;
}
/* US-77: Zusammensetzung des Monats-Solls als Teile (Nettokaltmiete + NK-Vorauszahlung +
   Stellplatz). Komponenten mit 0 € werden weggelassen. Reine Funktion (Formatierung im View). */
function nkSollTeile(grundmiete, nkMonat, stell) {
  const teile = [];
  const g = +grundmiete || 0, nk = +nkMonat || 0, st = (stell && +stell.betrag) || 0;
  if (g) teile.push({ label: "Nettokaltmiete", betrag: g });
  if (nk) teile.push({ label: "NK-Vorauszahlung", betrag: nk });
  if (st) teile.push({ label: nkStellText(stell.anzahl), betrag: st });
  return teile;
}
/* Soll eines Monats: eingefrorener Wert, sonst die im Monat gültige Miete. Gezahlt: Betrag, sonst alter Haken = voll. */
function nkSollAm(m, monat) {
  const snap = m.sollSnap || {};
  return monat in snap ? +snap[monat] : nkSollLive(m, monat);
}
function nkErhaltenAm(m, monat) {
  const erh = m.erhalten || {};
  return monat in erh ? (+erh[monat] || 0) : ((m.bezahlt || {})[monat] ? nkSollAm(m, monat) : 0);
}
/* US-179: Stand eines Mieters über alle fälligen Monate. faellig = Monatsliste; gezählt wird auch, was schon für spätere
   Monate da ist (bis = letzter Monat, der zu diesem Objekt gehört, leer = offen). stand > 0 Rückstand, < 0 Guthaben. */
function nkMietstand(m, faellig, bis) {
  const f = (faellig || []).filter(k => !nkMonatZu(m, k)), ab = f[0] || "", letzter = f[f.length - 1] || "", bez = m.bezahlt || {};
  const spaeter = [...new Set(Object.keys(m.erhalten || {}).concat(Object.keys(bez).filter(k => bez[k])))].filter(k => ab && k > letzter && (!bis || k <= bis));
  const soll = nkCentRund(f.reduce((s, k) => s + nkSollAm(m, k), 0)), erhalten = nkCentRund(f.concat(spaeter).reduce((s, k) => s + nkErhaltenAm(m, k), 0));
  return { soll, erhalten, stand: nkCentRund(soll - erhalten), offen: f.filter(k => nkErhaltenAm(m, k) + 0.005 < nkSollAm(m, k)) };
}
/* ---------- US-190: Monate abschließen, Einmalzahlungen ----------
   m.zahlZu = "JJJJ-MM": Monate bis dahin sind außerhalb von NeKoFix geklärt und zählen nicht zum Rückstand. Erfasste
   Zahlungen und die Vorauszahlung in der Abrechnung bleiben unverändert. */
function nkMonatZu(m, monat) { return !!(m && m.zahlZu) && monat <= m.zahlZu; }
/* m.sonder = [{id, art, datum, betrag, bank?}], keine Miete: art "voraus" = Einmalzahlung auf die Nebenkosten dieses Jahrgangs
   (steckt in m.einmal und m.voraus), "abrechnung" = Nachzahlung aus einer Abrechnung (zählt nirgends). bank = vom Kontoauszug. */
function nkSonderSumme(m) { return nkCentRund(((m && m.sonder) || []).reduce((s, x) => s + (x.art === "voraus" ? +x.betrag || 0 : 0), 0)); }
function nkSonderSetzen(m, liste) {
  const alt = nkSonderSumme(m);
  if ((liste || []).length) m.sonder = liste; else delete m.sonder;
  const diff = nkCentRund(nkSonderSumme(m) - alt);
  m.einmal = nkCentRund((+m.einmal || 0) + diff); m.voraus = nkCentRund((+m.voraus || 0) + diff);
  return m;
}
function nkSonderNeueId(m) { return ((m && m.sonder) || []).reduce((n, x) => Math.max(n, +x.id || 0), 0) + 1; }
const nkTageAbstand = (a, b) => a && b ? Math.abs(Date.parse(a) - Date.parse(b)) / 86400000 : Infinity;
/* Von Hand erfasste Sonderzahlung, die zu einer Kontobuchung passt (gleicher Betrag, höchstens 31 Tage Abstand). */
function nkSonderZwilling(m, e, art) {
  return ((m && m.sonder) || []).find(x => !x.bank && (!art || x.art === art) && nkCent(x.betrag) && nkCent(x.betrag) === nkCent(e.betrag) && nkTageAbstand(x.datum, e.datum) <= 31) || null;
}
/* Kontobuchung aus dem Mietmonat nehmen und als Sonderzahlung führen; eine von Hand erfasste gleiche wird verknüpft statt verdoppelt. */
function nkSonderAusBuchung(m, e, art) {
  const z = nkSonderZwilling(m, e, art) || nkSonderZwilling(m, e), id = z ? z.id : nkSonderNeueId(m), neu = { id, art, datum: e.datum || "", betrag: +e.betrag || 0, bank: true };
  m.erhalten = Object.assign({}, m.erhalten, { [e.monat]: nkCentRund(nkErhaltenAm(m, e.monat) - e.betrag) });
  if (m.erhaltenVorschlag) { delete m.erhaltenVorschlag[e.monat]; if (!Object.keys(m.erhaltenVorschlag).length) delete m.erhaltenVorschlag; }
  nkSonderSetzen(m, z ? m.sonder.map(x => x === z ? neu : x) : (m.sonder || []).concat(neu));
  e.monat = ""; e.sonder = id;
  return m;
}
/* Sonderzahlung löschen. Kam sie vom Konto, zählt sie wieder als Miete im Monat der Buchung. */
function nkSonderEntfernen(m, id, gebucht) {
  nkSonderSetzen(m, (m.sonder || []).filter(x => x.id !== id));
  (gebucht || []).filter(e => e.art === "mieter" && e.id === m.id && e.sonder === id).forEach(e => {
    e.monat = String(e.datum || "").slice(0, 7); delete e.sonder;
    m.erhalten = Object.assign({}, m.erhalten, { [e.monat]: nkCentRund(nkErhaltenAm(m, e.monat) + e.betrag) });
  });
  return m;
}
/* Kontobuchungen, die als Miete zählen, aber nach Text oder gleicher Handeingabe keine sind: [{i, e, grund}] */
function nkSonderHinweise(m, gebucht) {
  const out = [];
  (gebucht || []).forEach((e, i) => {
    if (e.art !== "mieter" || e.id !== m.id || !e.monat || !(e.betrag > 0) || e.mieteOk) return;
    if (nkSonderZwilling(m, e)) out.push({ i, e, grund: "zwilling" });
    else if (!nkMonatZu(m, e.monat) && /nachzahl|abrechnung|einmalzahl|sonderzahl/.test(nkNormName(e.zweck))) out.push({ i, e, grund: "text" });
  });
  return out;
}
/* US-79: Mietrückstand des Abrechnungszeitraums = offene Soll-Miete (Summe Soll − Summe
   erhalten über die aktiven Monate, >= 0). Identisch zur Summe im Zahlungen-Reiter; mvBis ist
   das effektive Mietende (nkMvEnde). Reine Funktion. */
function nkMietrueckstand(m, mvBis, pVon, pBis) {
  const monate = nkAktiveMonate(m.von, mvBis, pVon, pBis).filter(k => !nkMonatZu(m, k)); // US-190
  const sumSoll = monate.reduce((s, k) => s + nkSollAm(m, k), 0), sumErh = monate.reduce((s, k) => s + nkErhaltenAm(m, k), 0);
  return Math.max(0, Math.round((sumSoll - sumErh) * 100) / 100);
}
/* US-35: monatliche NK-Vorauszahlung eines Mietverhältnisses – Monatsbetrag, sonst aus
   Jahressumme ÷ Monate gerundet. Reine Funktion (aus view.js nach calc.js verschoben).
   US-64: mit monat ("JJJJ-MM") der in diesem Monat gültige Betrag, ohne der zuletzt vereinbarte. */
function nkMonatNK(m, monat) {
  if (nkVorausListe(m).length) return monat ? nkVorausAm(m, monat) : nkVorausStand(m);
  return (+m.vmonat) || Math.round(((+m.voraus || 0) - (+m.einmal || 0)) / (m.vmonate || 12)); // US-190: Einmalzahlung ist kein Monatsbetrag
}
/* ---------- US-64: Vorauszahlung ändert sich im Laufe des Jahres ----------
   m.vmonat gilt ab Beginn, m.vorausAb = [{ab:"JJJJ-MM", betrag}] ab dem jeweiligen Monat. */
function nkVorausListe(m) {
  return ((m && m.vorausAb) || []).filter(a => a && /^\d{4}-\d{2}$/.test(a.ab)).slice().sort((a, b) => a.ab.localeCompare(b.ab));
}
function nkVorausAm(m, monat) {
  return nkVorausListe(m).reduce((v, a) => a.ab <= monat ? (+a.betrag || 0) : v, +(m && m.vmonat) || 0);
}
/* US-201: Änderungen bis zum Ende des Abrechnungszeitraums. Spätere zählen nur für „Zahlungen (Ist)“ und das Folgejahr. */
function nkVorausBis(m, bis) { const k = String(bis || "").slice(0, 7); return nkVorausListe(m).filter(a => !k || a.ab <= k); }
function nkVorausStand(m, bis) {
  const l = nkVorausBis(m, bis); return l.length ? (+l[l.length - 1].betrag || 0) : (+(m && m.vmonat) || 0);
}
/* Vorauszahlung im Abrechnungszeitraum. Ohne Änderung gilt wie bisher der gespeicherte Wert. */
function nkVorausSumme(m, objekt) {
  const o = objekt || {}, gespeichert = +(m && m.voraus) || 0;
  if (!nkVorausBis(m, o.bis).length) return gespeichert;
  const monate = nkAktiveMonate(m.von, nkMvEnde(m, o.bis), o.von, o.bis);
  return monate.length ? nkCentRund(monate.reduce((s, k) => s + nkVorausAm(m, k), 0) + (+m.einmal || 0)) : gespeichert;
}
/* Änderungen setzen. Eingefrorene Soll-Beträge bezahlter Monate wandern um den Unterschied mit, sonst zeigte ein
   rückwirkend geänderter Monat weiter das alte Soll und der fehlende Rest bliebe unbemerkt. */
function nkVorausAendern(m, liste, objekt) {
  const alt = { vmonat: m.vmonat, vorausAb: m.vorausAb }, neu = nkVorausListe({ vorausAb: liste });
  if (neu.length) m.vorausAb = neu; else delete m.vorausAb;
  const diff = k => nkVorausAm(m, k) - nkVorausAm(alt, k);
  Object.keys(m.bezahlt || {}).forEach(k => { /* alte Haken ohne Betrag: Der damals gezahlte Betrag bleibt */
    if (!m.bezahlt[k] || (m.erhalten && k in m.erhalten) || !diff(k)) return;
    const soll = (m.sollSnap && k in m.sollSnap) ? +m.sollSnap[k] : nkSollMonat(nkMieteAm(m, k + "-01"), nkVorausAm(alt, k), nkStellAm(m, k).betrag);
    m.erhalten = Object.assign({}, m.erhalten, { [k]: soll });
  });
  Object.keys(m.sollSnap || {}).forEach(k => { if (diff(k)) m.sollSnap[k] = nkCentRund(+m.sollSnap[k] + diff(k)); });
  const bis = (objekt || {}).bis, imZeitraum = nkVorausBis(m, bis).length;
  if (!imZeitraum && !nkVorausBis(alt, bis).length) return m; /* US-201: nur spätere Monate betroffen, die Abrechnung bleibt */
  const n = nkMvMonate(m, objekt); if (n != null) m.vmonate = n;
  if (imZeitraum) m.voraus = nkVorausSumme(m, objekt); else m.voraus = nkVorauszahlungGesamt(m.vmonat, m.vmonate, m.einmal);
  m.vjahr = m.voraus - (+m.einmal || 0);
  return m;
}
function nkAktiveMonate(mvVon, mvBis, pVon, pBis) {
  const a1 = nkDatum(mvVon), e1 = nkDatum(mvBis), a2 = nkDatum(pVon), e2 = nkDatum(pBis);
  if (!a1 || !e1 || !a2 || !e2) return [];
  const start = a1 > a2 ? a1 : a2, end = e1 < e2 ? e1 : e2;
  if (end < start) return [];
  const out = []; let y = start.getUTCFullYear(), mo = start.getUTCMonth();
  const ey = end.getUTCFullYear(), em = end.getUTCMonth();
  while (y < ey || (y === ey && mo <= em)) {
    out.push(y + "-" + String(mo + 1).padStart(2, "0"));
    mo++; if (mo > 11) { mo = 0; y++; }
  }
  return out;
}

/* Standardname für eine neue Einheit (US-26): nächstes Geschoss hochzählen. */
function nkNaechsteEinheitName(namen) {
  let max = 0;
  (namen || []).forEach(n => {
    const m = String(n).match(/(\d+)\.\s*OG/i);
    if (m && +m[1] > max) max = +m[1];
  });
  if (max > 0) return (max + 1) + ". OG";
  return (namen || []).some(n => /EG/i.test(n)) ? "1. OG" : "EG";
}

/* Zeitanteilige Aufteilung (US-10). Datumsformat "YYYY-MM-DD". Reine Funktionen. */
function nkDatum(s) {
  if (!s) return null;
  const p = String(s).split("-");
  if (p.length !== 3) return null;
  const d = new Date(Date.UTC(+p[0], +p[1] - 1, +p[2]));
  /* US-142: Tage, die es nicht gibt (31.02.), ablehnen statt still in den nächsten Monat zu rechnen. */
  return isNaN(d.getTime()) || d.getUTCMonth() !== +p[1] - 1 || d.getUTCDate() !== +p[2] ? null : d;
}
function nkTageInklusive(von, bis) {
  const a = nkDatum(von), b = nkDatum(bis);
  if (!a || !b || b < a) return 0;
  return Math.round((b - a) / 86400000) + 1;
}
function nkUeberlappungsTage(von1, bis1, von2, bis2) {
  const a1 = nkDatum(von1), e1 = nkDatum(bis1), a2 = nkDatum(von2), e2 = nkDatum(bis2);
  if (!a1 || !e1 || !a2 || !e2) return 0;
  const start = a1 > a2 ? a1 : a2;
  const end = e1 < e2 ? e1 : e2;
  if (end < start) return 0;
  return Math.round((end - start) / 86400000) + 1;
}
/* US-75: effektives Ende eines Mietverhältnisses. „läuft" (offenes Ende) → Ende des
   Abrechnungszeitraums; sonst das eingetragene Bis-Datum. Reine Funktion. */
function nkMvEnde(m, periodeBis) {
  return (m && m.laeuft) ? (periodeBis || "") : ((m && m.bis) || "");
}
/* US-186: Wer wohnt am Tag heute in der Einheit? Liegt der Tag außerhalb des Abrechnungszeitraums, zählt der nähere Rand.
   Rückgabe { mi, stichtag, jetzt }: mi = -1 bei Leerstand, jetzt = heute liegt im Zeitraum. */
function nkMieterAm(e, objekt, heute) {
  const o = objekt || {}, stichtag = o.bis && heute > o.bis ? o.bis : o.von && heute < o.von ? o.von : heute;
  let mi = -1; ((e && e.mv) || []).forEach((m, i) => { const bis = nkMvEnde(m, o.bis); if ((!m.von || m.von <= stichtag) && (!bis || bis >= stichtag)) mi = i; });
  return { mi, stichtag, jetzt: stichtag === heute };
}
/* US-191: Wie ausführlich steht jedes Mietverhältnis unter „Mieter & Vertrag“? "voll" = aktuell oder künftig im Zeitraum (sonst
   der letzte Mieter), "zeile" = im Zeitraum ausgezogen, "weitere" = ohne Miettag im Zeitraum. */
function nkMieterStaffel(e, objekt, heute) {
  const mv = (e && e.mv) || [], tag = nkMieterAm(e, objekt, heute).stichtag, ende = m => m.laeuft ? "" : m.bis || "";
  const st = mv.map(m => !nkMvImZeitraum(m, objekt) ? "weitere" : ende(m) && ende(m) < tag ? "zeile" : "voll");
  if (mv.length && !st.includes("voll")) {
    const art = st.includes("zeile") ? "zeile" : "weitere";
    st[mv.reduce((b, m, i) => st[i] === art && (b < 0 || ende(m) >= ende(mv[b])) ? i : b, -1)] = "voll";
  }
  return st;
}
/* US-47: Gesamtzahl der Tage, an denen sich Mietverhältnisse derselben Einheit überschneiden
   (Summe über alle Paare). 0 = keine Überschneidung. periodeBis löst „läuft" auf. */
function nkUeberlappungTageEinheit(e, periodeBis) {
  const mv = (e && e.mv) || [];
  let tage = 0;
  for (let i = 0; i < mv.length; i++)
    for (let j = i + 1; j < mv.length; j++)
      tage += nkUeberlappungsTage(mv[i].von, nkMvEnde(mv[i], periodeBis), mv[j].von, nkMvEnde(mv[j], periodeBis));
  return tage;
}
function nkZeitanteil(mvVon, mvBis, pVon, pBis) {
  const tage = nkTageInklusive(pVon, pBis);
  if (tage <= 0) return 0;
  return nkUeberlappungsTage(mvVon, mvBis, pVon, pBis) / tage;
}

/* Vorauszahlung (US-09): Gesamt = Monatsbetrag × Monate + Einmalzahlung. Reine Funktionen. */
function nkVorauszahlungGesamt(monatsbetrag, monate, einmal) {
  return (+monatsbetrag || 0) * (+monate || 0) + (+einmal || 0);
}
function nkVorschlagVorauszahlung(anteil) {
  return Math.round((+anteil || 0) / 12);
}

/* ---------- Indexmiete (US-68, § 557b BGB). Reine Funktionen. ----------
   Die Indexveränderung wird als PROZENTSATZ angegeben (Eingabe in %): die prozentuale
   Veränderung des Verbraucherpreisindex zwischen dem Basismonat (letzte Festsetzung bzw.
   Einzug) und dem verwendeten Monat. Für den Regelfall jährlicher Anpassung entspricht das
   der Veränderung zum Vorjahr; der Destatis-Wertsicherungsrechner liefert genau diesen Wert.
   Neue Miete = Basismiete erhöht um den Prozentsatz, danach auf VOLLE EURO ABGERUNDET
   (kein Cent-Betrag, Wunsch Vermieter). Mehrere Anpassungen verketten über die jeweils
   zuletzt festgesetzte Miete (rechtlicher Normalfall). */
const NK_INDEX_MIN_JAHRE = 1; /* § 557b Abs. 2: Miete muss mind. ein Jahr unverändert bleiben */
function nkPlusJahre(d, n) {
  const m = String(d || "").match(/^(\d{4})-(\d{2})-(\d{2})$/);
  if (!m) return d;
  const y = (+m[1]) + (Math.floor(+n) || 0);
  let day = +m[3];
  if (m[2] === "02" && day === 29 && !(y % 4 === 0 && (y % 100 !== 0 || y % 400 === 0))) day = 28; /* 29.02. nur in Schaltjahren (US-124) */
  return y + "-" + m[2] + "-" + String(day).padStart(2, "0");
}
function nkIndexFrequenzGueltig(n) {
  const x = +n;
  return Number.isFinite(x) && x >= NK_INDEX_MIN_JAHRE && Math.floor(x) === x;
}
function nkIndexErhoehungsbetrag(basisMiete, prozent) {
  return (+basisMiete || 0) * ((+prozent || 0) / 100);
}
function nkIndexNeueMiete(basisMiete, prozent) {
  const roh = (+basisMiete || 0) + nkIndexErhoehungsbetrag(basisMiete, prozent);
  const cent = Math.round(roh * 100) / 100; /* Float-Artefakte vor dem Abrunden glätten */
  return Math.floor(cent);
}
function nkIndexAktuelleMiete(ausgangsmiete, anpassungen) {
  const arr = Array.isArray(anpassungen) ? anpassungen : [];
  if (arr.length) return +arr[arr.length - 1].neueMiete || 0;
  return +ausgangsmiete || 0;
}
function nkIndexNaechsteAnpassung(einzug, frequenzJahre, anzahlFestgesetzt) {
  const n = Math.max(NK_INDEX_MIN_JAHRE, Math.floor(+frequenzJahre) || NK_INDEX_MIN_JAHRE);
  const k = Math.max(0, Math.floor(+anzahlFestgesetzt) || 0) + 1;
  return nkPlusJahre(einzug, n * k);
}
/* US-198: Ab wann die Anpassungsintervalle zählen. Ohne eigenes Startdatum gilt wie bisher der Referenzstichtag (idxEinzug), der
   außerdem den Indexmonat der ersten Anpassung bestimmt. Reine Funktionen. */
function nkIndexStart(m) { return (m && (m.idxStart || m.idxEinzug)) || ""; }
function nkIndexStichtag(m, weitere) {
  const l = m.idxAnpassungen || []; let i = l.length - 1; while (i >= 0 && !l[i].neuerRhythmus) i--; /* US-199: ab einer verspäteten Erhöhung neu zählen, wenn so bestätigt */
  return nkIndexNaechsteAnpassung(i >= 0 ? l[i].datum : nkIndexStart(m), m.idxFrequenz, l.length - 1 - i + (weitere || 0));
}
/* US-199: Frühester Beginn nach § 557b Abs. 3 BGB: Beginn des übernächsten Monats nach Zugang, nie vor dem Stichtag. */
function nkIndexWirkungsdatum(stichtag, zugang) {
  const d = nkDatum(zugang); if (!d) return stichtag || "";
  const w = new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth() + 2, 1)).toISOString().slice(0, 10);
  return w > (stichtag || "") ? w : stichtag;
}
/* US-200: Fristen einer Indexerhöhung: {frist: letzter Tag für den Zugang, spaeter: Beginn bei Zugang im Monat danach, erscheint: "YYYY-MM",
   in dessen Mitte der Indexwert veröffentlicht wird}. Reine Funktion. */
function nkIndexFristen(beginn, indexMonat) {
  const frist = nkMitteilungsfrist(beginn); if (!frist) return null;
  return { frist, spaeter: nkIndexWirkungsdatum(beginn, nkPlusTage(frist, 1)), erscheint: indexMonat ? nkPlusMonate(indexMonat + "-01", 1).slice(0, 7) : "" };
}
/* Bestätigter Beginn der offenen Erhöhung; gilt nur, solange der Stichtag derselbe ist. */
function nkIndexBeginn(m) { const st = nkIndexStichtag(m), b = m.idxBeginn; return b && b.stichtag === st && b.datum ? b.datum : st; }
/* Chronik-Eintrag, der eine Mietanpassung festhält: {alt, neu, grund, ab} für einmalige Änderungen (auch aus älteren Ständen), sonst null. */
function nkChronikMiete(c) {
  if (c && c.miete) return c.miete;
  const t = String((c && c.text) || "").match(/^Adhoc (-?[\d.,]+)\s€ → (-?[\d.,]+)\s€ \(([\s\S]*)\)$/);
  return t ? { alt: nkParseBetrag(t[1]), neu: nkParseBetrag(t[2]), grund: t[3] === "ohne Angabe" ? "" : t[3], ab: String(c.datum || "").slice(0, 7), altbestand: true } : null;
}
/* Steht der Eintrag schon in der Mietentwicklung? Dann nicht auch unter „Notizen & Dokumente“, außer es hängen Dateien daran oder der Text wurde geändert. */
function nkChronikInMietentwicklung(c, m) {
  if (!c || (c.dateien || []).length) return false;
  return !!nkChronikMiete(c) || (m.mhTyp === "index" && /^Indexmiete \+[\d.,]+ % \([^()]*\)$/.test(c.text || "") && (m.idxAnpassungen || []).some(a => a.datum === c.datum));
}
/* US-199: Mietentwicklung, älteste Zeile zuerst: {art:"start"|"index"|"staffel"|"einmalig"|"stand"|"naechste", datum, alt, neu, grund, idx?|ci?}. Reine Funktion. */
function nkMietentwicklung(m, objekt) {
  const o = objekt || {}, out = [], typ = m.mhTyp || "";
  (m.chronik || []).forEach((c, ci) => { const x = nkChronikMiete(c); if (x) out.push({ art: "einmalig", datum: c.datum || "", alt: x.alt, neu: x.neu, grund: x.grund || "", ab: x.ab, ci, altbestand: !!x.altbestand }); });
  let start;
  if (typ === "index") {
    start = { datum: m.idxEinzug || "", neu: +m.idxAusgangsmiete || 0, grund: "Miete an Referenzstichtag" };
    (m.idxAnpassungen || []).forEach((a, idx) => out.push({ art: "index", datum: a.datum, alt: +a.alteMiete || 0, neu: +a.neueMiete || 0, prozent: +a.prozent || 0, von: a.basisMonat || "", bis: a.monat || "", idx }));
  } else if (typ === "staffel") {
    start = { datum: m.stafBeginn || "", neu: +m.stafAusgangsmiete || 0, grund: "Miete bei Beginn" };
    nkStaffelPlan(m.stafBeginn, m.stafEnde, m.stafFrequenz, m.stafAusgangsmiete, m.stafBetrag).forEach(p => out.push({ art: "staffel", datum: p.datum, alt: p.alteMiete, neu: p.neueMiete, grund: "Staffel" }));
  } else {
    start = { datum: m.von || "", neu: +(m.vertragGrundmiete !== undefined ? m.vertragGrundmiete : m.grundmiete) || 0, grund: "Miete bei Einzug" };
    nkMieteListe(m).forEach(a => { if (!out.some(x => x.art === "einmalig" && x.ab === a.ab && nkCent(x.neu) === nkCent(a.betrag))) out.push({ art: "stand", datum: a.ab + "-01", neu: +a.betrag || 0, grund: "Grundmiete geändert" }); });
    const von = (m.von || "") > (o.von || "") ? m.von : o.von || "", davor = out.filter(x => x.datum <= von).sort((a, b) => a.datum < b.datum ? -1 : 1).pop() || start;
    if (von && nkCent(davor.neu) !== nkCent(m.grundmiete)) out.push({ art: "stand", datum: von, neu: +m.grundmiete || 0, grund: "Stand zu Beginn des Zeitraums" });
  }
  out.sort((a, b) => a.datum < b.datum ? -1 : a.datum > b.datum ? 1 : 0);
  return [Object.assign({ art: "start" }, start)].concat(out);
}
function nkIndexFaellig(naechsteAnpassung, heute) {
  const ziel = nkDatum(naechsteAnpassung), h = nkDatum(heute);
  if (!ziel || !h) return false;
  return h >= ziel;
}
/* Vorgeschlagener Indexmonat: drei Monate vor dem Stichtag (US-200). Der Wert erscheint Mitte des Folgemonats und damit noch vor dem Ende
   der Mitteilungsfrist (Stichtag April: Januarwert, erscheint Mitte Februar, Schreiben bis Ende Februar). Rückgabe "YYYY-MM". */
function nkIndexVerwendeterMonat(faelligkeit) {
  const d = nkDatum(faelligkeit);
  if (!d) return "";
  const dd = new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth() - 3, 1));
  return dd.getUTCFullYear() + "-" + String(dd.getUTCMonth() + 1).padStart(2, "0");
}
/* Eine festgesetzte Anpassung entfernen (z. B. Fehleingabe). Gibt eine NEUE Liste zurück. */
function nkIndexAnpassungLoeschen(anpassungen, idx) {
  const arr = Array.isArray(anpassungen) ? anpassungen.slice() : [];
  if (idx >= 0 && idx < arr.length) arr.splice(idx, 1);
  return arr;
}
/* Basis-Indexmonat für die nächste Anpassung: der bei der letzten Festsetzung verwendete
   Monat, sonst der Einzugsmonat. Rückgabe "YYYY-MM". */
function nkIndexBasisMonat(einzug, anpassungen) {
  const arr = Array.isArray(anpassungen) ? anpassungen : [];
  if (arr.length && arr[arr.length - 1].monat) return arr[arr.length - 1].monat;
  const m = String(einzug || "").match(/^(\d{4})-(\d{2})/);
  return m ? (m[1] + "-" + m[2]) : "";
}

/* ---------- Staffelmiete (US-70, § 557a BGB). Reine Funktion. ----------
   Feste Erhöhung um einen Eurobetrag: neue Miete = bisherige Miete + Betrag (Cent-genau).
   Terminierung, „aktuelle Miete" und Löschen nutzen dieselben Funktionen wie die Indexmiete
   (nkIndexNaechsteAnpassung, nkIndexAktuelleMiete, nkIndexFaellig, nkIndexAnpassungLoeschen). */
function nkStaffelNeueMiete(basisMiete, betrag) {
  return Math.round(((+basisMiete || 0) + (+betrag || 0)) * 100) / 100;
}

/* ---------- Stichtag-Modell (US-68/US-70 Redesign 2026-06-16). Reine Funktionen. ----------
   Stichtage einer Vereinbarung: Beginn + k × N Jahre (k = 1,2,…) bis einschließlich Enddatum.
   Ohne gültiges Enddatum leere Liste (die Indexmiete rückt stattdessen einzeln weiter). */
function nkStichtage(beginn, ende, frequenzJahre) {
  const n = Math.max(1, Math.floor(+frequenzJahre) || 1);
  const out = [];
  const b = nkDatum(beginn), e = nkDatum(ende);
  if (!b || !e) return out;
  for (let k = 1; k <= 400; k++) {
    const d = nkPlusJahre(beginn, n * k);
    if (nkDatum(d) > e) break;
    out.push(d);
  }
  return out;
}
/* Vollständiger Staffelplan: je Stichtag eine Zeile mit Datum, bisheriger und neuer Miete
   (Miete zu Staffel k = Ausgangsmiete + k × Betrag). */
function nkStaffelPlan(beginn, ende, frequenzJahre, ausgangsmiete, betrag) {
  const a = +ausgangsmiete || 0, bt = +betrag || 0;
  return nkStichtage(beginn, ende, frequenzJahre).map((d, i) => ({
    nr: i + 1, datum: d,
    alteMiete: nkStaffelNeueMiete(a, bt * i),
    neueMiete: nkStaffelNeueMiete(a, bt * (i + 1))
  }));
}
/* Aktuell gültige Staffelmiete zum Datum: neue Miete des letzten erreichten Stichtags,
   sonst die Ausgangsmiete. */
function nkStaffelMieteAm(plan, ausgangsmiete, heute) {
  const h = nkDatum(heute);
  let cur = +ausgangsmiete || 0;
  (Array.isArray(plan) ? plan : []).forEach(s => {
    const sd = nkDatum(s.datum);
    if (h && sd && sd <= h) cur = s.neueMiete;
  });
  return cur;
}
/* Mitteilungsfrist (§ 557b Abs. 3): letzter Tag des Monats zwei Monate vor dem Stichtag
   (z. B. Stichtag 2027-05-01 → 2027-03-31). Rückgabe "YYYY-MM-DD". */
function nkMitteilungsfrist(stichtag) {
  const d = nkDatum(stichtag);
  if (!d) return "";
  const last = new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth() - 1, 0));
  return last.toISOString().slice(0, 10);
}
/* Indexmonat "YYYY-MM" in deutscher Reihenfolge "MM-YYYY". Leer bleibt leer. */
function nkMonatDE(ym) {
  const m = String(ym || "").match(/^(\d{4})-(\d{2})$/);
  return m ? (m[2] + "-" + m[1]) : "";
}

/* ---------- Zahlungen unterjährig (US-74). Reine Funktionen. ----------
   Gültige Nettokaltmiete eines Mietverhältnisses zu einem Datum (Index/Staffel/keine). */
function nkIndexMieteAm(ausgangsmiete, anpassungen, datum) {
  const arr = Array.isArray(anpassungen) ? anpassungen : [];
  const d = nkDatum(datum);
  let miete = +ausgangsmiete || 0;
  if (!d) return miete;
  arr.forEach(a => { const ad = nkDatum(a.datum); if (ad && ad <= d) miete = +a.neueMiete || miete; });
  return miete;
}
function nkMieteAm(m, datum) {
  if (!m) return 0;
  if (m.mhTyp === "staffel") return nkStaffelMieteAm(nkStaffelPlan(m.stafBeginn, m.stafEnde, m.stafFrequenz, m.stafAusgangsmiete, m.stafBetrag), m.stafAusgangsmiete, datum);
  if (m.mhTyp === "index") return nkIndexMieteAm(m.idxAusgangsmiete, m.idxAnpassungen, datum);
  const monat = String(datum || "").slice(0, 7);
  return nkMieteListe(m).reduce((v, a) => a.ab <= monat ? (+a.betrag || 0) : v, +m.grundmiete || 0);
}
/* ---------- US-185: Grundmiete im Abrechnungszeitraum ----------
   Ohne Index/Staffel gilt m.grundmiete ab Beginn und m.mieteAb = [{ab:"JJJJ-MM", betrag}] ab dem jeweiligen Monat (wie
   m.vorausAb, US-64). Index und Staffel haben ihren eigenen Verlauf, dort ruht die Liste. */
function nkMieteListe(m) { return !m || m.mhTyp === "index" || m.mhTyp === "staffel" ? [] : nkVorausListe({ vorausAb: m.mieteAb }); }
/* Verlauf im Zeitraum für jede Mietart: [{ab, betrag}], erster Eintrag = erster Monat des Mietverhältnisses im Zeitraum. */
function nkMieteStufen(m, objekt) {
  const o = objekt || {}, out = [];
  nkAktiveMonate(m.von, nkMvEnde(m, o.bis), o.von, o.bis).forEach(k => { const betrag = nkMieteAm(m, k + "-01"); if (!out.length || out[out.length - 1].betrag !== betrag) out.push({ ab: k, betrag }); });
  return out.length ? out : [{ ab: "", betrag: nkMieteAm(m, m.von) }];
}
/* Miete am Tag heute; liegt er außerhalb des Zeitraums, die am nächsten Rand gültige. */
function nkMieteHeute(m, objekt, heute) {
  const l = nkMieteStufen(m, objekt), monat = String(heute || "").slice(0, 7);
  return l.reduce((v, a) => a.ab <= monat ? a.betrag : v, l[0].betrag);
}
/* Änderungen setzen. Ein eingefrorenes Soll wandert mit, wenn es der bisher erwarteten Miete entsprach; ein abweichendes bleibt
   (dort stand schon die damals richtige Miete). Gezahltes bleibt immer. */
function nkMieteAendern(m, liste) {
  const alt = Object.assign({}, m, { sollSnap: Object.assign({}, m.sollSnap) }), neu = nkVorausListe({ vorausAb: liste });
  if (neu.length) m.mieteAb = neu; else delete m.mieteAb;
  return nkSollNachziehen(alt, m);
}
/* US-202: dasselbe für die Stellplätze. */
function nkStellAendern(m, liste) {
  const alt = Object.assign({}, m, { sollSnap: Object.assign({}, m.sollSnap) }), neu = nkStellListe({ stellAb: liste });
  if (neu.length) m.stellAb = neu; else delete m.stellAb;
  return nkSollNachziehen(alt, m);
}
function nkSollNachziehen(alt, m) {
  [...new Set(Object.keys(m.bezahlt || {}).filter(k => m.bezahlt[k]).concat(Object.keys(alt.sollSnap)))].forEach(k => {
    if (nkSollLive(m, k) === nkSollLive(alt, k)) return;
    if ((m.bezahlt || {})[k] && !(m.erhalten && k in m.erhalten)) m.erhalten = Object.assign({}, m.erhalten, { [k]: nkSollAm(alt, k) });
    if (k in alt.sollSnap && Math.abs(+alt.sollSnap[k] - nkSollLive(alt, k)) < 0.005) m.sollSnap[k] = nkSollLive(m, k);
  });
  return m;
}
/* Zahlstatus eines Monats aus erhaltenem Betrag und Soll. */
function nkZahlStatus(erhalten, soll) {
  const e = +erhalten || 0, s = +soll || 0;
  if (e <= 0) return "offen";
  if (e > s + 0.005) return "ueberzahlt";
  if (e + 0.005 >= s) return "bezahlt";
  return "teilweise";
}

/* Umlagefähigkeit je Kostenart (US-04). Reine Funktion; gibt Vorschlag + Begründung zurück.
   Nicht umlagefähig: Verwaltung, Instandhaltung/Reparatur, Rücklagen sowie das
   Kabel-/Fernsehsignal (seit 01.07.2024). Unbekanntes gilt vorsichtshalber als umlagefähig. */
function nkUmlageInfo(bez) {
  const b = String(bez || "").toLowerCase();
  if (b.includes("verwaltung")) return { umlagefaehig: false, grund: "Verwaltungskosten sind nicht umlagefähig." };
  if (b.includes("instandhalt") || b.includes("instandsetz") || b.includes("reparatur"))
    return { umlagefaehig: false, grund: "Instandhaltung/Reparaturen sind nicht umlagefähig." };
  if (b.includes("rücklage") || b.includes("ruecklage"))
    return { umlagefaehig: false, grund: "Rücklagen sind nicht umlagefähig." };
  if (b.includes("kabel") || b.includes("fernseh") || b.includes("breitband"))
    return { umlagefaehig: false, grund: "Kabel-/Fernsehsignal ist seit 01.07.2024 nicht mehr umlagefähig." };
  return { umlagefaehig: true, grund: "" };
}

/* Plausibilitätsprüfung (US-14): liefert Prüfpunkte und ob die Abrechnung „bereit" ist. */
/* US-149: Aufgabenliste eines Objekts. Zwei Quellen:
   1. unbestätigte Importwerte (blaue Ecken) – werden aus den Daten abgeleitet und verschwinden mit der
      Bestätigung von selbst (auto:true);
   2. am Objekt gespeicherte Aufgaben (objekt.aufgaben) – zum Abhaken; solche mit `pruef` erledigen sich,
      sobald der Wert erfasst ist. Aufgaben zu gelöschten Einheiten/Kostenarten entfallen.
   Ergebnis je Aufgabe: {id, text, step, ziel, auto, erledigt}. */
function nkAufgaben(s) {
  const E = s.einheiten || [], K = s.kosten || [], Z = s.zahlung || {}, O = s.objekt || {}, out = [];
  const offen = v => !!v && Object.keys(v).some(k => v[k]);
  const namen = l => l.slice(0, 3).join(", ") + (l.length > 3 ? " und " + (l.length - 3) + " weitere" : "");
  E.forEach(e => { if (e.vorschlag && e.vorschlag.flaeche) out.push({ id: "v-fl-" + e.id, text: "Einheit „" + e.name + "“: importierte Fläche bestätigen", step: 0, ziel: { art: "einheit", id: e.id }, auto: true, erledigt: false }); });
  const zf = [["empfaenger", "Empfänger"], ["anschrift", "Anschrift"], ["iban", "IBAN"]].filter(f => Z.vorschlag && Z.vorschlag[f[0]]);
  if (zf.length) out.push({ id: "v-zahlung", text: "Vermieterangaben bestätigen: " + zf.map(f => f[1]).join(", "), step: 9, ziel: { art: "zahlung", id: zf[0][0] }, auto: true, erledigt: false });
  E.forEach(e => (e.mv || []).forEach(m => { if (m.mieterVorschlag) out.push({ id: "v-mv-" + m.id, text: "Einheit „" + e.name + "“: importierten Mieternamen bestätigen", step: 7, ziel: { art: "mieter", id: m.id }, auto: true, erledigt: false }); }));
  [[true, 2, "Heizung"], [false, 3, "Kosten"]].forEach(g => {
    const l = K.filter(k => offen(k.vorschlag) && (k.typ === "heizung") === g[0]);
    if (l.length) out.push({ id: "v-kosten-" + g[1], text: g[2] + ": importierte Werte bestätigen (" + namen(l.map(k => k.bez)) + ")", step: g[1], ziel: { art: "kosten", id: l[0].id }, auto: true, erledigt: false });
  });
  /* US-171: Altlast früherer Importe – Betrag genau doppelt so hoch wie die Zahlungen */
  K.forEach(k => { const h = nkBetragHerkunft(k, O, K); if (h.quelle === "bank" && !k.sockel && !k.doppeltOk && h.bank > 0 && nkCent(h.betrag) === 2 * nkCent(h.bank)) out.push({ id: "t-betrag-" + k.id, text: "„" + k.bez + "“: Der Betrag ist genau doppelt so hoch wie die Zahlungen im Kontoauszug. Bitte prüfen", step: k.typ === "heizung" ? 2 : 3, ziel: { art: "kosten", id: k.id }, auto: true, erledigt: false }); });
  nkTechemDoppelte(K, O.techem).forEach(d => out.push({ id: "t-doppelt-" + d.id, text: "„" + d.bez + "“ steckt " + (d.sicher ? "" : "vermutlich ") + "schon in der Techem-Abrechnung („" + d.zielBez + "“): zusammenführen oder behalten", step: K[d.idx].typ === "heizung" ? 2 : 3, ziel: { art: "kosten", id: d.id }, auto: true, erledigt: false })); // US-170
  (s.ausgaben || []).forEach(a => { if (offen(a.vorschlag)) out.push({ id: "v-ausgabe-" + a.id, text: "Ausgabe „" + (a.bez || "ohne Bezeichnung") + "“: aus dem Beleg gelesene Werte bestätigen", step: 11, ziel: { art: "ausgabe", id: a.id }, auto: true, erledigt: false }); });
  let zahl = 0; E.forEach(e => (e.mv || []).forEach(m => { zahl += Object.keys(m.erhaltenVorschlag || {}).length; }));
  if (zahl) out.push({ id: "v-erhalten", text: zahl + (zahl === 1 ? " importierten Zahlungseingang" : " importierte Zahlungseingänge") + " bestätigen", step: 6, ziel: null, auto: true, erledigt: false });
  (O.aufgaben || []).forEach(a => {
    const z = a.ziel, e = z && z.art === "einheit" ? E.find(x => x.id === z.id) : null;
    const m = z && z.art === "mieter" ? E.reduce((t, x) => t || (x.mv || []).find(y => y.id === z.id), null) : null;
    const k = z && z.art === "kosten" ? K.find(x => x.id === z.id) : null;
    if (z && ["einheit", "mieter", "kosten"].includes(z.art) && !(e || m || k)) return;
    if (a.pruef === "erstattung") {
      const r = k && nkErstattungsHinweis(k, O); if (!r) return;
      out.push({ id: a.id, text: r.text, step: k.typ === "heizung" ? 2 : 3, ziel: z, auto: r.passt, erledigt: r.passt || !!a.erledigt });
      return;
    }
    const fertig = a.pruef === "flaeche" ? +(e && e.flaeche) > 0 : a.pruef === "energieart" ? !!(k && k.energieart) : a.pruef === "mieter" ? !!(m && String(m.mieter || "").trim()) : null;
    out.push({ id: a.id, text: a.text, step: a.step, ziel: z || null, auto: fertig !== null, erledigt: fertig !== null ? fertig : !!a.erledigt });
  });
  return out;
}
/* US-149: Aufgaben aufnehmen. Gleiche id (z. B. erneuter Import derselben Einheit) ersetzt den alten Eintrag. */
/* US-155: Farbe je Objektname vergeben. gemerkt = {name: Farbnummer}; bestehende bleiben, neue Namen erhalten die
   am seltensten benutzte Farbe (bei Gleichstand die erste). Rückgabe: ergänzte Kopie. Reine Funktion. */
function nkObjektFarben(namen, gemerkt, anzahl) {
  const out = Object.assign({}, gemerkt), aktuell = [...new Set(namen || [])];
  const gueltig = n => Object.prototype.hasOwnProperty.call(out, n) && Number.isInteger(out[n]) && out[n] >= 0 && out[n] < anzahl;
  aktuell.forEach(n => {
    if (gueltig(n)) return;
    const zahl = Array(anzahl).fill(0); aktuell.forEach(m => { if (gueltig(m)) zahl[out[m]]++; });
    out[n] = zahl.indexOf(Math.min(...zahl));
  });
  return out;
}
/* US-155: Passt das Konto eines Kontoauszugs zum aktiven Objekt? objekte = [{name, konten:[iban], zahlIban}], alle Jahre;
   Jahrgänge desselben Namens zählen gemeinsam. art: "ohne" (keine IBAN im Auszug) | "bekannt" | "geteilt"
   (auch bei anderen) | "fremd" (nur bei anderen) | "neu" (Objekt nutzt bisher ein anderes Konto) | "erst". Reine Funktion. */
function nkKontoPruefung(iban, name, objekte) {
  const k = nkNormIban(iban); if (!k) return { art: "ohne", andere: [] };
  const hat = o => (o.konten || []).concat(o.zahlIban || []).some(x => nkNormIban(x) === k), O = objekte || [];
  const eigene = O.filter(o => o.name === name), andere = [...new Set(O.filter(o => o.name !== name && hat(o)).map(o => o.name))];
  if (eigene.some(hat)) return { art: andere.length ? "geteilt" : "bekannt", andere };
  if (andere.length) return { art: "fremd", andere };
  return { art: eigene.some(o => (o.konten || []).some(x => nkNormIban(x))) ? "neu" : "erst", andere };
}
/* US-154: Erfassten Betrag einer Kostenart den Zahlungen abzüglich Erstattungen laut Kontoauszug
   gegenüberstellen. Ändert nichts. Rückgabe null (keine Erstattung) oder {passt, text}. Reine Funktion. */
function nkErstattungsHinweis(k, objekt) {
  const cent = v => Math.round((+v || 0) * 100), fmt = c => nkFmtBetrag(c / 100) + " €";
  const E = (objekt.erstattungen || []).filter(e => e.kostenId === k.id); if (!E.length) return null;
  const erst = E.reduce((s, e) => s + cent(e.betrag), 0), betrag = cent(k.betrag);
  const gezahlt = (objekt.umsaetze || []).filter(u => u.pos && u.pos.art === "kosten" && u.pos.id === k.id && !u.nurListe).reduce((s, u) => s - cent(u.betrag), 0);
  const passt = gezahlt > 0 && betrag === gezahlt - erst;
  const kopf = "„" + (k.bez || "ohne Bezeichnung") + "“: Erstattung von " + fmt(erst) + " im Kontoauszug. ";
  if (passt) return { passt, text: kopf + "Der erfasste Betrag berücksichtigt sie bereits" };
  const vergleich = gezahlt > 0 ? "Erfasst sind " + fmt(betrag) + ", gezahlt abzüglich Erstattung " + fmt(gezahlt - erst) + ". " : "Erfasst sind " + fmt(betrag) + ". ";
  const alt = E.some(e => e.alt) && (!gezahlt || betrag > gezahlt) ? "Eine frühere Version hat die Erstattung vermutlich dazugezählt. " : "";
  return { passt, text: kopf + vergleich + alt + "Prüfen, welcher Betrag laut Rechnung stimmt" };
}
function nkAufgabenErgaenzen(liste, neue) {
  const ids = new Set((neue || []).map(a => a.id));
  return (liste || []).filter(a => !ids.has(a.id)).concat(neue || []);
}
function nkPlausibilitaet(s, vorjahr) {
  const punkte = [];
  const E = s.einheiten || [], K = s.kosten || [], Z = s.zahlung || {}, O = s.objekt || {};
  if (nkTageInklusive(O.von, O.bis) > 0) punkte.push({ level: "ok", text: "Abrechnungszeitraum gültig." });
  else punkte.push({ level: "fehler", text: "Abrechnungszeitraum ungültig (von/bis prüfen)." });
  const t = nkTotals(E);
  K.forEach(k => {
    const basis = k.schluessel === "flaeche" ? t.flaeche
      : k.schluessel === "person" ? t.personen
      : k.schluessel === "verbrauch" ? nkVerbrauchSumme(k, E) // US-57
      : t.einheiten;
    if (!(basis > 0)) punkte.push({ level: "fehler", text: "Position „" + k.bez + "“ ist nicht verteilbar (Basis für „" + k.schluessel + "“ ist 0)." });
  });
  if (K.length) punkte.push({ level: "ok", text: K.length + " Kostenposition(en), alle verteilbar." });
  if (!(Z.iban && String(Z.iban).trim())) punkte.push({ level: "fehler", text: "IBAN fehlt (Zahlungsangaben)." });
  else if (!nkIbanGueltig(Z.iban)) punkte.push({ level: "fehler", text: "IBAN ungültig (Prüfziffer/Länge prüfen)." });
  else punkte.push({ level: "ok", text: "IBAN vorhanden und gültig." });
  if (!(Z.empfaenger && String(Z.empfaenger).trim())) punkte.push({ level: "fehler", text: "Empfänger der Zahlung fehlt." });
  nkVorausAbweichungen(E, O).forEach(a => punkte.push({ level: "warn", text: "Vorauszahlung von „" + a.mieter + "“ (" + a.einheit + ") rechnet mit " + a.ist + " statt " + a.soll + " Monaten. Unter „Vorauszahlung (Soll)“ korrigieren." })); // US-166
  let ohneName = 0;
  E.forEach(e => (e.mv || []).forEach(m => { if (!(m.mieter && String(m.mieter).trim())) ohneName++; }));
  if (ohneName) punkte.push({ level: "fehler", text: ohneName + " Mietverhältnis(se) ohne Mieternamen." });
  const nu = K.filter(k => !nkUmlageInfo(k.bez).umlagefaehig);
  if (nu.length) punkte.push({ level: "warn", text: nu.length + " nicht umlagefähige Position(en) enthalten (z. B. „" + nu[0].bez + "“)." });
  /* US-142: Ein unmögliches Datum ergäbe einen Zeitanteil von 0 – der Anteil fiele unbemerkt dem Vermieter zu. */
  E.forEach(e => (e.mv || []).forEach(m => { const falsch = [m.von, nkMvEnde(m, O.bis)].filter(d => d && !nkDatum(d)); if (falsch.length) punkte.push({ level: "fehler", text: "Mietverhältnis „" + (m.mieter || "(ohne Name)") + "“: Das Datum " + falsch.join(", ") + " gibt es nicht." }); }));
  let leer = false;
  E.forEach(e => { const z = (e.mv || []).reduce((a, m) => a + nkZeitanteil(m.von, nkMvEnde(m, O.bis), O.von, O.bis), 0); if (z < 0.999) leer = true; });
  if (leer) punkte.push({ level: "warn", text: "Leerstand vorhanden – dieser Anteil trägt der Vermieter." });
  // US-47: Spiegelbild der Leerstand-Prüfung – Summe der Zeitanteile einer Einheit über 100 %
  // deutet auf überschneidende Mietzeiträume (Doppelerfassung) hin.
  E.forEach(e => {
    const tage = nkUeberlappungTageEinheit(e, O.bis);
    if (tage > 0) {
      const namen = (e.mv || []).map(m => (m.mieter && String(m.mieter).trim()) || "(ohne Name)").join(", ");
      punkte.push({ level: "warn", text: "Einheit „" + e.name + "“: überschneidende Mietzeiträume – " + tage + " Tag(e) doppelt belegt; Mietverhältnisse prüfen: " + namen + "." });
    }
  });
  K.forEach(k => { const l = nkVerbrauchLuecke(k, E); if (l) punkte.push({ level: "warn", text: "„" + k.bez + "“: " + l.text });
    if (nkCo2Fehlt(k, O)) punkte.push({ level: "warn", text: "„" + k.bez + "“: CO₂-Kosten fehlen. Dein Anteil daran wird deshalb nicht abgezogen, die Mieter zahlen zu viel. Bitte von der Brennstoffrechnung übernehmen." }); }); // US-124
  const ak = K.filter(nkArbeitskostenOffen).map(k => "„" + k.bez + "“");
  if (ak.length) punkte.push({ level: "warn", text: "Arbeitskosten (§ 35a) fehlen bei " + ak.slice(0, 3).join(", ") + (ak.length > 3 ? " und " + (ak.length - 3) + " weiteren" : "") + ". Im Vorjahr waren sie erfasst. Ohne sie fehlt den Mietern der Betrag für die Steuererklärung. Bitte aus der Rechnung übernehmen, ohne Arbeitskosten eine 0." });
  // US-105: auffällig niedriger Verbrauch je Einheit (mögliche Zähler-/Erfassungsfehler) – nur Hinweis.
  nkVerbrauchAusreisser(E, K).forEach(a => {
    punkte.push({ level: "warn", text: "Einheit „" + a.einheit + "“: auffällig niedriger Verbrauch bei „" + a.kostenart + "“ (" + a.perQm + " je m² gegenüber Median " + a.median + "). Bitte Zähler/Erfassung prüfen." });
  });
  nkTausenderVerdacht(s, vorjahr).forEach(text => punkte.push({ level: "warn", text })); // US-195
  const aufg = nkAufgaben(s).filter(a => !a.erledigt).length; // US-149: Hinweis, sperrt den Versand nicht
  if (aufg) punkte.push({ level: "warn", text: aufg + (aufg === 1 ? " Aufgabe" : " Aufgaben") + " noch offen (siehe „Aufgaben“ in der Seitenleiste)." });
  return { bereit: !punkte.some(p => p.level === "fehler"), punkte };
}

/* US-36: HTML-Escaping für Freitext (Namen, Notizen, Adresse), bevor er ins innerHTML
   eingefügt wird. Reine Funktion, deshalb hier und getestet. */
function nkEsc(s) {
  return String(s == null ? "" : s).replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
}

/* US-32: zentrale, getestete Abrechnung eines einzelnen Mietverhältnisses.
   `t` sind die Objekt-Totals (nkTotals über ALLE Einheiten). Liefert alles, was
   Bildschirm, PDF und Rechenweg brauchen – eine Quelle der Wahrheit. */
function nkMieterAbrechnung(e, m, kosten, objekt, einheiten, verteilung) {
  const o = objekt || {};
  const mvBis = nkMvEnde(m, o.bis); // US-75: „läuft" → Ende des Abrechnungszeitraums
  const za = nkZeitanteil(m.von, mvBis, o.von, o.bis);
  const gewerblich = !!m.gewerblich;
  const K = nkExpandHeizSplit(kosten || [], einheiten || []); // US-94: Heizblöcke in Grund-/Verbrauchsanteil aufteilen
  /* US-142: Der Cent-Anteil hängt von allen Beteiligten ab, deshalb über das ganze Objekt verteilen und hier nur ablesen.
     Ist das Mietverhältnis nicht Teil von `einheiten`, wird sein Anteil einzeln gerundet. */
  const EL = einheiten || [], finde = (l, x) => { const i = l.indexOf(x); return i >= 0 || x.id == null ? i : l.findIndex(y => y.id === x.id); };
  const ei = finde(EL, e), mi = ei >= 0 ? finde(EL[ei].mv || [], m) : -1;
  const V = mi >= 0 ? (verteilung || nkCentVerteilung(K, EL, o)) : null;
  // US-07: gebäudeweite CO2-Grundgrößen und effektiver Vermieteranteil dieses Mietverhältnisses.
  const flaecheSumme = nkTotals(einheiten || []).flaeche;
  const spezCo2 = nkSpezCo2(nkCo2KgSumme(K), flaecheSumme);
  const co2Prozent = nkCo2Vermieterprozent(spezCo2, { override: o.co2ProzentOverride, gewerblich: gewerblich, denkmal: o.co2Denkmal });
  /* US-07 Fix 2026-07-13: der Mieteranteil an den CO2-Kosten wird je fossilem Heizblock direkt aus
     "Ihr Anteil an den Gesamtkosten" DIESER Position (nkHeizBlockMieterProzent) berechnet – NICHT
     mehr aus dem Grund-/Verbrauchs-Split innerhalb der Zeilen-Schleife unten (der teilt nur die
     Energiekosten auf, nicht das CO2, s. Kommentar bei nkHeizBlockMieterProzent). Läuft deshalb über
     die UNGESPLITTETEN `kosten`, nicht über `K`. */
  /* Ralf-Fund 2026-07-13 (Rechenkette einer echten Techem-Abrechnung nachvollzogen): Techem
     verrechnet den Vermieteranteil an der CO2-Abgabe bereits VOR der Heizung/Warmwasser-Aufteilung
     mit dem rohen Brennstoffpreis ("Anlieferung Brennstoff ./. CO2-Kosten Vermieter = Verbrauch" –
     die "CO2-Kosten Vermieter" entsprechen exakt dem auf S.4/4 ausgewiesenen Vermieteranteil).
     "Ihre Heizkosten"/"Ihre Warmwasserkosten" und damit die von techem.js importierten Beträge sind
     also bereits NETTO des Vermieteranteils. Ein zusätzlicher Abzug hier würde ihn doppelt
     abziehen. techem.js markiert deshalb importierte Heizblöcke mit `co2Informativ:true` – deren
     CO2-Anteil fließt weiterhin in `kostenMieter`/`abzug` (Anzeige/Erläuterung) ein, aber NICHT in
     `abzugAktiv`, das tatsächlich vom Mieterbetrag abgezogen wird. Bei manuell erfassten Heizkosten
     (ohne diese Vorverrechnung) bleibt der Abzug unverändert aktiv. */
  let co2Aktiv = 0, co2Info = 0; // Mieteranteil an den CO2-Kosten: noch abzuziehen / schon verrechnet
  (kosten || []).forEach(k => {
    const istFossilCo2 = k.typ === "heizung" && nkEnergieart(k.energieart).fossil && (+k.co2Kosten || 0) > 0;
    if (!istFossilCo2) return;
    const zaL = (k.von && k.bis) ? nkZeitanteil(m.von, mvBis, k.von, k.bis) : za;
    const co2Anteil = (+k.co2Kosten) * nkHeizBlockMieterProzent(k, e, einheiten) * zaL;
    if (k.co2Informativ) co2Info += co2Anteil; else co2Aktiv += co2Anteil;
  });
  /* US-142: Abzug aus dem gedruckten (gerundeten) Anteil rechnen, damit der Mieter ihn nachrechnen kann. */
  co2Aktiv = nkCentRund(co2Aktiv); co2Info = nkCentRund(co2Info);
  const co2KostenMieter = nkCentRund(co2Aktiv + co2Info), co2AbzugAktiv = nkCentRund(co2Aktiv * co2Prozent / 100), co2Abzug = nkCentRund(co2AbzugAktiv + nkCentRund(co2Info * co2Prozent / 100));
  let p35aDienst = 0, p35aHandw = 0; // US-32: begünstigte Arbeitskosten je Kategorie (Mieteranteil)
  const p35aPosten = []; // US-62: je Position eine Zeile (für die Volltabellen)
  const zeilen = nkLineItemsFor(e, K, einheiten).map((i, ix) => {
    const k = K[ix] || {};
    // US-06: hat die Position einen eigenen Zeitraum (Heizblock), Zeitanteil über DIESE Periode,
    // sonst über den Abrechnungszeitraum.
    const zaL = (i.von && i.bis) ? nkZeitanteil(m.von, mvBis, i.von, i.bis) : za;
    const anteil = V ? V[ix].mv[ei][mi] : nkCentRund(i.anteil * zaL);
    const wert = gewerblich ? nkCentRund(nkNetto(anteil, i.vorsteuer)) : anteil; // Anzeige je Zeile
    // US-32: Mieteranteil am begünstigten Arbeitskosten-Anteil dieser Position (gleiche Verteilung).
    const p35aKat = nkP35aKategorie(k);
    const p35aMieter = ((+k.arbeitskosten || 0) > 0 && p35aKat && i.gesamt > 0) ? nkCentRund((+k.arbeitskosten) * (i.anteil * zaL / i.gesamt)) : 0;
    if (p35aKat === "dienstleistung") p35aDienst += p35aMieter;
    else if (p35aKat === "handwerker") p35aHandw += p35aMieter;
    if (p35aMieter > 0) p35aPosten.push({ bez: i.bez, schluessel: i.schluessel, kategorie: p35aKat, gesamt: i.gesamt, arbeitskosten: +k.arbeitskosten || 0, anteil: p35aMieter }); // US-62
    return {
      bez: i.bez, gesamt: i.gesamt, schluessel: i.schluessel, vorsteuer: i.vorsteuer,
      faktor: i.faktor, anteilVoll: i.anteil, anteil: anteil, wert: wert, zeitanteil: zaL,
      basis: i.basis, ihreEinheiten: i.ihreEinheiten, preisJeEinheit: i.preisJeEinheit, einheitLabel: i.einheitLabel, // US-59
      rubrik: i.rubrik, typ: i.typ // Code-Review 2026-07-10: für nkRubrik(zeile) ohne Index-Rückgriff auf kosten[]
    };
  });
  const betrag = nkMieterBetrag(zeilen, gewerblich); // liest .anteil und .vorsteuer
  const bruttoNachCo2 = nkCentRund(betrag.brutto - co2AbzugAktiv); // US-07: Vermieteranteil entlastet den Mieter (nur wo noch nicht anderweitig verrechnet)
  const vorauszahlung = nkCentRund(nkVorausSumme(m, objekt)); // US-64
  return {
    einheit: e.name, mieter: m.mieter, gewerblich: gewerblich,
    von: m.von, bis: mvBis, zeitanteil: za, zeilen: zeilen,
    netto: betrag.netto, ust: betrag.ust, bruttoVorCo2: betrag.brutto, brutto: bruttoNachCo2,
    co2: {
      spez: spezCo2, stufe: nkCo2Stufe(spezCo2), vermieterProzent: co2Prozent,
      kostenMieter: co2KostenMieter, abzug: co2AbzugAktiv, abzugGesamt: co2Abzug,
      fall: gewerblich ? "gewerbe" : "wohnen", denkmal: !!o.co2Denkmal,
      aktiv: co2KostenMieter > 0, informativ: co2Abzug - co2AbzugAktiv > 1e-9
    },
    p35a: { // US-32/US-62: nur für private Haushalte relevant
      dienstleistung: nkCentRund(p35aDienst), handwerker: nkCentRund(p35aHandw), posten: p35aPosten,
      gewerblich: gewerblich, aktiv: !gewerblich && (p35aDienst + p35aHandw) > 0
    },
    vorauszahlung: vorauszahlung, nkMonat: nkMonatNK(m), saldo: nkCentRund(bruttoNachCo2 - vorauszahlung)
  };
}

/* US-174: Summenblock unter der Kostentabelle, gleich für Ansicht und PDF. Der CO2-Abzug steht als eigene Zeile, damit die
   Spalte von oben nach unten aufgeht. Bei schon verrechnetem CO2-Anteil (Techem) gibt es keinen Abzug und keine Zeile. */
function nkSummenZeilen(ab) {
  const z = [], co2 = (ab.co2 && ab.co2.abzug) || 0, mitCo2 = Math.abs(co2) > 0.004;
  if (ab.gewerblich) {
    z.push({ text: "Zwischensumme netto", betrag: ab.netto, art: "summe" }, { text: "zzgl. " + NK_UST_SATZ + " % Umsatzsteuer", betrag: ab.ust, art: "posten" });
    if (mitCo2) z.push({ text: "Zwischensumme brutto", betrag: ab.bruttoVorCo2, art: "summe" });
  } else if (mitCo2) z.push({ text: "Zwischensumme", betrag: ab.bruttoVorCo2, art: "summe" });
  if (mitCo2) z.push({ text: "abzüglich CO2-Anteil des Vermieters", betrag: -co2, art: "posten" });
  z.push({ text: ab.gewerblich ? "Ihr Anteil (brutto)" : "Ihr Anteil an den Gesamtkosten", betrag: ab.brutto, art: "ende" });
  return z;
}

/* US-32: Abrechnung des gesamten Objekts – je Einheit die Mietverhältnisse und der
   Leerstand (trägt der Vermieter) plus Objekt-Summen. */
function nkObjektAbrechnung(einheiten, kosten, objekt) {
  const E = einheiten || [], K = kosten || [];
  let summeAnteil = 0, summeVoraus = 0;
  const V = nkCentVerteilung(nkExpandHeizSplit(K, E), E, objekt); // US-142
  const eRows = E.map((e, ei) => {
    const unitShare = nkAnteilOf(e, K, E);
    let sumZa = 0;
    const mietverhaeltnisse = (e.mv || []).map(m => {
      const ab = nkMieterAbrechnung(e, m, K, objekt, E, V);
      sumZa += ab.zeitanteil; summeAnteil += ab.brutto; summeVoraus += ab.vorauszahlung;
      return ab;
    });
    const leerstandZeitanteil = Math.max(0, 1 - sumZa);
    const leerstandBetrag = nkCentRund(V.reduce((s, p) => s + p.leer[ei], 0));
    summeAnteil += leerstandBetrag;
    return { name: e.name, unitShare: unitShare, mietverhaeltnisse: mietverhaeltnisse, leerstandZeitanteil: leerstandZeitanteil, leerstandBetrag: leerstandBetrag };
  });
  summeAnteil = nkCentRund(summeAnteil); summeVoraus = nkCentRund(summeVoraus);
  return { totals: nkTotals(E), einheiten: eRows, summeAnteil: summeAnteil, summeVoraus: summeVoraus, summeSaldo: nkCentRund(summeAnteil - summeVoraus) };
}

/* US-11: ISO-Datum um ein Jahr verschieben (29.02. → 28.02. im Folgejahr). */
function nkPlusJahr(d) {
  const m = String(d || "").match(/^(\d{4})-(\d{2})-(\d{2})$/);
  if (!m) return d;
  const y = (+m[1]) + 1;
  let day = +m[3];
  if (m[2] === "02" && day === 29) day = 28;
  return y + "-" + m[2] + "-" + String(day).padStart(2, "0");
}

/* US-11: Vorjahr als Vorlage für die Folgeperiode übernehmen (reine Funktion).
   - Abrechnungszeitraum +1 Jahr (AC3)
   - Stammdaten, Kostenarten und Verteilerschlüssel bleiben; Kostenbeträge werden geleert (AC1/AC2)
   - Mietverhältnisse, die mit oder vor dem Periodenende endeten (ausgezogen), werden weggelassen (US-165);
     aktive gelten für den Folgezeitraum. Ein Einzug oder ein festes Ende, das erst im Folgezeitraum liegt,
     bleibt erhalten. Zahlungseingänge werden zurückgesetzt
   - Ohne Angabe zu „läuft" (Dateien aus der Zeit davor) gilt ein Ende am Periodenende als weiterlaufend;
     die Oberfläche fragt vorher nach, s. nkEndeUnklar
   - Vorauszahlung: Monatsbetrag bleibt, Jahreswert auf die Monate im Folgezeitraum gesetzt
   - alle übernommenen Daten tragen die Markierung `vorjahr:true` (AC5) */
/* Ralf-Vorgabe 2026-07-14: bei "Neues Jahr aus Objekt…" wurde bezahlt (der "geprüft"-Haken je
   Monat) bisher hart geleert – erhalten/sollSnap blieben zwar über Object.assign zufällig als
   Nebeneffekt erhalten (alte Monatsschlüssel des Vorjahres liegen einfach ungenutzt herum, da
   nkAktiveMonate nur Schlüssel im NEUEN Zeitraum erzeugt), aber das war nie explizit so gewollt/
   geprüft. Wichtig, weil "bis aktueller Monat" (US-83) schon VOR dem Anlegen des Folgejahres
   Zahlungen für Monate des neuen Kalenderjahres im ALTEN Objekt erfassen lässt (hohe Summen können
   betroffen sein) – diese Erfassung darf beim Anlegen des Folgejahres nicht verloren gehen. Filtert
   alle drei Monats-Maps EXPLIZIT auf den neuen Zeitraum (Monate des alten Jahres werden bewusst
   nicht mit rübergenommen – die stehen im alten Objekt weiterhin korrekt). Reine Funktion. */
function nkMonatMapFuerZeitraum(map, von, bis) {
  const out = {};
  const vonMonat = String(von || "").slice(0, 7), bisMonat = String(bis || "").slice(0, 7);
  Object.keys(map || {}).forEach(key => { if (key >= vonMonat && key <= bisMonat) out[key] = map[key]; });
  return out;
}
/* ---------- US-166: Monate der Vorauszahlung ----------
   Anzahl der Monate, in denen das Mietverhältnis im Abrechnungszeitraum liegt (angefangene Monate zählen, wie bei den
   Zahlungen). null, wenn ein Datum fehlt oder ungültig ist. */
function nkMvMonate(m, objekt) {
  const o = objekt || {}, ende = nkMvEnde(m, o.bis);
  if (!nkDatum(m.von) || !nkDatum(ende) || !nkDatum(o.von) || !nkDatum(o.bis)) return null;
  return nkAktiveMonate(m.von, ende, o.von, o.bis).length;
}
/* Gibt es im Abrechnungszeitraum überhaupt einen Miettag? Nur eindeutig außerhalb liegende zählen als „nein“. */
function nkMvImZeitraum(m, objekt) {
  const o = objekt || {}, ende = m.laeuft ? "" : m.bis;
  return !(m.von && o.bis && m.von > o.bis) && !(ende && o.von && ende < o.von);
}
/* Mietverhältnisse, deren Vorauszahlung mit einer anderen Zahl von Monaten rechnet als ihr Zeitraum hat. */
function nkVorausAbweichungen(einheiten, objekt) {
  const out = [];
  (einheiten || []).forEach((e, ei) => (e.mv || []).forEach((m, mi) => {
    const soll = nkMvMonate(m, objekt), ist = +m.vmonate || 0;
    if (soll != null && (+m.vmonat || 0) > 0 && ist !== soll) out.push({ ei, mi, einheit: e.name || "", mieter: m.mieter || "", ist, soll });
  }));
  return out;
}

/* ---------- US-161: Mieterwechsel mit Checklisten ----------
   Daten je Einheit: e.wechsel = { aus, ein, nach, leer, altId, neuId, nr, L:{auszug,vor,ein} }.
   Punkt = { id, x:Text, h:Hinweis, a:Aktion, b:Bezug ''|'aus'|'ein', n:Tage, s:erledigt am ''|Datum, d?:eigener Termin }. */
const NK_LOESCH_HINWEIS = "In der Regel spätestens sechs Monate nach der Absage, auch E-Mails und Papier";
const NK_WECHSEL_PHASEN = { auszug: "Auszug", vor: "Vor dem Einzug", ein: "Einzug" };
function nkWechselStandard() {
  const F = "Strom, Gas, Wasser und Heizung, möglichst mit Foto";
  const L = {
    auszug: [["Kündigung schriftlich bestätigen", "aus", -80], ["Übergabetermin vereinbaren", "aus", -30], ["Zählerstände ablesen", "aus", 0, F, "Foto ablegen"],
      ["Alle Schlüssel zurücknehmen", "aus", 0, "Anzahl mit dem Einzugsprotokoll vergleichen"], ["Neue Anschrift notieren", "aus", 0, "Für die Nebenkosten- und die Kautionsabrechnung"],
      ["Übergabeprotokoll unterschreiben", "aus", 0, "Zuletzt, damit Zählerstände, Schlüssel und Anschrift darin stehen", "Protokoll ablegen"], ["Namensschilder entfernen", "aus", 1],
      ["Kaution abrechnen", "aus", 90, "Termin ist ein Vorschlag. Es kommt auf offene Forderungen an."]],
    vor: [["Datenschutzhinweise an Interessenten geben", "ein", -42, "Sobald du ihre Daten erhebst, also schon bei der Anfrage zur Besichtigung", "INTERESSENTEN"], ["Unterlagen von Interessenten anfordern", "ein", -35, "Je Phase nur, was dann erlaubt ist", "INTERESSENTEN"], ["Hausordnung übergeben", "ein", -21, "Vor der Unterschrift, wenn sie Teil des Vertrags ist"],
      ["Mietvertrag von allen unterschrieben", "ein", -21, "", "Vertrag ablegen"], ["Neues Mietverhältnis in NeKoFix anlegen", "ein", -14, "Trägt auch das Vertragsende des Vormieters ein", "MV"],
      ["Übergabetermin vereinbaren", "ein", -14], ["Namensschilder drucken", "ein", -7, "", "SCHILD"],
      ["Kaution eingegangen", "ein", -1, "Der Mieter darf in drei Monatsraten zahlen, die erste ist zu Mietbeginn fällig (§ 551 Abs. 2 BGB). Dann genügt hier die erste Rate."],
      ["Erste Monatsmiete eingegangen", "ein", -1, "Ohne andere Vereinbarung ist sie spätestens am dritten Werktag fällig (§ 556b Abs. 1 BGB)."]],
    ein: [["Namensschilder anbringen", "ein", 0, "Klingel, Briefkasten, Wohnungstür"], ["Zählerstände ablesen", "ein", 0, F, "Foto ablegen"], ["Schlüssel übergeben, Anzahl notieren", "ein", 0],
      ["Übergabeprotokoll unterschreiben", "ein", 0, "Zuletzt, damit Zählerstände und Schlüssel darin stehen", "Protokoll ablegen"],
      ["Wohnungsgeberbestätigung ausstellen", "ein", 14, "Pflicht: spätestens zwei Wochen nach dem Einzug (§ 19 Bundesmeldegesetz). Am besten gleich bei der Übergabe."],
      ["Restliche Kautionsraten prüfen", "ein", 65, "Nur bei Ratenzahlung"],
      ["Daten abgelehnter Interessenten löschen", "ein", 150, NK_LOESCH_HINWEIS]]
  };
  const out = {};
  Object.keys(L).forEach(k => { out[k] = L[k].map(([x, b, n, h, a]) => ({ x, b, n, h: h || "", a: a || "" })); });
  return out;
}
/* Gespeicherte Vorlage oder Checkliste auf die erwartete Form bringen; null, wenn unbrauchbar. */
function nkWechselListen(L) {
  if (!L || typeof L !== "object" || !Object.keys(NK_WECHSEL_PHASEN).every(k => Array.isArray(L[k]))) return null;
  const datum = d => (nkDatum(d) ? String(d) : ""), out = {};
  Object.keys(NK_WECHSEL_PHASEN).forEach(k => { out[k] = L[k].filter(p => p && typeof p === "object" && String(p.x || "").trim()).map(p => {
    const q = { x: String(p.x), b: p.b === "aus" || p.b === "ein" ? p.b : "", n: Math.round(+p.n) || 0, h: String(p.h || ""), a: String(p.a || "") };
    if (p.id != null) { q.id = Math.round(+p.id) || 0; q.s = datum(p.s); if (p.d !== undefined) q.d = datum(p.d); }
    return q; }); });
  return out;
}
function nkWechselNeu(angaben, vorlage) {
  const a = angaben || {}, T = nkWechselListen(vorlage) || nkWechselStandard(); let nr = 0; const L = {};
  Object.keys(NK_WECHSEL_PHASEN).forEach(k => { L[k] = T[k].map(p => ({ x: p.x, b: p.b, n: p.n, h: p.h, a: p.a, id: ++nr, s: "" })); });
  return { aus: a.aus || "", ein: a.ein || "", nach: a.nach || "", leer: !!a.leer, altId: a.altId || 0, neuId: 0, nr, L };
}
/* ---------- US-164/US-168: E-Mails an Interessenten ----------
   Bewusst nur kurze, neutrale Texte: Fragen und rechtliche Hinweise stehen in den eigenen Formularen des Vermieters. */
const NK_INTERESSENT = {
  besichtigung: { titel: "1. Besichtigung", wann: "Vor dem Besichtigungstermin" },
  mietwunsch: { titel: "2. Mietwunsch", wann: "Sobald jemand die Wohnung mieten möchte" },
  entscheidung: { titel: "3. Entscheidung", wann: "Für die Person, die die Wohnung bekommen soll" },
  absage: { titel: "4. Absage", wann: "An alle anderen, sobald der Vertrag unterschrieben ist" }
};
/* Standardtext mit Platzhaltern. anhang = Anzahl angehängter Formulare. */
/* US-177: mailto-Adresse mit Empfänger, Betreff und Text. Sonderzeichen im Empfänger können keine weiteren Felder (z. B. bcc) einschleusen. */
function nkMailto(an, betreff, text) {
  const k = s => encodeURIComponent(String(s == null ? "" : s).replace(/\r?\n/g, "\r\n"));
  return "mailto:" + k(String(an == null ? "" : an).trim()).replace(/%40/g, "@").replace(/%2C/g, ",") + "?subject=" + k(betreff) + "&body=" + k(text);
}
/* US-177: ausgefüllte neue E-Mail in Gmail im Browser. */
function nkGmailUrl(an, betreff, text) {
  const k = s => encodeURIComponent(String(s == null ? "" : s).trim().replace(/\r\n/g, "\n"));
  return "https://mail.google.com/mail/?view=cm&fs=1&to=" + k(an) + "&su=" + k(betreff) + "&body=" + k(text);
}
function nkInteressentText(phase, anhang) {
  const n = +anhang || 0, l = { besichtigung: ["vielen Dank für Ihr Interesse an der Wohnung {Wohnung}.", "Gern zeige ich Ihnen die Wohnung. Bitte schreiben Sie mir, wann es Ihnen passt."],
    mietwunsch: ["es freut mich, dass Sie die Wohnung {Wohnung} mieten möchten.", n ? "" : "Ich melde mich bei Ihnen mit den nächsten Schritten."],
    entscheidung: ["ich möchte die Wohnung {Wohnung} gern an Sie vermieten.", n ? "" : "Lassen Sie uns bitte die nächsten Schritte bis zum Mietvertrag besprechen."],
    absage: ["vielen Dank für Ihr Interesse an der Wohnung {Wohnung}. Die Wohnung ist inzwischen anderweitig vergeben.", "Ich wünsche Ihnen viel Erfolg bei der weiteren Suche."] }[phase]; if (!l) return "";
  const an = !n ? "" : phase === "absage" ? "Weitere Informationen finden Sie im Anhang." : n === 1 ? "Bitte beachten Sie das angehängte Dokument und senden Sie es mir, falls nötig, ausgefüllt zurück." : "Bitte beachten Sie die angehängten Dokumente und senden Sie sie mir, falls nötig, ausgefüllt zurück.";
  return ["Guten Tag,", l[0], l[1], an, "Freundliche Grüße\n{Name}"].filter(Boolean).join("\n\n");
}
function _nkInteressentWerte(d) { const x = d || {}; return [["{Wohnung}", [x.wohnung, x.adresse].filter(Boolean).join(", ")], ["{Adresse}", x.adresse], ["{Einheit}", x.wohnung], ["{Name}", x.vermieter]].map(([k, v]) => [k, String(v || "").trim()]); }
/* Platzhalter füllen. Fehlt ein Wert, steht er in eckigen Klammern da. */
function nkVorlageFuellen(vorlage, d) {
  const w = new Map(_nkInteressentWerte(d)); return String(vorlage || "").replace(/\{(Wohnung|Adresse|Einheit|Name)\}/g, k => w.get(k) || (k === "{Name}" ? "[Ihr Name]" : "[" + k.slice(1, -1) + "]"));
}
/* Umkehrung beim Speichern: Der eigene Text gilt für alle Wohnungen und Objekte, darf also keine feste Adresse behalten. */
function nkVorlageBilden(text, d) {
  const werte = _nkInteressentWerte(d).filter(([, v]) => v.length > 1 && /\p{L}/u.test(v)); let t = String(text || "").replace(/\[Ihr Name\]/g, "{Name}").replace(/\[(Wohnung|Adresse|Einheit)\]/g, "{$1}");
  if (!werte.length) return t;
  const m = new Map(); werte.forEach(([k, v]) => { if (!m.has(v)) m.set(v, k); });
  const alt = [...m.keys()].sort((a, b) => b.length - a.length).map(v => v.replace(/[.*+?^${}()|[\]\\]/g, "\\$&"));
  return t.replace(new RegExp("(?<![\\p{L}\\p{N}])(?:" + alt.join("|") + ")(?![\\p{L}\\p{N}])", "gu"), v => m.get(v));
}
/* US-168: Welche Dateien als Formular abgelegt werden dürfen. Kein HTML/SVG: Das liefe beim Öffnen mit den Rechten der App. */
const NK_FORMULAR_TYPEN = { pdf: "application/pdf", docx: "application/vnd.openxmlformats-officedocument.wordprocessingml.document", doc: "application/msword", odt: "application/vnd.oasis.opendocument.text", rtf: "application/rtf", jpg: "image/jpeg", jpeg: "image/jpeg", png: "image/png" };
const NK_FORMULAR_MAX = 10 * 1024 * 1024;
function nkFormularPruefen(name, groesse) {
  const typ = NK_FORMULAR_TYPEN[(/\.([a-z0-9]+)$/i.exec(name || "") || ["", ""])[1].toLowerCase()];
  return !typ ? { fehler: "Dieser Dateityp geht nicht. Möglich sind PDF, Word, OpenDocument, RTF, JPG und PNG." } : !(groesse > 0) ? { fehler: "Die Datei ist leer." } : groesse > NK_FORMULAR_MAX ? { fehler: "Die Datei ist größer als 10 MB." } : { typ };
}
/* ---------- US-163: Übergabeprotokoll ----------
   Je Einheit: e.protokoll = { nr, raeume:[{id,n,t:[{id,n,z}]}], zae:[{id,a,ort,nr}], sch:[{id,a,nr}], bl:{Abschnitt:bool},
   ueb:{ <id des Mietverhältnisses>|neu: { name, ein:{…}, aus:{…} } } }. Die Werte hängen an der Einheit, damit sie den
   Jahreswechsel überstehen, bei dem ausgezogene Mieter wegfallen. Liefert immer eine geprüfte Kopie bzw. den Standard. */
const NK_PROTOKOLL_BLOECKE = { kontakt: "Kontaktdaten", rest: "Restarbeiten mit Termin", einb: "Übernommene oder eingebaute Gegenstände", kaution: "Kaution (nur beim Einzug)", unter: "Übergebene Unterlagen (nur beim Einzug)", zeuge: "Unterschrift für Zeugen" };
function nkProtokollPunkte(raum) {
  const G = ["Wand", "Decke", "Boden", "Sockelleisten", "Tür, Zarge, Griff", "Schalter und Steckdosen"], F = ["Fenster und Fugen", "Leuchten", "Rauchmelder"];
  const T = { Flur: G.concat("Sprechstelle", "Leuchten", "Rauchmelder"), "Küche": G.concat("Fenster und Fugen", "Spüle, Armatur, Ablauf", "Möbel", "Geräte", "Silikonfugen", "Lüftung"),
    Bad: ["Wandfliesen", "Decke", "Bodenfliesen", "Tür, Zarge, Griff", "Schalter und Steckdosen", "Dusche, Armatur, Ablauf", "Waschtisch, Armatur, Ablauf", "WC, Spülung", "Silikonfugen", "Lüftung"],
    Balkon: ["Belag", "Geländer"], Keller: ["Wand, Decke, Boden", "Tür, Schloss", "Licht, Steckdosen"] };
  return Object.prototype.hasOwnProperty.call(T, raum) ? T[raum] : G.concat(F);
}
function nkProtokoll(P) {
  const txt = v => (v == null || typeof v === "object" ? "" : String(v)), num = v => Math.max(0, Math.round(+v) || 0), obj = v => (v && typeof v === "object" ? v : {}), arr = v => (Array.isArray(v) ? v.filter(x => x && typeof x === "object") : []);
  const std = !P || typeof P !== "object" || !Array.isArray(P.raeume); let nr = std ? 0 : num(P.nr);
  const q = std ? { raeume: ["Flur", "Wohnzimmer", "Schlafzimmer", "Küche", "Bad", "Balkon", "Keller"].map(n => ({ id: ++nr, n, t: nkProtokollPunkte(n).map(p => ({ id: ++nr, n: p, z: "" })) })),
    zae: [["Strom", "Keller"], ["Kaltwasser", "Küche"], ["Warmwasser", "Küche"], ["Kaltwasser", "Bad"], ["Warmwasser", "Bad"], ["Heizung", ""]].map(([a, ort]) => ({ id: ++nr, a, ort, nr: "" })),
    sch: ["Haustür", "Wohnungstür", "Briefkasten", "Keller"].map(a => ({ id: ++nr, a, nr: "" })) } : P;
  const out = { nr: 0, raeume: arr(q.raeume).map(r => ({ id: num(r.id), n: txt(r.n), t: arr(r.t).map(t => ({ id: num(t.id), n: txt(t.n), z: txt(t.z) })) })),
    zae: arr(q.zae).map(z => ({ id: num(z.id), a: txt(z.a), ort: txt(z.ort), nr: txt(z.nr) })), sch: arr(q.sch).map(s => ({ id: num(s.id), a: txt(s.a), nr: txt(s.nr) })), bl: {}, ueb: {} };
  out.nr = Math.max(nr, 0, ...out.raeume.flatMap(r => [r.id].concat(r.t.map(t => t.id))), ...out.zae.map(z => z.id), ...out.sch.map(s => s.id));
  Object.keys(NK_PROTOKOLL_BLOECKE).forEach(k => { out.bl[k] = obj(q.bl)[k] !== false; });
  const werte = (o, f) => { const w = {}; Object.keys(obj(o)).forEach(k => { if (/^\d+$/.test(k)) w[k] = f(o[k]); }); return w; };
  const teil = u => ({ tag: nkDatum(obj(u).tag) ? txt(u.tag) : "", zeit: /^\d\d:\d\d$/.test(txt(obj(u).zeit)) ? u.zeit : "", sonst: txt(obj(u).sonst), adr: txt(obj(u).adr), st: werte(obj(u).st, txt), sch: werte(obj(u).sch, txt),
    pk: werte(obj(u).pk, p => { const x = obj(p); return { o: !!x.o, m: txt(x.m), w: x.w === "Mieter" || x.w === "Vermieter" ? x.w : "", b: nkDatum(x.b) ? txt(x.b) : "" }; }) });
  Object.keys(obj(q.ueb)).forEach(k => { if (k === "neu" || /^\d+$/.test(k)) { const u = obj(q.ueb[k]); out.ueb[k] = { name: txt(u.name), ein: teil(u.ein), aus: teil(u.aus) }; } });
  return out;
}
/* Zählerstand als Zahl; null = leer oder nicht lesbar. „25.110“ ist ein Tausenderpunkt, „412.5“ ein Komma. */
function nkZaehlerstand(s) {
  const t = String(s == null ? "" : s).replace(/\s/g, "");
  if (/^\d{1,3}(\.\d{3})+(,\d+)?$/.test(t)) return parseFloat(t.replace(/\./g, "").replace(",", "."));
  return /^\d+([.,]\d+)?$/.test(t) ? parseFloat(t.replace(",", ".")) : null;
}
/* Vergleich zweier Stände. seit: „Einzug“ (beim Auszug) oder „Auszug“ (beim Einzug). */
function nkZaehlerVergleich(vorher, jetzt, seit) {
  const a = nkZaehlerstand(vorher), b = nkZaehlerstand(jetzt), hat = String(jetzt == null ? "" : jetzt).trim() !== "";
  if (hat && b == null) return { warn: true, text: "Bitte nur die Zahl eintragen" };
  if (a == null) return { warn: false, text: "" };
  if (b == null) return { warn: false, text: seit + ": " + String(vorher).trim() };
  if (b < a) return { warn: true, text: "Niedriger als beim " + seit + " (" + String(vorher).trim() + ")" };
  return { warn: false, text: "Verbrauch seit " + seit + ": " + (b - a).toLocaleString("de-DE", { maximumFractionDigits: 3 }) };
}
function nkSchluesselVergleich(soll, ist) {
  const zahl = v => (/^\d+$/.test(String(v == null ? "" : v).trim()) ? +v : null), a = zahl(soll), b = zahl(ist);
  if (a == null) return { warn: false, text: "" };
  if (b == null) return { warn: false, text: "beim Einzug übergeben: " + a };
  if (b < a) return { warn: true, text: (a - b) + (a - b === 1 ? " fehlt" : " fehlen") + " (übergeben: " + a + ")" };
  return { warn: false, text: b > a ? (b - a) + " mehr als übergeben" : "vollständig" };
}
function nkPlusTage(iso, tage) {
  const d = nkDatum(iso); if (!d) return "";
  d.setUTCDate(d.getUTCDate() + (+tage || 0)); return d.toISOString().slice(0, 10);
}
/* Bisheriges Mietverhältnis, das ein Wechsel beenden würde: läuft noch oder endet frühestens mit dem Zeitraum. */
function nkWechselAlt(e, objekt) {
  const bis = (objekt || {}).bis || "";
  return ((e && e.mv) || []).filter(m => m.laeuft || !m.bis || m.bis >= bis).sort((a, b) => String(b.von || "").localeCompare(String(a.von || "")))[0] || null;
}
/* Ein Datenstand: Nach dem Anlegen kommen Auszug und Einzug aus den Mietverhältnissen. Wurde der Zeitraum beim
   Jahreswechsel gekürzt (Beginn = Periodenbeginn), gilt weiter das ursprüngliche Datum. */
function nkWechselDaten(e, objekt) {
  const w = (e && e.wechsel) || {}, o = objekt || {}, mv = (e && e.mv) || [];
  const neu = (w.neuId && mv.find(m => m.id === w.neuId)) || null;
  const alt = w.altId ? mv.find(m => m.id === w.altId) || null : null;
  return { neu, alt, fertig: !!neu,
    ein: neu && !(neu.von === o.von && w.ein && w.ein < o.von) ? neu.von || "" : w.ein || "",
    aus: neu && alt && !alt.laeuft ? alt.bis || "" : w.aus || "" };
}
function nkWechselFaellig(p, d) { return p.d !== undefined ? p.d : (p.b && d[p.b] ? nkPlusTage(d[p.b], p.n) : ""); }
/* Punkte mit Termin, nach Fälligkeit. mitFertig: auch erledigte. Ohne Vormieter entfällt der Auszug. */
function nkWechselPunkte(e, objekt, mitFertig) {
  const w = e && e.wechsel, out = []; if (!w) return out;
  const d = nkWechselDaten(e, objekt);
  Object.keys(NK_WECHSEL_PHASEN).forEach(k => { if (k === "auszug" && w.leer) return;
    w.L[k].forEach((p, i) => { const f = nkWechselFaellig(p, d); if (f && (mitFertig || !p.s)) out.push({ p, k, i, faellig: f }); }); });
  return out.sort((a, b) => a.faellig.localeCompare(b.faellig));
}
/* Prüft einen Wechsel. Leerer Text = in Ordnung. */
function nkWechselFehler(e, objekt, angaben) {
  const { aus, ein, name } = angaben, alt = angaben.alt || null, o = objekt || {}, dt = d => String(d).split("-").reverse().join(".");
  if (!String(name || "").trim()) return "Bitte den Namen des neuen Mieters eintragen.";
  if (!nkDatum(ein)) return "Bitte das Einzugsdatum eintragen.";
  if (alt && !nkDatum(aus)) return "Bitte eintragen, wann " + alt.mieter + " auszieht.";
  if (alt && aus < alt.von && alt.von !== o.von) return "Der Auszug liegt vor dem Vertragsbeginn von " + alt.mieter + ".";
  if (alt && ein <= aus) return "Der Einzug muss nach dem Auszug liegen.";
  const im = ((e && e.mv) || []).find(m => m !== alt && m.id !== angaben.ohneId && (nkMvEnde(m, o.bis) || "9999") >= ein);
  return im ? "Am " + dt(ein) + " ist die Wohnung noch an " + im.mieter + " vermietet." : "";
}
/* Früheren Mieter nachtragen: Zeitraum darf kein vorhandenes Mietverhältnis berühren. */
function nkFrueherFehler(e, objekt, angaben) {
  const { von, bis, name } = angaben;
  if (!String(name || "").trim()) return "Bitte den Namen des Mieters eintragen.";
  if (!nkDatum(von) || !nkDatum(bis)) return "Bitte Beginn und Ende eintragen.";
  if (bis < von) return "Das Ende liegt vor dem Beginn.";
  const im = nkFrueherBelegt(e, objekt, angaben), dt = d => d.split("-").reverse().join(".");
  if (!im) return "";
  const zeit = [nkDatum(im.von) ? "von " + dt(im.von) : "", im.laeuft ? "bis heute" : nkDatum(im.bis) ? "bis " + dt(im.bis) : ""].filter(Boolean).join(" ");
  return "In diesem Zeitraum ist die Wohnung schon an " + (im.mieter || "einen Mieter ohne Namen") + " vermietet" + (zeit ? " (" + zeit + ")" : "") + ".";
}
/* Das Mietverhältnis, das den Zeitraum schon belegt (sonst undefined). */
function nkFrueherBelegt(e, objekt, { von, bis }) {
  if (!nkDatum(von) || !nkDatum(bis) || bis < von) return undefined;
  return ((e && e.mv) || []).find(m => (m.von || "") <= bis && (nkMvEnde(m, (objekt || {}).bis) || "9999") >= von);
}

/* ---------- US-162: Namensschilder ----------
   breiten: Textbreite je Zeile bei Schriftgröße 1; b, h in mm. Liefert die größte passende Schrift g (mm), die Grundlinien
   ab Oberkante und die Aufteilung auf A4 mit 10 mm Rand. */
const NK_SCHILD = { oben: 0.93, unten: 0.22 }; /* Platz über und unter der Grundlinie, reicht für Ü und g */
function nkSchildMass(breiten, b, h, anzahl) {
  const z = (breiten || []).length, zh = NK_SCHILD.oben + NK_SCHILD.unten, sp = Math.floor(190 / b), ze = Math.floor(277 / h);
  const ok = z > 0 && b >= 10 && h >= 5 && sp > 0 && ze > 0 && anzahl >= 1 && anzahl <= 200;
  if (!ok) return { ok: false, zuGross: b > 190 || h > 277 };
  const rand = Math.max(1.5, Math.min(b, h) * 0.08), g = Math.min((b - 2 * rand) / Math.max(...breiten, 0.01), (h - 2 * rand) / (z * zh));
  return { ok: g > 0, zuGross: false, g, sp, ze, proBlatt: sp * ze, blaetter: Math.ceil(anzahl / (sp * ze)),
    grund: breiten.map((_, i) => h / 2 - z * g * zh / 2 + i * g * zh + g * NK_SCHILD.oben) };
}

/* US-165: Mietverhältnisse mit eingetragenem Ende genau am Periodenende. In der Ansicht ist nicht erkennbar, ob
   der Mieter auszieht oder nur das Periodenende dort steht. Rückgabe [{ei, mi, einheit, mieter}]. */
function nkEndeUnklar(s) {
  const bis = ((s && s.objekt) || {}).bis, out = [];
  if (bis) (s.einheiten || []).forEach((e, ei) => (e.mv || []).forEach((m, mi) => { if (!m.laeuft && m.bis === bis) out.push({ ei, mi, einheit: e.name || "", mieter: m.mieter || "" }); }));
  return out;
}
function nkVorjahrUebernehmen(src) {
  const s = JSON.parse(JSON.stringify(src || {}));
  const o = s.objekt || {};
  const altBis = o.bis;
  const objekt = Object.assign({}, o, { von: nkPlusJahr(o.von), bis: nkPlusJahr(o.bis), freigeschaltet: false }); /* US-40: Folgejahr ist eine eigene Abrechnung -> nicht mitfreigeschaltet */
  delete objekt.umsaetze; /* US-150: Buchungen gehören zu ihrem Jahr */
  delete objekt.erstattungen; /* US-154 */
  /* US-171: Nachweis nur für Mieten mitnehmen, die schon ins neue Jahr gehören */
  if (objekt.gebucht) objekt.gebucht = objekt.gebucht.filter(e => e.art === "mieter" && e.monat >= String(objekt.von).slice(0, 7) && e.monat <= String(objekt.bis).slice(0, 7));
  delete objekt.techem; /* US-170: eingelesene Abrechnungen gehören zu ihrem Jahr; k.techem/e.techem bleiben zum Wiedererkennen */
  delete objekt.abgeschlossenAm; /* US-192 */
  delete objekt.aufgaben; /* US-149: Aufgaben gehören zur Abrechnung, in der sie entstanden sind */
  const einheiten = (s.einheiten || []).map(e => {
    const aktive = (e.mv || []).filter(m => m.laeuft || !altBis || !m.bis || m.bis > altBis || (m.bis === altBis && m.laeuft !== false));
    const mv = aktive.map(m => {
      const start = String(objekt.von || "").slice(0, 7), monat = nkVorausAm(m, start), ab = nkVorausListe(m).filter(a => a.ab > start); // US-64
      const von = m.von > objekt.von ? m.von : objekt.von;
      const bis = !m.laeuft && m.bis > altBis && m.bis < objekt.bis ? m.bis : objekt.bis;
      const monate = von === objekt.von && bis === objekt.bis ? 12 : nkAktiveMonate(von, bis, objekt.von, objekt.bis).length;
      const neu = Object.assign({}, m, {
        von: von, bis: bis, vmonat: m.vmonat == null ? m.vmonat : monat,
        vmonate: monate, vjahr: monat * monate, voraus: monat * monate,
        bezahlt: nkMonatMapFuerZeitraum(m.bezahlt, objekt.von, objekt.bis),
        erhalten: nkMonatMapFuerZeitraum(m.erhalten, objekt.von, objekt.bis),
        sollSnap: nkMonatMapFuerZeitraum(m.sollSnap, objekt.von, objekt.bis),
        vorjahr: true
      });
      if (m.vmonat == null) delete neu.vmonat;
      neu.einmal = 0; delete neu.sonder; if (neu.zahlZu && neu.zahlZu < start) delete neu.zahlZu; /* US-190: Einmalzahlungen gehören zu ihrem Jahr */
      delete neu.vorausAb;
      const miete = nkMieteListe(m); /* US-185: mit der zuletzt gültigen Miete beginnen */
      if (miete.length) { neu.grundmiete = nkMieteAm(m, start + "-01"); neu.mieteAb = miete.filter(a => a.ab > start); if (!neu.mieteAb.length) delete neu.mieteAb; }
      const st = nkStellAm(m, start), stAb = nkStellListe(m).filter(a => a.ab > start); /* US-202 */
      neu.stellAnzahl = st.anzahl; neu.stellGesamt = st.betrag; delete neu.stellPreis; if (stAb.length) neu.stellAb = stAb; else delete neu.stellAb;
      if (ab.length) { neu.vorausAb = ab; neu.voraus = nkVorausSumme(Object.assign({}, neu, { einmal: 0 }), objekt); neu.vjahr = neu.voraus; }
      return neu;
    });
    return Object.assign({}, e, { mv, vorjahr: true });
  });
  /* US-90: Betrag mit dem Vorjahreswert VORBELEGEN (nicht leeren). `vorjahr:true` markiert das Feld als
     „vorbelegt, noch nicht aktiv übernommen" (WISO-Muster). Bestätigt wird feldgenau (Klick/Bearbeiten). */
  /* US-138/US-139: Belege gehören zu ihrem Jahr (Datei in Belege/<Jahr>/) – nicht ins Folgejahr
     kopieren, sonst zeigte das Folgejahr die Vorjahresbelege, und Löschen dort verschöbe die
     Vorjahresdatei. Die Beleg-Ampel beginnt im neuen Jahr wieder bei „fehlt" (Standard). */
  const kosten = (s.kosten || []).map(k => { const n = Object.assign({}, k, { status: "vorlaeufig", vorjahr: true }); delete n.belege; delete n.verfuegbar; delete n.betragAusBeleg; delete n.sockel; delete n.doppeltOk; return nkJahreswerteLeeren(n, objekt.von); });
  return { objekt, einheiten, kosten, zahlung: Object.assign({}, s.zahlung), abrechnungStatus: "inArbeit", vorjahr: true };
}

/* US-124: Ablese- und CO2-Werte gelten nur für ihr Jahr. Im Folgejahr beginnen sie leer, sonst rechnete die App nach dem
   Bestätigen des Betrags unbemerkt mit dem alten Verbrauch. co2Informativ gehört zu den CO2-Werten der Techem-Abrechnung.
   Ein Heizzeitraum, der vor dem neuen Jahr endet, ergäbe für alle Mieter den Anteil 0. */
function nkJahreswerteLeeren(k, neuVon) {
  ["gesamtmenge", "menge", "co2Kg", "co2Kosten", "co2Informativ"].forEach(f => delete k[f]);
  if (k.verbrauch) k.verbrauch = {};
  if (+k.arbeitskosten || k.arbeitskosten === null) k.arbeitskosten = null; else delete k.arbeitskosten; // null = im Vorjahr ausgefüllt, jetzt offen
  if (k.bis && neuVon && k.bis < neuVon) { delete k.von; delete k.bis; }
  if (k.vorschlag) { k.vorschlag = Object.assign({}, k.vorschlag); nkVorschlagEntfernen(k, "gesamtmenge"); if (k.vorschlag) nkVorschlagEntfernen(k, "co2"); }
  return k;
}
/* US-124: Im Vorjahr war ein Arbeitskostenanteil (§ 35a EStG) erfasst, für dieses Jahr noch nicht. Eine 0 gilt als Angabe. */
function nkArbeitskostenOffen(k) { return !!(k && k.arbeitskosten === null && +k.betrag > 0 && nkP35aKategorie(k)); }
/* US-124: Fossiler Heizblock mit Betrag, aber ohne CO2-Kosten: Der Vermieteranteil (CO2KostAufG) würde nicht abgezogen.
   Eine eingetragene 0 gilt als Angabe. Bei eingelesener Techem-Abrechnung ist der Abzug schon enthalten. */
function nkCo2Fehlt(k, objekt) {
  return !!(k && k.typ === "heizung" && +k.betrag > 0 && nkEnergieart(k.energieart).fossil && k.co2Kosten == null && !(k.techem && (objekt || {}).techem));
}
/* US-90: aus dem Vorjahr vorbelegte, noch NICHT übernommene Kostenpositionen (Plausi-Tor vor PDF + „alle übernehmen"). */
function nkOffeneVorjahrKosten(kosten) {
  return (kosten || []).filter(k => k && k.vorjahr);
}

/* US-91: Soll der „Öffnen"-Dialog nach Objekt gruppiert werden? Erst wenn es sich lohnt:
   mehr als 2 verschiedene Objekte UND mindestens eines mit mehr als 2 Jahren. items=[{name,jahr}]. */
function nkObjekteGruppieren(items) {
  const map = {};
  (items || []).forEach(it => {
    const n = String((it && it.name) || "").trim() || "(ohne Name)";
    (map[n] = map[n] || new Set()).add(String((it && it.jahr) != null ? it.jahr : ""));
  });
  const namen = Object.keys(map);
  return namen.length > 2 && namen.some(n => map[n].size > 2);
}

/* US-30/US-11: exakte Objekt-Duplikate entfernen (gleicher Inhalt), Reihenfolge bleibt. */
function nkDedupeObjekte(arr) {
  const out = [], seen = new Set();
  (arr || []).forEach(d => { const sig = JSON.stringify(d); if (!seen.has(sig)) { seen.add(sig); out.push(d); } });
  return out;
}

/* US-82: Tiefkopie eines reinen Datenobjekts (für den Undo/Redo-Verlauf – Snapshots dürfen
   nicht über geteilte Referenzen mitmutieren). */
function nkClone(o) { return o == null ? o : JSON.parse(JSON.stringify(o)); }
/* US-84: stabile Signatur eines Datenobjekts (djb2-Hash über die JSON-Form) – für die
   Dirty-Erkennung: Arbeitsstand ↔ zuletzt gespeicherter Stand. Reine Funktion. */
function nkSig(obj) {
  const s = JSON.stringify(obj);
  let h = 5381;
  for (let i = 0; i < s.length; i++) h = ((h * 33) ^ s.charCodeAt(i)) >>> 0;
  return String(h);
}
/* US-82: Entscheidet, ob zwei aufeinanderfolgende Commits zu EINEM Undo-Schritt verschmelzen
   (schnelles Tippen). True, wenn der vorige Commit < windowMs zurückliegt. */
function nkHistCoalesce(prevTs, nowTs, windowMs) {
  return prevTs != null && (nowTs - prevTs) < windowMs;
}
/* US-65/Speicher: Objektname aus dem Dateinamen ableiten – „.json"-Suffix, ein „NeKoFix-"-
   Präfix und ein angehängtes Jahr „-YYYY" werden entfernt. Reine Funktion, genutzt von
   „Speichern unter" und vom Import, damit der Header-Name dem Dateinamen folgt (nicht dem
   Adressfeld). */
function nkNameAusDateiname(dateiname) {
  return String(dateiname || "")
    .replace(/\.json$/i, "")
    .replace(/^NeKoFix-/i, "")
    .replace(/[\s_·-]+\d{4}\s*$/, "") /* angehängtes Jahr in beliebiger Trennform (-2025, _ 2025, · 2025) */
    .trim();
}

/* US-86: Namens-Normalisierung für das Matching (Zahlungsbeteiligter -> Regel). Faltet Umlaute
   (ä/ö/ü/ß <-> ae/oe/ue/ss), schreibt klein und vereinheitlicht Whitespace/Satzzeichen, damit
   "Grün" und "Gruen" denselben Schlüssel ergeben. Reine Funktion. */
function nkNormName(s) {
  let t = String(s == null ? "" : s).toLowerCase();
  t = t.replace(/ä/g, "ae").replace(/ö/g, "oe").replace(/ü/g, "ue").replace(/ß/g, "ss");
  return t.replace(/[^a-z0-9]+/g, " ").trim().replace(/\s+/g, " ");
}

/* US-59: Jahr eines Objekt-Snapshots (vierstellig) aus von/bis ableiten. Reine Funktion. */
/* US-192: Zeitraum von Monat bis Monat, z. B. „Mai 2024 – Apr 2025“ oder „Jan – Dez 2025“. */
function nkZeitraumMonate(von, bis) {
  if (!nkDatum(von) || !nkDatum(bis)) return "";
  const n = ["Jan", "Feb", "Mär", "Apr", "Mai", "Jun", "Jul", "Aug", "Sep", "Okt", "Nov", "Dez"], v = von.split("-"), b = bis.split("-"), ende = n[+b[1] - 1] + " " + b[0];
  if (v[0] === b[0]) return v[1] === b[1] ? ende : n[+v[1] - 1] + " – " + ende;
  return n[+v[1] - 1] + " " + v[0] + " – " + ende;
}
/* US-192: Kennung des Abrechnungsergebnisses. Sie ändert sich nur, wenn sich an der Abrechnung der Mieter etwas ändert (Beträge,
   Mietzeiten im Zeitraum, Namen, Zahlungsangaben) – nicht durch Mietzahlungen, Belege oder Mieter außerhalb des Zeitraums. */
function nkAbrechnungsSig(d) {
  const o = (d && d.objekt) || {}, nachId = (a, b) => (+a.id || 0) - (+b.id || 0);
  const einheiten = ((d && d.einheiten) || []).map(e => Object.assign({}, e, { mv: (e.mv || []).filter(m => nkMvImZeitraum(m, o)) }));
  const ab = nkObjektAbrechnung(einheiten, (d && d.kosten) || [], o);
  const zeilen = einheiten.map((e, ei) => ({ id: e.id, name: e.name, r: ab.einheiten[ei].leerstandBetrag, mv: e.mv.map((m, mi) => {
    const bis = nkMvEnde(m, o.bis);
    return { id: m.id, wer: [m.anrede || "", m.mieter || "", (m.von || "") < (o.von || "") ? o.von : m.von, o.bis && bis > o.bis ? o.bis : bis], ab: ab.einheiten[ei].mietverhaeltnisse[mi] };
  }).sort(nachId) })).sort(nachId);
  return nkSig({ o: [o.von, o.bis, o.addr || ""], z: (d && d.zahlung) || {}, zeilen });
}
function nkObjektJahr(s) {
  const v = s && s.objekt && (s.objekt.von || s.objekt.bis);
  const m = String(v == null ? "" : v).match(/(\d{4})/);
  return m ? m[1] : "";
}

/* US-130: neue Position für "Sonstige Ausgaben (nicht umlagefähig)" – eigene Kategorie, getrennt
   von state.kosten, fließt NICHT in nkObjektAbrechnung ein. Zurechnungsjahr wird zunächst auf das
   Objektjahr vorbelegt (beim Anlegen liegt meist noch kein Belegdatum vor); s. nkAusgabeJahrVorschlag
   für die feinere Vorbelegung sobald ein Datum erfasst ist. Reine Funktion. */
function nkAusgabeNeu(objektJahr) {
  return { bez: "", dienstleister: "", betrag: 0, datum: "", zurechnungsjahr: objektJahr || "" };
}
/* US-130: Zurechnungsjahr-Vorschlag aus dem Belegdatum. Die tatsächliche steuerliche Zuordnung
   (z. B. bei einer Schlussrechnung im Folgejahr) ist eine Fachfrage für den Steuerberater – diese
   Funktion liefert nur einen überschreibbaren Vorschlag, keine verbindliche Festlegung. Reine
   Funktion. */
function nkAusgabeJahrVorschlag(datum, fallbackJahr) {
  const m = String(datum == null ? "" : datum).match(/^(\d{4})/);
  return m ? m[1] : (fallbackJahr || "");
}

/* US-131: Ordnerpfad-Segmente für Belege – eigener Zweig "Belege/<Zurechnungsjahr>" im
   Objekt-Stammordner (US-109/docs.js), UNABHÄNGIG vom bestehenden Einheit/Mieter/Jahr-Zweig
   (nkDokPfadObjekt) – eine Heizöl-Rechnung oder Investition gehört keinem einzelnen Mieter,
   sondern dem Objekt als Ganzem. Reine Funktion. */
function nkBelegPfad(zurechnungsjahr) {
  return ["Belege", nkDokSegment(zurechnungsjahr || "ohne Jahr")];
}
/* US-131: Dateiname-Kürzel beim Ablegen eines Belegs:
   "<Zurechnungsjahr zweistellig>-<laufende Nummer>[-<Belegnummer>]_<Bezeichnung>_<Label>_<Betrag>
   <Original-Endung>". Die laufende Nummer ist die stabile Positions-ID (Kostenart oder Ausgabe, s.
   ensureIds in core.js) und verweist eindeutig auf die zugehörige Zeile zurück. "Bezeichnung" ist
   das erste, am Bildschirm sichtbare Feld der Position (Kostenart-Name bzw. Ausgaben-Bezeichnung) –
   ohne sie wäre nicht ersichtlich, wozu der Beleg gehört (Ralf-Feedback 2026-07-30: "man weiß
   sonst nicht, warum gerade das 1. Feld nicht in den Namen kommt"). "Label" ist der Dienstleister –
   ist der (noch) leer, wird ersatzweise der bereinigte ORIGINAL-Dateiname verwendet (Ralf-Feedback
   2026-07-30: "aus dem Originalnamen eine Vorbelegung"), statt den Namen ganz ohne jeden
   Wiedererkennungswert zu lassen. Der Betrag steht mit im Namen, damit er sich ohne Öffnen der
   Datei nachvollziehen lässt (Ralf-Feedback 2026-07-30). belegNr (1-basiert, 1 = der/die erste
   Beleg dieser Position) macht den Namen bei MEHREREN Belegen an derselben Position (Teilzahlungen)
   eindeutig – ohne sie würden zwei Belege derselben Position denselben Dateinamen erhalten und
   sich auf der Platte gegenseitig überschreiben (Fund aus der Verifikation: bei belegNr 1 bleibt
   der Name unverändert kurz, ab 2 kommt "-<belegNr>" dazu). Objekt-Parameter statt langer
   Positionsliste, da die Funktion inzwischen recht viele Eingaben hat. Reine Funktion. */
function nkBelegDateiname(opts) {
  opts = opts || {};
  const jj = String(opts.zurechnungsjahr || "").slice(-2).padStart(2, "0");
  const ext = (String(opts.originalName || "").match(/\.[^.]+$/) || [""])[0].toLowerCase();
  const bezTeil = opts.bez ? ("_" + nkDokSegment(opts.bez)) : "";
  const label = opts.dienstleister || nkDateiTitelVorschlag(opts.originalName);
  const dl = nkDokSegment(label);
  const nr = (+opts.belegNr || 1) > 1 ? ("-" + (+opts.belegNr || 1)) : "";
  const betragTeil = (opts.betrag != null && isFinite(+opts.betrag)) ? ("_" + nkFmtBetrag(+opts.betrag)) : "";
  const kern = jj + "-" + (opts.laufendeNummer || 0) + nr + bezTeil + (dl !== "_" ? ("_" + dl) : "") + betragTeil;
  return kern + ext;
}
/* US-131: Beleg-Vollständigkeitsstatus einer Position aus ihrer Beleg-Liste
   (belege:[{schlussrechnung:boolean, ...}]). Ohne Beleg -> "kein_beleg". Mit genau einem Beleg
   reicht das bereits als Nachweis (der Normalfall: eine Rechnung, keine Teilzahlungen) ->
   "vollstaendig". Bei mehreren Belegen (Teilzahlungen) erst "vollstaendig", wenn einer davon
   explizit als Schlussrechnung markiert ist – sonst "unvollstaendig" (Ralf-Vorgabe 2026-07-30:
   die Schlussrechnung allein reicht als Nachweis, keine Summen-Logik nötig). Reine Funktion. */
function nkBelegStatus(belege) {
  const liste = Array.isArray(belege) ? belege : [];
  if (!liste.length) return "kein_beleg";
  if (liste.length === 1) return "vollstaendig";
  return liste.some(b => b && b.schlussrechnung) ? "vollstaendig" : "unvollstaendig";
}
/* Ralf-Feedback 2026-07-30: erkennt, ob eine Datei (per Hashwert) bereits als Beleg irgendwo im
   Objekt hinterlegt ist – über Kosten UND Ausgaben hinweg, damit ein versehentlich doppelt
   hochgeladener Beleg (z. B. an der falschen Position) auffällt, bevor er unbemerkt zweimal
   gezählt wird. Liefert die erste Fundstelle oder null. Reine Funktion. */
function nkBelegDuplikat(kosten, ausgaben, hash) {
  if (!hash) return null;
  const suchen = (liste, art) => {
    for (const pos of (Array.isArray(liste) ? liste : [])) {
      for (const b of (pos.belege || [])) {
        if (b && b.hash && b.hash === hash) return { art: art, bez: pos.bez, dateiname: b.dateiname };
      }
    }
    return null;
  };
  return suchen(kosten, "kosten") || suchen(ausgaben, "ausgabe");
}
/* Ralf-Feedback 2026-07-30: Bezeichnungs-Vorschlag aus einem Dateinamen (Endung weg, Unterstriche/
   Bindestriche zu Leerzeichen) – für die allgemeine Ablagefläche, die selbst eine neue Position
   anlegt (belegDropNeu, docs.js), damit das Bezeichnungsfeld nicht leer bleibt. Reine Funktion. */
function nkDateiTitelVorschlag(originalName) {
  return String(originalName == null ? "" : originalName)
    .replace(/\.[^.]+$/, "")
    .replace(/[_-]+/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}
/* Ralf-Feedback 2026-07-30: erkennt ein Datum (ISO "JJJJ-MM-TT" oder deutsch "TT.MM.JJJJ") im
   Dateinamen eines abgelegten Belegs – rein am sichtbaren Dateinamen, KEIN Lesen des Dateiinhalts
   (aus denselben Gründen wie die bewusst unterlassene PDF-Text-Erkennung, s. US-131: ein falsch
   erkanntes Datum im Dateinamen ist für den Nutzer sofort sichtbar und korrigierbar, ein aus dem
   PDF-Inhalt geratenes wäre es nicht). Liefert "" ohne Fund. Reine Funktion. */
/* "\b" versagt zwischen Unterstrich und Ziffer (beide gelten als Wortzeichen, z. B.
   "Rechnung_2025-12-03…") – deshalb Ziffern-Lookaround statt Wortgrenze: davor/danach darf keine
   weitere Ziffer stehen, Unterstriche/Bindestriche/Punkte als Trenner sind dagegen erlaubt. */
const NK_DATEINAME_ISO_RE = /(?<!\d)(20\d{2})-(\d{2})-(\d{2})(?!\d)/;
const NK_DATEINAME_DE_RE = /(?<!\d)(\d{1,2})\.(\d{1,2})\.(20\d{2})(?!\d)/;
function nkDatumAusDateiname(originalName) {
  const s = String(originalName == null ? "" : originalName);
  const iso = s.match(NK_DATEINAME_ISO_RE);
  if (iso && +iso[2] >= 1 && +iso[2] <= 12 && +iso[3] >= 1 && +iso[3] <= 31) return iso[1] + "-" + iso[2] + "-" + iso[3];
  const de = s.match(NK_DATEINAME_DE_RE);
  if (de) { const conv = nkParseDatumDE(de[1].padStart(2, "0") + "." + de[2].padStart(2, "0") + "." + de[3]); if (conv) return conv; }
  return "";
}
/* Ralf-Feedback 2026-07-30: Vorschlag (Bezeichnung + ggf. Belegdatum/Zurechnungsjahr) aus dem
   Dateinamen einer per Drag & Drop neu angelegten Ausgabe (belegDropNeu, docs.js). Ein erkanntes
   Datum wird aus dem Titel entfernt (sonst stünde es doppelt: einmal als Text, einmal im eigenen
   Feld) und beeinflusst den Zurechnungsjahr-Vorschlag wie ein normal eingegebenes Belegdatum.
   Reine Funktion. */
function nkDateiVorschlagAusName(originalName, objektJahrFallback) {
  const name = String(originalName == null ? "" : originalName);
  const datum = nkDatumAusDateiname(name);
  const ohneDatum = datum ? name.replace(NK_DATEINAME_ISO_RE, "").replace(NK_DATEINAME_DE_RE, "") : name;
  const out = { bez: nkDateiTitelVorschlag(ohneDatum) };
  if (datum) { out.datum = datum; out.zurechnungsjahr = nkAusgabeJahrVorschlag(datum, objektJahrFallback); }
  return out;
}

/* US-141: feste Unterordner des Objektordners (ein Ordner je Objekt, s. docs.js). Belege selbst
   liegen in nkBelegPfad(<Jahr>). Reine Daten/Funktion. */
const NK_ABLAGE = { eingang: ["Eingang"], doppelt: ["Eingang", "Doppelt"], papierkorb: ["Papierkorb"], kontoauszug: ["Kontoauszüge"] };
function nkAblagePfad(art) {
  return (NK_ABLAGE[art] || []).slice();
}
/* US-141: Unterordner, die beim Anlegen/Verknüpfen eines Objektordners sicher vorhanden sein
   sollen (Belege/<Jahr> entsteht erst beim ersten Beleg eines Jahres). Reine Funktion. */
function nkAblageStandardOrdner() {
  return [NK_ABLAGE.eingang, ["Belege"], NK_ABLAGE.papierkorb].map(p => p.slice());
}
/* US-138: Dateiname neuer Belege "<JJJJ-MM-TT> <Lieferant> <Bezeichnung> <Betrag>.<ext>"
   (Ralf-Vorgabe 2026-11-30, z. B. "2025-03-12 Müller Hauswart 480,00.pdf"). Leere Teile
   entfallen; jeder Teil wird wie ein Ordnername bereinigt (nkDokSegment, ohne "_"-Platzhalter);
   die Endung kommt klein aus dem Originalnamen. Ganz ohne verwertbare Teile -> bereinigter
   Originalname. Betrag 0/leer entfällt (ein "0,00" im Namen wäre irreführend). Reine Funktion. */
function nkBelegDateinameNeu(opts) {
  opts = opts || {};
  const ext = (String(opts.originalName || "").match(/\.[^./\\]+$/) || [""])[0].toLowerCase();
  const teil = s => { const t = nkDokSegment(s); return t === "_" ? "" : t; };
  const datum = /^\d{4}-\d{2}-\d{2}$/.test(String(opts.datum || "")) ? opts.datum : "";
  const betrag = (opts.betrag != null && opts.betrag !== "" && isFinite(+opts.betrag) && +opts.betrag !== 0) ? nkFmtBetrag(+opts.betrag) : "";
  const lieferant = teil(opts.lieferant);
  let bez = teil(opts.bez);
  if (bez && lieferant && nkNormName(bez) === nkNormName(lieferant)) bez = "";
  const kern = [datum, lieferant, bez, betrag].filter(Boolean).join(" ");
  if (kern) return kern + ext;
  const titel = teil(nkDateiTitelVorschlag(opts.originalName));
  return (titel || "Beleg") + ext;
}
/* US-138: Namenskollision auflösen, ohne zu überschreiben: "a.pdf" -> "a (2).pdf" -> "a (3).pdf".
   Vergleich ohne Groß-/Kleinschreibung (macOS/Windows-Dateisysteme unterscheiden sie meist
   nicht). Reine Funktion. */
function nkFreierDateiname(name, vorhandene) {
  const belegt = new Set((vorhandene || []).map(n => String(n).toLowerCase()));
  if (!belegt.has(String(name).toLowerCase())) return name;
  const m = String(name).match(/^(.*?)(\.[^.]+)?$/);
  const stamm = m[1], ext = m[2] || "";
  for (let i = 2; ; i++) {
    const kandidat = stamm + " (" + i + ")" + ext;
    if (!belegt.has(kandidat.toLowerCase())) return kandidat;
  }
}
/* US-138: welche Einträge im Eingang überhaupt als Beleg gelten. Versteckte Systemdateien
   (".DS_Store", "._…" von macOS, "desktop.ini"/"Thumbs.db" von Windows) und temporäre
   Browser-Schreibdateien (".crswap") werden ignoriert. Alle übrigen Dateiarten zählen
   (Ralf-Vorgabe: alle Arten von Belegen). Reine Funktion. */
function nkEingangDateiRelevant(name) {
  const n = String(name || "");
  if (!n || n.charAt(0) === ".") return false;
  if (/\.crswap$/i.test(n)) return false;
  return !/^(desktop\.ini|thumbs\.db)$/i.test(n);
}
/* US-138: alle Beleg-Hashes eines Objekts über ALLE Jahrgänge (Snapshots mit derselben
   objekt.id) – Grundlage der Doppel-Erkennung beim Einlesen. Liefert {hash: {jahr, bez,
   dateiname}} mit der ersten Fundstelle. Reine Funktion. */
function nkObjektBelegHashes(objekte, objektId) {
  const out = {};
  for (const d of (objekte || [])) {
    if (!d || !d.objekt || d.objekt.id !== objektId) continue;
    const jahr = nkObjektJahr(d);
    for (const pos of [].concat(d.kosten || [], d.ausgaben || [])) {
      for (const b of (pos.belege || [])) {
        if (b && b.hash && !out[b.hash]) out[b.hash] = { jahr: jahr, bez: pos.bez || "", dateiname: b.dateiname };
      }
    }
    /* US-139: auch gelöschte Belege im Papierkorb zählen – sonst würde ein gelöschter Beleg beim
       nächsten Einlesen erneut abgeheftet statt auf den Papierkorb hinzuweisen. */
    for (const e of (d.papierkorb || [])) {
      const b = e && e.typ === "beleg" && e.beleg;
      if (b && b.hash && !out[b.hash]) out[b.hash] = { jahr: jahr, bez: "Papierkorb", dateiname: e.papierkorbName, papierkorb: true };
    }
  }
  return out;
}
/* US-138: Einträge eines Einlesevorgangs klassifizieren. eintraege: [{name, hash, fehler?}].
   Ergebnis je Eintrag: status "neu" | "doppelt" (mit fundstelle) | "nicht_lesbar" (mit grund).
   Doppelt ist ein Eintrag, dessen Hash schon abgeheftet ist ODER der inhaltsgleich zu einem
   früheren Eintrag desselben Vorgangs ist (der erste bleibt "neu"). Reine Funktion. */
function nkEingangKlassifizieren(eintraege, bekannteHashes) {
  const bekannt = bekannteHashes || {};
  const imVorgang = {};
  return (eintraege || []).map(e => {
    if (e.fehler || !e.hash) return Object.assign({}, e, { status: "nicht_lesbar", grund: e.fehler || "Datei konnte nicht gelesen werden" });
    if (bekannt[e.hash]) return Object.assign({}, e, { status: "doppelt", fundstelle: bekannt[e.hash] });
    if (imVorgang[e.hash]) return Object.assign({}, e, { status: "doppelt", fundstelle: { jahr: "", bez: "Eingang", dateiname: imVorgang[e.hash] } });
    imVorgang[e.hash] = e.name;
    return Object.assign({}, e, { status: "neu" });
  });
}
/* US-138: Jahrgänge eines Objekts (Snapshots mit derselben objekt.id) als {jahr: index in
   objekte}. Bei mehreren Snapshots desselben Jahres gewinnt der erste. Reine Funktion. */
function nkObjektJahrgaenge(objekte, objektId) {
  const out = {};
  (objekte || []).forEach((d, i) => {
    if (!d || !d.objekt || d.objekt.id !== objektId) return;
    const j = nkObjektJahr(d);
    if (j && out[j] === undefined) out[j] = i;
  });
  return out;
}
/* US-180: Objektnummern, unter denen andere Jahrgänge von d geführt werden (gleicher Name und gleiche Adresse, anderes Jahr) und
   deren Ordner d mitbenutzen kann. Ein Jahr hinten im Namen („Lindenhof 2026") zählt nicht mit, wenn es das Jahr von d ist.
   Ausgeschlossen sind Nummern, unter denen das Jahr schon belegt ist oder auch ein fremdes Objekt läuft (Nummern aus fremden
   Dateien können zufällig gleich sein). objekte ohne d selbst. Reine Funktion. */
function nkJahrgangIds(objekte, d) {
  const L = (objekte || []).filter(x => x && x.objekt), jahr = nkObjektJahr(d); if (!jahr || !d.objekt) return [];
  const name = x => { const j = nkObjektJahr(x), n = nkNormName(x.objekt.name || x.objekt.addr); return j && n.endsWith(" " + j) ? n.slice(0, -5) : n; };
  const addr = x => nkNormName(x.objekt.addr || x.objekt.name), n = name(d), a = addr(d); if (!n) return [];
  const ids = L.filter(x => x.objekt.id && name(x) === n && addr(x) === a).map(x => x.objekt.id);
  return [...new Set(ids)].filter(id => L.filter(x => x.objekt.id === id).every(x => nkObjektJahr(x) !== jahr && (name(x) === n || addr(x) === a)));
}
/* US-180: Ordner und Dateien als gewöhnlicher Pfad. Der Browser nennt nur Namen, keinen vollständigen Pfad. */
function nkPfadText(...teile) { return teile.filter(Boolean).join("/"); }
/* US-138: Vorschlag für eine eingelesene Datei aus ihrem Namen: Belegdatum, Zieljahr (Jahr des
   Belegdatums, sonst Fallback = geöffnetes Jahr) und eine passende Kostenart, wenn deren
   Bezeichnung oder Dienstleister (normalisiert, mind. 4 Zeichen) im Dateinamen vorkommt.
   kosten: [{id, bez, dienstleister, typ}]; Heizblöcke zählen mit. Reine Funktion. */
function nkEingangVorschlag(dateiname, kosten, fallbackJahr) {
  const datum = nkDatumAusDateiname(dateiname);
  const jahr = nkAusgabeJahrVorschlag(datum, fallbackJahr);
  const name = nkNormName(String(dateiname || "").replace(/\.[^.]+$/, "").replace(/[_\-.]+/g, " "));
  let zielKostenId = null;
  for (const k of (kosten || [])) {
    const kandidaten = [k.dienstleister, k.bez].map(nkNormName).filter(s => s && s.length >= 4);
    if (kandidaten.some(s => name.indexOf(s) >= 0)) { zielKostenId = k.id; break; }
  }
  return { datum: datum, jahr: jahr, zielKostenId: zielKostenId };
}

/* US-139: Papierkorb-Eintrag (je Jahrgang in d.papierkorb). Gelöschte Dateien liegen in
   <Objektordner>/Papierkorb/<papierkorbName>; der Eintrag merkt sich, wohin sie zurückgehören.
   typ "beleg": art ("kosten"|"ausgabe"), posId, beleg (vollständiger Beleg-Datensatz);
   typ "dok": segs (Mieterordner-Pfad), name, chronik (Indizes der Chronik-Einträge, die die Datei
   referenzierten), mvId. Reine Funktion. */
function nkPapierkorbEintrag(opts) {
  const o = opts || {};
  const e = { id: o.id, typ: o.typ === "dok" ? "dok" : "beleg", papierkorbName: o.papierkorbName || "", geloeschtAm: o.geloeschtAm || "" };
  if (e.typ === "beleg") { e.art = o.art === "ausgabe" ? "ausgabe" : "kosten"; e.posId = o.posId; e.bez = o.bez || ""; e.beleg = o.beleg || {}; }
  else { e.segs = (o.segs || []).slice(); e.name = o.name || ""; e.mvId = o.mvId; e.chronik = (o.chronik || []).slice(); }
  return e;
}
/* US-139: wohin ein Papierkorb-Beleg zurückgeht: Index der Position mit derselben ID im
   übergebenen Jahrgang, oder null, wenn die Position inzwischen gelöscht wurde (dann zurück in den
   Eingang). Reine Funktion. */
function nkPapierkorbZiel(eintrag, d) {
  if (!eintrag || eintrag.typ !== "beleg" || !d) return null;
  const liste = eintrag.art === "ausgabe" ? (d.ausgaben || []) : (d.kosten || []);
  const idx = liste.findIndex(p => p && p.id === eintrag.posId);
  return idx < 0 ? null : { art: eintrag.art, idx: idx };
}
/* US-139: Beschreibung eines Papierkorb-Eintrags für die Liste. Reine Funktion. */
function nkPapierkorbHerkunft(eintrag) {
  if (!eintrag) return "";
  if (eintrag.typ === "dok") return "Mieterdokument · " + (eintrag.segs || []).join(" / ");
  return (eintrag.art === "ausgabe" ? "Sonstige Ausgabe" : "Kostenart") + (eintrag.bez ? " · " + eintrag.bez : "") + (eintrag.beleg && eintrag.beleg.jahr ? " · " + eintrag.beleg.jahr : "");
}

/* ---------- US-140: Belegdaten aus dem Inhalt vorschlagen ----------
   Nur VORSCHLÄGE (blaue Ecke in der Prüfliste); nicht sicher Erkanntes bleibt leer statt geraten.
   Alle Funktionen arbeiten auf bereits extrahiertem Text (PDF-Zeilen bzw. XML-Text) und sind rein. */
const NK_BETRAG_RE = /-?\d{1,3}(?:\.\d{3})+,\d{2}(?!\d)|-?\d+,\d{2}(?!\d)/g;
const NK_DATUM_DE_ALLE_RE = /(?<!\d)(\d{1,2})\.(\d{1,2})\.(\d{4})(?!\d)/g;
function _nkDatumeInZeile(z) {
  const out = [];
  for (const m of String(z).matchAll(NK_DATUM_DE_ALLE_RE)) {
    const iso = nkParseDatumDE(m[1].padStart(2, "0") + "." + m[2].padStart(2, "0") + "." + m[3]);
    if (iso) out.push(iso);
  }
  return out;
}
function _nkEindeutig(werte) { const u = [...new Set(werte)]; return u.length === 1 ? u[0] : ""; }
/* Erkennung aus PDF-Textzeilen (nkPdfZeilenAusItems). Liefert {datum, lieferant, betrag,
   zeitraumVon, zeitraumBis}; leere Felder = nicht sicher erkannt.
   - Betrag: Zeilen mit „Zahlbetrag/zu zahlen/Rechnungsbetrag/Gesamtbetrag/Endbetrag/Bruttobetrag/
     Gesamtsumme/Summe brutto" (Netto-/Steuerzeilen ohne „brutto" ausgenommen); Betrag in derselben
     oder der nächsten Zeile. Nur ein eindeutiger Wert gilt.
   - Datum: „Rechnungsdatum/Belegdatum/Bescheiddatum/Ausstellungsdatum", ersatzweise „Datum";
     je Stufe nur ein eindeutiger Wert.
   - Zeitraum: Zeile mit „…zeitraum" und zwei Daten.
   - Lieferant: unter den ersten 12 Zeilen die erste mit Rechtsform (GmbH, AG, KG, …) bzw.
     „Stadtwerke/Stadt/Gemeinde/Finanzamt", ohne Empfänger-Anrede (Herr/Frau). */
function nkBelegTextErkennen(zeilen) {
  const Z = (zeilen || []).map(z => String(z == null ? "" : z).replace(/\s+/g, " ").trim()).filter(Boolean);
  const out = { datum: "", lieferant: "", betrag: "", zeitraumVon: "", zeitraumBis: "" };
  // Betrag
  const betragKw = /zahlbetrag|zu zahlen|rechnungsbetrag|gesamtbetrag|endbetrag|bruttobetrag|gesamtsumme|summe brutto|betrag brutto/i;
  const werte = [];
  Z.forEach((z, i) => {
    if (!betragKw.test(z)) return;
    if (/netto|mwst|ust\b|umsatzsteuer|steuer/i.test(z) && !/brutto/i.test(z)) return;
    let treffer = z.match(NK_BETRAG_RE);
    if (!treffer && Z[i + 1] && !betragKw.test(Z[i + 1])) treffer = Z[i + 1].match(NK_BETRAG_RE);
    if (treffer) werte.push(nkParseBetrag(treffer[treffer.length - 1]));
  });
  let b = _nkEindeutig(werte.filter(w => isFinite(w) && w !== 0));
  /* US-151: Schlussrechnung nach Abschlägen – maßgeblich ist, was noch zu zahlen ist, nicht die Auftragssumme. */
  const rest = [];
  Z.forEach(z => { if (/restbetrag|restforderung|restzahlung|noch zu zahlen|verbleibender betrag/i.test(z)) { const t = z.match(NK_BETRAG_RE); if (t) rest.push(nkParseBetrag(t[t.length - 1])); } });
  const r = _nkEindeutig(rest.filter(w => isFinite(w) && w !== 0));
  if (r !== "") b = r;
  if (b !== "") out.betrag = b;
  // Datum
  for (const kw of [/rechnungsdatum|belegdatum|bescheiddatum|ausstellungsdatum|datum der rechnung/i, /(^|\s)datum\b/i]) {
    const ds = [];
    Z.forEach(z => { if (kw.test(z) && !/zeitraum|fällig|faellig|lieferdatum|leistungsdatum/i.test(z)) ds.push(..._nkDatumeInZeile(z).slice(0, 1)); });
    const d = _nkEindeutig(ds);
    if (d) { out.datum = d; break; }
  }
  // Zeitraum
  for (const z of Z) {
    if (!/zeitraum/i.test(z)) continue;
    const ds = _nkDatumeInZeile(z);
    if (ds.length >= 2 && ds[0] <= ds[1]) { out.zeitraumVon = ds[0]; out.zeitraumBis = ds[1]; break; }
  }
  // Lieferant
  const rechtsform = /\b(GmbH|mbH|AG|KG|OHG|GbR|UG|e\.\s?K\.|e\.\s?V\.|KGaA|SE)\b|Stadtwerke|\bStadt\b|\bGemeinde\b|Finanzamt/;
  for (const z of Z.slice(0, 12)) {
    if (!rechtsform.test(z) || /\b(Herr|Frau|z\.\s?Hd\.?)\b/.test(z)) continue;
    const teil = z.split(/\s[·|•\-–—]\s|\s{2,}|,\s/).find(t => rechtsform.test(t)) || z;
    /* US-151: rechte Spalte des Briefkopfs (Rechnungsnummer, Datum …) gehört nicht zum Namen. */
    const t = teil.replace(/\s+(?:(?:rechnungs|kunden|beleg|vertrags)-?\s?(?:nummer|nr|datum)|rechnung|datum|seite|tel\b|telefon|ust-|steuernummer).*$/i, "").trim();
    if (t.length >= 3 && t.length <= 60) { out.lieferant = t; break; }
  }
  return out;
}
function _nkXmlEntities(s) { return String(s).replace(/&lt;/g, "<").replace(/&gt;/g, ">").replace(/&quot;/g, '"').replace(/&apos;/g, "'").replace(/&amp;/g, "&").trim(); }
function _nkXmlTag(xml, name) {
  const m = String(xml || "").match(new RegExp("<(?:[\\w.-]+:)?" + name + "\\b[^>]*>([\\s\\S]*?)</(?:[\\w.-]+:)?" + name + ">"));
  return m ? m[1] : "";
}
function _nkXmlText(xml, pfad) { let t = xml; for (const n of pfad) { t = _nkXmlTag(t, n); if (!t) return ""; } return _nkXmlEntities(t.replace(/<[^>]+>/g, " ").replace(/\s+/g, " ")); }
function _nkCiiDatum(s) { const m = String(s || "").match(/(\d{4})(\d{2})(\d{2})/); return m ? m[1] + "-" + m[2] + "-" + m[3] : ""; }
/* Erkennung aus strukturierter E-Rechnung: XRechnung/UBL (<Invoice>) oder CII (ZUGFeRD/
   XRechnung, <CrossIndustryInvoice>). Liefert dasselbe Objekt wie nkBelegTextErkennen oder null,
   wenn es keine solche Rechnung ist. */
function nkBelegXmlErkennen(xml) {
  const x = String(xml || "");
  const num = s => { const v = parseFloat(String(s).replace(/[^\d.-]/g, "")); return isFinite(v) && String(s).trim() !== "" ? Math.round(v * 100) / 100 : ""; };
  const isoDatum = s => (/^\d{4}-\d{2}-\d{2}/.test(s) ? s.slice(0, 10) : "");
  if (/<(?:[\w.-]+:)?CrossIndustryInvoice\b/.test(x)) {
    const periode = _nkXmlTag(x, "BillingSpecifiedPeriod");
    return {
      datum: _nkCiiDatum(_nkXmlText(_nkXmlTag(x, "ExchangedDocument"), ["IssueDateTime", "DateTimeString"])),
      lieferant: _nkXmlText(_nkXmlTag(x, "SellerTradeParty"), ["Name"]),
      betrag: num(_nkXmlText(x, ["DuePayableAmount"])) !== "" ? num(_nkXmlText(x, ["DuePayableAmount"])) : num(_nkXmlText(x, ["GrandTotalAmount"])),
      zeitraumVon: _nkCiiDatum(_nkXmlText(periode, ["StartDateTime", "DateTimeString"])),
      zeitraumBis: _nkCiiDatum(_nkXmlText(periode, ["EndDateTime", "DateTimeString"])),
    };
  }
  if (/<(?:[\w.-]+:)?(Invoice|CreditNote)\b/.test(x) && /IssueDate/.test(x)) {
    const lieferBlock = _nkXmlTag(x, "AccountingSupplierParty");
    const periode = _nkXmlTag(x, "InvoicePeriod");
    const summe = _nkXmlTag(x, "LegalMonetaryTotal");
    const zahl = num(_nkXmlText(summe, ["PayableAmount"]));
    return {
      datum: isoDatum(_nkXmlText(x, ["IssueDate"])),
      lieferant: _nkXmlText(lieferBlock, ["RegistrationName"]) || _nkXmlText(lieferBlock, ["PartyName", "Name"]),
      betrag: zahl !== "" ? zahl : num(_nkXmlText(summe, ["TaxInclusiveAmount"])),
      zeitraumVon: isoDatum(_nkXmlText(periode, ["StartDate"])),
      zeitraumBis: isoDatum(_nkXmlText(periode, ["EndDate"])),
    };
  }
  return null;
}
/* Abrechnungs-/Zurechnungsjahr aus erkannten Werten: Leistungszeitraum (Jahr des Endes) vor
   Belegdatum vor Fallback (z. B. Rechnung vom Januar 2026 für 2025 -> 2025). Reine Funktion. */
/* US-151: Werte eines neu abgelegten Belegs auf seine Position übertragen (vor dem Anhängen aufrufen).
   Gefüllt werden nur leere Felder; ein selbst noch unbestätigter Wert darf beim ersten Beleg ersetzt werden.
   Betrag: ist er leer (oder nur aus dem Vorjahr vorbelegt), gilt die Summe der Belege (betragAusBeleg) – von
   Hand oder per Kontoauszug erfasste Beträge bleiben unberührt. Heizblöcke rechnen ihren Betrag selbst.
   Rückgabe: {feld:wert}, was zu setzen und als Vorschlag zu markieren ist. Reine Funktion. */
function nkBelegWerte(art, pos, erkannt, objektJahr) {
  const e = erkannt || {}, p = pos || {}, v = p.vorschlag || {}, out = {};
  const erster = !(p.belege || []).length, frei = f => !p[f] || (erster && !!v[f]);
  if (e.lieferant && frei("dienstleister")) out.dienstleister = e.lieferant;
  if (art === "ausgabe" && e.datum && frei("datum")) {
    out.datum = e.datum;
    const jahr = nkBelegZieljahr(e, objektJahr);
    if (jahr && erster && String(jahr) !== String(p.zurechnungsjahr || "")) out.zurechnungsjahr = jahr;
  }
  if (e.betrag != null && e.betrag !== "" && isFinite(+e.betrag) && p.typ !== "heizung" && (!(+p.betrag) || p.betragAusBeleg || p.vorjahr)) out.betrag = nkBelegSumme((p.belege || []).concat({ betrag: e.betrag }));
  return out;
}
function nkBelegSumme(belege) { return Math.round((belege || []).reduce((s, b) => s + (+b.betrag || 0), 0) * 100) / 100; }
function nkBelegZieljahr(erkannt, fallbackJahr) {
  const e = erkannt || {};
  const bis = String(e.zeitraumBis || "").match(/^(\d{4})/);
  if (bis) return bis[1];
  return nkAusgabeJahrVorschlag(e.datum, fallbackJahr);
}

/* US-104: prozentuale Veränderung neu ggü. alt (Vorjahr), auf eine Nachkommastelle gerundet.
   Liefert null, wenn alt nicht endlich oder 0 ist (kein sinnvoller Bezug). Reine Funktion (Tests). */
function nkProzentDelta(neu, alt) {
  const a = +alt, n = +neu;
  if (!isFinite(a) || a === 0 || !isFinite(n)) return null;
  return Math.round(((n - a) / a) * 1000) / 10;
}

/* Speicher: vorgeschlagener Dateiname für ein Objekt-Snapshot. Basisname ist objekt.name||addr,
   bereinigt um Sonderzeichen (·, /, …) und ein evtl. bereits enthaltenes Jahr – so wird beim
   wiederholten Speichern KEIN zweites Jahr angehängt. Genau ein Jahr (aus von/bis) wird ergänzt.
   Gegenstück zu nkNameAusDateiname (Round-Trip stabil). Reine Funktion (Tests). */
function nkObjektDateiname(d) {
  const jahr = nkObjektJahr(d);
  let name = String((d && d.objekt && (d.objekt.name || d.objekt.addr)) || "Objekt");
  name = name.replace(/[^\wäöüÄÖÜß.\- ]/g, "_"); /* Sonderzeichen -> _ (dateinamensicher) */
  name = name.replace(/[\s_·-]+\d{4}\s*$/, "").trim(); /* schon enthaltenes Jahr entfernen */
  if (!name) name = "Objekt";
  return "NeKoFix-" + name + (jahr ? "-" + jahr : "") + ".json";
}

/* US-59: zum aktiven Objekt das Vorjahr finden — gleiche (normalisierte) Adresse und Jahr = aktiv-1.
   `objekte` ist die Liste der Snapshots, `aktivIdx` der Index des aktiven. Liefert das passende
   Snapshot oder null. Reine Funktion (für den Vorjahres-Toggle). */
function nkFindVorjahr(objekte, aktivIdx) {
  const liste = objekte || [];
  const akt = liste[aktivIdx];
  if (!akt) return null;
  const jahr = +nkObjektJahr(akt);
  if (!jahr) return null;
  const addr = nkNormName((akt.objekt && (akt.objekt.addr || akt.objekt.name)) || "");
  if (!addr) return null;
  for (let i = 0; i < liste.length; i++) {
    if (i === aktivIdx) continue;
    const d = liste[i];
    const a2 = nkNormName((d && d.objekt && (d.objekt.addr || d.objekt.name)) || "");
    if (a2 === addr && +nkObjektJahr(d) === jahr - 1) return d;
  }
  return null;
}

/* US-59: Kostenbeträge eines (Vorjahr-)Snapshots je normalisierter Bezeichnung summiert.
   Map { normBez: betrag }. Mehrere Positionen gleicher Bezeichnung werden addiert. Reine Funktion. */
function nkVorjahrKostenMap(snap) {
  const map = {};
  const ks = (snap && snap.kosten) || [];
  for (const k of ks) {
    const key = nkNormName(k && k.bez);
    if (!key) continue;
    map[key] = (map[key] || 0) + (+(k && k.betrag) || 0);
  }
  return map;
}

/* US-59: Einheit im Vorjahr-Snapshot über den (normalisierten) Namen finden. null, wenn nichts passt. */
function nkVorjahrEinheit(snap, name) {
  const key = nkNormName(name);
  if (!key) return null;
  return ((snap && snap.einheiten) || []).find(e => nkNormName(e && e.name) === key) || null;
}

/* US-59: Vorjahres-NK-Vorauszahlung (vmonat) für eine Einheit/Mieter. Match: Einheit über Namen,
   darin das Mietverhältnis über den Mieternamen (sonst das erste). null, wenn nichts passt. */
function nkVorjahrVmonat(snap, einheitName, mieterName) {
  const e = nkVorjahrEinheit(snap, einheitName);
  if (!e || !e.mv || !e.mv.length) return null;
  const mk = nkNormName(mieterName);
  const m = (mk && e.mv.find(x => nkNormName(x && x.mieter) === mk)) || e.mv[0];
  return (m && m.vmonat != null) ? nkVorausStand(m, ((snap || {}).objekt || {}).bis) : null;
}
/* US-201: dasselbe Mietverhältnis in einem anderen Jahr, nur bei gleicher Einheit und gleichem Mieter. */
function nkMvInJahr(snap, einheitName, mieterName) {
  const e = nkVorjahrEinheit(snap, einheitName), k = nkNormName(mieterName);
  return (e && k && (e.mv || []).find(x => nkNormName(x && x.mieter) === k)) || null;
}

/* US-59: Mietverhältnis im Vorjahr über Einheit-Name und Position (Index). null, wenn nichts passt.
   Zuerst über den Mieternamen (US-165: nach einem Auszug verschieben sich die Positionen), sonst über die
   Position, weil der Name im Vorjahr anders geschrieben sein kann. */
function nkVorjahrMv(snap, einheitName, mvIndex, mieter) {
  const e = nkVorjahrEinheit(snap, einheitName);
  if (!e || !e.mv) return null;
  const mk = nkNormName(mieter);
  return (mk && e.mv.find(x => nkNormName(x && x.mieter) === mk)) || e.mv[mvIndex] || null;
}

/* US-59: Heizblock (Kostenposition mit typ='heizung') im Vorjahr über die normalisierte Bezeichnung
   finden. null, wenn nichts passt. */
function nkVorjahrHeizblock(snap, bez) {
  const key = nkNormName(bez);
  if (!key) return null;
  return ((snap && snap.kosten) || []).find(k => k && k.typ === "heizung" && nkNormName(k.bez) === key) || null;
}

/* US-85: Vorzeichen-Vorsortierung einer Buchung fürs Review. Positiv = Zahlungseingang
   (meist Miete), negativ = Kosten; offensichtlich interne Umbuchungen (Termingeld/Geldanlage)
   werden als "ignorieren" vorgeschlagen. Default, in US-86 überschreibbar. Reine Funktion. */
function nkVorsortierung(b) {
  const bt = String((b && b.buchungstext) || "").toLowerCase();
  const betrag = (b && +b.betrag) || 0;
  if (betrag > 0 && /termingeld|umbuchung|geldanlage|sparen/.test(bt)) return "ignorieren";
  if (betrag > 0) return "eingang";
  if (betrag < 0) return "kosten";
  return "ignorieren";
}

/* US-85: deutsches Datum "TT.MM.JJJJ" -> ISO "JJJJ-MM-TT"; "" bei ungültiger Eingabe. */
function nkParseDatumDE(s) {
  const m = String(s == null ? "" : s).trim().match(/^(\d{1,2})\.(\d{1,2})\.(\d{4})$/);
  if (!m) return "";
  return m[3] + "-" + m[2].padStart(2, "0") + "-" + m[1].padStart(2, "0");
}

/* US-188: Datum einer Kontoauszug-Zeile. Neben TT.MM.JJJJ auch TT.MM.JJ (Sparkassen; Excel kürzt beim Speichern so) und JJJJ-MM-TT.
   Schreibweisen mit Schrägstrich bleiben unlesbar, weil Tag und Monat dort vertauscht sein können. "" = kein gültiges Kalenderdatum. */
function nkParseDatumCsv(s) {
  const t = String(s == null ? "" : s).trim(), kurz = t.match(/^(\d{1,2})\.(\d{1,2})\.(\d{2})$/);
  const iso = /^\d{4}-\d{2}-\d{2}$/.test(t) ? t : nkParseDatumDE(kurz ? kurz[1] + "." + kurz[2] + ".20" + kurz[3] : t);
  const d = iso ? new Date(iso + "T00:00:00Z") : null;
  return d && !isNaN(d) && d.toISOString().slice(0, 10) === iso ? iso : "";
}
/* US-188: Bytes einer CSV-Datei in Text wandeln: UTF-8, UTF-16 (Excel „Unicode"), Windows-1252 oder Mac (Excel auf dem Mac).
   Einzelne zerschnittene Zeichen in einer UTF-8-Datei (Banken kürzen Texte nach Bytes) machen nicht alle Umlaute unleserlich. */
function nkCsvText(bytes) {
  const b = bytes instanceof Uint8Array ? bytes : new Uint8Array(bytes), lies = z => new TextDecoder(z).decode(b);
  if (b[0] === 0xff && b[1] === 0xfe) return lies("utf-16le");
  if (b[0] === 0xfe && b[1] === 0xff) return lies("utf-16be");
  const utf = lies("utf-8"), kaputt = (utf.match(/\uFFFD/g) || []).length;
  if (!kaputt || (utf.match(/[äöüÄÖÜß]/g) || []).length > kaputt) return utf;
  const zahl = l => b.reduce((n, x) => n + (l.includes(x) ? 1 : 0), 0);
  return lies(zahl([0x8a, 0x9a, 0x9f, 0x85, 0x86, 0xa7]) > zahl([0xe4, 0xf6, 0xfc, 0xc4, 0xd6, 0xdc, 0xdf]) ? "macintosh" : "windows-1252");
}

/* US-85: VR-/Volksbank-Umsatz-CSV parsen. Erkennt die Kopfzeile (überspringt eine optionale
   Titelzeile davor), liest Spalten per Namen (robust gegen Reihenfolge/Zusatzspalten),
   parst deutsche Beträge/Daten. Trennzeichen ';', kein Quoting im Zielformat. UTF-8-Eingabe.
   Rückgabe: { konto:{iban,bic,bez}, buchungen:[{datum, buchungstag, name, iban, bic,
   buchungstext, zweck, betrag:Number, waehrung}], fehler:String|null }. Reine Funktion. */
/* US-171: eine CSV-Zeile zerlegen. Anführungszeichen gelten nur, wenn sie ein ganzes Feld umschließen. */
function nkCsvZellen(zeile) {
  const out = []; let r = String(zeile);
  for (;;) {
    const q = r.match(/^\s*"((?:[^"]|"")*)"\s*(;|$)/);
    if (q) { out.push(q[1].replace(/""/g, '"')); if (!q[2]) return out; r = r.slice(q[0].length); continue; }
    const i = r.indexOf(";"); if (i < 0) { out.push(r); return out; }
    out.push(r.slice(0, i)); r = r.slice(i + 1);
  }
}
function nkParseUmsatzCsv(text) {
  const res = { konto: { iban: "", bic: "", bez: "" }, buchungen: [], fehler: null, unlesbar: [] };
  const raw = String(text == null ? "" : text).replace(/^\uFEFF/, "");
  const lines = raw.split(/\r\n|\r|\n/);
  let hi = -1;
  for (let i = 0; i < lines.length; i++) {
    if (/(^|;)\s*"?Bezeichnung Auftragskonto"?\s*(;|$)/i.test(lines[i]) ||
        (/Buchungstag/i.test(lines[i]) && /Betrag/i.test(lines[i]))) { hi = i; break; }
  }
  if (hi < 0) { res.fehler = "Keine Kopfzeile gefunden (erwartet Spalte 'Bezeichnung Auftragskonto')."; return res; }
  const header = nkCsvZellen(lines[hi]).map(h => h.trim());
  const low = header.map(h => h.toLowerCase());
  /* Spalten per Name (Alias-tolerant). Banken benennen Spalten leicht unterschiedlich. */
  const colAny = names => { for (let k = 0; k < names.length; k++) { const i = low.indexOf(names[k].toLowerCase()); if (i >= 0) return i; } return -1; };
  const idx = {
    bez:   colAny(["Bezeichnung Auftragskonto"]),
    kiban: colAny(["IBAN Auftragskonto", "Auftragskonto"]),
    kbic:  colAny(["BIC Auftragskonto"]),
    tag:   colAny(["Buchungstag", "Buchungsdatum"]),
    valuta: colAny(["Valutadatum", "Wertstellung", "Valuta"]),
    name:  colAny(["Name Zahlungsbeteiligter", "Beguenstigter/Zahlungspflichtiger", "Begünstigter/Zahlungspflichtiger", "Zahlungsempfaenger", "Zahlungsempfänger", "Empfaenger/Zahlungspflichtiger", "Name"]),
    iban:  colAny(["IBAN Zahlungsbeteiligter", "Kontonummer/IBAN"]),
    bic:   colAny(["BIC (SWIFT-Code) Zahlungsbeteiligter", "BIC Zahlungsbeteiligter", "BIC (SWIFT-Code)"]),
    btext: colAny(["Buchungstext"]),
    zweck: colAny(["Verwendungszweck", "Verwendungszwecke"]),
    betrag: colAny(["Betrag", "Betrag (EUR)", "Umsatz", "Umsatz in EUR"]),
    waehrung: colAny(["Waehrung", "Währung"]),
    sh:    colAny(["Soll/Haben", "S/H"]),
  };
  /* Positions-Fallback für das feste VR-/Volksbank-Layout (18 Spalten), falls eine Spalte per
     Name nicht erkannt wurde (z. B. abweichende Überschrift). Nur bei erkanntem VR-Export. */
  if (low.some(h => /(bezeichnung|iban) auftragskonto/.test(h)) && header.length >= 12) {
    const fb = { bez: 0, kiban: 1, kbic: 2, tag: 4, valuta: 5, name: 6, iban: 7, bic: 8, btext: 9, zweck: 10, betrag: 11, waehrung: 12 };
    Object.keys(fb).forEach(k => { if (idx[k] < 0) idx[k] = fb[k]; });
  }
  if ((idx.tag < 0 && idx.valuta < 0) || idx.betrag < 0) { res.fehler = "Pflichtspalten fehlen (Buchungstag/Betrag)."; return res; }
  res.header = header;         /* US-108: Original-Spaltenüberschriften (für das exakte Prüfprotokoll) */
  res.betragIdx = idx.betrag;  /* Position der Betrags-Spalte im Original (für die Kontrollsummen-Formel) */
  const get = (cells, i) => (i >= 0 && i < cells.length) ? String(cells[i]).trim() : "";
  for (let i = hi + 1; i < lines.length; i++) {
    if (lines[i] == null || lines[i].trim() === "") continue;
    const cells = nkCsvZellen(lines[i]);
    const tagStr = get(cells, idx.tag) || get(cells, idx.valuta); /* Datum: Buchungstag, sonst Valutadatum */
    const datum = nkParseDatumCsv(tagStr);
    /* US-188: Soll/Haben als eigene Spalte oder hinter dem Betrag ("12,34 S") */
    const roh = get(cells, idx.betrag), kz = (roh.match(/\d\s*([SH])$/i) || [])[1] || get(cells, idx.sh).slice(0, 1), betragStr = roh.replace(/(\d)\s*[SH]$/i, "$1");
    if (!datum && betragStr === "") continue; /* Leer-/Restzeile überspringen */
    const unlesbar = !datum || !/\d/.test(betragStr) || /[a-z]/i.test(betragStr.replace(/EUR/i, ""));
    if (unlesbar) { /* Zeilennummer melden statt still 0 € zu buchen */
      if (!res.unlesbar.length) res.beispiel = { zeile: i + 1, datum: tagStr, betrag: roh, datumOk: !!datum };
      res.unlesbar.push(i + 1);
    }
    const wert = nkParseBetrag(betragStr);
    res.buchungen.push({
      datum: datum,
      buchungstag: tagStr,
      name: get(cells, idx.name),
      iban: get(cells, idx.iban),
      bic: get(cells, idx.bic),
      buchungstext: get(cells, idx.btext),
      zweck: get(cells, idx.zweck),
      betrag: /^s$/i.test(kz) ? -Math.abs(wert) : wert,
      ...(unlesbar ? { unlesbar: true } : {}), /* US-188: wird angezeigt, aber nicht übernommen */
      waehrung: get(cells, idx.waehrung) || "EUR",
      roh: cells, /* US-108: Original-Zellen der Zeile (exakte Kopie fürs Prüfprotokoll) */
    });
    if (!res.konto.iban) { res.konto = { iban: get(cells, idx.kiban), bic: get(cells, idx.kbic), bez: get(cells, idx.bez) }; }
  }
  return res;
}

/* US-193: Ist eine Datei aus dem Eingang ein Kontoauszug? res = Ergebnis von nkParseUmsatzCsv. null = nein, sonst Eckdaten für die
   Prüfliste. ausserhalb: keine Buchung liegt im geöffneten Abrechnungszeitraum. Reine Funktion. */
function nkKontoauszugInfo(res, objekt) {
  if (!res || res.fehler) return null;
  const o = objekt || {}, bs = res.buchungen || [], tage = bs.map(b => b.datum).filter(Boolean).sort();
  return { anzahl: bs.length, von: tage[0] || "", bis: tage[tage.length - 1] || "", bekannt: nkSchonUebernommen(bs, o.importGesehen).filter(Boolean).length,
    ausserhalb: !!(tage.length && o.von && o.bis && !tage.some(t => t >= o.von && t <= o.bis)) };
}
/* US-193: Für welche abgelaufenen Monate fehlt der Kontoauszug? jahrgaenge = alle Jahrgänge eines Objekts, aktiv = der geöffnete.
   Gezählt wird ab dem ersten je eingelesenen Monat, ohne Import also nie. objekt.auszuege = [{von,bis,am}] je Import: ein Monat ist erst
   vollständig, wenn der Auszug nach seinem Ende geladen wurde. Ältere Importe ohne diesen Nachweis gelten über ihre Buchungstage, ihr
   letzter Monat nur, wenn die letzte Buchung am 25. oder später liegt. objekt.auszugBis = bis hierhin von Hand abgehakt.
   Ein Monat gehört zum Jahrgang, in dem er liegt; Monate ohne Jahrgang zum neuesten. Rückgabe ["JJJJ-MM"]. Reine Funktion. */
function nkAuszugFehlt(jahrgaenge, aktiv, heute) {
  const J = (jahrgaenge || []).filter(d => d && d.objekt), O = (aktiv && aktiv.objekt) || {}, alle = f => J.reduce((l, d) => l.concat(d.objekt[f] || []), []);
  const A = alle("auszuege").filter(a => a.von && a.bis), bisHand = alle("auszugBis").sort().pop() || "";
  const tage = alle("importGesehen").map(f => nkParseDatumDE(nkFpLang(f).split("|")[0])).concat(alle("umsaetze").map(u => u.datum), alle("gebucht").map(g => g.datum)).filter(Boolean).sort();
  if (!A.length && !tage.length) return [];
  const letzter = tage[tage.length - 1] || "", monate = new Set(tage.map(t => t.slice(0, 7)));
  const fertig = k => { const l = A.filter(a => a.von <= k + "-31" && a.bis >= k + "-01");
    return l.length ? l.some(a => a.am > k + "-31") : monate.has(k) && (letzter.slice(0, 7) !== k || letzter.slice(8) >= "25"); };
  const liegt = (o, k) => String(o.von || "").slice(0, 7) <= k && String(o.bis || "").slice(0, 7) >= k;
  const neuester = !J.some(d => String(d.objekt.bis || "") > String(O.bis || "")), out = [];
  let [j, m] = A.map(a => a.von).concat(tage).sort()[0].split("-").map(Number);
  for (let n = 0; n < 600; n++) {
    const k = j + "-" + String(m).padStart(2, "0"); if (k >= String(heute).slice(0, 7)) break;
    const hier = liegt(O, k) ? aktiv.abrechnungStatus !== "abgeschlossen" : neuester && k > String(O.bis || "").slice(0, 7) && !J.some(d => liegt(d.objekt, k));
    if (hier && k > bisHand && !fertig(k)) out.push(k);
    if (++m > 12) { m = 1; j++; }
  }
  return out;
}
/* US-193: Monate lesbar zusammenfassen: "Okt – Dez 2026", "Mai 2026, Jul 2026". Reine Funktion. */
function nkMonateText(monate) {
  const nr = k => +k.slice(0, 4) * 12 + +k.slice(5), R = [];
  (monate || []).forEach(k => { const l = R[R.length - 1]; if (l && nr(k) === nr(l[1]) + 1) l[1] = k; else R.push([k, k]); });
  return R.map(l => l[0] === l[1] ? nkZeitraumMonate(l[0] + "-01", l[0] + "-28").split(" – ").pop() : nkZeitraumMonate(l[0] + "-01", l[1] + "-28")).join(", ");
}

/* US-86: IBAN normalisieren (ohne Leerzeichen, Großschreibung) – Matching-Schlüssel. */
function nkNormIban(s) { return String(s == null ? "" : s).replace(/\s+/g, "").toUpperCase(); }
/* US-86: Bevorzugter Regel-Schlüssel für eine Buchung: IBAN (stabil), sonst normalisierter Name.
   Rückgabe { schluessel, typ:'iban'|'name' }. Reine Funktion. */
function nkRegelSchluessel(tx) {
  const iban = nkNormIban(tx && tx.iban);
  if (iban) return { schluessel: iban, typ: "iban" };
  const name = nkNormName(tx && tx.name);
  if (name) return { schluessel: name, typ: "name" };
  const text = nkRegelText(tx); /* US-189: Kontoabschluss u. Ä. ohne Empfänger am Text erkennen */
  return text ? { schluessel: text, typ: "text" } : { schluessel: nkUmsatzFingerprint(tx), typ: "buchung" };
}
/* US-189: gleichbleibender Teil des Buchungstexts (ohne Zahlen und Monate): "Abschluss per 31.12.2025" -> "abschluss per". */
function nkRegelText(tx) {
  const kern = s => nkNormName(s).split(" ").filter(w => w && !/\d/.test(w) && !/^(jan|feb|maerz|mrz|apr|mai|jun|jul|aug|sep|sept|okt|nov|dez)(uar|ruar|il|i|ust|tember|ober|ember)?$/.test(w)).join(" ");
  return kern(tx && tx.zweck) || kern(tx && tx.buchungstext);
}
/* US-86: Buchung gegen gelernte Regeln matchen. IBAN zuerst, dann normalisierter Name.
   Regel = { schluessel, typ, ziel }. Rückgabe: ziel oder null. Reine Funktion. */
function nkMatchRegel(tx, regeln) {
  if (!Array.isArray(regeln) || !regeln.length) return null;
  if (regeln.some(x => x.typ === "buchung")) { /* US-189: Ziel nur für diese eine Buchung geht vor */
    const fp = nkUmsatzFingerprint(tx), r = regeln.find(x => x.typ === "buchung" && x.schluessel === fp); if (r) return r.ziel; }
  const iban = nkNormIban(tx && tx.iban);
  if (iban) { const r = regeln.find(x => x.typ === "iban" && x.schluessel === iban); if (r) return r.ziel; }
  const name = nkNormName(tx && tx.name);
  if (name) { const r = regeln.find(x => x.typ === "name" && x.schluessel === name); if (r) return r.ziel; }
  if (!iban && !name && regeln.some(x => x.typ === "text")) { const t = nkRegelText(tx), r = t && regeln.find(x => x.typ === "text" && x.schluessel === t); if (r) return r.ziel; }
  return null;
}
/* US-86: Regel für die Buchung setzen/ersetzen (gleicher Schlüssel überschreibt). ziel=null
   entfernt die Regel. Gibt eine NEUE Regelliste zurück (keine Mutation). Reine Funktion. */
/* US-197: Ziele, die weder Kosten noch Ausgabe des Objekts sind und deshalb nicht in die Liste „Steuer & Belege“ kommen. Reine Funktion. */
function nkZielPrivat(ziel) { return !!ziel && (ziel.art === "privat" || ziel.art === "ausschuettung"); }
function nkRegelUpsert(regeln, tx, ziel, einzeln) {
  const k = einzeln ? { schluessel: nkUmsatzFingerprint(tx), typ: "buchung" } : nkRegelSchluessel(tx);
  const list = (Array.isArray(regeln) ? regeln : []).filter(r => !(r.typ === k.typ && r.schluessel === k.schluessel));
  if (ziel) list.push({ schluessel: k.schluessel, typ: k.typ, ziel: ziel });
  return list;
}
/* US-189: Ziele vorschlagen. ---------------------------------------------------------------- */
/* Mieter zu einer Buchung: voller Name im Absender, sonst Nachname in Absender oder Zweck zusammen mit "Miete" o. Ä.
   oder dem genauen Sollbetrag. Mehrere Treffer: Mietzeit, dann Sollbetrag entscheiden, sonst kein Vorschlag. */
function nkMieterVorschlag(b, einheiten) {
  const stop = /^(familie|fam|herr|herrn|frau|eheleute|und|dr|prof|gmbh|ag|kg|ug|gbr|ohg|co|mieter|neuer|leerstand|\d+)$/;
  const tok = s => nkNormName(s).split(" ").filter(w => w.length >= 2 && !stop.test(w));
  const bank = new Set(tok(b.name)), zweck = new Set(tok(b.zweck)), monat = String(b.datum || "").slice(0, 7);
  const miete = /\b(\w*miete|nebenkosten|stellplatz|garage)\b/.test(nkNormName(b.zweck)), T = [];
  (einheiten || []).forEach(e => (e.mv || []).forEach(m => {
    const t = tok(m.mieter); if (!t.length || !t.some(w => w.length >= 3)) return;
    const nach = String(m.mieter).includes(",") ? tok(String(m.mieter).split(",")[0]).pop() : t[t.length - 1];
    const soll = !!monat && Math.abs(nkSollAm(m, monat) - b.betrag) < 0.005;
    const stark = t.every(w => bank.has(w)) || (bank.size >= 2 && [...bank].every(w => t.includes(w)));
    if (!stark && !(nach && nach.length >= 3 && (bank.has(nach) || zweck.has(nach)) && (miete || soll))) return;
    T.push({ e, m, stark, soll, zeit: (!m.von || m.von.slice(0, 7) <= monat) && (m.laeuft || !m.bis || m.bis.slice(0, 7) >= monat) });
  }));
  let l = T.some(x => x.stark) ? T.filter(x => x.stark) : T;
  for (const k of ["zeit", "soll"]) if (l.length > 1 && l.some(x => x[k])) l = l.filter(x => x[k]);
  return l.length === 1 ? l[0] : null;
}
const NK_KOSTEN_WOERTER = [
  ["Grundsteuer", /grundsteuer/],
  ["Müllbeseitigung", /\bmuell|\babfall|restmuell|biotonne/],
  ["Wasser / Abwasser", /\bwasser\b|abwasser|frischwasser|trinkwasser|niederschlagswasser|regenwasser|wasser(werk|versorg|gebuehr|abschlag|verband)|entwaesser|kanalgebuehr/],
  ["Gebäudeversicherung", /gebaeude\w*versicher|gebaeude\w* (haftpflicht|\w*versicher)|grundbesitzer ?haftpflicht/],
  ["Schornsteinreinigung", /schornstein|kaminkehrer|\bkehrung|\bkehr und/],
  ["Gebäudereinigung", /treppenhausreinigung|treppenreinigung|gebaeudereinigung|hausreinigung|unterhaltsreinigung|reinigungsdienst/],
  ["Gartenpflege", /gartenpflege|gartenarbeit|gruenpflege|rasenpflege/],
  ["Hauswart", /hausmeister|hauswart/],
  ["Beleuchtung / Allgemeinstrom", /allgemeinstrom|hausstrom|beleuchtung/],
  ["Aufzug", /aufzug|fahrstuhl/],
  ["Ungezieferbekämpfung", /ungeziefer|schaedlingsbek/],
  ["Straßenreinigung", /strassenreinigung|winterdienst/],
  ["", /heizung|heizkosten|heizoel|fernwaerme|messdienst|\bgas\b|erdgas|gasversorg|gasabschlag|\btechem\b|\bista\b|\bbrunata\b|\bminol\b/], /* nur, wenn es die Kostenart schon gibt */
];
/* Kostenart oder Sonstige Ausgabe aus den Wörtern der Buchung; bei Widerspruch oder Mehrdeutigkeit kein Vorschlag. */
function nkTextVorschlag(b, kosten, objekt) {
  const eigen = new Set(nkNormName(((objekt || {}).addr || "") + " " + ((objekt || {}).name || "")).split(" "));
  const T = s => nkNormName(s).split(" ").filter(w => !eigen.has(w)).join(" ");
  const zweck = T(b.zweck), name = T(b.name), alles = [T(b.buchungstext), name, zweck].join(" ").trim();
  if (b.betrag > 0 && !/gutschrift|erstattung|guthaben|rueckzahlung/.test(zweck)) return null;
  const aus = grund => ({ ziel: { art: "ausgabe" }, grund });
  if (/\babschluss per\b|^abschluss\b|kontoabschluss|rechnungsabschluss|kontofuehrung|kontogebuehr|entgelt auslagen|mietkautionskont/.test(alles)) return b.betrag < 0 ? aus("Bankgebühr, nicht umlagefähig") : null;
  if (/ausschuettung|gewinnentnahme|privatentnahme/.test(alles)) return b.betrag < 0 ? { ziel: { art: "ausschuettung" }, grund: "Ausschüttung an Eigentümer, keine Ausgabe des Objekts" } : null;
  if (/darlehen|kreditrate|tilgung|hypothek/.test(alles)) return b.betrag < 0 ? { ziel: { art: "ignorieren" }, grund: "Darlehen: nicht abrechnen, bleibt für die Steuer in der Liste" } : null;
  if (/hausverwaltung|verwaltergebuehr|verwalterverguetung|steuerberat|rechtsanwalt|\bnotar\b|haus und grund/.test(alles)) return aus("Verwaltungskosten, nicht umlagefähig");
  const wartung = /wartung|pruefung/.test(alles);
  if (/reparatur|instandsetz|instandhalt|sanierung|modernisierung|sturmschaden|dachdecker|\beinbau\b|erneuerung|neue heizung/.test(alles) || (/waermepumpe/.test(alles) && !/strom/.test(alles))) return wartung ? null : aus("Reparatur oder Anschaffung, nicht umlagefähig");
  const kat = t => NK_KOSTEN_WOERTER.filter(k => k[1].test(t)), K = (kosten || []).map(k => String(k.bez || "").trim()).filter(Boolean);
  let l = kat(zweck); if (!l.length) l = kat(name.replace(/\bheizung\w*/g, "")); /* „Heizungsbau“ allein sagt nichts über die Rechnung */ if (l.length !== 1) return null;
  let da = K.filter(x => { const y = kat(nkNormName(x)); return y.length === 1 && y[0] === l[0] || (l[0][0] && x === l[0][0]); });
  if (!l[0][0]) da = K.filter(x => l[0][1].test(nkNormName(x)));
  if (da.length > 1) da = da.filter(x => (" " + zweck + " " + name + " ").includes(" " + nkNormName(x) + " "));
  if (da.length === 1) return { ziel: { art: "kosten", bez: da[0] }, grund: "Text passt zur Kostenart „" + da[0] + "“" };
  return !l[0][0] || K.some(x => kat(nkNormName(x)).includes(l[0])) ? null : { ziel: { art: "kosten", bez: l[0][0] }, grund: "Text passt zu „" + l[0][0] + "“ (Kostenart wird neu angelegt)" };
}
/* Vorschläge für alle Buchungen ohne Regel. ctx: {einheiten, kosten, objekt, gesehen, belege:[{art,bez}|null je Buchung],
   andere: Regeln anderer Jahrgänge, abgelehnt:Set("typ|schluessel")}. Einheitliche Empfänger bekommen eine gemeinsame
   Regel, gemischte (Einbau und Wartung derselben Firma) je Buchung eine. Rückgabe: Regeln mit `grund`. Reine Funktion. */
function nkZielVorschlaege(buchungen, regeln, ctx) {
  const c = ctx || {}, nein = c.abgelehnt || new Set(), bekannt = nkSchonUebernommen(buchungen, c.gesehen), G = new Map(), out = [];
  const andere = (c.andere || []).filter(r => r.typ !== "buchung" && r.ziel && ["kosten", "ausgabe", "ignorieren", "ausschuettung"].includes(r.ziel.art));
  const einer = (b, i) => {
    if (b.unlesbar || bekannt[i] || !b.betrag || nein.has("buchung|" + nkUmsatzFingerprint(b))) return null;
    const v = nkMieterVorschlag(b, c.einheiten), z = nkNormName(b.zweck);
    if (v && (b.betrag > 0 || nkIstRueckbuchung(b) || (v.stark && /kaution|guthaben/.test(z)))) {
      if (/kaution/.test(z) && !/miete\b/.test(z)) return { ziel: { art: "ignorieren" }, grund: "Kaution ist keine Miete" };
      return { ziel: { art: "mieter", einheitId: v.e.id, mvId: v.m.id }, grund: (v.stark ? "Name" : "Nachname") + " passt zu " + v.m.mieter };
    }
    const bel = (c.belege || [])[i];
    if (bel && b.betrag < 0) return { ziel: bel.art === "kosten" ? { art: "kosten", bez: bel.bez } : { art: "ausgabe" }, grund: "Passender Beleg bei „" + bel.bez + "“" };
    const a = b.betrag < 0 && nkMatchRegel(b, andere); if (a) return { ziel: a, grund: "Wie in einem anderen Jahr dieses Objekts" };
    return c.ohneText ? null : nkTextVorschlag(b, c.kosten, c.objekt); /* ohneText: Konto gehört zu mehreren Objekten, „Grundsteuer“ kann das andere Haus meinen */
  };
  (buchungen || []).forEach((b, i) => {
    if (nkMatchRegel(b, regeln)) return;
    const k = nkRegelSchluessel(b), s = k.typ + "|" + k.schluessel; if (nein.has(s)) return;
    if (!G.has(s)) G.set(s, []); G.get(s).push({ b, v: einer(b, i), bekannt: bekannt[i] });
  });
  G.forEach(l => {
    const n = new Map(); l.forEach(x => { if (x.v) { const s = JSON.stringify(x.v.ziel); n.set(s, (n.get(s) || 0) + 1); } });
    if (!n.size) return;
    const top = [...n].sort((x, y) => y[1] - x[1])[0][0], muster = l.find(x => x.v && JSON.stringify(x.v.ziel) === top);
    /* Beim Mieter gelten auch Zahlungen ohne erkennbaren Zweck; bei Firmen bleibt Unklares offen. */
    const alle = !l.some(x => x.bekannt) && (muster.v.ziel.art === "mieter" ? true : n.size === 1 && l.every(x => x.v));
    if (alle) out.push(Object.assign(nkRegelSchluessel(muster.b), { ziel: muster.v.ziel, grund: muster.v.grund }));
    l.forEach(x => { if (x.v && !(alle && JSON.stringify(x.v.ziel) === top)) out.push({ schluessel: nkUmsatzFingerprint(x.b), typ: "buchung", ziel: x.v.ziel, grund: x.v.grund }); });
  });
  return out;
}
/* Ralf-Feedback 2026-07-30: korrigiert der Nutzer nach dem Import den Dienstleister-Namen einer
   per CSV angelegten "Sonstigen Ausgabe" (US-130), merkt sich die zugehörige Regel diesen Namen –
   der NÄCHSTE Import derselben IBAN/desselben Namens (z. B. die zweite Teilzahlung) übernimmt dann
   die korrigierte Schreibweise statt erneut den rohen Bankdaten-Namen (nkImportPlan bevorzugt
   ziel.dienstleister, falls vorhanden). Ändert nur Regeln vom Typ "ausgabe", keine Mutation der
   übergebenen Liste. Reine Funktion. */
function nkRegelSetDienstleister(regeln, schluessel, typ, dienstleister) {
  return (Array.isArray(regeln) ? regeln : []).map(r => {
    if (r.typ === typ && r.schluessel === schluessel && r.ziel && r.ziel.art === "ausgabe") {
      return Object.assign({}, r, { ziel: Object.assign({}, r.ziel, { dienstleister: dienstleister }) });
    }
    return r;
  });
}
/* US-86: stabiler Fingerabdruck einer Buchung (für Dedupe beim Re-Import, US-87/88).
   Buchungstag + Betrag + IBAN + normalisierter Verwendungszweck. Reine Funktion. */
/* US-188: vor US-188 mit kurzem Jahr gemerkte Fingerabdrücke ("02.05.25|…") auf die heutige Form bringen, sonst zählte
   dieselbe Buchung beim erneuten Einlesen doppelt. */
function nkFpLang(fp) { return String(fp || "").replace(/^(\d{2}\.\d{2}\.)(\d{2})\|/, "$120$2|"); }
function nkUmsatzFingerprint(tx) {
  tx = tx || {};
  /* US-152: Datum vereinheitlicht (TT.MM.JJJJ), damit "15.02.25" und "15.02.2025" dieselbe Buchung sind. */
  const d = String(tx.datum || "").match(/^(\d{4})-(\d{2})-(\d{2})$/);
  return [d ? d[3] + "." + d[2] + "." + d[1] : String(tx.buchungstag || ""), String(tx.betrag || 0), nkNormIban(tx.iban), nkNormName(tx.zweck)].join("|");
}

/* US-146: Passen Zahlungsbeteiligter und Lieferant zusammen? Gleich, enthalten oder gleiches erstes
   Wort (ab 4 Zeichen) – ein gemeinsamer Ortsname allein reicht bewusst nicht. */
function nkNamePasst(a, b) {
  const x = nkNormName(a), y = nkNormName(b);
  if (!x || !y) return false;
  if (x === y || (" " + x + " ").includes(" " + y + " ") || (" " + y + " ").includes(" " + x + " ")) return true;
  const wx = x.split(" ")[0], wy = y.split(" ")[0];
  return wx.length >= 4 && wx === wy;
}
/* US-146: Buchungen mit erfassten Belegen abgleichen. belege = [{betrag, lieferant, belegdatum, jahr}].
   Rückgabe je Buchung: null oder { beleg:<Index>, sicher:true|false }. Jeder Beleg wird höchstens
   einmal verwendet. Stufen: 1) Betrag + Name, Datum höchstens 62 Tage auseinander (nächstes zuerst);
   2) Jahresbeleg = Summe aller gleich hohen Abschläge desselben Namens im Jahr; 3) nur Betrag und
   Datum (14 Tage), wenn eindeutig – gilt als unsicher und muss geprüft werden. Reine Funktion. */
function nkBelegeZuUmsaetzen(buchungen, belege) {
  const B = buchungen || [], L = belege || [];
  const cent = v => Math.round((+v || 0) * 100);
  const tage = (a, b) => (a && b) ? Math.abs(Date.parse(a) - Date.parse(b)) / 86400000 : null;
  const out = B.map(() => null), benutzt = new Set();
  const paare = [];
  B.forEach((b, i) => L.forEach((l, j) => {
    if (!cent(l.betrag) || -cent(b.betrag) !== cent(l.betrag) || !nkNamePasst(b.name, l.lieferant)) return;
    const t = tage(b.datum, l.belegdatum);
    if (t !== null && t > 62) return;
    paare.push({ i, j, t: t === null ? 63 : t });
  }));
  paare.sort((p, q) => p.t - q.t || p.i - q.i || p.j - q.j).forEach(p => {
    if (out[p.i] || benutzt.has(p.j)) return;
    out[p.i] = { beleg: p.j, sicher: true }; benutzt.add(p.j);
  });
  L.forEach((l, j) => {
    if (benutzt.has(j) || cent(l.betrag) <= 0) return;
    const jahr = String(l.jahr || l.belegdatum || "").slice(0, 4);
    const gruppen = {};
    B.forEach((b, i) => {
      if (out[i] || cent(b.betrag) >= 0 || !nkNamePasst(b.name, l.lieferant)) return;
      if (jahr && String(b.datum || "").slice(0, 4) !== jahr) return;
      (gruppen[cent(b.betrag)] = gruppen[cent(b.betrag)] || []).push(i);
    });
    const treffer = Object.keys(gruppen).filter(c => gruppen[c].length > 1 && -c * gruppen[c].length === cent(l.betrag));
    if (treffer.length !== 1) return;
    gruppen[treffer[0]].forEach(i => { out[i] = { beleg: j, sicher: true }; }); benutzt.add(j);
  });
  const lose = [];
  B.forEach((b, i) => L.forEach((l, j) => {
    if (out[i] || benutzt.has(j) || !cent(l.betrag) || -cent(b.betrag) !== cent(l.betrag)) return;
    const t = tage(b.datum, l.belegdatum);
    if (t !== null && t <= 14) lose.push({ i, j });
  }));
  lose.forEach(p => {
    if (lose.filter(q => q.i === p.i).length === 1 && lose.filter(q => q.j === p.j).length === 1) out[p.i] = { beleg: p.j, sicher: false };
  });
  return out;
}
/* US-146: abgeheftete Belege eines Jahrgangs flach auflisten. Fehlt an einem einzelnen Beleg einer
   Sonstigen Ausgabe der Betrag (direkt abgelegt statt über den Eingang), gelten die Werte der Position. */
/* US-150: Ausgaben eines Kontoauszugs am Objekt merken (Grundlage der Jahresliste). Privat zugeordnete
   Empfänger werden nie aufgenommen und bei Bedarf entfernt, nicht zugeordnete nur gezählt. Erneutes
   Einlesen ergänzt nur Neues; zwei gleiche Buchungen am selben Tag bleiben zwei.
   Rückgabe {liste, neu, entfernt, offen}. Reine Funktion. */
function nkUmsatzKey(u) {
  return [u.datum || "", Math.round((+u.betrag || 0) * 100), nkNormIban(u.iban), nkNormName(u.name), nkNormName(u.zweck)].join("|");
}
/* nurListe (US-160, optional): Prüfung je Buchung, ob sie nur in der Liste steht und nicht in den Kosten dieses Jahrgangs. */
const nkIstRueckbuchung = b => /r(ü|ue|u)ck(last|buch|gabe|ruf)|retoure|storno|rlst/i.test(String((b && b.zweck) || ""));
/* ===== US-172: einziger Schreibweg für den Betrag einer Kostenart (bzw. aus Belegen auch einer Ausgabe) =====
   Wer einen Betrag setzt, nennt die Quelle; die Merker vorjahr, betragAusBeleg, sockel, doppeltOk und
   vorschlag.betrag werden nur hier gepflegt. Verändert ausschließlich die übergebene Position.
   opts.pruefen: true = blaue Ecke, false = Ecke entfernen, weggelassen = unverändert (bei "hand" immer entfernen)
   opts.sockel (nur "zahlung"): von Hand erfasster Teil; null = keiner, weggelassen = unverändert */
const NK_BETRAG_QUELLEN = ["hand", "zahlung", "beleg", "techem"];
const NK_BETRAG_MERKER = ["betrag", "vorjahr", "betragAusBeleg", "sockel", "doppeltOk"];
function nkBetragSetzen(pos, betrag, quelle, opts) {
  if (!NK_BETRAG_QUELLEN.includes(quelle)) throw new Error("Betrag ohne gültige Quelle: " + quelle);
  const o = opts || {};
  pos.betrag = +betrag || 0;
  if (pos.vorjahr) pos.vorjahr = false;
  if (quelle === "beleg") pos.betragAusBeleg = true; else delete pos.betragAusBeleg;
  if (quelle !== "zahlung" || o.sockel === null) { delete pos.sockel; delete pos.doppeltOk; }
  else if (o.sockel !== undefined) pos.sockel = o.sockel;
  if (quelle === "hand" || o.pruefen === false) nkVorschlagEntfernen(pos, "betrag");
  else if (o.pruefen) pos.vorschlag = Object.assign({}, pos.vorschlag, { betrag: true });
  return pos;
}
function nkVorschlagEntfernen(pos, feld) {
  if (!pos.vorschlag) return;
  delete pos.vorschlag[feld];
  if (!Object.keys(pos.vorschlag).length) delete pos.vorschlag;
}
/* Offenen Vorjahres- oder Importwert unverändert bestätigen. */
function nkBetragBestaetigen(pos) { if (pos.vorjahr) pos.vorjahr = false; else nkVorschlagEntfernen(pos, "betrag"); return pos; }
/* Aus einem Beleg gelesene Werte (nkBelegWerte) übernehmen; unbestätigte bekommen die blaue Ecke. */
function nkBelegWerteAnwenden(pos, werte, bestaetigt) {
  Object.keys(werte).forEach(f => {
    if (f === "betrag") { nkBetragSetzen(pos, werte.betrag, "beleg", { pruefen: bestaetigt ? undefined : true }); return; }
    pos[f] = werte[f];
    if (!bestaetigt) pos.vorschlag = Object.assign({}, pos.vorschlag, { [f]: true });
  });
  return pos;
}
/* US-172: geprüften Beleg in einen Datenstand eintragen – für den aktiven und jeden anderen Jahrgang gleich.
   e = { art, posId, neu (neue Position mit ID), werte (nkBelegWerte), bestaetigt, beleg, umsatzId, key, posSetzen } */
function nkBelegEintragen(d, e) {
  const feld = e.art === "kosten" ? "kosten" : "ausgaben", liste = d[feld] || (d[feld] = []);
  let pos = liste.find(p => p.id === e.posId);
  if (!pos) { if (!e.neu) return null; pos = JSON.parse(JSON.stringify(e.neu)); liste.push(pos); }
  nkBelegWerteAnwenden(pos, e.werte || {}, e.bestaetigt);
  (pos.belege || (pos.belege = [])).push(JSON.parse(JSON.stringify(e.beleg)));
  if (pos.betragAusBeleg) nkBetragSetzen(pos, nkBelegSumme(pos.belege), "beleg");
  pos.verfuegbar = "vorhanden";
  const u = e.umsatzId != null && ((d.objekt || {}).umsaetze || []).find(x => x.id === e.umsatzId);
  if (u) {
    if (e.neu || e.posSetzen) u.pos = { art: e.art, id: pos.id };
    delete u.ohneBeleg;
    if (!(u.belege || (u.belege = [])).includes(e.key)) u.belege.push(e.key);
  }
  return pos.id;
}
/* ===== US-171: Buchungsnachweis =====
   objekt.gebucht hält fest, welche Buchung in welchen Betrag eingeflossen ist:
   { fp, art:"kosten"|"mieter"|"ausgabe", id, monat?, bez?, betrag, datum, name, zweck, ohneBetrag? }.
   ohneBetrag = zugeordnet, aber nicht addiert (Betrag stammt aus der Techem-Abrechnung).
   k.sockel = von Hand erfasster Teil, zu dem Zahlungen bewusst addiert wurden.
   Ältere Objekte haben den Nachweis nicht; für Kosten wird er aus den gemerkten Umsätzen (US-150) abgeleitet. */
const nkCent = v => Math.round((+v || 0) * 100);
function nkGebucht(objekt, kosten) {
  const o = objekt || {};
  if (Array.isArray(o.gebucht)) return o.gebucht;
  return (o.umsaetze || []).filter(u => u.pos && u.pos.art === "kosten" && !u.nurListe).map(u => {
    const k = (kosten || []).find(x => x.id === u.pos.id);
    return k ? Object.assign({ fp: nkUmsatzFingerprint(u), art: "kosten", id: k.id, betrag: -u.betrag, datum: u.datum, name: u.name, zweck: u.zweck }, k.techem ? { ohneBetrag: true } : {}) : null;
  }).filter(Boolean);
}
function nkGebuchtSumme(gebucht, art, id, monat) {
  return (gebucht || []).filter(e => e.art === art && e.id === id && !e.ohneBetrag && (monat === undefined || e.monat === monat)).reduce((s, e) => s + nkCent(e.betrag), 0) / 100;
}
/* Schon übernommene Buchungen, deren Zuordnung seither geändert wurde. umbenannt = nur die Kostenart heißt anders. */
function nkUmbuchungen(buchungen, regeln, gesehen, gebucht, kosten) {
  const bekannt = nkSchonUebernommen(buchungen, gesehen), vorrat = new Map(), liste = [], umbenannt = [];
  (gebucht || []).forEach(e => { if (!vorrat.has(e.fp)) vorrat.set(e.fp, []); vorrat.get(e.fp).push(e); });
  const name = k => String(k.bez || "").trim();
  (buchungen || []).forEach((b, i) => {
    if (!bekannt[i]) return;
    const e = (vorrat.get(nkUmsatzFingerprint(b)) || []).shift(), z = nkMatchRegel(b, regeln);
    if (!e || !z) return;
    if (e.art === "kosten") {
      const k = (kosten || []).find(x => x.id === e.id); if (!k) return;
      if (z.art === "kosten") {
        if (z.bez === name(k)) return;
        const gibtEs = (kosten || []).some(x => name(x) === z.bez);
        if (!gibtEs && z.bez === e.bez) { umbenannt.push([z.bez, name(k)]); return; }
        if (!gibtEs && !e.bez) return; /* Altbestand: umbenannt oder umgehängt? Klärt die Rückfrage „erneut anlegen“. */
      }
    } else if (e.art === "mieter" ? (z.art === "mieter" && z.mvId === e.id) : z.art === e.art) return;
    liste.push({ i, b, eintrag: e, ziel: z });
  });
  return { liste, umbenannt };
}
/* Neue Buchungen, die einer schon übernommenen gleichen, deren Text oder Buchungstag die Bank geändert hat:
   gleicher Betrag, gleiches Gegenkonto, höchstens drei Tage Abstand, und die bekannte fehlt in diesem Auszug,
   obwohl er ihren Tag umfasst. */
function nkAehnlicheBuchungen(buchungen, gesehen) {
  const B = buchungen || [], iso = t => { const m = String(t).match(/^(\d{2})\.(\d{2})\.(\d{4})$/); return m ? m[3] + "-" + m[2] + "-" + m[1] : ""; };
  const tage = B.map(b => b.datum).filter(Boolean).sort(); if (!tage.length) return [];
  const anzahl = new Map(); B.forEach(b => { const f = nkUmsatzFingerprint(b); anzahl.set(f, (anzahl.get(f) || 0) + 1); });
  const rest = [];
  (gesehen || []).forEach(f => { const n = anzahl.get(f) || 0; if (n) { anzahl.set(f, n - 1); return; }
    const t = f.split("|"), d = iso(t[0]); if (d && d >= tage[0] && d <= tage[tage.length - 1]) rest.push({ fp: f, datum: d, betrag: nkCent(t[1]), iban: t[2] || "", zweck: t[3] || "" }); });
  const bekannt = nkSchonUebernommen(B, gesehen), out = [];
  B.forEach((b, i) => {
    if (bekannt[i] || !b.datum) return;
    const iban = nkNormIban(b.iban), j = rest.findIndex(r => r.betrag === nkCent(b.betrag) && (r.iban && iban ? r.iban === iban : (r.datum === b.datum || nkNamePasst(r.zweck, b.zweck))) && Math.abs(Date.parse(r.datum) - Date.parse(b.datum)) <= 3 * 86400000);
    if (j >= 0) out.push({ i, b, fpAlt: rest.splice(j, 1)[0].fp });
  });
  return out;
}
/* Sonstige Ausgabe, die dieselbe Zahlung bzw. Rechnung schon enthält (Betrag gleich, Name passt, höchstens 62 Tage). */
function nkAusgabeZwilling(ausgaben, x, ausser) {
  return (ausgaben || []).find(a => !(ausser && ausser.has(a.id)) && nkCent(a.betrag) && nkCent(a.betrag) === nkCent(x.betrag) &&
    [a.dienstleister, a.bez].some(n => nkNamePasst(n, x.name) || (x.zweck && nkNormName(n) === nkNormName(x.zweck) && nkNormName(n))) &&
    (!a.datum || !x.datum || Math.abs(Date.parse(a.datum) - Date.parse(x.datum)) <= 62 * 86400000)) || null;
}
/* Dieselbe Rechnung in einer anderen Datei (Scan und PDF, PDF und XRechnung): Betrag und Belegdatum gleich, Name widerspricht nicht. */
function nkBelegZwilling(kosten, ausgaben, x) {
  if (!x || !nkCent(x.betrag) || !x.datum) return null;
  for (const [art, l] of [["kosten", kosten], ["ausgabe", ausgaben]]) for (const p of l || []) for (const b of p.belege || [])
    if (nkCent(b.betrag) === nkCent(x.betrag) && b.belegdatum === x.datum && (!b.lieferant || !x.lieferant || nkNamePasst(b.lieferant, x.lieferant))) return { art, id: p.id, bez: p.bez || "", dateiname: b.dateiname || "" };
  return null;
}
/* Woraus setzt sich der Betrag einer Kostenart zusammen? */
function nkBetragHerkunft(k, objekt, kosten) {
  const alle = nkGebucht(objekt, kosten).filter(e => e.art === "kosten" && e.id === k.id), zahlungen = alle.filter(e => !e.ohneBetrag);
  const bank = nkGebuchtSumme(alle, "kosten", k.id), betrag = nkCent(k.betrag) / 100;
  const quelle = k.techem && (objekt || {}).techem ? "techem" : k.betragAusBeleg ? "beleg" : k.vorjahr ? "vorjahr" : zahlungen.length ? "bank" : "hand";
  return { quelle, betrag, zahlungen: alle, bank, rest: quelle === "bank" ? (nkCent(betrag) - nkCent(bank)) / 100 : 0 };
}
function nkUmsaetzeErgaenzen(bestehend, buchungen, regeln, kosten, ausgaben, nurListe, offenMerken) {
  const cent = v => Math.round((+v || 0) * 100), key = nkUmsatzKey;
  const alt = bestehend || [], ziel = u => nkMatchRegel(u, regeln) || {};
  const liste = alt.filter(u => !nkZielPrivat(ziel(u))).map(u => Object.assign({}, u));
  const vorrat = {}, belegt = new Set(liste.filter(u => u.pos && u.pos.art === "ausgabe").map(u => u.pos.id));
  liste.forEach(u => { (vorrat[key(u)] = vorrat[key(u)] || []).push(u); });
  const position = u => {
    const z = ziel(u);
    if (z.art === "kosten") { const k = (kosten || []).find(x => String(x.bez || "").trim() === z.bez); return k ? { art: "kosten", id: k.id } : null; }
    if (z.art !== "ausgabe") return null;
    const a = (ausgaben || []).find(x => !belegt.has(x.id) && x.datum === u.datum && cent(x.betrag) === -cent(u.betrag));
    if (a) belegt.add(a.id);
    return a ? { art: "ausgabe", id: a.id } : null;
  };
  const gibtEs = p => !!p && ((p.art === "kosten" ? kosten : ausgaben) || []).some(x => x.id === p.id);
  let id = alt.reduce((m, u) => Math.max(m, u.id || 0), 0), neu = 0, offen = 0;
  (buchungen || []).forEach(b => {
    if (!(cent(b.betrag) < 0)) return;
    const z = ziel(b).art;
    if (!z) { offen++; if (!offenMerken) return; } /* US-189: auch ohne Ziel in die Liste, damit für die Steuer nichts fehlt */
    if (nkZielPrivat(ziel(b)) || (z === "mieter" && nkIstRueckbuchung(b))) return; /* zurückgebuchte Miete ist keine Ausgabe */
    let u = (vorrat[key(b)] || []).shift();
    if (!u && b.datum) { u = (vorrat[key(Object.assign({}, b, { datum: "" }))] || []).shift(); if (u) { u.datum = b.datum; u.jahr = b.datum.slice(0, 4); } } /* US-188: früher ohne Datum übernommen */
    if (!u) { u = { id: ++id, datum: b.datum || "", name: b.name || "", iban: b.iban || "", zweck: b.zweck || "", betrag: +b.betrag, jahr: String(b.datum || "").slice(0, 4) }; if (!u.name && !u.iban && b.buchungstext) u.buchungstext = b.buchungstext; liste.push(u); neu++; }
    if (!gibtEs(u.pos)) { const p = position(u); if (p) u.pos = p; else delete u.pos; }
    if (nurListe) { if (nurListe(b)) u.nurListe = true; else delete u.nurListe; }
  });
  return { liste, neu, entfernt: alt.filter(u => nkZielPrivat(ziel(u))).length, offen };
}
/* US-150: Jahresliste auswerten. Je Buchung {u, status, beleg, manuell, pos, bez, jahr} mit status
   "beleg" | "pruefen" | "fehlt" | "ohne"; dazu Belege ohne Buchung und die vorkommenden Jahre.
   Von Hand gesetzte Zuordnungen (u.belege) gehen dem automatischen Abgleich vor. Reine Funktion. */
/* US-157: Betragsabgleich für von Hand zugeordnete Belege. Buchungen und Belege, die zusammenhängen (ein
   Bescheid für vier Abschläge, zwei Belege für eine Zahlung), werden gemeinsam verglichen. Je Buchung
   {belege, buchungen, summeBelege, summeBuchungen, differenz}; differenz = Belege − Buchungen in Euro,
   null, wenn bei einem Beleg kein Betrag erfasst ist. Ohne Handzuordnung kein Eintrag. */
function nkBelegDifferenzen(U, L, fest, auto) {
  const cent = v => Math.round((+v || 0) * 100), out = {}, fertig = new Set();
  const von = U.map((u, i) => u.ohneBeleg ? [] : fest[i].length ? fest[i] : (auto[i] && auto[i].sicher ? [auto[i].beleg] : []));
  U.forEach((u, start) => {
    if (fertig.has(start) || !von[start].length || !fest[start].length) return;
    const bu = new Set([start]), be = new Set(); let n = -1;
    while (n !== bu.size + be.size) {
      n = bu.size + be.size;
      bu.forEach(i => von[i].forEach(j => be.add(j)));
      von.forEach((js, i) => { if (js.some(j => be.has(j))) bu.add(i); });
    }
    const js = [...be], is = [...bu], sBe = js.reduce((t, j) => t + cent(L[j].betrag), 0), sBu = -is.reduce((t, i) => t + cent(U[i].betrag), 0);
    const e = { belege: js.length, buchungen: is.length, summeBelege: sBe / 100, summeBuchungen: sBu / 100, differenz: js.some(j => !cent(L[j].betrag)) ? null : (sBe - sBu) / 100 };
    is.forEach(i => { fertig.add(i); if (fest[i].length) out[i] = e; });
  });
  return out;
}
/* US-157: erfasster Betrag einer Position gegen die Summe ihrer Belege. null = kein Vergleich möglich (kein
   Beleg, ein Belegbetrag unbekannt, noch kein Betrag oder erst der Vorschlag aus dem Vorjahr). */
function nkPositionDifferenz(pos) {
  const p = pos || {}, b = p.belege || [], cent = v => Math.round((+v || 0) * 100);
  if (!b.length || !cent(p.betrag) || p.vorjahr || p.typ === "heizung" || b.some(x => !cent(x.betrag))) return null;
  const summe = cent(nkBelegSumme(b));
  return { belege: b.length, summeBelege: summe / 100, betrag: cent(p.betrag) / 100, differenz: (summe - cent(p.betrag)) / 100 };
}
/* US-157: Buchung ohne Beleg, zu der ein noch freier Beleg mit anderem Betrag passen könnte: gleiche Position
   oder gleicher Name, höchstens 62 Tage Abstand. Jeder Beleg wird nur der nächstliegenden Buchung angeboten. */
function nkBelegVorschlaege(zeilen, frei) {
  const paare = [], out = new Map(), weg = new Set();
  zeilen.forEach(z => {
    if (z.status !== "fehlt") return;
    frei.forEach(b => {
      const gleichePos = z.pos && z.pos.art === b.art && z.pos.id === b.posId;
      if (!(+b.betrag > 0) || !(gleichePos || nkNamePasst(z.u.name, b.lieferant))) return;
      const t = z.u.datum && b.belegdatum ? Math.abs(Date.parse(z.u.datum) - Date.parse(b.belegdatum)) / 86400000 : null;
      if (t !== null && t > 62) return;
      paare.push({ z, b, d: Math.abs(+b.betrag + z.u.betrag), t: t === null ? 63 : t });
    });
  });
  paare.sort((p, q) => p.d - q.d || p.t - q.t).forEach(p => {
    if (out.has(p.z) || weg.has(p.b)) return;
    out.set(p.z, p.b); weg.add(p.b);
  });
  return out;
}
function nkSteuerListe(s, objektJahr) {
  const O = s.objekt || {}, U = O.umsaetze || [], L = nkBelegListe(s.kosten, s.ausgaben);
  const fest = U.map(u => (u.belege || []).map(k => L.findIndex(l => l.key === k)).filter(j => j >= 0));
  const abgleich = (ohneU, ohneL) => nkBelegeZuUmsaetzen(
    U.map((u, i) => u.ohneBeleg || ohneU.has(i) ? Object.assign({}, u, { betrag: 0 }) : u),
    L.map((l, j) => ohneL.has(j) ? Object.assign({}, l, { betrag: 0 }) : l));
  let auto = abgleich(new Set(), new Set());
  const abweichend = U.map((u, i) => i).filter(i => fest[i].length && !(auto[i] && fest[i].includes(auto[i].beleg)));
  if (abweichend.length) {
    /* Ein von Hand vergebener Beleg steht dem Abgleich nicht mehr zur Verfügung – außer er deckt dort mehrere Abschläge ab. */
    const sperre = new Set([].concat(...abweichend.map(i => fest[i])).filter(j => auto.filter(a => a && a.beleg === j).length < 2));
    auto = abgleich(new Set(abweichend), sperre);
  }
  const benutzt = new Set(), abgl = nkBelegDifferenzen(U, L, fest, auto);
  const zeilen = U.map((u, i) => {
    const manuell = fest[i].length > 0, j = manuell ? fest[i][0] : (auto[i] ? auto[i].beleg : -1), beleg = j >= 0 ? L[j] : null;
    if (!u.ohneBeleg) { fest[i].forEach(x => benutzt.add(x)); if (j >= 0) benutzt.add(j); }
    const finde = p => p ? ((p.art === "kosten" ? s.kosten : s.ausgaben) || []).find(x => x.id === p.id) : null;
    let pos = finde(u.pos) ? u.pos : null;
    if (!pos && beleg && (manuell || auto[i].sicher)) pos = { art: beleg.art, id: beleg.posId };
    const p = finde(pos);
    const jahr = String((pos && pos.art === "ausgabe" && p && p.zurechnungsjahr) || u.jahr || "");
    return { u, status: u.ohneBeleg ? "ohne" : manuell ? "beleg" : !beleg ? "fehlt" : auto[i].sicher ? "beleg" : "pruefen", beleg, manuell, pos, bez: p ? p.bez || "" : "", jahr, abgleich: abgl[i] || null };
  }).sort((a, b) => String(b.u.datum).localeCompare(String(a.u.datum)) || a.u.id - b.u.id || 0);
  const jahre = [...new Set(zeilen.map(z => z.jahr).concat(objektJahr ? [String(objektJahr)] : []).filter(Boolean))].sort().reverse();
  const ohneBuchung = L.filter((l, j) => !benutzt.has(j));
  nkBelegVorschlaege(zeilen, ohneBuchung).forEach((b, z) => { z.vorschlag = b; });
  return { zeilen, belege: L, ohneBuchung, jahre };
}
/* US-160: Jahre, die nicht am 1. Januar beginnen (Steuerjahr, Abrechnungsjahr). Ein Jahr heißt nach dem
   Kalenderjahr, in dem es beginnt; startMonat 1..12. */
function nkJahrVon(datum, startMonat) {
  const m = String(datum || "").match(/^(\d{4})-(\d{2})/);
  return m ? +m[1] - (+m[2] < startMonat ? 1 : 0) : null;
}
function nkJahrName(jahr, startMonat) {
  return startMonat === 1 ? String(jahr) : jahr + "/" + String((+jahr + 1) % 100).padStart(2, "0");
}
function nkJahrZeitraum(jahr, startMonat) {
  const iso = (j, m, t) => new Date(Date.UTC(j, m - 1, t)).toISOString().slice(0, 10);
  const j = +jahr;
  return { von: iso(j, startMonat, 1), bis: iso(j + 1, startMonat, 0), folgeVon: iso(j + 1, startMonat, 1), folgeBis: iso(j + 1, startMonat + 1, 0) };
}
/* US-160: Jahrgänge, die zum selben Objekt gehören: gleicher Name und gleiche Adresse, oder gleiche
   Objekt-ID und wenigstens eins davon (IDs aus fremden Dateien können zufällig gleich sein). Je Jahr
   höchstens einer, der aktive zuerst. Rückgabe [{j, jahr, d}]. */
function nkJahrgaengeDesObjekts(objekte, aktivIdx) {
  const O = objekte || [], akt = O[aktivIdx]; if (!akt) return [];
  const n = d => nkNormName(d.objekt.name || d.objekt.addr), a = d => nkNormName(d.objekt.addr || d.objekt.name);
  const gleich = d => { const nn = n(d) === n(akt), aa = a(d) === a(akt); return (nn && aa) || (!!d.objekt.id && d.objekt.id === akt.objekt.id && (nn || aa)); };
  const jahre = new Set([nkObjektJahr(akt)]), out = [{ j: aktivIdx, jahr: nkObjektJahr(akt), d: akt }];
  const rang = i => O[i].objekt.id === akt.objekt.id ? 0 : 1;
  O.map((d, i) => i).filter(i => i !== aktivIdx && O[i] && O[i].objekt && gleich(O[i])).sort((x, y) => rang(x) - rang(y) || x - y).forEach(i => {
    const jahr = nkObjektJahr(O[i]); if (jahre.has(jahr)) return;
    jahre.add(jahr); out.push({ j: i, jahr, d: O[i] });
  });
  return out.sort((x, y) => String(x.jahr).localeCompare(String(y.jahr)));
}
/* US-160: alle Ausgaben eines Objekts über seine Jahrgänge, jede genau einmal: Buchungen vom Konto,
   Sonstige Ausgaben ohne Buchung und Kostenarten ohne Buchung. Dieselbe Buchung aus sich überschneidenden
   Auszügen in zwei Jahrgängen zählt einmal. opt = {steuerEnde (Monat, Standard 12), abrStart (Monat)}.
   Zeile: {key, art:"umsatz"|"ausgabe"|"kosten", j, id, datum, name, zweck, betrag, status, belege, bez,
   bereich:"kosten"|"ausgabe"|"", pos:{art,j,id}, steuer, abr, versatz, differenz, ...}. steuer und abr sind
   Anfangsjahre; für die Steuer zählt der Tag der Zahlung (plus bewusster Versatz), für die Abrechnung
   u.leistung, sonst ebenfalls die Zahlung. ungezaehlt: Kostenart ohne Buchung, obwohl für ihren Zeitraum
   Kontobuchungen vorliegen. Sie steckt oft in einer davon (Gas-Abschläge für Heizung und Warmwasser) und
   zählt erst mit, wenn das bestätigt ist (k.extraGezahlt). Reine Funktion. */
function nkAusgabenListe(jahrgaenge, opt) {
  const o = opt || {}, sStart = (+o.steuerEnde || 12) % 12 + 1, aStart = +o.abrStart || 1;
  const cent = v => Math.round((+v || 0) * 100), J = {}, M = { objekt: { umsaetze: [] }, kosten: [], ausgaben: [] };
  const lang = (j, id) => j + ":" + id, teil = x => { const i = String(x).indexOf(":"); return { j: +String(x).slice(0, i), id: +String(x).slice(i + 1) }; };
  const kopien = new Map(), belegt = new Set(), gezahlt = {};
  (jahrgaenge || []).forEach(g => {
    J[g.j] = g; const d = g.d, von = d.objekt.von || "", bis = d.objekt.bis || "", n = {};
    (d.kosten || []).forEach(k => M.kosten.push(Object.assign({}, k, { id: lang(g.j, k.id) })));
    (d.ausgaben || []).forEach(a => M.ausgaben.push(Object.assign({}, a, { id: lang(g.j, a.id) })));
    (d.objekt.umsaetze || []).forEach(u => {
      const key = nkUmsatzKey(u); n[key] = (n[key] || 0) + 1;
      if (!kopien.has(key)) kopien.set(key, { n: 0, l: [] });
      const k = kopien.get(key); k.n = Math.max(k.n, n[key]);
      const hand = u.belege || u.ohneBeleg || u.leistung || (u.jahr && u.jahr !== String(u.datum || "").slice(0, 4));
      k.l.push({ j: g.j, u, rang: (hand ? 4 : 0) + (u.datum >= von && u.datum <= bis ? 2 : 0) + (u.nurListe ? 0 : 1) });
      if (u.pos) { const p = lang(g.j, u.pos.id); belegt.add(u.pos.art + p); if (u.pos.art === "kosten" && !u.nurListe) gezahlt[p] = (gezahlt[p] || 0) - cent(u.betrag); }
    });
  });
  kopien.forEach(k => k.l.map((x, i) => ({ x, i })).sort((p, q) => q.x.rang - p.x.rang || p.i - q.i).slice(0, k.n).forEach(({ x }) => {
    const u = Object.assign({}, x.u, { id: lang(x.j, x.u.id) });
    if (u.pos) u.pos = { art: u.pos.art, id: lang(x.j, u.pos.id) };
    M.objekt.umsaetze.push(u);
  }));
  const S = nkSteuerListe(M), zeilen = [], jahrAus = (datum, erklaert, ersatz) => {
    const kal = +String(datum || "").slice(0, 4);
    if (!kal) return { steuer: +erklaert || +ersatz || null, versatz: 0 };
    const versatz = +erklaert ? +erklaert - kal : 0;
    return { steuer: nkJahrVon(datum, sStart) + versatz, versatz };
  };
  const beleg = b => Object.assign({ j: teil(b.posId).j }, b);
  const hatKonto = o => S.zeilen.some(z => z.u.datum >= (o.von || "") && z.u.datum <= (o.bis || ""));
  S.zeilen.forEach(z => {
    const { j, id } = teil(z.u.id), p = z.pos ? Object.assign({ art: z.pos.art }, teil(z.pos.id)) : null;
    if (z.pos) belegt.add(z.pos.art + z.pos.id);
    if (z.beleg && !z.u.ohneBeleg) belegt.add(z.beleg.art + z.beleg.posId);
    const alle = z.manuell ? (z.u.belege || []).map(k => S.belege.find(b => b.key === k)).filter(Boolean) : (z.beleg ? [z.beleg] : []);
    const diff = z.abgleich && z.abgleich.differenz && !z.u.ohneBeleg ? z.abgleich.differenz : 0, offen = !!diff && z.u.differenzOk !== diff;
    zeilen.push(Object.assign({ key: "umsatz:" + z.u.id, art: "umsatz", j, id, datum: z.u.datum || "", name: z.u.name || "", zweck: z.u.zweck || "", betrag: -z.u.betrag,
      status: z.status === "beleg" && offen ? "pruefen" : z.status, unsicher: z.status === "pruefen", manuell: z.manuell, belege: z.status === "ohne" ? [] : alle.map(beleg), bez: z.bez, bereich: p ? p.art : "", pos: p,
      abgleich: z.abgleich, differenzOffen: offen, vorschlag: z.vorschlag ? beleg(z.vorschlag) : null, ohneBeleg: !!z.u.ohneBeleg,
      abr: nkJahrVon(z.u.leistung || z.u.datum, aStart), abrGeaendert: !!z.u.leistung }, jahrAus(z.u.datum, z.jahr, J[j].jahr)));
  });
  const ohneKonto = (art, p) => {
    if (belegt.has(art + p.id)) return;
    const { j, id } = teil(p.id), B = p.belege || [], g = J[j];
    if (art === "kosten" && !B.length && (!cent(p.betrag) || p.vorjahr)) return;
    const datum = art === "ausgabe" ? p.datum || "" : B.map(b => b.belegdatum || "").sort().pop() || "";
    const d = nkPositionDifferenz(p), offen = !!(d && d.differenz && p.differenzOk !== d.differenz);
    zeilen.push(Object.assign({ key: art + ":" + p.id, art, j, id, datum, name: p.dienstleister || (B[0] && B[0].lieferant) || "", zweck: "", betrag: cent(p.betrag) ? +p.betrag : nkBelegSumme(B),
      status: B.length ? (offen ? "pruefen" : "beleg") : p.verfuegbar === "vorhanden" ? "beleg" : "fehlt", kommt: !B.length && p.verfuegbar === "kommt", ohneDatei: !B.length && p.verfuegbar === "vorhanden",
      ungezaehlt: art === "kosten" && !p.extraGezahlt && hatKonto(g.d.objekt), extraGezahlt: !!p.extraGezahlt,
      belege: S.belege.filter(b => b.art === art && b.posId === p.id).map(beleg), bez: p.bez || "", bereich: art, pos: { art, j, id }, differenzOffen: offen,
      abr: art === "kosten" || !datum ? nkJahrVon(g.d.objekt.von, aStart) : nkJahrVon(datum, aStart) }, jahrAus(datum, art === "ausgabe" ? p.zurechnungsjahr : "", nkJahrVon(g.d.objekt.von, sStart))));
  };
  M.ausgaben.forEach(p => ohneKonto("ausgabe", p)); M.kosten.forEach(p => ohneKonto("kosten", p));
  zeilen.sort((a, b) => String(b.datum).localeCompare(String(a.datum)));
  /* Erfasste Kosten gegen gezahlte Beträge; Erstattungen dürfen berücksichtigt sein. */
  const kostenAbgleich = M.kosten.filter(k => gezahlt[k.id] && !k.vorjahr).map(k => {
    const { j, id } = teil(k.id), erst = (J[j].d.objekt.erstattungen || []).filter(e => e.kostenId === id).reduce((s, e) => s + cent(e.betrag), 0);
    return { j, id, jahr: J[j].jahr, bez: k.bez || "", erfasst: cent(k.betrag) / 100, gezahlt: gezahlt[k.id] / 100, passt: [gezahlt[k.id], gezahlt[k.id] - erst].includes(cent(k.betrag)) };
  }).filter(x => !x.passt);
  const gezeigt = new Set(zeilen.filter(z => z.art !== "umsatz").map(z => z.key));
  const lose = S.ohneBuchung.filter(b => !gezeigt.has(b.art + ":" + b.posId)).map(b => Object.assign(beleg(b), { steuer: jahrAus(b.belegdatum, "", b.jahr).steuer, abr: nkJahrVon(b.belegdatum, aStart) || +b.jahr || null }));
  const erstattungen = [].concat(...(jahrgaenge || []).map(g => (g.d.objekt.erstattungen || []).map(e => Object.assign({ j: g.j }, e, { steuer: nkJahrVon(e.datum, sStart), abr: nkJahrVon(e.datum, aStart) }))));
  return { zeilen, belege: S.belege.map(beleg), lose, erstattungen, kostenAbgleich, sStart, aStart };
}
/* US-160: Auswahl der Liste. art "steuer" | "abr" | "alles"; beim Steuerjahr dazu die Zahlungen des Folgemonats,
   die nicht zu diesem Jahr zählen. Summen immer über das ganze Jahr, unabhängig von nurOffen. */
/* US-132: Belegdateien eines Exports: jede Datei einmal, gleiche Namen aus verschiedenen Jahren mit " (2)".
   Rückgabe: [{ beleg, name }] und nameVon(beleg) für die Übersichten. */
function nkExportBelege(auswahl) {
  const key = b => [b.j, b.jahr, b.dateiname].join("|"), namen = new Map(), dateien = [];
  [].concat(...["zeilen", "folge", "ungezaehlt"].map(f => [].concat(...(auswahl[f] || []).map(z => z.belege || []))), auswahl.lose || []).forEach(b => {
    if (!b.dateiname || namen.has(key(b))) return;
    const name = nkFreierDateiname(b.dateiname, dateien.map(d => d.name));
    namen.set(key(b), name); dateien.push({ beleg: b, name });
  });
  return { dateien, nameVon: b => namen.get(key(b)) || b.dateiname };
}
/* US-132: ZIP-Datei ohne Bibliothek. Die Dateien werden nur aneinandergehängt, nicht verkleinert (PDF und Fotos sind
   es schon). dateien: [{ name, daten: Uint8Array }], zeit: Date. */
function nkCrc32(daten) {
  const T = nkCrc32.tabelle || (nkCrc32.tabelle = Uint32Array.from({ length: 256 }, (_, n) => { for (let k = 0; k < 8; k++) n = n & 1 ? 0xEDB88320 ^ (n >>> 1) : n >>> 1; return n >>> 0; }));
  let c = 0xFFFFFFFF; for (let i = 0; i < daten.length; i++) c = T[(c ^ daten[i]) & 255] ^ (c >>> 8);
  return (c ^ 0xFFFFFFFF) >>> 0;
}
function nkZip(dateien, zeit) {
  const t = zeit || new Date(), uhr = t.getHours() << 11 | t.getMinutes() << 5 | t.getSeconds() >> 1, tag = (t.getFullYear() - 1980) << 9 | (t.getMonth() + 1) << 5 | t.getDate();
  const L = (dateien || []).map(d => ({ n: new TextEncoder().encode(String(d.name).normalize("NFC")), d: d.daten, crc: nkCrc32(d.daten) }));
  const groesse = L.reduce((s, x) => s + 76 + 2 * x.n.length + x.d.length, 22);
  if (groesse > 0xFFFFFFFF || L.length > 65535) throw new Error("Die Belege sind zusammen zu groß für eine ZIP-Datei (Grenze 4 GB).");
  const out = new Uint8Array(groesse), v = new DataView(out.buffer); let p = 0;
  const z2 = x => { v.setUint16(p, x, true); p += 2; }, z4 = x => { v.setUint32(p, x, true); p += 4; }, roh = b => { out.set(b, p); p += b.length; };
  const angaben = x => { z2(20); z2(0x0800); z2(0); z2(uhr); z2(tag); z4(x.crc); z4(x.d.length); z4(x.d.length); z2(x.n.length); z2(0); }; /* 0x0800: Namen in UTF-8 */
  L.forEach(x => { x.p = p; z4(0x04034b50); angaben(x); roh(x.n); roh(x.d); });
  const start = p;
  L.forEach(x => { z4(0x02014b50); z2(20); angaben(x); z2(0); z2(0); z2(0); z4(0); z4(x.p); roh(x.n); });
  const ende = p; z4(0x06054b50); z2(0); z2(0); z2(L.length); z2(L.length); z4(ende - start); z4(start); z2(0);
  return out;
}
function nkAusgabenAuswahl(liste, w) {
  const feld = w.art === "abr" ? "abr" : "steuer", im = z => w.art === "alles" || z[feld] === +w.jahr, offen = z => z.status === "fehlt" || z.status === "pruefen";
  const alle = liste.zeilen.filter(im), jahr = alle.filter(z => !z.ungezaehlt), summe = l => Math.round(l.reduce((s, z) => s + z.betrag * 100, 0)) / 100;
  const s = { gesamt: summe(jahr) }; ["beleg", "pruefen", "fehlt", "ohne"].forEach(k => { s[k] = summe(jahr.filter(z => z.status === k)); });
  const zr = w.art === "steuer" ? nkJahrZeitraum(w.jahr, liste.sStart) : null;
  const folge = zr ? liste.zeilen.filter(z => !z.ungezaehlt && z.datum >= zr.folgeVon && z.datum <= zr.folgeBis && !im(z)).sort((a, b) => a.datum.localeCompare(b.datum)) : [];
  const f = l => w.nurOffen ? l.filter(offen) : l;
  return { zeilen: f(jahr), alle: jahr.length, ungezaehlt: alle.filter(z => z.ungezaehlt), summen: s, folge: f(folge), folgeSumme: summe(f(folge)), zeitraum: zr, lose: liste.lose.filter(im), erstattungen: liste.erstattungen.filter(im) };
}
/* US-150: Umbenannte Kostenart in den Import-Regeln nachziehen – sonst legt der nächste Import sie unter
   dem alten Namen ein zweites Mal an. Reine Funktion. */
function nkRegelKostenartUmbenennen(regeln, alt, neu) {
  return (regeln || []).map(r => r.ziel && r.ziel.art === "kosten" && r.ziel.bez === alt ? Object.assign({}, r, { ziel: Object.assign({}, r.ziel, { bez: neu }) }) : r);
}
function nkBelegListe(kosten, ausgaben) {
  const out = [];
  const sammle = (art, pos) => (pos.belege || []).forEach((b, belegIdx) => {
    const allein = art === "ausgabe" && pos.belege.length === 1;
    out.push({ art, posId: pos.id, belegIdx, key: b.hash || b.dateiname || "", bez: pos.bez || "", dateiname: b.dateiname || "", jahr: b.jahr || "",
      betrag: (b.betrag != null && b.betrag !== "") ? b.betrag : (allein ? pos.betrag : ""),
      lieferant: b.lieferant || pos.dienstleister || "", belegdatum: b.belegdatum || (allein ? pos.datum : "") || "" });
  });
  (kosten || []).forEach(p => sammle("kosten", p)); (ausgaben || []).forEach(p => sammle("ausgabe", p));
  return out;
}
/* US-87: Abrechnungsmonat einer Buchung bestimmen: Monatsname oder MM.JJJJ im Verwendungszweck,
   sonst Monat des Buchungstags (ISO-Datum). Rückgabe "JJJJ-MM". Reine Funktion. */
const NK_MONATSNAMEN_NORM = ["januar", "februar", "maerz", "april", "mai", "juni", "juli", "august", "september", "oktober", "november", "dezember"];
function nkMonatAusZweck(zweck, fallbackDatum) { return nkMonatImZweck(zweck, fallbackDatum) || String(fallbackDatum || "").slice(0, 7); }
/* Im Verwendungszweck genannter Monat, sonst "". */
function nkMonatImZweck(zweck, fallbackDatum) {
  const z = " " + nkNormName(zweck) + " ";
  const jahrM = String(zweck || "").match(/\b(20\d{2})\b/);
  const fy = +String(fallbackDatum || "").slice(0, 4), fm = +String(fallbackDatum || "").slice(5, 7);
  /* US-171: ohne Jahresangabe das Jahr nehmen, das zum Buchungstag passt (Miete Januar am 30.12. = Folgejahr) */
  const jahr = m => jahrM ? jahrM[1] : String(m - fm <= -10 ? fy + 1 : m - fm >= 7 ? fy - 1 : fy);
  for (let i = 0; i < 12; i++) { if (z.indexOf(" " + NK_MONATSNAMEN_NORM[i] + " ") >= 0) return jahr(i + 1) + "-" + String(i + 1).padStart(2, "0"); }
  const mm = String(zweck || "").match(/\b(0?[1-9]|1[0-2])[.\/](20\d{2})\b/);
  if (mm) return mm[2] + "-" + String(+mm[1]).padStart(2, "0");
  return "";
}
/* ---------- US-179: Mieteingänge einem Mietmonat zuordnen ----------
   zahlungen = [{betrag, datum, zweck}] eines Mietverhältnisses. Reihenfolge: genannter Monat, sonst der älteste offene
   Monat bis zum Buchungstag, sonst der nächste Monat (im Voraus), sonst der Monat des Buchungstags.
   opts: objekt; gebucht = bisherige Nachweise dieses Mieters; tage = Buchungstage früherer Auszüge; auszug = Buchungstage
   dieses Auszugs. Nur Monate mit Kontoauszug können offen sein, sonst rutschte jede Zahlung in eine Lücke.
   Von Hand erfasste Beträge gelten im Monat des Zahltags als dieselbe Zahlung und werden nicht doppelt gezählt. */
function nkMieteZuordnen(zahlungen, m, opts) {
  const o = opts || {}, obj = o.objekt || {}, Z = zahlungen || [], out = Z.map(() => null), M = d => String(d || "").slice(0, 7), plus = (k, n) => M(nkPlusMonate(k + "-01", n));
  const gebucht = (o.gebucht || []).filter(e => !e.ohneBetrag && e.monat).map(e => ({ monat: e.monat, betrag: +e.betrag || 0, datum: e.datum || "" }));
  const tage = (o.tage || []).concat(o.auszug || []).filter(Boolean), monate = new Set(tage.map(M)), a = (o.auszug || []).filter(Boolean).slice().sort(), a0 = M(a[0]), a1 = M(a[a.length - 1]);
  const abgedeckt = k => (monate.has(k) && (monate.has(plus(k, -1)) || tage.some(d => M(d) === k && +d.slice(8, 10) <= 5))) || (!!a0 && k > a0 && k < a1);
  const ab = [M(m.von), M(obj.von)].sort().pop(), ende = m.laeuft ? "" : M(m.bis), gueltig = k => !!k && k >= ab && (!ende || k <= ende);
  const bankAlt = {}; gebucht.forEach(e => { bankAlt[e.monat] = (bankAlt[e.monat] || 0) + e.betrag; });
  const bank = k => gebucht.reduce((s, e) => e.monat === k ? s + e.betrag : s, 0), hand = k => Math.max(0, nkCentRund(nkErhaltenAm(m, k) - (bankAlt[k] || 0)));
  const passt = (k, betrag, zahltag) => { const soll = nkSollAm(m, k), offen = nkCentRund(soll - bank(k) - (zahltag ? 0 : hand(k)));
    return offen > 0 && (Math.abs(offen - betrag) < 0.01 || (betrag >= soll / 2 && offen >= betrag - soll / 10)); };
  const setze = (i, monat, grund) => { out[i] = { monat, grund }; gebucht.push({ monat, betrag: +Z[i].betrag || 0, datum: Z[i].datum || "" }); };
  Z.forEach((z, i) => { const k = nkMonatImZweck(z.zweck, z.datum); if (k) setze(i, k, "zweck"); });
  Z.map((z, i) => i).filter(i => !out[i]).sort((x, y) => String(Z[x].datum || "").localeCompare(String(Z[y].datum || "")) || (Z[y].betrag - Z[x].betrag)).forEach(i => {
    const z = Z[i], betrag = +z.betrag || 0, bm = M(z.datum), nm = bm && plus(bm, 1);
    if (betrag < 0) { /* Rückbuchung: gehört zu der Zahlung, die zurückgeht */
      const e = gebucht.filter(g => Math.abs(g.betrag + betrag) < 0.005 && g.datum <= String(z.datum || "")).sort((x, y) => x.datum.localeCompare(y.datum)).pop();
      return setze(i, e ? e.monat : bm, "rueck");
    }
    if (!bm || /kaution|abrechnung|nebenkosten-?\s*nachzahlung/i.test(z.zweck || "")) return setze(i, bm, "buchung");
    const alle = []; for (let k = ab; k && k <= bm && alle.length < 240; k = plus(k, 1)) if (gueltig(k) && (k === bm || (abgedeckt(k) && !nkMonatZu(m, k)))) alle.push(k); // US-190: Abgeschlossenes ist nicht offen
    const alt = alle.find(k => passt(k, betrag, k === bm));
    if (alt) return setze(i, alt, alt === bm ? "buchung" : "offen");
    const spaet = +String(z.datum).slice(8, 10) >= 20;
    if (gueltig(nm) && (gueltig(bm) || spaet) && passt(nm, betrag, spaet)) return setze(i, nm, "voraus");
    setze(i, bm, "buchung");
  });
  return out;
}
/* Importplan: Monate der Mieteingänge je Mietverhältnis festlegen. mvVon(id) liefert das Mietverhältnis. */
function nkPlanMieten(plan, mvVon, opts) {
  const posten = plan.posten.filter(p => p.art === "mieter"), o = opts || {}; let umgelegt = 0;
  [...new Set(posten.map(p => p.id))].forEach(id => {
    const m = mvVon(id), l = posten.filter(p => p.id === id); if (!m) return;
    nkMieteZuordnen(l.map(p => ({ betrag: p.betrag, datum: p.b.datum, zweck: p.b.zweck })), m, Object.assign({}, o, { gebucht: (o.gebucht || []).filter(e => e.art === "mieter" && e.id === id) }))
      .forEach((r, i) => { if (r.monat !== l[i].monat) umgelegt++; l[i].monat = r.monat; });
  });
  posten.forEach((p, i) => { plan.zahlungen[i].monat = p.monat; });
  plan.umgelegt = umgelegt;
  return plan;
}
/* US-87/88/130: Übernahme-Plan aus den zugeordneten Buchungen. Nutzt die gelernten Regeln
   (nkMatchRegel), überspringt bereits übernommene (Fingerprint in opts.gesehen), summiert Kosten
   je Kostenart, sammelt Zahlungen je Mietverhältnis/Monat und sammelt "Sonstige Ausgaben"
   (ziel.art==="ausgabe") einzeln (keine Summierung – jede Anschaffung bleibt als eigener Beleg
   erkennbar, anders als bei Kostenarten). opts.objektJahr ist nur der Vorschlag fürs
   Zurechnungsjahr (nkAusgabeJahrVorschlag), keine automatische steuerliche Festlegung. Rein &
   testbar. Rückgabe: { kosten:[{bez,summe,anzahl}], zahlungen:[{einheitId,mvId,monat,betrag}],
   ausgaben:[{bez,betrag,datum,zurechnungsjahr}], neueKosten:[bez], ignoriert, offen,
   fingerprints:[fp] }. */
/* US-152: Welche Buchungen wurden bereits übernommen (sich überschneidende Kontoauszüge)? Es wird gezählt:
   stand eine Buchung bisher einmal da und jetzt zweimal, ist genau eine davon neu. Rückgabe je Buchung
   true/false. Reine Funktion. */
function nkSchonUebernommen(buchungen, gesehen) {
  const vorrat = new Map();
  (gesehen || []).map(nkFpLang).forEach(f => vorrat.set(f, (vorrat.get(f) || 0) + 1));
  return (buchungen || []).map(b => { const f = nkUmsatzFingerprint(b), n = vorrat.get(f) || 0; if (n) vorrat.set(f, n - 1); return n > 0; });
}
function nkImportPlan(buchungen, regeln, opts) {
  opts = opts || {};
  const bekannt = nkSchonUebernommen(buchungen, opts.gesehen);
  const vorhanden = new Set(opts.kostenBez || []);
  const posten = [], anMieter = [], kostenMap = {}, zahlungen = [], ausgaben = [], erstattungen = [], neueKosten = new Set(), fps = [];
  const gemerkt = new Map(); (opts.erstattungen || []).forEach(e => gemerkt.set(e.fp, (gemerkt.get(e.fp) || 0) + 1));
  let ignoriert = 0, offen = 0;
  (buchungen || []).forEach((b, i) => {
    const ziel = nkMatchRegel(b, regeln);
    if (!ziel) { offen++; return; }
    if (ziel.art === "ignorieren" || nkZielPrivat(ziel)) { ignoriert++; return; }
    const fp = nkUmsatzFingerprint(b);
    const schon = bekannt[i];
    /* US-154: Eine Gutschrift ändert nie Kosten oder Ausgaben (der Kostenreiter ist maßgeblich), sie wird nur
       gemeldet. alt = vor US-154 übernommen und dabei vermutlich zum Betrag addiert. */
    if (+b.betrag > 0 && (ziel.art === "kosten" || ziel.art === "ausgabe")) {
      const n = gemerkt.get(fp) || 0;
      if (schon && n) { gemerkt.set(fp, n - 1); return; }
      erstattungen.push({ fp, art: ziel.art, bez: ziel.bez || "", betrag: +b.betrag, datum: b.datum || "", name: b.name || "", iban: b.iban || "", zweck: b.zweck || "", alt: schon });
      if (!schon) fps.push(fp);
      return;
    }
    if (ziel.art === "kosten") {
      const bez = ziel.bez;
      /* Dedupe: schon übernommene Buchung überspringen – ABER nur, wenn die Kostenart noch
         existiert. Wurde sie gelöscht, stellt der Re-Import sie wieder her (und nur diese). */
      if (schon && (vorhanden.has(bez) || opts.nurNeue)) return; /* US-150: nurNeue = nichts wiederherstellen */
      if (!kostenMap[bez]) kostenMap[bez] = { bez: bez, summe: 0, anzahl: 0 };
      if (schon) kostenMap[bez].wieder = true;
      kostenMap[bez].summe = Math.round((kostenMap[bez].summe + Math.abs(+b.betrag || 0)) * 100) / 100;
      kostenMap[bez].anzahl++;
      if (!vorhanden.has(bez)) neueKosten.add(bez);
      posten.push({ fp, art: "kosten", bez, betrag: Math.abs(+b.betrag || 0), b });
      if (!schon) fps.push(fp);
    } else if (ziel.art === "mieter") {
      /* US-171: Auszahlung an Mieter (Kaution, Guthaben) ist keine negative Miete; nur Rückbuchungen mindern den Eingang. */
      if (b.betrag < 0 && !nkIstRueckbuchung(b)) { if (schon) return; anMieter.push(b); fps.push(fp); return; }
      if (schon) return;
      zahlungen.push({ einheitId: ziel.einheitId, mvId: ziel.mvId, monat: nkMonatAusZweck(b.zweck, b.datum), betrag: +b.betrag || 0 });
      posten.push({ fp, art: "mieter", id: ziel.mvId, monat: zahlungen[zahlungen.length - 1].monat, betrag: +b.betrag || 0, b });
      fps.push(fp);
    } else if (ziel.art === "ausgabe") {
      if (schon) return;
      /* Ralf-Feedback 2026-07-30: Bezeichnung bevorzugt aus dem Verwendungszweck (liest sich als
         Titel der Ausgabe sinnvoller, z. B. "Abschlagsrechnung Wärmepumpe"), der Zahlungsempfänger
         geht zusätzlich ins eigene Dienstleister-Feld statt komplett unbefüllt zu bleiben – ABER:
         hat die Regel bereits einen (vom Nutzer nachträglich korrigierten) Dienstleister-Namen
         gemerkt (nkRegelSetDienstleister), hat der Vorrang vor dem rohen Bankdaten-Namen – so
         übernimmt die zweite Teilzahlung derselben Firma die einmal korrigierte Schreibweise.
         csvSchluessel wird NICHT angezeigt, sondern nur intern gebraucht, um bei einer späteren
         manuellen Korrektur die richtige Regel wiederzufinden (view-kosten.js updAusgabeFeld). */
      ausgaben.push({ bez: b.zweck || b.name || "Sonstige Ausgabe", dienstleister: ziel.dienstleister || b.name || "", betrag: Math.abs(+b.betrag || 0), datum: b.datum || "", zurechnungsjahr: nkAusgabeJahrVorschlag(b.datum, opts.objektJahr), herkunft: "csv", csvSchluessel: nkRegelSchluessel(b) });
      fps.push(fp);
    }
  });
  return { posten, anMieter, kosten: Object.values(kostenMap), zahlungen: zahlungen, ausgaben: ausgaben, erstattungen: erstattungen, neueKosten: [...neueKosten], ignoriert: ignoriert, offen: offen, bekannt: bekannt.filter(Boolean).length, fingerprints: fps };
}

/* US-40: Freischaltung des versandfertigen PDFs – Stufe 1 (serverlos). Der Code ist deterministisch
   an Objekt + Abrechnungsjahr gebunden: der Verkäufer (Concierge, US-43) erzeugt ihn mit
   nkFreischaltCode aus Objektname/-adresse und Jahr; das Tool prüft offline mit nkFreischaltGueltig.
   Sicherheit ist bewusst gering (Salt clientseitig); die serverseitige Bindung folgt in US-45.
   Reine Funktionen. */
const NK_FREISCHALT_SALT = "NeKoFix-Stufe1-2026";
function nkFreischaltKey(objekt) {
  objekt = objekt || {};
  const name = nkNormName(objekt.name || objekt.addr || "");
  const jahr = (String(objekt.von || objekt.bis || "").match(/^(\d{4})/) || [])[1] || "";
  return name + "|" + jahr;
}
function nkFreischaltCode(objekt) {
  const s = nkFreischaltKey(objekt) + "|" + NK_FREISCHALT_SALT;
  let h1 = 5381, h2 = 52711;
  for (let i = 0; i < s.length; i++) { const c = s.charCodeAt(i); h1 = ((h1 * 33) ^ c) >>> 0; h2 = ((h2 * 31) + c) >>> 0; }
  const raw = (h1.toString(36) + h2.toString(36)).toUpperCase().replace(/[^A-Z0-9]/g, "");
  const code = (raw + "00000000").slice(0, 8);
  return code.slice(0, 4) + "-" + code.slice(4, 8);
}
function nkFreischaltGueltig(code, objekt) {
  const norm = s => String(s == null ? "" : s).toUpperCase().replace(/[^A-Z0-9]/g, "");
  return !!String(code || "").trim() && norm(code) === norm(nkFreischaltCode(objekt));
}

/* UX-Review 2026-07-15 (Kano): Kennzahlen für den "Fertig!"-Moment nach dem ersten versandfertigen
   PDF – Abrechnungsjahr, Anzahl Mietverhältnisse/Einheiten und die verteilte Gesamtsumme
   (= summeAnteil aus nkObjektAbrechnung, inkl. Leerstand). Reine Anzeige-Kennzahl. */
function nkFertigMoment(einheiten, kosten, objekt) {
  const ab = nkObjektAbrechnung(einheiten, kosten, objekt);
  const mieter = ab.einheiten.reduce((s, er) => s + er.mietverhaeltnisse.length, 0);
  return { jahr: nkObjektJahr({ objekt: objekt }), mieter: mieter, einheiten: ab.totals.einheiten, summe: ab.summeAnteil };
}

/* UX-Review 2026-07-15 (Kano): sichtbarer Jahresvergleich – Nebenkosten je m² (Monatswert) über
   alle gespeicherten Jahrgänge DESSELBEN Objekts (Namens-/Adress-Match wie nkFindVorjahr).
   Jahrgänge ohne Jahr oder ohne erfasste Fläche werden übersprungen; gibt es ein Jahr doppelt,
   gewinnt das aktive Objekt, sonst der erste Treffer. Aufsteigend nach Jahr sortiert.
   Reine Anzeige-Kennzahl (ändert keine Verteilung). */
function nkJahresverlauf(objekte, aktivIdx) {
  const liste = objekte || [];
  const akt = liste[aktivIdx];
  if (!akt) return [];
  const name = nkNormName((akt.objekt && (akt.objekt.addr || akt.objekt.name)) || "");
  if (!name) return [];
  const out = [], proJahr = {};
  liste.forEach((d, i) => {
    const n = nkNormName((d && d.objekt && (d.objekt.addr || d.objekt.name)) || "");
    if (n !== name) return;
    const jahr = nkObjektJahr(d);
    if (!jahr) return;
    const flaeche = (d.einheiten || []).reduce((s, e) => s + (+e.flaeche || 0), 0);
    if (!(flaeche > 0)) return;
    const r = nkEurProQm(d.kosten || [], flaeche);
    const eintrag = { jahr: jahr, flaeche: flaeche, gesamt: r.gesamt.betrag, eurQmMonat: r.gesamt.monat, aktiv: i === aktivIdx };
    if (proJahr[jahr] != null) { if (eintrag.aktiv) out[proJahr[jahr]] = eintrag; return; }
    proJahr[jahr] = out.length;
    out.push(eintrag);
  });
  return out.sort((a, b) => String(a.jahr).localeCompare(String(b.jahr)));
}

/* ================= US-111: Termine & Wartung ("Chronik der Zukunft") ================= */
/* Feste Rubriken (Art) für die gruppierte Ansicht. "mieterhoehung" ist synthetisch (aggregiert). */
const NK_TERMIN_ARTEN = { vorort: "Vor Ort", verwaltung: "Schreibtisch/Verwaltung", sonstiges: "Sonstiges" };
const NK_TERMIN_ARTEN_ALLE = { mieterhoehung: "Mieterhöhung", vorort: "Vor Ort", verwaltung: "Schreibtisch/Verwaltung", sonstiges: "Sonstiges" };
/* Vorlagen für schnelles Anlegen (Intervall in Monaten). */
const NK_TERMIN_VORLAGEN = [
  { key: "rauchmelder", bez: "Rauchwarnmelder-Prüfung", art: "vorort", intervallMonate: 12 },
  { key: "feuerloescher", bez: "Feuerlöscher-Prüfung", art: "vorort", intervallMonate: 24 },
  { key: "heizung", bez: "Heizungswartung", art: "vorort", intervallMonate: 12 },
];
/* Datum (ISO) um n Monate verschieben (Tag wird bei kürzeren Monaten geklammert). */
function nkPlusMonate(d, n) {
  const p = String(d || "").split("-"); if (p.length !== 3) return d;
  const y = +p[0], mo = +p[1] - 1, da = +p[2];
  const dt = new Date(Date.UTC(y, mo + (+n || 0), 1));
  const letzter = new Date(Date.UTC(dt.getUTCFullYear(), dt.getUTCMonth() + 1, 0)).getUTCDate();
  dt.setUTCDate(Math.min(da, letzter));
  return dt.toISOString().slice(0, 10);
}
/* Ampel für einen Termin: 'faellig' (überfällig/heute), 'bald' (<= 3 Monate), sonst 'ok'. */
function nkTerminAmpel(datum, heuteDatum) {
  if (!datum) return "ok";
  if (nkIndexFaellig(datum, heuteDatum)) return "faellig";
  if (nkBaldFaellig(datum, heuteDatum, 3)) return "bald";
  return "ok";
}
/* Anstehende Mieterhöhungen aus allen Einheiten (Index: nächster Stichtag; Staffel: nächste Stufe)
   – read-only als Erinnerung im Termine-Reiter (Quelle bleibt "Mieter & Vertrag"). */
/* ---------- US-118 AC-2b: einheitlicher Ankündigungs-Speicher ----------
   Ein per-Mietverhältnis-Objekt `ankuendigungen{ <Stichtag>: {verschicktAm, snapshot?} }`
   ersetzt die drei bisherigen, parallelen Modelle:
   - mhAngekuendigt{ st:true }                  -> {verschicktAm:""}             (kommende Index-Vorab-Ankündigung, ohne Snapshot)
   - stafAngekuendigt{ d:{datum,snapshot} }     -> {verschicktAm:datum, snapshot} (Staffel-Stufe, eingefroren)
   - idxAnpassungen[].angekuendigt/ankSnapshot  -> {verschicktAm, snapshot}       (übernommene Index-Anpassung, Key = a.datum)
   Reine Migration: mutiert `m` NICHT, liefert die vereinte Map. Wird beim Laden angewandt und ist
   idempotent (mehrfaches Anwenden ändert nichts). Bestehende `ankuendigungen`-Einträge haben Vorrang. */
function nkMigrateAnkuendigungen(m) {
  const out = {};
  const put = (k, v) => { if (k != null && k !== "" && !(k in out)) out[k] = v; };
  const cur = (m && m.ankuendigungen) || {};
  Object.keys(cur).forEach(k => put(k, cur[k]));
  const mh = (m && m.mhAngekuendigt) || {};
  Object.keys(mh).forEach(k => { if (mh[k]) put(k, { verschicktAm: "", typ: "Index" }); });
  const staf = (m && m.stafAngekuendigt) || {};
  Object.keys(staf).forEach(k => { const v = staf[k]; if (!v) return;
    if (typeof v === "object") put(k, v.snapshot !== undefined ? { verschicktAm: v.datum || "", snapshot: v.snapshot, typ: "Staffel" } : { verschicktAm: v.datum || "", typ: "Staffel" });
    else put(k, { verschicktAm: "", typ: "Staffel" }); });
  ((m && m.idxAnpassungen) || []).forEach(a => { if (a && a.angekuendigt && a.datum)
    put(a.datum, a.ankSnapshot !== undefined ? { verschicktAm: a.angekuendigt, snapshot: a.ankSnapshot, typ: "Index" } : { verschicktAm: a.angekuendigt, typ: "Index" }); });
  return out;
}
/* Lese-Helfer auf dem einheitlichen Speicher (Stichtag-keyed). */
function nkIstAngekuendigt(ank, stichtag) { return !!(ank && ank[stichtag]); }
function nkAnkVerschicktAm(ank, stichtag) { const e = ank && ank[stichtag]; return e ? (e.verschicktAm || "") : ""; }
function nkAnkSnapshot(ank, stichtag) { const e = ank && ank[stichtag]; return e ? e.snapshot : undefined; }
function nkMieterhoehungTermine(einheiten, heuteDatum) {
  const out = [];
  (einheiten || []).forEach(e => { (e.mv || []).forEach(m => {
    if (!m || !m.mhTyp) return;
    /* US-118 AC-2b: eine vereinte Ankündigungs-Sicht (deckt Alt-Felder und neue Map ab). */
    const ank = nkMigrateAnkuendigungen(m);
    let datum = "", typ = "", freq = 1;
    if (m.mhTyp === "index") {
      typ = "Index"; freq = Math.max(1, Math.floor(+m.idxFrequenz) || 1);
      /* Nächster Index-Stichtag; bereits (vorab) angekündigte werden übersprungen -> Folgejahr rückt nach. */
      datum = nkIndexStichtag(m);
      let k = 0; while (datum && nkIstAngekuendigt(ank, datum) && k < 60) { k++; datum = nkIndexStichtag(m, k); }
    } else if (m.mhTyp === "staffel" && m.stafBeginn) {
      /* Nächste noch nicht angekündigte Staffel-Stufe – unabhängig vom (optionalen) Enddatum
         rechnerisch bestimmt (nkStaffelPlan liefert ohne Ende keine Stichtage). */
      typ = "Staffel"; freq = Math.max(1, Math.floor(+m.stafFrequenz) || 1);
      for (let k = 1; k <= 400; k++) {
        const d = nkPlusJahre(m.stafBeginn, freq * k);
        if (m.stafEnde && d > m.stafEnde) break;
        if (!nkIstAngekuendigt(ank, d) && !(m.stafEnde && heuteDatum && d < heuteDatum)) { datum = d; break; } /* US-199: Staffeln gelten ohne Schreiben, Vergangenes ist nicht überfällig. Ohne Enddatum hebt die App die Miete nicht an, dann bleibt es überfällig. */
      }
    }
    if (!datum) return;
    const bez = (m.terminBez && String(m.terminBez).trim()) ? m.terminBez : ("Mieterhöhung: " + (m.mieter || "Mieter") + " · " + (e.name || ""));
    /* intervallMonate = Frequenz*12 -> im .ics eine jährliche Serie (RRULE), damit der Kalender jedes
       Jahr erinnert; im Reiter rückt der nächste Termin beim „angekündigt" nach. */
    out.push({ quelle: "mieterhoehung", art: "mieterhoehung", intervallMonate: freq * 12, frequenzJahre: freq,
      bez: bez, datum: datum, typ: typ, einheitId: e.id, mvId: m.id });
  }); });
  return out;
}
/* Ralf-Vorgabe 2026-07-10: Rauchwarnmelder pro Einheit erfassen (Anzahl, e.rwmAnzahl) und daraus zwei
   wiederkehrende Termine ableiten – jährliche Wartung (durch die Mieter) und Austausch alle 10 Jahre.
   Ohne erfasste Anzahl (0/undefined) entsteht kein Termin. Fehlt das letzte Wartungs-/Austauschdatum
   (noch nie erledigt), gilt heuteDatum als Basis -> erster Termin in 12 bzw. 120 Monaten (Bootstrap,
   analog zu idxEinzug bei neu gewählter Indexmiete). Eigene stabile id je Einheit+Typ für den
   .ics-Export (nkTerminIcs) – sonst könnten zwei Einheiten mit zufällig gleichem Fälligkeitsdatum
   dieselbe UID erhalten und sich beim Kalender-Re-Import gegenseitig überschreiben. */
function nkRwmTermine(einheiten, heuteDatum) {
  const out = [];
  (einheiten || []).forEach(e => {
    const anzahl = Math.max(0, Math.floor(+e.rwmAnzahl) || 0);
    if (!anzahl) return;
    const stueckText = anzahl + " Stück";
    out.push({ quelle: "rwm", art: "vorort", typ: "Wartung", intervallMonate: 12, einheitId: e.id,
      bez: "Rauchwarnmelder-Wartung – " + (e.name || "") + " (" + stueckText + ")",
      datum: nkPlusMonate(e.rwmWartungLetzte || heuteDatum, 12), id: "rwm-" + e.id + "-wartung" });
    out.push({ quelle: "rwm", art: "vorort", typ: "Austausch", intervallMonate: 120, einheitId: e.id,
      bez: "Rauchwarnmelder-Austausch – " + (e.name || "") + " (" + stueckText + ")",
      datum: nkPlusMonate(e.rwmAustauschLetzter || heuteDatum, 120), id: "rwm-" + e.id + "-austausch" });
  });
  return out;
}
/* Tage bis zum Termin (kann negativ sein = überfällig). */
function nkTageBis(datum, heuteDatum) {
  const d = nkDatum(datum), h = nkDatum(heuteDatum);
  if (!d || !h) return null;
  return Math.round((d.getTime() - h.getTime()) / 86400000);
}
/* Farbcode für die „Tage"-Spalte: rot bei <= 1 Tag (inkl. überfällig), grün bei mehr als
   ~2 Monaten, sonst orange (dazwischen). */
function nkTageFarbe(tage) {
  if (tage == null) return "";
  if (tage <= 1) return "rot";
  if (tage > 62) return "gruen";
  return "orange";
}
/* Kurzlabel für die „Tage"-Anzeige: bis 31 Tage „N T"; darüber in Jahre/Monate/Tage abgekürzt
   (z. B. 366 -> „1J 1T"). Negativ = überfällig, 0 = heute. */
function nkTageLabel(tage) {
  if (tage == null) return "";
  if (tage < 0) return "überfällig";
  if (tage === 0) return "heute";
  if (tage <= 31) return tage + " T";
  const y = Math.floor(tage / 365); const rem = tage - y * 365;
  const mo = Math.floor(rem / 30); const d = rem - mo * 30;
  const parts = [];
  if (y) parts.push(y + "J");
  if (mo) parts.push(mo + "M");
  if (d) parts.push(d + "T");
  return parts.join(" ");
}
/* Mietanpassung ohne Automatik-Typ (mhTyp==="", Ralf-Vorgabe 2026-07-10): "nächste Anpassung"
   ergibt sich aus dem nächstgelegenen offenen (nicht erledigten, nicht angekündigten) Chronik-
   Eintrag mit Datum statt einem eigenen Feld – Datum in der Zukunft, sonst der jüngste überfällige. */
function nkChronikNaechsteOffene(chronik, heuteDatum) {
  const offen = (chronik || []).filter(c => c && c.datum && !c.erledigt && !c.angekuendigt && !nkChronikMiete(c));
  if (!offen.length) return null;
  const sortiert = offen.slice().sort((a, b) => (a.datum < b.datum ? -1 : a.datum > b.datum ? 1 : 0));
  const kuenftige = sortiert.filter(c => nkDatum(c.datum) >= nkDatum(heuteDatum));
  return (kuenftige[0] || sortiert[sortiert.length - 1]).datum;
}
/* Gesamtliste für den Reiter: eigene Termine (objekt.termine) + aggregierte Mieterhöhungen,
   je mit Ampel, Tagen bis Termin und Farbcode, sortiert nach Datum aufsteigend. */
function nkTermineGesamt(objekt, einheiten, heuteDatum) {
  const user = (((objekt || {}).termine) || []).map(t => ({
    quelle: "wartung", id: t.id, art: t.art || "sonstiges", bez: t.bez || "",
    datum: t.naechster || "", intervallMonate: +t.intervallMonate || 0, notiz: t.notiz || "",
    zeit: t.zeit || "", erledigt: !!t.erledigt, icsVerschickt: !!t.icsVerschickt }));
  const alle = user.concat(nkMieterhoehungTermine(einheiten, heuteDatum)).concat(nkRwmTermine(einheiten, heuteDatum))
    .map(t => { const tage = nkTageBis(t.datum, heuteDatum);
      return Object.assign({ erledigt: false, zeit: "" }, t, { ampel: nkTerminAmpel(t.datum, heuteDatum), tage: tage, tageFarbe: nkTageFarbe(tage) }); });
  alle.sort((a, b) => String(a.datum || "").localeCompare(String(b.datum || "")));
  return alle;
}
/* .ics-Kalenderdatei (VEVENT je Termin, RRULE bei Intervall, VALARM 14 Tage vorher, stabile UID –
   Re-Import aktualisiert statt zu duplizieren). Ganztägige Termine (VALUE=DATE). Reine Funktion. */
function nkTerminIcs(items) {
  const pad = n => String(n).padStart(2, "0");
  const dv = iso => { const p = String(iso || "").split("-"); return p.length === 3 ? (p[0] + pad(p[1]) + pad(p[2])) : ""; };
  const esc = s => String(s == null ? "" : s).replace(/\\/g, "\\\\").replace(/;/g, "\\;").replace(/,/g, "\\,").replace(/\r?\n/g, "\\n");
  const now = new Date();
  const stamp = now.getUTCFullYear() + pad(now.getUTCMonth() + 1) + pad(now.getUTCDate()) + "T" + pad(now.getUTCHours()) + pad(now.getUTCMinutes()) + pad(now.getUTCSeconds()) + "Z";
  const L = ["BEGIN:VCALENDAR", "VERSION:2.0", "PRODID:-//NeKoFix//Termine//DE", "CALSCALE:GREGORIAN"];
  (items || []).forEach(t => {
    const start = dv(t.datum); if (!start) return;
    const y = +start.slice(0, 4), mo = +start.slice(4, 6), da = +start.slice(6, 8);
    const nd = new Date(Date.UTC(y, mo - 1, da + 1));
    const dtend = nd.getUTCFullYear() + pad(nd.getUTCMonth() + 1) + pad(nd.getUTCDate());
    const uid = (t.uid ? t.uid : t.quelle === "mieterhoehung" ? ("mh-" + t.einheitId + "-" + t.mvId) : ("wartung-" + (t.id != null ? t.id : start))) + "@nekofix";
    L.push("BEGIN:VEVENT", "UID:" + uid, "DTSTAMP:" + stamp);
    const zt = String(t.zeit || "").match(/^(\d{1,2}):(\d{2})$/); /* optionale Uhrzeit -> zeitgebundener Termin */
    if (zt) {
      const s = start + "T" + pad(+zt[1]) + pad(+zt[2]) + "00";
      const endD = new Date(Date.UTC(y, mo - 1, da, +zt[1] + 1, +zt[2]));
      const e = endD.getUTCFullYear() + pad(endD.getUTCMonth() + 1) + pad(endD.getUTCDate()) + "T" + pad(endD.getUTCHours()) + pad(endD.getUTCMinutes()) + "00";
      L.push("DTSTART:" + s, "DTEND:" + e);
    } else {
      L.push("DTSTART;VALUE=DATE:" + start, "DTEND;VALUE=DATE:" + dtend);
    }
    L.push("SUMMARY:" + esc(t.bez));
    L.push("CLASS:PRIVATE"); /* privat – in geteilten Kalendern für andere nicht als Detail sichtbar */
    if (t.notiz) L.push("DESCRIPTION:" + esc(t.notiz));
    const iv = +t.intervallMonate || 0;
    if (iv > 0) L.push(iv % 12 === 0 ? ("RRULE:FREQ=YEARLY;INTERVAL=" + (iv / 12)) : ("RRULE:FREQ=MONTHLY;INTERVAL=" + iv));
    L.push("BEGIN:VALARM", "TRIGGER:-P14D", "ACTION:DISPLAY", "DESCRIPTION:" + esc(t.bez), "END:VALARM", "END:VEVENT");
  });
  L.push("END:VCALENDAR");
  return L.join("\r\n");
}

/* ================= Techem-Abrechnungsimport (Ralf-Vorgabe 2026-07-10) =================
   Liest den Text einer Techem "Heiz-, Warmwasser- und Hausnebenkostenabrechnung"-PDF (client-
   seitig per pdf.js extrahiert, siehe techem.js) und leitet daraus NeKoFix-Kostenarten ab – NICHT
   Techems fertigen €-Betrag pro Mieter, sondern dieselben Rohdaten (Gesamtkosten je Position,
   Verteilerschlüssel, Verbrauchsmenge DIESER Einheit), aus denen NeKoFix den Anteil dann selbst
   genauso berechnet wie Techem (schluessel „flaeche"/„verbrauch"/„einheit", siehe nkFaktorFuer).
   Eine einzelne PDF liefert nur die Verbrauchsmenge EINER Einheit – für eine vollständige
   Verteilung müssen alle Einheiten-PDFs nacheinander importiert werden (Ralf-Entscheidung
   2026-07-10): der erste Import legt die Positionen an, jeder weitere ergänzt/aktualisiert
   dieselben Positionen (Abgleich über `bez`, siehe techem.js). */

/* Gruppiert Text-Items (bereits auf {str,x,y,w} normalisiert, siehe techem.js) zu Zeilen: sortiert
   nach y (oben→unten) und x (links→rechts); Items mit ähnlichem y (Toleranz tol, Default 3pt)
   gehören zur selben Zeile – Techem legt manche Tabellenzeilen auf zwei leicht versetzte
   Baselines (Wert vs. Mengen-Einheit), ein zu enges Runden würde sie künstlich aufspalten.
   Reine Funktion. */
function nkPdfZeilenAusItems(items, tol) {
  tol = tol == null ? 3 : +tol;
  const pts = (items || []).filter(it => it && it.str != null && String(it.str).trim() !== "");
  const sortiert = pts.slice().sort((a, b) => (b.y - a.y) || (a.x - b.x));
  const zeilen = [];
  let aktuelle = null, aktY = null;
  sortiert.forEach(p => {
    if (aktuelle && Math.abs(p.y - aktY) <= tol) aktuelle.push(p);
    else { aktuelle = [p]; zeilen.push(aktuelle); aktY = p.y; }
  });
  return zeilen.map(zelle => {
    const sortZelle = zelle.slice().sort((a, b) => a.x - b.x);
    let zeile = "", vorherEnde = null;
    sortZelle.forEach(c => {
      if (vorherEnde != null) { const luecke = c.x - vorherEnde; zeile += luecke > 8 ? "  " : (luecke > 2 ? " " : ""); }
      zeile += c.str; vorherEnde = c.x + (+c.w || 0);
    });
    return zeile;
  });
}
/* Divisor-Einheitslabel aus der Techem-Tabelle → NeKoFix-Verteilerschlüssel + Mengen-Einheit.
   Unbekanntes Label → null (Zeile wird verworfen statt geraten). */
function nkTechemSchluesselFuerLabel(label) {
  const l = String(label || "");
  if (l.indexOf("Nutzfläche") >= 0) return { schluessel: "flaeche", einheit: "m²" };
  if (l.indexOf("Nutzeinheiten") >= 0) return { schluessel: "einheit", einheit: "Whg." };
  if (l.indexOf("Kilowatt") >= 0) return { schluessel: "verbrauch", einheit: "kWh" };
  if (l.indexOf("Kubikmeter") >= 0) return { schluessel: "verbrauch", einheit: "m³" };
  return null;
}
/* Techem nennt den Energieträger der Heizung als Klartext (aus "Menge <Energieträger> in
   <Einheit>", s. nkTechemKopfParsen) – hier auf einen NK_ENERGIEARTEN-Key gemappt, damit der
   Heizblock beim Import die richtige Energieart vorbelegen kann. Unbekannter Text -> null (UI muss
   dann die Energieart wie gewohnt manuell abfragen, kein Raten). */
function nkTechemEnergieartKey(traeger, einheit) {
  const t = String(traeger || "").toLowerCase();
  const e = String(einheit || "").toLowerCase();
  if (t.indexOf("erdgas") >= 0) return (e === "kwh") ? "erdgas_kwh" : "erdgas_m3";
  if (t.indexOf("heizöl") >= 0 || t.indexOf("heizoel") >= 0) return "heizoel";
  if (t.indexOf("flüssiggas") >= 0 || t.indexOf("fluessiggas") >= 0) return "fluessiggas";
  if (t.indexOf("pellet") >= 0) return "pellets";
  if (t.indexOf("fernwärme") >= 0 || t.indexOf("fernwaerme") >= 0) return "fernwaerme";
  return null;
}
/* Eine Kostenzeile aus der Tabelle „Gesamtkosten : Gesamteinheiten = Preis je Einheit x Ihre
   Einheiten = Ihre Kosten" (Techem-Seite 1, „Ihr Anteil an den Gesamtkosten") parsen. null, wenn
   die Zeile nicht passt – Zwischensummen ohne Verteilerschlüssel-Angabe (z. B. „zu verteilende
   Kosten", „70% Verbrauchskosten" als Vorstufe) werden bewusst NICHT importiert, weil die
   zugehörige Endzeile weiter unten den bereits vollständig aufgelösten Betrag+Schlüssel liefert. */
function nkTechemZeileParsen(zeile) {
  const NUM = "-?[0-9.]+,[0-9]+";
  const re = new RegExp("^(.+?)\\s+(" + NUM + ")\\s*:\\s*(" + NUM + ")\\s*([^0-9=]+?)\\s*=\\s*(" + NUM + ")\\s*x\\s*(" + NUM + ")\\s*=\\s*(" + NUM + ")\\s*$");
  const m = String(zeile || "").trim().match(re);
  if (!m) return null;
  const info = nkTechemSchluesselFuerLabel(m[4]);
  if (!info) return null;
  return {
    bez: m[1].trim(), gesamtbetrag: nkParseBetrag(m[2]), gesamtmenge: nkParseBetrag(m[3]),
    schluessel: info.schluessel, einheit: info.einheit,
    preisJeEinheit: nkParseBetrag(m[5]), ihreMenge: nkParseBetrag(m[6]), ihreKosten: nkParseBetrag(m[7])
  };
}
/* Kopfdaten (bestmöglich – Techem-Layout variiert leicht, unvollständige Angaben sind kein
   Fehler): Abrechnungszeitraum, „Lage" (Kürzel der Einheit, z. B. „EG", aus der Tabelle „Techem
   Nutzer-Nr. / Lage") und „Ihre Nutzer-Nr.". Dienen nur dem VORSCHLAG für die Einheiten-Zuordnung
   beim Import (mit Rückfrage, falls kein eindeutiger Treffer) – nicht der Kostenberechnung.

   Ralf-Vorgabe 2026-07-11: zusätzlich Mieter-Name, Absender (Vermieter/Hausverwaltung) und dessen
   Bankverbindung sowie den Energieträger der Heizung samt Gebäude-CO2-Werten vorschlagen – anhand
   der beiden echten anonymisierten Testvorlagen verifiziert (nicht erfunden):
   - Mieter-Anrede+Name: Zeile "Frau"/"Herr" (ggf. mit angehängter Nutzer-Nr. aus der Spalte daneben),
     die FOLGENDE Zeile ist der Name im Format "Nachname, Vorname".
   - Absender (Vermieter/Hausverwaltung): die Zeilen VOR "Techem Energy Services..." – erste Zeile
     Name, restliche Zeilen Anschrift.
   - Bankverbindung: eigener Abschnitt mit Label-Zeilen "Kontoinhaber : X" und
     "Int. Bankbezeichnung (IBAN) : Y" (IBAN-Erkennung robust gegen Leerzeichen mitten im Label,
     da eine der beiden Testvorlagen dort unregelmäßig umbricht).
   - Energieträger: Zeile "Menge <Energieträger> in <Einheit>" aus der Verbrauchsanalyse-Seite.
   - Gebäude-CO2: Gesamt-kg aus der Klammer "(NNN,N kg CO2 : ... m²)" und Gesamt-Kosten aus
     "Die CO2-Abgabe beträgt NNN,NN EUR". */
function nkTechemKopfParsen(zeilen) {
  let lage = "", nutzerNr = "", mieterName = "", anrede = "", absenderName = "", absenderAnschrift = "",
    kontoinhaber = "", iban = "", energietraeger = "", co2KgGebaeude = "", co2KostenGebaeude = "";
  const arr = zeilen || [];
  /* Absender (Vermieter/Hausverwaltung) steht in beiden echten Testvorlagen als erste Zeile (Name),
     gefolgt von 2 Anschriftzeilen (Straße, PLZ+Ort) – VOR dem übrigen Kopfbereich ("Heiz-,
     Warmwasser...", "Erstellt am" etc., die durch Spaltenüberlagerung in derselben Zeilenhöhe
     landen). Fester kleiner Suchbereich statt Ankern an einer weiter entfernten Zeile, da deren
     Index je nach Adresslänge variiert. */
  if (String(arr[0] || "").trim()) {
    absenderName = String(arr[0] || "").trim();
    const stop = /^(Heiz-,|nebenkostenabrechnung|Erstellt am)/;
    for (let i = 1; i < 4 && i < arr.length; i++) {
      const zi = String(arr[i] || "").trim();
      if (!zi || stop.test(zi)) break;
      absenderAnschrift = absenderAnschrift ? (absenderAnschrift + ", " + zi) : zi;
    }
  }
  /* Ralf-Vorgabe 2026-07-10 (Fund beim Testen mit der echten Vorlage): NUR den ERSTEN Treffer
     nehmen, nicht überschreiben lassen – die PDF enthält oft ein zweites, anders aufgebautes
     Dokument (z. B. Techems "Verbrauchsanalyse" nach der eigentlichen Abrechnung), dessen
     Kopfzeilen-Spalten anders angeordnet sind und sonst die korrekte Seite-1-Erkennung mit einem
     Adressfragment überschreiben würden. Gilt auch für die neuen Felder unten. Anders als die
     ursprüngliche Schleife (die wegen des i+1-Lookaheads bei "arr.length-1" endete) muss hier auch
     die LETZTE Zeile geprüft werden – sonst würde z. B. eine ganz am Dateiende stehende IBAN-Zeile
     übersehen (Fund beim Testen mit einer 4-zeiligen Bankverbindungs-Fixture). */
  for (let i = 0; i < arr.length; i++) {
    const z = String(arr[i] || "");
    if (!lage && /Techem Nutzer-Nr\..*Lage/.test(z)) {
      const spalten = String(arr[i + 1] || "").trim().split(/\s{2,}/);
      if (spalten.length) lage = spalten[spalten.length - 1].trim();
    }
    if (!nutzerNr && /Ihre Nutzer-Nr\..*Techem Nutzer-Nr\./.test(z)) {
      const spalten = String(arr[i + 1] || "").trim().split(/\s{2,}/);
      if (spalten.length >= 2) nutzerNr = spalten[spalten.length - 2].trim();
    }
    if (!mieterName) {
      const am = z.match(/^(Frau|Herr)\b/);
      if (am) { anrede = am[1] === "Frau" ? "frau" : "herr";
        const nm = String(arr[i + 1] || "").trim().match(/^([^,]+),\s*(.+)$/);
        mieterName = nm ? (nm[2].trim() + " " + nm[1].trim()) : String(arr[i + 1] || "").trim();
      }
    }
    if (!kontoinhaber && /^Kontoinhaber\s*:/.test(z)) kontoinhaber = z.replace(/^Kontoinhaber\s*:\s*/, "").trim();
    if (!iban && /IBAN/i.test(z.replace(/\s+/g, "")) && z.indexOf(":") >= 0) iban = z.slice(z.indexOf(":") + 1).trim();
    if (!energietraeger) {
      const em = z.match(/^Menge\s+(\S+)\s+in\s+(\S+)/i);
      if (em) energietraeger = em[1].trim();
    }
  }
  /* US-183: „Nutzungszeitraum" = Zeit dieses Mieters, der Abrechnungszeitraum gilt für das ganze Haus. */
  const ni = arr.findIndex(z => /Nutzungszeitraum/.test(z)), nutz = ni < 0 ? null : arr.slice(ni, ni + 3).join("\n").match(/(\d{2}\.\d{2}\.\d{4})\s*-\s*(\d{2}\.\d{2}\.\d{4})/);
  const text = arr.join("\n");
  const zeitraum = text.match(/(\d{2}\.\d{2}\.\d{4})\s*-\s*(\d{2}\.\d{2}\.\d{4})/);
  const co2Kg = text.match(/\(([\d.,]+)\s*kg\s*CO\s*2\s*:/i);
  if (co2Kg) co2KgGebaeude = nkParseBetrag(co2Kg[1]);
  const co2Kosten = text.match(/CO\s*2\s*-\s*Abgabe beträgt\s+([\d.,]+)\s*EUR/i);
  if (co2Kosten) co2KostenGebaeude = nkParseBetrag(co2Kosten[1]);
  /* Ralf-Vorgabe 2026-07-13 (Fund anhand einer echten Techem-Abrechnung, Seite "Verteilung des
     Anteils an der CO2-Abgabe"): die Gebäude-CO2-Abgabe wird von Techem selbst gebäudeweit auf
     Heizung/Warmwasser aufgeteilt (hier 87,75 %/12,25 %) – unabhängig vom Mieter-/Vermieteranteil,
     bei jedem Mieter dieselben zwei Werte. Ohne diese Aufteilung würde der Import (s. techem.js
     techemUebernehmen) die komplette Gebäude-CO2 fälschlich nur dem Heizungs-Block zuordnen und
     Warmwasser ginge beim CO2-Kostenaufteilungsgesetz-Abzug leer aus. */
  let co2AnteilHeizungProzent = "", co2AnteilWarmwasserProzent = "";
  const co2AnteilH = text.match(/([\d.,]+)\s*%\s*für\s+Heizung\b/i);
  if (co2AnteilH) co2AnteilHeizungProzent = nkParseBetrag(co2AnteilH[1]);
  const co2AnteilW = text.match(/([\d.,]+)\s*%\s*für\s+Warmwasser\b/i);
  if (co2AnteilW) co2AnteilWarmwasserProzent = nkParseBetrag(co2AnteilW[1]);
  return {
    von: zeitraum ? nkParseDatumDE(zeitraum[1]) : "", bis: zeitraum ? nkParseDatumDE(zeitraum[2]) : "",
    nvon: nutz ? nkParseDatumDE(nutz[1]) : "", nbis: nutz ? nkParseDatumDE(nutz[2]) : "",
    lage: lage, nutzerNr: nutzerNr, mieterName: mieterName, anrede: anrede,
    absenderName: absenderName, absenderAnschrift: absenderAnschrift,
    kontoinhaber: kontoinhaber, iban: iban, energietraeger: energietraeger,
    co2KgGebaeude: co2KgGebaeude, co2KostenGebaeude: co2KostenGebaeude,
    co2AnteilHeizungProzent: co2AnteilHeizungProzent, co2AnteilWarmwasserProzent: co2AnteilWarmwasserProzent
  };
}
/* Gesamter Techem-Beleg: Kopfdaten + Kostenpositionen. `zeilen` = alle Seiten hintereinander
   (Reihenfolge relevant für die Rubrik-Zuordnung: jede Position übernimmt die zuletzt gesehene
   Rubrik-Überschrift „Heizkosten"/„Warmwasserkosten"/„Kaltwasserkosten"/„Betriebskosten"/
   „Direktkosten"). Reine Funktion. */
function nkTechemAbrechnungParsen(zeilen) {
  const RUBRIK_ZEILE = /^(Heizkosten|Warmwasserkosten|Kaltwasserkosten|Betriebskosten|Direktkosten)(\s+[0-9.]+,[0-9]+)?\s*$/;
  let rubrik = "Sonstige";
  const positionen = [];
  (zeilen || []).forEach(zeile => {
    const z = String(zeile || "").trim();
    const rm = z.match(RUBRIK_ZEILE);
    if (rm) { rubrik = rm[1]; return; }
    const pos = nkTechemZeileParsen(z);
    if (!pos) return;
    /* US-170: stabiler Schlüssel; gleichnamige Zeilen derselben Rubrik werden durchgezählt statt überschrieben */
    const basis = rubrik + "|" + pos.bez, n = positionen.filter(p => p.rubrik === rubrik && p.bez === pos.bez).length;
    positionen.push(Object.assign({ rubrik: rubrik, key: n ? basis + "#" + (n + 1) : basis }, pos));
  });
  return Object.assign({ positionen: positionen, teile: nkTechemTeileParsen(zeilen) }, nkTechemKopfParsen(zeilen));
}
/* ===== US-170: Techem-Kosten nicht doppelt zählen =====
   Jede übernommene Position trägt ihren Schlüssel (k.techem), jede Einheit ihre Techem-Kennung (e.techem). So findet
   ein erneuter Import beides auch nach dem Umbenennen wieder. objekt.techem merkt sich die eingelesenen Abrechnungen
   und die enthaltenen Einzelrechnungen („Kostenaufstellung des gesamten Objektes“). */
const NK_TECHEM_HEIZUNG = "Heizkosten|Heizung";
function nkTechemThema(bez) {
  const b = String(bez || "").toLowerCase();
  if (/haftpflicht|rechtsschutz|schornstein/.test(b)) return null;
  if (/versicherung/.test(b)) return "versicherung";
  if (/grundsteuer/.test(b)) return "grundsteuer";
  if (/niederschlag|regenwasser/.test(b)) return "niederschlag";
  if (/müll|abfall/.test(b)) return "muell";
  if (/stra(ß|ss)enreinigung/.test(b)) return "strasse";
  if (/wartung.*heiz|heiz.*wartung/.test(b)) return "heizwartung";
  if (/heizung|heizkosten|heizöl|brennstoff|erdgas|flüssiggas|\bgas\b|gasabschlag|gasrechnung|gaslieferung|fernwärme|pellet|warmwasser/.test(b)) return "heizung";
  if (/messdienst|abrechnungsservice|verbrauchserfassung|techem/.test(b)) return "messdienst";
  if (/wasser/.test(b)) return "wasser";
  if (/strom|beleuchtung/.test(b)) return "strom";
  return null;
}
/* Einzelrechnungen aus der Kostenaufstellung: { bez, betrag, abschnitt, unter }. Zwischensummen, Abzüge und
   rechnerische Umbuchungen (z. B. „Kaltwasser für Warmwasser“) sind keine Rechnungen und fallen weg. */
function nkTechemTeileParsen(zeilen) {
  const out = []; let an = false, abschnitt = "", unter = "";
  for (const roh of zeilen || []) {
    const z = String(roh || "").trim();
    if (/^Kostenaufstellung des gesamten Objektes/.test(z)) { an = true; continue; }
    if (!an) continue;
    if (/^Zu verteilende Gesamtkosten/.test(z)) break;
    if (/^(Heizungsanlage|Kaltwasserkosten|Betriebskosten|Direktkosten)$/.test(z)) { abschnitt = z; unter = ""; continue; }
    const zahlen = z.match(/-?\d[\d.]*,\d{2}(?!\d)/g);
    if (!zahlen) { if (z) unter = z; continue; }
    const bez = z.slice(0, z.search(/\s-?\d[\d.]*,\d{2,3}(?!\d)|\s\d{2}\.\d{2}\.\d{4}/)).trim();
    const betrag = nkParseBetrag(zahlen[0]);
    if (!bez || !(betrag > 0) || /^(Gesamtkosten|Verbrauch$|Brennstoffkosten|Betriebsstrom|Kaltwasser für Warmwasser|Abwasser aus Warmwasser|CO ?2)/.test(bez)) continue;
    out.push({ bez, betrag, abschnitt, unter });
  }
  return out;
}
function nkTechemKennung(beleg) { return [beleg && beleg.lage, beleg && beleg.nutzerNr].map(x => String(x || "").trim()).join("|"); }
/* Zielpositionen und Einzelrechnungen einer Abrechnung in der Form, in der NeKoFix sie führt. */
function nkTechemInhalt(beleg) {
  const P = (beleg && beleg.positionen) || [], heizen = P.filter(p => p.rubrik === "Heizkosten"), positionen = [];
  if (heizen.some(p => p.schluessel === "verbrauch")) positionen.push({ key: NK_TECHEM_HEIZUNG, bez: "Heizung", betrag: Math.round(heizen.reduce((s, p) => s + p.gesamtbetrag, 0) * 100) / 100 });
  P.filter(p => p.rubrik !== "Heizkosten" || !positionen.length).forEach(p => positionen.push({ key: p.key, bez: p.bez, betrag: p.gesamtbetrag, rubrik: p.rubrik }));
  const nachName = n => positionen.find(p => p.bez === n);
  const teile = ((beleg && beleg.teile) || []).map(t => {
    const ziel = nachName(t.bez) || nachName(t.unter) || (t.abschnitt === "Heizungsanlage" ? positionen.find(p => p.key === NK_TECHEM_HEIZUNG) : null);
    return ziel ? { bez: t.bez, betrag: t.betrag, key: ziel.key } : null;
  }).filter(Boolean);
  return { positionen, teile };
}
function nkTechemPositionIndex(kosten, key) {
  const K = kosten || [], i = K.findIndex(k => k.techem === key);
  if (i >= 0) return i;
  if (key === NK_TECHEM_HEIZUNG) return K.findIndex(k => !k.techem && k.typ === "heizung" && k.bez === "Heizung");
  return K.findIndex(k => !k.techem && k.typ !== "heizung" && nkRubrik(k) + "|" + k.bez === key);
}
/* Welche Einheit gehört zur Abrechnung? Kennung vom letzten Import, sonst Name, sonst identische Verbräuche. */
function nkTechemEinheit(beleg, einheiten, kosten) {
  const E = einheiten || [], kennung = nkTechemKennung(beleg), einer = l => l.length === 1 ? l[0] : null;
  let e = kennung !== "|" && einer(E.filter(x => x.techem === kennung));
  if (e) return { id: e.id, kennung: beleg.lage || beleg.nutzerNr, art: "kennung" };
  for (const k of [beleg.lage, beleg.nutzerNr].filter(Boolean)) {
    e = einer(E.filter(x => String(x.name || "").trim().toLowerCase() === k.trim().toLowerCase()));
    if (e) return { id: e.id, kennung: k, art: "name" };
  }
  const v = beleg.positionen.filter(p => p.schluessel === "verbrauch" && p.ihreMenge > 0)
    .map(p => [(kosten || [])[nkTechemPositionIndex(kosten, p.rubrik === "Heizkosten" ? NK_TECHEM_HEIZUNG : p.key)], p.ihreMenge]).filter(x => x[0]);
  e = v.length >= 2 && einer(E.filter(x => v.every(([k, m]) => Math.abs((+(k.verbrauch || {})[x.id] || 0) - m) < 0.001)));
  return e ? { id: e.id, kennung: beleg.lage || beleg.nutzerNr || "", art: "verbrauch" } : null;
}
function nkTechemFingerprint(beleg) {
  return [nkTechemKennung(beleg), beleg.von, beleg.bis].concat(beleg.positionen.map(p => p.key + "=" + p.gesamtbetrag + "/" + p.ihreMenge)).join(";");
}
/* US-181: Eingetragene Angaben, denen die Abrechnung widerspricht. Vor dem Übernehmen wird danach gefragt, nie still ersetzt.
   Leere Felder, unbestätigte Vorjahresbeträge und bloße Unterschiede der Schreibweise zählen nicht. e = Einheit der Abrechnung
   (fehlt bei einer neuen). Nach dem Mieter fragt der Dialog selbst (nkTechemMieter). Rückgabe [{key, name, art, alt, neu}]; art = text | eur | qm | menge | schluessel | energie | co2. */
function nkTechemAbweichungen(beleg, s, e) {
  const out = [], Z = s.zahlung || {}, voll = v => !!String(v == null ? "" : v).trim();
  const text = (key, name, alt, neu, norm) => { if (voll(alt) && voll(neu) && norm(alt) !== norm(neu)) out.push({ key, name, art: "text", alt: String(alt).trim(), neu: String(neu).trim() }); };
  const zahl = (key, name, art, alt, neu, tol) => { if (+alt && Math.abs(+alt - (+neu || 0)) > tol) out.push({ key, name, art, alt: +alt, neu: +neu || 0 }); };
  text("empfaenger", "Vermieter", Z.empfaenger, beleg.kontoinhaber || beleg.absenderName, nkNormName);
  text("anschrift", "Anschrift des Vermieters", Z.anschrift, beleg.absenderAnschrift, nkNormName);
  if (nkIbanGueltig(beleg.iban)) /* geschwärzt oder falsch gelesen: die eingetragene bleibt ohne Rückfrage */ text("iban", "IBAN", nkFmtIban(Z.iban), nkFmtIban(beleg.iban), nkNormIban);
  const fl = beleg.positionen.find(p => p.schluessel === "flaeche");
  if (e && fl) zahl("flaeche|" + e.id, "Fläche von „" + e.name + "“", "qm", e.flaeche, fl.ihreMenge, 0.05);
  const heiz = beleg.positionen.filter(p => p.rubrik === "Heizkosten"), block = heiz.find(p => p.schluessel === "verbrauch");
  nkTechemInhalt(beleg).positionen.forEach(x => {
    const k = (s.kosten || [])[nkTechemPositionIndex(s.kosten, x.key)]; if (!k) return;
    const istBlock = x.key === NK_TECHEM_HEIZUNG, p = istBlock ? block : beleg.positionen.find(y => y.key === x.key), n = "„" + k.bez + "“, ";
    if (!k.vorjahr) zahl("betrag|" + x.key, n + "Betrag", "eur", k.betrag, x.betrag, 0.01);
    if (!istBlock && k.schluessel && k.schluessel !== p.schluessel) out.push({ key: "schluessel|" + x.key, name: n + "Verteilerschlüssel", art: "schluessel", alt: k.schluessel, neu: p.schluessel });
    if (!istBlock) text("einheit|" + x.key, n + "Maßeinheit", k.einheit, p.einheit, v => String(v).trim());
    if (p.schluessel === "verbrauch") zahl("gesamtmenge|" + x.key, n + "Gesamtmenge", "menge", k.gesamtmenge, p.gesamtmenge, 0.05);
    if (!istBlock) return;
    const ea = nkTechemEnergieartKey(beleg.energietraeger, p.einheit), c = nkTechemCo2(beleg);
    if (ea && k.energieart && k.energieart !== ea) out.push({ key: "energieart", name: n + "Energieart", art: "energie", alt: k.energieart, neu: ea });
    if (c && (+k.co2Kg || +k.co2Kosten) && (Math.abs((+k.co2Kg || 0) - c.kg) > 0.5 || Math.abs((+k.co2Kosten || 0) - c.kosten) > 0.5)) out.push({ key: "co2", name: n + "CO₂-Angaben", art: "co2", alt: { kg: +k.co2Kg || 0, kosten: +k.co2Kosten || 0 }, neu: c });
  });
  return out;
}
/* Leer oder von der App vergeben („Mieter 1", „Neuer Mieter"): kein eingetragener Name. */
function nkMieterPlatzhalter(name) { return /^(Mieter \d+|Neuer Mieter)?$/.test(String(name || "").trim()); }
/* US-183: Zeitraum des Mieters laut Abrechnung oder laut gemerktem Import; ohne Nutzungszeitraum der der Abrechnung. */
function nkTechemZeit(b) { return b.nvon && b.nbis ? { von: b.nvon, bis: b.nbis } : { von: b.von || "", bis: b.bis || "" }; }
function nkTechemUeberlappt(a, b) { const x = nkTechemZeit(a), y = nkTechemZeit(b); return !(x.von && x.bis && y.von && y.bis) || (x.von <= y.bis && y.von <= x.bis); }
/* US-183: Mieter und Mietzeit der Abrechnung gegen die Einheit prüfen. aktiv = Mietverhältnis, falls sich keins über Name oder
   Zeit findet. Rückgabe { mi, name, von, bis, im (Zeitraum liegt ganz im Abrechnungszeitraum), art, zeit, beide }.
   art: ohne (kein Name erkannt) | leer (noch kein Mieter eingetragen) | gleich | anders. zeit = null oder { von, bis } der bisher
   eingetragenen Mietzeit, wenn die Abrechnung eine andere nennt. beide = Vorschlag für einen Mieterwechsel: { alt, neu }. */
function nkTechemMieter(beleg, e, objekt, aktiv) {
  const o = objekt || {}, mv = (e && e.mv) || [], name = String(beleg.mieterName || "").trim(), { von, bis } = nkTechemZeit(beleg);
  const im = !!(von && bis && o.von && o.bis && von >= o.von && bis <= o.bis), ende = m => nkMvEnde(m, o.bis) || o.bis || "";
  const max = (a, b) => (a || "") > (b || "") ? a : b, min = (a, b) => !a || (b && b < a) ? b : a;
  let mi = name ? mv.findIndex(m => nkNormName(m.mieter) === nkNormName(name)) : -1; const gefunden = mi >= 0;
  if (mi < 0 && im) { let best = 0; mv.forEach((m, i) => { const t = nkUeberlappungTageEinheit({ mv: [{ von, bis }, { von: max(m.von, o.von), bis: ende(m) }] }, o.bis); if (t > best) { best = t; mi = i; } }); }
  if (mi < 0) mi = aktiv >= 0 ? aktiv : mv.length - 1;
  const m = mv[mi]; if (!m) return null;
  const art = !name ? "ohne" : gefunden ? "gleich" : nkMieterPlatzhalter(m.mieter) ? "leer" : "anders";
  const ist = { von: max(m.von, o.von), bis: min(ende(m), o.bis) }, zeit = im && (ist.von !== von || ist.bis !== bis) ? ist : null;
  const alt = { von: m.von || "", bis: ende(m) }; let neu = im ? { von, bis } : { von: "", bis: "" };
  if (im && alt.von <= bis && alt.bis >= von) {
    if (von > o.von && von > alt.von) alt.bis = nkPlusTage(von, -1); else if (bis < o.bis && bis < alt.bis) alt.von = nkPlusTage(bis, 1); else neu = { von: "", bis: "" };
  }
  return { mi, name, von, bis, im, art, zeit, beide: { alt, neu } };
}
/* US-183: Verbrauch je Position (Schlüssel wie k.techem) aus einer Abrechnung. */
function nkTechemMengen(beleg) {
  const out = {}, block = beleg.positionen.some(p => p.rubrik === "Heizkosten" && p.schluessel === "verbrauch");
  beleg.positionen.filter(p => p.schluessel === "verbrauch").forEach(p => { out[block && p.rubrik === "Heizkosten" ? NK_TECHEM_HEIZUNG : p.key] = p.ihreMenge; });
  return out;
}
/* Verbrauch einer Einheit = Summe ihrer eingelesenen Abrechnungen (mehrere nur bei Mieterwechsel). null = keine Angabe. */
function nkTechemVerbrauch(importe, einheitId, key) {
  const l = (importe || []).filter(i => i.einheitId === einheitId && i.mengen && i.mengen[key] != null);
  return l.length ? Math.round(l.reduce((s, i) => s + (+i.mengen[key] || 0), 0) * 1e6) / 1e6 : null;
}
/* Gemerkte Importe um eine Abrechnung ergänzen: dieselbe und zeitlich überlappende derselben Einheit werden ersetzt, eine für einen
   anderen Zeitraum bleibt (Mieterwechsel). Älteren Einträgen fehlt der Verbrauch; er steht noch in den Kostenpositionen. */
function nkTechemImporteErgaenzen(importe, kosten, neu) {
  const mit = (importe || []).map(i => i.mengen ? i : Object.assign({}, i, { mengen: Object.fromEntries((kosten || []).filter(k => k.techem && k.verbrauch && k.verbrauch[i.einheitId] != null).map(k => [k.techem, +k.verbrauch[i.einheitId] || 0])) }));
  return neu ? mit.filter(i => i.fp !== neu.fp && !(i.einheitId === neu.einheitId && nkTechemUeberlappt(i, neu))).concat(neu) : mit;
}
/* CO2-Werte des Gebäudes, soweit sie auf die Heizung entfallen; null = keine Angabe. */
function nkTechemCo2(beleg) {
  const roh = beleg.co2AnteilHeizungProzent, anteil = roh !== "" && roh != null ? +roh : 100;
  return (beleg.co2KgGebaeude || beleg.co2KostenGebaeude) && anteil > 0 ? { kg: (+beleg.co2KgGebaeude || 0) * anteil / 100, kosten: (+beleg.co2KostenGebaeude || 0) * anteil / 100 } : null;
}
/* gleich = genau diese Abrechnung ist schon übernommen; ersetzt = andere Abrechnung derselben Einheit; dazu = Abrechnung derselben
   Einheit für eine andere Zeit (Mieterwechsel, US-183);
   zeitraum = eingelesene Abrechnungen mit anderem Zeitraum. */
function nkTechemStatus(beleg, einheitId, techem, einheiten) {
  const importe = ((techem && techem.importe) || []).filter(i => (einheiten || []).some(e => e.id === i.einheitId)), fp = nkTechemFingerprint(beleg);
  return {
    gleich: importe.find(i => i.fp === fp) || null,
    ersetzt: importe.find(i => i.fp !== fp && i.einheitId === einheitId && nkTechemUeberlappt(i, beleg)) || null,
    dazu: importe.find(i => i.fp !== fp && i.einheitId === einheitId && !nkTechemUeberlappt(i, beleg)) || null,
    zeitraum: importe.find(i => i.fp !== fp && (i.von !== beleg.von || i.bis !== beleg.bis)) || null
  };
}
/* Kostenpositionen, die vermutlich schon in der Techem-Abrechnung stecken. sicher = Betrag stimmt auf den Cent und
   die Kostenart widerspricht nicht; sonst nur ähnliche Kostenart (Rückfrage nötig). */
function nkTechemDoppelte(kosten, inhalt, auchGetrennte) {
  if (!inhalt || !(inhalt.positionen || []).length) return [];
  const P = inhalt.positionen, alle = P.concat(inhalt.teile || []);
  const thema = p => p.rubrik === "Warmwasserkosten" ? "heizung" : nkTechemThema(p.bez);
  const out = [], direkt = new Set(P.map(p => nkTechemPositionIndex(kosten, p.key))); /* wird ohnehin an Ort und Stelle aktualisiert */
  (kosten || []).forEach((k, idx) => {
    if (k.techem || direkt.has(idx) || k.ausgeschlossen || (k.techemGetrennt && !auchGetrennte)) return;
    const betraege = [+k.betrag || 0].concat((k.belege || []).map(b => +b.betrag || 0)).filter(b => b >= 1);
    if (!betraege.length) return;
    const t = k.typ === "heizung" ? "heizung" : nkTechemThema(k.bez);
    const gleich = alle.filter(p => betraege.some(b => Math.abs(b - p.betrag) < 0.006)), sicher = gleich.find(p => thema(p) === t);
    const ziel = sicher || (t && alle.find(p => thema(p) === t)) || gleich[0];
    if (!ziel) return;
    out.push({ idx, id: k.id, bez: k.bez, betrag: +k.betrag || 0, key: ziel.key, teil: ziel.bez, teilBetrag: ziel.betrag, zielBez: P.find(p => p.key === ziel.key).bez, sicher: !!sicher, betragGleich: gleich.includes(ziel) });
  });
  return out;
}
/* Ralf-Vorgabe 2026-07-13 (Fund: Testobjekt mit falscher Flächen-Summe berechnete den falschen
   Verteilerschlüssel, s. Session zu "173,5 statt 470,6 m²"): eine Techem-Abrechnung importiert
   immer nur EINE Einheit – die Gesamtfläche/Nutzeinheiten-Anzahl der Liegenschaft steht aber schon
   auf dem ERSTEN Mieter-PDF (`p.gesamtmenge` bei schluessel "flaeche"/"einheit"). Vergleicht das mit
   der im Objekt AKTUELL erfassten Summe (nkTotals) und liefert – nur bei nennenswerter Abweichung
   (Toleranz) – einen Hinweis, wie viel Fläche/wie viele Einheiten noch fehlen. Rein informativ (der
   Import wird dadurch nicht blockiert, s. Ralf-Entscheidung "Plausi-Warnung" statt Override/Sperre).
   Reine Funktion. */
function nkTechemGebaeudeAbweichung(positionen, einheiten) {
  const t = nkTotals(einheiten || []);
  const out = {};
  const flaechenPos = (positionen || []).find(p => p.schluessel === "flaeche");
  if (flaechenPos && (+flaechenPos.gesamtmenge || 0) > 0) {
    const gesamt = +flaechenPos.gesamtmenge;
    if (Math.abs(gesamt - t.flaeche) > 0.5) out.flaeche = { erfasst: t.flaeche, gesamt: gesamt, fehlt: gesamt - t.flaeche };
  }
  const einheitPos = (positionen || []).find(p => p.schluessel === "einheit");
  if (einheitPos && (+einheitPos.gesamtmenge || 0) > 0) {
    const gesamt = +einheitPos.gesamtmenge;
    if (Math.abs(gesamt - t.einheiten) > 0.001) out.einheiten = { erfasst: t.einheiten, gesamt: gesamt, fehlt: gesamt - t.einheiten };
  }
  return out;
}

/* US-136: Standard-Textbausteine für Logo/Textvorlagen in PDFs (Vorbelegung + verfügbare
   Platzhalter je Baustein). gruppe steuert die Akkordeon-Gruppierung in der UI ('nk' =
   Nebenkostenabrechnung, 'mh' = Mieterhöhung Index/Staffel). */
const NK_BRIEFKOPF_TEXTE = [
  { key:"nk_betreff", gruppe:"nk", label:"Betreff", platzhalter:["zeitraum"],
    standard:"Betriebs- und Heizkostenabrechnung {{zeitraum}}" },
  { key:"nk_einleitung", gruppe:"nk", label:"Einleitungssatz", platzhalter:["zeitraum"],
    standard:"anbei erhalten Sie die Betriebs- und Heizkostenabrechnung für {{zeitraum}}. Nachstehend finden Sie die Aufstellung der Kosten, Ihren Anteil und die Verrechnung mit den geleisteten Vorauszahlungen." },
  { key:"nk_zahlungsaufforderung", gruppe:"nk", label:"Zahlungsaufforderung", platzhalter:["betrag","frist"],
    standard:"Zahlungsaufforderung: Bitte überweisen Sie die Nachzahlung von {{betrag}} innerhalb von {{frist}} auf folgendes Konto:" },
  { key:"nk_sicherheitshinweis", gruppe:"nk", label:"Sicherheitshinweis Bankverbindung", platzhalter:[],
    standard:"Hinweis zur Sicherheit: Eine Änderung unserer Bankverbindung teilen wir Ihnen ausschließlich schriftlich und niemals unaufgefordert per E-Mail mit. Im Zweifel prüfen Sie die hier genannte Bankverbindung oder fragen Sie unter der angegebenen Kontaktadresse nach." },
  { key:"nk_guthaben", gruppe:"nk", label:"Guthaben-Hinweis", platzhalter:["frist"],
    standard:"Das Guthaben wird Ihnen innerhalb von {{frist}} erstattet." },
  { key:"nk_mietrueckstand_hinweis", gruppe:"nk", label:"Mietrückstand – Hinweistext", platzhalter:[],
    standard:"Für den Abrechnungszeitraum besteht ein offener Mietbetrag, unabhängig von dieser Nebenkostenabrechnung. Er ist nicht Bestandteil der NK-Abrechnung und wird separat geltend gemacht." },
  { key:"nk_mietrueckstand_aufforderung", gruppe:"nk", label:"Mietrückstand – Zahlungsaufforderung", platzhalter:["betrag","frist"],
    standard:"Bitte gleichen Sie den offenen Betrag von {{betrag}} innerhalb von {{frist}} aus." },
  { key:"nk_grussformel", gruppe:"nk", label:"Grußformel", platzhalter:[],
    standard:"Mit freundlichen Grüßen" },
  { key:"mh_betreff_index", gruppe:"mh", label:"Betreff (Index)", platzhalter:[],
    standard:"Mietanpassung nach Indexmietvereinbarung (§ 557b BGB)" },
  { key:"mh_betreff_staffel", gruppe:"mh", label:"Betreff (Staffel)", platzhalter:[],
    standard:"Mietanpassung nach Staffelmietvereinbarung (§ 557a BGB)" },
  { key:"mh_einleitung_index", gruppe:"mh", label:"Einleitungssatz (Index)", platzhalter:[],
    standard:"wie angekündigt, informiere ich Sie hiermit über die vereinbarte Anpassung der Nettokaltmiete nach § 557b BGB." },
  { key:"mh_einleitung_staffel", gruppe:"mh", label:"Einleitungssatz (Staffel)", platzhalter:[],
    standard:"wie angekündigt, informiere ich Sie hiermit über die vertraglich vereinbarte Anpassung der Nettokaltmiete nach § 557a BGB (Staffelmiete)." },
  { key:"mh_dauerauftrag", gruppe:"mh", label:"Dauerauftrag-Hinweis", platzhalter:["datum"],
    standard:"Bitte passen Sie Ihren Dauerauftrag zum {{datum}} entsprechend an." },
  { key:"mh_rueckfragen", gruppe:"mh", label:"Rückfragen-Satz", platzhalter:[],
    standard:"Für Rückfragen stehe ich gerne zur Verfügung." },
  { key:"mh_grussformel", gruppe:"mh", label:"Grußformel", platzhalter:[],
    standard:"Mit freundlichen Grüßen" }
];
function nkBriefkopfTexteListe(){ return NK_BRIEFKOPF_TEXTE; }
function nkBriefkopfStandard(key){ const t=NK_BRIEFKOPF_TEXTE.find(x=>x.key===key); return t?t.standard:""; }
function nkBriefkopfPlatzhalter(key){ const t=NK_BRIEFKOPF_TEXTE.find(x=>x.key===key); return t?t.platzhalter:[]; }
/* Ersetzt {{platzhalter}} im Text durch werte[platzhalter]; unbekannte/fehlende Werte -> leer.
   Reine Funktion (US-136). */
function nkFuellePlatzhalter(text, werte) {
  return String(text || "").replace(/\{\{(\w+)\}\}/g, (m, k) => (werte && k in werte) ? String(werte[k]) : "");
}
/* Welche der `pflicht`-Platzhalter fehlen im (ggf. vom Nutzer bearbeiteten) `text`? Grundlage für
   die sichtbare Warnung in der Textvorlagen-UI. Reine Funktion (US-136). */
function nkPlatzhalterFehlend(pflicht, text) {
  const t = String(text || "");
  return (pflicht || []).filter(k => !t.includes("{{" + k + "}}"));
}
/* Skaliert ein Bild (imgW×imgH) in eine maximale Box (maxW×maxH), Seitenverhältnis erhalten.
   Grundlage für die Logo-Platzierung im PDF-Kopf. Reine Funktion (US-136). */
function nkLogoBox(imgW, imgH, maxW, maxH) {
  imgW = Number(imgW) || 1; imgH = Number(imgH) || 1;
  const scale = Math.min((Number(maxW) || 1) / imgW, (Number(maxH) || 1) / imgH);
  return { w: imgW * scale, h: imgH * scale };
}

/* Due Diligence 2026-11-15: Strukturprüfung einer importierten Objektdatei (JSON), bevor sie in
   den State übernommen wird. Eine fremde/präparierte Datei darf nur reine JSON-Daten in der
   erwarteten Grobstruktur enthalten. Gibt null (ok) oder einen Fehlertext für den Nutzer zurück.
   Ergänzt – ersetzt nicht – das Escaping bei der Ausgabe. */
function nkPruefeObjektImport(d) {
  const istObj = v => v !== null && typeof v === "object" && !Array.isArray(v);
  if (!istObj(d)) return "Datei ist kein gültiges Objekt.";
  if (!Array.isArray(d.einheiten)) return "Datei ist kein gültiges Objekt (es fehlen Einheiten).";
  if (!d.einheiten.every(istObj)) return "Datei enthält ungültige Einheiten.";
  for (const e of d.einheiten) {
    if (e.mv != null && !(Array.isArray(e.mv) && e.mv.every(istObj))) return "Datei enthält ungültige Mietverhältnisse.";
  }
  if (d.kosten != null && !(Array.isArray(d.kosten) && d.kosten.every(istObj))) return "Datei enthält ungültige Kostenpositionen.";
  for (const f of ["objekt", "zahlung"]) if (d[f] != null && !istObj(d[f])) return "Datei enthält einen ungültigen Abschnitt „" + f + "“.";
  /* Rekursiv: nur JSON-Grundtypen, keine Prototyp-Schlüssel, begrenzte Tiefe/Größe. */
  const VERBOTEN = new Set(["__proto__", "constructor", "prototype"]);
  let knoten = 0;
  const pruefe = (v, tiefe) => {
    if (++knoten > 200000) return "Datei ist zu groß.";
    if (tiefe > 30) return "Datei ist zu tief verschachtelt.";
    if (v === null || typeof v === "string" || typeof v === "boolean") return null;
    if (typeof v === "number") return Number.isFinite(v) ? null : "Datei enthält ungültige Zahlen.";
    if (Array.isArray(v)) { for (const x of v) { const f = pruefe(x, tiefe + 1); if (f) return f; } return null; }
    if (typeof v === "object") {
      for (const k of Object.keys(v)) {
        if (VERBOTEN.has(k)) return "Datei enthält unzulässige Schlüssel.";
        const f = pruefe(v[k], tiefe + 1); if (f) return f;
      }
      return null;
    }
    return "Datei enthält unzulässige Datentypen.";
  };
  return pruefe(d, 0);
}

/* US-137: Schema-Version des im Browser gespeicherten Stands und Sicherungsdatei (alle Objekte).
   Eine Sicherungsdatei ist {format, version, erstellt, objekte:[…]}; eine einzelne Objektdatei
   bleibt wie bisher das nackte Objekt. nkSicherungLesen() akzeptiert beides und prüft jedes
   Objekt mit nkPruefeObjektImport(). */
const NK_SCHEMA_VERSION = 1;
const NK_SICHERUNG_FORMAT = "nekofix-sicherung";
function nkSicherungBauen(objekte, erstelltIso) {
  return { format: NK_SICHERUNG_FORMAT, version: NK_SCHEMA_VERSION, erstellt: erstelltIso || "", objekte: (objekte || []).map(nkClone) };
}
function nkSicherungLesen(d) {
  if (d && typeof d === "object" && !Array.isArray(d) && d.format === NK_SICHERUNG_FORMAT) {
    if (!Array.isArray(d.objekte) || !d.objekte.length) return { fehler: "Die Sicherungsdatei enthält keine Objekte." };
    for (let i = 0; i < d.objekte.length; i++) {
      const f = nkPruefeObjektImport(d.objekte[i]);
      if (f) return { fehler: "Sicherungsdatei, Objekt " + (i + 1) + ": " + f };
    }
    return { objekte: d.objekte, sicherung: true };
  }
  const f = nkPruefeObjektImport(d);
  return f ? { fehler: f } : { objekte: [d], sicherung: false };
}
/* US-147: Was passiert beim Start? "laden" = gespeicherten Stand zeigen, "fragen" = erster Start ohne
   Vorgabe, "demo"/"leer" = Vorgabe aus der Adresse (?start=…, Website-Knöpfe). Ein Ladeproblem behält
   das bisherige Verhalten (Beispieldaten anzeigen), damit die Fehlermeldung im Vordergrund steht. */
function nkStartModus(geladen, ladeProblem, startParam) {
  if (geladen) return "laden";
  if (startParam === "leer") return "leer";
  return (startParam === "demo" || ladeProblem) ? "demo" : "fragen";
}
/* US-144: Umgebung aus dem Hostnamen ableiten. Nur die ausdrücklich genannten Adressen gelten als
   Live – jede unbekannte Adresse ist im Zweifel eine Testinstanz, damit eine neue Test-Adresse nie
   unbemerkt wie das Live-System aussieht. */
const NK_LIVE_HOSTS = ["app.nekofix.de"];
function nkUmgebung(hostname) {
  const h = String(hostname || "").toLowerCase().replace(/\.$/, "");
  if (NK_LIVE_HOSTS.includes(h)) return "live";
  if (h === "" || h === "localhost" || h.endsWith(".localhost") || h === "127.0.0.1" || h === "[::1]") return "lokal";
  return "test";
}
/* US-176: Wertet eine vom Browser gemeldete Blockierung aus. ziel = nur der Servername (nie die ganze Adresse, sie könnte Daten
   enthalten), "" bei blockiertem Programmcode. erweiterung = eine Browser-Erweiterung hat den Zugriff ausgelöst.
   null = nichts zu melden: Dateien, die eine Erweiterung aus sich selbst lädt, verlassen den Rechner nicht. */
function nkBlockierung(ev) {
  const erw = /^[a-z-]+-extension(:|$)/i, uri = String((ev && ev.blockedURI) || "");
  if (erw.test(uri)) return null;
  let ziel = "";
  try { const u = new URL(uri); if (/^(https?|wss?):$/.test(u.protocol)) ziel = u.host; } catch (e) { /* "inline", "eval", "data" */ }
  return { ziel, erweiterung: erw.test(String((ev && ev.sourceFile) || "")), regel: String((ev && ev.effectiveDirective) || "") };
}
/* US-144: Herkunftsvermerk für geschriebene Objekt-/Sicherungsdateien. Bewusst nur in der Datei und
   nicht im State, sonst gälten alle bestehenden Objekte als „ungespeichert geändert". */
function nkMitHerkunft(d, umgebung) { return Object.assign({ herkunft: umgebung }, d); }
/* US-144: Vermerk vor der Übernahme wieder abtrennen. */
function nkHerkunftTrennen(roh) {
  if (roh === null || typeof roh !== "object" || Array.isArray(roh)) return { herkunft: null, daten: roh };
  const daten = Object.assign({}, roh); delete daten.herkunft;
  return { herkunft: ["live", "test", "lokal"].includes(roh.herkunft) ? roh.herkunft : null, daten };
}
/* US-144: Darf eine Datei dieser Herkunft hier importiert werden? "ok" | "fragen" | "sperren". */
function nkImportRegel(umgebung, herkunft) {
  if (umgebung === "test") return herkunft === "live" ? "sperren" : (herkunft ? "ok" : "fragen");
  if (umgebung === "live") return (herkunft === "test" || herkunft === "lokal") ? "fragen" : "ok";
  return "ok";
}
/* Fälligkeit des Sicherungs-Hinweises: noch nie gesichert oder letzte Sicherung älter als `tage`. */
function nkSicherungFaellig(letzteIso, jetztIso, tage) {
  const t = (tage == null) ? 30 : tage;
  if (!letzteIso) return true;
  const a = Date.parse(letzteIso), b = Date.parse(jetztIso);
  if (!isFinite(a) || !isFinite(b)) return true;
  return (b - a) > t * 86400000;
}

/* US-173: Ist ein Objekt inhaltlich noch genau die Vorlage (leeres Objekt oder Beispieldaten)? Dann gibt es nichts zu sichern.
   Verglichen wird der Inhalt ohne IDs, Name und Adresse. */
function nkObjektUnberuehrt(d, vorlage) {
  const ohneId = v => Array.isArray(v) ? v.map(ohneId) : (v && typeof v === "object") ? Object.keys(v).filter(k => k !== "id" && v[k] !== undefined).sort().reduce((o, k) => { o[k] = ohneId(v[k]); return o; }, {}) : v;
  const kern = x => JSON.stringify(ohneId({ e: x.einheiten || [], k: x.kosten || [], a: x.ausgaben || [], z: x.zahlung || {}, u: ((x.objekt || {}).umsaetze || []) }));
  return !!d && !!vorlage && kern(d) === kern(vorlage);
}
/* US-173: Welche Objekte sind nicht (oder nicht mehr aktuell) als Datei gesichert? liste: [{name, unberuehrt, sig, stand:{am,sig}|null}].
   Entspricht der Inhalt der letzten Datei, ist er gesichert, egal wie alt sie ist. Geänderte Stände fallen nach `tage` auf. */
function nkUngesichert(liste, jetztIso, tage) {
  return (liste || []).filter(x => !x.unberuehrt && !(x.stand && x.stand.sig === x.sig) && nkSicherungFaellig(x.stand && x.stand.am, jetztIso, tage))
    .map(x => ({ name: x.name, nie: !(x.stand && x.stand.am) }));
}

/* Export nur in Node (für die Tests); im Browser wird dieser Block ignoriert,
   und die Funktionen stehen global zur Verfügung.
   Eine Funktion pro Zeile (mit Komma am Ende) – das entschärft Merge-Konflikte beim
   Hinzufügen neuer Funktionen. */
if (typeof module !== "undefined" && module.exports) {
  module.exports = {
    nkObjektUnberuehrt,
    nkUngesichert,
    nkBelegTextErkennen,
    nkBelegXmlErkennen,
    nkBelegWerte,
    nkBelegSumme,
    nkBelegZieljahr,
    nkPapierkorbEintrag,
    nkPapierkorbZiel,
    nkPapierkorbHerkunft,
    NK_ABLAGE,
    nkAblagePfad,
    nkAblageStandardOrdner,
    nkBelegDateinameNeu,
    nkFreierDateiname,
    nkEingangDateiRelevant,
    nkKontoauszugInfo, nkAuszugFehlt, nkMonateText,
    nkObjektBelegHashes,
    nkEingangKlassifizieren,
    nkObjektJahrgaenge,
    nkEingangVorschlag,
    NK_SCHEMA_VERSION,
    NK_SICHERUNG_FORMAT,
    nkSicherungBauen,
    nkSicherungLesen,
    nkSicherungFaellig,
    nkPruefeObjektImport,
    nkStartModus,
    nkAufgaben,
    nkAufgabenErgaenzen,
    nkUmgebung,
    nkBlockierung,
    nkNamePasst,
    nkBelegeZuUmsaetzen,
    nkBelegListe,
    nkUmsaetzeErgaenzen,
    nkErstattungsHinweis,
    nkObjektFarben,
    nkKontoPruefung,
    nkBelegDifferenzen, nkPositionDifferenz, nkBelegVorschlaege, nkSteuerListe,
    nkRegelKostenartUmbenennen,
    nkMitHerkunft,
    nkHerkunftTrennen,
    nkImportRegel,
    nkFreischaltKey,
    nkFreischaltCode,
    nkFreischaltGueltig,
    nkFertigMoment,
    nkJahresverlauf,
    nkTotals,
    nkFactor,
    nkAnteilOf,
    nkCentRund,
    nkSummenZeilen,
    nkDatum,
    nkRestcents,
    nkCentVerteilung,
    nkHeizBlockMieterProzent,
    nkLineItemsFor,
    nkOwnerOverview,
    nkVorschlagSchluessel,
    NK_RUBRIKEN,
    nkRubrikenListe,
    nkArrMove,
    nkListeEinsortieren,
    nkRubrik,
    nkSchluesselEinheit,
    NK_P35A,
    NK_P35A_STEUERJAHR,
    nkP35aKategorieVorschlag,
    nkP35aKategorie,
    nkUmlageInfo,
    nkVorauszahlungGesamt,
    nkVorschlagVorauszahlung,
    nkTageInklusive,
    nkUeberlappungsTage,
    nkUeberlappungTageEinheit,
    nkMvEnde,
    nkZeitanteil,
    nkNaechsteEinheitName,
    nkParseState,
    nkUngeprueftAnzahl,
    nkNetto,
    nkVorschlagVorsteuer,
    nkMieterBetrag,
    nkSollMonat,
    nkSollTeile,
    nkStellStart, nkStellListe, nkStellAm, nkStellSetzen, nkStellText, nkStellAendern, nkSollLive, nkVerlauf, nkVorausBis, nkMvInJahr,
    nkMietrueckstand,
    nkMonatNK, nkVorausListe, nkVorausAm, nkVorausStand, nkVorausSumme, nkVorausAendern,
    nkAktiveMonate,
    nkBaldFaellig,
    nkPlausibilitaet,
    nkPlusJahr,
    nkZeitraumMonate,
    nkAbrechnungsSig,
    nkObjektJahr,
    nkFindVorjahr,
    nkUmsatzKey,
    nkJahrVon,
    nkJahrName,
    nkJahrZeitraum,
    nkJahrgaengeDesObjekts,
    nkAusgabenListe,
    nkAusgabenAuswahl,
    nkExportBelege,
    nkCrc32,
    nkZip,
    nkVorjahrKostenMap,
    nkVorjahrEinheit,
    nkVorjahrVmonat,
    nkVorjahrMv,
    nkVorjahrHeizblock,
    nkVorjahrUebernehmen,
    nkEndeUnklar,
    nkMvMonate,
    nkMvImZeitraum,
    nkVorausAbweichungen,
    NK_WECHSEL_PHASEN,
    nkWechselStandard,
    nkWechselListen,
    nkWechselNeu,
    nkPlusTage,
    nkWechselAlt,
    nkWechselDaten,
    nkWechselFaellig,
    nkWechselPunkte,
    nkWechselFehler,
    nkFrueherBelegt, nkFrueherFehler,
    nkSchildMass,
    nkMonatMapFuerZeitraum,
    nkOffeneVorjahrKosten,
    nkObjekteGruppieren,
    nkDedupeObjekte,
    nkMieterAbrechnung,
    nkObjektAbrechnung,
    nkEsc,
    NK_UST_SATZ,
    NK_LEERSTAND_EPS,
    nkFmtBetrag,
    nkParseBetrag,
    nkFmtZahl, nkFmtFeld, nkZahlLesen, nkTausenderSprung, nkTausenderVerdacht, nkPunkteNachziehen,
    nkFmtIban,
    nkSplitAdresse,
    nkJoinAdresse,
    nkTeilnahme,
    nkFaktorFuer,
    nkVerbrauchSumme,
    nkVerbrauchGesamt,
    nkAusschlussNamen,
    NK_ENERGIEARTEN,
    nkEnergieart,
    nkMengeZuKwh,
    nkHeizkosten,
    nkColLetter,
    nkDokSegment,
    nkDokPfadObjekt,
    nkEurProQm,
    nkVerbrauchAusreisser, nkVerbrauchErfasst, nkVerbrauchLuecke, nkJahreswerteLeeren, nkCo2Fehlt, nkArbeitskostenOffen,
    nkEurProKwh,
    nkHeizGrundProzent,
    nkHeizSplitAktiv,
    nkExpandHeizSplit,
    nkHeizOhneVerbrauch,
    nkBeheizteFlaeche,
    nkKleinrepWarnungen,
    nkIbanGueltig,
    nkGiroCode,
    nkAnrede,
    NK_CO2_STUFEN,
    nkSpezCo2,
    nkCo2Stufe,
    nkCo2StufeProzent,
    nkCo2Vermieterprozent,
    nkCo2KgSumme,
    nkCo2Erklaerung,
    nkCo2VermieterHinweis,
    NK_INDEX_MIN_JAHRE,
    nkPlusJahre,
    nkIndexFrequenzGueltig,
    nkIndexErhoehungsbetrag,
    nkIndexNeueMiete,
    nkIndexAktuelleMiete,
    nkIndexNaechsteAnpassung,
    nkIndexFaellig,
    nkIndexVerwendeterMonat,
    nkIndexAnpassungLoeschen,
    nkIndexBasisMonat,
    nkStaffelNeueMiete,
    nkStichtage,
    nkStaffelPlan,
    nkStaffelMieteAm,
    nkMitteilungsfrist,
    nkMonatDE, nkIndexStart, nkIndexStichtag, nkIndexWirkungsdatum, nkIndexFristen, nkIndexBeginn, nkChronikMiete, nkChronikInMietentwicklung, nkMietentwicklung,
    nkIndexMieteAm,
    nkMieteAm,
    nkMieterAm, nkMieterStaffel,
    nkMieteListe,
    nkMieteStufen,
    nkMieteHeute,
    nkMieteAendern,
    nkZahlStatus,
    nkClone,
    nkSig,
    nkHistCoalesce,
    nkNameAusDateiname,
    nkObjektDateiname,
    nkJahrgangIds,
    nkTechemAbweichungen,
    nkTechemCo2,
    nkMieterPlatzhalter,
    nkTechemMieter,
    nkTechemMengen,
    nkTechemVerbrauch,
    nkTechemImporteErgaenzen,
    nkPfadText, nkZielPrivat,
    nkProzentDelta,
    nkNormName,
    nkParseDatumDE,
    nkParseDatumCsv,
    nkCsvText,
    nkFpLang,
    nkParseUmsatzCsv,
    nkVorsortierung,
    nkNormIban,
    nkRegelSchluessel,
    nkRegelText,
    nkMieterVorschlag,
    nkTextVorschlag,
    nkZielVorschlaege,
    nkMatchRegel,
    nkRegelUpsert,
    nkUmsatzFingerprint,
    nkSchonUebernommen,
    nkMonatAusZweck, nkMonatImZweck, nkMieteZuordnen, nkPlanMieten, nkSollAm, nkErhaltenAm, nkMietstand,
    nkMonatZu, nkSonderSumme, nkSonderSetzen, nkSonderNeueId, nkSonderZwilling, nkSonderAusBuchung, nkSonderEntfernen, nkSonderHinweise,
    nkImportPlan,
    nkPlusMonate,
    nkTerminAmpel,
    nkTageBis,
    nkTageFarbe,
    nkTageLabel,
    nkMigrateAnkuendigungen,
    nkIstAngekuendigt,
    nkAnkVerschicktAm,
    nkAnkSnapshot,
    nkMieterhoehungTermine,
    nkRwmTermine,
    nkChronikNaechsteOffene,
    nkTermineGesamt,
    nkTerminIcs,
    NK_TERMIN_VORLAGEN,
    NK_TERMIN_ARTEN,
    NK_TERMIN_ARTEN_ALLE,
    nkPdfZeilenAusItems,
    nkTechemSchluesselFuerLabel,
    nkTechemEnergieartKey,
    nkTechemZeileParsen,
    nkTechemKopfParsen,
    nkTechemAbrechnungParsen,
    nkTechemGebaeudeAbweichung,
    nkGebucht,
    nkGebuchtSumme,
    nkUmbuchungen,
    nkAehnlicheBuchungen,
    nkAusgabeZwilling,
    nkBelegZwilling,
    nkBetragHerkunft,
    nkCsvZellen,
    nkIstRueckbuchung,
    NK_BETRAG_MERKER,
    nkBetragSetzen,
    nkBetragBestaetigen,
    nkBelegWerteAnwenden,
    nkBelegEintragen,
    NK_TECHEM_HEIZUNG,
    nkTechemThema,
    nkTechemTeileParsen,
    nkTechemInhalt,
    nkTechemPositionIndex,
    nkTechemEinheit,
    nkTechemFingerprint,
    nkTechemStatus,
    nkTechemDoppelte,
    nkAusgabeNeu,
    nkAusgabeJahrVorschlag,
    nkBelegPfad,
    nkBelegDateiname,
    nkBelegStatus,
    nkBelegDuplikat,
    nkDateiTitelVorschlag,
    nkDatumAusDateiname,
    nkDateiVorschlagAusName,
    nkRegelSetDienstleister,
    NK_BRIEFKOPF_TEXTE,
    nkBriefkopfTexteListe,
    nkBriefkopfStandard,
    nkBriefkopfPlatzhalter,
    nkFuellePlatzhalter,
    nkPlatzhalterFehlend,
    nkLogoBox,
    nkProtokoll,
    NK_INTERESSENT,
    nkInteressentText,
    nkMailto,
    nkGmailUrl,
    nkVorlageFuellen,
    nkVorlageBilden,
    nkFormularPruefen,
    nkZaehlerstand,
    nkZaehlerVergleich,
    nkSchluesselVergleich,
  };
}
