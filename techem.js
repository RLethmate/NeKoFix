/* techem.js (Ralf-Vorgabe 2026-07-10) – Techem-Abrechnungsimport: liest eine Techem-Heiz-/
   Warmwasser-/Hausnebenkostenabrechnung (PDF) client-seitig mit pdf.js und leitet daraus
   NeKoFix-Kostenarten ab. Reine Text-/Zahlen-Verarbeitung steckt in calc.js
   (nkPdfZeilenAusItems/nkTechemAbrechnungParsen, getestet); hier nur Browser-Glue: PDF laden,
   Einheiten-Zuordnung, Review-Dialog, Übernahme in state.kosten.

   Eine einzelne PDF zeigt nur die Verbrauchsmenge DIESER Einheit – für eine vollständige
   Verteilung müssen alle Einheiten-PDFs nacheinander importiert werden: der erste Import legt
   die Positionen an (Abgleich über `bez`), jeder weitere ergänzt nur `k.verbrauch[einheitId]`
   der jeweiligen Einheit bzw. aktualisiert den (objektweit identischen) Gesamtbetrag.

   Datenschutz: pdf.js liegt selbst gehostet in vendor/ und wird erst beim Import nachgeladen –
   der PDF-Inhalt wird ausschließlich lokal im Browser verarbeitet, nichts wird übertragen. */
let _techemBeleg = null; /* zuletzt geparster Beleg, bis "Übernehmen" oder "Abbrechen" */

function techemImportStarten() {
  nkLadePdfJs().catch(() => {}); /* pdf.js schon während der Dateiauswahl im Hintergrund holen */
  const inp = document.getElementById('techem_import'); if (inp) inp.click();
}
async function techemDateiGewaehlt(ev) {
  const file = (ev.target.files || [])[0]; ev.target.value = '';
  if (!file) return;
  try {
    const buf = await file.arrayBuffer();
    let lib;
    try { lib = await nkLadePdfJs(); }
    catch (e) { alert('Die PDF-Bibliothek konnte nicht geladen werden – bitte Internetverbindung prüfen und erneut versuchen.'); return; }
    /* isEvalSupported:false = offizielle Gegenmaßnahme zu CVE-2024-4367 für pdf.js < 4.2.67:
       präparierte Schriften in fremden PDFs können sonst Code im Browser ausführen. */
    const doc = await lib.getDocument({ data: new Uint8Array(buf), isEvalSupported: false }).promise;
    let zeilen = [];
    for (let p = 1; p <= doc.numPages; p++) {
      const page = await doc.getPage(p);
      const content = await page.getTextContent();
      const items = content.items.map(it => ({ str: it.str, x: it.transform[4], y: it.transform[5], w: it.width || 0 }));
      zeilen = zeilen.concat(nkPdfZeilenAusItems(items));
    }
    const beleg = nkTechemAbrechnungParsen(zeilen);
    if (!beleg.positionen.length) { alert('In dieser PDF wurden keine Kostenpositionen im Techem-Tabellenformat erkannt. Ist es eine Heiz-/Warmwasser-/Hausnebenkostenabrechnung von Techem?'); return; }
    _techemBeleg = beleg;
    techemReviewOeffnen(beleg);
  } catch (e) { alert('PDF konnte nicht gelesen werden: ' + ((e && e.message) || e)); }
}
/* Einheiten-Zuordnung per Namensabgleich (Lage bevorzugt, sonst Ihre Nutzer-Nr.) – genau EIN
   Treffer wird vorbelegt, sonst bleibt die Auswahl leer (Ralf-Entscheidung 2026-07-10:
   Namensabgleich mit Rückfrage statt Raten bei Mehrdeutigkeit). */
function techemEinheitVorschlag(beleg) { return nkTechemEinheit(beleg, state.einheiten, state.kosten); } /* US-170: auch nach dem Umbenennen */
function techemReviewOeffnen(beleg) {
  const treffer = techemEinheitVorschlag(beleg);
  const vorschlag = treffer && treffer.id;
  const kennung = beleg.lage || beleg.nutzerNr || '';
  const sel = document.getElementById('techem_einheit');
  /* Ralf-Vorgabe 2026-07-10: ohne Treffer nicht nur zur manuellen Auswahl unter den BESTEHENDEN
     Einheiten auffordern, sondern das Anlegen einer neuen Einheit mit der erkannten Techem-Kennung
     aktiv VORSCHLAGEN (als Default vorbelegt) – die bestehenden Einheiten bleiben als Alternative
     wählbar, falls die Kennung eigentlich zu einer schon vorhandenen Einheit gehört. Ohne jede
     Kennung (kein Lage/Nutzer-Nr. erkannt) bleibt der reine Auswahl-Platzhalter, da nichts zum
     Vorbenennen einer neuen Einheit da wäre.
     Fund 2026-07-10: ohne "selected" auf irgendeiner Option wählte der Browser sonst still die
     ERSTE Einheit der Liste vor – sah wie ein bewusster Vorschlag aus, obwohl keine Zuordnung
     erkannt wurde. Jetzt ist bei fehlendem Treffer immer eine Option explizit "selected". */
  const neuOption = (!vorschlag && kennung) ? '<option value="__neu__" selected>+ Neue Einheit „' + esc(kennung) + '" anlegen</option>' : '';
  const platzhalter = (!vorschlag && !kennung) ? '<option value="" selected disabled>— bitte Einheit wählen —</option>' : '';
  sel.innerHTML = neuOption + platzhalter + state.einheiten.map(e => '<option value="' + e.id + '"' + (e.id === vorschlag ? ' selected' : '') + '>' + esc(e.name) + '</option>').join('');
  const hinweis = document.getElementById('techem_hinweis');
  hinweis.textContent = treffer
    ? (treffer.art === 'verbrauch' ? 'Einheit an ihren bereits übernommenen Verbräuchen erkannt – bitte prüfen.' : 'Einheit erkannt über Techem-Kennung „' + treffer.kennung + '“ – bitte prüfen.')
    : (kennung ? 'Keine Einheit automatisch erkannt (Techem-Kennung „' + esc(kennung) + '") – neue Einheit vorgeschlagen, oder bestehende Einheit auswählen.' : 'Keine Einheit automatisch erkannt – bitte manuell wählen.');
  document.getElementById('techem_zeitraum').textContent = (beleg.von && beleg.bis) ? (fmtDatum(beleg.von) + ' – ' + fmtDatum(beleg.bis)) : '(nicht erkannt)';
  const body = document.getElementById('techem_positionen');
  /* Ralf-Vorgabe 2026-07-11: die Techem-Zeile ist eine Gleichung (Gesamtkosten : Gesamteinheiten =
     Preis je Einheit x Ihre Einheiten = Ihre Kosten) – das muss die Tabelle auch so zeigen, für
     jeden Verteilerschlüssel (nicht nur „verbrauch"), sonst wirkt die übernommene Zahl unbegründet
     und lässt sich nicht gegen die Abrechnung prüfen. */
  body.innerHTML = beleg.positionen.map(p => {
    return '<tr>' +
      '<td style="padding:3px 8px;">' + esc(p.rubrik) + '</td>' +
      '<td style="padding:3px 8px;">' + esc(p.bez) + '<br><span style="font-size:var(--fs-xs);color:var(--muted);">' + esc(SCHLUESSEL[p.schluessel] || p.schluessel) + '</span></td>' +
      '<td class="num" style="padding:3px 8px;">' + eur(p.gesamtbetrag) + '</td>' +
      '<td class="num" style="padding:3px 8px;">' + nkFmtZahl(p.gesamtmenge) + ' ' + esc(p.einheit) + '</td>' +
      '<td class="num" style="padding:3px 8px;">' + nkFmtZahl(p.preisJeEinheit) + ' EUR/' + esc(p.einheit) + '</td>' +
      '<td class="num" style="padding:3px 8px;">' + nkFmtZahl(p.ihreMenge) + ' ' + esc(p.einheit) + '</td>' +
      '<td class="num" style="padding:3px 8px;">' + eur(p.ihreKosten) + '</td>' +
      '<td style="padding:3px 8px;">' + '<span class="techem-status" data-key="' + esc(p.key) + '"></span>' + '</td>' +
      '</tr>';
  }).join('');
  techemFlaecheHinweisAktualisieren();
  techemGebaeudeHinweisAktualisieren(beleg);
  techemDoppelteZeigen(beleg);
  techemStatusAktualisieren();
  document.getElementById('techem_overlay').hidden = false;
}
/* Ralf-Vorgabe 2026-07-13: Plausi-Hinweis, solange nicht alle Einheiten der Liegenschaft importiert
   sind – jede Techem-PDF nennt die Gesamtfläche/Nutzeinheiten-Anzahl des GANZEN Gebäudes bereits auf
   dem ersten Import (nkTechemGebaeudeAbweichung), unabhängig davon, wie viele Einheiten aktuell im
   Objekt erfasst sind. Rein informativ, blockiert das Übernehmen nicht (Ralf-Entscheidung: Plausi-
   Warnung statt Sperre/Override). */
function techemGebaeudeHinweisAktualisieren(beleg) {
  const el = document.getElementById('techem_gebaeude_hinweis');
  if (!el) return;
  const abw = nkTechemGebaeudeAbweichung(beleg.positionen, state.einheiten);
  if (!abw.flaeche && !abw.einheiten) { el.innerHTML = ''; return; }
  const teile = [];
  if (abw.flaeche) teile.push('Fläche: ' + nkFmtZahl(abw.flaeche.erfasst) + ' von ' + nkFmtZahl(abw.flaeche.gesamt) + ' m² erfasst (es fehlen ca. ' + nkFmtZahl(Math.abs(abw.flaeche.fehlt)) + ' m²)');
  if (abw.einheiten) teile.push(abw.einheiten.erfasst + ' von ' + abw.einheiten.gesamt + ' Einheiten erfasst (es fehlen ' + Math.round(Math.abs(abw.einheiten.fehlt)) + ')');
  el.innerHTML = '<div class="warn-box" style="margin:0 18px 10px;"><b>⚠ Noch nicht alle Einheiten der Liegenschaft erfasst</b><br>' + teile.map(esc).join('<br>') + '<span class="warn-note">Die Techem-Abrechnung nennt Gesamtfläche/Nutzeinheiten-Anzahl der ganzen Liegenschaft – solange im Objekt „Objekt &amp; Einheiten" nicht alle Einheiten mit ihrer Fläche hinterlegt sind, weicht der Verteilerschlüssel von Techems Berechnung ab.</span></div>';
}
/* Fund 2026-07-11 (Ralf): eine schluessel="flaeche"-Position berechnet NeKoFix selbst aus der in
   „Objekt & Einheiten" hinterlegten Fläche der Ziel-Einheit (nkFactor/nkFaktorFuer), NICHT aus dem
   PDF-Wert „Ihre Einheiten" – nur wenn beide übereinstimmen, reproduziert NeKoFix Techems „Ihre
   Kosten". Dieser Hinweis zeigt VOR dem Übernehmen, ob/wie die Fläche der gewählten Einheit dadurch
   verändert würde (die eigentliche Synchronisierung passiert in techemUebernehmen). */
function techemAufEinheitWechsel() { techemFlaecheHinweisAktualisieren(); techemStatusAktualisieren(); }
/* US-170: Wurde diese Abrechnung (oder eine andere für dieselbe Einheit) schon übernommen? Dazu je Zeile, was passiert. */
function techemStatusAktualisieren() {
  const beleg = _techemBeleg || null, el = document.getElementById('techem_status_hinweis'), sel = document.getElementById('techem_einheit'); if (!beleg || !el) return;
  const einheitId = +sel.value || 0, st = nkTechemStatus(beleg, einheitId, state.objekt.techem, state.einheiten);
  const name = id => '„' + esc((state.einheiten.find(e => e.id === id) || {}).name || '?') + '“', zeit = i => i.von && i.bis ? fmtDatum(i.von) + ' – ' + fmtDatum(i.bis) : 'Zeitraum nicht erkannt';
  const teile = [];
  if (st.gleich) teile.push('<b>Diese Abrechnung ist schon übernommen</b> (Einheit ' + name(st.gleich.einheitId) + ', am ' + fmtDatum(st.gleich.am) + '). Erneutes Übernehmen zählt nichts doppelt, setzt aber von Hand geänderte Beträge auf die Werte der Abrechnung zurück.');
  else if (st.ersetzt) teile.push('<b>Für ' + name(einheitId) + ' ist schon eine andere Abrechnung übernommen</b> (' + zeit(st.ersetzt) + (st.ersetzt.mieter ? ', ' + esc(st.ersetzt.mieter) : '') + '). Ihr Verbrauch wird ersetzt, nicht addiert. Bei zwei Abrechnungen wegen eines Mieterwechsels bitte den Verbrauch danach von Hand zusammenzählen.');
  if (!st.gleich && st.zeitraum) teile.push('<b>Anderer Zeitraum:</b> Bisher eingelesen ist ' + zeit(st.zeitraum) + ', diese Abrechnung gilt für ' + zeit(beleg) + '. Beim Übernehmen werden die Gesamtkosten ersetzt.');
  /* US-171: passt der Zeitraum überhaupt zu dieser Abrechnung? */
  const o = state.objekt;
  if (beleg.von && beleg.bis && o.von && o.bis && (beleg.von !== o.von || beleg.bis !== o.bis)) teile.push(beleg.bis < o.von || beleg.von > o.bis
    ? '<b>Falsches Jahr?</b> Die Abrechnung gilt für ' + zeit(beleg) + ', geöffnet ist aber die Abrechnung ' + zeit(o) + '. Beides überschneidet sich nicht.'
    : 'Der Zeitraum der Techem-Abrechnung (' + zeit(beleg) + ') weicht vom Zeitraum dieser Abrechnung ab (' + zeit(o) + '). Bitte prüfen, welcher gelten soll (Reiter „Gebäude &amp; Einheiten“).');
  el.innerHTML = teile.length ? '<div class="warn-box" style="margin:0 18px 10px;">' + teile.join('<br>') + '</div>' : '';
  document.getElementById('techem_uebernehmen').textContent = st.gleich ? 'Erneut übernehmen' : 'Übernehmen';
  const heiz = beleg.positionen.filter(p => p.rubrik === 'Heizkosten'), mitBlock = heiz.some(p => p.schluessel === 'verbrauch'), heizSumme = heiz.reduce((s, p) => s + p.gesamtbetrag, 0);
  beleg.positionen.forEach((p, i) => {
    const block = mitBlock && p.rubrik === 'Heizkosten', k = state.kosten[nkTechemPositionIndex(state.kosten, block ? NK_TECHEM_HEIZUNG : p.key)], soll = block ? heizSumme : p.gesamtbetrag;
    let text = 'neu';
    if (k) {
      if (Math.abs((+k.betrag || 0) - soll) > 0.01) text = 'wird ersetzt (bisher ' + eur(k.betrag) + ')';
      else if (p.schluessel === 'verbrauch' && Math.abs((+(k.verbrauch || {})[einheitId] || 0) - p.ihreMenge) > 0.001) text = 'vorhanden, Verbrauch wird ergänzt';
      else text = 'vorhanden, unverändert';
    }
    const s = document.querySelectorAll('#techem_positionen .techem-status')[i]; if (s) s.textContent = text;
  });
}
/* US-170: schon erfasste Kosten, die in dieser Abrechnung stecken. Betragsgleiche sind vorgewählt, ähnliche nicht. */
function techemDoppelteZeigen(beleg) {
  const el = document.getElementById('techem_doppelt'); if (!el) return;
  ensureIds();
  const d = nkTechemDoppelte(state.kosten, nkTechemInhalt(beleg), true);
  el.innerHTML = !d.length ? '' : '<div class="warn-box" style="margin:0 18px 10px;max-height:24vh;overflow:auto;"><b>Schon erfasste Kosten, die in dieser Abrechnung stecken können</b>' +
    d.map(x => '<label style="display:flex;gap:8px;align-items:flex-start;margin-top:6px;"><input type="checkbox" style="width:auto;flex:none;margin-top:3px;" class="techem-doppelt-wahl" data-id="' + x.id + '" data-key="' + esc(x.key) + '"' + (x.sicher && !state.kosten[x.idx].techemGetrennt ? ' checked' : '') + '><span>„' + esc(x.bez) + '“ (' + eur(x.betrag) + ') mit „' + esc(x.zielBez) + '“ zusammenführen: ' + (x.betragGleich ? 'gleicher Betrag wie „' + esc(x.teil) + '“' : 'ähnliche Kostenart, Betrag weicht ab') + '</span></label>').join('') +
    '<span class="warn-note">Zusammenführen: Es gilt der Betrag aus der Abrechnung, Belege bleiben erhalten. Ohne Haken bleiben beide stehen und zählen beide.</span></div>';
}
/* Aufgabe „steckt schon in der Techem-Abrechnung“: Entscheidung abfragen. */
async function techemDoppeltFragen(kostenId) {
  const d = nkTechemDoppelte(state.kosten, state.objekt.techem).find(x => x.id === kostenId); if (!d) return;
  const wahl = await frageAuswahl('Kosten doppelt erfasst?', '„' + d.bez + '“ (' + eur(d.betrag) + ')\n' + (d.betragGleich ? 'hat denselben Betrag wie „' + d.teil + '“' : 'ähnelt „' + d.teil + '“ (' + eur(d.teilBetrag) + ')') + ' aus der Techem-Abrechnung.\n\nBeim Zusammenführen bleibt nur „' + d.zielBez + '“ mit dem Betrag aus der Abrechnung. Belege ziehen mit um.',
    [{ wert: 'zusammen', text: 'Zusammenführen', haupt: true }, { wert: 'getrennt', text: 'Nein, das sind andere Kosten' }, { wert: 'spaeter', text: 'Später entscheiden' }], 'spaeter');
  const von = state.kosten.findIndex(k => k.id === kostenId); if (wahl === 'spaeter' || von < 0) return;
  if (wahl === 'getrennt') store.setKostenFeld(von, 'techemGetrennt', true);
  else {
    const ziel = nkTechemPositionIndex(state.kosten, d.key);
    if (ziel < 0) { alert('Die Position „' + d.zielBez + '“ gibt es nicht mehr. Es wurde nichts geändert.'); return; }
    techemZusammenfuehren(von, ziel);
  }
  renderAll();
}
function techemZusammenfuehren(von, ziel) {
  const z = state.kosten[ziel], mitBeleg = (state.kosten[von].belege || []).length > 0;
  store.kostenZusammenfuehren(von, ziel);
  if (mitBeleg && typeof belegNamenAktualisierenDebounced === 'function') belegNamenAktualisierenDebounced('kosten', state.kosten.indexOf(z));
}
function techemFlaecheHinweisAktualisieren() {
  const beleg = _techemBeleg;
  const hinweisEl = document.getElementById('techem_flaeche_hinweis');
  if (!beleg || !hinweisEl) return;
  const flaechenPos = beleg.positionen.filter(p => p.schluessel === 'flaeche');
  const sel = document.getElementById('techem_einheit');
  if (!flaechenPos.length || !sel) { hinweisEl.textContent = ''; return; }
  const pdfFlaeche = flaechenPos[0].ihreMenge;
  if (!sel.value || sel.value === '__neu__') {
    hinweisEl.textContent = 'Fläche der neuen Einheit wird aus der Abrechnung übernommen: ' + nkFmtZahl(pdfFlaeche) + ' m².';
    return;
  }
  const e = state.einheiten.find(x => x.id === +sel.value);
  const aktuell = e ? (+e.flaeche || 0) : 0;
  if (!e) { hinweisEl.textContent = ''; }
  else if (!aktuell) hinweisEl.textContent = 'Fläche „' + esc(e.name) + '" ist noch nicht erfasst – wird beim Übernehmen auf ' + nkFmtZahl(pdfFlaeche) + ' m² gesetzt.';
  else if (Math.abs(aktuell - pdfFlaeche) > 0.05) hinweisEl.textContent = 'Achtung: „' + esc(e.name) + '" ist aktuell mit ' + nkFmtZahl(aktuell) + ' m² erfasst, die Abrechnung nennt ' + nkFmtZahl(pdfFlaeche) + ' m² für diese Einheit – wird beim Übernehmen aktualisiert und als unbestätigter Vorschlag markiert (blaues Eck bei „Objekt & Einheiten").';
  else hinweisEl.textContent = '';
}
function techemReviewSchliessen() { const ov = document.getElementById('techem_overlay'); if (ov) ov.hidden = true; _techemBeleg = null; }
/* Übernahme in state.kosten: bestehende Position (Abgleich über `bez` + Rubrik – Techem nutzt
   dieselbe Bezeichnung wie „30% Grundkosten"/„70% Verbrauchskosten" sowohl bei Heizung als auch
   bei Warmwasser, `bez` allein wäre also mehrdeutig und würde die falsche Position überschreiben,
   s. Fund beim Testen mit der echten Vorlage) wird aktualisiert (Gesamtbetrag/Schlüssel objektweit
   identisch, egal welche Einheiten-PDF gerade importiert wird), fehlende Position wird neu
   angelegt. Bei schluessel="verbrauch" wird zusätzlich NUR die Verbrauchsmenge DIESER Einheit
   gesetzt (k.verbrauch bleibt für andere Einheiten unangetastet – die werden über weitere Importe
   ergänzt). */
function techemPositionFinden(p) { return nkTechemPositionIndex(state.kosten, p.key); } /* US-170 */
/* Ralf-Vorgabe 2026-07-11: bereits vorhandene Werte (Mieter-Name/Vermieter/Anschrift/IBAN) NICHT
   stumm überschreiben, sondern – wie beim Vorjahres-Kosten-Übernehmen (US-90) – direkt mit dem
   neuen Wert überschreiben, aber als unbestätigten Vorschlag markieren (blaues Eck), solange der
   alte Wert nicht leer und nicht bereits identisch war. */
function techemIstAbweichenderVorschlag(alt, neu) {
  const a = String(alt || '').trim(), n = String(neu || '').trim();
  return !!a && a !== n;
}
/* Zahlen-Variante von techemIstAbweichenderVorschlag (z. B. Gesamtmenge) – mit Tolerenz statt
   exaktem String-Vergleich, da Rundungen/Formatierung sonst fälschlich als Abweichung zählen. */
function techemIstAbweichendeZahl(alt, neu, tol) {
  const a = +alt || 0, n = +neu || 0;
  return a > 0 && Math.abs(a - n) > (tol == null ? 0.05 : tol);
}
/* Welches Mietverhältnis der Einheit ist "das aktuelle" (für Mieter-Name-Vorschlag)? Bevorzugt das
   laufende (m.laeuft), sonst das mit dem größten Zeitanteil im Abrechnungszeitraum, sonst das
   letzte in der Liste. */
function techemAktiveMvIndex(einheitIdx) {
  const mvArr = (state.einheiten[einheitIdx] && state.einheiten[einheitIdx].mv) || [];
  const laeuft = mvArr.findIndex(m => m.laeuft && nkMvImZeitraum(m, state.objekt)); /* US-161: kein Einzug erst im Folgejahr */
  if (laeuft >= 0) return laeuft;
  let best = -1, bestZa = -1;
  mvArr.forEach((m, idx) => {
    const za = nkZeitanteil(m.von, nkMvEnde(m, state.objekt.bis), state.objekt.von, state.objekt.bis);
    if (za > bestZa) { bestZa = za; best = idx; }
  });
  return best >= 0 ? best : (mvArr.length - 1);
}
function techemUebernehmen() {
  const beleg = _techemBeleg; if (!beleg) return;
  const sel = document.getElementById('techem_einheit');
  ensureIds();
  const schon = nkTechemStatus(beleg, +sel.value || 0, state.objekt.techem, state.einheiten).gleich; /* US-170 */
  if (schon && sel.value !== String(schon.einheitId)) {
    if (!confirm('Diese Abrechnung ist schon der Einheit „' + state.einheiten.find(e => e.id === schon.einheitId).name + '“ zugeordnet.\n\nOK: Verbrauch dort entfernen und der gewählten Einheit zuordnen.\nAbbrechen: nichts ändern.')) return;
    state.kosten.forEach(k => { if (k.techem && k.verbrauch) delete k.verbrauch[schon.einheitId]; });
    const vorher = state.einheiten.find(e => e.id === schon.einheitId); delete vorher.techem;
    store.setObjektFeld('techem', Object.assign({}, state.objekt.techem, { importe: state.objekt.techem.importe.filter(i => i !== schon) }));
  }
  let einheitId, einheitIdx, neuAngelegteEinheit = null;
  if (sel.value === '__neu__') {
    /* Ralf-Vorgabe 2026-07-10: vorgeschlagene neue Einheit jetzt tatsächlich anlegen, statt nur zur
       Auswahl unter bestehenden Einheiten zu zwingen. addEinheit() vergibt selbst einen generischen
       Namen (z. B. "Einheit 4") – hier direkt auf die erkannte Techem-Kennung umbenennen. */
    const kennung = beleg.lage || beleg.nutzerNr || '';
    store.addEinheit();
    einheitIdx = state.einheiten.length - 1;
    store.setEinheitFeld(einheitIdx, 'name', kennung);
    neuAngelegteEinheit = state.einheiten[einheitIdx];
    einheitId = neuAngelegteEinheit.id;
  } else {
    einheitId = +sel.value;
    einheitIdx = state.einheiten.findIndex(e => e.id === einheitId);
  }
  if (!einheitId) { alert('Bitte eine Einheit auswählen.'); return; }
  const kostenVorher = state.kosten.slice(); /* US-149: für die Aufgabe „auf doppelte Positionen prüfen" */
  /* US-170: gewählte Doppelte. Fehlt die Techem-Position noch, übernimmt die vorhandene ihre Rolle (Name und Belege
     bleiben); sonst wird sie nach dem Import in die Techem-Position überführt. */
  const inhalt = nkTechemInhalt(beleg), ueberfuehren = [];
  document.querySelectorAll('.techem-doppelt-wahl:checked').forEach(c => {
    const k = state.kosten.find(x => String(x.id) === c.dataset.id), key = c.dataset.key; if (!k) return;
    delete k.techemGetrennt;
    if (nkTechemPositionIndex(state.kosten, key) < 0 && (k.typ === 'heizung') === (key === NK_TECHEM_HEIZUNG)) k.techem = key;
    else ueberfuehren.push([k, key]);
  });
  const alsTechem = (idx, key) => { const k = state.kosten[idx]; k.techem = key; delete k.betragAusBeleg; if (k.vorjahr) k.vorjahr = false; }; /* ein späterer Beleg darf den Betrag nicht mehr überschreiben */
  /* Fund 2026-07-11 (Ralf): "Ihre Kosten" einer schluessel="flaeche"-Position ergibt sich bei Techem
     aus Gesamtkosten : Gesamtfläche x Ihre Fläche. NeKoFix berechnet den Anteil dagegen selbst aus
     der in "Objekt & Einheiten" hinterlegten Fläche (nkFactor/nkFaktorFuer liest e.flaeche) – ohne
     Abgleich würde NeKoFix bei abweichender/fehlender Fläche einen anderen Betrag als die Techem-
     Abrechnung errechnen. Deshalb hier synchronisieren: leer/0 wird direkt übernommen (keine
     Markierung nötig, nichts überschrieben).
     Ralf-Vorgabe 2026-07-13: eine bereits gesetzte ABWEICHENDE Fläche wird NICHT mehr per confirm()
     abgefragt, sondern wie alle anderen Importwerte direkt gesetzt und als unbestätigter Vorschlag
     markiert (blaues Eck) – passiv statt unterbrechend, konsistent mit Mieter-Name/Vermieter-Feldern/
     Gesamtmenge. */
  const flaechenPos = beleg.positionen.filter(p => p.schluessel === 'flaeche');
  if (flaechenPos.length && einheitIdx >= 0) {
    const pdfFlaeche = flaechenPos[0].ihreMenge;
    const aktuell = +state.einheiten[einheitIdx].flaeche || 0;
    /* setEinheitFeld() erwartet für Nicht-"name"-Felder deutsches Zahlenformat (Punkt =
       Tausendertrennzeichen, Komma = Dezimal, s. nkParseBetrag) – ein roher JS-Float wie 86.1 würde
       sonst als "861" fehlinterpretiert (Punkt fälschlich als Tausendertrennzeichen entfernt).
       nkFmtZahl() erzeugt genau dieses Format und rundtripped korrekt zurück. */
    if (!aktuell) {
      store.setEinheitFeld(einheitIdx, 'flaeche', nkFmtZahl(pdfFlaeche));
    } else if (Math.abs(aktuell - pdfFlaeche) > 0.05) {
      store.setEinheitFeld(einheitIdx, 'flaeche', nkFmtZahl(pdfFlaeche));
      store.setEinheitVorschlagFeld(einheitIdx, 'flaeche', true);
    }
  }
  /* Ralf-Vorgabe 2026-07-11: Mieter-Name (+ Anrede) und Vermieter-Name/Anschrift/IBAN ebenfalls
     übernehmen – mit unbestätigtem Vorschlag (blaues Eck), falls dort schon etwas ANDERES stand. */
  if (beleg.mieterName && einheitIdx >= 0) {
    const mi = techemAktiveMvIndex(einheitIdx);
    if (mi >= 0) {
      const m = state.einheiten[einheitIdx].mv[mi];
      const vorschlag = techemIstAbweichenderVorschlag(m.mieter, beleg.mieterName);
      store.setMvFeld(einheitIdx, mi, 'mieter', beleg.mieterName);
      if (beleg.anrede) store.setMvFeld(einheitIdx, mi, 'anrede', beleg.anrede);
      store.setMvFeld(einheitIdx, mi, 'mieterVorschlag', vorschlag);
    }
  }
  const z = state.zahlung || {};
  const vermieterName = beleg.kontoinhaber || beleg.absenderName;
  if (vermieterName) {
    store.setZahlungVorschlagFeld('empfaenger', techemIstAbweichenderVorschlag(z.empfaenger, vermieterName));
    store.setZahlungFeld('empfaenger', vermieterName);
  }
  if (beleg.absenderAnschrift) {
    store.setZahlungVorschlagFeld('anschrift', techemIstAbweichenderVorschlag(z.anschrift, beleg.absenderAnschrift));
    store.setZahlungFeld('anschrift', beleg.absenderAnschrift);
  }
  if (beleg.iban) {
    store.setZahlungVorschlagFeld('iban', techemIstAbweichenderVorschlag(z.iban, beleg.iban));
    store.setZahlungFeld('iban', nkFmtIban(beleg.iban));
  }
  /* Ralf-Vorgabe 2026-07-11: die Heizkosten-Rubrik ist bei Techem in "Grundkosten"(Fläche)/
     "Verbrauchskosten"(kWh) aufgeteilt – NeKoFix bildet diese 30/70-Aufteilung dagegen INNERHALB
     eines einzelnen Heizblocks ab (typ:"heizung", nkExpandHeizSplit errechnet Grund-/
     Verbrauchsanteil selbst aus einem Prozentsatz). Die beiden Techem-Zeilen würden als generische
     Kostenarten sonst am Heizungs-Reiter (Energieart/CO2/Verbrauch-je-kWh) vorbeilaufen. Deshalb
     Sonderbehandlung NUR für Heizkosten: aus beiden Zeilen EINEN Block (Gesamtbetrag = Summe beider)
     ableiten/aktualisieren, die Grundkosten-Zeile NICHT zusätzlich als eigene Kostenart anlegen (ihre
     Fläche ist oben bereits synchronisiert).
     Ralf-Fund 2026-07-13 (Warmwasser-Umbuchung): bei Warmwasser bucht Techem "Kaltwasser für
     Warmwasser"/"Abwasser aus Warmwasser" vor dem 30/70-Split ab und rechnet sie NUR in den
     Verbrauchsanteil zurück (belegt mit Warmwasserrechnung.xlsx: 363,21 € Grundkosten + 1.251,87 €
     Verbrauchskosten = 1.615,08 € Gesamt, aber NICHT 30/70 von 1.615,08). Ein gemeinsamer Heizblock
     würde intern erneut (falsch) 30/70 vom ZUSAMMENGEFASSTEN Betrag ableiten (nkHeizGrundProzent ist
     zudem gesetzlich auf 30–50 % geklemmt, der tatsächliche Anteil hier liegt mit ~22,5 % darunter).
     Deshalb bewusst NUR Heizkosten zusammenführen – Warmwasser bleibt wie vor 2026-07-13 als zwei
     getrennte generische Kostenarten (übernimmt Techems exakte Beträge unverändert, s. Verifikation
     in der Session: 363,21×47,9/470,6 + 1.251,87×9,9/60 = 243,53 € = exakt "Ihre Warmwasserkosten").
     Kaltwasser/Betriebskosten bleiben ebenfalls unverändert generische Kostenarten. */
  function techemHeizBlockUebernehmen(rubrik, bez, co2AnteilProzent) {
    const flaeche = beleg.positionen.find(p => p.rubrik === rubrik && p.schluessel === 'flaeche');
    const verbrauch = beleg.positionen.find(p => p.rubrik === rubrik && p.schluessel === 'verbrauch');
    if (!verbrauch) return { flaeche: null, verbrauch: null };
    let hidx = nkTechemPositionIndex(state.kosten, NK_TECHEM_HEIZUNG);
    const gesamt = (flaeche ? flaeche.gesamtbetrag : 0) + verbrauch.gesamtbetrag;
    if (hidx < 0) {
      store.addKostenPos({ bez: bez, betrag: gesamt, typ: 'heizung', schluessel: 'verbrauch', einheit: verbrauch.einheit, verbrauch: {}, gesamtmenge: verbrauch.gesamtmenge });
      hidx = state.kosten.length - 1;
    } else {
      /* Ralf-Vorgabe 2026-07-13: leer/gleich (z. B. zweiter Mieter derselben Abrechnungsperiode,
         s. gesamtmenge unten) -> direkt, kein Raten nötig; abweichend (z. B. andere Periode versehentlich
         importiert) -> setzen UND als unbestätigten Vorschlag markieren, statt stillschweigend zu
         überschreiben – konsistent mit allen anderen Importwerten. */
      const altBetrag = +store.kosten(hidx).betrag || 0;
      store.setKostenFeld(hidx, 'betrag', gesamt);
      if (altBetrag && techemIstAbweichendeZahl(altBetrag, gesamt)) store.setKostenVorschlagFeld(hidx, 'betrag', true);
      /* Ralf-Vorgabe 2026-07-13: Gesamtmenge der Liegenschaft steht schon auf dem ERSTEN
         importierten Mieter-PDF (s. calc.js nkVerbrauchGesamt) – leer/0 direkt übernehmen, eine
         bereits gesetzte abweichende Gesamtmenge NICHT stumm überschreiben, sondern wie die
         Mieter-/Vermieter-Felder als unbestätigten Vorschlag markieren (blaues Eck). */
      const altGesamt = store.kosten(hidx).gesamtmenge;
      if (!altGesamt) {
        store.setKostenFeld(hidx, 'gesamtmenge', verbrauch.gesamtmenge);
      } else if (techemIstAbweichendeZahl(altGesamt, verbrauch.gesamtmenge)) {
        store.setKostenFeld(hidx, 'gesamtmenge', verbrauch.gesamtmenge);
        store.setKostenVorschlagFeld(hidx, 'gesamtmenge', true);
      }
    }
    alsTechem(hidx, NK_TECHEM_HEIZUNG);
    store.setKostenVerbrauch(hidx, einheitId, verbrauch.ihreMenge);
    /* Energieart: Ralfs Vorgabe "herausfinden, welcher Typ Heizung das ist" – aus der
       Verbrauchsanalyse-Zeile "Menge <Energieträger> in <Einheit>" abgeleitet (s. calc.js
       nkTechemEnergieartKey). Unbekannt -> nichts setzen, die bestehende Energieart-Auswahl im
       Heizung-Reiter bleibt die Abfrage (kein Raten).
       Ralf-Vorgabe 2026-07-13: abweichend von einer bereits gesetzten Energieart NICHT mehr per
       confirm() nachfragen, sondern direkt setzen und als unbestätigten Vorschlag markieren (blaues
       Eck), konsistent mit allen anderen Importwerten. */
    const key = nkTechemEnergieartKey(beleg.energietraeger, verbrauch.einheit);
    if (key) {
      const hk = store.kosten(hidx);
      if (!hk.energieart) {
        store.setKostenFeld(hidx, 'energieart', key);
      } else if (hk.energieart !== key) {
        store.setKostenFeld(hidx, 'energieart', key);
        store.setKostenVorschlagFeld(hidx, 'energieart', true);
      }
    }
    /* Gebäude-CO2 (Gesamt-kg/-Kosten), auf diesen Block entfallender Anteil: Techems eigene
       "CO2-Abgabe"-Werte als Vorschlag für die Felder, die laut Hinweistext sonst "von der
       Brennstoffrechnung" übernommen werden – leer/0 direkt setzen, abweichend bereits gepflegte
       Werte erst nach Rückfrage überschreiben. Nur fossile Brennstoffe verursachen eine CO2-Abgabe
       (nkEnergieart(...).fossil-Prüfung greift ohnehin beim Abzug selbst, s. calc.js
       nkMieterAbrechnung/nkHeizBlockMieterProzent) – hier zusätzlich: ohne Anteil (0 %) nichts setzen.
       Ralf-Fund 2026-07-13 (Rechenkette auf S.2 nachvollzogen: "Anlieferung Brennstoff 7.947,75 ./.
       CO2-Kosten Vermieter -220,08 = Verbrauch 7.727,67" – exakt der Vermieteranteil aus S.4/4):
       Techem verrechnet den Vermieteranteil an der CO2-Abgabe bereits VOR der Heizung/Warmwasser-
       Aufteilung mit dem rohen Brennstoffpreis. "Ihre Heizkosten" (und damit auch NeKoFix' importierte
       Beträge) sind also schon NETTO des Vermieteranteils. co2Informativ=true markiert das für
       nkMieterAbrechnung: CO2 wird weiterhin angezeigt/erläutert, aber NICHT zusätzlich vom
       Mieterbetrag abgezogen (sonst Doppelzählung). Gilt nur für den Techem-Import – bei manuell
       erfassten Heizkosten (ohne diese Vorverrechnung) bleibt der Abzug wie bisher aktiv.
       Ralf-Vorgabe 2026-07-13: abweichend bereits gepflegte Werte NICHT mehr per confirm()
       nachfragen, sondern direkt setzen und als unbestätigten Vorschlag markieren (blaues Eck). */
    if ((beleg.co2KgGebaeude || beleg.co2KostenGebaeude) && co2AnteilProzent > 0) {
      const hk = store.kosten(hidx);
      const aktKg = +hk.co2Kg || 0, aktKosten = +hk.co2Kosten || 0;
      const neuKg = (+beleg.co2KgGebaeude || 0) * co2AnteilProzent / 100, neuKosten = (+beleg.co2KostenGebaeude || 0) * co2AnteilProzent / 100;
      store.setKostenFeld(hidx, 'co2Kg', neuKg);
      store.setKostenFeld(hidx, 'co2Kosten', neuKosten);
      store.setKostenFeld(hidx, 'co2Informativ', true);
      if ((aktKg || aktKosten) && (Math.abs(aktKg - neuKg) > 0.5 || Math.abs(aktKosten - neuKosten) > 0.5)) {
        store.setKostenVorschlagFeld(hidx, 'co2', true);
      }
    }
    return { flaeche: flaeche, verbrauch: verbrauch };
  }
  const co2AnteilHeizung = (beleg.co2AnteilHeizungProzent !== "" && beleg.co2AnteilHeizungProzent != null) ? +beleg.co2AnteilHeizungProzent : 100;
  const heiz = techemHeizBlockUebernehmen('Heizkosten', 'Heizung', co2AnteilHeizung);
  const sonstigePositionen = beleg.positionen.filter(p => p !== heiz.flaeche && p !== heiz.verbrauch);
  sonstigePositionen.forEach(p => {
    let idx = techemPositionFinden(p);
    if (idx < 0) {
      store.addKostenPos({ bez: p.bez, betrag: p.gesamtbetrag, schluessel: p.schluessel, rubrik: p.rubrik, einheit: p.einheit, verbrauch: p.schluessel === 'verbrauch' ? {} : undefined, gesamtmenge: p.schluessel === 'verbrauch' ? p.gesamtmenge : undefined });
      idx = state.kosten.length - 1;
    } else {
      /* Ralf-Vorgabe 2026-07-13: Betrag/Schlüssel/Einheit einer bereits vorhandenen Kostenart wurden
         hier bislang stillschweigend überschrieben (keine Markierung) – jetzt wie alle anderen
         Importwerte: leer/gleich -> direkt (keine Markierung nötig), abweichend -> setzen UND als
         unbestätigten Vorschlag markieren (blaues Eck). */
      const alt = store.kosten(idx);
      const altBetrag = +alt.betrag || 0, altSchluessel = alt.schluessel, altEinheit = alt.einheit;
      store.setKostenFeld(idx, 'betrag', p.gesamtbetrag);
      if (altBetrag && Math.abs(altBetrag - p.gesamtbetrag) > 0.01) store.setKostenVorschlagFeld(idx, 'betrag', true);
      store.setKostenFeld(idx, 'schluessel', p.schluessel);
      if (altSchluessel && altSchluessel !== p.schluessel) store.setKostenVorschlagFeld(idx, 'schluessel', true);
      if (p.einheit) {
        store.setKostenFeld(idx, 'einheit', p.einheit);
        if (altEinheit && altEinheit !== p.einheit) store.setKostenVorschlagFeld(idx, 'einheit', true);
      }
      /* s. Kommentar bei der Heizblock-Übernahme oben: gleiches Muster für Kaltwasser-/
         Warmwasser-Positionen (Kubikmeter), die ebenfalls schluessel="verbrauch" mit Techem-
         Gesamtmenge liefern. */
      if (p.schluessel === 'verbrauch') {
        const alt = store.kosten(idx).gesamtmenge;
        if (!alt) {
          store.setKostenFeld(idx, 'gesamtmenge', p.gesamtmenge);
        } else if (techemIstAbweichendeZahl(alt, p.gesamtmenge)) {
          store.setKostenFeld(idx, 'gesamtmenge', p.gesamtmenge);
          store.setKostenVorschlagFeld(idx, 'gesamtmenge', true);
        }
      }
    }
    alsTechem(idx, p.key);
    if (p.schluessel === 'verbrauch') store.setKostenVerbrauch(idx, einheitId, p.ihreMenge);
  });
  ensureIds();
  ueberfuehren.forEach(([k, key]) => { const von = state.kosten.indexOf(k), ziel = nkTechemPositionIndex(state.kosten, key); if (von >= 0 && ziel >= 0) techemZusammenfuehren(von, ziel); });
  if (nkTechemKennung(beleg) !== '|') state.einheiten[einheitIdx].techem = nkTechemKennung(beleg);
  const fp = nkTechemFingerprint(beleg), heute = new Date(), am = heute.getFullYear() + '-' + String(heute.getMonth() + 1).padStart(2, '0') + '-' + String(heute.getDate()).padStart(2, '0');
  store.setObjektFeld('techem', { positionen: inhalt.positionen, teile: inhalt.teile, importe: ((state.objekt.techem || {}).importe || []).filter(i => i.fp !== fp && i.einheitId !== einheitId).concat({ fp, einheitId, von: beleg.von, bis: beleg.bis, mieter: beleg.mieterName || '', am }) });
  if (typeof finalizeVorjahrWennFertig === 'function') finalizeVorjahrWennFertig();
  const einheitName = (state.einheiten.find(e => e.id === einheitId) || {}).name || '?';
  const anzahl = sonstigePositionen.length + (heiz.verbrauch ? 1 : 0);
  techemReviewSchliessen();
  /* renderEinheiten() rendert auch Mieter & Vertrag mit (macht eine evtl. neu angelegte Einheit
     dort sofort sichtbar); renderKosten()/renderHeizung() separat, da renderEinheiten() diese Reiter
     nicht mitzieht; fillObjektKopf() aktualisiert Vermieter & Zahlungsangaben (inkl. Vorschlag-Eck). */
  if (typeof renderEinheiten === 'function') renderEinheiten();
  if (typeof renderKosten === 'function') renderKosten();
  if (typeof renderHeizung === 'function') renderHeizung();
  if (typeof fillObjektKopf === 'function') fillObjektKopf();
  if (typeof updateSaveStatus === 'function') updateSaveStatus();
  /* US-149: statt eines Hinweisfensters, dessen Inhalt nach dem Schließen verloren war, landet alles Offene
     als Aufgabe am Objekt. Abweichende Importwerte (blaue Ecken) leitet nkAufgaben() selbst ab. */
  ensureIds();
  const einheit = state.einheiten.find(e => e.id === einheitId), mvIdx = techemAktiveMvIndex(einheitIdx), mv = einheit && einheit.mv[mvIdx];
  const aufg = [], neu = (art, text, step, ziel, pruef) => aufg.push(Object.assign({ id: 'techem-' + einheitId + '-' + art, text: text, step: step, erledigt: false }, ziel ? { ziel: ziel } : {}, pruef ? { pruef: pruef } : {}));
  const E = 'Einheit „' + einheitName + '“: ';
  if (!(+einheit.flaeche > 0)) neu('flaeche', E + 'Fläche eintragen', 0, { art: 'einheit', id: einheitId }, 'flaeche');
  if (neuAngelegteEinheit) neu('personen', E + 'Personenzahl prüfen (vorbelegt mit ' + (+einheit.personen || 0) + ')', 0, { art: 'einheit', id: einheitId });
  if (mv && !String(mv.mieter || '').trim()) neu('name', E + 'Mieternamen eintragen', 7, { art: 'mieter', id: mv.id }, 'mieter');
  if (mv && neuAngelegteEinheit) neu('vertrag', E + 'Mietzeit, Miete und Vorauszahlung eintragen', 7, { art: 'mieter', id: mv.id });
  const heizBlock = heiz.verbrauch && state.kosten[nkTechemPositionIndex(state.kosten, NK_TECHEM_HEIZUNG)];
  if (heizBlock && !heizBlock.energieart) neu('energieart', 'Heizung: Energieart auswählen', 2, { art: 'kosten', id: heizBlock.id }, 'energieart');
  neu('abgleich', E + anzahl + ' übernommene Kostenpositionen mit der Techem-Abrechnung vergleichen', 3);
  /* US-170: erkannte Doppelte meldet nkAufgaben() einzeln; hier nur, was sich nicht zuordnen ließ. */
  const erkannt = new Set(nkTechemDoppelte(state.kosten, state.objekt.techem, true).map(d => d.id));
  const rest = kostenVorher.filter(k => state.kosten.includes(k) && !k.techem && !k.ausgeschlossen && !erkannt.has(k.id));
  if (rest.length) neu('doppelt', 'Kosten: prüfen, ob schon in der Techem-Abrechnung enthalten: ' + rest.map(k => k.bez).join(', '), 3);
  /* Beim erneuten Einlesen derselben Abrechnung bleiben erledigte Aufgaben erledigt. */
  store.addAufgaben(schon ? aufg.filter(a => !(state.objekt.aufgaben || []).some(b => b.id === a.id)) : aufg);
  ui.navAufgabenOpen = true; renderNavPlausi();
  const offen = nkAufgaben(state).filter(a => !a.erledigt).length;
  alert(anzahl + ' Kostenpositionen aus der Techem-Abrechnung ' + (schon ? 'abgeglichen, nichts doppelt gezählt' : 'übernommen') + ' (Einheit „' + einheitName + '“).\n\nWas noch zu tun ist, steht links unter „Aufgaben“ (' + offen + ' offen) und bleibt dort, bis es erledigt ist.');
}
