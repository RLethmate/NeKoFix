/* Regressionstests für den Rechenkern (calc.js).
   Ausführen mit:  node --test
   Hinweis: Namespace-Import (calc.*) – so muss diese Zeile beim Hinzufügen neuer
   Funktionen nicht geändert werden (vermeidet wiederkehrende Merge-Konflikte). */

const { test } = require("node:test");
const assert = require("node:assert/strict");
const calc = require("./calc.js");

const einheiten = [
  { flaeche: 70, personen: 2, voraus: 1800 },
  { flaeche: 85, personen: 3, voraus: 2100 },
  { flaeche: 60, personen: 1, voraus: 1500 }
];
const kosten = [
  { bez: "Grundsteuer", betrag: 1200, schluessel: "flaeche" },
  { bez: "Wasser",      betrag: 1600, schluessel: "person" },
  { bez: "Müll",        betrag: 900,  schluessel: "einheit" }
];

test("totals summiert Fläche, Personen und Einheiten", () => {
  const t = calc.nkTotals(einheiten);
  assert.equal(t.flaeche, 215);
  assert.equal(t.personen, 6);
  assert.equal(t.einheiten, 3);
});

test("factor verteilt nach Fläche", () => {
  const t = calc.nkTotals(einheiten);
  assert.ok(Math.abs(calc.nkFactor(einheiten[0], "flaeche", t) - 70 / 215) < 1e-9);
});

test("factor verteilt nach Personen", () => {
  const t = calc.nkTotals(einheiten);
  assert.ok(Math.abs(calc.nkFactor(einheiten[1], "person", t) - 3 / 6) < 1e-9);
});

test("factor verteilt nach Einheit", () => {
  const t = calc.nkTotals(einheiten);
  assert.ok(Math.abs(calc.nkFactor(einheiten[2], "einheit", t) - 1 / 3) < 1e-9);
});

test("jede Position wird vollständig (zu 100 %) verteilt", () => {
  const t = calc.nkTotals(einheiten);
  for (const k of kosten) {
    const summe = einheiten.reduce((s, e) => s + (+k.betrag) * calc.nkFactor(e, k.schluessel, t), 0);
    assert.ok(Math.abs(summe - k.betrag) < 1e-6, `Position ${k.bez} nicht vollständig verteilt`);
  }
});

test("Summe aller Mieteranteile entspricht der Summe aller Kosten", () => {
  const gesamtKosten = kosten.reduce((s, k) => s + k.betrag, 0);
  const gesamtAnteile = einheiten.reduce((s, e) => s + calc.nkAnteilOf(e, kosten, einheiten), 0);
  assert.ok(Math.abs(gesamtAnteile - gesamtKosten) < 1e-6);
});

test("lineItemsFor liefert je Kostenart eine Zeile mit korrektem Anteil", () => {
  const items = calc.nkLineItemsFor(einheiten[0], kosten, einheiten);
  assert.equal(items.length, kosten.length);
  const muell = items.find(i => i.schluessel === "einheit"); // 900 / 3 = 300
  assert.ok(Math.abs(muell.anteil - 300) < 1e-9);
});

test("Einheiten-Teilnahme je Kostenart (US-50)", () => {
  const einheiten = [
    { id:1, name:"EG",   flaeche:100, personen:2, mv:[] },
    { id:2, name:"1.OG", flaeche:100, personen:2, mv:[] }
  ];
  // Aufzug 1000 €, nach Fläche, EG (id 1) ausgeschlossen → vollständig auf 1.OG
  const aufzug = [{ bez:"Aufzug", betrag:1000, schluessel:"flaeche", ausgeschlossen:[1] }];
  assert.equal(calc.nkAnteilOf(einheiten[0], aufzug, einheiten), 0);
  assert.ok(Math.abs(calc.nkAnteilOf(einheiten[1], aufzug, einheiten) - 1000) < 1e-9);
  // Summe der Anteile = Kosten (voll auf Teilnehmer verteilt)
  const summe = einheiten.reduce((s,e)=>s+calc.nkAnteilOf(e,aufzug,einheiten),0);
  assert.ok(Math.abs(summe - 1000) < 1e-9);
  // Helfer
  assert.equal(calc.nkTeilnahme(einheiten[0], aufzug[0]), false);
  assert.equal(calc.nkTeilnahme(einheiten[1], aufzug[0]), true);
  assert.deepEqual(calc.nkAusschlussNamen(aufzug[0], einheiten), ["EG"]);
  // Ohne Ausschluss → normale Verteilung (je 500)
  const alle = [{ bez:"Grundsteuer", betrag:1000, schluessel:"flaeche" }];
  assert.ok(Math.abs(calc.nkAnteilOf(einheiten[0], alle, einheiten) - 500) < 1e-9);
  assert.deepEqual(calc.nkAusschlussNamen(alle[0], einheiten), []);
});

test("Direktkosten: 100 % auf eine Einheit (US-22)", () => {
  const einheiten = [
    { id:1, name:"EG",   flaeche:100, personen:2, mv:[] },
    { id:2, name:"1.OG", flaeche:100, personen:2, mv:[] }
  ];
  const k = [{ bez:"Reparatur EG-Fenster", betrag:300, schluessel:"direkt", direktEinheit:1 }];
  assert.equal(calc.nkAnteilOf(einheiten[0], k, einheiten), 300);
  assert.equal(calc.nkAnteilOf(einheiten[1], k, einheiten), 0);
  assert.equal(calc.nkFaktorFuer(einheiten[0], k[0], einheiten), 1);
  assert.equal(calc.nkFaktorFuer(einheiten[1], k[0], einheiten), 0);
  // Summe = Kosten (vollständig der Zieleinheit zugeordnet)
  const summe = einheiten.reduce((s,e)=>s+calc.nkAnteilOf(e,k,einheiten),0);
  assert.equal(summe, 300);
});

test("Heizung: Menge→kWh, Kosten und Energiearten (US-05)", () => {
  assert.equal(calc.nkMengeZuKwh(1000, 10), 10000);   // 1000 l Öl × 10 kWh/l
  assert.equal(calc.nkMengeZuKwh(0, 10), 0);
  assert.equal(calc.nkHeizkosten(1000, 0.9), 900);    // 1000 l × 0,90 €/l
  assert.equal(calc.nkHeizkosten(0, 0.9), 0);
  const oel = calc.nkEnergieart("heizoel");
  assert.equal(oel.einheit, "l"); assert.equal(oel.hi, 10); assert.equal(oel.fossil, true);
  assert.equal(calc.nkEnergieart("strom_wp").fossil, false);
  assert.equal(calc.nkEnergieart("strom_wp").faktorTyp, "jaz");   // Wärmepumpe → Arbeitszahl
  assert.equal(calc.nkEnergieart("erdgas_kwh").faktorTyp, "direkt"); // bereits kWh
  assert.equal(calc.nkEnergieart("heizoel").faktorTyp, "hi");
  assert.equal(calc.nkEnergieart("unbekannt").key, "erdgas_kwh"); // Fallback erstes Element
});

test("Heizblock mit Teilzeitraum: Verteilung über Blockperiode (US-06)", () => {
  const objekt={von:"2025-01-01",bis:"2025-12-31"};
  const einheiten=[{id:1,name:"EG",flaeche:100,personen:2,mv:[
    {mieter:"A",von:"2025-01-01",bis:"2025-06-30",voraus:0},
    {mieter:"B",von:"2025-07-01",bis:"2025-12-31",voraus:0}
  ]}];
  // Gas-Block lief nur Jan–Jun → vollständig vom Jan–Jun-Mieter zu tragen
  const kosten=[{bez:"Gas",betrag:600,schluessel:"flaeche",von:"2025-01-01",bis:"2025-06-30"}];
  const mvs=calc.nkObjektAbrechnung(einheiten,kosten,objekt).einheiten[0].mietverhaeltnisse;
  assert.ok(Math.abs(mvs[0].brutto - 600) < 1e-6); // A trägt den ganzen Block
  assert.ok(Math.abs(mvs[1].brutto - 0)   < 1e-6); // B nichts (kein Überlapp)
  // Ohne Teilzeitraum (normale Position) splittet es nach Mietzeit über das Jahr
  const ohne=[{bez:"Grundsteuer",betrag:1000,schluessel:"flaeche"}];
  const mv2=calc.nkObjektAbrechnung(einheiten,ohne,objekt).einheiten[0].mietverhaeltnisse;
  assert.ok(mv2[0].brutto > 400 && mv2[0].brutto < 600);
});

/* Mutationstest-Fund (2026-07-14) + Spec-Konformität (US-06 AC: "leer = ganzer
   Abrechnungszeitraum"): ist nur EINES der beiden Zeitraumfelder gesetzt, muss die Position wie
   eine normale (nicht teilzeitraum-begrenzte) Position über den vollen Mietzeitraum verteilt
   werden, statt mit einem undefinierten Ende zu rechnen. */
test("Position mit nur EINEM gesetzten Zeitraumfeld (von ohne bis) fällt auf die volle Mietzeit zurück", () => {
  const objekt = { von: "2025-01-01", bis: "2025-12-31" };
  const einheiten = [{ id: 1, name: "EG", flaeche: 100, personen: 1, mv: [{ mieter: "A", von: "2025-01-01", bis: "2025-12-31", voraus: 0 }] }];
  const kosten = [{ bez: "Gas", betrag: 600, schluessel: "flaeche", von: "2025-01-01" }]; // bis fehlt
  const mvs = calc.nkObjektAbrechnung(einheiten, kosten, objekt).einheiten[0].mietverhaeltnisse;
  assert.ok(Math.abs(mvs[0].brutto - 600) < 1e-6); // volles Jahr, volle Fläche -> voller Betrag, kein Bruch
});

test("IBAN-Prüfung: Prüfziffer und Länge (US-51)", () => {
  assert.equal(calc.nkIbanGueltig("DE36 0000 0000 0000 0000 00"), true);  // gültige Beispiel-IBAN
  assert.equal(calc.nkIbanGueltig("DE36000000000000000000"), true);       // ohne Leerzeichen
  assert.equal(calc.nkIbanGueltig("DE37 0000 0000 0000 0000 00"), false); // falsche Prüfziffer
  assert.equal(calc.nkIbanGueltig("DE36 0000 0000"), false);              // zu kurz (< 15 Zeichen)
  assert.equal(calc.nkIbanGueltig(""), false);
  assert.equal(calc.nkIbanGueltig("XX12"), false);
});

test("GiroCode-Datensatz EPC069-12 (US-55)", () => {
  const s = calc.nkGiroCode({ empfaenger: "M. Vermieter", iban: "DE36 0000 0000 0000 0000 00", bic: "BICDUMMY", betrag: 1038.01, zweck: "NK EG 2024" });
  const lines = s.split("\n");
  assert.equal(lines[0], "BCD");
  assert.equal(lines[1], "002");
  assert.equal(lines[2], "1");
  assert.equal(lines[3], "SCT");
  assert.equal(lines[4], "BICDUMMY");
  assert.equal(lines[5], "M. Vermieter");
  assert.equal(lines[6], "DE36000000000000000000"); // ohne Leerzeichen
  assert.equal(lines[7], "EUR1038.01");              // Punkt, 2 Nachkommastellen
  assert.equal(lines[10], "NK EG 2024");
  // Kein QR ohne IBAN oder ohne positiven Betrag
  assert.equal(calc.nkGiroCode({ iban: "", betrag: 100 }), "");
  assert.equal(calc.nkGiroCode({ iban: "DE36000000000000000000", betrag: 0 }), "");
});

test("Briefanrede neutral/Herr/Frau (US-53)", () => {
  assert.equal(calc.nkAnrede({mieter:"Nachname_1", anrede:"frau"}), "Sehr geehrte Frau Nachname_1");
  assert.equal(calc.nkAnrede({mieter:"Frau Nachname_1", anrede:"frau"}), "Sehr geehrte Frau Nachname_1"); // kein „Frau Frau"
  assert.equal(calc.nkAnrede({mieter:"Nachname_2", anrede:"herr"}), "Sehr geehrter Herr Nachname_2");
  assert.equal(calc.nkAnrede({mieter:"Familie Nachname_3"}), "Guten Tag Familie Nachname_3"); // neutral
  assert.equal(calc.nkAnrede({mieter:"Herr Nachname_2"}), "Guten Tag Herr Nachname_2");         // neutral: Name unverändert
});

test("leere Einheitenliste führt nicht zu Division durch Null", () => {
  const t = calc.nkTotals([]);
  assert.equal(calc.nkFactor({ flaeche: 50 }, "flaeche", t), 0);
});

test("Eigentümerübersicht: Saldo je Zeile = Anteil minus Vorauszahlung (US-18)", () => {
  const ov = calc.nkOwnerOverview(einheiten, kosten);
  assert.equal(ov.rows.length, einheiten.length);
  ov.rows.forEach((r, i) => {
    assert.ok(Math.abs(r.saldo - (r.anteil - (+einheiten[i].voraus || 0))) < 1e-9);
  });
});

test("Eigentümerübersicht: Summe der Anteile = Summe der Kosten (US-18)", () => {
  const ov = calc.nkOwnerOverview(einheiten, kosten);
  const gesamtKosten = kosten.reduce((s, k) => s + k.betrag, 0);
  assert.ok(Math.abs(ov.totalAnteil - gesamtKosten) < 1e-6);
});

test("Verteilerschlüssel-Vorschlag je Kostenart (US-03)", () => {
  assert.equal(calc.nkVorschlagSchluessel("Grundsteuer"), "flaeche");
  assert.equal(calc.nkVorschlagSchluessel("Wasser / Abwasser"), "person");
  assert.equal(calc.nkVorschlagSchluessel("Müllabfuhr"), "einheit");
  assert.equal(calc.nkVorschlagSchluessel("Heizung & Warmwasser (Messdienst)"), "flaeche");
  assert.equal(calc.nkVorschlagSchluessel("Unbekannte Position"), "flaeche");
});

test("Gesamt-Vorauszahlung = Monatsbetrag × Monate + Einmalzahlung (US-09)", () => {
  assert.equal(calc.nkVorauszahlungGesamt(150, 12, 0), 1800);
  assert.equal(calc.nkVorauszahlungGesamt(150, 12, 200), 2000);
  assert.equal(calc.nkVorauszahlungGesamt(0, 0, 500), 500);
});

test("Vorschlag neuer Monatsbetrag = Anteil ÷ 12, gerundet (US-09)", () => {
  assert.equal(calc.nkVorschlagVorauszahlung(480), 40);
  assert.equal(calc.nkVorschlagVorauszahlung(1800), 150);
  assert.equal(calc.nkVorschlagVorauszahlung(2000), 167);
  assert.equal(calc.nkVorschlagVorauszahlung(0), 0);
});

test("Netto aus Brutto (US-20)", () => {
  assert.ok(Math.abs(calc.nkNetto(119, 19) - 100) < 1e-9);
  assert.ok(Math.abs(calc.nkNetto(107, 7) - 100) < 1e-9);
  assert.equal(calc.nkNetto(100, 0), 100);
});

test("Vorsteuersatz-Vorschlag je Kostenart (US-20)", () => {
  assert.equal(calc.nkVorschlagVorsteuer("Grundsteuer"), 0);
  assert.equal(calc.nkVorschlagVorsteuer("Gebäudeversicherung"), 0);
  assert.equal(calc.nkVorschlagVorsteuer("Müllbeseitigung"), 7);
  assert.equal(calc.nkVorschlagVorsteuer("Hauswart"), 19);
});

test("Mieterbetrag privat vs. gewerblich (US-20)", () => {
  const privat = calc.nkMieterBetrag([{anteil:100},{anteil:50}], false);
  assert.equal(privat.brutto, 150);
  assert.equal(privat.ust, 0);
  // US-99/US-20: Nebenkosten teilen als Nebenleistung den Satz der Vermietung (19 %) – auch eine
  // 7 %-Position (Wasser): Netto herausrechnen, dann 19 % Output-USt aufschlagen.
  const gew = calc.nkMieterBetrag([{anteil:107, vorsteuer:7}], true);
  assert.ok(Math.abs(gew.netto - 100) < 1e-9);
  assert.ok(Math.abs(gew.ust - 19) < 1e-9);     // 19 % auf 100 netto (nicht 7 %)
  assert.ok(Math.abs(gew.brutto - 119) < 1e-9);
  // gemischte Vorsteuersätze: je Position Netto (Vorsteuer raus), dann einheitlich 19 % auf die Summe
  const mix = calc.nkMieterBetrag([{anteil:119, vorsteuer:19},{anteil:107, vorsteuer:7},{anteil:50, vorsteuer:0}], true);
  assert.ok(Math.abs(mix.netto - (100+100+50)) < 1e-9);   // 250 netto
  assert.ok(Math.abs(mix.ust - 250*0.19) < 1e-9);          // 47,50 USt
  assert.ok(Math.abs(mix.brutto - 250*1.19) < 1e-9);
});

test("Anzahl ungeprüfter Belege (US-19)", () => {
  assert.equal(calc.nkUngeprueftAnzahl([{status:"geprueft"},{status:"vorlaeufig"},{}]), 2);
  assert.equal(calc.nkUngeprueftAnzahl([{status:"geprueft"}]), 0);
  assert.equal(calc.nkUngeprueftAnzahl([]), 0);
});

test("State aus JSON laden und prüfen (US-27)", () => {
  assert.ok(calc.nkParseState(JSON.stringify({ objekt:{}, einheiten:[], kosten:[] })));
  assert.equal(calc.nkParseState("kein json"), null);
  assert.equal(calc.nkParseState(JSON.stringify({ foo:1 })), null);
});

test("Plausibilitätsprüfung: bereit / Lücken (US-14)", () => {
  const ok = {
    objekt:{von:"2025-01-01",bis:"2025-12-31"},
    einheiten:[{flaeche:70,personen:2,mv:[{mieter:"A",von:"2025-01-01",bis:"2025-12-31"}]}],
    kosten:[{bez:"Grundsteuer",betrag:1200,schluessel:"flaeche"}],
    zahlung:{iban:"DE36000000000000000000",empfaenger:"V"}
  };
  assert.equal(calc.nkPlausibilitaet(ok).bereit, true);
  const ohneIban = JSON.parse(JSON.stringify(ok)); ohneIban.zahlung.iban = "";
  assert.equal(calc.nkPlausibilitaet(ohneIban).bereit, false);
  const ohneFlaeche = JSON.parse(JSON.stringify(ok)); ohneFlaeche.einheiten[0].flaeche = 0;
  assert.equal(calc.nkPlausibilitaet(ohneFlaeche).bereit, false);
});

test("Überschneidungstage je Einheit (US-47)", () => {
  // 30.06. ist bei beiden enthalten → 1 Tag Überschneidung
  const e1 = { mv:[{von:"2025-01-01",bis:"2025-06-30"},{von:"2025-06-30",bis:"2025-12-31"}] };
  assert.equal(calc.nkUeberlappungTageEinheit(e1), 1);
  // Angrenzend (29.06. / 30.06.) → keine Überschneidung
  const e2 = { mv:[{von:"2025-01-01",bis:"2025-06-29"},{von:"2025-06-30",bis:"2025-12-31"}] };
  assert.equal(calc.nkUeberlappungTageEinheit(e2), 0);
  // Ein Mietverhältnis → 0
  assert.equal(calc.nkUeberlappungTageEinheit({ mv:[{von:"2025-01-01",bis:"2025-12-31"}] }), 0);
});

test("Plausibilität: überschneidende Mietzeiträume als Warnung (US-47)", () => {
  const base = {
    objekt:{von:"2025-01-01",bis:"2025-12-31"},
    einheiten:[{name:"EG",flaeche:70,personen:2,mv:[
      {mieter:"A",von:"2025-01-01",bis:"2025-06-30"},
      {mieter:"B",von:"2025-06-30",bis:"2025-12-31"}   // 1 Tag Überschneidung
    ]}],
    kosten:[{bez:"Grundsteuer",betrag:1200,schluessel:"flaeche"}],
    zahlung:{iban:"DE36000000000000000000",empfaenger:"V"}
  };
  const r = calc.nkPlausibilitaet(base);
  const treffer = r.punkte.find(p => /überschneidende Mietzeiträume/.test(p.text));
  assert.ok(treffer, "Überschneidungs-Warnung erwartet");
  assert.equal(treffer.level, "warn");
  assert.ok(/EG/.test(treffer.text) && /A/.test(treffer.text) && /B/.test(treffer.text) && /1 Tag/.test(treffer.text));
  assert.equal(r.bereit, true); // Warnung blockiert den Versand nicht
  // Angrenzend (kein gemeinsamer Tag) → keine Warnung
  const ohne = JSON.parse(JSON.stringify(base));
  ohne.einheiten[0].mv[0].bis = "2025-06-29";
  assert.ok(!calc.nkPlausibilitaet(ohne).punkte.some(p => /überschneidende Mietzeiträume/.test(p.text)));
});

test("Anpassung bald fällig (US-21)", () => {
  assert.equal(calc.nkBaldFaellig("2026-08-01", "2026-06-12", 3), true);
  assert.equal(calc.nkBaldFaellig("2026-12-01", "2026-06-12", 3), false);
  assert.equal(calc.nkBaldFaellig("2026-01-01", "2026-06-12", 3), false);
  assert.equal(calc.nkBaldFaellig("", "2026-06-12", 3), false);
});

test("Monatliche NK-Vorauszahlung: Monatsbetrag bzw. Jahr ÷ Monate (US-35)", () => {
  assert.equal(calc.nkMonatNK({ vmonat: 150 }), 150);
  assert.equal(calc.nkMonatNK({ voraus: 1800, vmonate: 12 }), 150);
  assert.equal(calc.nkMonatNK({ voraus: 525, vmonate: 3 }), 175);
  assert.equal(calc.nkMonatNK({}), 0);
});

test("Soll-Monatsbetrag = Grundmiete + NK + N×Stellplatz (US-28)", () => {
  assert.equal(calc.nkSollMonat(800, 150, 40), 990);
  assert.equal(calc.nkSollMonat(650, 125, 0), 775);
  assert.equal(calc.nkSollMonat(700, 100, 70), 870);
});

test("Aktive Monate eines Mietverhältnisses (US-28)", () => {
  const a = calc.nkAktiveMonate("2025-01-01", "2025-08-31", "2025-01-01", "2025-12-31");
  assert.equal(a.length, 8);
  assert.equal(a[0], "2025-01");
  assert.equal(a[7], "2025-08");
  const b = calc.nkAktiveMonate("2025-10-01", "2025-12-31", "2025-01-01", "2025-12-31");
  assert.deepEqual(b, ["2025-10","2025-11","2025-12"]);
});

test("Standardname nächste Einheit hochzählen (US-26)", () => {
  assert.equal(calc.nkNaechsteEinheitName(["EG", "1. OG", "2. OG"]), "3. OG");
  assert.equal(calc.nkNaechsteEinheitName(["EG", "1. OG"]), "2. OG");
  assert.equal(calc.nkNaechsteEinheitName(["EG"]), "1. OG");
  assert.equal(calc.nkNaechsteEinheitName([]), "EG");
});

test("Überlappungstage tagesgenau (US-10)", () => {
  assert.equal(calc.nkUeberlappungsTage("2025-01-01", "2025-12-31", "2025-01-01", "2025-12-31"), 365);
  assert.equal(calc.nkUeberlappungsTage("2025-06-01", "2025-06-30", "2025-06-15", "2025-07-15"), 16);
  assert.equal(calc.nkUeberlappungsTage("2024-01-01", "2024-12-31", "2025-01-01", "2025-12-31"), 0);
});

test("Zeitanteil tagesgenau (US-10)", () => {
  assert.ok(Math.abs(calc.nkZeitanteil("2025-01-01", "2025-12-31", "2025-01-01", "2025-12-31") - 1) < 1e-9);
  assert.ok(Math.abs(calc.nkZeitanteil("2025-01-01", "2025-06-30", "2025-01-01", "2025-12-31") - 181 / 365) < 1e-9);
  assert.equal(calc.nkZeitanteil("2024-01-01", "2024-12-31", "2025-01-01", "2025-12-31"), 0);
});

test("Zentrale Konstanten und USt-Berechnung darüber (US-37)", () => {
  assert.equal(calc.NK_UST_SATZ, 19);
  assert.ok(calc.NK_LEERSTAND_EPS > 0 && calc.NK_LEERSTAND_EPS < 0.01);
  const g = calc.nkMieterBetrag([{ anteil: 119, vorsteuer: 19 }], true); // netto 100
  assert.ok(Math.abs(g.ust - 100 * calc.NK_UST_SATZ / 100) < 1e-9);
  assert.ok(Math.abs(g.brutto - (g.netto + g.ust)) < 1e-9);
});

test("Betrag formatieren und parsen, deutsche Schreibweise (US-48)", () => {
  assert.equal(calc.nkFmtBetrag(1000.1), "1.000,10");
  assert.equal(calc.nkFmtBetrag(12345.67), "12.345,67");
  assert.equal(calc.nkFmtBetrag(0), "0,00");
  // Parsen: deutsches Format, US-getipptes Format, leer
  assert.equal(calc.nkParseBetrag("1.000,10"), 1000.1);
  assert.equal(calc.nkParseBetrag("1000,10"), 1000.1);
  assert.equal(calc.nkParseBetrag("12.345,67"), 12345.67);
  assert.equal(calc.nkParseBetrag("70"), 70);
  assert.equal(calc.nkParseBetrag(""), 0);
  // Round-Trip: Anzeige → Parsen ergibt wieder die Zahl
  assert.equal(calc.nkParseBetrag(calc.nkFmtBetrag(1234.5)), 1234.5);
});

test("nkFmtZahl: Tausenderpunkt ohne erzwungene Nachkommastellen (US-121-Nachschliff)", () => {
  assert.equal(calc.nkFmtZahl(1234), "1.234");
  assert.equal(calc.nkFmtZahl(70), "70");
  assert.equal(calc.nkFmtZahl(0), "0");
  assert.equal(calc.nkFmtZahl(1234.5), "1.234,5");
  // Rundtrip mit dem generischen Parser (kein eigener Zahl-Parser nötig)
  assert.equal(calc.nkParseBetrag(calc.nkFmtZahl(12345)), 12345);
});

test("nkFmtIban: 4er-Gruppierung unabhängig von Groß-/Kleinschreibung und Leerzeichen (US-121-Nachschliff)", () => {
  assert.equal(calc.nkFmtIban("DE36000000000000000000"), "DE36 0000 0000 0000 0000 00");
  assert.equal(calc.nkFmtIban("de36 0000 0000 0000 0000 00"), "DE36 0000 0000 0000 0000 00");
  assert.equal(calc.nkFmtIban(""), "");
});

test("nkSplitAdresse/nkJoinAdresse: Straße/PLZ/Ort getrennt eingeben, kombinierte Zeile bleibt gleich (Ralf-Feedback 2026-07-06)", () => {
  assert.deepEqual(calc.nkSplitAdresse("Musterstraße 12, 12345 Musterstadt"), { strasse: "Musterstraße 12", plz: "12345", ort: "Musterstadt" });
  assert.deepEqual(calc.nkSplitAdresse(""), { strasse: "", plz: "", ort: "" });
  assert.deepEqual(calc.nkSplitAdresse("Nur eine Straße ohne Rest"), { strasse: "Nur eine Straße ohne Rest", plz: "", ort: "" });
  assert.equal(calc.nkJoinAdresse("Musterstraße 12", "12345", "Musterstadt"), "Musterstraße 12, 12345 Musterstadt");
  assert.equal(calc.nkJoinAdresse("Musterstraße 12", "", ""), "Musterstraße 12");
  assert.equal(calc.nkJoinAdresse("", "", ""), "");
  // Rundtrip: bestehende kombinierte Adressen (z. B. Altdaten) zerlegen und wieder zusammensetzen ergibt dieselbe Zeile
  const addr = "Musterstraße 12, 12345 Musterstadt";
  const s = calc.nkSplitAdresse(addr);
  assert.equal(calc.nkJoinAdresse(s.strasse, s.plz, s.ort), addr);
});

test("HTML-Escaping von Freitext (US-36)", () => {
  assert.equal(calc.nkEsc("A & B"), "A &amp; B");
  assert.equal(calc.nkEsc("<script>"), "&lt;script&gt;");
  assert.equal(calc.nkEsc('Mü"ller'), "Mü&quot;ller");
  assert.equal(calc.nkEsc("O'Neil"), "O&#39;Neil");
  assert.equal(calc.nkEsc(null), "");
  assert.equal(calc.nkEsc(42), "42");
});

test("Mieterabrechnung: Zeilen, Zeitanteil, gewerblich, Saldo (US-32)", () => {
  const objekt = { von: "2025-01-01", bis: "2025-12-31" };
  const eh = [{ name: "EG", flaeche: 100, personen: 2 }, { name: "OG", flaeche: 100, personen: 2 }];
  const k = [{ bez: "Grundsteuer", betrag: 1000, schluessel: "flaeche", vorsteuer: 0 }];
  // Ganzjährig, privat: Anteil = 50 % von 1000 = 500
  const ab = calc.nkMieterAbrechnung(eh[0], { mieter: "A", von: "2025-01-01", bis: "2025-12-31", voraus: 400 }, k, objekt, eh);
  assert.ok(Math.abs(ab.zeitanteil - 1) < 1e-9);
  assert.ok(Math.abs(ab.zeilen[0].anteil - 500) < 1e-9);
  assert.ok(Math.abs(ab.brutto - 500) < 1e-9);
  assert.ok(Math.abs(ab.saldo - 100) < 1e-9);
  // Gewerblich (19 %): brutto = netto × 1,19
  const g = calc.nkMieterAbrechnung(eh[0], { mieter: "G", gewerblich: true, von: "2025-01-01", bis: "2025-12-31", voraus: 0 }, [{ bez: "Hauswart", betrag: 1190, schluessel: "flaeche", vorsteuer: 19 }], objekt, eh);
  assert.ok(Math.abs(g.netto - 500) < 1e-6);            // 50 % von (1190 netto=1000) = 500
  assert.ok(Math.abs(g.brutto - g.netto * 1.19) < 1e-6);
});

test("Objektabrechnung: Summe inkl. Leerstand, Leerstandanteil (US-32)", () => {
  const objekt = { von: "2025-01-01", bis: "2025-12-31" };
  const einheiten = [
    { name: "EG", flaeche: 100, personen: 2, mv: [{ mieter: "A", von: "2025-01-01", bis: "2025-12-31", voraus: 0 }] },
    { name: "OG", flaeche: 100, personen: 2, mv: [{ mieter: "B", von: "2025-07-02", bis: "2025-12-31", voraus: 0 }] } // ~ halbes Jahr
  ];
  const kosten = [{ bez: "Grundsteuer", betrag: 1000, schluessel: "flaeche", vorsteuer: 0 }];
  const ab = calc.nkObjektAbrechnung(einheiten, kosten, objekt);
  // Voll verteilt: Summe aller Anteile inkl. Leerstand = Gesamtkosten
  assert.ok(Math.abs(ab.summeAnteil - 1000) < 1e-6);
  // OG: ~halbes Jahr belegt → Leerstand ~0,5, Leerstandbetrag ~ 500 × 0,5
  const og = ab.einheiten[1];
  assert.ok(og.leerstandZeitanteil > 0.4 && og.leerstandZeitanteil < 0.6);
  assert.ok(Math.abs(og.leerstandBetrag - og.unitShare * og.leerstandZeitanteil) < 0.01); // US-142: Leerstand in ganzen Cent
  assert.ok(Math.abs(ab.summeSaldo - (ab.summeAnteil - ab.summeVoraus)) < 1e-9);
});

test("Exakte Objekt-Duplikate entfernen, Reihenfolge bleibt (US-30)", () => {
  const a = { objekt: { addr: "X", von: "2025-01-01", bis: "2025-12-31" }, einheiten: [], kosten: [] };
  const a2 = JSON.parse(JSON.stringify(a));
  const b = { objekt: { addr: "X", von: "2026-01-01", bis: "2026-12-31" }, einheiten: [], kosten: [] };
  const res = calc.nkDedupeObjekte([a, a2, b]);
  assert.equal(res.length, 2);
  assert.equal(res[0].objekt.von, "2025-01-01");
  assert.equal(res[1].objekt.von, "2026-01-01");
  assert.equal(calc.nkDedupeObjekte([]).length, 0);
});

test("Datum um ein Jahr verschieben, Schalttag (US-11)", () => {
  assert.equal(calc.nkPlusJahr("2025-01-01"), "2026-01-01");
  assert.equal(calc.nkPlusJahr("2025-12-31"), "2026-12-31");
  assert.equal(calc.nkPlusJahr("2024-02-29"), "2025-02-28");
  assert.equal(calc.nkPlusJahr(""), "");
});

test("Vorjahr übernehmen: Zeitraum +1J, Beträge mit Vorjahreswert vorbelegt+markiert, ausgezogene MV weg (US-11/US-90)", () => {
  const src = {
    objekt: { addr: "Teststr. 1", von: "2025-01-01", bis: "2025-12-31" },
    einheiten: [
      { id: 1, name: "EG", flaeche: 70, personen: 2, mv: [
        { mieter: "Nachname_3", von: "2025-01-01", bis: "2025-12-31", vmonat: 150, vmonate: 12, voraus: 1800, bezahlt: { "2025-01": true } }
      ]},
      { id: 2, name: "1. OG", flaeche: 85, personen: 3, mv: [
        { mieter: "Nachname_1", von: "2025-01-01", bis: "2025-08-31", vmonat: 175, vmonate: 8, voraus: 1400 },
        { mieter: "Nachname_4", von: "2025-10-01", bis: "2025-12-31", vmonat: 175, vmonate: 3, voraus: 525 }
      ]}
    ],
    kosten: [{ bez: "Grundsteuer", betrag: 1200, schluessel: "flaeche" }],
    zahlung: { iban: "DE12", empfaenger: "V" }
  };
  const neu = calc.nkVorjahrUebernehmen(src);
  assert.equal(neu.objekt.von, "2026-01-01");
  assert.equal(neu.objekt.bis, "2026-12-31");
  assert.equal(neu.vorjahr, true);
  assert.equal(neu.kosten[0].betrag, 1200); // US-90: Vorjahreswert vorbelegt (nicht geleert)
  assert.equal(neu.kosten[0].schluessel, "flaeche");
  assert.equal(neu.kosten[0].vorjahr, true); // markiert: noch aktiv zu übernehmen
  assert.equal(neu.einheiten[0].mv.length, 1);
  assert.equal(neu.einheiten[1].mv.length, 1);
  assert.equal(neu.einheiten[1].mv[0].mieter, "Nachname_4");
  assert.equal(neu.einheiten[1].mv[0].von, "2026-01-01");
  assert.equal(neu.einheiten[1].mv[0].bis, "2026-12-31");
  assert.equal(neu.einheiten[1].mv[0].vmonate, 12);
  assert.equal(neu.einheiten[1].mv[0].voraus, 175 * 12);
  assert.deepEqual(neu.einheiten[0].mv[0].bezahlt, {});
  assert.equal(neu.zahlung.iban, "DE12");
  assert.equal(src.objekt.von, "2025-01-01");
  assert.equal(src.kosten[0].betrag, 1200);
});

/* Ralf-Vorgabe 2026-07-14: "bis aktueller Monat" (US-83) lässt schon VOR dem Anlegen des
   Folgejahres Zahlungen für Monate des neuen Kalenderjahres im ALTEN Objekt erfassen (z. B. Objekt
   2025, aber es ist schon Mitte 2026) - diese Erfassung darf beim "Neues Jahr aus Objekt…" nicht
   verloren gehen, weil es dabei um hohe Summen gehen kann. Alte Monate (2025) werden bewusst NICHT
   übernommen (die bleiben im alten Objekt korrekt stehen). */
test("nkVorjahrUebernehmen: bereits erfasste Zahlungen für Monate des NEUEN Jahres bleiben erhalten (US-83/US-74)", () => {
  const src = {
    objekt: { addr: "Teststr. 1", von: "2025-01-01", bis: "2025-12-31" },
    einheiten: [
      { id: 1, name: "EG", flaeche: 70, personen: 2, mv: [
        {
          mieter: "Nachname_3", von: "2025-01-01", bis: "2025-12-31", laeuft: true, vmonat: 150, vmonate: 12, voraus: 1800,
          bezahlt: { "2025-12": true, "2026-01": true, "2026-02": true },
          erhalten: { "2025-12": 150, "2026-01": 150, "2026-02": 150 },
          sollSnap: { "2025-12": 150, "2026-01": 150, "2026-02": 150 }
        }
      ]}
    ],
    kosten: [],
    zahlung: { iban: "DE12", empfaenger: "V" }
  };
  const neu = calc.nkVorjahrUebernehmen(src);
  const m = neu.einheiten[0].mv[0];
  assert.deepEqual(m.bezahlt, { "2026-01": true, "2026-02": true });
  assert.deepEqual(m.erhalten, { "2026-01": 150, "2026-02": 150 });
  assert.deepEqual(m.sollSnap, { "2026-01": 150, "2026-02": 150 });
  // altes Objekt (Quelle) bleibt unverändert – kein Verlust dort
  assert.deepEqual(src.einheiten[0].mv[0].bezahlt, { "2025-12": true, "2026-01": true, "2026-02": true });
});
test("nkMonatMapFuerZeitraum: filtert Monatsschlüssel (YYYY-MM) auf den angegebenen Zeitraum", () => {
  const map = { "2025-11": 1, "2025-12": 2, "2026-01": 3, "2026-06": 4, "2026-12": 5, "2027-01": 6 };
  assert.deepEqual(calc.nkMonatMapFuerZeitraum(map, "2026-01-01", "2026-12-31"), { "2026-01": 3, "2026-06": 4, "2026-12": 5 });
  assert.deepEqual(calc.nkMonatMapFuerZeitraum(null, "2026-01-01", "2026-12-31"), {});
});

test("nkOffeneVorjahrKosten: liefert nur noch markierte (unbestätigte) Vorjahr-Positionen (US-90)", () => {
  const kosten = [
    { bez: "Grundsteuer", betrag: 1200, vorjahr: true },
    { bez: "Wasser", betrag: 800, vorjahr: false },
    { bez: "Müll", betrag: 300 },
    { bez: "Versicherung", betrag: 500, vorjahr: true }
  ];
  const offen = calc.nkOffeneVorjahrKosten(kosten);
  assert.equal(offen.length, 2);
  assert.deepEqual(offen.map(k => k.bez), ["Grundsteuer", "Versicherung"]);
  assert.equal(calc.nkOffeneVorjahrKosten([]).length, 0);
  assert.equal(calc.nkOffeneVorjahrKosten(undefined).length, 0);
});

test("nkObjekteGruppieren: erst gruppieren bei >2 Objekten und einem mit >2 Jahren (US-91)", () => {
  assert.equal(calc.nkObjekteGruppieren([{name:"A",jahr:2025},{name:"A",jahr:2024}]), false);
  assert.equal(calc.nkObjekteGruppieren([{name:"A",jahr:2025},{name:"B",jahr:2025},{name:"C",jahr:2025}]), false);
  assert.equal(calc.nkObjekteGruppieren([{name:"A",jahr:2025},{name:"A",jahr:2024},{name:"A",jahr:2023}]), false);
  assert.equal(calc.nkObjekteGruppieren([
    {name:"A",jahr:2025},{name:"A",jahr:2024},{name:"A",jahr:2023},
    {name:"B",jahr:2025},{name:"C",jahr:2025}
  ]), true);
  assert.equal(calc.nkObjekteGruppieren([]), false);
});

test("Umlagefähigkeit je Kostenart (US-04)", () => {
  assert.equal(calc.nkUmlageInfo("Grundsteuer").umlagefaehig, true);
  assert.equal(calc.nkUmlageInfo("Wasser / Abwasser").umlagefaehig, true);
  assert.equal(calc.nkUmlageInfo("Verwaltungskosten").umlagefaehig, false);
  assert.equal(calc.nkUmlageInfo("Instandhaltung Dach").umlagefaehig, false);
  assert.equal(calc.nkUmlageInfo("Reparatur Heizung").umlagefaehig, false);
  assert.equal(calc.nkUmlageInfo("Kabel-/Fernsehsignal").umlagefaehig, false);
  assert.ok(calc.nkUmlageInfo("Kabel-/Fernsehsignal").grund.length > 0);
});

/* US-07: CO2-Kostenaufteilung (CO2KostAufG). */
test("CO2: spezifischer Ausstoß = kg / Fläche", () => {
  assert.equal(calc.nkSpezCo2(2400, 100), 24);
  assert.equal(calc.nkSpezCo2(2400, 0), 0); // Schutz vor Division durch 0
});

test("CO2: 10-Stufen-Modell – Grenzen und Vermieteranteil", () => {
  assert.equal(calc.nkCo2StufeProzent(11.9), 0);   // < 12
  assert.equal(calc.nkCo2StufeProzent(12), 10);    // 12 bis < 17
  assert.equal(calc.nkCo2StufeProzent(24), 30);    // 22 bis < 27
  assert.equal(calc.nkCo2StufeProzent(51.9), 80);  // 47 bis < 52
  assert.equal(calc.nkCo2StufeProzent(52), 95);    // >= 52
  assert.equal(calc.nkCo2Stufe(11.9), 1);
  assert.equal(calc.nkCo2Stufe(24), 4);
  assert.equal(calc.nkCo2Stufe(60), 10);
});

test("CO2: Vermieteranteil – Gewerbe 50/50, Override, Denkmal halbiert", () => {
  assert.equal(calc.nkCo2Vermieterprozent(24, {}), 30);                       // Wohnen, Stufe
  assert.equal(calc.nkCo2Vermieterprozent(24, { gewerblich: true }), 50);     // Gewerbe pauschal
  assert.equal(calc.nkCo2Vermieterprozent(24, { override: 40 }), 40);         // manuell überschrieben
  assert.equal(calc.nkCo2Vermieterprozent(24, { denkmal: true }), 15);        // 30 / 2
  assert.equal(calc.nkCo2Vermieterprozent(24, { gewerblich: true, denkmal: true }), 25); // 50 / 2
});

test("CO2: kg-Summe zählt nur fossile Heizblöcke", () => {
  const k = [
    { typ: "heizung", energieart: "erdgas_kwh", co2Kg: 2400 }, // fossil
    { typ: "heizung", energieart: "strom_wp",   co2Kg: 999 },  // WP – zählt nicht
    { bez: "Grundsteuer", betrag: 1200, schluessel: "flaeche" } // keine Heizung
  ];
  assert.equal(calc.nkCo2KgSumme(k), 2400);
});

test("CO2: Abzug reduziert den Mieterbetrag (Wohnen)", () => {
  const E = [{ id: 1, flaeche: 50, personen: 1 }, { id: 2, flaeche: 50, personen: 1 }];
  const K = [{ bez: "Heizung", betrag: 2000, schluessel: "flaeche", typ: "heizung", energieart: "erdgas_kwh", co2Kg: 2400, co2Kosten: 300 }];
  const o = { von: "2025-01-01", bis: "2025-12-31" };
  const m = { mieter: "A", von: "2025-01-01", bis: "2025-12-31", voraus: 0 };
  const ab = calc.nkMieterAbrechnung(E[0], m, K, o, E);
  assert.equal(ab.co2.stufe, 4);
  assert.equal(ab.co2.vermieterProzent, 30);
  assert.ok(Math.abs(ab.co2.kostenMieter - 150) < 1e-9); // 300 × 1000/2000
  assert.ok(Math.abs(ab.co2.abzug - 45) < 1e-9);         // 150 × 30 %
  assert.ok(Math.abs(ab.bruttoVorCo2 - 1000) < 1e-9);
  assert.ok(Math.abs(ab.brutto - 955) < 1e-9);           // 1000 − 45
  assert.equal(ab.co2.aktiv, true);
  assert.equal(ab.co2.informativ, false);
});

/* Ralf-Fund 2026-07-13 (Rechenkette einer echten Techem-Abrechnung): "Anlieferung Brennstoff ./.
   CO2-Kosten Vermieter = Verbrauch" – der Vermieteranteil ist beim Techem-Import bereits VOR der
   Heizung/Warmwasser-Aufteilung vom Brennstoffpreis abgezogen, "Ihre Heizkosten" (und damit der
   importierte Betrag) sind schon netto davon. co2Informativ=true (von techem.js gesetzt) darf den
   Mieterbetrag deshalb NICHT nochmal mindern – nur informativ in kostenMieter/abzugGesamt zeigen. */
test("CO2: co2Informativ (Techem-Import) mindert den Betrag NICHT – nur zur Anzeige", () => {
  const E = [{ id: 1, flaeche: 50, personen: 1 }, { id: 2, flaeche: 50, personen: 1 }];
  const K = [{ bez: "Heizung", betrag: 2000, schluessel: "flaeche", typ: "heizung", energieart: "erdgas_kwh", co2Kg: 2400, co2Kosten: 300, co2Informativ: true }];
  const o = { von: "2025-01-01", bis: "2025-12-31" };
  const m = { mieter: "A", von: "2025-01-01", bis: "2025-12-31", voraus: 0 };
  const ab = calc.nkMieterAbrechnung(E[0], m, K, o, E);
  assert.ok(Math.abs(ab.co2.kostenMieter - 150) < 1e-9);   // weiterhin berechnet (Anzeige)
  assert.ok(Math.abs(ab.co2.abzugGesamt - 45) < 1e-9);     // informativer Gesamtwert
  assert.equal(ab.co2.abzug, 0);                            // aber NICHT tatsächlich abgezogen
  assert.equal(ab.brutto, ab.bruttoVorCo2);                 // Betrag unverändert
  assert.equal(ab.co2.informativ, true);
});

/* US-07 Fix 2026-07-13 (Ralf-Fund anhand einer echten Techem-Abrechnung): der CO2-Mieteranteil
   einer Heizungs-Position folgt "Ihr Anteil an den Gesamtkosten" DIESER Position (Fläche- UND
   Verbrauchs-Anteil gewichtet nach Grundkosten-%), NICHT dem Fläche- oder Verbrauchs-Anteil allein –
   sonst würde er bei sehr unterschiedlichen Fläche-/Verbrauchsanteilen falsch. */
test("nkHeizBlockMieterProzent: Grund-/Verbrauchs-gewichteter Anteil, nicht Fläche oder Verbrauch allein", () => {
  const E = [{ id: 1, flaeche: 80 }, { id: 2, flaeche: 20 }]; // E1 hat 80% der Fläche
  const k = { betrag: 1000, typ: "heizung", grundProzent: 30, verbrauch: { 1: 10, 2: 90 } }; // E1 nur 10% des Verbrauchs
  const p1 = calc.nkHeizBlockMieterProzent(k, E[0], E);
  // 30 % Grund nach Fläche (80 %) + 70 % Verbrauch nach Zähler (10 %) = 0,3*0,8 + 0,7*0,1 = 0,31
  assert.ok(Math.abs(p1 - 0.31) < 1e-9);
  const p2 = calc.nkHeizBlockMieterProzent(k, E[1], E);
  assert.ok(Math.abs(p2 - 0.69) < 1e-9);
  assert.ok(Math.abs(p1 + p2 - 1) < 1e-9); // beide Anteile ergeben zusammen 100 %
});
/* Der eigentliche Ralf-Fund: Warmwasser bekam beim Techem-Import bislang GAR KEIN CO2 zugeordnet
   (nur der Heizungs-Block), obwohl Techem die Gebäude-CO2-Abgabe auf beide Positionen aufteilt (s.
   techem.js techemHeizBlockUebernehmen). Hier rein rechnerisch: zwei unabhängige fossile
   Heizblöcke müssen sich zum CO2-Mieteranteil addieren. */
test("CO2: Mieteranteil summiert sich über MEHRERE fossile Heizblöcke (Heizung + Warmwasser)", () => {
  const E = [{ id: 1, flaeche: 50, personen: 1 }, { id: 2, flaeche: 50, personen: 1 }];
  const K = [
    { bez: "Heizung", betrag: 2000, schluessel: "flaeche", typ: "heizung", energieart: "erdgas_kwh", co2Kg: 2000, co2Kosten: 250 },
    { bez: "Warmwasser", betrag: 500, schluessel: "flaeche", typ: "heizung", energieart: "erdgas_kwh", co2Kg: 400, co2Kosten: 50 }
  ];
  const o = { von: "2025-01-01", bis: "2025-12-31" };
  const m = { mieter: "A", von: "2025-01-01", bis: "2025-12-31", voraus: 0 };
  const ab = calc.nkMieterAbrechnung(E[0], m, K, o, E);
  // je 50 % Fläche -> 50 % von (250+50) = 150; Abzug 30 % davon = 45
  assert.ok(Math.abs(ab.co2.kostenMieter - 150) < 1e-9);
  assert.ok(Math.abs(ab.co2.abzug - 45) < 1e-9);
});

test("CO2: ohne fossile Heizung keine Aufteilung", () => {
  const E = [{ id: 1, flaeche: 100, personen: 1 }];
  const K = [{ bez: "Grundsteuer", betrag: 1200, schluessel: "flaeche" }];
  const o = { von: "2025-01-01", bis: "2025-12-31" };
  const m = { mieter: "A", von: "2025-01-01", bis: "2025-12-31", voraus: 0 };
  const ab = calc.nkMieterAbrechnung(E[0], m, K, o, E);
  assert.equal(ab.co2.aktiv, false);
  assert.equal(ab.co2.abzug, 0);
  assert.equal(ab.brutto, ab.bruttoVorCo2);
});

/* Mutationstest-Fund (2026-07-14, Stryker): typ==="heizung" und die Fossil-Prüfung wurden bisher
   nicht einzeln abgesichert – co2Kosten auf einer NICHT-Heizungs-Kostenart (z. B. versehentlich
   gesetztes Feld) durfte nicht in die CO2-Aufteilung einfließen. */
test("CO2: co2Kosten/Energieart auf einer Nicht-Heizungs-Kostenart zählen NICHT (nur typ==='heizung')", () => {
  const E = [{ id: 1, flaeche: 100, personen: 1 }];
  const K = [{ bez: "Sonstiges", betrag: 500, schluessel: "flaeche", typ: "sonstige", energieart: "erdgas_kwh", co2Kosten: 80 }];
  const o = { von: "2025-01-01", bis: "2025-12-31" };
  const m = { mieter: "A", von: "2025-01-01", bis: "2025-12-31", voraus: 0 };
  const ab = calc.nkMieterAbrechnung(E[0], m, K, o, E);
  assert.equal(ab.co2.aktiv, false);
  assert.equal(ab.co2.kostenMieter, 0);
  assert.equal(ab.co2.abzug, 0);
});

/* Mutationstest-Fund (2026-07-14): fehlendes co2Kosten an einem fossilen Heizblock (z. B.
   unvollständiger Import) darf nicht zu NaN im Mieteranteil führen – der Eligibilitäts-Check
   (+k.co2Kosten||0)>0 muss VOR der Verwendung von +k.co2Kosten in der Berechnung greifen. */
test("CO2: fossiler Heizblock ohne co2Kosten ergibt 0, nicht NaN", () => {
  const E = [{ id: 1, flaeche: 100, personen: 1 }];
  const K = [{ bez: "Heizung", betrag: 2000, schluessel: "flaeche", typ: "heizung", energieart: "erdgas_kwh", co2Kg: 2400 }]; // kein co2Kosten
  const o = { von: "2025-01-01", bis: "2025-12-31" };
  const m = { mieter: "A", von: "2025-01-01", bis: "2025-12-31", voraus: 0 };
  const ab = calc.nkMieterAbrechnung(E[0], m, K, o, E);
  assert.equal(ab.co2.kostenMieter, 0);
  assert.equal(ab.co2.abzug, 0);
  assert.ok(!Number.isNaN(ab.brutto));
});

/* Mutationstest-Fund (2026-07-14): die CO2-Umlage eines Heizblocks mit EIGENEM Teilzeitraum
   (US-06) muss über DIESEN Zeitraum anteilig berechnet werden, nicht über den vollen
   Mietverhältnis-Zeitraum – sonst bekäme ein Mieter CO2-Kosten für eine Heizperiode angerechnet,
   in der er noch gar nicht eingezogen war. */
test("CO2: Heizblock mit eigenem Teilzeitraum – kein CO2-Anteil, wenn der Mieter erst NACH dessen Ende einzieht", () => {
  const E = [{ id: 1, flaeche: 100, personen: 1 }];
  const K = [{ bez: "Heizung (Gas, 1. Halbjahr)", betrag: 1000, schluessel: "flaeche", typ: "heizung", energieart: "erdgas_kwh", co2Kg: 1000, co2Kosten: 200, von: "2025-01-01", bis: "2025-06-30" }];
  const o = { von: "2025-01-01", bis: "2025-12-31" };
  const m = { mieter: "A", von: "2025-07-01", bis: "2025-12-31", voraus: 0 }; // Einzug NACH Ende des Heizblocks
  const ab = calc.nkMieterAbrechnung(E[0], m, K, o, E);
  assert.equal(ab.co2.kostenMieter, 0);
  assert.equal(ab.co2.abzug, 0);
});

/* Spec-Konformität (US-06 AC: "leer = ganzer Abrechnungszeitraum") + Mutationstest-Fund: ist NUR
   von ODER NUR bis eines Heizblocks gesetzt (unvollständiger Teilzeitraum), muss die CO2-Umlage
   auf den vollen Zeitanteil zurückfallen statt mit einem undefinierten Ende zu rechnen. */
test("CO2: Heizblock mit nur EINEM gesetzten Zeitraumfeld (von ohne bis) fällt auf den vollen Zeitanteil zurück", () => {
  const E = [{ id: 1, flaeche: 100, personen: 1 }];
  const K = [{ bez: "Heizung (Gas, seit Umstellung)", betrag: 1000, schluessel: "flaeche", typ: "heizung", energieart: "erdgas_kwh", co2Kg: 1000, co2Kosten: 200, von: "2025-01-01" }]; // bis fehlt
  const o = { von: "2025-01-01", bis: "2025-12-31" };
  const m = { mieter: "A", von: "2025-01-01", bis: "2025-12-31", voraus: 0 };
  const ab = calc.nkMieterAbrechnung(E[0], m, K, o, E);
  // volles Jahr, ganze Fläche -> voller CO2-Mieteranteil, kein Bruch durch das fehlende "bis"
  assert.ok(Math.abs(ab.co2.kostenMieter - 200) < 1e-9);
});

test("CO2: Erläuterungstext nennt den greifenden Fall", () => {
  assert.ok(/Wohngeb/.test(calc.nkCo2Erklaerung({ aktiv: true, fall: "wohnen", stufe: 4, spez: 24, vermieterProzent: 30, denkmal: false })));
  assert.ok(/Gewerbe/.test(calc.nkCo2Erklaerung({ aktiv: true, fall: "gewerbe", vermieterProzent: 50, denkmal: false })));
  assert.ok(/halbiert/.test(calc.nkCo2Erklaerung({ aktiv: true, fall: "wohnen", stufe: 4, spez: 24, vermieterProzent: 15, denkmal: true })));
  assert.ok(/Keine/.test(calc.nkCo2Erklaerung({ aktiv: false })));
});
/* Ralf-Vorgabe 2026-07-13: "Davon trägt der Vermieter: 0,00 €" ist bei 0 % Vermieteranteil (Stufe 1)
   kein sinnvoller Hinweis und muss entfallen. */
test("nkCo2VermieterHinweis: null bei 0 % Vermieteranteil, sonst passender Erläuterungstext", () => {
  assert.equal(calc.nkCo2VermieterHinweis({ abzugGesamt: 0 }), null);
  assert.equal(calc.nkCo2VermieterHinweis(null), null);
  assert.ok(/abgezogen/.test(calc.nkCo2VermieterHinweis({ abzugGesamt: 45, informativ: false })));
  assert.ok(/enthalten/.test(calc.nkCo2VermieterHinweis({ abzugGesamt: 45, informativ: true })));
});

/* US-59: Spaltenwerte für den Rechenweg (Gesamteinheiten, Preis je Einheit, Einheit-Label). */
test("Spaltenwerte: Fläche – Basis, Ihre Einheiten, Preis je Einheit", () => {
  const E = [{ id: 1, flaeche: 86.1, personen: 1 }, { id: 2, flaeche: 384.5, personen: 6 }];
  const k = [{ bez: "Grundsteuer", betrag: 1552.44, schluessel: "flaeche" }];
  const z = calc.nkLineItemsFor(E[0], k, E)[0];
  assert.ok(Math.abs(z.basis - 470.6) < 1e-9);
  assert.ok(Math.abs(z.ihreEinheiten - 86.1) < 1e-9);
  assert.ok(Math.abs(z.preisJeEinheit - 1552.44 / 470.6) < 1e-9);
  assert.equal(z.einheitLabel, "m²");
  // Preis × Ihre Einheiten = Anteil
  assert.ok(Math.abs(z.preisJeEinheit * z.ihreEinheiten - z.anteil) < 1e-6);
});

test("Spaltenwerte: Verbrauch nutzt Einheit-Label der Position", () => {
  const E = [{ id: 1 }, { id: 2 }];
  const k = [{ bez: "Wasser", betrag: 600, schluessel: "verbrauch", einheit: "m³", verbrauch: { 1: 40, 2: 60 } }];
  const z = calc.nkLineItemsFor(E[0], k, E)[0];
  assert.equal(z.basis, 100);
  assert.equal(z.ihreEinheiten, 40);
  assert.ok(Math.abs(z.preisJeEinheit - 6) < 1e-9);
  assert.equal(z.einheitLabel, "m³");
});

test("Spaltenwerte: Einheit-Labels je Schlüssel", () => {
  assert.equal(calc.nkSchluesselEinheit({ schluessel: "flaeche" }), "m²");
  assert.equal(calc.nkSchluesselEinheit({ schluessel: "person" }), "Pers.");
  assert.equal(calc.nkSchluesselEinheit({ schluessel: "einheit" }), "Whg.");
  assert.equal(calc.nkSchluesselEinheit({ schluessel: "verbrauch", einheit: "kWh" }), "kWh");
  assert.equal(calc.nkSchluesselEinheit({ schluessel: "direkt" }), "");
});

test("Spaltenwerte: Messdienst-Beispiel EG – Preis × Einheiten trifft", () => {
  const E = [{ id: 1, name: "EG", flaeche: 86.1 }, { id: 2, name: "Rest", flaeche: 384.5 }];
  // Grundsteuer nach Fläche: Preis/Einheit × 86,1 m² = 284,03
  const k = [{ bez: "Grundsteuer", betrag: 1552.44, schluessel: "flaeche" }];
  const z = calc.nkLineItemsFor(E[0], k, E)[0];
  assert.ok(Math.abs(z.preisJeEinheit * z.ihreEinheiten - 284.03) < 0.01);
});

/* US-32: §35a – Kategorie-Vorschlag und Mieteranteil je Kategorie. */
test("§35a: Kategorie-Vorschlag aus Bezeichnung, Override sticht", () => {
  assert.equal(calc.nkP35aKategorieVorschlag("Hausmeister"), "dienstleistung");
  assert.equal(calc.nkP35aKategorieVorschlag("Gartenpflege"), "dienstleistung");
  assert.equal(calc.nkP35aKategorieVorschlag("Schornsteinfeger"), "handwerker");
  assert.equal(calc.nkP35aKategorieVorschlag("Heizungswartung"), "handwerker");
  assert.equal(calc.nkP35aKategorieVorschlag("Grundsteuer"), "");
  assert.equal(calc.nkP35aKategorie({ bez: "Hausmeister", p35a: "keine" }), ""); // explizit keine
  assert.equal(calc.nkP35aKategorie({ bez: "Grundsteuer", p35a: "handwerker" }), "handwerker"); // Override
});

test("§35a: Mieteranteil je Kategorie, nur für private Mietverhältnisse", () => {
  const E = [{ id: 1, name: "EG", flaeche: 50, personen: 1 }, { id: 2, name: "OG", flaeche: 50, personen: 1 }];
  const K = [
    { bez: "Hausmeister", betrag: 1000, schluessel: "flaeche", arbeitskosten: 800 },          // Dienstleistung
    { bez: "Heizungswartung", betrag: 400, schluessel: "flaeche", arbeitskosten: 300 },        // Handwerker
    { bez: "Grundsteuer", betrag: 1200, schluessel: "flaeche" }                                 // nicht §35a
  ];
  const o = { von: "2025-01-01", bis: "2025-12-31" };
  const m = { mieter: "A", von: "2025-01-01", bis: "2025-12-31", voraus: 0 };
  const ab = calc.nkMieterAbrechnung(E[0], m, K, o, E);
  assert.ok(Math.abs(ab.p35a.dienstleistung - 400) < 1e-9); // 800 × 50/100
  assert.ok(Math.abs(ab.p35a.handwerker - 150) < 1e-9);     // 300 × 50/100
  assert.equal(ab.p35a.aktiv, true);
  // Gewerblich: kein §35a-Ausweis
  const abG = calc.nkMieterAbrechnung(E[0], { mieter: "B", gewerblich: true, von: o.von, bis: o.bis, voraus: 0 }, K, o, E);
  assert.equal(abG.p35a.aktiv, false);
});

test("§35a: Positionsliste je Kategorie (US-62) – Summe = Kategorie-Summe", () => {
  const E = [{ id: 1, name: "EG", flaeche: 50, personen: 1 }, { id: 2, name: "OG", flaeche: 50, personen: 1 }];
  const K = [
    { bez: "Hausmeister", betrag: 1000, schluessel: "flaeche", arbeitskosten: 800 },
    { bez: "Gartenpflege", betrag: 600, schluessel: "flaeche", arbeitskosten: 600 },
    { bez: "Heizungswartung", betrag: 400, schluessel: "flaeche", arbeitskosten: 300 },
    { bez: "Grundsteuer", betrag: 1200, schluessel: "flaeche" }
  ];
  const o = { von: "2025-01-01", bis: "2025-12-31" };
  const ab = calc.nkMieterAbrechnung(E[0], { mieter: "A", von: o.von, bis: o.bis, voraus: 0 }, K, o, E);
  const dl = ab.p35a.posten.filter(p => p.kategorie === "dienstleistung");
  const hw = ab.p35a.posten.filter(p => p.kategorie === "handwerker");
  assert.equal(dl.length, 2);   // Hausmeister + Gartenpflege
  assert.equal(hw.length, 1);   // Heizungswartung
  // Grundsteuer (kein arbeitskosten) erscheint nicht
  assert.ok(!ab.p35a.posten.some(p => p.bez === "Grundsteuer"));
  // Positionssummen = Kategorie-Summe
  assert.ok(Math.abs(dl.reduce((s, p) => s + p.anteil, 0) - ab.p35a.dienstleistung) < 1e-9);
  assert.ok(Math.abs(hw.reduce((s, p) => s + p.anteil, 0) - ab.p35a.handwerker) < 1e-9);
  // EG-Anteil Hausmeister: 800 × 50/100 = 400
  assert.ok(Math.abs(dl.find(p => p.bez === "Hausmeister").anteil - 400) < 1e-9);
  // Mutationstest-Fund (2026-07-14): das arbeitskosten-Feld JE POSITION (Anzeige in der
  // Volltabelle, US-62) muss den tatsächlichen Positionsbetrag zeigen, nicht nur die Summe stimmen.
  assert.equal(dl.find(p => p.bez === "Hausmeister").arbeitskosten, 800);
  assert.equal(hw.find(p => p.bez === "Heizungswartung").arbeitskosten, 300);
});

/* Mutationstest-Fund (2026-07-14): "aktiv" muss auf JEDER positiven Summe beruhen (Dienstleistung
   + Handwerker), nicht auf einer Differenz – sonst kippt das Flag fälschlich auf false, sobald der
   Handwerkeranteil größer als der Dienstleistungsanteil ist. */
test("§35a: aktiv bleibt true, auch wenn Handwerkeranteil größer als Dienstleistungsanteil", () => {
  const E = [{ id: 1, flaeche: 100, personen: 1 }];
  const K = [
    { bez: "Hausmeister", betrag: 200, schluessel: "flaeche", arbeitskosten: 100 },       // Dienstleistung, klein
    { bez: "Heizungswartung", betrag: 800, schluessel: "flaeche", arbeitskosten: 600 }    // Handwerker, groß
  ];
  const o = { von: "2025-01-01", bis: "2025-12-31" };
  const m = { mieter: "A", von: o.von, bis: o.bis, voraus: 0 };
  const ab = calc.nkMieterAbrechnung(E[0], m, K, o, E);
  assert.equal(ab.p35a.aktiv, true);
});

/* Mutationstest-Fund (2026-07-14, Stryker): arbeitskosten darf nur zählen, wenn die Kostenart
   TATSÄCHLICH als Dienstleistung/Handwerker kategorisiert ist – ein arbeitskosten-Feld auf einer
   nicht kategorisierten Position (z. B. versehentlich befüllt) darf nicht in den §35a-Bonus
   einfließen. */
test("§35a: arbeitskosten auf nicht kategorisierter Kostenart zählt nicht", () => {
  const E = [{ id: 1, flaeche: 100, personen: 1 }];
  const K = [{ bez: "Allgemeinstrom", betrag: 600, schluessel: "flaeche", arbeitskosten: 400 }]; // kein Kategorie-Treffer
  const o = { von: "2025-01-01", bis: "2025-12-31" };
  const m = { mieter: "A", von: o.von, bis: o.bis, voraus: 0 };
  const ab = calc.nkMieterAbrechnung(E[0], m, K, o, E);
  assert.equal(ab.p35a.dienstleistung, 0);
  assert.equal(ab.p35a.handwerker, 0);
  assert.equal(ab.p35a.posten.length, 0);
  assert.equal(ab.p35a.aktiv, false);
});

/* Mutationstest-Fund (2026-07-14): negative arbeitskosten (Dateneingabefehler) dürfen den
   §35a-Bonus nicht ins Negative ziehen – die Prüfung (+k.arbeitskosten||0)>0 muss auch bei einer
   an sich kategorisierten Position greifen. */
test("§35a: negative arbeitskosten werden nicht angerechnet", () => {
  const E = [{ id: 1, flaeche: 100, personen: 1 }];
  const K = [{ bez: "Heizungswartung", betrag: 400, schluessel: "flaeche", arbeitskosten: -50 }]; // Handwerker-Kategorie, aber unplausibler Wert
  const o = { von: "2025-01-01", bis: "2025-12-31" };
  const m = { mieter: "A", von: o.von, bis: o.bis, voraus: 0 };
  const ab = calc.nkMieterAbrechnung(E[0], m, K, o, E);
  assert.equal(ab.p35a.handwerker, 0);
  assert.equal(ab.p35a.posten.length, 0);
});

/* Mutationstest-Fund (2026-07-14): eine Kostenart mit Gesamtbetrag 0 (z. B. Platzhalter-Position)
   darf bei der §35a-Berechnung keine Division durch 0 auslösen (anteil / i.gesamt). */
test("§35a: Kostenart mit Gesamtbetrag 0 verursacht keine Division durch 0", () => {
  const E = [{ id: 1, flaeche: 100, personen: 1 }];
  const K = [{ bez: "Heizungswartung", betrag: 0, schluessel: "flaeche", arbeitskosten: 100 }];
  const o = { von: "2025-01-01", bis: "2025-12-31" };
  const m = { mieter: "A", von: o.von, bis: o.bis, voraus: 0 };
  const ab = calc.nkMieterAbrechnung(E[0], m, K, o, E);
  assert.equal(ab.p35a.handwerker, 0);
  assert.ok(!Number.isNaN(ab.p35a.handwerker));
  assert.equal(ab.p35a.posten.length, 0);
});

/* US-58: Rubriken (Kostengruppen). */
test("Rubrik: Vorschlag aus Typ/Schlüssel/Bezeichnung, Override sticht", () => {
  assert.equal(calc.nkRubrik({ bez: "Grundsteuer" }), "Betriebskosten");
  assert.equal(calc.nkRubrik({ bez: "Heizung Verbrauch", typ: "heizung" }), "Heizkosten");
  assert.equal(calc.nkRubrik({ bez: "Warmwasser Grundkosten" }), "Warmwasserkosten");
  assert.equal(calc.nkRubrik({ bez: "Schmutzwasser / Abwasser" }), "Kaltwasserkosten");
  assert.equal(calc.nkRubrik({ bez: "Aufzug", schluessel: "direkt" }), "Direktkosten");
  assert.equal(calc.nkRubrik({ bez: "Grundsteuer", rubrik: "Sonstige" }), "Sonstige"); // Override
  assert.ok(calc.NK_RUBRIKEN.indexOf("Heizkosten") < calc.NK_RUBRIKEN.indexOf("Betriebskosten"));
});

/* US-57: verbrauchsabhängige Verteilung über erfasste Zählerstände. */
test("Verbrauch: Faktor = Einheit-Verbrauch ÷ Gesamtverbrauch", () => {
  const E = [{ id: 1, flaeche: 50 }, { id: 2, flaeche: 50 }];
  const k = { schluessel: "verbrauch", verbrauch: { 1: 30, 2: 70 } };
  assert.ok(Math.abs(calc.nkFaktorFuer(E[0], k, E) - 0.3) < 1e-9);
  assert.ok(Math.abs(calc.nkFaktorFuer(E[1], k, E) - 0.7) < 1e-9);
  assert.equal(calc.nkVerbrauchSumme(k, E), 100);
});

/* Ralf-Fund 2026-07-13 (echte Buick-Techem-PDF): eine einzelne Techem-Abrechnung importiert immer
   nur DIESE Einheit, die anderen Einheiten des Gebäudes kommen sukzessive über weitere Importe
   dazu. Bis dahin ist die Live-Summe der bislang erfassten Einzelverbräuche zu niedrig – Techem
   selbst nennt die Gebäude-Gesamtmenge aber schon auf dem ERSTEN Mieter-PDF (hier 37.595 kWh),
   NeKoFix muss diese als Nenner nutzen statt die (noch unvollständige) Live-Summe. */
test("nkVerbrauchGesamt: bevorzugt gespeicherte Gesamtmenge (Techem-Import) vor der Live-Summe", () => {
  const E = [{ id: 1, name: "2 OG S" }, { id: 2, name: "Rest" }];
  const k = { schluessel: "verbrauch", verbrauch: { 1: 1617 }, gesamtmenge: 37595 };
  assert.equal(calc.nkVerbrauchGesamt(k, E), 37595);
  assert.ok(Math.abs(calc.nkFaktorFuer(E[0], k, E) - 1617 / 37595) < 1e-9);
});
test("nkVerbrauchGesamt: ohne gespeicherte Gesamtmenge (manuell gepflegte Kostenart) Live-Summe wie bisher", () => {
  const E = [{ id: 1 }, { id: 2 }];
  const k = { schluessel: "verbrauch", verbrauch: { 1: 30, 2: 70 } };
  assert.equal(calc.nkVerbrauchGesamt(k, E), 100);
});
test("nkLineItemsFor: Gesamtmenge aus Import als Basis der Gleichung (statt Live-Summe) – reproduziert Techems Preis je Einheit", () => {
  const E = [{ id: 1, name: "2 OG S" }, { id: 2, name: "Rest" }];
  const k = [{ bez: "Heizung – Verbrauch (70 %)", betrag: 5695.72, schluessel: "verbrauch", einheit: "kWh", verbrauch: { 1: 1617 }, gesamtmenge: 37595 }];
  const z = calc.nkLineItemsFor(E[0], k, E)[0];
  assert.equal(z.basis, 37595);
  assert.ok(Math.abs(z.preisJeEinheit - 0.151502) < 1e-6); // lt. Techem-PDF
  assert.ok(Math.abs(z.anteil - 244.98) < 0.02); // lt. Techem-PDF "Ihre Kosten"
});

test("Verbrauch: ohne erfasste Werte Faktor 0 (nicht verteilbar)", () => {
  const E = [{ id: 1 }, { id: 2 }];
  const k = { schluessel: "verbrauch", verbrauch: {} };
  assert.equal(calc.nkFaktorFuer(E[0], k, E), 0);
  const r = calc.nkPlausibilitaet({ objekt: { von: "2025-01-01", bis: "2025-12-31" }, einheiten: E, kosten: [k], zahlung: { iban: "DE36000000000000000000", empfaenger: "X" } });
  assert.ok(r.punkte.some(p => p.level === "fehler" && /nicht verteilbar/.test(p.text)));
});

test("Verbrauch: ausgeschlossene Einheit zählt nicht zur Summe", () => {
  const E = [{ id: 1 }, { id: 2 }, { id: 3 }];
  const k = { schluessel: "verbrauch", verbrauch: { 1: 10, 2: 10, 3: 10 }, ausgeschlossen: [3] };
  assert.equal(calc.nkVerbrauchSumme(k, E), 20);
  assert.ok(Math.abs(calc.nkFaktorFuer(E[0], k, E) - 0.5) < 1e-9);
  assert.equal(calc.nkFaktorFuer(E[2], k, E), 0);
});

test("Verbrauch: Messdienst-Abnahmebeispiel (Einheit EG) trifft centgenau", () => {
  const total = { heiz: 37595, ww: 60.0, kw: 206.1 };
  const eg = { heiz: 12732, ww: 6.6, kw: 46.8 };
  const E = [{ id: 1, name: "EG" }, { id: 2, name: "Rest" }];
  const vb = (egVal, tot) => ({ 1: egVal, 2: tot - egVal });
  const K = [
    { bez: "Heizung-Verbrauch", betrag: 5695.72, schluessel: "verbrauch", verbrauch: vb(eg.heiz, total.heiz) },
    { bez: "Warmwasser-Verbrauch", betrag: 1251.87, schluessel: "verbrauch", verbrauch: vb(eg.ww, total.ww) },
    { bez: "Kaltwasser", betrag: 704.38, schluessel: "verbrauch", verbrauch: vb(eg.kw, total.kw) },
    { bez: "Schmutzwasser", betrag: 684.65, schluessel: "verbrauch", verbrauch: vb(eg.kw, total.kw) },
    { bez: "Gerätewartung KW", betrag: 105.63, schluessel: "verbrauch", verbrauch: vb(eg.kw, total.kw) },
    { bez: "Verbrauchserfassung KW", betrag: 137.61, schluessel: "verbrauch", verbrauch: vb(eg.kw, total.kw) }
  ];
  /* Techem rechnet mit gerundetem Einzelpreis (137,70); exakt sind es 137,7057, seit US-142 also 137,71. Toleranz daher 1 Cent. */
  const erwartet = [1928.92, 137.70, 159.95, 155.47, 23.99, 31.25];
  const o = { von: "2024-05-01", bis: "2025-04-30" };
  const m = { mieter: "EG", von: "2024-05-01", bis: "2025-04-30", voraus: 0 };
  const ab = calc.nkMieterAbrechnung(E[0], m, K, o, E);
  ab.zeilen.forEach((z, i) => assert.ok(Math.abs(z.anteil - erwartet[i]) < 0.0101, z.bez + ": " + z.anteil.toFixed(2) + " ≠ " + erwartet[i]));
});

/* ---------- Indexmiete (US-68, § 557b) ---------- */
test("nkIndexErhoehungsbetrag: roher Betrag aus Prozent", () => {
  assert.equal(calc.nkIndexErhoehungsbetrag(800, 2.3).toFixed(2), "18.40");
  assert.equal(calc.nkIndexErhoehungsbetrag(0, 5), 0);
  assert.equal(calc.nkIndexErhoehungsbetrag(800, 0), 0);
});
test("nkIndexNeueMiete: erhöht und auf volle Euro ABGERUNDET", () => {
  assert.equal(calc.nkIndexNeueMiete(800, 2.3), 818);   // 818,40 -> 818
  assert.equal(calc.nkIndexNeueMiete(835, 5), 876);     // 876,75 -> 876
  assert.equal(calc.nkIndexNeueMiete(818, 3), 842);     // 842,54 -> 842 (Verkettung)
  assert.equal(calc.nkIndexNeueMiete(1000, 2), 1020);   // exakt 1020,00
  assert.equal(calc.nkIndexNeueMiete(1000, 1.999), 1019); // 1019,99 -> 1019
  assert.equal(calc.nkIndexNeueMiete(836, 0), 836);     // kein Float-Artefakt
});
test("nkIndexAktuelleMiete: letzte festgesetzte Miete bzw. Ausgangsmiete", () => {
  assert.equal(calc.nkIndexAktuelleMiete(800, []), 800);
  assert.equal(calc.nkIndexAktuelleMiete(800, [{ neueMiete: 818 }, { neueMiete: 842 }]), 842);
  assert.equal(calc.nkIndexAktuelleMiete(800, null), 800);
});
test("nkPlusJahre: Jahre addieren inkl. Schaltjahr-Korrektur", () => {
  assert.equal(calc.nkPlusJahre("2025-01-01", 2), "2027-01-01");
  assert.equal(calc.nkPlusJahre("2024-02-29", 1), "2025-02-28");
  assert.equal(calc.nkPlusJahre("2025-05-15", 0), "2025-05-15");
});
test("nkIndexNaechsteAnpassung: ab Einzug in N-Jahres-Schritten", () => {
  assert.equal(calc.nkIndexNaechsteAnpassung("2025-01-01", 1, 0), "2026-01-01");
  assert.equal(calc.nkIndexNaechsteAnpassung("2025-01-01", 1, 2), "2028-01-01");
  assert.equal(calc.nkIndexNaechsteAnpassung("2025-01-01", 2, 0), "2027-01-01");
  assert.equal(calc.nkIndexNaechsteAnpassung("2025-01-01", 2, 1), "2029-01-01");
});
test("nkIndexFaellig: heute >= nächster Anpassungstermin", () => {
  assert.equal(calc.nkIndexFaellig("2026-01-01", "2026-05-01"), true);
  assert.equal(calc.nkIndexFaellig("2026-01-01", "2026-01-01"), true);
  assert.equal(calc.nkIndexFaellig("2026-01-01", "2025-12-31"), false);
});
test("nkIndexVerwendeterMonat: drei Monate vor dem Stichtag (US-200, vorher zwei)", () => {
  assert.equal(calc.nkIndexVerwendeterMonat("2026-05-01"), "2026-02");
  assert.equal(calc.nkIndexVerwendeterMonat("2026-01-15"), "2025-10");
  assert.equal(calc.nkIndexVerwendeterMonat(""), "");
});
test("nkIndexFrequenzGueltig: ganze Jahre >= 1", () => {
  assert.equal(calc.nkIndexFrequenzGueltig(1), true);
  assert.equal(calc.nkIndexFrequenzGueltig(2), true);
  assert.equal(calc.nkIndexFrequenzGueltig(0), false);
  assert.equal(calc.nkIndexFrequenzGueltig(1.5), false);
  assert.equal(calc.nkIndexFrequenzGueltig(-1), false);
});

test("nkIndexAnpassungLoeschen: Eintrag entfernen, Original unverändert", () => {
  const orig = [
    { datum: "2026-05-01", prozent: 2, alteMiete: 1000, neueMiete: 1020 },
    { datum: "2027-05-01", prozent: 2, alteMiete: 1020, neueMiete: 1040 },
  ];
  const ohneLetzten = calc.nkIndexAnpassungLoeschen(orig, 1);
  assert.equal(ohneLetzten.length, 1);
  assert.equal(orig.length, 2);                       // Original bleibt unangetastet
  assert.equal(calc.nkIndexAktuelleMiete(1000, ohneLetzten), 1020);
  const leer = calc.nkIndexAnpassungLoeschen(ohneLetzten, 0);
  assert.equal(leer.length, 0);
  assert.equal(calc.nkIndexAktuelleMiete(1000, leer), 1000); // zurück zur Ausgangsmiete
});
test("nkIndexAnpassungLoeschen: ungültiger Index ändert nichts", () => {
  const arr = [{ neueMiete: 1020 }];
  assert.equal(calc.nkIndexAnpassungLoeschen(arr, 5).length, 1);
  assert.equal(calc.nkIndexAnpassungLoeschen(arr, -1).length, 1);
  assert.equal(calc.nkIndexAnpassungLoeschen(null, 0).length, 0);
});
test("nkIndexNaechsteAnpassung: nach Löschen aller Anpassungen wieder erster Termin", () => {
  // zwei festgesetzt -> nächster Termin einzug+3J; nach Löschen (0) wieder einzug+1J
  assert.equal(calc.nkIndexNaechsteAnpassung("2026-06-17", 1, 2), "2029-06-17");
  assert.equal(calc.nkIndexNaechsteAnpassung("2026-06-17", 1, 0), "2027-06-17");
});

test("nkIndexBasisMonat: Einzugsmonat bzw. letzter verwendeter Monat", () => {
  assert.equal(calc.nkIndexBasisMonat("2025-05-01", []), "2025-05");
  assert.equal(calc.nkIndexBasisMonat("2025-05-01", [{ monat: "2026-03" }]), "2026-03");
  assert.equal(calc.nkIndexBasisMonat("2025-05-01", [{ monat: "2026-03" }, { monat: "2027-02" }]), "2027-02");
  assert.equal(calc.nkIndexBasisMonat("", []), "");
});

/* ---------- Staffelmiete (US-70, § 557a) ---------- */
test("nkStaffelNeueMiete: feste Erhöhung um Eurobetrag (Cent-genau)", () => {
  assert.equal(calc.nkStaffelNeueMiete(1000, 25), 1025);
  assert.equal(calc.nkStaffelNeueMiete(1020.5, 25), 1045.5);
  assert.equal(calc.nkStaffelNeueMiete(1000, 0), 1000);
  assert.equal(calc.nkStaffelNeueMiete(0, 30), 30);
});
test("Staffelmiete: Verkettung über nkIndexAktuelleMiete + Terminierung", () => {
  // Beginn 2025-01-01, alle 2 Jahre, +25 €
  const s1 = calc.nkStaffelNeueMiete(1000, 25);                 // 1025
  const anp = [{ datum: "2027-01-01", betrag: 25, alteMiete: 1000, neueMiete: s1 }];
  assert.equal(calc.nkIndexAktuelleMiete(1000, anp), 1025);
  assert.equal(calc.nkStaffelNeueMiete(calc.nkIndexAktuelleMiete(1000, anp), 25), 1050);
  assert.equal(calc.nkIndexNaechsteAnpassung("2025-01-01", 2, anp.length), "2029-01-01");
});

/* ---------- Stichtag-Modell (US-68/US-70 Redesign) ---------- */
test("nkStichtage: alle Termine Beginn+k×N bis Enddatum", () => {
  assert.deepEqual(calc.nkStichtage("2020-01-01", "2026-01-01", 1),
    ["2021-01-01","2022-01-01","2023-01-01","2024-01-01","2025-01-01","2026-01-01"]);
  assert.deepEqual(calc.nkStichtage("2020-01-01", "2026-01-01", 2),
    ["2022-01-01","2024-01-01","2026-01-01"]);
  assert.deepEqual(calc.nkStichtage("2020-01-01", "", 1), []); // ohne Enddatum keine Liste
});
test("nkStaffelPlan: Zeilen mit alter/neuer Miete je Stichtag", () => {
  const p = calc.nkStaffelPlan("2020-01-01", "2023-01-01", 1, 1000, 10);
  assert.equal(p.length, 3);
  assert.deepEqual(p[0], { nr:1, datum:"2021-01-01", alteMiete:1000, neueMiete:1010 });
  assert.deepEqual(p[2], { nr:3, datum:"2023-01-01", alteMiete:1020, neueMiete:1030 });
});
test("nkStaffelMieteAm: gültige Miete zum Datum", () => {
  const p = calc.nkStaffelPlan("2020-01-01", "2026-01-01", 1, 1000, 10);
  assert.equal(calc.nkStaffelMieteAm(p, 1000, "2019-06-01"), 1000); // vor erstem Stichtag
  assert.equal(calc.nkStaffelMieteAm(p, 1000, "2021-06-01"), 1010);
  assert.equal(calc.nkStaffelMieteAm(p, 1000, "2026-06-17"), 1060); // alle 6 erreicht
});
test("nkMitteilungsfrist: letzter Tag zwei Monate vor Stichtag", () => {
  assert.equal(calc.nkMitteilungsfrist("2027-05-01"), "2027-03-31");
  assert.equal(calc.nkMitteilungsfrist("2027-01-01"), "2026-11-30");
  assert.equal(calc.nkMitteilungsfrist(""), "");
});

test("nkMonatDE: YYYY-MM in deutsche Reihenfolge MM-YYYY", () => {
  assert.equal(calc.nkMonatDE("2022-03"), "03-2022");
  assert.equal(calc.nkMonatDE("2020-11"), "11-2020");
  assert.equal(calc.nkMonatDE(""), "");
  assert.equal(calc.nkMonatDE("kaputt"), "");
});

/* ---------- Zahlungen unterjährig (US-74) ---------- */
test("nkIndexMieteAm: gültige Miete je Datum (letzte Anpassung <= Datum)", () => {
  const anp=[{datum:"2025-05-01",neueMiete:1020},{datum:"2026-05-01",neueMiete:1040}];
  assert.equal(calc.nkIndexMieteAm(1000, anp, "2025-01-15"), 1000);
  assert.equal(calc.nkIndexMieteAm(1000, anp, "2025-05-01"), 1020);
  assert.equal(calc.nkIndexMieteAm(1000, anp, "2026-06-01"), 1040);
});
test("nkMieteAm: Staffel/Index/keine", () => {
  const staf={mhTyp:"staffel",stafBeginn:"2020-01-01",stafEnde:"2026-01-01",stafFrequenz:1,stafAusgangsmiete:1000,stafBetrag:10};
  assert.equal(calc.nkMieteAm(staf,"2019-06-01"),1000);
  assert.equal(calc.nkMieteAm(staf,"2021-06-01"),1010);
  const idx={mhTyp:"index",idxAusgangsmiete:1000,idxAnpassungen:[{datum:"2025-05-01",neueMiete:1020}]};
  assert.equal(calc.nkMieteAm(idx,"2025-06-01"),1020);
  assert.equal(calc.nkMieteAm({grundmiete:800},"2025-06-01"),800);
});
test("nkZahlStatus: offen/teilweise/bezahlt/ueberzahlt", () => {
  assert.equal(calc.nkZahlStatus(0,1190),"offen");
  assert.equal(calc.nkZahlStatus(-5,1190),"offen");        // leer/negativ => offen (rot)
  assert.equal(calc.nkZahlStatus(500,1190),"teilweise");    // < Soll => rot
  assert.equal(calc.nkZahlStatus(1190,1190),"bezahlt");     // = Soll => grün
  assert.equal(calc.nkZahlStatus(1190.004,1190),"bezahlt"); // Cent-Toleranz bleibt bezahlt
  assert.equal(calc.nkZahlStatus(1200,1190),"ueberzahlt");  // > Soll => blau
  assert.equal(calc.nkZahlStatus(1190.02,1190),"ueberzahlt");// knapp über Toleranz => überzahlt
});
test("nkClone: tiefe Kopie, unabhängig vom Original (US-82)", () => {
  const orig = { a:1, liste:[{x:1}], obj:{tief:{y:2}} };
  const kopie = calc.nkClone(orig);
  assert.deepEqual(kopie, orig);
  assert.notEqual(kopie, orig);
  assert.notEqual(kopie.liste, orig.liste);          // eigene Array-Referenz
  kopie.liste[0].x = 99; kopie.obj.tief.y = 99;
  assert.equal(orig.liste[0].x, 1);                  // Original bleibt unberührt
  assert.equal(orig.obj.tief.y, 2);
  assert.equal(calc.nkClone(null), null);
});
test("nkHistCoalesce: schnelles Tippen verschmilzt, sonst neuer Schritt (US-82)", () => {
  assert.equal(calc.nkHistCoalesce(1000, 1200, 500), true);   // 200ms < 500 => ein Schritt
  assert.equal(calc.nkHistCoalesce(1000, 1600, 500), false);  // 600ms >= 500 => neuer Schritt
  assert.equal(calc.nkHistCoalesce(1000, 1500, 500), false);  // genau Fenster => neuer Schritt
  assert.equal(calc.nkHistCoalesce(null, 1200, 500), false);  // kein vorheriger Commit
  assert.equal(calc.nkHistCoalesce(0, 1.7e12, 500), false);   // nach Reset (ts=0) nie verschmelzen
});
test("nkSig: gleiche Daten gleiche Signatur, Änderung ändert sie (US-84)", () => {
  const a = { x:1, liste:[1,2], obj:{ y:2 } };
  assert.equal(calc.nkSig(a), calc.nkSig({ x:1, liste:[1,2], obj:{ y:2 } }));
  assert.notEqual(calc.nkSig(a), calc.nkSig({ x:1, liste:[1,3], obj:{ y:2 } }));
  assert.equal(typeof calc.nkSig(a), "string");
});
test("nkNameAusDateiname: Objektname aus Dateiname (Speicher)", () => {
  // .json-Suffix wird entfernt
  assert.equal(calc.nkNameAusDateiname("Hauptstrasse 5.json"), "Hauptstrasse 5");
  // NeKoFix-Präfix und angehängtes Jahr werden entfernt
  assert.equal(calc.nkNameAusDateiname("NeKoFix-Hauptstrasse 5-2025.json"), "Hauptstrasse 5");
  // nur Präfix
  assert.equal(calc.nkNameAusDateiname("NeKoFix-Mein Objekt.json"), "Mein Objekt");
  // ohne Suffix bleibt unverändert (getrimmt)
  assert.equal(calc.nkNameAusDateiname("  Mein Objekt  "), "Mein Objekt");
  // Jahr nur am Ende, vierstellig
  assert.equal(calc.nkNameAusDateiname("Objekt-2024"), "Objekt");
  assert.equal(calc.nkNameAusDateiname("Objekt-99"), "Objekt-99");
  // leere/fehlende Eingabe
  assert.equal(calc.nkNameAusDateiname(""), "");
  assert.equal(calc.nkNameAusDateiname(null), "");
  assert.equal(calc.nkNameAusDateiname(undefined), "");
  // Speicher: Jahr in anderer Trennform (· / _ ) – aus früherem doppelten Anhängen – wird entfernt
  assert.equal(calc.nkNameAusDateiname("NeKoFix-Lindenhof · 2025.json"), "Lindenhof");
  assert.equal(calc.nkNameAusDateiname("NeKoFix-Lindenhof _ 2025.json"), "Lindenhof");
});
test("nkObjektDateiname: Vorschlag mit genau EINEM Jahr (kein doppeltes Anhängen)", () => {
  // Basisfall: Name + Jahr aus von/bis
  assert.equal(
    calc.nkObjektDateiname({ objekt:{ name:"Lindenhof", von:"2025-01-01", bis:"2025-12-31" } }),
    "NeKoFix-Lindenhof-2025.json");
  // Name enthält bereits ein Jahr (frühere Korruption) -> wird NICHT verdoppelt
  assert.equal(
    calc.nkObjektDateiname({ objekt:{ name:"Lindenhof _ 2025", von:"2025-01-01", bis:"2025-12-31" } }),
    "NeKoFix-Lindenhof-2025.json");
  assert.equal(
    calc.nkObjektDateiname({ objekt:{ name:"Lindenhof · 2024", von:"2024-01-01", bis:"2024-12-31" } }),
    "NeKoFix-Lindenhof-2024.json");
  // Round-Trip stabil: Dateiname -> Name -> Dateiname
  const dn = calc.nkObjektDateiname({ objekt:{ name:"Lindenhof", von:"2025-01-01", bis:"2025-12-31" } });
  const nm = calc.nkNameAusDateiname(dn);
  assert.equal(nm, "Lindenhof");
  assert.equal(
    calc.nkObjektDateiname({ objekt:{ name:nm, von:"2025-01-01", bis:"2025-12-31" } }), dn);
  // ohne Jahr: nur Name
  assert.equal(calc.nkObjektDateiname({ objekt:{ name:"Mein Objekt" } }), "NeKoFix-Mein Objekt.json");
  // Fallback Adresse, dann "Objekt"
  assert.equal(
    calc.nkObjektDateiname({ objekt:{ addr:"Hauptstrasse 5", von:"2023-01-01" } }),
    "NeKoFix-Hauptstrasse 5-2023.json");
  assert.equal(calc.nkObjektDateiname({}), "NeKoFix-Objekt.json");
});
test("nkProzentDelta: prozentuale Veränderung ggü. Vorjahr (US-104)", () => {
  assert.equal(calc.nkProzentDelta(110, 100), 10);
  assert.equal(calc.nkProzentDelta(90, 100), -10);
  assert.equal(calc.nkProzentDelta(1640, 1200), 36.7); // gerundet auf 1 NK
  assert.equal(calc.nkProzentDelta(100, 100), 0);
  assert.equal(calc.nkProzentDelta(100, 0), null);     // kein Bezug (Division durch 0)
  assert.equal(calc.nkProzentDelta(100, ""), null);    // Vorjahr leer -> kein Bezug
  assert.equal(calc.nkProzentDelta("", 100), -100);    // aktuell leer -> 0 -> -100 %
  assert.equal(calc.nkProzentDelta(undefined, 100), null); // NaN -> null
});
test("nkEurProKwh: Ø Energiepreis als Kennzahl (US-95)", () => {
  assert.equal(calc.nkEurProKwh(4620, 42000), 0.11);
  assert.equal(calc.nkEurProKwh(1000, 8000), 0.125);
  assert.equal(calc.nkEurProKwh(1000, 0), null);   // keine Menge -> keine Kennzahl
  assert.equal(calc.nkEurProKwh(1000, ""), null);
  assert.equal(calc.nkEurProKwh("", 8000), 0);     // 0 € / Menge = 0
});
test("nkHeizGrundProzent: Default 30, geklemmt auf 30–50 % (US-94)", () => {
  assert.equal(calc.nkHeizGrundProzent({}), 30);
  assert.equal(calc.nkHeizGrundProzent({ grundProzent: 40 }), 40);
  assert.equal(calc.nkHeizGrundProzent({ grundProzent: 20 }), 30); // Verbrauch max 70 %
  assert.equal(calc.nkHeizGrundProzent({ grundProzent: 60 }), 50); // Verbrauch min 50 %
});
test("nkExpandHeizSplit: Heizblock in Grund (Fläche) + Verbrauch aufteilen (US-94)", () => {
  const E = [{ id:1, name:"A", flaeche:60 }, { id:2, name:"B", flaeche:40 }];
  const heiz = { typ:"heizung", energieart:"erdgas_kwh", bez:"Heizung", betrag:1000, grundProzent:30,
                 schluessel:"flaeche", verbrauch:{ 1:30, 2:70 }, co2Kg:1000, co2Kosten:200 };
  const ex = calc.nkExpandHeizSplit([heiz], E);
  assert.equal(ex.length, 2);
  assert.equal(ex[0]._split, "grund"); assert.equal(ex[0].schluessel, "beheizt"); assert.equal(ex[0].betrag, 300); // US-96: Grundkosten nach beheizter Fläche
  assert.equal(ex[1]._split, "verbrauch"); assert.equal(ex[1].schluessel, "verbrauch"); assert.equal(ex[1].betrag, 700);
  // Betrag- und CO2-Summe bleiben erhalten
  assert.equal(ex[0].betrag + ex[1].betrag, 1000);
  assert.equal(Math.round((ex[0].co2Kg + ex[1].co2Kg)*1e6)/1e6, 1000);
  assert.equal(Math.round((ex[0].co2Kosten + ex[1].co2Kosten)*1e6)/1e6, 200);
  // Anteile je Einheit: A = 300*0,6 + 700*0,3 = 390 ; B = 300*0,4 + 700*0,7 = 610
  assert.equal(Math.round(calc.nkAnteilOf(E[0], [heiz], E)*100)/100, 390);
  assert.equal(Math.round(calc.nkAnteilOf(E[1], [heiz], E)*100)/100, 610);
  // Idempotent: erneutes Expandieren ändert nichts (Teilpositionen tragen _split)
  assert.equal(calc.nkExpandHeizSplit(ex, E).length, 2);
});
test("Code-Review-Fund 2026-07-10: Rubrik-Zuordnung bleibt nach Heizsplit korrekt (Regressionstest)", () => {
  // Vorher wurde die Rubrik über den Index im ORIGINAL-kosten-Array nachgeschlagen
  // (state.kosten[ix]); nkExpandHeizSplit macht aus dem einen Heizblock zwei Zeilen, wodurch
  // der Index der NACHFOLGENDEN Kostenart in ab.zeilen nicht mehr zu ihrem Original-Index passt.
  // Aufbau: [Heizblock (splittet in 2 Zeilen), Grundsteuer danach] -> ab.zeilen hat 3 Einträge,
  // aber nur 2 kosten-Einträge; Grundsteuer landet beim alten (Index-basierten) Code fälschlich
  // gar nicht in state.kosten (Index 2 existiert dort nicht) bzw. bei mehr Folge-Positionen auf
  // der jeweils falschen Kostenart.
  const E = [{ id: 1, name: "A", flaeche: 100 }];
  const heiz = { typ: "heizung", energieart: "erdgas_kwh", bez: "Heizung", betrag: 1000, grundProzent: 30,
                 schluessel: "flaeche", verbrauch: { 1: 50 } };
  const grundsteuer = { bez: "Grundsteuer", betrag: 500, schluessel: "flaeche" };
  const K = [heiz, grundsteuer];
  const objekt = { von: "2025-01-01", bis: "2025-12-31" };
  const ab = calc.nkMieterAbrechnung(E[0], { mieter: "A", von: "2025-01-01", bis: "2025-12-31", voraus: 0 }, K, objekt, E);
  assert.equal(ab.zeilen.length, 3); // Heizblock -> 2 Zeilen + Grundsteuer -> insgesamt 3
  const heizZeilen = ab.zeilen.filter(z => calc.nkRubrik(z) === "Heizkosten");
  const betriebZeilen = ab.zeilen.filter(z => calc.nkRubrik(z) === "Betriebskosten");
  assert.equal(heizZeilen.length, 2); // Grund- und Verbrauchskosten des Heizblocks
  assert.equal(betriebZeilen.length, 1); // Grundsteuer bleibt Betriebskosten, nicht fälschlich Heizkosten
  assert.equal(betriebZeilen[0].bez, "Grundsteuer");
  assert.equal(Math.round(betriebZeilen[0].anteil), 500); // volle Grundsteuer, nicht mit dem Heizblock vertauscht
});
test("nkExpandHeizSplit: ohne erfassten Verbrauch -> kein Split (Fallback), Warnung möglich (US-94)", () => {
  const E = [{ id:1, name:"A", flaeche:60 }, { id:2, name:"B", flaeche:40 }];
  const heiz = { typ:"heizung", bez:"Heizung", betrag:1000, schluessel:"flaeche", verbrauch:{} };
  const ex = calc.nkExpandHeizSplit([heiz], E);
  assert.equal(ex.length, 1);                 // nicht aufgeteilt
  assert.equal(calc.nkAnteilOf(E[0], [heiz], E), 600); // reine Flächenverteilung
  assert.equal(calc.nkHeizOhneVerbrauch([heiz], E).length, 1);
  assert.equal(calc.nkHeizSplitAktiv(heiz, E), false);
});
test("US-96: Heiz-Grundkosten nach beheizter Fläche (unbeheizt abgezogen)", () => {
  assert.equal(calc.nkBeheizteFlaeche({ flaeche:100, unbeheizt:20 }), 80);
  assert.equal(calc.nkBeheizteFlaeche({ flaeche:50 }), 50); // ohne unbeheizt = volle Fläche
  assert.equal(calc.nkTotals([{ flaeche:100, unbeheizt:20 }, { flaeche:100 }]).beheizt, 180);
  const E = [{ id:1, name:"A", flaeche:100, unbeheizt:20 }, { id:2, name:"B", flaeche:100 }];
  const heiz = { typ:"heizung", bez:"Heizung", betrag:1000, grundProzent:30, verbrauch:{ 1:50, 2:50 } };
  const a = calc.nkAnteilOf(E[0], [heiz], E), b = calc.nkAnteilOf(E[1], [heiz], E);
  // Grund 300 nach beheizt (80/180,100/180) + Verbrauch 700 je 50% -> A 483,33 ; B 516,67
  assert.equal(Math.round(a*100)/100, 483.33);
  assert.equal(Math.round(b*100)/100, 516.67);
  assert.equal(Math.round((a+b)*100)/100, 1000);
});
test("nkKleinrepWarnungen: Direktkosten je Einheit gegen Schwellen prüfen (US-103)", () => {
  const objekt = { von:"2025-01-01", bis:"2025-12-31" };
  const E = [{ id:1, name:"EG", mv:[{ von:"2025-01-01", bis:"2025-12-31", grundmiete:800 }] }];
  // 5000 € Direktkosten: über Einzelgrenze (100 €) UND über Jahresdeckel (8 % von 9600 = 768 €)
  const w = calc.nkKleinrepWarnungen(E, [{ schluessel:"direkt", direktEinheit:1, bez:"Reparatur", betrag:5000 }], objekt);
  assert.equal(w.length, 2);
  assert.ok(w.some(x => x.art === "jahr" && x.grenze === 768 && x.summe === 5000));
  assert.ok(w.some(x => x.art === "einzel" && x.einzel === 100));
  // kleiner Betrag unter beiden Grenzen -> keine Warnung
  assert.equal(calc.nkKleinrepWarnungen(E, [{ schluessel:"direkt", direktEinheit:1, bez:"Kleinkram", betrag:50 }], objekt).length, 0);
  // ohne Direktkosten -> keine Warnung
  assert.equal(calc.nkKleinrepWarnungen(E, [{ schluessel:"flaeche", betrag:9999 }], objekt).length, 0);
});
test("nkNormName: Umlaut-Faltung und Normalisierung fürs Matching (US-86)", () => {
  // Faltung ä/ö/ü/ß <-> ae/oe/ue/ss an generischen Wörtern (keine echten Namen/Firmen/IBANs).
  assert.equal(calc.nkNormName("Grün"), "gruen");
  assert.equal(calc.nkNormName("Gruen"), "gruen");
  assert.equal(calc.nkNormName("Grün"), calc.nkNormName("Gruen"));
  assert.equal(calc.nkNormName("Grün Test GmbH"), calc.nkNormName("Gruen Test GmbH"));
  assert.equal(calc.nkNormName("Öl & Übung"), "oel uebung");
  assert.equal(calc.nkNormName("groß"), "gross");
  assert.equal(calc.nkNormName("AAA  BBB"), "aaa bbb");
  assert.equal(calc.nkNormName("Straße"), "strasse");
  assert.equal(calc.nkNormName(""), "");
  assert.equal(calc.nkNormName(null), "");
});
test("nkParseDatumDE: deutsches Datum -> ISO (US-85)", () => {
  assert.equal(calc.nkParseDatumDE("29.05.2026"), "2026-05-29");
  assert.equal(calc.nkParseDatumDE("1.1.2025"), "2025-01-01");
  assert.equal(calc.nkParseDatumDE("31.12.2025"), "2025-12-31");
  assert.equal(calc.nkParseDatumDE("foo"), "");
  assert.equal(calc.nkParseDatumDE(""), "");
  assert.equal(calc.nkParseDatumDE("2025-01-01"), "");
});
test("nkParseUmsatzCsv: Kopfzeile/Spalten/Beträge/Umlaute (US-85)", () => {
  const H = "Bezeichnung Auftragskonto;IBAN Auftragskonto;BIC Auftragskonto;Bankname Auftragskonto;" +
    "Buchungstag;Valutadatum;Name Zahlungsbeteiligter;IBAN Zahlungsbeteiligter;" +
    "BIC (SWIFT-Code) Zahlungsbeteiligter;Buchungstext;Verwendungszweck;Betrag;Waehrung;" +
    "Saldo nach Buchung;Bemerkung;Gekennzeichneter Umsatz;Glaeubiger ID;Mandatsreferenz";
  // Dummy-Daten: IBANs aus Nullen, generische Dummy-Namen.
  const z1 = "Konto;DE00000000000000000000;BIC0;Bank;05.05.2025;05.05.2025;Vorname_2 Nachname_2;DE00000000000000000002;BIC2;" +
    "Dauerauftragsgutschr;Miete und Nebenkosten;1075;EUR;26427,37;;;;";
  const z2 = "Konto;DE00000000000000000000;BIC0;Bank;28.11.2025;28.11.2025;Lieferant Zwei GmbH;DE00000000000000000003;BIC3;" +
    "Überweisungsauftrag;Wärmemessdienst Heizkostenabrechnung;-1.281,93;EUR;100,00;;;;";
  // mit optionaler Titelzeile davor + Leerzeile
  const csv = "VB Umsaetze_KontoDummy_2025\r\n" + H + "\r\n" + z1 + "\r\n\r\n" + z2 + "\r\n";
  const r = calc.nkParseUmsatzCsv(csv);
  assert.equal(r.fehler, null);
  assert.equal(r.buchungen.length, 2);                 // Leerzeile übersprungen, Titelzeile ignoriert
  assert.equal(r.konto.iban, "DE00000000000000000000");
  const a = r.buchungen[0], b = r.buchungen[1];
  assert.equal(a.datum, "2025-05-05");
  assert.equal(a.betrag, 1075);                          // positiv -> Zahlungseingang
  assert.equal(a.name, "Vorname_2 Nachname_2");
  assert.equal(b.datum, "2025-11-28");
  assert.equal(b.betrag, -1281.93);                      // negativ, Tausenderpunkt korrekt geparst
  assert.ok(b.zweck.indexOf("Wärmemessdienst") === 0);   // Umlaut erhalten (UTF-8)
  assert.equal(b.buchungstext, "Überweisungsauftrag");
});
test("nkParseUmsatzCsv: ohne Titelzeile und Fehlerfälle (US-85)", () => {
  const H = "Bezeichnung Auftragskonto;IBAN Auftragskonto;BIC Auftragskonto;Bankname Auftragskonto;" +
    "Buchungstag;Valutadatum;Name Zahlungsbeteiligter;IBAN Zahlungsbeteiligter;" +
    "BIC (SWIFT-Code) Zahlungsbeteiligter;Buchungstext;Verwendungszweck;Betrag;Waehrung;" +
    "Saldo nach Buchung;Bemerkung;Gekennzeichneter Umsatz;Glaeubiger ID;Mandatsreferenz";
  const z = "Konto;DE00000000000000000000;BIC0;Bank;15.05.2025;15.05.2025;Amt Musterstadt;DE00000000000000000004;BIC4;Basislastschrift;Grundsteuer Q2;-439,08;EUR;1,0;;;;";
  const ok = calc.nkParseUmsatzCsv(H + "\n" + z);        // ohne Titelzeile, LF
  assert.equal(ok.buchungen.length, 1);
  assert.equal(ok.buchungen[0].betrag, -439.08);
  assert.equal(ok.buchungen[0].name, "Amt Musterstadt");
  const leer = calc.nkParseUmsatzCsv("nur irgendein Text\nohne Kopfzeile");
  assert.ok(leer.fehler);                                // keine Kopfzeile -> Fehler
  assert.equal(leer.buchungen.length, 0);
});
test("nkVorsortierung: Vorzeichen + interne Umbuchung (US-85)", () => {
  assert.equal(calc.nkVorsortierung({ betrag: 1075, buchungstext: "Dauerauftragsgutschr" }), "eingang");
  assert.equal(calc.nkVorsortierung({ betrag: -439.08, buchungstext: "Basislastschrift" }), "kosten");
  // positiver Betrag, aber interne Umbuchung -> ignorieren
  assert.equal(calc.nkVorsortierung({ betrag: 15000, buchungstext: "Spar/Fest/Termingeld" }), "ignorieren");
  assert.equal(calc.nkVorsortierung({ betrag: 0, buchungstext: "" }), "ignorieren");
  // negativer Betrag bleibt Kosten, auch wenn "Termingeld" im Text (Bedingung nur bei >0)
  assert.equal(calc.nkVorsortierung({ betrag: -10, buchungstext: "Termingeld" }), "kosten");
});
test("nkRegelSchluessel: IBAN bevorzugt, sonst normalisierter Name (US-86)", () => {
  assert.deepEqual(calc.nkRegelSchluessel({ iban: "DE00 0000 0000 0000 0000 01", name: "X" }), { schluessel: "DE00000000000000000001", typ: "iban" });
  assert.deepEqual(calc.nkRegelSchluessel({ iban: "", name: "Grün Test" }), { schluessel: "gruen test", typ: "name" });
});
test("nkMatchRegel: IBAN zuerst, dann Name; Umlaut-tolerant (US-86)", () => {
  const regeln = [
    { schluessel: "DE00000000000000000002", typ: "iban", ziel: { art: "mieter", einheitId: 2, mvId: 5 } },
    { schluessel: "gruen test gmbh", typ: "name", ziel: { art: "kosten", bez: "Gartenpflege" } },
  ];
  assert.deepEqual(calc.nkMatchRegel({ iban: "DE00 0000 0000 0000 0000 02", name: "egal" }, regeln), { art: "mieter", einheitId: 2, mvId: 5 });
  // kein IBAN-Treffer -> Name-Fallback, transliteriert matcht Umlaut-Regel
  assert.deepEqual(calc.nkMatchRegel({ iban: "", name: "Grün Test GmbH" }, regeln), { art: "kosten", bez: "Gartenpflege" });
  assert.equal(calc.nkMatchRegel({ iban: "DE00000000000000000009", name: "Unbekannt" }, regeln), null);
  assert.equal(calc.nkMatchRegel({ name: "x" }, []), null);
});
test("nkRegelUpsert: setzen/ersetzen/entfernen ohne Mutation (US-86)", () => {
  const tx = { iban: "DE00000000000000000001", name: "A" };
  let regeln = calc.nkRegelUpsert([], tx, { art: "ignorieren" });
  assert.equal(regeln.length, 1);
  assert.deepEqual(regeln[0].ziel, { art: "ignorieren" });
  // gleicher Schlüssel überschreibt (kein Duplikat)
  const regeln2 = calc.nkRegelUpsert(regeln, tx, { art: "kosten", bez: "Müll" });
  assert.equal(regeln2.length, 1);
  assert.deepEqual(regeln2[0].ziel, { art: "kosten", bez: "Müll" });
  assert.equal(regeln.length, 1); // Original unverändert (keine Mutation)
  // ziel=null entfernt
  assert.equal(calc.nkRegelUpsert(regeln2, tx, null).length, 0);
});
test("nkUmsatzFingerprint: stabil je Buchung, sensibel für Unterschiede (US-86)", () => {
  const a = { buchungstag: "05.05.2025", betrag: 1075, iban: "DE00 0001", zweck: "Miete Mai" };
  assert.equal(calc.nkUmsatzFingerprint(a), calc.nkUmsatzFingerprint({ buchungstag: "05.05.2025", betrag: 1075, iban: "DE000001", zweck: "miete  mai" }));
  assert.notEqual(calc.nkUmsatzFingerprint(a), calc.nkUmsatzFingerprint({ ...a, betrag: 1076 }));
});
test("nkMonatAusZweck: Monat aus Zweck, sonst Buchungstag (US-87)", () => {
  assert.equal(calc.nkMonatAusZweck("Miete Mai 2025", "2025-06-01"), "2025-05");
  assert.equal(calc.nkMonatAusZweck("Miete Mai", "2025-06-15"), "2025-05");       // Jahr aus Datum
  assert.equal(calc.nkMonatAusZweck("Dauerauftrag 03.2025", "2025-06-01"), "2025-03");
  assert.equal(calc.nkMonatAusZweck("Miete und Nebenkosten", "2025-04-05"), "2025-04"); // Fallback Datum
  assert.equal(calc.nkMonatAusZweck("März-Miete", "2025-01-01"), "2025-03");        // Umlaut
  assert.equal(calc.nkMonatAusZweck("Email-Gebuehr", "2025-07-09"), "2025-07");     // kein Fehltreffer auf "mai"
});
test("nkImportPlan: Kosten summiert, Zahlungen je MV/Monat, Dedupe (US-87/88)", () => {
  const regeln = [
    { schluessel: "DE00000000000000000002", typ: "iban", ziel: { art: "mieter", einheitId: 2, mvId: 5 } },
    { schluessel: "DE00000000000000000010", typ: "iban", ziel: { art: "kosten", bez: "Wasser" } },
    { schluessel: "DE00000000000000000099", typ: "iban", ziel: { art: "ignorieren" } },
  ];
  const bs = [
    { buchungstag: "05.05.2025", datum: "2025-05-05", iban: "DE00000000000000000002", betrag: 800, zweck: "Miete Mai" },
    { buchungstag: "26.01.2025", datum: "2025-01-26", iban: "DE00000000000000000010", betrag: -34.5, zweck: "Abschlag Wasser Q1" },
    { buchungstag: "14.04.2025", datum: "2025-04-14", iban: "DE00000000000000000010", betrag: -34.5, zweck: "Abschlag Wasser Q2" },
    { buchungstag: "29.05.2025", datum: "2025-05-29", iban: "DE00000000000000000099", betrag: 15000, zweck: "Termingeld" },
    { buchungstag: "01.01.2025", datum: "2025-01-01", iban: "DE00000000000000000077", betrag: -10, zweck: "Unbekannt" },
  ];
  const plan = calc.nkImportPlan(bs, regeln, { kostenBez: [], gesehen: [] });
  assert.equal(plan.kosten.length, 1);
  assert.equal(plan.kosten[0].bez, "Wasser");
  assert.equal(plan.kosten[0].summe, 69);          // 34,50 + 34,50, abs, summiert
  assert.equal(plan.kosten[0].anzahl, 2);
  assert.deepEqual(plan.neueKosten, ["Wasser"]);   // existiert noch nicht
  assert.equal(plan.zahlungen.length, 1);
  assert.deepEqual(plan.zahlungen[0], { einheitId: 2, mvId: 5, monat: "2025-05", betrag: 800 });
  assert.equal(plan.ignoriert, 1);                 // Termingeld
  assert.equal(plan.offen, 1);                     // Unbekannt (keine Regel)
  assert.equal(plan.fingerprints.length, 3);       // 2 Kosten + 1 Zahlung
  // Dedupe: bereits gesehene Fingerprints werden übersprungen
  const plan2 = calc.nkImportPlan(bs, regeln, { kostenBez: ["Wasser"], gesehen: plan.fingerprints });
  assert.equal(plan2.kosten.length, 0);
  assert.equal(plan2.zahlungen.length, 0);
  assert.deepEqual(plan2.neueKosten, []);
});
test("nkParseUmsatzCsv: Valutadatum-Ersatz + abweichende/unbekannte Namensspalte (US-85)", () => {
  const HEAD = "Bezeichnung Auftragskonto;IBAN Auftragskonto;BIC Auftragskonto;Bankname Auftragskonto;" +
    "Buchungstag;Valutadatum;COLNAME;IBAN Zahlungsbeteiligter;BIC (SWIFT-Code) Zahlungsbeteiligter;" +
    "Buchungstext;Verwendungszweck;Betrag;Waehrung;Saldo nach Buchung;Bemerkung;Gekennzeichneter Umsatz;Glaeubiger ID;Mandatsreferenz";
  // Buchungstag leer -> Datum aus Valutadatum; Namensspalte heißt "COLNAME" (unbekannt) -> Positions-Fallback (Spalte 6)
  const z = "Konto;DE00000000000000000000;BIC0;Bank;;15.05.2025;Amt Musterstadt;DE00000000000000000004;BIC4;Basislastschrift;Grundsteuer Q2;-439,08;EUR;1,0;;;;";
  const r = calc.nkParseUmsatzCsv(HEAD.replace("COLNAME","Beguenstigter/Zahlungspflichtiger") + "\n" + z);
  assert.equal(r.fehler, null);
  assert.equal(r.buchungen.length, 1);
  assert.equal(r.buchungen[0].datum, "2025-05-15");        // aus Valutadatum
  assert.equal(r.buchungen[0].buchungstag, "15.05.2025");
  assert.equal(r.buchungen[0].name, "Amt Musterstadt");    // Alias erkannt
  assert.equal(r.buchungen[0].betrag, -439.08);
  // völlig unbekannte Namensüberschrift -> Positions-Fallback greift (Spalte 6)
  const r2 = calc.nkParseUmsatzCsv(HEAD + "\n" + z);
  assert.equal(r2.buchungen[0].name, "Amt Musterstadt");
});
test("nkImportPlan: gelöschte Kostenart wird per Re-Import wiederhergestellt (US-88)", () => {
  const regeln = [
    { schluessel: "DE00000000000000000010", typ: "iban", ziel: { art: "kosten", bez: "Wasser" } },
    { schluessel: "DE00000000000000000002", typ: "iban", ziel: { art: "mieter", einheitId: 2, mvId: 5 } },
  ];
  const bs = [
    { buchungstag: "26.01.2025", datum: "2025-01-26", iban: "DE00000000000000000010", betrag: -34.5, zweck: "Abschlag Wasser Q1" },
    { buchungstag: "05.05.2025", datum: "2025-05-05", iban: "DE00000000000000000002", betrag: 800, zweck: "Miete Mai" },
  ];
  const erst = calc.nkImportPlan(bs, regeln, { kostenBez: [], gesehen: [] });
  // Re-Import, Kostenart "Wasser" existiert noch -> übersprungen (kein Doppel)
  const wiederVorhanden = calc.nkImportPlan(bs, regeln, { kostenBez: ["Wasser"], gesehen: erst.fingerprints });
  assert.equal(wiederVorhanden.kosten.length, 0);
  assert.equal(wiederVorhanden.zahlungen.length, 0);
  // Re-Import, "Wasser" wurde gelöscht (nicht in kostenBez) -> wird wiederhergestellt; Zahlung bleibt übersprungen
  const nachLoeschen = calc.nkImportPlan(bs, regeln, { kostenBez: [], gesehen: erst.fingerprints });
  assert.equal(nachLoeschen.kosten.length, 1);
  assert.equal(nachLoeschen.kosten[0].bez, "Wasser");
  assert.equal(nachLoeschen.kosten[0].summe, 34.5);
  assert.deepEqual(nachLoeschen.neueKosten, ["Wasser"]);
  assert.equal(nachLoeschen.zahlungen.length, 0);
});
test("nkImportPlan: Sonstige Ausgaben (nicht umlagefähig) einzeln übernommen, Zurechnungsjahr aus Belegdatum (US-130)", () => {
  const regeln = [
    { schluessel: "DE00000000000000000030", typ: "iban", ziel: { art: "ausgabe" } },
  ];
  const bs = [
    { buchungstag: "03.12.2025", datum: "2025-12-03", iban: "DE00000000000000000030", betrag: -8500, name: "Heiztechnik Müller GmbH", zweck: "Abschlagsrechnung Wärmepumpe" },
    { buchungstag: "14.01.2026", datum: "2026-01-14", iban: "DE00000000000000000030", betrag: -2500, name: "Heiztechnik Müller GmbH", zweck: "Schlussrechnung Wärmepumpe" },
  ];
  const plan = calc.nkImportPlan(bs, regeln, { kostenBez: [], gesehen: [], objektJahr: "2025" });
  assert.equal(plan.kosten.length, 0);
  assert.equal(plan.ausgaben.length, 2);
  assert.deepEqual(plan.ausgaben[0], { bez: "Abschlagsrechnung Wärmepumpe", dienstleister: "Heiztechnik Müller GmbH", betrag: 8500, datum: "2025-12-03", zurechnungsjahr: "2025", herkunft: "csv", csvSchluessel: { schluessel: "DE00000000000000000030", typ: "iban" } });
  // Zurechnungsjahr folgt dem Belegdatum, nicht dem übergebenen objektJahr-Fallback
  assert.equal(plan.ausgaben[1].zurechnungsjahr, "2026");
  assert.equal(plan.fingerprints.length, 2);
  // Dedupe beim Re-Import
  const plan2 = calc.nkImportPlan(bs, regeln, { kostenBez: [], gesehen: plan.fingerprints, objektJahr: "2025" });
  assert.equal(plan2.ausgaben.length, 0);
});
test("nkImportPlan: von der Regel gemerkter (korrigierter) Dienstleister hat Vorrang vor dem rohen Bankdaten-Namen (US-131-Feedback)", () => {
  const regeln = [
    { schluessel: "DE00000000000000000030", typ: "iban", ziel: { art: "ausgabe", dienstleister: "Heiztechnik Sonnenberg GmbH (korrigiert)" } },
  ];
  const bs = [{ buchungstag: "20.11.2025", datum: "2025-11-20", iban: "DE00000000000000000030", betrag: -10000, name: "HEIZTECHNIK SONNENBG GMBH", zweck: "Abschlag 2" }];
  const plan = calc.nkImportPlan(bs, regeln, { kostenBez: [], gesehen: [], objektJahr: "2025" });
  assert.equal(plan.ausgaben[0].dienstleister, "Heiztechnik Sonnenberg GmbH (korrigiert)");
});
test("nkRegelSetDienstleister: aktualisiert nur die passende Ausgabe-Regel, ohne Mutation (US-131-Feedback)", () => {
  const regeln = [
    { schluessel: "X", typ: "iban", ziel: { art: "ausgabe" } },
    { schluessel: "Y", typ: "iban", ziel: { art: "kosten", bez: "Wasser" } },
  ];
  const neu = calc.nkRegelSetDienstleister(regeln, "X", "iban", "Heiztechnik Sonnenberg GmbH");
  assert.deepEqual(neu[0], { schluessel: "X", typ: "iban", ziel: { art: "ausgabe", dienstleister: "Heiztechnik Sonnenberg GmbH" } });
  assert.deepEqual(neu[1], regeln[1]); // Kosten-Regel unangetastet
  assert.deepEqual(regeln[0].ziel, { art: "ausgabe" }); // Original unverändert
  // Kein Treffer (falscher Schlüssel oder falsche Art) -> Liste bleibt inhaltlich gleich
  assert.deepEqual(calc.nkRegelSetDienstleister(regeln, "Z", "iban", "Foo"), regeln);
  assert.deepEqual(calc.nkRegelSetDienstleister(regeln, "Y", "iban", "Foo")[1].ziel, { art: "kosten", bez: "Wasser" });
});
test("nkDatumAusDateiname: erkennt ISO- und deutsches Datum im Dateinamen, sonst leer (US-131-Feedback)", () => {
  assert.equal(calc.nkDatumAusDateiname("Rechnung_2025-12-03_Heiztechnik.pdf"), "2025-12-03");
  assert.equal(calc.nkDatumAusDateiname("Rechnung vom 03.12.2025.pdf"), "2025-12-03");
  assert.equal(calc.nkDatumAusDateiname("Rechnung vom 3.12.2025.pdf"), "2025-12-03"); // einstellig toleriert
  assert.equal(calc.nkDatumAusDateiname("scan001.pdf"), "");
  assert.equal(calc.nkDatumAusDateiname("Vertrag_2025-13-40.pdf"), ""); // ungueltiges Datum -> kein Fund
  assert.equal(calc.nkDatumAusDateiname(""), "");
});
test("nkDateiVorschlagAusName: Titel + Belegdatum/Zurechnungsjahr aus dem Dateinamen (US-131-Feedback)", () => {
  const mitDatum = calc.nkDateiVorschlagAusName("Rechnung_2025-12-03_Waermepumpe.pdf", "2026");
  assert.equal(mitDatum.datum, "2025-12-03");
  assert.equal(mitDatum.zurechnungsjahr, "2025"); // aus dem erkannten Datum, nicht dem Fallback
  assert.equal(mitDatum.bez.indexOf("2025-12-03"), -1); // Datum aus dem Titel entfernt
  assert.equal(mitDatum.bez, "Rechnung Waermepumpe");
  const ohneDatum = calc.nkDateiVorschlagAusName("Testbeleg-Waermepumpe-Schlussrechnung.pdf", "2026");
  assert.equal(ohneDatum.bez, "Testbeleg Waermepumpe Schlussrechnung");
  assert.equal(ohneDatum.datum, undefined); // kein Fund -> Feld fehlt, statt einen falschen Wert zu erzwingen
  assert.equal(ohneDatum.zurechnungsjahr, undefined);
});
test("nkAusgabeNeu / nkAusgabeJahrVorschlag: Vorbelegung Sonstige Ausgaben (US-130)", () => {
  assert.deepEqual(calc.nkAusgabeNeu("2025"), { bez: "", dienstleister: "", betrag: 0, datum: "", zurechnungsjahr: "2025" });
  assert.deepEqual(calc.nkAusgabeNeu(""), { bez: "", dienstleister: "", betrag: 0, datum: "", zurechnungsjahr: "" });
  assert.equal(calc.nkAusgabeJahrVorschlag("2026-01-14", "2025"), "2026"); // Belegdatum hat Vorrang
  assert.equal(calc.nkAusgabeJahrVorschlag("", "2025"), "2025");          // kein Datum -> Fallback
  assert.equal(calc.nkAusgabeJahrVorschlag("", ""), "");
});
test("nkBelegPfad / nkBelegDateiname: Ordnerzweig und Kürzel-Umbenennung (US-131)", () => {
  assert.deepEqual(calc.nkBelegPfad("2025"), ["Belege", "2025"]);
  assert.deepEqual(calc.nkBelegPfad(""), ["Belege", "ohne Jahr"]);
  assert.equal(calc.nkBelegDateiname({ zurechnungsjahr: "2025", laufendeNummer: 14, belegNr: 1, bez: "Heizung", dienstleister: "Viessmann", betrag: 1200, originalName: "Rechnung.pdf" }), "25-14_Heizung_Viessmann_1.200,00.pdf");
  assert.equal(calc.nkBelegDateiname({ zurechnungsjahr: "2025", laufendeNummer: 14, belegNr: 1, bez: "Heizung", dienstleister: "Viessmann", betrag: 1200, originalName: "Rechnung.PDF" }), "25-14_Heizung_Viessmann_1.200,00.pdf"); // Endung klein
  // kein Dienstleister -> ersatzweise der bereinigte Original-Dateiname als Vorbelegung (Ralf-Feedback 2026-07-30)
  assert.equal(calc.nkBelegDateiname({ zurechnungsjahr: "2025", laufendeNummer: 14, belegNr: 1, bez: "Wärmepumpe", dienstleister: "", betrag: 0, originalName: "Rechnung_Elektro_Hansen.jpg" }), "25-14_Wärmepumpe_Rechnung Elektro Hansen_0,00.jpg");
  // weder Bezeichnung noch Dienstleister noch Originalname -> nur Jahr-Nummer(+Betrag)
  assert.equal(calc.nkBelegDateiname({ zurechnungsjahr: "2025", laufendeNummer: 14, belegNr: 1, bez: "", dienstleister: "", betrag: 0, originalName: "" }), "25-14_0,00");
  // Bezeichnung ohne Dienstleister/Originalname -> nur Bezeichnung dran (keine Endung ohne originalName)
  assert.equal(calc.nkBelegDateiname({ zurechnungsjahr: "2025", laufendeNummer: 14, belegNr: 1, bez: "Grundsteuer", dienstleister: "", betrag: 500, originalName: "" }), "25-14_Grundsteuer_500,00");
  assert.equal(calc.nkBelegDateiname({ zurechnungsjahr: "2026", laufendeNummer: 3, belegNr: 1, bez: "Wasser", dienstleister: "Heiztechnik/Müller GmbH", betrag: 500, originalName: "x.pdf" }), "26-3_Wasser_Heiztechnik_Müller GmbH_500,00.pdf"); // Schrägstrich ersetzt (nkDokSegment)
  // Mehrere Belege an derselben Position: ab der zweiten Belegnummer eindeutige Namen (Kollisions-Fix)
  assert.equal(calc.nkBelegDateiname({ zurechnungsjahr: "2025", laufendeNummer: 16, belegNr: 1, bez: "Wärmepumpe", dienstleister: "Müller GmbH", betrag: 12000, originalName: "abschlag.pdf" }), "25-16_Wärmepumpe_Müller GmbH_12.000,00.pdf");
  assert.equal(calc.nkBelegDateiname({ zurechnungsjahr: "2025", laufendeNummer: 16, belegNr: 2, bez: "Wärmepumpe", dienstleister: "Müller GmbH", betrag: 10000, originalName: "schluss.pdf" }), "25-16-2_Wärmepumpe_Müller GmbH_10.000,00.pdf");
  assert.notEqual(
    calc.nkBelegDateiname({ zurechnungsjahr: "2025", laufendeNummer: 16, belegNr: 1, bez: "Wärmepumpe", dienstleister: "Müller GmbH", betrag: 12000, originalName: "abschlag.pdf" }),
    calc.nkBelegDateiname({ zurechnungsjahr: "2025", laufendeNummer: 16, belegNr: 2, bez: "Wärmepumpe", dienstleister: "Müller GmbH", betrag: 10000, originalName: "schluss.pdf" })
  );
});
test("nkBelegStatus: kein Beleg / ein Beleg reicht / mehrere brauchen die Schlussrechnung (US-131)", () => {
  assert.equal(calc.nkBelegStatus([]), "kein_beleg");
  assert.equal(calc.nkBelegStatus(undefined), "kein_beleg");
  assert.equal(calc.nkBelegStatus([{ dateiname: "25-1_Foo.pdf" }]), "vollstaendig"); // ein Beleg genügt
  assert.equal(calc.nkBelegStatus([{ dateiname: "a.pdf" }, { dateiname: "b.pdf" }]), "unvollstaendig"); // Teilzahlungen ohne Schlussrechnung
  assert.equal(calc.nkBelegStatus([{ dateiname: "a.pdf" }, { dateiname: "b.pdf", schlussrechnung: true }]), "vollstaendig");
});
test("nkBelegDuplikat: findet inhaltsgleiche Datei über Kosten und Ausgaben hinweg (US-131-Feedback)", () => {
  const kosten = [{ id: 1, bez: "Grundsteuer", belege: [{ dateiname: "25-1.pdf", hash: "abc" }] }];
  const ausgaben = [{ id: 10, bez: "Wärmepumpe", belege: [{ dateiname: "25-10.pdf", hash: "def" }] }];
  assert.deepEqual(calc.nkBelegDuplikat(kosten, ausgaben, "abc"), { art: "kosten", bez: "Grundsteuer", dateiname: "25-1.pdf" });
  assert.deepEqual(calc.nkBelegDuplikat(kosten, ausgaben, "def"), { art: "ausgabe", bez: "Wärmepumpe", dateiname: "25-10.pdf" });
  assert.equal(calc.nkBelegDuplikat(kosten, ausgaben, "xyz"), null);
  assert.equal(calc.nkBelegDuplikat(kosten, ausgaben, ""), null);
  assert.equal(calc.nkBelegDuplikat([], [], "abc"), null);
});
test("nkDateiTitelVorschlag: Bezeichnungs-Vorschlag aus Dateiname (US-131-Feedback)", () => {
  assert.equal(calc.nkDateiTitelVorschlag("Testbeleg-Waermepumpe-Schlussrechnung.pdf"), "Testbeleg Waermepumpe Schlussrechnung");
  assert.equal(calc.nkDateiTitelVorschlag("Rechnung_2025_12_03.PDF"), "Rechnung 2025 12 03");
  assert.equal(calc.nkDateiTitelVorschlag("scan.jpg"), "scan");
  assert.equal(calc.nkDateiTitelVorschlag(""), "");
  assert.equal(calc.nkDateiTitelVorschlag(null), "");
});
test("nkArrMove: Element verschieben ohne Mutation (US-89)", () => {
  const a = ["A", "B", "C", "D"];
  assert.deepEqual(calc.nkArrMove(a, 0, 2), ["B", "C", "A", "D"]);
  assert.deepEqual(calc.nkArrMove(a, 3, 0), ["D", "A", "B", "C"]);
  assert.deepEqual(a, ["A", "B", "C", "D"]);            // Original unverändert
  assert.deepEqual(calc.nkArrMove(a, 1, 99), ["A", "C", "D", "B"]); // to geklemmt
  assert.deepEqual(calc.nkArrMove(a, 9, 0), ["A", "B", "C", "D"]);  // ungültiges from
});
test("nkRubrikenListe: objekt-eigene Liste, sonst Default; benutzte ergänzt (US-89)", () => {
  // Default, wenn objekt.rubriken fehlt
  assert.deepEqual(calc.nkRubrikenListe({}, []), calc.NK_RUBRIKEN);
  // objekt-eigene Reihenfolge wird genutzt
  const obj = { rubriken: ["Betriebskosten", "Heizkosten"] };
  assert.deepEqual(calc.nkRubrikenListe(obj, []), ["Betriebskosten", "Heizkosten"]);
  // eine benutzte, aber nicht gelistete Rubrik wird hinten ergänzt
  const k = [{ bez: "X", rubrik: "Garten" }];
  assert.deepEqual(calc.nkRubrikenListe(obj, k), ["Betriebskosten", "Heizkosten", "Garten"]);
});
test("nkListeEinsortieren: per id vor Ziel einsortieren, sonst ans Ende (US-89 Phase 2)", () => {
  const items = [{id:1},{id:2},{id:3},{id:4}];
  // 4 vor 2 einsortieren
  assert.deepEqual(calc.nkListeEinsortieren(items, 4, 2).map(x=>x.id), [1,4,2,3]);
  // 1 vor 4
  assert.deepEqual(calc.nkListeEinsortieren(items, 1, 4).map(x=>x.id), [2,3,1,4]);
  // zielId null -> ans Ende
  assert.deepEqual(calc.nkListeEinsortieren(items, 2, null).map(x=>x.id), [1,3,4,2]);
  // unbekanntes Ziel -> ans Ende
  assert.deepEqual(calc.nkListeEinsortieren(items, 2, 99).map(x=>x.id), [1,3,4,2]);
  // unbekanntes drag -> unverändert; Original nicht mutiert
  assert.deepEqual(calc.nkListeEinsortieren(items, 99, 1).map(x=>x.id), [1,2,3,4]);
  assert.deepEqual(items.map(x=>x.id), [1,2,3,4]);
});
test("nkFreischaltCode/Gueltig: an Objekt+Jahr gebunden, offline prüfbar (US-40)", () => {
  const obj = { name: "Vorname_1 Nachname_1", von: "2025-01-01", bis: "2025-12-31" };
  const code = calc.nkFreischaltCode(obj);
  assert.match(code, /^[A-Z0-9]{4}-[A-Z0-9]{4}$/);            // Format XXXX-XXXX
  assert.equal(calc.nkFreischaltGueltig(code, obj), true);    // korrekter Code
  assert.equal(calc.nkFreischaltGueltig(code.toLowerCase().replace('-',' '), obj), true); // tolerant (Klein/Trenner)
  assert.equal(calc.nkFreischaltGueltig("XXXX-YYYY", obj), false); // falscher Code
  assert.equal(calc.nkFreischaltGueltig("", obj), false);     // leer
  // anderes Jahr -> anderer Code (Bindung an Jahr)
  assert.notEqual(calc.nkFreischaltCode(obj), calc.nkFreischaltCode({ ...obj, von: "2026-01-01", bis: "2026-12-31" }));
  // anderes Objekt -> anderer Code
  assert.notEqual(calc.nkFreischaltCode(obj), calc.nkFreischaltCode({ ...obj, name: "Anderes Objekt" }));
});
test("nkVorjahrUebernehmen: Freischaltung wird NICHT ins Folgejahr übernommen (US-40)", () => {
  const src = { objekt: { addr: "Teststr. 1", name: "Obj", von: "2025-01-01", bis: "2025-12-31", freigeschaltet: true },
    einheiten: [{ id: 1, name: "EG", flaeche: 70, personen: 2, mv: [{ mieter: "M", von: "2025-01-01", bis: "2025-12-31", vmonat: 0, vmonate: 12, voraus: 0 }] }], kosten: [] };
  const neu = calc.nkVorjahrUebernehmen(src);
  assert.equal(neu.objekt.freigeschaltet, false);   // Folgejahr eigenständig zu bezahlen
  assert.equal(neu.objekt.von, "2026-01-01");
});

test("nkObjektJahr: Jahr aus von/bis", () => {
  assert.equal(calc.nkObjektJahr({ objekt: { von: "2025-01-01", bis: "2025-12-31" } }), "2025");
  assert.equal(calc.nkObjektJahr({ objekt: { bis: "2024-12-31" } }), "2024");
  assert.equal(calc.nkObjektJahr({ objekt: {} }), "");
  assert.equal(calc.nkObjektJahr(null), "");
});

test("nkFindVorjahr: gleiche Adresse, Jahr-1", () => {
  const objekte = [
    { objekt: { addr: "Musterstr. 1", von: "2024-01-01", bis: "2024-12-31" }, kosten: [] }, // Vorjahr
    { objekt: { addr: "Musterstr. 1", von: "2025-01-01", bis: "2025-12-31" }, kosten: [] }, // aktiv
    { objekt: { addr: "Andere Str. 9", von: "2024-01-01", bis: "2024-12-31" }, kosten: [] }, // anderes Objekt
  ];
  const vj = calc.nkFindVorjahr(objekte, 1);
  assert.equal(vj && vj.objekt.von, "2024-01-01");
  // Umlaut-Toleranz in der Adresse (nkNormName)
  const o2 = [
    { objekt: { addr: "Grüner Weg 2", von: "2024-01-01" }, kosten: [] },
    { objekt: { addr: "Gruener Weg 2", von: "2025-01-01" }, kosten: [] },
  ];
  assert.ok(calc.nkFindVorjahr(o2, 1));
  // kein Vorjahr vorhanden
  assert.equal(calc.nkFindVorjahr([objekte[1]], 0), null);
});

test("nkVorjahrKostenMap: Beträge je normalisierter Bezeichnung summiert", () => {
  const snap = { kosten: [
    { bez: "Heizkosten", betrag: 1180 },
    { bez: "Wasser", betrag: 410 },
    { bez: "heizkosten", betrag: 20 }, // gleiche Bezeichnung (Groß/Klein) -> summiert
    { bez: "", betrag: 99 },           // ohne Bezeichnung -> ignoriert
  ] };
  const m = calc.nkVorjahrKostenMap(snap);
  assert.equal(m[calc.nkNormName("Heizkosten")], 1200);
  assert.equal(m[calc.nkNormName("Wasser")], 410);
  assert.equal(Object.keys(m).length, 2);
});

test("nkVorjahrEinheit / nkVorjahrVmonat: Match über Einheit-/Mieternamen", () => {
  const snap = { einheiten: [
    { name: "EG links", flaeche: 70, personen: 2, mv: [{ mieter: "Müller", vmonat: 150 }] },
    { name: "OG", flaeche: 55, personen: 1, mv: [{ mieter: "Schmidt", vmonat: 120 }, { mieter: "Klein", vmonat: 90 }] },
  ] };
  assert.equal(calc.nkVorjahrEinheit(snap, "eg links").flaeche, 70);   // normalisiert
  assert.equal(calc.nkVorjahrEinheit(snap, "Gibtsnicht"), null);
  assert.equal(calc.nkVorjahrVmonat(snap, "EG links", "Mueller"), 150); // Umlaut-Toleranz im Mieter
  assert.equal(calc.nkVorjahrVmonat(snap, "OG", "Klein"), 90);          // zweites MV per Mieter
  assert.equal(calc.nkVorjahrVmonat(snap, "OG", "Unbekannt"), 120);     // Fallback: erstes MV
  assert.equal(calc.nkVorjahrVmonat(snap, "weg", "x"), null);           // Einheit fehlt
});

test("nkVorjahrMv: Mietverhältnis je Einheit über Position", () => {
  const snap = { einheiten: [
    { name: "EG", mv: [{ mieter: "Alt-Mieter", von: "2024-01-01", bis: "2024-12-31" }] },
    { name: "OG", mv: [{ mieter: "A" }, { mieter: "B" }] },
  ] };
  assert.equal(calc.nkVorjahrMv(snap, "eg", 0).mieter, "Alt-Mieter");
  assert.equal(calc.nkVorjahrMv(snap, "OG", 1).mieter, "B");
  assert.equal(calc.nkVorjahrMv(snap, "OG", 2), null); // Position fehlt
  assert.equal(calc.nkVorjahrMv(snap, "weg", 0), null); // Einheit fehlt
});

test("nkVorjahrHeizblock: Heizblock über Bezeichnung", () => {
  const snap = { kosten: [
    { typ: "heizung", bez: "Heizung (Erdgas)", menge: 1200, preis: 0.09, betrag: 108 },
    { bez: "Grundsteuer", betrag: 300 },
  ] };
  assert.equal(calc.nkVorjahrHeizblock(snap, "Heizung (Erdgas)").menge, 1200);
  assert.equal(calc.nkVorjahrHeizblock(snap, "Grundsteuer"), null); // keine Heizung
  assert.equal(calc.nkVorjahrHeizblock(snap, "gibtsnicht"), null);
});

/* US-115: Golden-Master über den realitätsnahen Lindenhof-Datensatz. Sichert ab, dass sich die
   Abrechnung (Verteilung, Heizungs-Grund/Verbrauch-Split, USt, CO2, Summen, Saldo) nicht unbemerkt
   ändert. Die Fixture (lindenhof-2025.fixture.json) enthält gemischte Vorsteuersätze, einen
   Heizblock mit Verbrauch je Einheit und einen gewerblichen Mieter. Ändert sich die Rechenlogik
   bewusst, wird `erwartet` mit Begründung aktualisiert (nicht stillschweigend).
   2026-07-13: Heizblock "Heizung (Erdgas)" bekam zusätzlich `gesamtmenge:48000` (Techem-Import-
   Pfad, s. nkVerbrauchGesamt) – bewusst höher als die Summe der vier erfassten Einzelverbräuche
   (46000), wie es bei einem Hauptzähler ggü. den Wohnungszählern real vorkommt. Dadurch verteilt
   der Verbrauchs-Split nur noch 46000/48000 statt 100 % des Blocks – die neuen `erwartet`-Werte
   sind niedriger als zuvor.
   2026-12-29 (US-142): centgenaue Verteilung. Jede Kostenposition geht auf den Cent auf, Endsummen sind die Summe der
   gedruckten Zeilen. Dadurch verschieben sich Mieterbeträge um höchstens 2 Cent; Verteilungsregeln sind unverändert. */
test("Golden-Master: Lindenhof-Abrechnung bleibt stabil (US-115)", () => {
  const d = require("./lindenhof-2025.fixture.json");
  const r2 = n => Math.round((+n || 0) * 100) / 100;
  const ab = calc.nkObjektAbrechnung(d.einheiten, d.kosten, d.objekt);
  const snap = {
    summeAnteil: r2(ab.summeAnteil), summeVoraus: r2(ab.summeVoraus), summeSaldo: r2(ab.summeSaldo),
    einheiten: ab.einheiten.map(e => ({
      name: e.name, unitShare: r2(e.unitShare), leerstandBetrag: r2(e.leerstandBetrag),
      mv: e.mietverhaeltnisse.map(m => ({ mieter: m.mieter, gewerblich: !!m.gewerblich, netto: r2(m.netto), ust: r2(m.ust), brutto: r2(m.brutto), saldo: r2(m.saldo) }))
    }))
  };
  const erwartet = {
    summeAnteil: 14064.34, summeVoraus: 7080, summeSaldo: 6984.34, // US-64: Yilmaz ab Juli 130 statt 120 € (+60 €); US-190: Petersen Einmalzahlung (+200 €)
    einheiten: [
      { name: "EG links", unitShare: 3508.86, leerstandBetrag: 0, mv: [
        { mieter: "Familie Brandt", gewerblich: false, netto: 3508.86, ust: 0, brutto: 3443.11, saldo: 1643.11 } ] },
      { name: "EG rechts", unitShare: 2679.44, leerstandBetrag: 0, mv: [
        { mieter: "Frau Yilmaz", gewerblich: false, netto: 2679.45, ust: 0, brutto: 2629.48, saldo: 1129.48 } ] },
      { name: "1. OG", unitShare: 4337.2, leerstandBetrag: 356.49, mv: [
        { mieter: "Herr Novak", gewerblich: false, netto: 2887.5, ust: 0, brutto: 2834, saldo: 1474 },
        { mieter: "Familie Schäfer", gewerblich: false, netto: 1093.21, ust: 0, brutto: 1072.95, saldo: 532.95 } ] },
      { name: "DG", unitShare: 3569.74, leerstandBetrag: 0, mv: [
        { mieter: "Herr Petersen", gewerblich: true, netto: 3185.27, ust: 605.2, brutto: 3728.31, saldo: 1848.31 } ] }
    ]
  };
  assert.deepEqual(snap, erwartet);
});

/* US-115 (letztes AC): Abdeckungs-Wächter – stellt sicher, dass die Lindenhof-Fixture die
   abrechnungsrelevanten Pfade weiterhin enthält, damit die Abdeckung nicht unbemerkt erodiert.
   Definition of Done: Wer ein neues abrechnungsrelevantes Feature baut, erweitert die Fixture um
   den neuen Pfad UND diese Liste (siehe CLAUDE.md). */
test("US-115: Lindenhof-Fixture deckt die abrechnungsrelevanten Pfade ab", () => {
  const d = require("./lindenhof-2025.fixture.json");
  const mvs = d.einheiten.reduce((a, e) => a.concat(e.mv || []), []);
  assert.ok(d.einheiten.length >= 3, "mehrere Einheiten");
  assert.ok(mvs.some(m => m.gewerblich), "mindestens ein gewerblicher Mieter (USt-Pfad)");
  assert.ok(d.einheiten.some(e => (e.mv || []).length > 1), "Mieterwechsel/unterjähriges Mietverhältnis");
  assert.ok(mvs.some(m => calc.nkVorausListe(m).length), "Vorauszahlung ändert sich im Jahr (US-64)");
  assert.ok(mvs.some(m => calc.nkSonderSumme(m) > 0), "Einmalzahlung auf die Nebenkosten (US-190)");
  const heiz = d.kosten.filter(k => k.typ === "heizung");
  assert.ok(heiz.some(k => calc.nkHeizSplitAktiv(k, d.einheiten)), "Heizblock mit aktivem Grund-/Verbrauchs-Split");
  assert.ok(heiz.some(k => (+k.gesamtmenge || 0) > 0), "Verbrauchsposition mit Techem-Import-Gesamtmenge (nkVerbrauchGesamt-Pfad)");
  const saetze = new Set(d.kosten.map(k => +k.vorsteuer || 0));
  [0, 7, 19].forEach(s => assert.ok(saetze.has(s), "Vorsteuersatz " + s + " % in den Kosten vertreten"));
  /* US-142: Es gibt Positionen, die mit einfachem Runden nicht aufgingen – sonst prüfte der Golden-Master die Restcents nicht. */
  const c = n => Math.round(n * 100), K = calc.nkExpandHeizSplit(d.kosten, d.einheiten);
  assert.ok(K.some(k => { const ex = d.einheiten.map(e => k.betrag * calc.nkFaktorFuer(e, k, d.einheiten)); return Math.abs(ex.reduce((a, x) => a + x, 0) - k.betrag) < 1e-6 && ex.reduce((a, x) => a + c(x), 0) !== c(k.betrag); }), "Restcent-Pfad (US-142)");
});

test("Vorauszahlung ändert sich ab einem Monat (US-64)", () => {
  const O={von:"2025-01-01",bis:"2025-12-31"}, M=x=>Object.assign({mieter:"M",von:"2025-01-01",bis:"2025-12-31",vmonat:150,vmonate:12,voraus:1800,einmal:0,grundmiete:800},x);
  assert.equal(calc.nkVorausSumme(M(),O),1800); assert.equal(calc.nkMonatNK(M(),"2025-07"),150); // ohne Änderung wie bisher
  const m=calc.nkVorausAendern(M(),[{ab:"2025-10",betrag:200},{ab:"2025-07",betrag:180}],O);
  assert.deepEqual([m.voraus,m.vjahr,m.vmonate],[6*150+3*180+3*200,2040,12]); assert.deepEqual(m.vorausAb.map(a=>a.ab),["2025-07","2025-10"]);
  assert.deepEqual(["2025-06","2025-07","2025-10"].map(k=>calc.nkMonatNK(m,k)),[150,180,200]); assert.equal(calc.nkMonatNK(m),200);
  assert.equal(calc.nkVorausSumme(Object.assign({},m,{einmal:100}),O),2140); // Einmalzahlung zählt weiter mit
  assert.equal(calc.nkVorausSumme(Object.assign({},m,{bis:"2025-08-31",laeuft:false}),O),6*150+2*180); // Auszug
  assert.equal(calc.nkVorausSumme(Object.assign({},m,{von:"2025-08-15"}),O),2*180+3*200); // Einzug nach der ersten Änderung
  assert.equal(calc.nkMieterAbrechnung({id:1,name:"E",flaeche:1,mv:[m]},m,[],O,[{id:1,name:"E",flaeche:1,mv:[m]}]).vorauszahlung,2040);
  assert.equal(calc.nkMietrueckstand(m,"2025-12-31",O.von,O.bis),12*800+2040);
  // Änderung auf 0 und von 0
  assert.equal(calc.nkVorausAendern(M(),[{ab:"2025-07",betrag:0}],O).voraus,900); assert.equal(calc.nkVorausAendern(M({vmonat:0,voraus:0}),[{ab:"2025-07",betrag:50}],O).voraus,300);
  // rückwirkend: eingefrorenes Soll wandert mit, Gezahltes bleibt
  const r=calc.nkVorausAendern(M({erhalten:{"2025-06":950,"2025-07":950},sollSnap:{"2025-06":950,"2025-07":950},bezahlt:{"2025-08":true}}),[{ab:"2025-07",betrag:180}],O);
  assert.deepEqual([r.sollSnap,r.erhalten],[{"2025-06":950,"2025-07":980},{"2025-06":950,"2025-07":950,"2025-08":950}]);
  const z=calc.nkVorausAendern(r,[],O); assert.deepEqual([z.voraus,"vorausAb" in z,z.sollSnap["2025-07"]],[1800,false,950]); // Löschen stellt alles zurück
  // Folgejahr beginnt mit dem zuletzt gültigen Betrag
  const neu=calc.nkVorjahrUebernehmen({objekt:O,einheiten:[{id:1,name:"E",mv:[m]}],kosten:[],zahlung:{}}).einheiten[0].mv[0];
  assert.deepEqual([neu.vmonat,neu.voraus,"vorausAb" in neu],[200,2400,false]); assert.equal(m.vmonat,150);
  assert.equal(calc.nkVorjahrVmonat({einheiten:[{name:"E",mv:[m]}]},"E","M"),200);
});

test("US-179: Mieteingänge ohne Monat decken den ältesten offenen Monat", () => {
  const O={von:"2025-01-01",bis:"2025-12-31"}, M=x=>Object.assign({von:"2025-01-01",laeuft:true,grundmiete:800,vmonat:190},x), T=(d,z,b)=>({datum:"2025-"+d,betrag:b||990,zweck:z||"Miete Musterweg 1"});
  const ordne=(l,m,o)=>calc.nkMieteZuordnen(l,m||M(),Object.assign({objekt:O,auszug:l.map(z=>z.datum)},o)).map(r=>r.monat.slice(5)).join(" ");
  assert.equal(ordne([T("04-02"),T("05-02"),T("05-30"),T("07-01")]),"04 05 06 07"); // Ralfs Fall
  assert.equal(ordne([T("07-01"),T("05-30"),T("05-02"),T("04-02")]),"07 06 05 04"); // Auszug mit neuester Buchung zuerst
  assert.equal(ordne([T("01-30"),T("02-27"),T("03-31")],M(),{auszug:["2025-01-20","2025-03-31"]}),"01 02 03"); // zahlt immer am Monatsende
  assert.equal(ordne([T("04-02"),T("06-02"),T("07-02")],M(),{auszug:["2025-04-01","2025-07-31"]}),"04 05 06"); // Mai fehlt: wird zuerst gedeckt, offen bleibt genau eine Miete
  assert.equal(ordne([T("07-02")],M(),{tage:["2025-01-02","2025-02-03","2025-03-03"],gebucht:["01","02","03"].map(k=>({monat:"2025-"+k,betrag:990,datum:"2025-"+k+"-03"})),auszug:["2025-07-01","2025-07-31"]}),"07"); // Lücke ohne Auszug zählt nicht als offen
  assert.equal(ordne([T("06-02")],M(),{auszug:["2025-05-28","2025-06-30"]}),"06"); // angeschnittener Mai
  assert.equal(ordne([T("05-02"),T("05-30","Miete Mai 2025")]),"06 05"); // genannter Monat gewinnt, auch bei späterer Buchung
  // von Hand abgehakt: dieselbe Zahlung, nicht der nächste Monat
  assert.equal(ordne([T("05-02")],M({erhalten:{"2025-05":990}})),"05"); assert.equal(ordne([T("05-02"),T("05-30")],M({erhalten:{"2025-05":990,"2025-06":990}})),"05 06");
  assert.equal(ordne([T("05-02")],M({erhalten:{"2025-03":990,"2025-04":990}}),{auszug:["2025-03-01","2025-05-31"]}),"05");
  assert.equal(ordne([T("05-02")],M({bezahlt:{"2025-04":true}}),{auszug:["2025-04-01","2025-05-31"]}),"05");
  // Teilzahlung, Rest, kleine Abweichung, Fremdes
  assert.equal(ordne([T("05-02","Miete",300),T("05-20","Rest",690),T("06-02")]),"05 05 06"); assert.equal(ordne([T("05-02","",960),T("06-02","",960),T("07-02","",960)]),"05 06 07");
  assert.equal(ordne([T("05-02"),T("05-12","Nachzahlung Nebenkostenabrechnung 2024",240),T("05-15","Kaution",990)]),"05 05 05");
  // Rückbuchung geht zu ihrer Zahlung, der Monat ist danach wieder offen
  assert.equal(ordne([T("05-02"),T("05-30"),T("06-03","Rücklastschrift",-990),T("06-10")]),"05 06 06 06");
  // Jahreswechsel und Auszug
  const z=[{datum:"2025-12-02",betrag:990,zweck:"Miete"},{datum:"2025-12-30",betrag:990,zweck:"Miete"}]; assert.deepEqual(calc.nkMieteZuordnen(z,M(),{objekt:O,auszug:["2025-12-01","2025-12-31"]}).map(r=>r.monat),["2025-12","2026-01"]);
  assert.deepEqual(calc.nkMieteZuordnen(z,M({von:"2026-01-01"}),{objekt:{von:"2026-01-01",bis:"2026-12-31"}}).map(r=>r.monat),["2025-12","2026-01"]);
  assert.equal(ordne([T("05-02"),T("05-30")],M({laeuft:false,bis:"2025-05-31"})),"05 05");
  // Mieterhöhung mitten im Jahr: das neue Soll gilt erst ab seinem Monat
  assert.equal(ordne([T("06-02"),T("06-30","",1020)],M({vorausAb:[{ab:"2025-07",betrag:220}]})),"06 07");
});
test("US-191: frühere Mieter gestaffelt", () => {
  const O={von:"2025-01-01",bis:"2025-12-31"}, S=(mv,h)=>calc.nkMieterStaffel({mv},O,h||"2025-10-15").join(), m=(von,bis)=>bis?{von,bis}:{von,laeuft:true};
  assert.equal(S([m("2020-01-01","2023-12-31"),m("2024-01-01","2025-06-30"),m("2025-07-01")]),"weitere,zeile,voll");
  assert.equal(S([m("2020-01-01","2025-06-30"),m("2025-07-01","2025-12-31"),m("2026-01-01")],"2026-05-01"),"zeile,voll,weitere"); // vergangener Zeitraum: letzter Mieter darin
  assert.equal(S([m("2020-01-01","2025-10-31"),m("2025-11-01")]),"voll,voll"); // Nachfolger steht schon fest
  assert.equal(S([m("2020-01-01","2025-03-31"),m("2025-04-01","2025-06-30")]),"zeile,voll"); // Leerstand
  assert.equal(S([m("2010-01-01","2015-12-31"),m("2016-01-01","2020-12-31")]),"weitere,voll"); assert.equal(S([]),""); assert.equal(S([{von:"",bis:""}]),"voll");
});
test("US-190: Einmalzahlung zählt als Vorauszahlung, Nachzahlung zählt nirgends", () => {
  const O={von:"2025-01-01",bis:"2025-12-31"}, M=x=>Object.assign({id:7,mieter:"M",von:"2025-01-01",bis:"2025-12-31",vmonat:150,vmonate:12,voraus:1800,einmal:0,grundmiete:800,erhalten:{"2025-03":1250}},x);
  const S=(art,betrag,x)=>Object.assign({id:1,art,datum:"2025-03-10",betrag},x);
  const m=calc.nkSonderSetzen(M(),[S("voraus",300)]); assert.deepEqual([m.einmal,m.voraus,calc.nkVorausSumme(m,O),calc.nkMonatNK(m)],[300,2100,2100,150]);
  calc.nkSonderSetzen(m,[S("abrechnung",300)]); assert.deepEqual([m.einmal,m.voraus],[0,1800]); calc.nkSonderSetzen(m,[]); assert.ok(!("sonder" in m));
  assert.equal(calc.nkSonderSetzen(M({einmal:50,voraus:1850}),[S("voraus",300)]).voraus,2150); // älterer Wert ohne Datum bleibt
  assert.equal(calc.nkMonatNK(calc.nkSonderSetzen(M({vmonat:0,voraus:1200}),[S("voraus",600)])),100); // kein höheres Monatssoll
  const ab=calc.nkVorausAendern(calc.nkSonderSetzen(M(),[S("voraus",300)]),[{ab:"2025-07",betrag:180}],O); assert.deepEqual([ab.voraus,ab.vjahr],[2280,1980]);
  const neu=calc.nkVorjahrUebernehmen({objekt:O,einheiten:[{id:1,name:"E",mv:[Object.assign(ab,{zahlZu:"2025-06"})]}],kosten:[],zahlung:{}}).einheiten[0].mv[0]; assert.deepEqual([neu.einmal,neu.voraus,"sonder" in neu,"zahlZu" in neu],[0,2160,false,false]);
  // vom Konto: aus dem Monat heraus und wieder zurück
  const e={fp:"x",art:"mieter",id:7,monat:"2025-03",betrag:300,datum:"2025-03-12",zweck:"Nachzahlung Nebenkosten 2024"}, G=[e], k=M();
  assert.deepEqual(calc.nkSonderHinweise(k,G).map(h=>h.grund),["text"]); calc.nkSonderAusBuchung(k,e,"voraus");
  assert.deepEqual([k.erhalten["2025-03"],k.voraus,e.monat,e.sonder,k.sonder[0].bank],[950,2100,"",1,true]); assert.equal(calc.nkSonderHinweise(k,G).length,0);
  calc.nkSonderEntfernen(k,1,G); assert.deepEqual([k.erhalten["2025-03"],k.voraus,e.monat,"sonder" in e],[1250,1800,"2025-03",false]);
  // von Hand erfasst, danach im Kontoauszug: melden und verknüpfen statt doppelt zählen
  const h=calc.nkSonderSetzen(M(),[S("voraus",300)]); e.zweck="Überweisung"; assert.deepEqual(calc.nkSonderHinweise(h,G).map(x=>x.grund),["zwilling"]);
  calc.nkSonderAusBuchung(h,e,"voraus"); assert.deepEqual([h.voraus,h.sonder.length,h.sonder[0].datum],[2100,1,"2025-03-12"]);
});
test("US-190: abgeschlossene Monate zählen nicht zum Rückstand", () => {
  const O={von:"2025-01-01",bis:"2025-12-31"}, m={von:"2025-01-01",laeuft:true,grundmiete:1000,vmonat:0,voraus:0,erhalten:{"2025-01":400,"2025-05":1000}}, F=["2025-01","2025-02","2025-03","2025-04","2025-05"];
  assert.equal(calc.nkMietstand(m,F).stand,3600); m.zahlZu="2025-03"; assert.deepEqual([calc.nkMietstand(m,F).stand,calc.nkMietstand(m,F).offen.join()],[1000,"2025-04"]);
  assert.equal(calc.nkMietrueckstand(m,"2025-12-31",O.von,O.bis),8000); m.zahlZu="2025-12"; assert.equal(calc.nkMietrueckstand(m,"2025-12-31",O.von,O.bis),0); assert.equal(calc.nkMietstand(m,F).stand,0);
  // neue Zahlungen füllen keine abgeschlossenen Monate auf
  const z=[{datum:"2025-04-02",betrag:1000,zweck:"Miete"}], opt={objekt:O,auszug:["2025-01-02","2025-04-30"],gebucht:[{monat:"2025-04",betrag:0}]};
  assert.equal(calc.nkMieteZuordnen(z,Object.assign({},m,{erhalten:{},zahlZu:"2025-03"}),opt)[0].monat,"2025-04"); assert.equal(calc.nkMieteZuordnen(z,Object.assign({},m,{erhalten:{},zahlZu:""}),opt)[0].monat,"2025-01");
});
test("US-179: Stand je Mieter rechnet Überzahltes gegen", () => {
  const m={von:"2025-01-01",laeuft:true,grundmiete:1000,erhalten:{"2025-01":1000,"2025-02":2000,"2025-03":0}}, F=["2025-01","2025-02","2025-03"], S=(x,f,b)=>{const s=calc.nkMietstand(Object.assign({},m,x),f||F,b);return [s.stand,s.offen.join()];};
  assert.deepEqual(S(),[0,"2025-03"]); assert.deepEqual(S({},F.concat("2025-04")),[1000,"2025-03,2025-04"]);
  assert.deepEqual(S({erhalten:{"2025-01":1000,"2025-02":1000,"2025-03":1000,"2025-04":1000}}),[-1000,""]); assert.deepEqual(S({erhalten:{"2025-01":1000,"2025-02":1000,"2025-03":1000,"2026-01":1000}},F,"2025-12"),[0,""]);
  assert.deepEqual(S({erhalten:{},bezahlt:{"2025-01":true,"2025-02":true}}),[1000,"2025-03"]); assert.deepEqual(calc.nkMietstand(m,[]).stand,0);
});

test("nkColLetter: Spaltenbuchstabe für Excel-Formeln (US-117)", () => {
  assert.equal(calc.nkColLetter(1), "A");
  assert.equal(calc.nkColLetter(26), "Z");
  assert.equal(calc.nkColLetter(27), "AA");
  assert.equal(calc.nkColLetter(52), "AZ");
  assert.equal(calc.nkColLetter(53), "BA");
  assert.equal(calc.nkColLetter(702), "ZZ");
  assert.equal(calc.nkColLetter(703), "AAA");
});

test("nkEurProQm: EUR/m² je Kostenart und gesamt (US-106)", () => {
  const r = calc.nkEurProQm([{bez:"A",betrag:1200},{bez:"B",betrag:600}], 100);
  assert.equal(r.flaeche, 100);
  assert.equal(r.zeilen[0].jahr, 12); assert.equal(r.zeilen[0].monat, 1);
  assert.equal(r.zeilen[1].jahr, 6);  assert.equal(r.zeilen[1].monat, 0.5);
  assert.equal(r.gesamt.betrag, 1800); assert.equal(r.gesamt.jahr, 18); assert.equal(r.gesamt.monat, 1.5);
  // ohne Fläche: 0 statt Division durch null
  assert.equal(calc.nkEurProQm([{betrag:100}], 0).gesamt.jahr, 0);
});

test("nkVerbrauchAusreisser: auffällig niedriger Verbrauch je Einheit (US-105)", () => {
  const E=[{id:1,name:"A",flaeche:100},{id:2,name:"B",flaeche:100},{id:3,name:"C",flaeche:100},{id:4,name:"D",flaeche:100}];
  const k={bez:"Heizung",schluessel:"verbrauch",verbrauch:{1:1000,2:1050,3:950,4:50}}; // D extrem niedrig
  const r=calc.nkVerbrauchAusreisser(E,[k]);
  assert.equal(r.length,1); assert.equal(r[0].einheit,"D");
  // gleichmäßig -> keine Meldung
  assert.equal(calc.nkVerbrauchAusreisser(E,[{bez:"H",schluessel:"verbrauch",verbrauch:{1:1000,2:1000,3:1000,4:1000}}]).length,0);
  // zu wenige Einheiten -> keine Meldung
  assert.equal(calc.nkVerbrauchAusreisser(E.slice(0,2),[k]).length,0);
  // ohne Verbrauchsdaten -> keine Meldung
  assert.equal(calc.nkVerbrauchAusreisser(E,[{bez:"Grundsteuer",schluessel:"flaeche"}]).length,0);
});

test("nkVerbrauchLuecke: unvollständiger oder zu hoher Verbrauch wird gemeldet (US-124)", () => {
  const E=[{id:1,name:"EG",flaeche:50},{id:2,name:"OG",flaeche:50},{id:3,name:"DG",flaeche:50}], L=(k,e)=>calc.nkVerbrauchLuecke(Object.assign({bez:"Wasser",schluessel:"verbrauch"},k),e||E);
  assert.equal(L({verbrauch:{1:10,2:10,3:10}}),null);
  assert.equal(L({verbrauch:{1:10,2:10,3:0}}),null); // eingetragene 0 = erfasst
  assert.equal(L({verbrauch:{}}),null); // gar nichts erfasst: eigene Meldung
  assert.deepEqual(L({verbrauch:{1:10}}).fehlt,["OG","DG"]);
  assert.match(L({verbrauch:{1:10}}).text,/1 von 3 Einheiten.*OG, DG.*anderen Mieter/);
  assert.match(L({verbrauch:{1:10},gesamtmenge:30}).text,/bleibt bisher bei dir/);
  assert.equal(L({verbrauch:{1:10,2:10},ausgeschlossen:[3]}),null); // nimmt nicht teil
  assert.equal(L({verbrauch:{1:10,2:10,3:10},gesamtmenge:29.9}),null); // Rundung
  assert.equal(L({verbrauch:{1:10,2:10,3:10},gesamtmenge:20}).zuViel,true);
  assert.equal(L({verbrauch:{1:10,2:10,3:10},gesamtmenge:90}),null); // weitere Wohnungen gehören anderen
  assert.equal(L({schluessel:"flaeche",verbrauch:{1:10}}),null);
  assert.ok(L({schluessel:"flaeche",typ:"heizung",verbrauch:{1:10}})); // Heizblock teilt nach Verbrauch auf
  assert.equal(L({schluessel:"direkt",typ:"heizung",verbrauch:{1:10}}),null);
  // Prüfliste: genau eine Meldung, sie sperrt nicht; fehlende Werte gelten nicht zusätzlich als Ausreißer
  const E4=E.concat({id:4,name:"Hof",flaeche:50}), r=calc.nkPlausibilitaet({objekt:{},einheiten:E4,kosten:[{bez:"Wasser",schluessel:"verbrauch",verbrauch:{1:10,2:10,3:10}}]});
  assert.deepEqual(r.punkte.filter(p=>/Wasser/.test(p.text)).map(p=>p.level),["warn"]);
});

test("Folgejahr: Verbrauch, Gesamtmenge und CO2-Werte beginnen leer (US-124)", () => {
  const E=[{id:1,name:"EG",flaeche:50,mv:[{id:1,mieter:"M",von:"2020-01-01",laeuft:true}]},{id:2,name:"OG",flaeche:50,mv:[{id:2,mieter:"N",von:"2020-01-01",laeuft:true}]}];
  const heiz={id:1,bez:"Heizung",typ:"heizung",energieart:"erdgas_kwh",betrag:1000,schluessel:"flaeche",heizwert:1,menge:900,verbrauch:{1:10,2:30},gesamtmenge:40,co2Kg:100,co2Kosten:50,co2Informativ:true,von:"2025-01-01",bis:"2025-06-30",vorschlag:{co2:true,gesamtmenge:true,energieart:true}};
  const alt={objekt:{von:"2025-01-01",bis:"2025-12-31"},einheiten:E,zahlung:{},kosten:[heiz,{id:2,bez:"Wasser",betrag:100,schluessel:"verbrauch",verbrauch:{1:5,2:5},gesamtmenge:10},{id:3,bez:"Müll",betrag:60,schluessel:"einheit"}]}, vorher=JSON.stringify(alt);
  const neu=calc.nkVorjahrUebernehmen(alt), [h,w,m]=neu.kosten; assert.equal(JSON.stringify(alt),vorher); // altes Jahr unverändert
  ["gesamtmenge","menge","co2Kg","co2Kosten","co2Informativ","von","bis"].forEach(f=>assert.ok(!(f in h),f));
  assert.deepEqual([h.verbrauch,w.verbrauch,h.vorschlag,h.betrag,h.heizwert,w.betrag],[{},{},{energieart:true},1000,1,100]); assert.ok(!("verbrauch" in m));
  const T=s=>calc.nkPlausibilitaet(s).punkte.filter(p=>p.level!=="ok").map(p=>p.level+" "+p.text);
  assert.ok(T(neu).some(t=>/^warn .Heizung.*Noch kein Verbrauch/.test(t))); assert.ok(T(neu).some(t=>/^warn .Heizung.*CO₂-Kosten fehlen/.test(t))); assert.ok(T(neu).some(t=>/^fehler .*Wasser.*nicht verteilbar/.test(t)));
  h.co2Kosten=0; h.verbrauch={1:1,2:1}; w.verbrauch={1:1,2:1}; assert.ok(!T(neu).some(t=>/CO₂|Verbrauch|verteilbar/.test(t)));
  // Techem: in diesem Jahr eingelesen = Abzug schon enthalten; sonst Hinweis
  const t={typ:"heizung",energieart:"erdgas_kwh",betrag:5,techem:"x"}; assert.equal(calc.nkCo2Fehlt(t,{techem:[{}]}),false); assert.equal(calc.nkCo2Fehlt(t,{}),true); assert.equal(calc.nkCo2Fehlt({typ:"heizung",energieart:"fernwaerme",betrag:5},{}),false);
  // ein Heizzeitraum, der ins neue Jahr reicht, bleibt
  assert.equal(calc.nkJahreswerteLeeren({von:"2025-07-01",bis:"2026-06-30"},"2026-01-01").bis,"2026-06-30");
});

test("Folgejahr: Arbeitskosten (§ 35a) beginnen leer und werden angemahnt (US-124)", () => {
  const K=[{id:1,bez:"Gartenpflege",betrag:300,arbeitskosten:200,p35a:"dienstleistung",schluessel:"einheit"},{id:2,bez:"Grundsteuer",betrag:100,arbeitskosten:0,schluessel:"einheit"},{id:3,bez:"Aufzug",betrag:50,arbeitskosten:20,p35a:"keine",schluessel:"einheit"}];
  const alt={objekt:{von:"2025-01-01",bis:"2025-12-31"},einheiten:[{id:1,name:"EG",flaeche:50,mv:[]}],zahlung:{},kosten:K}, neu=calc.nkVorjahrUebernehmen(alt), k=neu.kosten;
  assert.equal(K[0].arbeitskosten,200); assert.equal(k[0].arbeitskosten,null); assert.ok(!("arbeitskosten" in k[1]));
  const W=s=>calc.nkPlausibilitaet(s).punkte.filter(p=>/Arbeitskosten/.test(p.text));
  assert.equal(W(alt).length,0); assert.deepEqual(W(neu).map(p=>p.level),["warn"]); assert.match(W(neu)[0].text,/„Gartenpflege“\. Im Vorjahr/); // „keine“ und nie erfasste werden nicht genannt
  assert.equal(W(calc.nkVorjahrUebernehmen(neu)).length,1); // bleibt über ein weiteres Jahr offen
  k[0].arbeitskosten=0; assert.equal(W(neu).length,0);
});

test("nkDokSegment: dateisystem-sichere Ordnernamen (US-109)", () => {
  assert.equal(calc.nkDokSegment("EG links"), "EG links");
  assert.ok(!/[\/\\:*?"<>|]/.test(calc.nkDokSegment('A/B:C*?"<>|'))); // keine verbotenen Zeichen mehr
  assert.equal(calc.nkDokSegment("A/B"), "A_B");
  assert.equal(calc.nkDokSegment("  x   y  "), "x y");
  assert.equal(calc.nkDokSegment(""), "_");
  assert.equal(calc.nkDokSegment(null), "_");
  // Ralf-Vorgabe 2026-07-10: Jahr ans Ende (Objekt/Einheit/Mieter/Jahr) – Mieter bleiben oft mehrere
  // Jahre, ein Jahresordner ganz oben hätte ihren Beleg-Ordner sonst jedes Jahr neu aufgespalten.
});
test("nkDokPfadObjekt: Einheit/Mieter/Jahr im Objektordner (US-109, US-141)", () => {
  assert.deepEqual(calc.nkDokPfadObjekt("2025","EG links","Familie Brandt"), ["EG links","Familie Brandt","2025"]);
  assert.deepEqual(calc.nkDokPfadObjekt("","E1","M1"), ["E1","M1","ohne Jahr"]);
});

/* ---- US-111: Termine & Wartung ---- */
test("nkPlusMonate: Monate addieren mit Tag-Klammerung", () => {
  assert.equal(calc.nkPlusMonate("2025-01-15", 12), "2026-01-15");
  assert.equal(calc.nkPlusMonate("2025-01-31", 1), "2025-02-28"); // Februar klammert
  assert.equal(calc.nkPlusMonate("2025-03-10", 24), "2027-03-10");
});
test("nkTerminAmpel: überfällig/bald/ok", () => {
  assert.equal(calc.nkTerminAmpel("2025-01-01", "2026-01-01"), "faellig"); // Vergangenheit
  assert.equal(calc.nkTerminAmpel("2026-02-01", "2026-01-01"), "bald");    // < 3 Monate
  assert.equal(calc.nkTerminAmpel("2027-01-01", "2026-01-01"), "ok");      // fern
  assert.equal(calc.nkTerminAmpel("", "2026-01-01"), "ok");
});
test("nkTermineGesamt: eigene Termine + Mieterhöhungen, sortiert mit Ampel", () => {
  const objekt = { termine: [
    { id: 1, bez: "Feuerlöscher", art: "vorort", intervallMonate: 24, naechster: "2027-05-01" },
    { id: 2, bez: "Frist X", art: "verwaltung", intervallMonate: 0, naechster: "2026-01-10" },
  ] };
  const einh = [{ id: 9, name: "EG", mv: [
    { id: 3, mieter: "Meier", mhTyp: "index", idxEinzug: "2024-01-01", idxFrequenz: 1, idxAnpassungen: [] },
  ] }];
  const liste = calc.nkTermineGesamt(objekt, einh, "2026-01-01");
  assert.equal(liste.length, 3);
  assert.deepEqual(liste.map(t => t.datum), ["2025-01-01", "2026-01-10", "2027-05-01"]); // aufsteigend
  const mh = liste.find(t => t.quelle === "mieterhoehung");
  assert.ok(mh && /Mieterhöhung: Meier/.test(mh.bez) && mh.art === "mieterhoehung");
  assert.equal(liste[0].ampel, "faellig"); // 2025-01-01 liegt in der Vergangenheit -> überfällig
  assert.equal(liste[1].ampel, "bald");    // 2026-01-10 < 3 Monate
});
test("nkTerminIcs: VEVENT mit stabiler UID, RRULE bei Intervall, VALARM", () => {
  const ics = calc.nkTerminIcs([
    { quelle: "wartung", id: 7, bez: "Rauchmelder", datum: "2026-03-01", intervallMonate: 12, notiz: "Alle Wohnungen" },
    { quelle: "mieterhoehung", einheitId: 9, mvId: 3, bez: "Mieterhöhung: Meier", datum: "2026-05-01", intervallMonate: 0 },
  ]);
  assert.ok(/BEGIN:VCALENDAR/.test(ics) && /END:VCALENDAR/.test(ics));
  assert.ok(/UID:wartung-7@nekofix/.test(ics));
  assert.ok(/UID:mh-9-3@nekofix/.test(ics));
  assert.ok(/RRULE:FREQ=YEARLY;INTERVAL=1/.test(ics)); // 12 Monate -> jährlich
  assert.ok(/DTSTART;VALUE=DATE:20260301/.test(ics));
  assert.ok(/BEGIN:VALARM[\s\S]*TRIGGER:-P14D/.test(ics));
});

/* ---- US-111 Schliff: Staffel ohne Ende, Tage-Spalte, Uhrzeit ---- */
test("nkMieterhoehungTermine: Staffel ohne Enddatum liefert nächste Stufe", () => {
  const einh = [{ id: 9, name: "EG", mv: [
    { id: 3, mieter: "Staf", mhTyp: "staffel", stafBeginn: "2024-01-01", stafEnde: "", stafFrequenz: 1, stafAusgangsmiete: 800, stafBetrag: 20, stafAngekuendigt: {} },
  ] }];
  const t = calc.nkMieterhoehungTermine(einh, "2026-06-01");
  assert.equal(t.length, 1);
  assert.equal(t[0].datum, "2025-01-01"); // erste noch nicht angekündigte Stufe (überfällig)
  const einh2 = [{ id: 9, name: "EG", mv: [
    Object.assign({}, einh[0].mv[0], { stafAngekuendigt: { "2025-01-01": true, "2026-01-01": true } }) ] }];
  assert.equal(calc.nkMieterhoehungTermine(einh2, "2026-06-01")[0].datum, "2027-01-01"); // nächste offene
});
test("nkTageBis / nkTageFarbe: Tage bis Termin + Farbcode", () => {
  assert.equal(calc.nkTageBis("2026-01-11", "2026-01-01"), 10);
  assert.equal(calc.nkTageBis("2025-12-31", "2026-01-01"), -1); // überfällig
  assert.equal(calc.nkTageFarbe(0), "rot");
  assert.equal(calc.nkTageFarbe(1), "rot");
  assert.equal(calc.nkTageFarbe(20), "orange");  // < 2 Monate
  assert.equal(calc.nkTageFarbe(100), "gruen");  // > 2 Monate
});
test("nkTerminIcs: optionale Uhrzeit erzeugt zeitgebundenen Termin", () => {
  const ics = calc.nkTerminIcs([{ quelle: "wartung", id: 5, bez: "Termin vor Ort", datum: "2026-03-10", zeit: "09:30", intervallMonate: 0 }]);
  assert.ok(/DTSTART:20260310T093000/.test(ics));
  assert.ok(/DTEND:20260310T103000/.test(ics)); // +1 Stunde
  assert.ok(!/VALUE=DATE/.test(ics)); // kein Ganztagestermin
});

/* ---- US-111 Schliff 2: editierbarer Mieterhöhungs-Titel + private Kalendereinträge ---- */
test("nkMieterhoehungTermine: eigener terminBez überschreibt Default", () => {
  const einh = [{ id: 9, name: "EG", mv: [
    { id: 3, mieter: "Meier", mhTyp: "index", idxEinzug: "2024-01-01", idxFrequenz: 1, idxAnpassungen: [], terminBez: "Meine Indexmiete Meier" },
  ] }];
  assert.equal(calc.nkMieterhoehungTermine(einh, "2026-01-01")[0].bez, "Meine Indexmiete Meier");
});
test("nkTerminIcs: Termine sind als privat gekennzeichnet (CLASS:PRIVATE)", () => {
  const ics = calc.nkTerminIcs([{ quelle: "wartung", id: 1, bez: "X", datum: "2026-03-01", intervallMonate: 0 }]);
  assert.ok(/CLASS:PRIVATE/.test(ics));
});

test("nkTageLabel: Tage/Monate/Jahre abgekürzt", () => {
  assert.equal(calc.nkTageLabel(0), "heute");
  assert.equal(calc.nkTageLabel(-3), "überfällig");
  assert.equal(calc.nkTageLabel(20), "20 T");
  assert.equal(calc.nkTageLabel(31), "31 T");
  assert.equal(calc.nkTageLabel(45), "1M 15T");
  assert.equal(calc.nkTageLabel(366), "1J 1T"); // wie im Wunsch
  assert.equal(calc.nkTageLabel(400), "1J 1M 5T");
});

/* ---- US-111 Schliff 4: jährliche Wiederkehr + Vorrücken beim Ankündigen ---- */
test("nkMieterhoehungTermine: intervallMonate = Frequenz*12 (jährliche .ics-Serie)", () => {
  const einh = [{ id: 1, name: "E", mv: [{ id: 1, mieter: "M", mhTyp: "index", idxEinzug: "2024-01-01", idxFrequenz: 1, idxAnpassungen: [] }] }];
  const t = calc.nkMieterhoehungTermine(einh, "2026-01-01")[0];
  assert.equal(t.intervallMonate, 12);
  const ics = calc.nkTerminIcs([t]);
  assert.ok(/RRULE:FREQ=YEARLY;INTERVAL=1/.test(ics));
});
test("nkMieterhoehungTermine: Index rückt nach, wenn Stichtag vorab angekündigt (mhAngekuendigt)", () => {
  const base = { id: 1, name: "E", mv: [{ id: 1, mieter: "M", mhTyp: "index", idxEinzug: "2024-01-01", idxFrequenz: 1, idxAnpassungen: [] }] };
  assert.equal(calc.nkMieterhoehungTermine([base], "2026-01-01")[0].datum, "2025-01-01");
  base.mv[0].mhAngekuendigt = { "2025-01-01": true };
  assert.equal(calc.nkMieterhoehungTermine([base], "2026-01-01")[0].datum, "2026-01-01"); // Folgejahr rückt nach
});

test("nkRwmTermine: ohne Anzahl kein Termin", () => {
  assert.deepEqual(calc.nkRwmTermine([{ id: 1, name: "E", rwmAnzahl: 0 }], "2026-01-01"), []);
  assert.deepEqual(calc.nkRwmTermine([{ id: 1, name: "E" }], "2026-01-01"), []);
});
test("nkRwmTermine: mit Anzahl zwei Termine (Wartung jährlich, Austausch alle 10 Jahre)", () => {
  const einh = [{ id: 1, name: "EG links", rwmAnzahl: 3 }];
  const t = calc.nkRwmTermine(einh, "2026-01-15");
  assert.equal(t.length, 2);
  const wartung = t.find(x => x.typ === "Wartung"), austausch = t.find(x => x.typ === "Austausch");
  assert.equal(wartung.datum, "2027-01-15"); // Bootstrap ohne rwmWartungLetzte: heute + 12 Monate
  assert.equal(wartung.intervallMonate, 12);
  assert.ok(/EG links/.test(wartung.bez) && /3 Stück/.test(wartung.bez));
  assert.equal(austausch.datum, "2036-01-15"); // Bootstrap ohne rwmAustauschLetzter: heute + 120 Monate
  assert.equal(austausch.intervallMonate, 120);
  // stabile, je Einheit+Typ eindeutige id (fürs .ics – keine UID-Kollision zwischen Einheiten)
  assert.equal(wartung.id, "rwm-1-wartung");
  assert.equal(austausch.id, "rwm-1-austausch");
});
test("nkRwmTermine: vorhandenes letztes Datum wird als Basis genutzt statt heute", () => {
  const einh = [{ id: 2, name: "OG rechts", rwmAnzahl: 2, rwmWartungLetzte: "2025-05-01", rwmAustauschLetzter: "2020-05-01" }];
  const t = calc.nkRwmTermine(einh, "2026-01-01");
  assert.equal(t.find(x => x.typ === "Wartung").datum, "2026-05-01");
  assert.equal(t.find(x => x.typ === "Austausch").datum, "2030-05-01");
});
test("nkRwmTermine: geht in nkTermineGesamt ein", () => {
  const objekt = {}; const einh = [{ id: 1, name: "E", rwmAnzahl: 1 }];
  const liste = calc.nkTermineGesamt(objekt, einh, "2026-01-01");
  assert.equal(liste.filter(t => t.quelle === "rwm").length, 2);
});

/* ---- US-118 AC-2b: einheitlicher Ankündigungs-Speicher (Migration + Helfer) ---- */
test("nkMigrateAnkuendigungen: kommende Index-Vorab-Ankündigung (mhAngekuendigt) -> {verschicktAm:''}", () => {
  const m = { mhAngekuendigt: { "2026-01-01": true, "2027-01-01": false } };
  const ank = calc.nkMigrateAnkuendigungen(m);
  assert.deepEqual(ank, { "2026-01-01": { verschicktAm: "", typ: "Index" } }); // false-Eintrag wird nicht übernommen
  assert.equal(calc.nkIstAngekuendigt(ank, "2026-01-01"), true);
  assert.equal(calc.nkIstAngekuendigt(ank, "2027-01-01"), false);
});
test("nkMigrateAnkuendigungen: Staffel (stafAngekuendigt) -> verschicktAm + Snapshot bleiben erhalten", () => {
  const snap = { neueMiete: 850 };
  const m = { stafAngekuendigt: { "2026-06-01": { datum: "2026-04-01", snapshot: snap } } };
  const ank = calc.nkMigrateAnkuendigungen(m);
  assert.equal(calc.nkAnkVerschicktAm(ank, "2026-06-01"), "2026-04-01");
  assert.deepEqual(calc.nkAnkSnapshot(ank, "2026-06-01"), snap);
});
test("nkMigrateAnkuendigungen: übernommene Index-Anpassung -> Key=datum, verschicktAm/Snapshot erhalten", () => {
  const snap = { neueMiete: 800 };
  const m = { idxAnpassungen: [{ datum: "2025-09-01", angekuendigt: "2025-07-01", ankSnapshot: snap }, { datum: "2024-09-01" }] };
  const ank = calc.nkMigrateAnkuendigungen(m);
  assert.equal(calc.nkIstAngekuendigt(ank, "2025-09-01"), true);
  assert.equal(calc.nkAnkVerschicktAm(ank, "2025-09-01"), "2025-07-01");
  assert.deepEqual(calc.nkAnkSnapshot(ank, "2025-09-01"), snap);
  assert.equal(calc.nkIstAngekuendigt(ank, "2024-09-01"), false); // ohne angekuendigt kein Eintrag
});
test("nkMigrateAnkuendigungen: idempotent und bestehende ankuendigungen haben Vorrang", () => {
  const m = { ankuendigungen: { "2026-01-01": { verschicktAm: "2025-11-01" } }, mhAngekuendigt: { "2026-01-01": true } };
  const ank1 = calc.nkMigrateAnkuendigungen(m);
  assert.equal(calc.nkAnkVerschicktAm(ank1, "2026-01-01"), "2025-11-01"); // bestehender Eintrag gewinnt, nicht überschrieben
  const ank2 = calc.nkMigrateAnkuendigungen({ ankuendigungen: ank1 });
  assert.deepEqual(ank2, ank1); // idempotent
});
test("nkMigrateAnkuendigungen: alle drei Quellen zusammen, ohne Verlust", () => {
  const m = {
    mhAngekuendigt: { "2027-01-01": true },
    stafAngekuendigt: { "2026-06-01": { datum: "2026-04-01", snapshot: { neueMiete: 850 } } },
    idxAnpassungen: [{ datum: "2025-09-01", angekuendigt: "2025-07-01", ankSnapshot: { neueMiete: 800 } }],
  };
  const ank = calc.nkMigrateAnkuendigungen(m);
  assert.equal(Object.keys(ank).length, 3);
  assert.equal(calc.nkIstAngekuendigt(ank, "2027-01-01"), true);
  assert.equal(calc.nkIstAngekuendigt(ank, "2026-06-01"), true);
  assert.equal(calc.nkIstAngekuendigt(ank, "2025-09-01"), true);
});

test("nkChronikNaechsteOffene: liefert den nächstgelegenen künftigen offenen Eintrag", () => {
  const chronik = [
    { datum: "2026-01-01", text: "erledigt", erledigt: true },
    { datum: "2026-09-01", text: "künftig, spät" },
    { datum: "2026-06-01", text: "künftig, früher" },
  ];
  assert.equal(calc.nkChronikNaechsteOffene(chronik, "2026-05-01"), "2026-06-01");
});
test("nkChronikNaechsteOffene: ohne künftigen Eintrag der jüngste überfällige", () => {
  const chronik = [
    { datum: "2026-01-01", text: "überfällig, älter" },
    { datum: "2026-03-01", text: "überfällig, jünger" },
  ];
  assert.equal(calc.nkChronikNaechsteOffene(chronik, "2026-05-01"), "2026-03-01");
});
test("nkChronikNaechsteOffene: erledigte und bereits angekündigte Einträge zählen nicht", () => {
  const chronik = [
    { datum: "2026-01-01", erledigt: true },
    { datum: "2026-02-01", angekuendigt: true },
  ];
  assert.equal(calc.nkChronikNaechsteOffene(chronik, "2026-05-01"), null);
});
test("nkChronikNaechsteOffene: keine Chronik-Einträge -> null", () => {
  assert.equal(calc.nkChronikNaechsteOffene([], "2026-05-01"), null);
  assert.equal(calc.nkChronikNaechsteOffene(undefined, "2026-05-01"), null);
});

/* ================= Techem-Abrechnungsimport (2026-07-10) =================
   Fixture-Zeilen sind mit pdf.js (Node, gleiche Bibliothek wie im Browser) aus der von Ralf
   anonymisierten Testvorlage "Techem anonym Test2.pdf" extrahiert (Seite 1 + Seite-2-Kopfzeile).
   Namen/Bankdaten sind in der Vorlage bereits geschwärzt; die hier verwendeten Zahlen sind reine
   Objekt-Kostendaten (keine Personendaten), s. [[keine-echten-daten-im-code]]. */
test("nkPdfZeilenAusItems: gruppiert nach y (Toleranz), sortiert je Zeile nach x", () => {
  const items = [
    { str: "B", x: 50, y: 100.2, w: 10 },
    { str: "A", x: 10, y: 100.0, w: 10 },
    { str: "Zeile2", x: 10, y: 80, w: 30 },
  ];
  const zeilen = calc.nkPdfZeilenAusItems(items);
  assert.equal(zeilen.length, 2);
  assert.ok(zeilen[0].indexOf("A") < zeilen[0].indexOf("B")); // x-Reihenfolge trotz vertauschter Eingabe
  assert.equal(zeilen[1], "Zeile2");
});
test("nkPdfZeilenAusItems: leicht versetzte Baselines (Toleranz 3pt) verschmelzen zu einer Zeile", () => {
  const items = [
    { str: "Grundkosten", x: 10, y: 500.0, w: 60 },
    { str: "446,61", x: 400, y: 501.4, w: 30 }, // 1.4pt Versatz - wie bei Techem üblich
  ];
  const zeilen = calc.nkPdfZeilenAusItems(items);
  assert.equal(zeilen.length, 1);
});
test("nkTechemZeileParsen: einzelne Tabellenzeile (Fläche)", () => {
  const p = calc.nkTechemZeileParsen("30% Grundkosten  2.441,03 :  470,600 m²Nutzfläche  =  5,187059 x  86,100  =  446,61");
  assert.equal(p.bez, "30% Grundkosten");
  assert.equal(p.gesamtbetrag, 2441.03);
  assert.equal(p.gesamtmenge, 470.6);
  assert.equal(p.schluessel, "flaeche");
  assert.equal(p.einheit, "m²");
  assert.equal(p.preisJeEinheit, 5.187059);
  assert.equal(p.ihreMenge, 86.1);
  assert.equal(p.ihreKosten, 446.61);
});
test("nkTechemZeileParsen: Verbrauchszeile (kWh) und (m³)", () => {
  const kwh = calc.nkTechemZeileParsen("70% Verbrauchskosten  5.695,72 :  37.595,000 Kilowatt-Stunden  =  0,151502 x 12.732,000  =  1.928,92");
  assert.equal(kwh.schluessel, "verbrauch");
  assert.equal(kwh.einheit, "kWh");
  assert.equal(kwh.ihreMenge, 12732);
  const m3 = calc.nkTechemZeileParsen("Kaltwasser Gesamt  704,38 :  206,100 Kubikmeter  =  3,417661 x  46,800  =  159,95");
  assert.equal(m3.schluessel, "verbrauch");
  assert.equal(m3.einheit, "m³");
  assert.equal(m3.ihreMenge, 46.8);
});
test("nkTechemZeileParsen: Nutzeinheiten-Zeile (schluessel einheit)", () => {
  const p = calc.nkTechemZeileParsen("Abrechnungsservice  148,62 :  7,000 Nutzeinheiten  =  21,231429 x  1,000  =  21,23");
  assert.equal(p.schluessel, "einheit");
  assert.equal(p.gesamtmenge, 7);
});
test("nkTechemZeileParsen: Zwischensummen ohne Verteilerschlüssel -> null (bewusst kein Import)", () => {
  assert.equal(calc.nkTechemZeileParsen("zu verteilende Kosten  1.210,71"), null);
  assert.equal(calc.nkTechemZeileParsen("70% Verbrauchskosten  847,50"), null);
  assert.equal(calc.nkTechemZeileParsen("Ihre Heizkosten  2.375,53"), null);
});

const TECHEM_SEITE1_ZEILEN = [
  "Auftraggeber", ".....", "D-5000 ...", "Heiz-, Warmwasser- und Haus-",
  "nebenkostenabrechnung 2024/2025", "Erstellt am", "18.07.2025",
  "Techem Energy Services GmbH · Zentrale Poststelle · 22780 Hamburg",
  "Ihre Nutzer-Nr.", "Frau  EG", "...", "Techem Nutzer-Nr.  Lage",
  "...str. 13  00../053...0001/0-12  EG", "D-5000 ,...", "Abrechnungseinheit",
  "C...str. 13D-48147", "M...",
  "Abrechnungszeitraum  Ihre Heizkosten  2.375,53 EUR",
  "01.05.2024 - 30.04.2025  Ihre Warmwasserkosten  204,16 EUR",
  "Ihre Kaltwasserkosten  370,66 EUR", "Ihre Betriebskosten  1.447,66 EUR",
  "Ihr Anteil an den Gesamtkosten  4.398,01 EUR", "Ihre Vorauszahlung  -3.360,00 EUR",
  "Ihre Nachzahlung  1.038,01 EUR", "Ihr Anteil an den Gesamtkosten (1)",
  "Gesamtkosten :  Gesamteinheiten (2)  =  Preis je Einheit x  Ihre Einheiten  =  Ihre Kosten",
  "in EUR  in EUR", "Heizkosten  8.136,75",
  "30% Grundkosten  2.441,03 :  470,600 m²Nutzfläche  =  5,187059 x  86,100  =  446,61",
  "70% Verbrauchskosten  5.695,72 :  37.595,000 Kilowatt-Stunden  =  0,151502 x 12.732,000  =  1.928,92",
  "Ihre Heizkosten  2.375,53", "Warmwasserkosten  1.615,08",
  "Kaltwasser für Warmwasser  -205,06", "Abwasser aus Warmwasser  -199,31",
  "zu verteilende Kosten  1.210,71",
  "30% Grundkosten  363,21 :  470,600 m²Nutzfläche  =  0,771802 x  86,100  =  66,46",
  "70% Verbrauchskosten  847,50", "Kaltwasser für Warmwasser  205,06",
  "Abwasser aus Warmwasser  199,31",
  "Verbrauchskosten  1.251,87 :  60,000 Kubikmeter  =  20,864500 x  6,600  =  137,70",
  "Ihre Warmwasserkosten  204,16", "Kaltwasserkosten  1.632,27",
  "Kaltwasser Gesamt  704,38 :  206,100 Kubikmeter  =  3,417661 x  46,800  =  159,95",
  "Schmutzwasser  684,65 :  206,100 Kubikmeter  =  3,321931 x  46,800  =  155,47",
  "Gerätewartung Kaltwasser  105,63 :  206,100 Kubikmeter  =  0,512518 x  46,800  =  23,99",
  "Verbrauchserfassung KW  137,61 :  206,100 Kubikmeter  =  0,667686 x  46,800  =  31,25",
  "Ihre Kaltwasserkosten  370,66", "Betriebskosten  8.333,07",
  "Niederschlag+Gewässergeb  129,37 :  470,600 m²Nutzfläche  =  0,274904 x  86,100  =  23,67",
  "THrg-Feulöwart.-Leuchtmit  1.730,80 :  7,000 Nutzeinheiten  =  247,257143 x  1,000  =  247,25",
  "Grundsteuer  1.552,44 :  470,600 m²Nutzfläche  =  3,298853 x  86,100  =  284,03",
  "Müllabfuhr  1.417,20 :  470,600 m²Nutzfläche  =  3,011475 x  86,100  =  259,28",
  "Straßenreinigung  48,48 :  470,600 m²Nutzfläche  =  0,103017 x  86,100  =  8,87",
  "Gebäudeversicherung  2.714,75 :  470,600 m²Nutzfläche  =  5,768700 x  86,100  =  496,69",
  "Allgemeinstrom  582,90 :  470,600 m²Nutzfläche  =  1,238632 x  86,100  =  106,64",
  "Auslaufv. matt chr 1/2", "Direktkostenanteil  8,51  davon entfallen direkt auf Sie  0,00",
  "Abrechnungsservice  148,62 :  7,000 Nutzeinheiten  =  21,231429 x  1,000  =  21,23",
  "Ihre Betriebskosten  1.447,66", "Direktkosten", "Ihre Direktkosten  0,00",
  "Ihr Anteil an den Gesamtkosten  4.398,01",
  "(1) Die Gesamtkosten können Sie der nachfolgenden Kostenaufstellung des gesamten Objektes entnehmen",
  "(2) Gesamteinheiten des Objektes", "Seite 1/4",
  "Name  Abrechnungszeitraum  Ihre Nutzer-Nr.  Techem Nutzer-Nr.",
  "r  01.05.2024 - 30.04.2025  EG  0069/05365 0001/0-12",
];

test("nkTechemAbrechnungParsen: vollständiger Beleg (echte anonymisierte Testvorlage) - 16 Positionen", () => {
  const beleg = calc.nkTechemAbrechnungParsen(TECHEM_SEITE1_ZEILEN);
  assert.equal(beleg.positionen.length, 16);
  assert.equal(beleg.von, "2024-05-01");
  assert.equal(beleg.bis, "2025-04-30");
  assert.equal(beleg.lage, "EG");
});
test("nkTechemAbrechnungParsen: spätere, anders aufgebaute Seite (z. B. Techems 'Verbrauchsanalyse') überschreibt die korrekte Lage-Erkennung von Seite 1 NICHT", () => {
  // Regressionstest für einen beim Testen mit der echten Vorlage gefundenen Bug: eine zweite,
  // per Namensabgleich unpassend gelayoutete Kopfzeile hätte "lage" mit einem Adressfragment
  // überschrieben ("sstr. 13" statt "EG"), weil zunächst der LETZTE statt der ERSTE Treffer galt.
  const verunreinigt = TECHEM_SEITE1_ZEILEN.concat([
    "Ihre Nutzer-Nr.  Frau EG r  Techem Nutzer-Nr.  Lage",
    "sstr. 13  0069/05365 0001/0-12  EG",
  ]);
  const beleg = calc.nkTechemAbrechnungParsen(verunreinigt);
  assert.equal(beleg.lage, "EG");
});
test("nkTechemAbrechnungParsen: Rubriken korrekt zugeordnet", () => {
  const beleg = calc.nkTechemAbrechnungParsen(TECHEM_SEITE1_ZEILEN);
  const nach = bez => beleg.positionen.find(p => p.bez === bez);
  assert.equal(nach("30% Grundkosten").rubrik, "Heizkosten"); // erste Fundstelle (Heizung)
  assert.equal(nach("Verbrauchskosten").rubrik, "Warmwasserkosten");
  assert.equal(nach("Kaltwasser Gesamt").rubrik, "Kaltwasserkosten");
  assert.equal(nach("Gerätewartung Kaltwasser").rubrik, "Kaltwasserkosten");
  assert.equal(nach("Grundsteuer").rubrik, "Betriebskosten");
  assert.equal(nach("Abrechnungsservice").rubrik, "Betriebskosten");
});
test("nkTechemAbrechnungParsen: Gesamtsumme der Positionen (ohne Direktkosten, die nicht über einen Verteilerschlüssel laufen)", () => {
  const beleg = calc.nkTechemAbrechnungParsen(TECHEM_SEITE1_ZEILEN);
  const summe = beleg.positionen.reduce((s, p) => s + p.gesamtbetrag, 0);
  // "Zu verteilende Gesamtkosten" (Seite 2) ist 19.778,55; Differenz von 69,89 = die bewusst NICHT
  // importierten Direktkosten (Gesamtkosten Direktkosten 61,38 + Direktkostenanteil 8,51) - beide
  // laufen über keinen Verteilerschlüssel und passen daher nicht in dieses Kostenarten-Modell.
  assert.equal(Math.round(summe * 100) / 100, 19708.66);
});

/* Ralf-Vorgabe 2026-07-13: Plausi-Hinweis beim Techem-Import – die Liegenschaft hat laut Techem
   470,6 m² über 7 Einheiten, im Objekt sind aber (noch) nicht alle Einheiten mit ihrer Fläche
   erfasst (nur eine importierte Einheit + ggf. Platzhalter). */
test("nkTechemGebaeudeAbweichung: meldet fehlende Fläche/Einheiten, solange nicht alle importiert sind", () => {
  const positionen = [
    { schluessel: "flaeche", gesamtmenge: 470.6 },
    { schluessel: "einheit", gesamtmenge: 7 }
  ];
  const E = [{ id: 1, flaeche: 47.9 }]; // nur die gerade importierte Einheit
  const r = calc.nkTechemGebaeudeAbweichung(positionen, E);
  assert.ok(Math.abs(r.flaeche.fehlt - (470.6 - 47.9)) < 1e-9);
  assert.equal(r.flaeche.gesamt, 470.6);
  assert.equal(r.einheiten.fehlt, 6);
});
test("nkTechemGebaeudeAbweichung: kein Hinweis, sobald Fläche/Einheiten-Summe passt (innerhalb Toleranz)", () => {
  const positionen = [
    { schluessel: "flaeche", gesamtmenge: 470.6 },
    { schluessel: "einheit", gesamtmenge: 7 }
  ];
  const E = Array.from({ length: 7 }, (_, i) => ({ id: i + 1, flaeche: 470.6 / 7 }));
  const r = calc.nkTechemGebaeudeAbweichung(positionen, E);
  assert.equal(r.flaeche, undefined);
  assert.equal(r.einheiten, undefined);
});
test("nkTechemGebaeudeAbweichung: ohne Gesamtmenge in der Abrechnung kein Hinweis (nichts zu vergleichen)", () => {
  const r = calc.nkTechemGebaeudeAbweichung([{ schluessel: "verbrauch", gesamtmenge: 0 }], [{ id: 1, flaeche: 47.9 }]);
  assert.deepEqual(r, {});
});

// Ralf-Vorgabe 2026-07-11: Kopfzeilen einer zweiten, unredigierten echten Testvorlage
/* ===== US-170: Techem-Kosten nicht doppelt zählen ===== */
const TECHEM_AUFSTELLUNG = [
  "Kostenaufstellung des gesamten Objektes", "Heizungsanlage", "Brennstoff",
  "Anlieferung Brennstoff  67.982,000  20.05.2025  7.947,75", "CO 2 -Kosten Vermieter  -220,08", "Verbrauch  67.982,000  7.727,67",
  "Brennstoffkosten  540,94", "Verbrauchserfassung  620,62  1.161,56", "Gerätewartung Heizung  336,45  336,45",
  "Kaltwasser für Warmwasser (K) (3)  205,06", "Gesamtkosten Heizungsanlage  9.751,83  9.751,83",
  "Kaltwasserkosten", "Kaltwasser Gesamt", "Wasserbezug gesamt  20.05.2025  909,44", "Kaltwasser für Warmwasser (K) (3)  -205,06  704,38",
  "Betriebskosten", "Grundsteuer  25.01.2024  1.552,44  1.552,44", "Allgemeinstrom", "1. Rechnung  20.05.2025  1.123,84",
  "Zu verteilende Gesamtkosten  19.778,55", "Danach  1,00"
];
const techemBeleg170 = () => calc.nkTechemAbrechnungParsen(TECHEM_SEITE1_ZEILEN.concat(TECHEM_AUFSTELLUNG));
test("US-170 nkTechemTeileParsen: nur echte Einzelrechnungen", () => {
  assert.deepEqual(calc.nkTechemTeileParsen(TECHEM_AUFSTELLUNG).map(t => [t.bez, t.betrag]), [
    ["Anlieferung Brennstoff", 7947.75], ["Verbrauchserfassung", 620.62], ["Gerätewartung Heizung", 336.45],
    ["Wasserbezug gesamt", 909.44], ["Grundsteuer", 1552.44], ["1. Rechnung", 1123.84]]);
  assert.deepEqual(calc.nkTechemTeileParsen(["Grundsteuer  25.01.2024  1.552,44"]), []);
});
test("US-170 nkTechemInhalt: Einzelrechnungen zeigen auf ihre Position", () => {
  const i = calc.nkTechemInhalt(techemBeleg170()), key = b => i.teile.find(t => t.bez === b).key;
  assert.equal(i.positionen[0].key, calc.NK_TECHEM_HEIZUNG);
  assert.equal(i.positionen[0].betrag, 8136.75);
  assert.equal(key("Anlieferung Brennstoff"), calc.NK_TECHEM_HEIZUNG);
  assert.equal(key("Wasserbezug gesamt"), "Kaltwasserkosten|Kaltwasser Gesamt");
  assert.equal(key("1. Rechnung"), "Betriebskosten|Allgemeinstrom");
});
test("US-170 nkTechemPositionIndex: findet umbenannte Positionen, verwechselt gleichnamige Rubriken nicht", () => {
  const K = [{ bez: "Heizung (Erdgas)", typ: "heizung", techem: calc.NK_TECHEM_HEIZUNG }, { bez: "Grundsteuer 2025", techem: "Betriebskosten|Grundsteuer" }, { bez: "Müllabfuhr" }, { bez: "Heizung", typ: "heizung" }];
  assert.equal(calc.nkTechemPositionIndex(K, calc.NK_TECHEM_HEIZUNG), 0);
  assert.equal(calc.nkTechemPositionIndex(K, "Betriebskosten|Grundsteuer"), 1);
  assert.equal(calc.nkTechemPositionIndex(K, "Betriebskosten|Müllabfuhr"), 2);
  assert.equal(calc.nkTechemPositionIndex(K, "Warmwasserkosten|30% Grundkosten"), -1);
});
test("US-170 gleichnamige Zeilen einer Rubrik bekommen eigene Schlüssel", () => {
  const z = "Gerätewartung  10,00 :  7,000 Nutzeinheiten  =  1,428571 x  1,000  =  1,43";
  assert.deepEqual(calc.nkTechemAbrechnungParsen(["Betriebskosten", z, z]).positionen.map(p => p.key), ["Betriebskosten|Gerätewartung", "Betriebskosten|Gerätewartung#2"]);
});
test("US-170 nkTechemEinheit: Kennung vor Name, danach gleiche Verbräuche", () => {
  const b = techemBeleg170(), kennung = calc.nkTechemFingerprint(b).split(";")[0];
  assert.equal(calc.nkTechemEinheit(b, [{ id: 1, name: b.lage }, { id: 2, name: "Wohnung unten", techem: kennung }], []).id, 2);
  assert.equal(calc.nkTechemEinheit(b, [{ id: 1, name: b.lage }, { id: 2, name: "x" }], []).art, "name");
  const K = b.positionen.filter(p => p.schluessel === "verbrauch").map(p => p.rubrik === "Heizkosten" ? { bez: "Heizung", typ: "heizung", verbrauch: { 7: p.ihreMenge } } : { bez: p.bez, rubrik: p.rubrik, verbrauch: { 7: p.ihreMenge } });
  assert.deepEqual([calc.nkTechemEinheit(b, [{ id: 7, name: "neu" }, { id: 8, name: "y" }], K)].map(x => [x.id, x.art]), [[7, "verbrauch"]]);
  assert.equal(calc.nkTechemEinheit(b, [{ id: 8, name: "y" }], K), null);
});
test("US-170 nkTechemStatus: gleich, ersetzt, anderer Zeitraum", () => {
  const b = techemBeleg170(), fp = calc.nkTechemFingerprint(b), E = [{ id: 1 }, { id: 2 }], st = i => calc.nkTechemStatus(b, 1, { importe: [i] }, E);
  assert.ok(st({ fp, einheitId: 1, von: b.von, bis: b.bis }).gleich);
  assert.ok(st({ fp: "x", einheitId: 1, von: b.von, bis: b.bis }).ersetzt);
  const andere = st({ fp: "x", einheitId: 2, von: b.von, bis: b.bis });
  assert.deepEqual([andere.gleich, andere.ersetzt, andere.zeitraum], [null, null, null]);
  assert.ok(st({ fp: "x", einheitId: 2, von: "2020-01-01", bis: "2020-12-31" }).zeitraum);
  assert.equal(st({ fp, einheitId: 99 }).gleich, null);
});
test("US-170 nkTechemDoppelte: Cent-Treffer sicher, ähnliche Kostenart nur vermutlich, Rest unberührt", () => {
  const i = calc.nkTechemInhalt(techemBeleg170());
  const K = [{ id: 1, bez: "Gaslieferung", betrag: 7947.75 }, { id: 2, bez: "Müllbeseitigung", betrag: 900 }, { id: 3, bez: "Hauswart", betrag: 1200 },
    { id: 4, bez: "Gebäudehaftpflichtversicherung", betrag: 300 }, { id: 5, bez: "Grundsteuer", betrag: 1552.44, techem: "Betriebskosten|Grundsteuer" },
    { id: 6, bez: "Heizung (Erdgas)", typ: "heizung", betrag: 3600 }, { id: 7, bez: "Gas", betrag: 50, techemGetrennt: true }, { id: 8, bez: "Wasser", betrag: 0, belege: [{ betrag: 909.44 }] },
    { id: 9, bez: "Hausmeister", betrag: 1552.44 }];
  const d = calc.nkTechemDoppelte(K, i);
  assert.deepEqual(d.map(x => [x.id, x.sicher]), [[1, true], [2, false], [6, false], [8, true], [9, false]]);
  assert.equal(d[0].key, calc.NK_TECHEM_HEIZUNG);
  assert.equal(calc.nkTechemDoppelte(K, i, true).length, 6);
  assert.deepEqual(calc.nkTechemDoppelte(K, undefined), []);
});
test("US-170 Jahreswechsel: Importliste endet, Wiedererkennung bleibt", () => {
  const n = calc.nkVorjahrUebernehmen({ objekt: { von: "2025-01-01", bis: "2025-12-31", techem: { importe: [] } }, einheiten: [{ id: 1, techem: "EG|EG", mv: [] }], kosten: [{ id: 1, bez: "G", techem: "a|b" }] });
  assert.deepEqual([n.objekt.techem, n.einheiten[0].techem, n.kosten[0].techem], [undefined, "EG|EG", "a|b"]);
});

// ("Buick, Nathalie - 2OG-Techem2.pdf") - anders als TECHEM_SEITE1_ZEILEN oben (deren
// Absender/Name/IBAN Ralf beim Anonymisieren durch Platzhalter wie "Auftraggeber"/"....." ersetzt
// hat) zeigt diese Vorlage die echte Feldstruktur unverändert, nur mit erfundenen Dummy-Werten
// (Name "Nathalie Buick", IBAN "DE00...", Bank "Volksbank Musterstadt Nord" - keine echten Daten).
const TECHEM_KOPF_ZEILEN = [
  "Hans Lohmann", "Essener Str. 11", "D-50000 Bonn", "Heiz-, Warmwasser- und Haus-",
  "nebenkostenabrechnung 2024/2025", "Erstellt am", "18.07.2025",
  "Techem Energy Services GmbH · Zentrale Poststelle · 22780 Hamburg",
  "Ihre Nutzer-Nr.", "Frau  2 OG S", "Buick, Nathalie", "Dammstr. 11  Techem Nutzer-Nr.  Lage",
  "0069/05365 1005/0-16  2G", "D-50000 Bonn  STR", "Abrechnungseinheit", "Dammstr. 11",
  "D-50000Musterstadt",
  "Abrechnungszeitraum  Ihre Heizkosten  493,44 EUR",
  "01.05.2024 - 30.04.2025  Ihre Warmwasserkosten  243,53 EUR",
  "Menge Erdgas in kWh  Datum  Kosten  Zwischensumme  Gesamtsumme",
  "Die CO2-Abgabe beträgt  733,59 EUR",
  "Die Liegenschaft liegt mit einem CO2 -Ausstoß von 26,2 kg pro Quadratmeter und Jahr (12.332,0 kg CO2 : 470,600 m²) in",
  "Bankverbindung", "Kontoinhaber  : Hans Lohmann", "Kreditinstitut  : Volksbank Musterstadt Nord",
  "Int. Bankbezeichnung (IBAN)  : DE0000000000000000",
  // Ralf-Vorgabe 2026-07-13: Seite "Verteilung des Anteils an der CO2-Abgabe" (echte Vorlage) –
  // gebäudeweite Aufteilung der CO2-Abgabe auf Heizung/Warmwasser (unabhängig vom Mieteranteil).
  "87,75% für Heizung  =  450,61 EUR x  6,0643%  = 27,33 EUR",
  "12,25% für Warmwasser  =  62,91 EUR x  15,0785%  = 9,49 EUR",
];

test("nkTechemKopfParsen: Mieter-Name+Anrede aus 'Frau'/'Herr'-Zeile (Nachname, Vorname -> Vorname Nachname)", () => {
  const kopf = calc.nkTechemKopfParsen(TECHEM_KOPF_ZEILEN);
  assert.equal(kopf.mieterName, "Nathalie Buick");
  assert.equal(kopf.anrede, "frau");
});
test("nkTechemKopfParsen: Absender (Vermieter/Hausverwaltung) aus den ersten Zeilen vor dem Techem-Kopf", () => {
  const kopf = calc.nkTechemKopfParsen(TECHEM_KOPF_ZEILEN);
  assert.equal(kopf.absenderName, "Hans Lohmann");
  assert.equal(kopf.absenderAnschrift, "Essener Str. 11, D-50000 Bonn");
});
test("nkTechemKopfParsen: Bankverbindung (Kontoinhaber + IBAN)", () => {
  const kopf = calc.nkTechemKopfParsen(TECHEM_KOPF_ZEILEN);
  assert.equal(kopf.kontoinhaber, "Hans Lohmann");
  assert.equal(kopf.iban, "DE0000000000000000");
});
test("nkTechemKopfParsen: Energieträger aus der Verbrauchsanalyse-Zeile 'Menge X in Y'", () => {
  const kopf = calc.nkTechemKopfParsen(TECHEM_KOPF_ZEILEN);
  assert.equal(kopf.energietraeger, "Erdgas");
});
test("nkTechemKopfParsen: Gebäude-CO2 (Gesamt-kg + Gesamt-Kosten der CO2-Abgabe)", () => {
  const kopf = calc.nkTechemKopfParsen(TECHEM_KOPF_ZEILEN);
  assert.equal(kopf.co2KgGebaeude, 12332);
  assert.equal(kopf.co2KostenGebaeude, 733.59);
});
test("nkTechemKopfParsen: CO2-Aufteilung Heizung/Warmwasser (Seite 'Verteilung des Anteils an der CO2-Abgabe')", () => {
  const kopf = calc.nkTechemKopfParsen(TECHEM_KOPF_ZEILEN);
  assert.equal(kopf.co2AnteilHeizungProzent, 87.75);
  assert.equal(kopf.co2AnteilWarmwasserProzent, 12.25);
});
test("nkTechemEnergieartKey: Erdgas+kWh -> erdgas_kwh; unbekannter Text -> null (kein Raten)", () => {
  assert.equal(calc.nkTechemEnergieartKey("Erdgas", "kWh"), "erdgas_kwh");
  assert.equal(calc.nkTechemEnergieartKey("Heizöl", "l"), "heizoel");
  assert.equal(calc.nkTechemEnergieartKey("Fernwärme", "kWh"), "fernwaerme");
  assert.equal(calc.nkTechemEnergieartKey("Sonstwas", "x"), null);
});
test("nkTechemKopfParsen: unvollständige/anonymisierte Vorlage liefert leere Strings statt Fehler", () => {
  const kopf = calc.nkTechemKopfParsen(TECHEM_SEITE1_ZEILEN);
  // TECHEM_SEITE1_ZEILEN hat echte Platzhalter ("Auftraggeber"/"...") statt echter Werte -
  // die Felder werden trotzdem gefüllt (kein Crash), liefern hier nur eben die Platzhalter selbst.
  assert.equal(kopf.absenderName, "Auftraggeber");
  assert.equal(kopf.mieterName, "...");
});

/* UX-Review 2026-07-15 (Kano): Kennzahlen für den "Fertig!"-Moment nach dem ersten
   versandfertigen PDF – Jahr, Anzahl Mietverhältnisse/Einheiten, verteilte Gesamtsumme. */
test("nkFertigMoment: Jahr, Zählungen und Summe stimmen mit nkObjektAbrechnung überein", () => {
  const objekt = { von: "2025-01-01", bis: "2025-12-31" };
  const ein = [
    { name: "EG", flaeche: 70, personen: 2, mv: [{ mieter: "A", von: "2025-01-01", bis: "2025-12-31", voraus: 1800 }] },
    { name: "OG", flaeche: 30, personen: 1, mv: [
      { mieter: "B", von: "2025-01-01", bis: "2025-06-30", voraus: 600 },
      { mieter: "C", von: "2025-07-01", bis: "2025-12-31", voraus: 600 }
    ] }
  ];
  const kos = [{ bez: "Grundsteuer", betrag: 1000, schluessel: "flaeche" }];
  const f = calc.nkFertigMoment(ein, kos, objekt);
  assert.equal(f.jahr, "2025");
  assert.equal(f.mieter, 3);
  assert.equal(f.einheiten, 2);
  const ab = calc.nkObjektAbrechnung(ein, kos, objekt);
  assert.equal(f.summe, ab.summeAnteil);
});

/* UX-Review 2026-07-15 (Kano): sichtbarer Jahresvergleich – €/m²·Monat über die Jahrgänge
   desselben Objekts (Namens-Match wie nkFindVorjahr), aufsteigend sortiert. */
test("nkJahresverlauf: sortiert die Jahrgänge desselben Objekts, markiert das aktive Jahr", () => {
  const mk = (addr, jahr, betrag, flaeche) => ({
    objekt: { addr: addr, von: jahr + "-01-01", bis: jahr + "-12-31" },
    einheiten: [{ name: "EG", flaeche: flaeche }],
    kosten: [{ bez: "Grundsteuer", betrag: betrag }]
  });
  const objekte = [
    mk("Lindenhof 1", "2025", 2400, 100), /* aktiv */
    mk("Lindenhof 1", "2024", 1200, 100),
    mk("Andere Straße 9", "2024", 9999, 100) /* anderes Objekt – darf nicht auftauchen */
  ];
  const v = calc.nkJahresverlauf(objekte, 0);
  assert.equal(v.length, 2);
  assert.deepEqual(v.map(x => x.jahr), ["2024", "2025"]);
  assert.deepEqual(v.map(x => x.aktiv), [false, true]);
  assert.equal(v[0].eurQmMonat, 1);  /* 1200 € / 100 m² / 12 */
  assert.equal(v[1].eurQmMonat, 2);  /* 2400 € / 100 m² / 12 */
  assert.equal(v[1].gesamt, 2400);
});
test("nkJahresverlauf: Jahrgänge ohne Fläche werden übersprungen; doppeltes Jahr – aktives Objekt gewinnt", () => {
  const mk = (jahr, betrag, flaeche) => ({
    objekt: { addr: "Lindenhof 1", von: jahr + "-01-01", bis: jahr + "-12-31" },
    einheiten: [{ name: "EG", flaeche: flaeche }],
    kosten: [{ bez: "Grundsteuer", betrag: betrag }]
  });
  const objekte = [
    mk("2024", 1200, 0),    /* keine Fläche -> übersprungen */
    mk("2025", 2400, 100),  /* Dublette, nicht aktiv -> unterliegt */
    mk("2025", 3600, 100)   /* aktiv -> gewinnt */
  ];
  const v = calc.nkJahresverlauf(objekte, 2);
  assert.equal(v.length, 1);
  assert.equal(v[0].jahr, "2025");
  assert.equal(v[0].gesamt, 3600);
  assert.equal(v[0].aktiv, true);
});
test("nkJahresverlauf: ohne aktives Objekt oder ohne Namen leeres Ergebnis", () => {
  assert.deepEqual(calc.nkJahresverlauf([], 0), []);
  assert.deepEqual(calc.nkJahresverlauf([{ objekt: { addr: "" }, einheiten: [], kosten: [] }], 0), []);
});

/* US-136: Logo und Textvorlagen in PDFs individualisieren. */
test("nkFuellePlatzhalter: ersetzt bekannte Platzhalter, unbekannte/fehlende werden leer", () => {
  assert.equal(calc.nkFuellePlatzhalter("Bitte {{betrag}} innerhalb {{frist}} zahlen.", { betrag: "100,00 €", frist: "14 Tage" }), "Bitte 100,00 € innerhalb 14 Tage zahlen.");
  assert.equal(calc.nkFuellePlatzhalter("Text ohne Platzhalter.", {}), "Text ohne Platzhalter.");
  assert.equal(calc.nkFuellePlatzhalter("Fehlt: {{unbekannt}}.", { betrag: "1" }), "Fehlt: .");
  assert.equal(calc.nkFuellePlatzhalter("", { betrag: "1" }), "");
});
test("nkPlatzhalterFehlend: meldet nur tatsächlich fehlende Pflicht-Platzhalter", () => {
  assert.deepEqual(calc.nkPlatzhalterFehlend(["betrag", "frist"], "Bitte {{betrag}} innerhalb {{frist}} zahlen."), []);
  assert.deepEqual(calc.nkPlatzhalterFehlend(["betrag", "frist"], "Bitte innerhalb {{frist}} zahlen."), ["betrag"]);
  assert.deepEqual(calc.nkPlatzhalterFehlend(["betrag", "frist"], "Freier Text ohne Platzhalter."), ["betrag", "frist"]);
  assert.deepEqual(calc.nkPlatzhalterFehlend([], "Egal welcher Text."), []);
});
test("nkLogoBox: passt ein Bild seitenverhältniserhaltend in eine maximale Box ein", () => {
  assert.deepEqual(calc.nkLogoBox(200, 100, 120, 50), { w: 100, h: 50 }); /* Höhe limitiert */
  assert.deepEqual(calc.nkLogoBox(100, 200, 120, 50), { w: 25, h: 50 }); /* Breite limitiert */
  assert.deepEqual(calc.nkLogoBox(50, 50, 120, 50), { w: 50, h: 50 }); /* passt exakt in die Höhe */
});
test("nkBriefkopfStandard/nkBriefkopfPlatzhalter: liefern die Vorbelegung bzw. Platzhalter-Liste je Textbaustein", () => {
  assert.match(calc.nkBriefkopfStandard("nk_einleitung"), /Betriebs- und Heizkostenabrechnung/);
  assert.deepEqual(calc.nkBriefkopfPlatzhalter("nk_zahlungsaufforderung"), ["betrag", "frist"]);
  assert.deepEqual(calc.nkBriefkopfPlatzhalter("nk_sicherheitshinweis"), []);
  assert.equal(calc.nkBriefkopfStandard("nicht-vorhanden"), "");
  assert.deepEqual(calc.nkBriefkopfPlatzhalter("nicht-vorhanden"), []);
});
test("nkBriefkopfStandard: Betreff-Bausteine (Ralf-Feedback 2026-08-06) sind vorhanden", () => {
  assert.equal(calc.nkBriefkopfStandard("nk_betreff"), "Betriebs- und Heizkostenabrechnung {{zeitraum}}");
  assert.deepEqual(calc.nkBriefkopfPlatzhalter("nk_betreff"), ["zeitraum"]);
  assert.match(calc.nkBriefkopfStandard("mh_betreff_index"), /557b BGB/);
  assert.match(calc.nkBriefkopfStandard("mh_betreff_staffel"), /557a BGB/);
});
test("nkBriefkopfTexteListe: alle Bausteine haben eindeutige Keys und eine Gruppe (nk/mh)", () => {
  const liste = calc.nkBriefkopfTexteListe();
  const keys = liste.map(t => t.key);
  assert.equal(keys.length, new Set(keys).size);
  liste.forEach(t => assert.ok(t.gruppe === "nk" || t.gruppe === "mh"));
});

test("Import-Prüfung: gültige Objektdatei (Lindenhof-Fixture) wird akzeptiert", () => {
  const fx = require("./lindenhof-2025.fixture.json");
  assert.equal(calc.nkPruefeObjektImport(fx), null);
});

test("Import-Prüfung: ungültige oder präparierte Objektdateien werden abgelehnt", () => {
  assert.match(calc.nkPruefeObjektImport(null), /kein gültiges Objekt/);
  assert.match(calc.nkPruefeObjektImport([]), /kein gültiges Objekt/);
  assert.match(calc.nkPruefeObjektImport({}), /es fehlen Einheiten/);
  assert.match(calc.nkPruefeObjektImport({ einheiten: ["x"] }), /ungültige Einheiten/);
  assert.match(calc.nkPruefeObjektImport({ einheiten: [{ mv: "x" }] }), /ungültige Mietverhältnisse/);
  assert.match(calc.nkPruefeObjektImport({ einheiten: [], kosten: {} }), /ungültige Kostenpositionen/);
  assert.match(calc.nkPruefeObjektImport({ einheiten: [], zahlung: "x" }), /ungültigen Abschnitt/);
  assert.match(calc.nkPruefeObjektImport(JSON.parse('{"einheiten":[],"objekt":{"__proto__":{"x":1}}}')), /unzulässige Schlüssel/);
  let tief = { einheiten: [] }; let k = tief; for (let i = 0; i < 40; i++) { k.a = {}; k = k.a; }
  assert.match(calc.nkPruefeObjektImport(tief), /zu tief/);
});

test("Import-Prüfung: HTML in Textfeldern ist erlaubt (Escaping erfolgt bei der Ausgabe)", () => {
  const d = { einheiten: [{ name: "<b>EG</b>", mv: [{ mieter: "x');alert(1);('" }] }], zahlung: { empfaenger: "<img src=x onerror=alert(1)>" } };
  assert.equal(calc.nkPruefeObjektImport(d), null);
});

test("US-137: Sicherungsdatei – bauen und wieder lesen (Rundlauf)", () => {
  const fx = require("./lindenhof-2025.fixture.json");
  const zweit = JSON.parse(JSON.stringify(fx)); zweit.objekt.name = "Zweites Objekt";
  const s = calc.nkSicherungBauen([fx, zweit], "2026-11-15T12:00:00.000Z");
  assert.equal(s.format, calc.NK_SICHERUNG_FORMAT);
  assert.equal(s.version, calc.NK_SCHEMA_VERSION);
  assert.equal(s.objekte.length, 2);
  assert.notEqual(s.objekte[0], fx, "Objekte werden kopiert, nicht referenziert");
  const r = calc.nkSicherungLesen(JSON.parse(JSON.stringify(s)));
  assert.equal(r.fehler, undefined);
  assert.equal(r.sicherung, true);
  assert.deepEqual(r.objekte[1], zweit);
});

test("US-137: Sicherungsdatei – Einzelobjekt bleibt lesbar, Fehler werden benannt", () => {
  const fx = require("./lindenhof-2025.fixture.json");
  const einzel = calc.nkSicherungLesen(fx);
  assert.equal(einzel.sicherung, false);
  assert.equal(einzel.objekte.length, 1);
  assert.match(calc.nkSicherungLesen({ format: "nekofix-sicherung", objekte: [] }).fehler, /keine Objekte/);
  assert.match(calc.nkSicherungLesen({ format: "nekofix-sicherung", objekte: [fx, { kosten: [] }] }).fehler, /Objekt 2: .*Einheiten/);
  assert.match(calc.nkSicherungLesen("text").fehler, /kein gültiges Objekt/);
});

test("US-137: Sicherungs-Hinweis ist nach 30 Tagen bzw. ohne Sicherung fällig", () => {
  assert.equal(calc.nkSicherungFaellig(null, "2026-11-15T00:00:00Z"), true);
  assert.equal(calc.nkSicherungFaellig("unsinn", "2026-11-15T00:00:00Z"), true);
  assert.equal(calc.nkSicherungFaellig("2026-11-01T00:00:00Z", "2026-11-15T00:00:00Z"), false);
  assert.equal(calc.nkSicherungFaellig("2026-10-15T00:00:00Z", "2026-11-15T00:00:00Z"), true);
  assert.equal(calc.nkSicherungFaellig("2026-11-10T00:00:00Z", "2026-11-15T00:00:00Z", 3), true);
});

/* ---------- US-141/US-138: Objektordner und Beleg-Eingang ---------- */
test("US-141: feste Unterordner des Objektordners", () => {
  assert.deepEqual(calc.nkAblagePfad("eingang"), ["Eingang"]);
  assert.deepEqual(calc.nkAblagePfad("doppelt"), ["Eingang", "Doppelt"]);
  assert.deepEqual(calc.nkAblagePfad("papierkorb"), ["Papierkorb"]);
  assert.deepEqual(calc.nkAblagePfad("unbekannt"), []);
  assert.deepEqual(calc.nkAblageStandardOrdner(), [["Eingang"], ["Belege"], ["Papierkorb"]]);
  const p = calc.nkAblagePfad("doppelt"); p.push("x");
  assert.deepEqual(calc.nkAblagePfad("doppelt"), ["Eingang", "Doppelt"]); // Kopie, Konstante bleibt unverändert
});

test("US-138: Belegdateiname im neuen Schema „Datum Lieferant Bezeichnung Betrag“", () => {
  assert.equal(calc.nkBelegDateinameNeu({ datum: "2025-03-12", lieferant: "Müller", bez: "Hauswart", betrag: 480, originalName: "scan.PDF" }), "2025-03-12 Müller Hauswart 480,00.pdf");
  assert.equal(calc.nkBelegDateinameNeu({ datum: "2025-03-12", lieferant: "", bez: "Grundsteuer", betrag: 1234.5, originalName: "a.pdf" }), "2025-03-12 Grundsteuer 1.234,50.pdf");
  assert.equal(calc.nkBelegDateinameNeu({ datum: "", lieferant: "Stadtwerke", bez: "Wasser", betrag: 0, originalName: "a.xml" }), "Stadtwerke Wasser.xml"); // leere Teile und 0 entfallen
  assert.equal(calc.nkBelegDateinameNeu({ datum: "12.03.2025", lieferant: "X", bez: "", betrag: null, originalName: "a.jpg" }), "X.jpg"); // nur ISO-Datum gilt
  assert.equal(calc.nkBelegDateinameNeu({ datum: "2025-01-02", lieferant: "Heiz/Technik: GmbH", bez: "Wartung", betrag: 10, originalName: "a.pdf" }), "2025-01-02 Heiz_Technik_ GmbH Wartung 10,00.pdf"); // dateisystem-sicher
  assert.equal(calc.nkBelegDateinameNeu({ datum: "2025-01-02", lieferant: "Hauswart", bez: "hauswart", betrag: 5, originalName: "a.pdf" }), "2025-01-02 Hauswart 5,00.pdf"); // keine Doppelung
  assert.equal(calc.nkBelegDateinameNeu({ originalName: "Rechnung_Elektro.pdf" }), "Rechnung Elektro.pdf"); // Fallback Originalname
  assert.equal(calc.nkBelegDateinameNeu({ originalName: "" }), "Beleg");
  assert.equal(calc.nkBelegDateinameNeu({ lieferant: "A", originalName: "ohne-endung" }), "A");
});

test("US-138: Namenskollision mit Zähler auflösen, nie überschreiben", () => {
  assert.equal(calc.nkFreierDateiname("a.pdf", []), "a.pdf");
  assert.equal(calc.nkFreierDateiname("a.pdf", ["a.pdf"]), "a (2).pdf");
  assert.equal(calc.nkFreierDateiname("a.pdf", ["A.PDF", "a (2).pdf"]), "a (3).pdf"); // ohne Groß-/Kleinschreibung
  assert.equal(calc.nkFreierDateiname("Beleg", ["Beleg"]), "Beleg (2)");
  assert.equal(calc.nkFreierDateiname("2025-03-12 Müller 480,00.pdf", ["2025-03-12 Müller 480,00.pdf"]), "2025-03-12 Müller 480,00 (2).pdf");
});

test("US-193 nkKontoauszugInfo: Kontoauszug erkennen, Eckdaten, bekannte Buchungen, falscher Zeitraum", () => {
  const kopf = "Buchungstag;Name Zahlungsbeteiligter;Verwendungszweck;Betrag";
  const res = calc.nkParseUmsatzCsv([kopf, "03.02.2025;Muster GmbH;Rechnung 1;-10,00", "01.02.2025;Erika Muster;Miete;500,00"].join("\n"));
  const o = { von: "2025-01-01", bis: "2025-12-31", importGesehen: [calc.nkUmsatzFingerprint(res.buchungen[0])] };
  assert.deepEqual(calc.nkKontoauszugInfo(res, o), { anzahl: 2, von: "2025-02-01", bis: "2025-02-03", bekannt: 1, ausserhalb: false });
  assert.equal(calc.nkKontoauszugInfo(res, { von: "2024-01-01", bis: "2024-12-31" }).ausserhalb, true);
  assert.equal(calc.nkKontoauszugInfo(res, { von: "2024-02-02", bis: "2025-02-01" }).ausserhalb, false);
  assert.equal(calc.nkKontoauszugInfo(calc.nkParseUmsatzCsv("Artikel;Menge\nSalz;2"), o), null);
  assert.deepEqual(calc.nkKontoauszugInfo(calc.nkParseUmsatzCsv(kopf), {}), { anzahl: 0, von: "", bis: "", bekannt: 0, ausserhalb: false });
  assert.equal(calc.nkKontoauszugInfo(null, null), null);
  assert.deepEqual(calc.nkAblagePfad("kontoauszug"), ["Kontoauszüge"]);
});

test("US-193 nkAuszugFehlt: fehlende Monate, Lücken, unvollständiger Monat, Jahrgänge, Abhaken", () => {
  const d = (jahr, x, status) => ({ abrechnungStatus: status || "inArbeit", objekt: Object.assign({ id: 1, von: jahr + "-01-01", bis: jahr + "-12-31" }, x) });
  const f = (l, a, h) => calc.nkAuszugFehlt(l, a, h), az = (von, bis, am) => ({ von, bis, am });
  let o = d(2026, {}); assert.deepEqual(f([o], o, "2027-01-01"), []); // nie importiert: keine Erinnerung
  o = d(2026, { auszuege: [az("2026-09-02", "2026-09-30", "2026-10-02"), az("2026-11-01", "2026-11-28", "2026-12-01")] });
  assert.deepEqual(f([o], o, "2026-12-31"), ["2026-10"]); // laufender Monat zählt noch nicht, Lücke schon
  assert.deepEqual(f([o], o, "2027-01-01"), ["2026-10", "2026-12"]);
  o.objekt.auszugBis = "2026-10"; assert.deepEqual(f([o], o, "2027-01-01"), ["2026-12"]);
  o = d(2026, { auszuege: [az("2026-12-01", "2026-12-15", "2026-12-15")] });
  assert.deepEqual(f([o], o, "2027-01-02"), ["2026-12"]); // mitten im Monat geladen
  o.objekt.auszuege.push(az("2026-12-16", "2026-12-30", "2027-01-02")); assert.deepEqual(f([o], o, "2027-01-02"), []);
  o = d(2026, { importGesehen: ["05.10.26|1||x", "28.11.2026|1||x"] }); assert.deepEqual(f([o], o, "2026-12-05"), []); // ältere Importe
  o = d(2026, { importGesehen: ["05.11.2026|1||x"] }); assert.deepEqual(f([o], o, "2026-12-05"), ["2026-11"]);
  const alt = d(2025, { auszuege: [az("2025-11-01", "2025-11-30", "2025-12-01")] }), neu = d(2026, {});
  assert.deepEqual(f([alt, neu], alt, "2026-03-01"), ["2025-12"]); assert.deepEqual(f([alt, neu], neu, "2026-03-01"), ["2026-01", "2026-02"]);
  assert.deepEqual(f([alt], alt, "2026-03-01"), ["2025-12", "2026-01", "2026-02"]); // kein Folgejahr angelegt
  alt.abrechnungStatus = "abgeschlossen"; assert.deepEqual(f([alt, neu], alt, "2026-03-01"), []);
  assert.equal(calc.nkMonateText(["2026-12"]), "Dez 2026"); assert.equal(calc.nkMonateText(["2026-05", "2026-10", "2026-11"]), "Mai 2026, Okt – Nov 2026");
  assert.equal(calc.nkMonateText(["2025-12", "2026-01"]), "Dez 2025 – Jan 2026"); assert.equal(calc.nkMonateText([]), "");
});

test("US-138: Systemdateien im Eingang werden ignoriert, alle Belegarten zählen", () => {
  ["a.pdf", "foto.HEIC", "rechnung.xml", "tabelle.xlsx", "ohne-endung"].forEach(n => assert.equal(calc.nkEingangDateiRelevant(n), true, n));
  [".DS_Store", "._a.pdf", "Thumbs.db", "desktop.ini", "a.pdf.crswap", ""].forEach(n => assert.equal(calc.nkEingangDateiRelevant(n), false, n));
});

test("US-138: Doppel-Erkennung über alle Jahrgänge und innerhalb eines Einlesevorgangs", () => {
  const objekte = [
    { objekt: { id: 7, von: "2025-01-01" }, kosten: [{ bez: "Hauswart", belege: [{ hash: "h1", dateiname: "x.pdf" }] }], ausgaben: [] },
    { objekt: { id: 7, von: "2026-01-01" }, kosten: [], ausgaben: [{ bez: "Wärmepumpe", belege: [{ hash: "h2", dateiname: "y.pdf" }] }] },
    { objekt: { id: 8, von: "2025-01-01" }, kosten: [{ bez: "Fremd", belege: [{ hash: "h3", dateiname: "z.pdf" }] }] },
  ];
  const bekannt = calc.nkObjektBelegHashes(objekte, 7);
  assert.deepEqual(Object.keys(bekannt).sort(), ["h1", "h2"]); // anderes Objekt zählt nicht
  assert.deepEqual(bekannt.h2, { jahr: "2026", bez: "Wärmepumpe", dateiname: "y.pdf" });
  const erg = calc.nkEingangKlassifizieren([
    { name: "a.pdf", hash: "h1" },
    { name: "b.pdf", hash: "h9" },
    { name: "c.pdf", hash: "h9" },
    { name: "d.pdf", hash: "", fehler: "leere Datei" },
    { name: "e.pdf", hash: "h3" },
  ], bekannt);
  assert.deepEqual(erg.map(e => e.status), ["doppelt", "neu", "doppelt", "nicht_lesbar", "neu"]);
  assert.equal(erg[0].fundstelle.bez, "Hauswart");
  assert.equal(erg[2].fundstelle.dateiname, "b.pdf"); // erstes Exemplar im selben Vorgang
  assert.equal(erg[3].grund, "leere Datei");
});

test("US-138: Jahrgänge eines Objekts und Vorschlag aus dem Dateinamen", () => {
  const objekte = [
    { objekt: { id: 7, von: "2025-01-01" } }, { objekt: { id: 8, von: "2026-01-01" } },
    { objekt: { id: 7, von: "2026-01-01" } }, { objekt: { id: 7, von: "2026-01-01" } },
  ];
  assert.deepEqual(calc.nkObjektJahrgaenge(objekte, 7), { 2025: 0, 2026: 2 });
  const kosten = [{ id: 1, bez: "Müllabfuhr", dienstleister: "" }, { id: 2, bez: "Hauswart", dienstleister: "Grün Gartenpflege" }, { id: 3, bez: "Gas", dienstleister: "" }];
  assert.deepEqual(calc.nkEingangVorschlag("2026-02-03_Gruen-Gartenpflege_Rechnung.pdf", kosten, "2025"), { datum: "2026-02-03", jahr: "2026", zielKostenId: 2 });
  assert.deepEqual(calc.nkEingangVorschlag("Scan 0001.pdf", kosten, "2025"), { datum: "", jahr: "2025", zielKostenId: null });
  assert.equal(calc.nkEingangVorschlag("Gas-Rechnung.pdf", kosten, "2025").zielKostenId, null); // „gas" zu kurz für sicheren Treffer
  assert.equal(calc.nkEingangVorschlag("Bescheid Muellabfuhr 2025.pdf", kosten, "2025").zielKostenId, 1);
});

/* ---------- US-139: Papierkorb ---------- */
test("US-139: Papierkorb-Eintrag, Wiederherstellungsziel und Herkunft", () => {
  const e = calc.nkPapierkorbEintrag({ id: "x1", typ: "beleg", art: "kosten", posId: 4, bez: "Hauswart", beleg: { dateiname: "a.pdf", jahr: "2025", hash: "h" }, papierkorbName: "a.pdf", geloeschtAm: "2026-11-30" });
  assert.deepEqual(e, { id: "x1", typ: "beleg", papierkorbName: "a.pdf", geloeschtAm: "2026-11-30", art: "kosten", posId: 4, bez: "Hauswart", beleg: { dateiname: "a.pdf", jahr: "2025", hash: "h" } });
  const d = { kosten: [{ id: 3 }, { id: 4 }], ausgaben: [{ id: 9 }] };
  assert.deepEqual(calc.nkPapierkorbZiel(e, d), { art: "kosten", idx: 1 });
  assert.equal(calc.nkPapierkorbZiel(Object.assign({}, e, { posId: 99 }), d), null); // Position gelöscht -> zurück in den Eingang
  assert.deepEqual(calc.nkPapierkorbZiel(calc.nkPapierkorbEintrag({ typ: "beleg", art: "ausgabe", posId: 9 }), d), { art: "ausgabe", idx: 0 });
  assert.equal(calc.nkPapierkorbHerkunft(e), "Kostenart · Hauswart · 2025");
  const dok = calc.nkPapierkorbEintrag({ id: "x2", typ: "dok", segs: ["EG", "Mieter 1", "2025"], name: "foto.jpg", chronik: [0, 2], mvId: 5 });
  assert.equal(dok.typ, "dok"); assert.deepEqual(dok.chronik, [0, 2]);
  assert.equal(calc.nkPapierkorbZiel(dok, d), null);
  assert.equal(calc.nkPapierkorbHerkunft(dok), "Mieterdokument · EG / Mieter 1 / 2025");
});

test("US-139: Doppel-Erkennung berücksichtigt den Papierkorb", () => {
  const objekte = [{ objekt: { id: 1, von: "2025-01-01" }, kosten: [], ausgaben: [], papierkorb: [{ typ: "beleg", papierkorbName: "a.pdf", beleg: { hash: "hp" } }, { typ: "dok", papierkorbName: "f.jpg" }] }];
  const h = calc.nkObjektBelegHashes(objekte, 1);
  assert.deepEqual(h.hp, { jahr: "2025", bez: "Papierkorb", dateiname: "a.pdf", papierkorb: true });
  assert.equal(Object.keys(h).length, 1);
});

test("US-138/139: Jahreswechsel übernimmt keine Belege und setzt die Beleg-Ampel zurück", () => {
  const vj = { objekt: { id: 1, von: "2025-01-01", bis: "2025-12-31" }, einheiten: [], kosten: [{ id: 2, bez: "Hauswart", betrag: 100, verfuegbar: "vorhanden", belege: [{ dateiname: "a.pdf", jahr: "2025" }] }], ausgaben: [{ id: 3 }], papierkorb: [{ id: "p" }], zahlung: {} };
  const neu = calc.nkVorjahrUebernehmen(vj);
  assert.equal(neu.kosten[0].belege, undefined);
  assert.equal(neu.kosten[0].verfuegbar, undefined);
  assert.equal(neu.kosten[0].betrag, 100); // Betrag bleibt als Vorschlag
  assert.equal(neu.papierkorb, undefined);
  assert.equal(vj.kosten[0].belege.length, 1); // Vorjahr unverändert
});

/* ---------- US-140: Belegdaten aus dem Inhalt ---------- */
test("US-140: Erkennung aus PDF-Text – typische Handwerkerrechnung", () => {
  const zeilen = [
    "Muster Haustechnik GmbH · Beispielweg 1 · 12345 Musterstadt",
    "Herrn Max Mustermann",
    "Musterstr. 10",
    "12345 Musterstadt",
    "Rechnung Nr. 2025-0042        Rechnungsdatum: 12.03.2025",
    "Leistungszeitraum: 01.01.2025 - 28.02.2025",
    "Wartung Heizungsanlage      400,00",
    "Summe netto                 400,00",
    "zzgl. 19 % USt.              76,00",
    "Gesamtbetrag brutto          476,00 €",
  ];
  assert.deepEqual(calc.nkBelegTextErkennen(zeilen), { datum: "2025-03-12", lieferant: "Muster Haustechnik GmbH", betrag: 476, zeitraumVon: "2025-01-01", zeitraumBis: "2025-02-28" });
});

test("US-140: Erkennung aus PDF-Text – unsichere Werte bleiben leer", () => {
  // zwei verschiedene Gesamtbeträge, kein Datums-Schlüsselwort, Empfänger mit Rechtsform -> nichts raten
  const r = calc.nkBelegTextErkennen([
    "Frau Erika Beispiel GmbH-Verwaltung",
    "Gesamtbetrag 100,00",
    "Gesamtbetrag 120,00",
    "Kassenbon 03.04.2025",
  ]);
  assert.deepEqual(r, { datum: "", lieferant: "", betrag: "", zeitraumVon: "", zeitraumBis: "" });
  // Betrag in der Folgezeile, Tausenderpunkt, Bescheid einer Stadt
  const g = calc.nkBelegTextErkennen(["Stadt Musterstadt", "Steueramt", "Bescheiddatum 20.01.2025", "Zu zahlender Betrag", "1.234,56 EUR", "Datum 21.01.2025"]);
  assert.equal(g.lieferant, "Stadt Musterstadt");
  assert.equal(g.betrag, 1234.56);
  assert.equal(g.datum, "2025-01-20"); // spezifisches Schlüsselwort vor generischem „Datum"
  assert.deepEqual(calc.nkBelegTextErkennen([]), { datum: "", lieferant: "", betrag: "", zeitraumVon: "", zeitraumBis: "" });
  assert.equal(calc.nkBelegTextErkennen(["Muster Haustechnik GmbH - Beispielweg 1 - 12345 Musterstadt"]).lieferant, "Muster Haustechnik GmbH");
  assert.equal(calc.nkBelegTextErkennen(["Beispiel Bau GmbH – Hauptstr. 2 | 12345 Musterstadt"]).lieferant, "Beispiel Bau GmbH");
});

test("US-140: Erkennung aus XRechnung (UBL) und ZUGFeRD/CII", () => {
  const ubl = '<?xml version="1.0"?><ubl:Invoice xmlns:ubl="urn:oasis:names:specification:ubl:schema:xsd:Invoice-2" xmlns:cbc="x" xmlns:cac="y">' +
    '<cbc:ID>R-1</cbc:ID><cbc:IssueDate>2026-01-15</cbc:IssueDate>' +
    '<cac:InvoicePeriod><cbc:StartDate>2025-01-01</cbc:StartDate><cbc:EndDate>2025-12-31</cbc:EndDate></cac:InvoicePeriod>' +
    '<cac:AccountingSupplierParty><cac:Party><cac:PartyName><cbc:Name>Stadtwerke Beispiel</cbc:Name></cac:PartyName>' +
    '<cac:PartyLegalEntity><cbc:RegistrationName>Stadtwerke Beispiel GmbH &amp; Co. KG</cbc:RegistrationName></cac:PartyLegalEntity></cac:Party></cac:AccountingSupplierParty>' +
    '<cac:AccountingCustomerParty><cac:Party><cac:PartyName><cbc:Name>Kunde</cbc:Name></cac:PartyName></cac:Party></cac:AccountingCustomerParty>' +
    '<cac:LegalMonetaryTotal><cbc:TaxInclusiveAmount currencyID="EUR">1190.00</cbc:TaxInclusiveAmount><cbc:PayableAmount currencyID="EUR">1190.00</cbc:PayableAmount></cac:LegalMonetaryTotal></ubl:Invoice>';
  assert.deepEqual(calc.nkBelegXmlErkennen(ubl), { datum: "2026-01-15", lieferant: "Stadtwerke Beispiel GmbH & Co. KG", betrag: 1190, zeitraumVon: "2025-01-01", zeitraumBis: "2025-12-31" });
  const cii = '<rsm:CrossIndustryInvoice xmlns:rsm="a" xmlns:ram="b" xmlns:udt="c"><rsm:ExchangedDocument><ram:ID>1</ram:ID>' +
    '<ram:IssueDateTime><udt:DateTimeString format="102">20250312</udt:DateTimeString></ram:IssueDateTime></rsm:ExchangedDocument>' +
    '<rsm:SupplyChainTradeTransaction><ram:ApplicableHeaderTradeAgreement><ram:SellerTradeParty><ram:Name>Muster Haustechnik GmbH</ram:Name></ram:SellerTradeParty>' +
    '<ram:BuyerTradeParty><ram:Name>Kunde</ram:Name></ram:BuyerTradeParty></ram:ApplicableHeaderTradeAgreement>' +
    '<ram:ApplicableHeaderTradeSettlement><ram:BillingSpecifiedPeriod><ram:StartDateTime><udt:DateTimeString format="102">20250101</udt:DateTimeString></ram:StartDateTime>' +
    '<ram:EndDateTime><udt:DateTimeString format="102">20250228</udt:DateTimeString></ram:EndDateTime></ram:BillingSpecifiedPeriod>' +
    '<ram:SpecifiedTradeSettlementHeaderMonetarySummation><ram:GrandTotalAmount>476.00</ram:GrandTotalAmount><ram:DuePayableAmount>476.00</ram:DuePayableAmount></ram:SpecifiedTradeSettlementHeaderMonetarySummation>' +
    '</ram:ApplicableHeaderTradeSettlement></rsm:SupplyChainTradeTransaction></rsm:CrossIndustryInvoice>';
  assert.deepEqual(calc.nkBelegXmlErkennen(cii), { datum: "2025-03-12", lieferant: "Muster Haustechnik GmbH", betrag: 476, zeitraumVon: "2025-01-01", zeitraumBis: "2025-02-28" });
  assert.equal(calc.nkBelegXmlErkennen("<html><body>keine Rechnung</body></html>"), null);
});

test("US-140: Zieljahr – Leistungszeitraum vor Belegdatum vor Fallback", () => {
  assert.equal(calc.nkBelegZieljahr({ datum: "2026-01-15", zeitraumBis: "2025-12-31" }, "2024"), "2025");
  assert.equal(calc.nkBelegZieljahr({ datum: "2026-01-15" }, "2024"), "2026");
  assert.equal(calc.nkBelegZieljahr({}, "2024"), "2024");
});

test("US-144: Umgebung aus dem Hostnamen – nur app.nekofix.de ist live", () => {
  assert.equal(calc.nkUmgebung("app.nekofix.de"), "live");
  assert.equal(calc.nkUmgebung("APP.nekofix.de."), "live");
  for (const h of ["", "localhost", "127.0.0.1", "[::1]"]) assert.equal(calc.nkUmgebung(h), "lokal");
  for (const h of ["test.nekofix.de", "rlethmate.github.io", "app.nekofix.de.example.com", "unbekannt.example"]) assert.equal(calc.nkUmgebung(h), "test");
});

test("US-144: Herkunftsvermerk steht nur in der Datei und wird beim Lesen abgetrennt", () => {
  const d = { objekt: { name: "Muster" }, einheiten: [] };
  const datei = JSON.parse(JSON.stringify(calc.nkMitHerkunft(d, "live")));
  assert.equal(datei.herkunft, "live");
  assert.equal(d.herkunft, undefined);
  assert.deepEqual(calc.nkHerkunftTrennen(datei), { herkunft: "live", daten: d });
  assert.equal(calc.nkHerkunftTrennen(d).herkunft, null);
  assert.equal(calc.nkHerkunftTrennen({ herkunft: "quatsch" }).herkunft, null);
  assert.deepEqual(calc.nkHerkunftTrennen(null), { herkunft: null, daten: null });
  const sicherung = calc.nkHerkunftTrennen(calc.nkMitHerkunft(calc.nkSicherungBauen([d], ""), "test"));
  assert.equal(sicherung.herkunft, "test");
  assert.equal(calc.nkSicherungLesen(sicherung.daten).sicherung, true);
});

test("US-144: Import-Regel – Live-Dateien sind in der Testinstanz gesperrt", () => {
  assert.equal(calc.nkImportRegel("test", "live"), "sperren");
  assert.equal(calc.nkImportRegel("test", null), "fragen");
  assert.equal(calc.nkImportRegel("test", "test"), "ok");
  assert.equal(calc.nkImportRegel("test", "lokal"), "ok");
  assert.equal(calc.nkImportRegel("live", "live"), "ok");
  assert.equal(calc.nkImportRegel("live", null), "ok");
  assert.equal(calc.nkImportRegel("live", "test"), "fragen");
  assert.equal(calc.nkImportRegel("live", "lokal"), "fragen");
  assert.equal(calc.nkImportRegel("lokal", "live"), "ok");
});

test("Versionsanzeige ist gesetzt und kein lokaler Platzhalter (version-setzen.sh)", () => {
  const quelle = require("node:fs").readFileSync(require("node:path").join(__dirname, "view-shell.js"), "utf8");
  assert.match(quelle, /^const APP_VERSION="v-\d+\.[1-9]\d*\.\d+";$/m);
  assert.match(quelle, /^const BUILD_DATE="\d{4}-\d{2}-\d{2}";$/m);
});

test("US-146: Namensvergleich – gemeinsamer Ortsname allein reicht nicht", () => {
  assert.equal(calc.nkNamePasst("Reinigungsdienst Klar GmbH", "Reinigungsdienst Klar"), true);
  assert.equal(calc.nkNamePasst("Stadt Beispielstadt", "Stadtwerke Beispielstadt"), false);
  assert.equal(calc.nkNamePasst("", "Klar"), false);
});

test("US-146: Belege werden Buchungen einmalig und nach Datum zugeordnet", () => {
  const b = (datum, name, betrag) => ({ datum, name, betrag });
  const buch = [b("2025-03-12", "Klar GmbH", -270), b("2025-06-12", "Klar GmbH", -270), b("2025-09-12", "Klar GmbH", -270), b("2025-03-01", "Mieter", 270)];
  const bel = [{ betrag: 270, lieferant: "Klar GmbH", belegdatum: "2025-06-02" }, { betrag: 270, lieferant: "Klar GmbH", belegdatum: "2025-03-03" }];
  assert.deepEqual(calc.nkBelegeZuUmsaetzen(buch, bel), [{ beleg: 1, sicher: true }, { beleg: 0, sicher: true }, null, null]);
});

test("US-146: Jahresbescheid deckt alle gleich hohen Abschläge des Jahres ab", () => {
  const buch = ["02", "05", "08", "11"].map(m => ({ datum: "2025-" + m + "-15", name: "Stadt Beispielstadt", betrag: -410 }));
  const bel = [{ betrag: 1640, lieferant: "Stadt Beispielstadt", belegdatum: "2025-01-10", jahr: "2025" }];
  assert.deepEqual(calc.nkBelegeZuUmsaetzen(buch, bel).map(x => x && x.beleg), [0, 0, 0, 0]);
  assert.deepEqual(calc.nkBelegeZuUmsaetzen(buch.slice(1), bel), [null, null, null]);
});

test("US-146: ohne passenden Namen nur ein Prüfhinweis, bei Mehrdeutigkeit nichts", () => {
  const buch = [{ datum: "2025-09-24", name: "Gartenbau GbR", betrag: -270 }];
  const bel = [{ betrag: 270, lieferant: "", belegdatum: "2025-09-20" }];
  assert.deepEqual(calc.nkBelegeZuUmsaetzen(buch, bel), [{ beleg: 0, sicher: false }]);
  assert.deepEqual(calc.nkBelegeZuUmsaetzen(buch.concat(buch), bel), [null, null]);
  assert.deepEqual(calc.nkBelegeZuUmsaetzen(buch, [{ betrag: "", lieferant: "Gartenbau GbR" }]), [null]);
});

test("US-146: Belegliste – Ausgabe mit einem Beleg erbt Werte der Position", () => {
  const l = calc.nkBelegListe([{ id: 1, bez: "Müll", belege: [{ dateiname: "a.pdf" }] }], [{ id: 2, bez: "Dach", betrag: 1190, dienstleister: "Dach GmbH", datum: "2025-05-01", belege: [{ dateiname: "b.pdf" }] }]);
  assert.deepEqual(l.map(x => [x.art, x.betrag, x.lieferant, x.belegdatum]), [["kosten", "", "", ""], ["ausgabe", 1190, "Dach GmbH", "2025-05-01"]]);
});

test("US-147: Startverhalten – fragen nur beim ersten Start ohne Vorgabe", () => {
  assert.equal(calc.nkStartModus(true, null, "demo"), "laden");
  assert.equal(calc.nkStartModus(false, null, null), "fragen");
  assert.equal(calc.nkStartModus(false, null, "demo"), "demo");
  assert.equal(calc.nkStartModus(false, null, "leer"), "leer");
  assert.equal(calc.nkStartModus(false, { art: "defekt" }, null), "demo");
});

test("US-149: Aufgaben aus blauen Ecken und gespeicherten Einträgen", () => {
  const s = { objekt: { von: "2025-01-01", bis: "2025-12-31", aufgaben: [
      { id: "a", text: "Fläche", step: 0, ziel: { art: "einheit", id: 1 }, pruef: "flaeche" }, { id: "b", text: "Haken", step: 3, erledigt: true },
      { id: "c", text: "weg", step: 0, ziel: { art: "einheit", id: 99 } }] },
    einheiten: [{ id: 1, name: "2G", flaeche: 0, mv: [{ id: 5, mieter: "X", mieterVorschlag: true }] }],
    kosten: [{ id: 7, bez: "Müll", vorschlag: { betrag: true } }, { id: 8, bez: "Strom", vorschlag: { betrag: false } }],
    zahlung: { vorschlag: { iban: true, empfaenger: false } } };
  assert.deepEqual(calc.nkAufgaben(s).map(a => [a.id, a.erledigt]), [["v-zahlung", false], ["v-mv-5", false], ["v-kosten-3", false], ["a", false], ["b", true]]);
  assert.ok(calc.nkPlausibilitaet(s).punkte.some(p => p.level === "warn" && /^4 Aufgaben/.test(p.text)));
  s.einheiten[0].flaeche = 50; s.kosten[0].vorschlag.betrag = false;
  assert.deepEqual(calc.nkAufgaben(s).filter(a => !a.erledigt).map(a => a.id), ["v-zahlung", "v-mv-5"]);
  assert.equal(calc.nkVorjahrUebernehmen(s).objekt.aufgaben, undefined);
  assert.equal(s.objekt.aufgaben.length, 3);
  assert.deepEqual(calc.nkAufgaben({}), []);
});

test("US-149: erneuter Import ersetzt gleiche Aufgaben statt sie zu verdoppeln", () => {
  const l = calc.nkAufgabenErgaenzen([{ id: "a", erledigt: true }, { id: "x" }], [{ id: "a", erledigt: false }]);
  assert.deepEqual(l, [{ id: "x" }, { id: "a", erledigt: false }]);
});

const US150_REGELN = [{ typ: "name", schluessel: "stadt", ziel: { art: "kosten", bez: "Grundsteuer" } }, { typ: "name", schluessel: "gas", ziel: { art: "ignorieren" } },
  { typ: "name", schluessel: "supermarkt", ziel: { art: "privat" } }, { typ: "name", schluessel: "dach", ziel: { art: "ausgabe" } }];
const us150b = (name, betrag, datum, zweck) => ({ name, betrag, datum, zweck: zweck || "" });

test("US-150: Ausgaben merken – privat nie, Offenes gezählt, erneutes Einlesen ohne Doppel", () => {
  const kosten = [{ id: 1, bez: "Grundsteuer" }], ausgaben = [{ id: 2, bez: "Dach", betrag: 1190, datum: "2025-10-15" }];
  const b = [us150b("Stadt", -410, "2025-02-15"), us150b("Stadt", -410, "2025-02-15"), us150b("Gas", -1320, "2025-01-22"), us150b("Supermarkt", -50, "2025-03-01"),
    us150b("Dach", -1190, "2025-10-15"), us150b("Neu", -9, "2025-03-02"), us150b("Stadt", 20, "2025-04-01")];
  const r = calc.nkUmsaetzeErgaenzen(undefined, b, US150_REGELN, kosten, ausgaben);
  assert.deepEqual([r.liste.length, r.neu, r.offen, r.entfernt], [4, 4, 1, 0]);
  assert.deepEqual(r.liste.map(u => u.pos), [{ art: "kosten", id: 1 }, { art: "kosten", id: 1 }, undefined, { art: "ausgabe", id: 2 }]);
  const n = calc.nkUmsaetzeErgaenzen(r.liste, b, US150_REGELN, kosten, ausgaben);
  assert.equal(n.neu, 0); assert.deepEqual(n.liste, r.liste);
  const p = calc.nkUmsaetzeErgaenzen(r.liste, [], [{ typ: "name", schluessel: "gas", ziel: { art: "privat" } }], kosten, ausgaben);
  assert.deepEqual([p.entfernt, p.liste.length], [1, 3]);
});

test("US-150: Jahresliste – Status, Jahresbeleg, Handzuordnung, Belege ohne Buchung", () => {
  const u = (id, name, betrag, datum, x) => Object.assign({ id, name, betrag, datum, zweck: "", jahr: datum.slice(0, 4) }, x);
  const s = { objekt: { umsaetze: [u(1, "Stadt", -410, "2025-02-15"), u(2, "Stadt", -410, "2025-05-15"), u(3, "Haus", -660, "2025-12-19"), u(4, "Bank", -12.5, "2025-06-30", { ohneBeleg: true }), u(5, "Grün", -270, "2025-09-24")] },
    kosten: [{ id: 1, bez: "Grundsteuer", belege: [{ hash: "g", dateiname: "g.pdf", betrag: 820, lieferant: "Stadt", jahr: "2025", belegdatum: "2025-01-10" }] },
      { id: 2, bez: "Garten", belege: [{ hash: "x", dateiname: "x.pdf", betrag: 270, belegdatum: "2025-09-15" }] }, { id: 3, bez: "Haus", belege: [{ hash: "h", dateiname: "h.pdf" }] }], ausgaben: [] };
  const st = () => Object.fromEntries(calc.nkSteuerListe(s, "2025").zeilen.map(z => [z.u.id, z.status]));
  assert.deepEqual(st(), { 1: "beleg", 2: "beleg", 3: "fehlt", 4: "ohne", 5: "pruefen" });
  assert.deepEqual(calc.nkSteuerListe(s, "2025").ohneBuchung.map(b => b.key), ["h"]);
  s.objekt.umsaetze[2].belege = ["h"];
  assert.equal(st()[3], "beleg"); assert.deepEqual(calc.nkSteuerListe(s, "2025").ohneBuchung, []);
  s.objekt.umsaetze[2].belege = ["g"]; /* Jahresbeleg zusätzlich von Hand: die Abschläge bleiben abgehakt */
  assert.deepEqual([st()[1], st()[2], st()[3]], ["beleg", "beleg", "beleg"]);
  s.objekt.umsaetze[2].belege = ["x"]; /* von Hand vergebener Einzelbeleg gilt nicht zugleich für eine andere Buchung */
  assert.equal(st()[5], "fehlt");
  s.objekt.umsaetze[2].belege = ["geloescht"]; assert.equal(st()[3], "fehlt");
  assert.equal(calc.nkVorjahrUebernehmen(s).objekt.umsaetze, undefined);
  assert.deepEqual(calc.nkSteuerListe({}, "2025"), { zeilen: [], belege: [], ohneBuchung: [], jahre: ["2025"] });
});

test("US-150: Steuerjahr einer Sonstigen Ausgabe folgt ihrem Zurechnungsjahr", () => {
  const s = { objekt: { umsaetze: [{ id: 1, name: "Dach", betrag: -100, datum: "2026-01-05", jahr: "2026", pos: { art: "ausgabe", id: 9 } }] }, kosten: [], ausgaben: [{ id: 9, bez: "Dach", zurechnungsjahr: 2025 }] };
  const l = calc.nkSteuerListe(s, "2026"); assert.equal(l.zeilen[0].jahr, "2025"); assert.deepEqual(l.jahre, ["2026", "2025"]);
});

test("US-150: umbenannte Kostenart wird beim erneuten Import nicht doppelt gezählt", () => {
  const b = [us150b("Stadt", -410, "2025-02-15")], gesehen = [calc.nkUmsatzFingerprint(b[0])];
  const regeln = calc.nkRegelKostenartUmbenennen(US150_REGELN, "Grundsteuer", "Grundsteuer B");
  assert.equal(regeln[0].ziel.bez, "Grundsteuer B"); assert.equal(US150_REGELN[0].ziel.bez, "Grundsteuer");
  assert.equal(calc.nkImportPlan(b, regeln, { kostenBez: ["Grundsteuer B"], gesehen }).kosten.length, 0);
  const alt = { kostenBez: ["Grundsteuer B"], gesehen };
  assert.equal(calc.nkImportPlan(b, US150_REGELN, alt).kosten[0].wieder, true);
  assert.equal(calc.nkImportPlan(b, US150_REGELN, Object.assign({ nurNeue: true }, alt)).kosten.length, 0);
});

test("US-151: Belegwerte füllen nur leere Felder; Betrag ist die Summe der Belege", () => {
  const e = { betrag: 270, datum: "2026-01-14", lieferant: "Garten GbR" };
  assert.deepEqual(calc.nkBelegWerte("ausgabe", calc.nkAusgabeNeu("2025"), e, "2025"), { dienstleister: "Garten GbR", datum: "2026-01-14", zurechnungsjahr: "2026", betrag: 270 });
  assert.deepEqual(calc.nkBelegWerte("ausgabe", { dienstleister: "X", datum: "2025-05-01", betrag: 5, zurechnungsjahr: "2025" }, e, "2025"), {});
  assert.equal(calc.nkBelegWerte("ausgabe", { datum: "2025-05-01", vorschlag: { datum: true } }, e, "2025").datum, "2026-01-14");
  assert.deepEqual(calc.nkBelegWerte("kosten", { dienstleister: "X", betrag: 270, betragAusBeleg: true, belege: [{ betrag: 270 }] }, e, "2025"), { betrag: 540 });
  assert.deepEqual(calc.nkBelegWerte("kosten", { dienstleister: "X", betrag: 200, vorjahr: true }, e, "2025"), { betrag: 270 });
  assert.deepEqual(calc.nkBelegWerte("kosten", { dienstleister: "X", typ: "heizung" }, e, "2025"), {});
  assert.deepEqual(calc.nkBelegWerte("kosten", {}, null, "2025"), {});
});

test("US-151: Schlussrechnung nach Abschlägen liefert den Restbetrag", () => {
  const z = ["Heiztechnik Muster GmbH Rechnungsnummer: 2026-0072", "Rechnungsdatum: 14.01.2026", "Gesamtbetrag brutto 30.000,00 €", "abzgl. Abschlagsrechnung -12.000,00", "Restbetrag (fällig) 8.000,00 €"];
  assert.equal(calc.nkBelegTextErkennen(z).betrag, 8000);
  assert.equal(calc.nkBelegTextErkennen(z.slice(0, 3)).betrag, 30000);
  assert.equal(calc.nkBelegTextErkennen(z).lieferant, "Heiztechnik Muster GmbH");
});

test("US-151: unbestätigte Belegwerte einer Ausgabe erscheinen als Aufgabe", () => {
  const s = { ausgaben: [{ id: 3, bez: "Dach", vorschlag: { betrag: true } }, { id: 4, bez: "Ok", vorschlag: {} }] };
  assert.deepEqual(calc.nkAufgaben(s).map(a => [a.id, a.step]), [["v-ausgabe-3", 11]]);
});

test("US-152: überschneidende Kontoauszüge zählen nichts doppelt und verlieren nichts", () => {
  const r = [{ typ: "name", schluessel: "stadt", ziel: { art: "kosten", bez: "Steuer" } }];
  const b = (tag, extra) => Object.assign({ datum: "2025-02-" + tag, buchungstag: tag + ".02.2025", name: "Stadt", zweck: "Rate", betrag: -100 }, extra);
  const p1 = calc.nkImportPlan([b("01"), b("15")], r, {});
  assert.equal(p1.kosten[0].summe, 200);
  /* zweiter Auszug: 15.02. schon bekannt (andere Datumsschreibweise), am 15.02. eine zweite gleiche Buchung, 20.02. neu */
  const p2 = calc.nkImportPlan([b("15", { buchungstag: "15.02.25" }), b("15"), b("20")], r, { gesehen: p1.fingerprints, kostenBez: ["Steuer"] });
  assert.deepEqual([p2.kosten[0].summe, p2.bekannt], [200, 1]);
  const p3 = calc.nkImportPlan([b("01"), b("15"), b("15"), b("20")], r, { gesehen: p1.fingerprints.concat(p2.fingerprints), kostenBez: ["Steuer"] });
  assert.deepEqual([p3.kosten.length, p3.bekannt], [0, 4]);
});

test("US-154: Erstattung ändert keine Kosten, sondern wird gemeldet", () => {
  const r = [{ typ: "name", schluessel: "stadtwerke", ziel: { art: "kosten", bez: "Strom" } }, { typ: "name", schluessel: "dach", ziel: { art: "ausgabe" } }];
  const b = (tag, betrag, name) => ({ datum: "2025-03-" + tag, buchungstag: tag + ".03.2025", name: name || "Stadtwerke", zweck: "Z" + tag, betrag });
  const B = [b("01", -700), b("02", -500), b("20", 150), b("21", 80, "Dach")];
  const p = calc.nkImportPlan(B, r, { kostenBez: ["Strom"] });
  assert.deepEqual([p.kosten, p.ausgaben.length], [[{ bez: "Strom", summe: 1200, anzahl: 2 }], 0]);
  assert.deepEqual(p.erstattungen.map(e => [e.art, e.betrag, e.alt]), [["kosten", 150, false], ["ausgabe", 80, false]]);
  assert.equal(calc.nkImportPlan(B, r, { kostenBez: ["Strom"], gesehen: p.fingerprints, erstattungen: p.erstattungen }).erstattungen.length, 0);
  assert.deepEqual(calc.nkImportPlan(B, r, { kostenBez: ["Strom"], gesehen: p.fingerprints }).erstattungen.map(e => e.alt), [true, true]);
  assert.deepEqual(calc.nkImportPlan([b("20", 150)], r, {}).neueKosten, []);
});

test("US-154: Aufgabe stellt erfassten Betrag und Kontoauszug gegenüber", () => {
  const s = (betrag, extra) => ({ kosten: [{ id: 1, bez: "Strom", betrag }], objekt: Object.assign({
    umsaetze: [{ betrag: -1200, pos: { art: "kosten", id: 1 } }], erstattungen: [{ kostenId: 1, betrag: 150 }],
    aufgaben: [{ id: "e", text: "", step: 3, ziel: { art: "kosten", id: 1 }, pruef: "erstattung" }] }, extra) });
  const a = calc.nkAufgaben(s(1200))[0];
  assert.match(a.text, /Erstattung von 150,00 €.*Erfasst sind 1\.200,00 €, gezahlt abzüglich Erstattung 1\.050,00 €/);
  assert.deepEqual([a.erledigt, a.auto], [false, false]);
  assert.deepEqual([calc.nkAufgaben(s(1050))[0].erledigt, calc.nkAufgaben(s(1050))[0].auto], [true, true]);
  assert.match(calc.nkAufgaben(s(1350, { erstattungen: [{ kostenId: 1, betrag: 150, alt: true }] }))[0].text, /vermutlich dazugezählt/);
  assert.equal(calc.nkAufgaben(s(1200, { erstattungen: [] })).length, 0);
  assert.equal(calc.nkVorjahrUebernehmen(s(1200)).objekt.erstattungen, undefined);
});

test("US-155: Objektfarben bleiben stabil und wiederholen sich erst, wenn alle vergeben sind", () => {
  const f = calc.nkObjektFarben(["A", "B", "A"], {}, 3);
  assert.deepEqual(f, { A: 0, B: 1 });
  assert.deepEqual(calc.nkObjektFarben(["C", "B"], f, 3), { A: 0, B: 1, C: 0 });
  assert.deepEqual(calc.nkObjektFarben(["A", "B", "C", "D"], f, 3), { A: 0, B: 1, C: 2, D: 0 });
  assert.equal(calc.nkObjektFarben(["A"], { A: 9 }, 3).A, 0);
  assert.equal(calc.nkObjektFarben(["constructor"], {}, 3).constructor, 0);
});

test("US-155: Konto des Auszugs wird gegen alle Objekte geprüft", () => {
  const O = [{ name: "A", konten: ["DE00 0000 0000 0000 0000 01"] }, { name: "A", konten: [] }, { name: "B", konten: ["DE00000000000000000002"] }, { name: "C", konten: [""] }];
  const p = (i, n, o) => { const r = calc.nkKontoPruefung(i, n, o || O); return [r.art, r.andere]; };
  assert.deepEqual(p("DE00000000000000000001", "A"), ["bekannt", []]);
  assert.deepEqual(p("DE00000000000000000002", "A"), ["fremd", ["B"]]);
  assert.deepEqual(p("DE00000000000000000003", "A"), ["neu", []]);
  assert.deepEqual(p("DE00000000000000000003", "C"), ["erst", []]);
  assert.deepEqual(p("", "A"), ["ohne", []]);
  /* Vermieter-IBAN: erkennt eigene und fremde Objekte, löst allein aber keine Warnung „neu" aus */
  const Z = [{ name: "A", zahlIban: "DE00000000000000000001" }, { name: "B", zahlIban: "DE00000000000000000002" }];
  assert.deepEqual([p("DE00000000000000000001", "A", Z)[0], p("DE00000000000000000002", "A", Z)[0], p("DE00000000000000000003", "A", Z)[0]], ["bekannt", "fremd", "erst"]);
  assert.deepEqual(p("DE00000000000000000001", "A", O.concat({ name: "D", konten: ["DE00000000000000000001"] })), ["geteilt", ["D"]]);
});

test("US-157: Differenz zwischen zugeordnetem Beleg und Buchung", () => {
  const beleg = (h, betrag) => ({ dateiname: h + ".pdf", hash: h, betrag, belegdatum: "2025-03-01", lieferant: "Stadt" });
  const s = { objekt: { umsaetze: [1, 2, 3, 4].map(id => ({ id, datum: "2025-0" + id + "-15", name: "Firma X", betrag: -410 })) },
    kosten: [{ id: 1, bez: "Grundsteuer", betrag: 0, belege: [beleg("a", 1640), beleg("b", 400), beleg("c", ""), beleg("d", 10)] }], ausgaben: [] };
  const U = s.objekt.umsaetze, z = id => calc.nkSteuerListe(s, "2025").zeilen.find(x => x.u.id === id).abgleich;
  assert.equal(z(1), null);
  U[0].belege = ["b"]; assert.deepEqual(z(1), { belege: 1, buchungen: 1, summeBelege: 400, summeBuchungen: 410, differenz: -10 });
  U[0].belege = ["b", "d"]; assert.equal(z(1).differenz, 0);
  U[0].belege = ["b", "c"]; assert.equal(z(1).differenz, null);
  U[0].belege = ["a"]; assert.equal(z(1).differenz, 1230);
  U.forEach(u => { u.belege = ["a"]; }); assert.equal(z(3).differenz, 0); assert.equal(z(3).buchungen, 4);
  U[3].ohneBeleg = true; assert.equal(z(1).differenz, 410); assert.equal(z(4), null);
});

test("US-157: Position gegen Belegsumme; freier Beleg mit anderem Betrag als Vorschlag", () => {
  const d = p => (calc.nkPositionDifferenz(p) || {}).differenz, B = (...x) => x.map(betrag => ({ betrag }));
  assert.equal(d({ betrag: 1190, belege: B(1000) }), -190); assert.equal(d({ betrag: 1190, belege: B(1000, 190) }), 0);
  for (const p of [null, { betrag: 5 }, { betrag: 0, belege: B(5) }, { betrag: 5, belege: B("") }, { betrag: 5, vorjahr: true, belege: B(6) }, { betrag: 5, typ: "heizung", belege: B(6) }]) assert.equal(calc.nkPositionDifferenz(p), null);
  const s = { objekt: { umsaetze: [{ id: 1, name: "Hausmeister Klar", betrag: -660, datum: "2025-07-01" }, { id: 2, name: "Hausmeister Klar", betrag: -660, datum: "2025-12-19" }, { id: 3, name: "Andere Firma", betrag: -600, datum: "2025-12-19" }] },
    kosten: [{ id: 1, bez: "Hausmeister", belege: [{ hash: "h", dateiname: "h.pdf", betrag: 600, lieferant: "Hausmeister Klar", belegdatum: "2025-12-15" }] }], ausgaben: [] };
  s.objekt.umsaetze[2].ohneBeleg = true;
  const l = () => Object.fromEntries(calc.nkSteuerListe(s, "2025").zeilen.map(z => [z.u.id, z.vorschlag ? z.vorschlag.key : null]));
  assert.deepEqual(l(), { 1: null, 2: "h", 3: null });
  s.objekt.umsaetze[1].belege = ["h"]; assert.deepEqual(l(), { 1: null, 2: null, 3: null });
});

/* ---------- US-160: Ausgaben und Belege in einer Liste ---------- */
const jg160 = (jahr, mehr, objekt) => Object.assign({ objekt: Object.assign({ id: 1, name: "Haus A", addr: "Weg 1", von: jahr + "-01-01", bis: jahr + "-12-31" }, objekt), kosten: [], ausgaben: [] }, mehr);
const u160 = (id, datum, betrag, mehr) => Object.assign({ id, datum, betrag: -betrag, name: "Firma " + id, zweck: "Z" + id, iban: "", jahr: datum.slice(0, 4) }, mehr);
const l160 = (ds, opt) => calc.nkAusgabenListe(ds.map((d, j) => ({ j, jahr: calc.nkObjektJahr(d), d })), opt);
test("US-160: Jahre mit abweichendem Beginn", () => {
  assert.equal(calc.nkJahrVon("2026-03-31", 4), 2025); assert.equal(calc.nkJahrVon("2026-04-01", 4), 2026); assert.equal(calc.nkJahrVon("", 1), null);
  assert.equal(calc.nkJahrName(2025, 1), "2025"); assert.equal(calc.nkJahrName(1999, 4), "1999/00");
  assert.deepEqual(calc.nkJahrZeitraum(2025, 4), { von: "2025-04-01", bis: "2026-03-31", folgeVon: "2026-04-01", folgeBis: "2026-04-30" });
  assert.deepEqual(calc.nkJahrZeitraum(2025, 1), { von: "2025-01-01", bis: "2025-12-31", folgeVon: "2026-01-01", folgeBis: "2026-01-31" });
  assert.equal(calc.nkJahrZeitraum(2027, 3).bis, "2028-02-29");
});
test("US-160: Jahrgänge desselben Objekts, fremde mit gleicher ID nicht", () => {
  const O = [jg160(2026), jg160(2025), jg160(2025, {}, { name: "Haus B", addr: "Allee 9" }), jg160(2024, {}, { id: 7 }), jg160(2023, {}, { name: "umbenannt" }), jg160(2025, {}, { id: 8 }), null];
  assert.deepEqual(calc.nkJahrgaengeDesObjekts(O, 1).map(x => x.j), [4, 3, 1, 0]);
  assert.deepEqual(calc.nkJahrgaengeDesObjekts(O, 5).filter(x => x.jahr === "2025").map(x => x.j), [5]);
  assert.deepEqual(calc.nkJahrgaengeDesObjekts([], 0), []);
});
test("US-160: jede Ausgabe steht einmal, auch bar, Heizung und Jahrgangs-Doppel", () => {
  const gleich = { name: "Stadt", zweck: "Grundsteuer", iban: "DE1" };
  const a = jg160(2025, { kosten: [{ id: 5, bez: "Grundsteuer", betrag: 100 }, { id: 6, bez: "Heizung", typ: "heizung", betrag: 900 }, { id: 7, bez: "Leer", betrag: 0 }, { id: 8, bez: "Vorbelegt", betrag: 70, vorjahr: true }],
    ausgaben: [{ id: 9, bez: "Farbe", betrag: 48.9, datum: "2025-05-07", zurechnungsjahr: "2025", belege: [{ dateiname: "f.pdf", hash: "f" }] }, { id: 10, bez: "Dach", betrag: 500, datum: "2025-06-01", zurechnungsjahr: "2025" }] },
    { umsaetze: [u160(1, "2025-02-01", 100, Object.assign({ pos: { art: "kosten", id: 5 } }, gleich)), u160(2, "2025-06-01", 500, { pos: { art: "ausgabe", id: 10 } }), u160(3, "2026-01-10", 30, { nurListe: true, pos: { art: "kosten", id: 5 }, name: "Stadt", zweck: "Januar" })] });
  const b = jg160(2026, { kosten: [{ id: 5, bez: "Grundsteuer", betrag: 30 }] }, { umsaetze: [u160(1, "2026-01-10", 30, { pos: { art: "kosten", id: 5 }, name: "Stadt", zweck: "Januar" }), u160(2, "2026-01-10", 30, { pos: { art: "kosten", id: 5 }, name: "Stadt", zweck: "Januar" })] });
  const l = l160([a, b]);
  assert.deepEqual(l.zeilen.map(z => z.key).sort(), ["ausgabe:0:9", "kosten:0:6", "umsatz:0:1", "umsatz:0:2", "umsatz:1:1", "umsatz:1:2"]);
  const s = calc.nkAusgabenAuswahl(l, { art: "steuer", jahr: 2025 });
  assert.deepEqual(s.summen, { gesamt: 648.9, beleg: 48.9, pruefen: 0, fehlt: 600, ohne: 0 });
  /* Heizung steckt vermutlich in einer Buchung: erst nach Bestätigung zählen; ohne Kontoauszug sofort */
  assert.deepEqual(s.ungezaehlt.map(z => z.key), ["kosten:0:6"]); a.kosten[1].extraGezahlt = true;
  assert.equal(calc.nkAusgabenAuswahl(l160([a, b]), { art: "steuer", jahr: 2025 }).summen.gesamt, 1548.9); delete a.kosten[1].extraGezahlt;
  assert.equal(calc.nkAusgabenAuswahl(l160([jg160(2025, { kosten: a.kosten })]), { art: "alles" }).summen.gesamt, 1000);
  assert.equal(calc.nkAusgabenAuswahl(l, { art: "alles" }).summen.gesamt, 708.9);
  assert.deepEqual(s.folge.map(z => z.key), ["umsatz:1:1", "umsatz:1:2"]); assert.equal(s.folgeSumme, 60);
  /* 2026 sind 60 gezahlt, 30 erfasst; 2025 passt, weil die Januarzahlung dort nur in der Liste steht */
  assert.deepEqual(l.kostenAbgleich.map(x => [x.jahr, x.erfasst, x.gezahlt]), [["2026", 30, 60]]);
});
test("US-160: Steuerjahr nach Zahlung mit Versatz, Abrechnung nach Leistung", () => {
  const d = jg160(2025, { ausgaben: [{ id: 4, bez: "Rechnung", betrag: 80, datum: "2026-01-05", zurechnungsjahr: "2025" }] }, { umsaetze: [u160(1, "2026-01-08", 185, { leistung: "2025-12-31" }), u160(2, "2026-01-02", 12.5, { jahr: "2025" }), u160(3, "2026-02-01", 5)] });
  const w = (opt, art) => l160([d], opt).zeilen.reduce((o, z) => Object.assign(o, { [z.key]: z[art] }), {});
  assert.deepEqual(w({}, "steuer"), { "umsatz:0:1": 2026, "umsatz:0:2": 2025, "umsatz:0:3": 2026, "ausgabe:0:4": 2025 });
  assert.deepEqual(w({}, "abr"), { "umsatz:0:1": 2025, "umsatz:0:2": 2026, "umsatz:0:3": 2026, "ausgabe:0:4": 2026 });
  assert.deepEqual(w({ steuerEnde: 3 }, "steuer"), { "umsatz:0:1": 2025, "umsatz:0:2": 2024, "umsatz:0:3": 2025, "ausgabe:0:4": 2024 });
  assert.deepEqual(calc.nkAusgabenAuswahl(l160([d]), { art: "steuer", jahr: 2025 }).folge.map(z => z.key), ["umsatz:0:1"]);
});
test("US-160: Beleg aus dem anderen Jahrgang, Differenz und nur offene", () => {
  const a = jg160(2025, { ausgaben: [{ id: 1, bez: "Wartung", betrag: 185, dienstleister: "Heizbau GmbH", datum: "2025-12-20", zurechnungsjahr: "2025", belege: [{ dateiname: "w.pdf", hash: "w", betrag: 185, lieferant: "Heizbau GmbH", belegdatum: "2025-12-20" }] }] });
  const b = jg160(2026, { kosten: [{ id: 2, bez: "Garten", betrag: 100, belege: [{ dateiname: "g.pdf", hash: "g", betrag: 90, lieferant: "Grün" }] }] }, { umsaetze: [u160(1, "2026-01-08", 185, { name: "Heizbau GmbH" }), u160(2, "2026-03-01", 100, { name: "Grün", belege: ["g"], pos: { art: "kosten", id: 2 } }), u160(3, "2026-04-01", 9, { ohneBeleg: true })] });
  const l = l160([a, b]), z = k => l.zeilen.find(x => x.key === k);
  assert.equal(l.zeilen.length, 3); assert.equal(z("umsatz:1:1").status, "beleg"); assert.equal(z("umsatz:1:1").belege[0].j, 0); assert.deepEqual(z("umsatz:1:1").pos, { art: "ausgabe", j: 0, id: 1 });
  assert.equal(z("umsatz:1:2").status, "pruefen"); assert.equal(z("umsatz:1:2").differenzOffen, true); assert.equal(z("umsatz:1:3").status, "ohne");
  assert.deepEqual(calc.nkAusgabenAuswahl(l, { art: "alles", nurOffen: true }).zeilen.map(x => x.key), ["umsatz:1:2"]);
});
test("US-160: nurListe bei der Übernahme setzen und lösen", () => {
  const r = [{ schluessel: "firma", typ: "name", ziel: { art: "kosten", bez: "Garten" } }], b = [{ datum: "2026-01-10", betrag: -30, name: "Firma", zweck: "x" }], K = [{ id: 1, bez: "Garten" }];
  const e = calc.nkUmsaetzeErgaenzen([], b, r, K, [], () => true).liste; assert.equal(e[0].nurListe, true);
  assert.equal(calc.nkUmsaetzeErgaenzen(e, b, r, K, []).liste[0].nurListe, true);
  assert.equal("nurListe" in calc.nkUmsaetzeErgaenzen(e, b, r, K, [], () => false).liste[0], false);
});

/* ---------- US-165: Mieter beim Jahreswechsel ---------- */
const jw165 = (mv, objekt) => calc.nkVorjahrUebernehmen({ objekt: Object.assign({ von: "2026-01-01", bis: "2026-12-31" }, objekt), kosten: [], einheiten: [{ id: 1, name: "EG", mv }] }).einheiten[0].mv;
test("US-165: Auszug zum Periodenende wird nicht übernommen, Einzug im Folgejahr behält sein Datum", () => {
  const mv = jw165([{ mieter: "Alt", von: "2026-01-01", bis: "2026-12-31", laeuft: false, vmonat: 100 }, { mieter: "Neu", von: "2027-01-15", bis: "2026-12-31", laeuft: true, vmonat: 100 }]);
  assert.deepEqual(mv.map(m => [m.mieter, m.von, m.bis, m.vmonate, m.voraus]), [["Neu", "2027-01-15", "2027-12-31", 12, 1200]]);
  assert.deepEqual(jw165([{ mieter: "N", von: "2027-03-01", laeuft: true, vmonat: 50 }]).map(m => [m.von, m.vmonate, m.voraus]), [["2027-03-01", 10, 500]]);
  /* „läuft" gewinnt gegen ein stehengebliebenes Datum; ohne Angabe (alte Datei) weiter wie bisher */
  assert.equal(jw165([{ mieter: "L", von: "2020-01-01", bis: "2026-12-31", laeuft: true }])[0].von, "2027-01-01");
  assert.equal(jw165([{ mieter: "O", von: "2026-01-01", bis: "2026-12-31" }]).length, 1);
});
test("US-165: festes Ende im Folgejahr bleibt, abweichender Zeitraum", () => {
  assert.deepEqual(jw165([{ mieter: "K", von: "2026-01-01", bis: "2027-03-31", laeuft: false, vmonat: 10 }]).map(m => [m.von, m.bis, m.vmonate, m.voraus]), [["2027-01-01", "2027-03-31", 3, 30]]);
  const o = { von: "2025-05-01", bis: "2026-04-30" };
  assert.deepEqual(jw165([{ mieter: "A", von: "2025-05-01", bis: "2026-04-30", laeuft: false }, { mieter: "B", von: "2026-06-01", laeuft: true, vmonat: 10 }], o).map(m => [m.mieter, m.von, m.bis, m.vmonate]), [["B", "2026-06-01", "2027-04-30", 11]]);
});
test("US-165: nkEndeUnklar nennt nur ein Ende genau am Periodenende ohne „läuft“", () => {
  const s = { objekt: { bis: "2026-12-31" }, einheiten: [{ name: "EG", mv: [{ mieter: "A", bis: "2026-12-31" }, { mieter: "B", bis: "2026-12-31", laeuft: true }, { mieter: "C", bis: "2026-06-30" }] }, { name: "OG" }] };
  assert.deepEqual(calc.nkEndeUnklar(s), [{ ei: 0, mi: 0, einheit: "EG", mieter: "A" }]); assert.deepEqual(calc.nkEndeUnklar({}), []);
});
test("US-165: Vorjahres-Mietverhältnis zuerst über den Namen, dann über die Position", () => {
  const v = { einheiten: [{ name: "EG", mv: [{ mieter: "Alt" }, { mieter: "Neu" }] }] };
  assert.equal(calc.nkVorjahrMv(v, "EG", 0, "Neu").mieter, "Neu"); assert.equal(calc.nkVorjahrMv(v, "EG", 0, "Anders").mieter, "Alt"); assert.equal(calc.nkVorjahrMv(v, "EG", 1).mieter, "Neu");
});

/* ---------- US-166: Monate der Vorauszahlung ---------- */
const O161 = { von: "2026-01-01", bis: "2026-12-31" };
test("US-166: Vorauszahlung zählt nur die Monate im Zeitraum, Abweichungen werden gemeldet", () => {
  assert.equal(calc.nkMvMonate({ von: "2026-10-01", laeuft: true }, O161), 3);
  assert.equal(calc.nkMvMonate({ von: "2020-01-01", bis: "2026-09-30" }, O161), 9);
  assert.equal(calc.nkMvMonate({ von: "2027-01-15", laeuft: true }, O161), 0);
  assert.equal(calc.nkMvMonate({ von: "", laeuft: true }, O161), null);
  const E = [{ name: "EG", mv: [{ mieter: "A", von: "2026-10-01", laeuft: true, vmonat: 100, vmonate: 12 }, { mieter: "B", von: "2020-01-01", bis: "2026-09-30", vmonat: 100, vmonate: 9 }] }];
  assert.deepEqual(calc.nkVorausAbweichungen(E, O161), [{ ei: 0, mi: 0, einheit: "EG", mieter: "A", ist: 12, soll: 3 }]);
  assert.ok(calc.nkPlausibilitaet({ objekt: O161, einheiten: E }).punkte.some(p => p.level === "warn" && /12 statt 3 Monaten/.test(p.text)));
});
test("US-161: nkMvImZeitraum schließt nur eindeutig außerhalb liegende aus", () => {
  assert.equal(calc.nkMvImZeitraum({ von: "2027-01-15", laeuft: true }, O161), false);
  assert.equal(calc.nkMvImZeitraum({ von: "2020-01-01", bis: "2025-12-31" }, O161), false);
  assert.equal(calc.nkMvImZeitraum({ von: "2020-01-01", bis: "2025-12-31", laeuft: true }, O161), true);
  assert.equal(calc.nkMvImZeitraum({ von: "", bis: "" }, O161), true);
});
/* ---------- US-161: Mieterwechsel ---------- */
const e161 = () => ({ id: 1, name: "EG", mv: [{ id: 5, mieter: "Alt", von: "2020-01-01", laeuft: true, bis: "2026-12-31" }] });
test("US-161: Checkliste aus Vorlage, Fälligkeit folgt dem Datum, eigener Termin bleibt", () => {
  const e = e161(); e.wechsel = calc.nkWechselNeu({ aus: "2026-12-31", ein: "2027-01-15", altId: 5 });
  assert.deepEqual(Object.values(e.wechsel.L).map(l => l.length), [8, 9, 7]);
  const f = x => calc.nkWechselPunkte(e, O161, true).find(o => o.p.x === x).faellig;
  assert.equal(f("Wohnungsgeberbestätigung ausstellen"), "2027-01-29");
  e.wechsel.L.vor[0].d = "2026-11-11"; e.wechsel.ein = "2027-02-01";
  assert.equal(f("Wohnungsgeberbestätigung ausstellen"), "2027-02-15"); assert.equal(f("Datenschutzhinweise an Interessenten geben"), "2026-11-11");
  e.wechsel.L.vor[0].s = "2026-11-10"; assert.ok(!calc.nkWechselPunkte(e, O161).some(o => o.p.s));
  e.wechsel.leer = true; assert.ok(!calc.nkWechselPunkte(e, O161, true).some(o => o.k === "auszug"));
});
test("US-161: beschädigte Checkliste wird erkannt, gültige bleibt gleich", () => {
  const w = calc.nkWechselNeu({}); assert.deepEqual(calc.nkWechselListen(w.L), w.L);
  assert.equal(calc.nkWechselListen({ auszug: [] }), null); assert.equal(calc.nkWechselListen("x"), null);
  assert.deepEqual(calc.nkWechselListen({ auszug: [null, { x: "A", id: "1<b>", s: "<img>", n: "x", b: "z" }], vor: [], ein: [] }).auszug, [{ x: "A", b: "", n: 0, h: "", a: "", id: 0, s: "" }]);
});
test("US-161: bisheriger Mieter und Prüfung von Datum und Überschneidung", () => {
  const e = e161(), alt = calc.nkWechselAlt(e, O161); assert.equal(alt.id, 5);
  const F = a => calc.nkWechselFehler(e, O161, Object.assign({ aus: "2026-09-30", ein: "2026-10-01", name: "Neu", alt }, a));
  assert.equal(F({}), ""); assert.match(F({ name: " " }), /Namen/); assert.match(F({ ein: "" }), /Einzugsdatum/); assert.match(F({ aus: "" }), /wann Alt auszieht/);
  assert.match(F({ ein: "2026-09-30" }), /nach dem Auszug/); assert.match(F({ aus: "2019-12-31" }), /Vertragsbeginn/) ;
  const leer = { mv: [{ id: 1, mieter: "V", von: "2020-01-01", bis: "2026-06-30" }] };
  assert.equal(calc.nkWechselAlt(leer, O161), null);
  assert.match(calc.nkWechselFehler(leer, O161, { ein: "2026-06-30", name: "N" }), /noch an V vermietet/);
  assert.equal(calc.nkWechselFehler(leer, O161, { ein: "2026-07-01", name: "N" }), "");
});
test("US-161: früheren Mieter nachtragen", () => {
  const e = { mv: [{ mieter: "J", von: "2026-10-01", laeuft: true }] };
  assert.equal(calc.nkFrueherFehler(e, O161, { name: "F", von: "2026-01-01", bis: "2026-09-30" }), "");
  assert.match(calc.nkFrueherFehler(e, O161, { name: "F", von: "2026-01-01", bis: "2026-10-01" }), /schon an J/);
  const belegt = { mv: [{ id: 7, mieter: "Alt", von: "2021-01-01", bis: "2022-01-01" }, { id: 8, mieter: "", von: "2022-02-01", laeuft: true }] };
  assert.equal(calc.nkFrueherFehler(belegt, O161, { name: "Alt", von: "2021-01-01", bis: "2022-01-01" }), "In diesem Zeitraum ist die Wohnung schon an Alt vermietet (von 01.01.2021 bis 01.01.2022).");
  assert.match(calc.nkFrueherFehler(belegt, O161, { name: "X", von: "2022-01-15", bis: "2022-03-01" }), /ohne Namen vermietet \(von 01\.02\.2022 bis heute\)/);
  assert.equal(calc.nkFrueherBelegt(belegt, O161, { von: "2021-06-01", bis: "2021-07-01" }).id, 7);
  assert.equal(calc.nkFrueherBelegt(belegt, O161, { von: "2020-01-01", bis: "2020-12-31" }), undefined);
  assert.match(calc.nkFrueherFehler(e, O161, { name: "F", von: "2026-02-01", bis: "2026-01-01" }), /vor dem Beginn/);
});
test("US-161: nach dem Anlegen gelten die Daten der Mietverhältnisse, auch nach dem Jahreswechsel", () => {
  const e = { id: 1, name: "EG", mv: [{ id: 5, mieter: "Alt", von: "2020-01-01", bis: "2026-11-30", laeuft: false }, { id: 9, mieter: "Neu", von: "2026-12-15", laeuft: true, vmonat: 10 }] };
  e.wechsel = Object.assign(calc.nkWechselNeu({ aus: "2026-10-31", ein: "2026-12-15", altId: 5 }), { neuId: 9 });
  let d = calc.nkWechselDaten(e, O161); assert.deepEqual([d.aus, d.ein, d.fertig], ["2026-11-30", "2026-12-15", true]);
  e.wechsel.aus = "2026-11-30";
  const n = calc.nkVorjahrUebernehmen({ objekt: O161, einheiten: [e] }); d = calc.nkWechselDaten(n.einheiten[0], n.objekt);
  assert.equal(n.einheiten[0].mv.length, 1); assert.deepEqual([d.aus, d.ein, d.fertig], ["2026-11-30", "2026-12-15", true]);
});
test("US-162: Schild passt in Breite und Höhe, Aufteilung auf A4, Grenzen", () => {
  const s = calc.nkSchildMass([5, 3], 70, 25, 40);
  assert.ok(s.g * 5 <= 67 && s.grund[0] - s.g * 0.93 >= 1.5 && s.grund[1] + s.g * 0.22 <= 23.5);
  assert.deepEqual([s.sp, s.ze, s.blaetter], [2, 11, 2]);
  assert.deepEqual(calc.nkSchildMass([5], 191, 25, 1), { ok: false, zuGross: true });
  assert.equal(calc.nkSchildMass([], 70, 25, 1).ok, false); assert.equal(calc.nkSchildMass([5], 70, 25, 201).ok, false); assert.equal(calc.nkSchildMass([5], 0, 25, 1).ok, false);
});

/* ---------- US-163: Übergabeprotokoll ---------- */
test("US-163: Protokoll liefert Standard und eine stabile, geprüfte Form", () => {
  const P = calc.nkProtokoll(null); assert.equal(P.raeume.length, 7); assert.deepEqual(calc.nkProtokoll(P), P); assert.deepEqual(calc.nkProtokoll(JSON.parse(JSON.stringify(P))), P);
  const ids = P.raeume.flatMap(r => [r.id, ...r.t.map(t => t.id)]).concat(P.zae.map(z => z.id), P.sch.map(s => s.id)); assert.equal(new Set(ids).size, ids.length); assert.equal(P.nr, Math.max(...ids));
  const B = calc.nkProtokoll({ raeume: [null, { id: "1);alert(1", n: { x: 1 }, t: "x" }], ueb: { "x'": {}, 7: { ein: { st: { 3: 5, "a'": 1 }, tag: "<i>", zeit: "<b>", pk: { 4: { o: 1, w: "Hacker" } } } } } });
  assert.deepEqual(B.raeume, [{ id: 0, n: "", t: [] }]); assert.deepEqual(Object.keys(B.ueb), ["7"]); assert.deepEqual(B.ueb[7].ein, { tag: "", zeit: "", sonst: "", adr: "", st: { 3: "5" }, sch: {}, pk: { 4: { o: true, m: "", w: "", b: "" } } });
});
test("US-163: Zählerstände und Schlüssel vergleichen", () => {
  assert.equal(calc.nkZaehlerstand("25.110"), 25110); assert.equal(calc.nkZaehlerstand("412,5"), 412.5); assert.equal(calc.nkZaehlerstand("412.5"), 412.5); assert.equal(calc.nkZaehlerstand("00123"), 123); assert.equal(calc.nkZaehlerstand("abc"), null); assert.equal(calc.nkZaehlerstand(""), null);
  assert.equal(calc.nkZaehlerVergleich("24.310", "25.110", "Einzug").text, "Verbrauch seit Einzug: 800"); assert.ok(calc.nkZaehlerVergleich("500", "499", "Einzug").warn); assert.ok(calc.nkZaehlerVergleich("", "12a", "Einzug").warn);
  assert.equal(calc.nkZaehlerVergleich("", "5", "Einzug").text, ""); assert.equal(calc.nkZaehlerVergleich("7", "", "Auszug").text, "Auszug: 7"); assert.equal(calc.nkZaehlerVergleich("0", "0", "Einzug").text, "Verbrauch seit Einzug: 0");
  assert.equal(calc.nkSchluesselVergleich("3", "2").text, "1 fehlt (übergeben: 3)"); assert.equal(calc.nkSchluesselVergleich("3", "0").text, "3 fehlen (übergeben: 3)"); assert.equal(calc.nkSchluesselVergleich("3", "3").text, "vollständig"); assert.equal(calc.nkSchluesselVergleich("", "3").text, "");
});
test("US-163: Übergabewerte überstehen den Jahreswechsel, auch wenn der Mieter wegfällt", () => {
  const P = calc.nkProtokoll(null); P.ueb[5] = { name: "Alt", ein: {}, aus: { st: { 1: "500" } } };
  const n = calc.nkVorjahrUebernehmen({ objekt: { von: "2026-01-01", bis: "2026-12-31" }, einheiten: [{ id: 1, name: "EG", mv: [{ id: 5, mieter: "Alt", von: "2020-01-01", bis: "2026-12-31", laeuft: false }], protokoll: P }], kosten: [] });
  assert.equal(n.einheiten[0].mv.length, 0); assert.equal(calc.nkProtokoll(n.einheiten[0].protokoll).ueb[5].aus.st[1], "500");
});

/* ---------- US-164/US-168: E-Mails an Interessenten ---------- */
test("US-168: Standardtexte sind neutral und nennen den Anhang nur, wenn es einen gibt", () => {
  const T = calc.nkInteressentText; ["besichtigung", "mietwunsch", "entscheidung", "absage"].forEach(p => { assert.match(T(p), /\{Wohnung\}[^]*\{Name\}$/); assert.doesNotMatch(T(p), /Anhang|angehängt|undefined/); assert.match(T(p, 1), /Anhang|angehängte Dokument /); assert.match(T(p, 2), /Anhang|angehängten Dokumente/); assert.doesNotMatch(T(p, 1), /DSGVO|Einkommen|SCHUFA/); }); assert.equal(T("x"), "");
});
test("US-168: eigener Text bleibt für andere Wohnungen gültig", () => {
  const F = calc.nkVorlageFuellen, B = calc.nkVorlageBilden, a = { wohnung: "EG", adresse: "Weg 1 (Hof)", vermieter: "Vera $& V" }, b = { wohnung: "OG", adresse: "Ring 2", vermieter: "W" };
  const v = B("Die EG, Weg 1 (Hof) ist schön. EG und Weg 1 (Hof), nicht EGAL.\nVera $& V", a); assert.equal(v, "Die {Wohnung} ist schön. {Einheit} und {Adresse}, nicht EGAL.\n{Name}");
  assert.equal(F(v, b), "Die OG, Ring 2 ist schön. OG und Ring 2, nicht EGAL.\nW"); assert.equal(B(F(v, a), a), v); assert.match(F("{Wohnung} {Name} {x}", {}), /^\[Wohnung\] \[Ihr Name\] \{x\}$/); assert.equal(B(F("{Wohnung} {Name}", {}), {}), "{Wohnung} {Name}");
  assert.equal(B("Zimmer 1", { wohnung: "1" }), "Zimmer 1"); assert.equal(B("Hallo", {}), "Hallo");
});
test("US-168: nur ungefährliche Dateitypen als Formular", () => {
  const P = calc.nkFormularPruefen; assert.equal(P("a.PDF", 5).typ, "application/pdf"); assert.ok(P("a.docx", 5).typ); ["a.html", "a.svg", "a.pdf.exe", "pdf", ""].forEach(n => assert.ok(P(n, 5).fehler)); assert.ok(P("a.pdf", 0).fehler); assert.ok(P("a.pdf", 11 * 1024 * 1024).fehler);
});

/* ===== US-171: Buchungsnachweis ===== */
const b171 = (betrag, datum, zweck, name = "Versicherung AG") => ({ betrag, datum, zweck, name, iban: "" });
const regel171 = (b, ziel) => calc.nkRegelUpsert([], b, ziel);
test("US-171: Beträge mit Punkt, Komma und nachgestelltem Minus", () => {
  [["1234.56", 1234.56], ["12.345", 12345], ["0.125", 0.125], ["1.234.567", 1234567], ["1,234.56", 1234.56], ["1.234,56 €", 1234.56], ["600,00-", -600], ["\u2212600,00", -600], ["-1200.50", -1200.5], ["1 234,50", 1234.5], ["", 0], ["abc", 0]]
    .forEach(([t, soll]) => assert.equal(calc.nkParseBetrag(t), soll, t));
});
test("US-171: Mietmonat rund um den Jahreswechsel", () => {
  assert.equal(calc.nkMonatAusZweck("Miete Januar", "2025-12-30"), "2026-01");
  assert.equal(calc.nkMonatAusZweck("Miete Dezember", "2025-01-02"), "2024-12");
  assert.equal(calc.nkMonatAusZweck("Miete Januar 2025", "2025-12-30"), "2025-01");
  assert.equal(calc.nkMonatAusZweck("Miete Juni", "2025-05-30"), "2025-06");
});
test("US-171: CSV-Zellen mit und ohne Anführungszeichen", () => {
  assert.deepEqual(calc.nkCsvZellen('"a;b";c;"d ""e"""'), ["a;b", "c", 'd "e"']);
  assert.deepEqual(calc.nkCsvZellen('Zoll 5";x;'), ['Zoll 5"', "x", ""]);
});
test("US-171: Nachweis, Summe und Herkunft eines Betrags", () => {
  const k = { id: 1, bez: "V", betrag: 1500 }, o = { gebucht: [{ fp: "x", art: "kosten", id: 1, betrag: 1200 }, { fp: "y", art: "kosten", id: 1, betrag: 9, ohneBetrag: true }] };
  assert.equal(calc.nkGebuchtSumme(o.gebucht, "kosten", 1), 1200);
  const h = calc.nkBetragHerkunft(k, o, [k]);
  assert.deepEqual([h.quelle, h.bank, h.rest, h.zahlungen.length], ["bank", 1200, 300, 2]);
  const alt = calc.nkGebucht({ umsaetze: [{ betrag: -50, datum: "2025-01-02", pos: { art: "kosten", id: 1 } }, { betrag: -60, nurListe: true, pos: { art: "kosten", id: 1 } }] }, [k]);
  assert.deepEqual(alt.map(e => e.betrag), [50]);
});
test("US-171: Umbuchung erkennen, Umbenennung nicht damit verwechseln", () => {
  const b = b171(-1200, "2025-03-15", "Beitrag"), fp = calc.nkUmsatzFingerprint(b), geb = [{ fp, art: "kosten", id: 1, bez: "Alt", betrag: 1200 }];
  const u = calc.nkUmbuchungen([b], regel171(b, { art: "kosten", bez: "Neu" }), [fp], geb, [{ id: 1, bez: "Alt" }]);
  assert.equal(u.liste.length, 1);
  const n = calc.nkUmbuchungen([b], regel171(b, { art: "kosten", bez: "Alt" }), [fp], geb, [{ id: 1, bez: "Anders" }]);
  assert.deepEqual([n.liste.length, n.umbenannt], [0, [["Alt", "Anders"]]]);
});
test("US-171: geänderter Buchungstext nur, wenn die bekannte Buchung im Auszug fehlt", () => {
  const a = b171(-1200, "2025-03-15", "Beitrag Haus"), c = b171(-1200, "2025-03-15", "Beitrag Haus Ref 1"), g = [calc.nkUmsatzFingerprint(a)];
  assert.equal(calc.nkAehnlicheBuchungen([c], g).length, 1);
  assert.equal(calc.nkAehnlicheBuchungen([a, c], g).length, 0);
  assert.equal(calc.nkAehnlicheBuchungen([Object.assign({}, c, { betrag: -1201 })], g).length, 0);
});
test("US-171: Ausgaben- und Belegzwilling", () => {
  const a = [{ id: 3, dienstleister: "Dachdecker Muster", betrag: 800, datum: "2025-05-10", belege: [{ betrag: 800, belegdatum: "2025-05-10", lieferant: "Dachdecker Muster", dateiname: "a.pdf" }] }];
  assert.equal(calc.nkAusgabeZwilling(a, { betrag: 800, name: "Dachdecker Muster", datum: "2025-05-12" }).id, 3);
  assert.equal(calc.nkAusgabeZwilling(a, { betrag: 800, name: "Dachdecker Muster", datum: "2025-11-12" }), null);
  assert.equal(calc.nkAusgabeZwilling(a, { betrag: 800, name: "Maler Beispiel", datum: "2025-05-12" }), null);
  assert.equal(calc.nkBelegZwilling([], a, { betrag: 800, datum: "2025-05-10" }).dateiname, "a.pdf");
  assert.equal(calc.nkBelegZwilling([], a, { betrag: 800, datum: "2025-05-10", lieferant: "Maler Beispiel" }), null);
});
test("US-171: Auszahlung an Mieter mindert die Miete nicht, Rücklastschrift schon", () => {
  const m = b171(500, "2025-03-03", "Miete März", "Mieter Eins"), r = regel171(m, { art: "mieter", einheitId: 1, mvId: 2 });
  const plan = l => calc.nkImportPlan(l, r, {});
  const kaution = plan([m, b171(-1500, "2025-03-20", "Kaution zurück", "Mieter Eins")]);
  assert.deepEqual([kaution.zahlungen.length, kaution.anMieter.length], [1, 1]);
  assert.deepEqual(plan([m, b171(-500, "2025-03-06", "Rücklastschrift Miete März", "Mieter Eins")]).zahlungen.map(z => z.betrag), [500, -500]);
});

/* ===== US-172: einziger Schreibweg für Kostenbeträge ===== */
test("US-172: Betrag setzen pflegt alle Merker je Quelle", () => {
  const voll = () => ({ betrag: 1, vorjahr: true, betragAusBeleg: true, sockel: 5, doppeltOk: true, techem: "x", vorschlag: { betrag: true, einheit: true } });
  assert.deepEqual(calc.nkBetragSetzen(voll(), 10, "hand"), { betrag: 10, vorjahr: false, techem: "x", vorschlag: { einheit: true } });
  assert.deepEqual(calc.nkBetragSetzen(voll(), 10, "techem"), { betrag: 10, vorjahr: false, techem: "x", vorschlag: { betrag: true, einheit: true } });
  assert.deepEqual(calc.nkBetragSetzen({ betrag: 1, sockel: 5 }, 10, "zahlung"), { betrag: 10, sockel: 5 });
  assert.deepEqual(calc.nkBetragSetzen({ betrag: 1, sockel: 5, doppeltOk: true, betragAusBeleg: true, vorschlag: { betrag: true } }, 10, "zahlung", { sockel: null, pruefen: false }), { betrag: 10 });
  assert.deepEqual(calc.nkBetragSetzen({ betrag: 1 }, 10, "beleg", { pruefen: true }), { betrag: 10, betragAusBeleg: true, vorschlag: { betrag: true } });
  assert.throws(() => calc.nkBetragSetzen({}, 10), /Quelle/);
});
test("US-172: Belegwerte und Bestätigen", () => {
  assert.deepEqual(calc.nkBelegWerteAnwenden({ betrag: 0 }, { betrag: 7, dienstleister: "D" }), { betrag: 7, betragAusBeleg: true, dienstleister: "D", vorschlag: { betrag: true, dienstleister: true } });
  assert.deepEqual(calc.nkBelegWerteAnwenden({ betrag: 0 }, { betrag: 7 }, true), { betrag: 7, betragAusBeleg: true });
  assert.deepEqual(calc.nkBetragBestaetigen({ betrag: 7, vorjahr: true, vorschlag: { betrag: true } }), { betrag: 7, vorjahr: false, vorschlag: { betrag: true } });
  assert.deepEqual(calc.nkBetragBestaetigen({ betrag: 7, vorschlag: { betrag: true } }), { betrag: 7 });
});
test("US-172: niemand schreibt Kostenbeträge am gemeinsamen Schreibweg vorbei", () => {
  const fs = require("node:fs"), path = require("node:path"), verstoesse = [];
  const verboten = [/setKostenFeld\([^;]*?['"](betrag|vorjahr|betragAusBeleg|sockel|doppeltOk)['"]/, /setKostenVorschlagFeld\([^;]*?['"]betrag['"]/,
    /\b(k|x|z|p|pos|kosten\[[^\]]+\]|kosten\(\w+\))\.betrag\s*[-+]?=[^=]/, /\.(betragAusBeleg|sockel)\s*=[^=]/, /delete [\w.]+\.(betragAusBeleg|sockel|doppeltOk)/, /\bk\.vorjahr\s*=[^=]/,
    /setKostenBetrag\((?![^;]*'(hand|zahlung|beleg|techem)')(?!idx,val,quelle)/];
  fs.readdirSync(__dirname).filter(f => f.endsWith(".js") && f !== "calc.js" && !f.includes(".test.")).forEach(f =>
    fs.readFileSync(path.join(__dirname, f), "utf8").split("\n").forEach((zeile, i) => { if (verboten.some(r => r.test(zeile))) verstoesse.push(f + ":" + (i + 1) + " " + zeile.trim().slice(0, 120)); }));
  assert.deepEqual(verstoesse, []);
});

test("US-172: Beleg eintragen – neue Position, Summe, Buchung verknüpft", () => {
  const d = { objekt: { umsaetze: [{ id: 4, betrag: -70, ohneBeleg: true }] }, kosten: [{ id: 1, bez: "V", betrag: 0 }] };
  assert.equal(calc.nkBelegEintragen(d, { art: "kosten", posId: 1, werte: { betrag: 70 }, beleg: { betrag: 70 }, umsatzId: 4, key: "h", posSetzen: true }), 1);
  calc.nkBelegEintragen(d, { art: "kosten", posId: 1, werte: {}, beleg: {}, umsatzId: 4, key: "h" });
  assert.deepEqual([d.kosten[0].betrag, d.kosten[0].belege.length, d.kosten[0].verfuegbar], [70, 2, "vorhanden"]);
  assert.deepEqual(d.objekt.umsaetze[0], { id: 4, betrag: -70, pos: { art: "kosten", id: 1 }, belege: ["h"] });
  const neu = { id: 9, bez: "Dach", betrag: 5 };
  assert.equal(calc.nkBelegEintragen(d, { art: "ausgabe", posId: 9, neu, beleg: { betrag: 5 } }), 9);
  assert.deepEqual([d.ausgaben.length, d.ausgaben[0].belege.length, neu.belege], [1, 1, undefined]);
  assert.equal(calc.nkBelegEintragen(d, { art: "kosten", posId: 77, beleg: {} }), null);
});

test("US-173: Vorlage erkannt, Eingaben nicht; IDs und Name zählen nicht", () => {
  const leer = () => ({ objekt: { name: "Neues Objekt" }, einheiten: [{ name: "EG", mv: [{ mieter: "Mieter 1", grundmiete: 0 }] }], kosten: [], zahlung: { iban: "" } });
  const d = leer(); d.objekt = { id: 4, name: "Musterweg" }; d.einheiten[0].id = 1; d.einheiten[0].mv[0].id = 2; d.ausgaben = [];
  assert.equal(calc.nkObjektUnberuehrt(d, leer()), true);
  d.einheiten[0].mv[0].grundmiete = 500; assert.equal(calc.nkObjektUnberuehrt(d, leer()), false);
  const u = leer(); u.objekt.umsaetze = [{ id: 1 }]; assert.equal(calc.nkObjektUnberuehrt(u, leer()), false);
});
test("US-173: Sicherungshinweis nennt nur Objekte ohne aktuelle Datei", () => {
  const jetzt = "2026-12-29T12:00:00Z", neu = "2026-12-20T00:00:00Z", alt = "2026-10-01T00:00:00Z";
  const f = x => calc.nkUngesichert([Object.assign({ name: "A", sig: "1", stand: null, unberuehrt: false }, x)], jetzt, 30);
  assert.deepEqual(f({}), [{ name: "A", nie: true }]);
  assert.deepEqual(f({ unberuehrt: true }), []);
  assert.deepEqual(f({ stand: { am: alt, sig: "1" } }), []);
  assert.deepEqual(f({ stand: { am: neu, sig: "0" } }), []);
  assert.deepEqual(f({ stand: { am: alt, sig: "0" } }), [{ name: "A", nie: false }]);
});

/* ---------- US-142: centgenaue Verteilung ---------- */
const c142 = n => Math.round((+n || 0) * 100);
test("US-142: Restcents nach größtem Rest, bei Gleichstand nach Reihenfolge", () => {
  assert.deepEqual(calc.nkRestcents([33.4, 33.3, 33.3], 100), [34, 33, 33]);
  assert.deepEqual(calc.nkRestcents([10000 / 3, 10000 / 3, 10000 / 3], 10000), [3334, 3333, 3333]);
  assert.deepEqual(calc.nkRestcents([0, 50.5, 49.5], 100), [0, 51, 49]);
  assert.deepEqual(calc.nkRestcents([-33.4, -33.3, -33.3], -100), [-34, -33, -33]);
  assert.deepEqual(calc.nkRestcents([], 0), []);
  assert.equal(calc.nkCentRund(1.005), 1.01); assert.equal(calc.nkCentRund(-1.005), -1.01);
});
test("US-142: Drei gleiche Wohnungen teilen 100 € auf 33,34 / 33,33 / 33,33", () => {
  const o = { von: "2025-01-01", bis: "2025-12-31" }, E = [1, 2, 3].map(id => ({ id, name: "W" + id, flaeche: 50, personen: 1, mv: [{ id: id + 10, mieter: "M" + id, von: o.von, bis: o.bis }] }));
  const ab = calc.nkObjektAbrechnung(E, [{ bez: "Müll", betrag: 100, schluessel: "einheit" }], o);
  assert.deepEqual(ab.einheiten.map(e => e.mietverhaeltnisse[0].brutto), [33.34, 33.33, 33.33]); assert.equal(ab.summeAnteil, 100);
  assert.equal(calc.nkMieterAbrechnung(E[0], E[0].mv[0], [{ bez: "Müll", betrag: 100, schluessel: "einheit" }], o, E).brutto, 33.34); // Einzelabruf (PDF) = Gesamtabruf
});
test("US-142: 400 Zufallsobjekte – jede Kostenart geht auf, jede Abrechnung ist nachrechenbar", () => {
  let z = 4711; const rnd = n => { z = (z * 1103515245 + 12345) % 2147483648; return z % n; };
  const o = { von: "2025-01-01", bis: "2025-12-31" }, schl = ["flaeche", "beheizt", "person", "einheit", "verbrauch", "direkt"];
  for (let t = 0; t < 400; t++) {
    const E = Array.from({ length: 1 + rnd(7) }, (_, i) => { const id = i + 1, mm = 2 + rnd(9), tag = n => "2025-" + String(n).padStart(2, "0") + "-01", ende = calc.nkDatum(tag(mm)); ende.setUTCDate(0);
      const mv = [[{ von: o.von, laeuft: true }], [{ von: o.von, bis: ende.toISOString().slice(0, 10) }, { von: tag(mm), bis: o.bis }], [{ von: tag(mm), bis: o.bis }], []][rnd(4)];
      return { id, name: "W" + id, flaeche: 20 + rnd(9000) / 100, personen: 1 + rnd(4), mv: mv.map((m, j) => Object.assign({ id: id * 10 + j, mieter: "M", gewerblich: rnd(5) === 0, voraus: rnd(200000) / 100 }, m)) }; });
    const K = Array.from({ length: 1 + rnd(8) }, (_, i) => { const heiz = rnd(4) === 0, vb = {}; E.forEach(e => { vb[e.id] = 1 + rnd(5000); });
      return { id: i, bez: "K" + i, betrag: (rnd(10) === 0 ? -1 : 1) * rnd(900000) / 100, schluessel: schl[rnd(6)], direktEinheit: E[rnd(E.length)].id, vorsteuer: [0, 7, 19][rnd(3)], verbrauch: vb, typ: heiz ? "heizung" : undefined, energieart: heiz ? "gas" : undefined, co2Kosten: heiz ? rnd(20000) / 100 : 0, co2Kg: heiz ? rnd(9000) : 0 }; });
    const X = calc.nkExpandHeizSplit(K, E), V = calc.nkCentVerteilung(X, E, o);
    X.forEach((k, i) => { assert.equal(V[i].mv.flat().concat(V[i].leer).reduce((s, x) => s + c142(x), 0), c142(k.betrag), "Objekt " + t + ", " + k.bez);
      V[i].mv.forEach((l, ei) => l.forEach((x, mi) => { const m = E[ei].mv[mi], ex = k.betrag * calc.nkFaktorFuer(E[ei], k, E) * calc.nkZeitanteil(m.von, calc.nkMvEnde(m, o.bis), o.von, o.bis); assert.ok(Math.abs(x - ex) < 0.01 + 1e-6, "höchstens 1 Cent neben dem exakten Anteil"); })); });
    assert.equal(X.reduce((s, k) => s + c142(k.betrag), 0), K.reduce((s, k) => s + c142(k.betrag), 0));
    const ab = calc.nkObjektAbrechnung(E, K, o); let brutto = 0;
    ab.einheiten.forEach((e, ei) => { brutto += c142(e.leerstandBetrag); e.mietverhaeltnisse.forEach((m, mi) => { brutto += c142(m.brutto);
      assert.equal(m.zeilen.reduce((s, x) => s + c142(x.wert), 0), c142(m.netto), "Zeilen = Zwischensumme"); assert.equal(c142(m.netto) + c142(m.ust), c142(m.bruttoVorCo2)); assert.equal(c142(m.bruttoVorCo2) - c142(m.co2.abzug), c142(m.brutto)); assert.equal(c142(m.brutto) - c142(m.vorauszahlung), c142(m.saldo));
      const einzeln = calc.nkMieterAbrechnung(E[ei], E[ei].mv[mi], K, o, E); assert.equal(einzeln.saldo, m.saldo, "PDF = Übersicht"); }); });
    assert.equal(brutto, c142(ab.summeAnteil));
  }
});
test("US-142: Hauptzähler größer als Wohnungszähler – der Rest wird niemandem zugeschlagen", () => {
  const o = { von: "2025-01-01", bis: "2025-12-31" }, E = [1, 2].map(id => ({ id, name: "W" + id, flaeche: 50, mv: [{ mieter: "M" + id, von: o.von, bis: o.bis }] }));
  const V = calc.nkCentVerteilung([{ bez: "Wasser", betrag: 100, schluessel: "verbrauch", verbrauch: { 1: 30, 2: 30 }, gesamtmenge: 90 }], E, o)[0];
  assert.deepEqual(V.mv, [[33.34], [33.33]]); assert.deepEqual(V.leer, [0, 0]);
});
test("US-142: Unmögliche Daten werden abgelehnt und als Fehler gemeldet", () => {
  ["2025-02-31", "2025-13-01", "2025-02-29", "2025-04-31", "2025-00-10"].forEach(d => assert.equal(calc.nkDatum(d), null, d));
  assert.ok(calc.nkDatum("2024-02-29") && calc.nkDatum("2025-12-31"));
  const p = calc.nkPlausibilitaet({ objekt: { von: "2025-01-01", bis: "2025-12-31" }, einheiten: [{ id: 1, name: "EG", flaeche: 50, mv: [{ mieter: "Beispiel", von: "2025-02-31", bis: "2025-12-31" }] }], kosten: [], zahlung: {} });
  assert.ok(p.punkte.some(x => x.level === "fehler" && /Beispiel.*2025-02-31 gibt es nicht/.test(x.text)));
});
test("US-142: Beträge lesen", () => {
  [["1234.56", 1234.56], ["1.234,56", 1234.56], ["1234,56", 1234.56], ["1.234", 1234], ["-12,50", -12.5]].forEach(([t, w]) => assert.equal(calc.nkParseBetrag(t), w, t));
});

test("US-174: Summenblock geht von oben nach unten auf, CO2-Abzug als eigene Zeile", () => {
  const d = JSON.parse(JSON.stringify(require("./lindenhof-2025.fixture.json"))), c = n => Math.round(n * 100), arten = new Set();
  const pruefe = (kosten, mitCo2) => calc.nkObjektAbrechnung(d.einheiten, kosten, d.objekt).einheiten.forEach(e => e.mietverhaeltnisse.forEach(m => {
    const z = calc.nkSummenZeilen(m), co2 = z.filter(x => /CO2/.test(x.text)); arten.add(m.gewerblich);
    assert.equal(co2.length, mitCo2 ? 1 : 0, m.mieter); if (mitCo2) assert.ok(co2[0].betrag < 0);
    const start = m.gewerblich ? c(m.netto) : c(m.bruttoVorCo2); assert.equal(start + z.filter(x => x.art === "posten").reduce((s, x) => s + c(x.betrag), 0), c(z[z.length - 1].betrag));
    assert.equal(c(z[z.length - 1].betrag), c(m.brutto)); if (!mitCo2) assert.equal(z.length, m.gewerblich ? 3 : 1);
  }));
  pruefe(d.kosten, true); pruefe(d.kosten.map(k => Object.assign({}, k, { co2Informativ: true })), false); pruefe(d.kosten.map(k => Object.assign({}, k, { co2Kosten: 0 })), false);
  assert.equal(arten.size, 2);
});

test("US-176: Blockierung nennt nur den Servernamen und erkennt Erweiterungen", () => {
  const b = (blockedURI, sourceFile) => calc.nkBlockierung({ blockedURI, sourceFile, effectiveDirective: "connect-src" });
  assert.deepEqual(b("https://fremd.example/pfad?mieter=Muster", "https://app.nekofix.de/core.js"), { ziel: "fremd.example", erweiterung: false, regel: "connect-src" });
  assert.equal(b("wss://fremd.example:8443/x").ziel, "fremd.example:8443");
  for (const q of ["chrome-extension://abc/x.js", "moz-extension://abc", "safari-web-extension://abc/x.js", "chrome-extension"]) assert.equal(b("https://fremd.example", q).erweiterung, true);
  for (const u of ["chrome-extension://abc/f.woff", "moz-extension"]) assert.equal(b(u), null);
  for (const u of ["inline", "eval", "data", ""]) assert.equal(b(u).ziel, "");
  assert.equal(calc.nkBlockierung(null).ziel, "");
});

test("US-177: mailto mit Empfänger, Betreff und Text", () => {
  const u = calc.nkMailto(" a.b+c@d.example ", "Abrechnung & Mehr", "Zeile 1\nZeile 2 100% ?");
  assert.equal(u, "mailto:a.b%2Bc@d.example?subject=Abrechnung%20%26%20Mehr&body=Zeile%201%0D%0AZeile%202%20100%25%20%3F");
  assert.equal(calc.nkMailto("x@y.example?bcc=z@y.example", "", "").includes("?bcc"), false);
  assert.equal(calc.nkMailto(null, "B", "a\r\nb"), "mailto:?subject=B&body=a%0D%0Ab");
});

test("US-177: Gmail-Adresse füllt Empfänger, Betreff und Text", () => {
  const q = new URL(calc.nkGmailUrl(" a+b@d.example ", "Haus & Hof", "Zeile 1\r\nZeile 2 #1&to=x")).searchParams;
  assert.deepEqual([q.get("to"), q.get("su"), q.get("body"), q.getAll("to").length], ["a+b@d.example", "Haus & Hof", "Zeile 1\nZeile 2 #1&to=x", 1]);
});

test("US-124: nkPlusJahre behält den 29.02. im Schaltjahr", () => {
  assert.deepEqual([4, 1, 76].map(n => calc.nkPlusJahre("2024-02-29", n)), ["2028-02-29", "2025-02-28", "2100-02-28"]);
});

test("US-132: Belegdateien des Exports einmal, gleiche Namen unterscheidbar", () => {
  const a = { j: 0, jahr: "2025", dateiname: "R.pdf" }, b = { j: 1, jahr: "2026", dateiname: "R.pdf" };
  const x = calc.nkExportBelege({ zeilen: [{ belege: [a] }, { belege: [a] }], folge: [{ belege: [b] }], ungezaehlt: [], lose: [{ j: 0, jahr: "2025", dateiname: "" }] });
  assert.deepEqual(x.dateien.map(d => d.name), ["R.pdf", "R (2).pdf"]);
  assert.equal(x.nameVon(b), "R (2).pdf");
});

test("US-132: ZIP-Datei mit Prüfsummen, Umlauten und leerer Datei", () => {
  const enc = s => new TextEncoder().encode(s);
  assert.equal(calc.nkCrc32(enc("123456789")), 0xCBF43926);
  const z = calc.nkZip([{ name: "Belege/Müller.txt", daten: enc("Hallo") }, { name: "leer.txt", daten: enc("") }], new Date(2025, 0, 2, 3, 4, 6)), v = new DataView(z.buffer);
  assert.equal(v.getUint32(0, true), 0x04034b50);
  assert.equal(v.getUint32(z.length - 22, true), 0x06054b50);
  assert.equal(v.getUint16(z.length - 12, true), 2);
  const start = v.getUint32(z.length - 6, true);
  assert.equal(v.getUint32(start, true), 0x02014b50);
  assert.equal(start + v.getUint32(z.length - 10, true), z.length - 22);
});

test("US-180: Jahrgänge desselben Objekts finden, fremde Objekte nicht", () => {
  const o = (id, name, jahr, addr) => ({ objekt: { id, name, addr: addr || "Weg 1", von: jahr + "-01-01", bis: jahr + "-12-31" } });
  const neu = o(9, "Haus", 2026);
  assert.deepEqual(calc.nkJahrgangIds([o(1, "Haus", 2025)], neu), [1]);
  assert.deepEqual(calc.nkJahrgangIds([o(1, "Haus", 2024), o(1, "Haus", 2025)], neu), [1]);
  assert.deepEqual(calc.nkJahrgangIds([o(1, "Haus", 2025)], o(9, "Haus 2026", 2026)), [1], "Jahr im Namen");
  assert.deepEqual(calc.nkJahrgangIds([o(1, "Haus", 2026)], neu), [], "gleiches Jahr ist eine Kopie");
  assert.deepEqual(calc.nkJahrgangIds([o(1, "Haus", 2025), o(1, "Haus", 2026)], neu), [], "Jahr schon belegt");
  assert.deepEqual(calc.nkJahrgangIds([o(1, "Hof", 2025)], neu), [], "anderer Name");
  assert.deepEqual(calc.nkJahrgangIds([o(1, "Haus", 2025, "Weg 2")], neu), [], "andere Adresse");
  assert.deepEqual(calc.nkJahrgangIds([o(1, "Haus", 2025), o(1, "Hof", 2024, "Weg 2")], neu), [], "Nummer auch an fremdes Objekt vergeben");
  assert.deepEqual(calc.nkJahrgangIds([o(undefined, "Haus", 2025)], neu), []);
  assert.deepEqual(calc.nkJahrgangIds([], {}), []);
  assert.equal(calc.nkPfadText("Vermietung", "", "Haus", "NeKoFix-Haus-2026.json"), "Vermietung/Haus/NeKoFix-Haus-2026.json");
});

test("US-181: Techem-Abweichungen von eingetragenen Angaben", () => {
  const P = (rubrik, bez, schluessel, gesamtbetrag, ihreMenge, gesamtmenge, einheit) => ({ rubrik, bez, schluessel, gesamtbetrag, ihreMenge, gesamtmenge, einheit, key: rubrik + "|" + bez });
  const beleg = { kontoinhaber: "Erika Muster", absenderAnschrift: "Weg 1, 12345 Ort", iban: "DE36000000000000000000", mieterName: "Max Beispiel", energietraeger: "", co2AnteilHeizungProzent: "",
    positionen: [P("Heizkosten", "Grund", "flaeche", 300, 50, 100, "m²"), P("Heizkosten", "Verbrauch", "verbrauch", 700, 10, 40, "kWh"), P("Betriebskosten", "Hauswart", "einheit", 90, 1, 2, "NE")] };
  const m = { id: 5, mieter: "Mieter 1" }, e = { id: 2, name: "EG", flaeche: 0, mv: [m] }, s = { zahlung: {}, kosten: [], einheiten: [e] };
  const keys = () => calc.nkTechemAbweichungen(beleg, s, e).map(a => a.key);
  assert.deepEqual(keys(), [], "leere Felder und Platzhalter");
  s.zahlung = { empfaenger: "erika muster ", anschrift: "Weg 1 12345 Ort", iban: "DE36 0000 0000 0000 0000 00" }; m.mieter = "Max Beispiel"; e.flaeche = 50.02;
  s.kosten = [{ bez: "Heizung", typ: "heizung", techem: "heizung", betrag: 1000, gesamtmenge: 40 }, { bez: "Hauswart", techem: "Betriebskosten|Hauswart", betrag: 90, schluessel: "einheit", einheit: "NE" }];
  s.kosten[0].techem = calc.nkTechemInhalt(beleg).positionen[0].key;
  assert.deepEqual(keys(), [], "gleiche Werte in anderer Schreibweise");
  s.zahlung = { empfaenger: "Haus GbR", anschrift: "Allee 2, 12345 Ort", iban: "DE89 3704 0044 0532 0130 00" }; m.mieter = "Maxi Beispiel"; e.flaeche = 55;
  Object.assign(s.kosten[0], { betrag: 900, gesamtmenge: 44 }); Object.assign(s.kosten[1], { betrag: 95, schluessel: "flaeche" });
  const h = s.kosten[0].techem;
  assert.deepEqual(keys(), ["empfaenger", "anschrift", "iban", "flaeche|2", "betrag|" + h, "gesamtmenge|" + h, "betrag|Betriebskosten|Hauswart", "schluessel|Betriebskosten|Hauswart"]);
  assert.ok(!calc.nkTechemAbweichungen(Object.assign({}, beleg, { iban: "DE6. ." }), s, e).some(a => a.key === "iban"), "unlesbare IBAN");
  s.kosten[1].vorjahr = true;
  assert.ok(!keys().includes("betrag|Betriebskosten|Hauswart"), "Vorjahresbetrag wird ohnehin ersetzt");
  assert.deepEqual(calc.nkTechemAbweichungen(beleg, { zahlung: {}, kosten: [] }), [], "neue Einheit");
});

test("US-183: Mieter und Mietzeit der Techem-Abrechnung gegen die Einheit prüfen", () => {
  const o = { von: "2025-01-01", bis: "2025-12-31" }, b = (mieterName, nvon, nbis) => ({ mieterName, nvon, nbis, von: "2025-01-01", bis: "2025-12-31" });
  const e = (...mv) => ({ mv }), alt = { mieter: "Eva Alt", von: "2020-03-01", bis: "2025-12-31", laeuft: true };
  let x = calc.nkTechemMieter(b("eva alt", "2025-01-01", "2025-12-31"), e(alt), o, 0);
  assert.deepEqual([x.art, x.zeit], ["gleich", null], "Vertragsbeginn vor dem Jahr ist keine Abweichung");
  x = calc.nkTechemMieter(b("Eva Alt", "2025-01-01", "2025-06-30"), e(alt), o, 0);
  assert.deepEqual([x.art, x.zeit], ["gleich", { von: "2025-01-01", bis: "2025-12-31" }]);
  x = calc.nkTechemMieter(b("Nils Neu", "2025-07-01", "2025-12-31"), e(alt), o, 0);
  assert.deepEqual([x.art, x.beide], ["anders", { alt: { von: "2020-03-01", bis: "2025-06-30" }, neu: { von: "2025-07-01", bis: "2025-12-31" } }]);
  x = calc.nkTechemMieter(b("Vera Vor", "2025-01-01", "2025-03-31"), e(alt), o, 0);
  assert.equal(x.beide.alt.von, "2025-04-01");
  x = calc.nkTechemMieter(b("Nils Neu", "2025-01-01", "2025-12-31"), e(alt), o, 0);
  assert.deepEqual([x.zeit, x.beide.neu], [null, { von: "", bis: "" }], "ganzes Jahr: Wechseldatum unbekannt");
  x = calc.nkTechemMieter({ mieterName: "Eva Alt", von: "2024-05-01", bis: "2025-04-30" }, e(alt), o, 0);
  assert.deepEqual([x.im, x.zeit], [false, null], "anderer Abrechnungszeitraum sagt nichts über die Mietzeit");
  const m1 = { mieter: "A", von: "2025-01-01", bis: "2025-05-31" }, m2 = { mieter: "B", von: "2025-06-01", bis: "2025-12-31" };
  assert.equal(calc.nkTechemMieter(b("C", "2025-01-01", "2025-05-31"), e(m1, m2), o, 1).mi, 0, "Mietverhältnis über die Zeit gefunden");
  assert.deepEqual(["Neuer Mieter", "Mieter 3", "", "Mieter Meyer"].map(calc.nkMieterPlatzhalter), [true, true, true, false]);
  assert.equal(calc.nkTechemMieter(b("C", "", ""), { mv: [] }, o, -1), null);
});
test("US-183: Verbrauch zweier Mieter einer Einheit zählt zusammen, dieselbe Zeit wird ersetzt", () => {
  const i = (fp, nvon, nbis, m) => ({ fp, einheitId: 1, von: "2025-01-01", bis: "2025-12-31", nvon, nbis, mengen: { h: m } });
  const a = i("a", "2025-01-01", "2025-06-30", 100.1), b = i("b", "2025-07-01", "2025-12-31", 50.2);
  let l = calc.nkTechemImporteErgaenzen([a], [], b);
  assert.equal(calc.nkTechemVerbrauch(l, 1, "h"), 150.3);
  l = calc.nkTechemImporteErgaenzen(l, [], b); assert.equal(calc.nkTechemVerbrauch(l, 1, "h"), 150.3, "erneut eingelesen");
  l = calc.nkTechemImporteErgaenzen(l, [], i("c", "2025-07-01", "2025-12-31", 60)); assert.equal(calc.nkTechemVerbrauch(l, 1, "h"), 160.1, "Korrektur ersetzt nur ihre Zeit");
  const altbestand = [{ fp: "x", einheitId: 1, von: "2025-01-01", bis: "2025-06-30" }], k = [{ techem: "h", verbrauch: { 1: 80 } }];
  assert.equal(calc.nkTechemVerbrauch(calc.nkTechemImporteErgaenzen(altbestand, k, b), 1, "h"), 130.2, "früherer Import ohne gemerkten Verbrauch");
  assert.equal(calc.nkTechemVerbrauch(l, 2, "h"), null);
  assert.deepEqual((({ nvon, nbis, von }) => [nvon, nbis, von])(calc.nkTechemAbrechnungParsen(["Abrechnungszeitraum", "01.01.2025 - 31.12.2025", "Nutzungszeitraum", "Techem GmbH  01.07.2025 - 31.12.2025"])), ["2025-07-01", "2025-12-31", "2025-01-01"]);
});

test("US-185: Grundmiete ändert sich im Abrechnungszeitraum", () => {
  const O = { von: "2024-05-01", bis: "2025-04-30" }, M = x => Object.assign({ von: "2020-01-01", bis: "2025-04-30", laeuft: true, grundmiete: 800, vmonat: 150, voraus: 1800, vmonate: 12, stellAnzahl: 0, stellPreis: 0 }, x);
  const m = M({ mieteAb: [{ ab: "2025-01", betrag: 840 }] });
  assert.deepEqual(["2024-05-01", "2024-12-01", "2025-01-01"].map(d => calc.nkMieteAm(m, d)), [800, 800, 840]);
  assert.deepEqual(calc.nkMieteStufen(m, O), [{ ab: "2024-05", betrag: 800 }, { ab: "2025-01", betrag: 840 }]);
  assert.deepEqual(calc.nkMieteStufen(M(), O), [{ ab: "2024-05", betrag: 800 }], "alte Objekte ohne Liste");
  assert.deepEqual([calc.nkMieteHeute(m, O, "2026-12-30"), calc.nkMieteHeute(m, O, "2024-06-15"), calc.nkMieteHeute(m, O, "2020-01-01")], [840, 800, 800]);
  const idx = M({ mhTyp: "index", grundmiete: 990, idxAusgangsmiete: 700, idxAnpassungen: [{ datum: "2024-09-01", neueMiete: 750 }, { datum: "2026-01-01", neueMiete: 990 }], mieteAb: [{ ab: "2025-01", betrag: 1 }] });
  assert.deepEqual(calc.nkMieteStufen(idx, O), [{ ab: "2024-05", betrag: 700 }, { ab: "2024-09", betrag: 750 }], "Index: Miete des Zeitraums, nicht die von heute");
  // Zahlungen: eingefrorenes Soll wandert mit, abweichendes und Gezahltes bleiben
  const z = calc.nkMieteAendern(M({ erhalten: { "2025-01": 950, "2025-02": 990 }, sollSnap: { "2024-06": 950, "2025-01": 950, "2025-02": 990 }, bezahlt: { "2025-03": true } }), [{ ab: "2025-01", betrag: 840 }]);
  assert.deepEqual([z.sollSnap, z.erhalten], [{ "2024-06": 950, "2025-01": 990, "2025-02": 990 }, { "2025-01": 950, "2025-02": 990, "2025-03": 950 }]);
  assert.equal(calc.nkSollAm(z, "2025-03"), 990);
  assert.equal("mieteAb" in calc.nkMieteAendern(z, []), false); assert.equal(z.sollSnap["2025-01"], 950);
  // Folgejahr
  const jahr = l => calc.nkVorjahrUebernehmen({ objekt: O, einheiten: [{ id: 1, mv: [M({ mieteAb: l })] }], kosten: [] }).einheiten[0].mv[0];
  assert.deepEqual([jahr([{ ab: "2025-01", betrag: 840 }]).grundmiete, jahr([{ ab: "2025-01", betrag: 840 }]).mieteAb], [840, undefined]);
  assert.deepEqual([jahr([{ ab: "2025-08", betrag: 860 }]).grundmiete, jahr([{ ab: "2025-08", betrag: 860 }]).mieteAb], [800, [{ ab: "2025-08", betrag: 860 }]]);
  // Kleinreparatur-Deckel: Mittel der Mieten
  const w = calc.nkKleinrepWarnungen([{ id: 1, name: "EG", mv: [m] }], [{ schluessel: "direkt", direktEinheit: 1, betrag: 5000 }], O);
  assert.equal(w.find(x => x.jahresKalt).jahresKalt, 8 * 800 + 4 * 840);
});

test("US-186: aktueller Mieter einer Einheit", () => {
  const O = { von: "2026-01-01", bis: "2026-12-31" }, e = { mv: [{ von: "2020-01-01", bis: "2026-05-31" }, { von: "2026-07-01", bis: "2026-12-31", laeuft: true }] };
  assert.deepEqual(["2026-05-31", "2026-06-15", "2026-07-01"].map(d => calc.nkMieterAm(e, O, d).mi), [0, -1, 1]);
  assert.deepEqual(calc.nkMieterAm(e, O, "2027-03-01"), { mi: 1, stichtag: "2026-12-31", jetzt: false });
  assert.deepEqual(calc.nkMieterAm(e, O, "2025-03-01"), { mi: 0, stichtag: "2026-01-01", jetzt: false });
  assert.equal(calc.nkMieterAm({ mv: [] }, O, "2026-03-01").mi, -1);
});

test("US-188: Kontoauszug mit kurzem Jahr, Sparkassen-Spalten, Soll/Haben", () => {
  assert.deepEqual(["02.05.24", "2.5.2024", "2024-05-02", "31.02.24", "05/02/24", "", "02.13.24"].map(calc.nkParseDatumCsv), ["2024-05-02", "2024-05-02", "2024-05-02", "", "", "", ""]);
  const H = '"Auftragskonto";"Buchungstag";"Valutadatum";"Buchungstext";"Verwendungszweck";"Glaeubiger ID";"Mandatsreferenz";"Kundenreferenz (End-to-End)";"Sammlerreferenz";"Lastschrift Ursprungsbetrag";"Auslagenersatz Ruecklastschrift";"Beguenstigter/Zahlungspflichtiger";"Kontonummer/IBAN";"BIC (SWIFT-Code)";"Betrag";"Waehrung";"Info"';
  const r = calc.nkParseUmsatzCsv(H + '\n"DE00000000000000000001";"02.05.24";"03.05.24";"GUTSCHRIFT";"Miete";"";"";"";"";"";"";"Muster, Eva";"DE00000000000000000002";"TESTDEXX";"950,00";"EUR";""');
  assert.deepEqual([r.unlesbar, r.konto.iban, r.buchungen[0].datum, r.buchungen[0].bic, r.buchungen[0].betrag], [[], "DE00000000000000000001", "2024-05-02", "TESTDEXX", 950]);
  const sh = calc.nkParseUmsatzCsv("Buchungstag;Betrag;Soll/Haben\n02.05.2024;12,50;S\n02.05.2024;12,50;H").buchungen.map(b => b.betrag);
  assert.deepEqual(sh, [-12.5, 12.5]);
  assert.deepEqual(calc.nkParseUmsatzCsv("Buchungstag;Betrag\n02.05.2024;1.012,50 S\n02.05.2024;7 H\n02.05.2024;-950").buchungen.map(b => b.betrag), [-1012.5, 7, -950]);
  const u = calc.nkParseUmsatzCsv("Buchungstag;Betrag\n02.05.2024;5,00\n05/02/24;5,00\n03.05.2024;abc");
  assert.deepEqual([u.unlesbar, u.beispiel.datum, u.buchungen.map(b => !!b.unlesbar)], [[3, 4], "05/02/24", [false, true, true]]);
});
test("US-188: früher mit kurzem Jahr übernommene Buchungen zählen nicht doppelt", () => {
  const b = calc.nkParseUmsatzCsv("Buchungstag;Name;Betrag;Verwendungszweck\n02.05.25;Dach GmbH;-50;Rechnung 1").buchungen;
  assert.deepEqual(calc.nkSchonUebernommen(b, ["02.05.25|-50||rechnung 1"]), [true]);
  assert.deepEqual(calc.nkSchonUebernommen(b, ["02.05.2025|-50||rechnung 1"]), [true]);
  const regel = calc.nkRegelUpsert([], b[0], { art: "ausgabe" });
  const l = calc.nkUmsaetzeErgaenzen([{ id: 1, datum: "", name: "Dach GmbH", iban: "", zweck: "Rechnung 1", betrag: -50, jahr: "" }], b, regel, [], []);
  assert.deepEqual([l.neu, l.liste.length, l.liste[0].datum, l.liste[0].jahr], [0, 1, "2025-05-02", "2025"]);
});
test("US-188: Zeichensatz einer CSV-Datei erkennen", () => {
  const t = "Begünstigter;Überweisung Schröder;Gebäude", by = (m) => Uint8Array.from([...t].map(c => m[c] || c.charCodeAt(0)));
  assert.equal(calc.nkCsvText(new TextEncoder().encode(t)), t);
  assert.equal(calc.nkCsvText(by({})), t, "Windows-1252");
  assert.equal(calc.nkCsvText(by({ "ä": 0x8a, "ö": 0x9a, "ü": 0x9f, "Ü": 0x86 })), t, "Mac");
  const u16 = new Uint8Array(2 + t.length * 2); u16.set([0xff, 0xfe]); [...t].forEach((c, i) => u16.set([c.charCodeAt(0) & 255, c.charCodeAt(0) >> 8], 2 + i * 2));
  assert.equal(calc.nkCsvText(u16).replace(/^\uFEFF/, ""), t, "UTF-16");
  assert.ok(calc.nkCsvText(Uint8Array.from([...new TextEncoder().encode(t), 0xc3])).startsWith(t), "ein zerschnittenes Zeichen");
});

/* US-189: Ziele vorschlagen, Einzelbuchungen, Buchungen ohne Empfänger */
const B189 = (datum, name, zweck, betrag, iban, buchungstext) => ({ datum, buchungstag: datum, name, zweck, betrag, iban: iban || "", buchungstext: buchungstext || "" });
test("US-189: Kontoabschluss ohne Name und IBAN bekommt eine Regel am Text", () => {
  const a = B189("2025-03-31", "", "Abschluss per 31.03.2025", -12.9), b = B189("2025-06-30", "", "Abschluss per 30.06.2025", -11), x = B189("2025-06-30", "", "Sonstiges", -1);
  const r = calc.nkRegelUpsert([], a, { art: "ausgabe" });
  assert.deepStrictEqual(calc.nkMatchRegel(b, r), { art: "ausgabe" });
  assert.strictEqual(calc.nkMatchRegel(x, r), null);
  assert.strictEqual(calc.nkRegelSchluessel(B189("2025-01-01", "", "4711", -1)).typ, "buchung");
  assert.strictEqual(calc.nkRegelText({ zweck: "Kontoführung September 2025" }), "kontofuehrung");
});
test("US-189: Ziel für eine einzelne Buchung geht der Empfängerregel vor", () => {
  const h = B189("2025-04-05", "Heizungsbau Muster", "Rechnung 1", -18000, "DE03"), w = B189("2025-09-09", "Heizungsbau Muster", "Rechnung 2", -180, "DE03");
  let r = calc.nkRegelUpsert([], h, { art: "ausgabe" }); r = calc.nkRegelUpsert(r, w, { art: "kosten", bez: "Heizung" }, true);
  assert.strictEqual(calc.nkMatchRegel(h, r).art, "ausgabe"); assert.strictEqual(calc.nkMatchRegel(w, r).bez, "Heizung");
  assert.strictEqual(calc.nkMatchRegel(w, calc.nkRegelUpsert(r, w, null, true)).art, "ausgabe");
});
const E189 = [{ id: 1, mv: [{ id: 11, mieter: "Jan Petersen", von: "2020-01-01", bis: "2025-06-30", grundmiete: 700, vmonat: 100 }, { id: 12, mieter: "Familie Schäfer", von: "2025-07-01", laeuft: true, grundmiete: 800, vmonat: 100 }] },
  { id: 2, mv: [{ id: 21, mieter: "Anna Brandt", von: "2020-01-01", laeuft: true, grundmiete: 500, vmonat: 50 }, { id: 22, mieter: "Mieter 1", von: "2020-01-01", laeuft: true }] }, { id: 3, mv: [{ id: 31, mieter: "Tom Brandt", von: "2020-01-01", laeuft: true, grundmiete: 600, vmonat: 50 }] }];
test("US-189: Mieter am Namen erkennen, bei Mehrdeutigkeit kein Vorschlag", () => {
  const m = (...a) => { const v = calc.nkMieterVorschlag(B189(...a), E189); return v ? v.m.id : null; };
  assert.strictEqual(m("2025-02-01", "Petersen, Jan", "Dauerauftrag", 800), 11);
  assert.strictEqual(m("2025-08-01", "SCHAEFER, FAMILIE", "x", 900), 12);
  assert.strictEqual(m("2025-08-01", "Maria Petersen", "Miete", 800), 11);
  assert.strictEqual(m("2025-08-01", "Maria Petersen", "Geschenk", 20), null);
  assert.strictEqual(m("2025-08-01", "Jobcenter", "Miete Schaefer August", 900), 12);
  assert.strictEqual(m("2025-08-01", "Brandt", "Miete", 700), null);
  assert.strictEqual(m("2025-08-01", "Eva Brandt", "Miete", 650), 31);
  assert.strictEqual(m("2025-08-01", "Mieter 1", "Miete", 650), null);
});
test("US-189: Kostenart und Sonstige Ausgabe am Text erkennen", () => {
  const K = [{ bez: "Hausmeister" }, { bez: "Heizung & Warmwasser" }], o = { addr: "Am Wasserwerk 3", name: "Haus Abfall" };
  const v = (name, zweck, betrag = -10, bt = "") => { const x = calc.nkTextVorschlag(B189("2025-01-01", name, zweck, betrag, "", bt), K, o); return x ? x.ziel.bez || x.ziel.art : null; };
  assert.strictEqual(v("Stadt", "Grundbesitzabgaben Grundsteuer Q4"), "Grundsteuer");
  assert.strictEqual(v("Stadt", "Grundsteuer, Abfall- und Abwassergebühren"), null);
  assert.strictEqual(v("Service GmbH", "Hausmeister Januar"), "Hausmeister");
  assert.strictEqual(v("Versorger", "Abschlag Gas Q4"), "Heizung & Warmwasser");
  assert.strictEqual(v("Muster", "Rechnung Am Wasserwerk 3"), null);
  assert.strictEqual(v("Dachdeckerei", "Dachreparatur"), "ausgabe");
  assert.strictEqual(v("Muster", "Wartung und Reparatur Heizung"), null);
  assert.strictEqual(v("Heizungsbau", "Wartung Heizung"), "Heizung & Warmwasser");
  assert.strictEqual(v("1K5", "RN 1.1", -10000, "Waermepumpe Abschlag 1"), "ausgabe");
  assert.strictEqual(v("Versorger", "Abschlag Strom Wärmepumpe"), null);
  assert.strictEqual(v("", "Abschluss per 31.12.2025"), "ausgabe");
  assert.strictEqual(v("", "Abschluss per 31.12.2025", 3), null);
  assert.strictEqual(v("Bank", "Darlehen Rate 5"), "ignorieren");
  assert.strictEqual(v("Supermarkt", "Einkauf"), null);
  assert.strictEqual(v("Versorger", "Gutschrift Wasser", 13), "Wasser / Abwasser");
});
test("US-189: gemischte Empfänger bekommen Vorschläge je Buchung, Abgelehntes und Bekanntes keinen", () => {
  const b = [B189("2025-04-05", "Heizungsbau Muster", "Sanierung Heizung", -18000, "DE03"), B189("2025-09-09", "Heizungsbau Muster", "Wartung Heizung", -180, "DE03"), B189("2025-10-09", "Heizungsbau Muster", "Rechnung 77", -90, "DE03"),
    B189("2025-02-01", "Jan Petersen", "Miete", 800, "DE11"), B189("2025-03-01", "Jan Petersen", "ohne Text", 800, "DE11"), B189("2025-03-02", "Jan Petersen", "Kaution", 2100, "DE11")];
  const ctx = { einheiten: E189, kosten: [{ bez: "Heizung" }], objekt: {} }, r = calc.nkZielVorschlaege(b, [], ctx), z = b.map(x => { const y = calc.nkMatchRegel(x, r); return y ? y.bez || y.art : null; });
  assert.deepStrictEqual(z, ["ausgabe", "Heizung", null, "mieter", "mieter", "ignorieren"]);
  assert.ok(r.every(x => x.grund));
  assert.strictEqual(calc.nkZielVorschlaege(b.slice(3, 5), [], Object.assign({ abgelehnt: new Set(["iban|DE11"]) }, ctx)).length, 0);
  assert.strictEqual(calc.nkZielVorschlaege(b.slice(3, 5), [], Object.assign({ gesehen: b.slice(3, 5).map(calc.nkUmsatzFingerprint) }, ctx)).length, 0);
  assert.strictEqual(calc.nkZielVorschlaege([b[2]], [], Object.assign({ andere: [{ typ: "iban", schluessel: "DE03", ziel: { art: "privat" } }] }, ctx)).length, 0);
  assert.deepStrictEqual(calc.nkZielVorschlaege(b, [], Object.assign({ ohneText: true }, ctx)).map(x => x.ziel.art), ["mieter", "ignorieren"]);
  assert.strictEqual(calc.nkZielVorschlaege([b[2]], [], Object.assign({ belege: [{ art: "kosten", bez: "Heizung" }] }, ctx))[0].ziel.bez, "Heizung");
});
test("US-189: überlappende Auszüge zählen nichts doppelt, geänderter Text ohne IBAN wird nachgefragt", () => {
  const a = [B189("2025-05-02", "X", "Rate Mai", -50), B189("2025-05-31", "", "Abschluss per 31.05.2025", -3)], b = [B189("2025-05-02", "X", "SEPA 4711", -50), a[1], B189("2025-06-30", "", "Abschluss per 30.06.2025", -3)], g = a.map(calc.nkUmsatzFingerprint);
  assert.deepStrictEqual(calc.nkSchonUebernommen(b, g), [false, true, false]);
  assert.deepStrictEqual(calc.nkAehnlicheBuchungen(b, g).map(x => x.i), [0]);
});
test("US-189: Ausgaben ohne Ziel kommen auf Wunsch in die Liste, beim zweiten Mal nicht doppelt", () => {
  const b = [B189("2025-05-02", "Unbekannt", "Rechnung", -50), B189("2025-05-03", "Unbekannt", "Geld", 50)];
  const e = calc.nkUmsaetzeErgaenzen([], b, [], [], [], null, true); assert.strictEqual(e.liste.length, 1); assert.strictEqual(e.offen, 1);
  assert.strictEqual(calc.nkUmsaetzeErgaenzen(e.liste, b, [], [], [], null, true).liste.length, 1);
  assert.strictEqual(calc.nkUmsaetzeErgaenzen([], b, [], [], []).liste.length, 0);
});

test("US-192: Zeitraum von Monat bis Monat", () => {
  assert.equal(calc.nkZeitraumMonate("2024-05-01", "2025-04-30"), "Mai 2024 – Apr 2025");
  assert.equal(calc.nkZeitraumMonate("2025-01-01", "2025-12-31"), "Jan – Dez 2025");
  assert.equal(calc.nkZeitraumMonate("2025-03-01", "2025-03-31"), "Mär 2025");
  assert.equal(calc.nkZeitraumMonate("", "2025-03-31"), "");
});
test("US-192: Kennung ändert sich nur mit dem Ergebnis der Abrechnung", () => {
  const d = JSON.parse(require("node:fs").readFileSync(require("node:path").join(__dirname, "lindenhof-2025.fixture.json"), "utf8")), basis = calc.nkAbrechnungsSig(d);
  const mit = f => { const x = JSON.parse(JSON.stringify(d)); f(x, x.einheiten[0].mv[0]); return calc.nkAbrechnungsSig(x) === basis; };
  assert.ok(mit(() => {}));
  assert.ok(mit((x, m) => { m.erhalten = { "2025-03": 500 }; m.bezahlt = { "2025-03": true }; m.zahlZu = "2025-06"; m.grundmiete = 999; m.email = "x@example.de"; }), "Zahlungen und Miete bleiben frei");
  assert.ok(mit(x => { x.kosten[0].belege = [{ name: "a.pdf" }]; x.einheiten[0].mv.push({ id: 999, mieter: "Alt", von: "2010-01-01", bis: "2011-01-01", vmonat: 5 }); }), "Belege und Mieter außerhalb");
  assert.ok(!mit(x => { const k = x.kosten.find(y => +y.betrag > 0); k.betrag = +k.betrag + 10; }), "Kosten");
  assert.ok(!mit((x, m) => { m.mieter = "Anders"; }), "Name");
  assert.ok(!mit((x, m) => { m.voraus = (+m.voraus || 0) + 12; m.vjahr = (+m.vjahr || 0) + 12; }), "Vorauszahlung");
  assert.ok(!mit(x => { x.zahlung = Object.assign({}, x.zahlung, { iban: "DE00 0000" }); }), "Zahlungsangaben");
});
test("US-192: Folgejahr beginnt in Arbeit", () => {
  const n = calc.nkVorjahrUebernehmen({ objekt: { von: "2025-01-01", bis: "2025-12-31", abgeschlossenAm: "2026-03-12" }, abrechnungStatus: "abgeschlossen", einheiten: [], kosten: [] });
  assert.equal(n.abrechnungStatus, "inArbeit"); assert.equal("abgeschlossenAm" in n.objekt, false);
});

test("nkParseBetrag: angehängte Einheit ändert den Wert nicht", () => {
  for (const e of ["", " kWh", "kWh", " m²", " m³", " kg", " %", " €", " EUR", " Liter", " €/kWh"]) for (const [t, w] of [["2.000", 2000], ["20.000", 20000], ["1.234.567", 1234567], ["1.234,5", 1234.5], ["12,5", 12.5], ["12.5", 12.5], ["-2.000", -2000], ["0", 0], ["7", 7]])
    assert.equal(calc.nkParseBetrag(t + e), w, t + e);
  assert.equal(calc.nkParseBetrag("600,00- €"), -600); assert.equal(calc.nkParseBetrag("2.000,- €"), 2000); assert.equal(calc.nkParseBetrag("kWh"), 0);
});
test("nkPunkteNachziehen: Ziffern löschen und einfügen hält Tausenderpunkte richtig", () => {
  const f = (alt, neu, pos) => { const r = calc.nkPunkteNachziehen(alt, neu, pos); return r && [r.text, r.pos]; };
  assert.deepEqual(f("20.000 kWh", "20.00 kWh", 5), ["2.000 kWh", 5]); // gemeldeter Fall
  assert.deepEqual(f("2.000 kWh", "2.00 kWh", 4), ["200 kWh", 3]);
  assert.deepEqual(f("20.000 kWh", "20.0005 kWh", 7), ["200.005 kWh", 7]);
  assert.deepEqual(f("1.600,00 €", "1.60,00 €", 4), ["160,00 €", 3]);
  assert.deepEqual(f("1.600,00 €", "1.60 €", 4), ["160 €", 3]);
  assert.deepEqual(f("1.234.567", "134.567", 1), null); // steht schon richtig
  assert.deepEqual(f("-1.234", "-1.23", 5), ["-123", 4]);
  assert.deepEqual(f("10.500", "0.500", 0), ["0500", 0]); assert.equal(calc.nkParseBetrag("0500"), 500); // nicht 0,5
  assert.deepEqual(f("1.234.567", "1234.567", 1), ["1234567", 1]); // nur ein Punkt gelöscht
  assert.deepEqual(f("20.000", "20.", 3), ["20", 2]);
  for (const [alt, neu] of [["20.", "20.5"], ["20.5", "20."], ["20.000", "5"], ["1.600,00", "1.600,0"], ["20.000", ""], ["", "2"], [null, "2.5"]]) assert.equal(f(alt, neu, neu.length), null, alt + " -> " + neu);
});

test("US-195: anzeigen und wieder einlesen ergibt denselben Wert, für alle Einheiten", () => {
  const W = [0]; let z = 7; for (let i = 0; i < 4000; i++) { z = (z * 48271) % 2147483647; W.push(Math.round((z % 10 ** (1 + i % 10)) * (i % 3 ? 1 : 10)) / 10 ** (i % 5)); }
  for (const e of ["", " kWh", " m²", " m³", " kg", " %", " €", " EUR", " Liter", " €/kWh", " kg CO"]) for (const w of W) for (const v of [w, -w]) {
    const f = calc.nkFmtFeld(v) + e, b = calc.nkFmtBetrag(v) + e, c = Math.round(v * 100) / 100;
    if (Math.abs(calc.nkParseBetrag(f) - v) > 1e-6 || !calc.nkZahlLesen(f).ok || Math.abs(calc.nkZahlLesen(f).wert - v) > 1e-6) assert.fail(v + " -> " + f);
    if (Math.abs(calc.nkParseBetrag(b) - c) > 0.0101 || !calc.nkZahlLesen(b).ok) assert.fail(v + " -> " + b);
  }
});
test("US-195 nkZahlLesen: Unklares ablehnen, übliche Schreibweisen annehmen, leer erkennen", () => {
  for (const t of ["ca. 2.000", "1'234,50", "2.000 kWh 2025", "1.234.56", "12.34.5", "1234.567", "1,2,3", "12-13", "1/2", "1e3", "20 5", "--5", "abc", "-", ",", ".", "1.2345,6", "kWh 5x5"]) assert.equal(calc.nkZahlLesen(t, "kWh").ok, false, t);
  for (const [t, w] of [["2.000 kWh", 2000], ["20.5", 20.5], ["1234,5", 1234.5], ["12,", 12], [",5", 0.5], ["0.125", 0.125], ["1.234", 1234], ["1 234,50 €", 1234.5], ["20 000 kWh", 20000], ["1,234.56", 1234.56], ["1,234,567", 1234567], ["600,00-", -600], ["2.000,- €", 2000], ["−5,00 EUR", -5], ["+7", 7], ["0500", 500], ["33,333 %", 33.333]]) assert.deepEqual(calc.nkZahlLesen(t), { ok: true, leer: false, wert: w }, t);
  for (const t of ["", "  ", null, "kWh", " kWh", "€"]) assert.deepEqual(calc.nkZahlLesen(t, "kWh"), { ok: true, leer: true, wert: 0 });
  assert.equal(calc.nkParseBetrag(12.345), 12.345); assert.equal(calc.nkParseBetrag(NaN), 0);
});
test("US-195: Tausendersprung, Vergleich mit dem Vorjahr, CO₂-Anteil begrenzt", () => {
  const j = calc.nkTausenderSprung; assert.deepEqual([j(20000, 20), j(20, 20000), j(20000, 2000), j(0, 5000), j(5, 5), j(-3, 3000)], [true, true, false, false, false, true]);
  const s = (menge, v, fl) => ({ einheiten: [{ id: v ? 9 : 1, name: "EG", flaeche: fl }], kosten: [{ bez: "Heizung", betrag: 3000, menge, verbrauch: { [v ? 9 : 1]: 800 } }] });
  const l = calc.nkTausenderVerdacht(s(20, false, 70), s(20000, true, 70)); assert.equal(l.length, 1); assert.match(l[0], /„Heizung“: Verbrauch 20, im Vorjahr 20\.000/);
  assert.equal(calc.nkTausenderVerdacht(s(20, false, 0.07), s(20, true, 70)).length, 1); assert.deepEqual(calc.nkTausenderVerdacht(s(20, false, 70), null), []);
  assert.equal(calc.nkPlausibilitaet(s(20, false, 70), s(20000, true, 70)).punkte.filter(p => /Tausendfache/.test(p.text)).length, 1);
  assert.equal(calc.nkCo2Vermieterprozent(20, { override: 33333 }), 100); assert.equal(calc.nkCo2Vermieterprozent(20, { override: 33.333 }), 33.333);
});

test("US-197: Ausschüttung ist keine Ausgabe, kommt nicht in die Steuerliste und wird vorgeschlagen", () => {
  const b = { datum: "2025-03-01", name: "Muster GbR", iban: "DE00000000000000000021", zweck: "Ausschüttung 2024", betrag: -500 };
  const regeln = calc.nkRegelUpsert([], b, { art: "ausschuettung" });
  assert.deepEqual(["privat", "ausschuettung", "ausgabe", "ignorieren"].map(art => calc.nkZielPrivat({ art })), [true, true, false, false]); assert.equal(calc.nkZielPrivat(null), false);
  const l = calc.nkUmsaetzeErgaenzen([], [b], regeln, [], []); assert.deepEqual([l.liste.length, l.neu, l.offen], [0, 0, 0]);
  const alt = calc.nkUmsaetzeErgaenzen([], [b], calc.nkRegelUpsert([], b, { art: "ignorieren" }), [], []); assert.equal(alt.liste.length, 1);
  assert.equal(calc.nkUmsaetzeErgaenzen(alt.liste, [], regeln, [], []).entfernt, 1);
  const p = calc.nkImportPlan([b], regeln, {}); assert.deepEqual([p.ausgaben.length, p.kosten.length, p.offen], [0, 0, 0]);
  const v = calc.nkZielVorschlaege([b], [], { einheiten: [], kosten: [], objekt: {} }); assert.equal(v.length, 1); assert.equal(v[0].ziel.art, "ausschuettung");
  assert.equal(calc.nkZielVorschlaege([Object.assign({}, b, { betrag: 500 })], [], { einheiten: [], kosten: [], objekt: {} }).length, 0);
});

test("US-198: Start der Indexmiete bestimmt den Stichtag, ohne Angabe gilt der Referenzstichtag", () => {
  const m = { id: 1, mieter: "M", mhTyp: "index", idxEinzug: "2022-09-15", idxFrequenz: 1, idxAnpassungen: [] };
  assert.equal(calc.nkIndexStichtag(m), "2023-09-15"); m.idxStart = "2023-01-01";
  assert.deepEqual([calc.nkIndexStart(m), calc.nkIndexStichtag(m), calc.nkIndexStichtag(m, 2)], ["2023-01-01", "2024-01-01", "2026-01-01"]);
  assert.equal(calc.nkIndexBasisMonat(m.idxEinzug, []), "2022-09");
  assert.equal(calc.nkMieterhoehungTermine([{ id: 1, name: "E", mv: [m] }], "2023-06-01")[0].datum, "2024-01-01");
  m.idxAnpassungen = [{ datum: "2024-01-01", neueMiete: 820 }]; m.idxFrequenz = 2; assert.equal(calc.nkIndexStichtag(m), "2027-01-01");
  m.idxStart = ""; assert.equal(calc.nkIndexStart(m), "2022-09-15"); assert.equal(calc.nkIndexStart(null), "");
});

test("US-199: Beginn nach Zugang, bestätigter Beginn und neuer Rhythmus", () => {
  const w = calc.nkIndexWirkungsdatum;
  assert.deepEqual([w("2025-01-01", "2024-10-20"), w("2025-06-01", "2025-05-10"), w("2025-01-01", "2024-11-30"), w("2025-01-01", "2024-12-01"), w("2025-01-01", "")], ["2025-01-01", "2025-07-01", "2025-01-01", "2025-02-01", "2025-01-01"]);
  const m = { mhTyp: "index", idxEinzug: "2022-09-15", idxStart: "2023-01-01", idxFrequenz: 1, idxAusgangsmiete: 800, idxAnpassungen: [] };
  m.idxBeginn = { stichtag: "2024-01-01", datum: "2024-04-01" }; assert.equal(calc.nkIndexBeginn(m), "2024-04-01");
  m.idxStart = "2023-02-01"; assert.equal(calc.nkIndexBeginn(m), "2024-02-01"); m.idxStart = "2023-01-01";
  m.idxAnpassungen = [{ datum: "2024-04-01", neueMiete: 836 }]; assert.equal(calc.nkIndexStichtag(m), "2025-01-01");
  m.idxAnpassungen[0].neuerRhythmus = true; assert.deepEqual([calc.nkIndexStichtag(m), calc.nkIndexStichtag(m, 1)], ["2025-04-01", "2026-04-01"]);
  m.idxAnpassungen.push({ datum: "2025-04-01", neueMiete: 850 }); assert.equal(calc.nkIndexStichtag(m), "2026-04-01");
});
test("US-199 nkMietentwicklung: feste Reihenfolge für Index, Staffel und einmalige Änderungen", () => {
  const Z = l => l.map(x => [x.art, x.datum, x.neu].join(" "));
  const ix = { mhTyp: "index", idxEinzug: "2022-09-15", idxAusgangsmiete: 800, idxAnpassungen: [{ datum: "2024-01-01", alteMiete: 800, neueMiete: 836, prozent: 4.5 }], chronik: [{ datum: "2024-01-01", text: "Indexmiete +4,50 % (800,00 € → 836 €, Index 2022-09→2023-11)" }, { datum: "2024-02-01", text: "Bad repariert" }] };
  assert.deepEqual(Z(calc.nkMietentwicklung(ix, {})), ["start 2022-09-15 800", "index 2024-01-01 836"]);
  assert.deepEqual(ix.chronik.map(c => calc.nkChronikInMietentwicklung(c, ix)), [true, false]);
  assert.equal(calc.nkChronikInMietentwicklung(Object.assign({ dateien: ["a.pdf"] }, ix.chronik[0]), ix), false);
  assert.equal(calc.nkChronikInMietentwicklung(Object.assign({}, ix.chronik[0], { text: ix.chronik[0].text + " mündlich besprochen" }), ix), false);
  assert.deepEqual(Z(calc.nkMietentwicklung({ mhTyp: "staffel", stafBeginn: "2024-04-01", stafEnde: "2026-04-01", stafFrequenz: 1, stafAusgangsmiete: 700, stafBetrag: 50 }, {})), ["start 2024-04-01 700", "staffel 2025-04-01 750", "staffel 2026-04-01 800"]);
  const o = { von: "2025-01-01", bis: "2025-12-31" }, e = { von: "2020-01-01", vertragGrundmiete: 600, grundmiete: 650, mieteAb: [{ ab: "2025-07", betrag: 680 }, { ab: "2025-10", betrag: 700 }], chronik: [{ datum: "2022-05-01", text: "Adhoc 600,00 € → 650,00 € (ohne Angabe)" }, { datum: "2025-06-15", text: "x", miete: { alt: 650, neu: 680, grund: "Bad", ab: "2025-07" } }] };
  assert.deepEqual(Z(calc.nkMietentwicklung(e, o)), ["start 2020-01-01 600", "einmalig 2022-05-01 650", "einmalig 2025-06-15 680", "stand 2025-10-01 700"]);
  assert.deepEqual(Z(calc.nkMietentwicklung({ von: "2020-01-01", vertragGrundmiete: 600, grundmiete: 650 }, o)), ["start 2020-01-01 600", "stand 2025-01-01 650"]);
  assert.equal(calc.nkChronikNaechsteOffene(e.chronik, "2025-08-01"), null);
});
test("US-199: vergangene Staffeln sind kein überfälliger Termin", () => {
  const e = [{ id: 1, name: "E", mv: [{ id: 1, mieter: "M", mhTyp: "staffel", stafBeginn: "2020-04-01", stafEnde: "2030-04-01", stafFrequenz: 1, stafAusgangsmiete: 700, stafBetrag: 50 }] }];
  assert.equal(calc.nkMieterhoehungTermine(e, "2025-06-01")[0].datum, "2026-04-01");
});

test("US-200: Indexmonat drei Monate vor dem Stichtag, Fristen passen zusammen", () => {
  assert.deepEqual(["2026-04-01", "2024-01-01", "2023-09-15"].map(calc.nkIndexVerwendeterMonat), ["2026-01", "2023-10", "2023-06"]);
  assert.deepEqual(calc.nkIndexFristen("2026-04-01", "2026-01"), { frist: "2026-02-28", spaeter: "2026-05-01", erscheint: "2026-02" });
  assert.deepEqual(calc.nkIndexFristen("2024-01-01", "2023-10"), { frist: "2023-11-30", spaeter: "2024-02-01", erscheint: "2023-11" }); assert.equal(calc.nkIndexFristen("", ""), null);
  for (let i = 0; i < 48; i++) { const d = calc.nkPlusMonate("2024-01-01", i), f = calc.nkIndexFristen(d, calc.nkIndexVerwendeterMonat(d)); assert.equal(f.erscheint, f.frist.slice(0, 7)); assert.equal(calc.nkIndexWirkungsdatum(d, f.frist), d); assert.equal(f.spaeter, calc.nkPlusMonate(d, 1)); }
});

test("US-201: Nebenkosten ändern sich nach dem Abrechnungszeitraum, die Abrechnung bleibt", () => {
  const o = { von: "2025-01-01", bis: "2025-12-31" }, M = x => Object.assign({ mieter: "A", von: "2020-01-01", laeuft: true, grundmiete: 800, vmonat: 150, vmonate: 12, voraus: 1800, vjahr: 1800, stellAnzahl: 0 }, x);
  const m = calc.nkVorausAendern(M(), [{ ab: "2026-02", betrag: 180 }], o);
  assert.deepEqual([calc.nkSollAm(m, "2025-12"), calc.nkSollAm(m, "2026-01"), calc.nkSollAm(m, "2026-02"), calc.nkVorausSumme(m, o), calc.nkVorausStand(m, o.bis), calc.nkVorausStand(m)], [950, 950, 980, 1800, 150, 180]);
  const alt = calc.nkVorausAendern(M({ vmonat: undefined, voraus: 1750, vmonate: 10 }), [{ ab: "2026-02", betrag: 180 }], o); assert.deepEqual([alt.voraus, alt.vmonate, calc.nkVorausSumme(alt, o)], [1750, 10, 1750]);
  const b = calc.nkVorausAendern(M(), [{ ab: "2025-07", betrag: 160 }, { ab: "2026-02", betrag: 180 }], o); assert.equal(calc.nkVorausSumme(b, o), 1860);
  calc.nkVorausAendern(b, [{ ab: "2026-02", betrag: 180 }], o); assert.equal(b.voraus, 1800);
  const f = calc.nkVorjahrUebernehmen({ objekt: o, einheiten: [{ id: 1, name: "EG", mv: [m] }], kosten: [] }).einheiten[0].mv[0]; assert.deepEqual([f.vmonat, f.vorausAb, f.voraus], [150, [{ ab: "2026-02", betrag: 180 }], 2130]);
  const fx = JSON.parse(JSON.stringify(require("./lindenhof-2025.fixture.json"))), A = () => calc.nkObjektAbrechnung(fx.einheiten, fx.kosten, fx.objekt), vor = JSON.parse(JSON.stringify(A())), bis = fx.objekt.bis.slice(0, 4);
  fx.einheiten.forEach(e => e.mv.forEach(x => calc.nkVorausAendern(x, (x.vorausAb || []).concat({ ab: +bis + 1 + "-03", betrag: 999 }), fx.objekt)));
  const S = x => JSON.stringify(x, (k, w) => k === "nkMonat" || k === "vorausAb" ? undefined : w); assert.ok(vor.einheiten.length); assert.equal(S(A()), S(vor));
  const snap = { objekt: o, einheiten: [{ name: "EG", mv: [m] }] }; assert.equal(calc.nkMvInJahr(snap, "eg", "A"), m); assert.equal(calc.nkMvInJahr(snap, "EG", "B"), null); assert.equal(calc.nkVorjahrVmonat(snap, "EG", "A"), 150);
  assert.deepEqual(calc.nkVerlauf(b, o, calc.nkMonatNK), [{ ab: "2025-01", w: 150 }]);
});
test("US-202: Stellplätze mit Gesamtpreis, Anzahl und Verlauf", () => {
  const o = { von: "2025-01-01", bis: "2025-12-31" }, A = calc.nkStellAm, alt = { stellAnzahl: 2, stellPreis: 40 };
  assert.deepEqual([A(alt, "2025-01"), A({}, "2025-01"), A({ stellAnzahl: 0, stellPreis: 40 }, "2025-01"), A({ stellAnzahl: 0, stellGesamt: 40 }, "2025-01")], [{ anzahl: 2, betrag: 80 }, { anzahl: 0, betrag: 0 }, { anzahl: 0, betrag: 0 }, { anzahl: 0, betrag: 0 }]); assert.deepEqual([A(alt, "2025-01"), A({}, "2025-01"), A({ stellAnzahl: 0, stellPreis: 40 }, "2025-01")], [{ anzahl: 2, betrag: 80 }, { anzahl: 0, betrag: 0 }, { anzahl: 0, betrag: 0 }]);
  const S = calc.nkStellSetzen; assert.deepEqual([S({ anzahl: 3, betrag: 100 }, "anzahl", 2), S({ anzahl: 3, betrag: 100 }, "anzahl", 0), S({ anzahl: 0, betrag: 0 }, "betrag", 100), S({ anzahl: 3, betrag: 100 }, "betrag", -5)], [{ anzahl: 2, betrag: 100 }, { anzahl: 0, betrag: 0 }, { anzahl: 1, betrag: 100 }, { anzahl: 3, betrag: 0 }]);
  const m = { von: "2020-01-01", laeuft: true, grundmiete: 800, vmonat: 150, vmonate: 12, voraus: 1800, stellAnzahl: 3, stellGesamt: 100, bezahlt: { "2025-06": true }, erhalten: { "2025-07": 1050, "2025-08": 1000 }, sollSnap: { "2025-07": 1050, "2025-08": 1000 } };
  calc.nkStellAendern(m, [{ ab: "2025-06", anzahl: 2, betrag: 70 }, { ab: "2026-01", anzahl: 1, betrag: 40 }]);
  assert.deepEqual(["2025-05", "2025-06", "2025-07", "2025-08", "2026-01"].map(k => calc.nkSollAm(m, k)), [1050, 1020, 1020, 1000, 990]); assert.deepEqual([m.erhalten["2025-06"], m.erhalten["2025-07"]], [1050, 1050]);
  const f = calc.nkVorjahrUebernehmen({ objekt: o, einheiten: [{ id: 1, name: "EG", mv: [m] }], kosten: [] }).einheiten[0].mv[0]; assert.deepEqual([f.stellAnzahl, f.stellGesamt, f.stellAb, f.stellPreis], [1, 40, undefined, undefined]);
  assert.deepEqual(calc.nkSollTeile(800, 0, { anzahl: 3, betrag: 100 }), [{ label: "Nettokaltmiete", betrag: 800 }, { label: "Stellplätze (3)", betrag: 100 }]);
});
