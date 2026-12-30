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
  const zt = nkTechemZeit(beleg), spanne = z => fmtDatum(z.von) + ' – ' + fmtDatum(z.bis);
  document.getElementById('techem_zeitraum').textContent = (zt.von && zt.bis) ? spanne(zt) + (zt.von !== beleg.von || zt.bis !== beleg.bis ? ' (Haus: ' + spanne(beleg) + ')' : '') : '(nicht erkannt)';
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
  techemMieterZeigen();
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
function techemAufEinheitWechsel() { techemFlaecheHinweisAktualisieren(); techemMieterZeigen(); techemStatusAktualisieren(); }
/* US-183: Beim Wählen der Einheit gleich klären, zu welchem Mieter die Abrechnung gehört und ob seine Mietzeit stimmt. Der
   Abrechnungszeitraum des Objekts bleibt immer unverändert. */
function _techemZiel() { const v = document.getElementById('techem_einheit').value, ei = state.einheiten.findIndex(e => e.id === +v), e = state.einheiten[ei];
  return v === '__neu__' ? { e: { mv: [neuesMv()] }, aktiv: 0 } : { e: e, aktiv: e ? techemAktiveMvIndex(ei) : -1 }; }
function techemMieterZeigen() {
  const box = document.getElementById('techem_mieter'), z = _techemZiel(), x = z.e ? nkTechemMieter(_techemBeleg, z.e, state.objekt, z.aktiv) : null; box.innerHTML = '';
  if (!x || (!x.zeit && (x.art === 'ohne' || x.art === 'gleich' || x.art === 'leer'))) { if (x && x.art === 'leer') box.innerHTML = '<p class="hint" style="margin:0 18px 8px;">Mieter „' + esc(x.name) + '“ wird eingetragen.</p>'; return; }
  const m = z.e.mv[x.mi], alt = '„' + esc(m.mieter) + '“', neu = '„' + esc(x.name) + '“', sp = (a, b) => fmtDatum(a) + ' – ' + fmtDatum(b), leer = x.art === 'leer';
  const behalten = ((state.objekt.techem || {}).behalten || {})['mieter|' + m.id] === JSON.stringify(x.name);
  const radio = (w, t) => '<label class="tm-zeile"><input type="radio" name="tm_wahl" value="' + w + '"' + (w === 'behalten' && behalten ? ' checked' : '') + ' onchange="techemMieterWahl()"> <span>' + t + '</span></label>';
  const zeit = (id, wer, d) => '<div class="tm-zeile"><b>' + wer + '</b><input type="date" id="tm_' + id + '_von" aria-label="' + wer + ' von" value="' + esc(d.von) + '"> – <input type="date" id="tm_' + id + '_bis" aria-label="' + wer + ' bis" value="' + esc(d.bis) + '"></div>';
  box.innerHTML = '<div class="warn-box tm-box" id="tm_box">' +
    (x.art === 'anders' ? '<b>Welcher Mieter gilt?</b> Eingetragen ist ' + alt + ', die Abrechnung nennt ' + neu + '.' +
      radio('behalten', alt + ' behalten') + radio('techem', 'In ' + neu + ' umbenennen (dieselbe Person)') + radio('beide', 'Beide: Mieterwechsel in dieser Wohnung') +
      '<div id="tm_beide" hidden>' + zeit('alt', alt, x.beide.alt) + zeit('neu', neu, x.beide.neu) + '</div>' : leer ? 'Mieter ' + neu + ' wird eingetragen.' : '') +
    (x.zeit ? '<div id="tm_zeitbox"><b>Mietzeit prüfen:</b> Die Abrechnung gilt für ' + sp(x.von, x.bis) + ', eingetragen ist ' + sp(x.zeit.von, x.zeit.bis) + '.<label class="tm-zeile"><input type="checkbox" id="tm_zeit"' + (leer ? ' checked' : '') + '> <span>Mietzeit auf ' + sp(x.von, x.bis) + ' ändern</span></label></div>' : '') +
    '<p class="wx-rot" id="tm_fehler" role="alert"></p></div>';
}
function techemMieterWahl() { const w = (document.querySelector('[name=tm_wahl]:checked') || {}).value, b = document.getElementById('tm_beide'), t = document.getElementById('tm_zeitbox'); if (b) b.hidden = w !== 'beide'; if (t) t.hidden = w === 'beide'; document.getElementById('tm_fehler').textContent = ''; }
/* Liest die Antwort. null = es fehlt etwas (Meldung steht im Dialog). */
function techemMieterLesen() {
  const z = _techemZiel(), x = z.e ? nkTechemMieter(_techemBeleg, z.e, state.objekt, z.aktiv) : null; if (!x) return { wahl: '' };
  const wert = id => (document.getElementById(id) || {}).value || '', wahl = x.art === 'anders' ? (document.querySelector('[name=tm_wahl]:checked') || {}).value : x.art;
  const fehlt = t => { document.getElementById('tm_fehler').textContent = t; document.getElementById('tm_box').scrollIntoView({ block: 'center' }); const el = document.querySelector('#tm_box input'); if (el) el.focus(); return null; };
  if (!wahl) return fehlt('Bitte auswählen, welcher Mieter gilt.');
  const erg = { wahl: wahl, name: x.name, mi: x.mi, o: state.objekt };
  if (wahl === 'beide') { erg.alt = { von: wert('tm_alt_von'), bis: wert('tm_alt_bis') }; erg.neu = { von: wert('tm_neu_von'), bis: wert('tm_neu_bis') };
    if (![erg.alt, erg.neu].every(d => nkDatum(d.von) && nkDatum(d.bis))) return fehlt('Bitte für beide Mieter Beginn und Ende eintragen.');
    if ([erg.alt, erg.neu].some(d => d.bis < d.von)) return fehlt('Ein Ende liegt vor dem Beginn.'); }
  else if ((document.getElementById('tm_zeit') || {}).checked) erg.zeit = { von: x.von, bis: x.bis, ist: x.zeit };
  if (erg.alt || erg.zeit) { const probe = nkClone(z.e), vorher = nkUeberlappungTageEinheit(probe, state.objekt.bis); techemMieterAnwenden(probe, erg);
    if (nkUeberlappungTageEinheit(probe, state.objekt.bis) > vorher) return fehlt('Diese Mietzeiten überschneiden sich in der Wohnung. Bitte die Daten prüfen.'); }
  return erg;
}
/* Schreibt die Antwort in die Einheit e und liefert das Mietverhältnis der Abrechnung. */
function techemMieterAnwenden(e, w, anrede) {
  const m = e.mv[w.mi]; if (!m) return null;
  /* bis zum Ende des Abrechnungszeitraums = Vertrag läuft weiter wie bisher */
  const zeitSetzen = (x, von, bis) => { x.von = von; if (bis !== nkMvEnde(x, w.o.bis)) { x.bis = bis; x.laeuft = false; } mvMonateNachziehen(x); };
  if (w.wahl === 'beide') {
    zeitSetzen(m, w.alt.von, w.alt.bis);
    const n = Object.assign(neuesMv(), { mieter: w.name, von: w.neu.von, bis: w.neu.bis, laeuft: w.neu.bis >= w.o.bis }); if (anrede) n.anrede = anrede;
    n.vmonate = nkMvMonate(n, w.o) || 0; e.mv.push(n); e.mv.sort((a, b) => String(a.von || '').localeCompare(String(b.von || ''))); return n;
  }
  if (w.wahl === 'leer' || w.wahl === 'techem') { m.mieter = w.name; if (anrede) m.anrede = anrede; delete m.mieterVorschlag; }
  else if (w.wahl === 'gleich' && anrede && !m.anrede) m.anrede = anrede;
  if (w.zeit) zeitSetzen(m, w.zeit.ist.von === w.zeit.von ? m.von : w.zeit.von, w.zeit.bis);
  return m;
}
/* US-170: Wurde diese Abrechnung (oder eine andere für dieselbe Einheit) schon übernommen? Dazu je Zeile, was passiert. */
function techemStatusAktualisieren() {
  const beleg = _techemBeleg || null, el = document.getElementById('techem_status_hinweis'), sel = document.getElementById('techem_einheit'); if (!beleg || !el) return;
  const einheitId = +sel.value || 0, st = nkTechemStatus(beleg, einheitId, state.objekt.techem, state.einheiten);
  const name = id => '„' + esc((state.einheiten.find(e => e.id === id) || {}).name || '?') + '“', zeit = i => i.von && i.bis ? fmtDatum(i.von) + ' – ' + fmtDatum(i.bis) : 'Zeitraum nicht erkannt';
  const teile = [];
  if (st.gleich) teile.push('<b>Diese Abrechnung ist schon übernommen</b> (Einheit ' + name(st.gleich.einheitId) + ', am ' + fmtDatum(st.gleich.am) + '). Erneutes Übernehmen zählt nichts doppelt. Weichen deine Angaben ab, wirst du vorher gefragt.');
  else if (st.ersetzt) teile.push('<b>Für ' + name(einheitId) + ' ist schon eine andere Abrechnung für dieselbe Zeit übernommen</b> (' + zeit(nkTechemZeit(st.ersetzt)) + (st.ersetzt.mieter ? ', ' + esc(st.ersetzt.mieter) : '') + '). Ihr Verbrauch wird ersetzt, nicht addiert.');
  else if (st.dazu) teile.push('<b>Weitere Abrechnung für ' + name(einheitId) + '</b> (bisher ' + zeit(nkTechemZeit(st.dazu)) + (st.dazu.mieter ? ', ' + esc(st.dazu.mieter) : '') + '). Der Verbrauch wird addiert.');
  const mz = nkTechemZeit(beleg), imJahr = mz.von && mz.bis && mz.von >= state.objekt.von && mz.bis <= state.objekt.bis; /* US-183: Teil des Jahres ist kein Widerspruch, die Mietzeit prüft techemMieterZeigen */
  if (!st.gleich && st.zeitraum && !imJahr) teile.push('<b>Anderer Zeitraum:</b> Bisher eingelesen ist ' + zeit(st.zeitraum) + ', diese Abrechnung gilt für ' + zeit(beleg) + '. Weichen die Gesamtkosten ab, wirst du vor dem Übernehmen gefragt.');
  /* US-171: passt der Zeitraum überhaupt zu dieser Abrechnung? */
  const o = state.objekt;
  if (!imJahr && beleg.von && beleg.bis && o.von && o.bis && (beleg.von !== o.von || beleg.bis !== o.bis)) teile.push(beleg.bis < o.von || beleg.von > o.bis
    ? '<b>Falsches Jahr?</b> Die Abrechnung gilt für ' + zeit(beleg) + ', geöffnet ist aber die Abrechnung ' + zeit(o) + '. Beides überschneidet sich nicht.'
    : 'Der Zeitraum der Techem-Abrechnung (' + zeit(beleg) + ') weicht vom Zeitraum dieser Abrechnung ab (' + zeit(o) + '). Bitte prüfen, welcher gelten soll (Reiter „Gebäude &amp; Einheiten“).');
  el.innerHTML = teile.length ? '<div class="warn-box" style="margin:0 18px 10px;">' + teile.join('<br>') + '</div>' : '';
  document.getElementById('techem_uebernehmen').textContent = st.gleich ? 'Erneut übernehmen' : 'Übernehmen';
  const danach = nkTechemImporteErgaenzen((state.objekt.techem || {}).importe, state.kosten, { fp: nkTechemFingerprint(beleg), einheitId, von: beleg.von, bis: beleg.bis, nvon: beleg.nvon, nbis: beleg.nbis, mengen: nkTechemMengen(beleg) });
  const heiz = beleg.positionen.filter(p => p.rubrik === 'Heizkosten'), mitBlock = heiz.some(p => p.schluessel === 'verbrauch'), heizSumme = heiz.reduce((s, p) => s + p.gesamtbetrag, 0);
  beleg.positionen.forEach((p, i) => {
    const block = mitBlock && p.rubrik === 'Heizkosten', k = state.kosten[nkTechemPositionIndex(state.kosten, block ? NK_TECHEM_HEIZUNG : p.key)], soll = block ? heizSumme : p.gesamtbetrag;
    let text = 'neu';
    if (k) {
      if (Math.abs((+k.betrag || 0) - soll) > 0.01) text = (k.vorjahr ? 'ersetzt den Vorjahreswert ' : 'weicht ab, bisher ') + eur(k.betrag);
      else if (p.schluessel === 'verbrauch' && Math.abs((+(k.verbrauch || {})[einheitId] || 0) - nkTechemVerbrauch(danach, einheitId, block ? NK_TECHEM_HEIZUNG : p.key)) > 0.001) text = 'vorhanden, Verbrauch wird ergänzt';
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
  else if (Math.abs(aktuell - pdfFlaeche) > 0.05) hinweisEl.textContent = 'Achtung: „' + esc(e.name) + '" ist aktuell mit ' + nkFmtZahl(aktuell) + ' m² erfasst, die Abrechnung nennt ' + nkFmtZahl(pdfFlaeche) + ' m² für diese Einheit – beim Übernehmen wirst du gefragt, welcher Wert gilt.';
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
/* US-181: Weicht die Abrechnung von eingetragenen Angaben ab, entscheidet der Nutzer VOR dem Übernehmen (bis dahin wurde sofort
   überschrieben und nur mit einer blauen Ecke markiert, der alte Wert war weg). Was er behält, merkt sich objekt.techem.behalten je
   Techem-Wert, damit dieselbe Frage nicht bei jeder weiteren Einheit kommt; beim erneuten Einlesen derselben Abrechnung wird neu gefragt.
   Rückgabe { behalten: {key: Techem-Wert}, entschieden: Set der gefragten Schlüssel } oder null bei Abbruch. */
function techemWertText(art, v) {
  return art === 'eur' ? eur(v) : art === 'qm' ? nkFmtZahl(v) + ' m²' : art === 'menge' ? nkFmtZahl(v) : art === 'schluessel' ? (SCHLUESSEL[v] || v)
    : art === 'energie' ? nkEnergieart(v).label : art === 'co2' ? nkFmtZahl(v.kg) + ' kg, ' + eur(v.kosten) : v;
}
async function techemAbweichungenKlaeren(beleg, einheit, erneut) {
  const behalten = Object.assign({}, (state.objekt.techem || {}).behalten), merk = a => JSON.stringify(a.neu);
  const alle = nkTechemAbweichungen(beleg, state, einheit), fragen = alle.filter(a => erneut || behalten[a.key] !== merk(a));
  const erg = { behalten: behalten, entschieden: new Set(alle.map(a => a.key)) };
  if (!fragen.length) return erg;
  const setze = (a, b) => { if (b) behalten[a.key] = merk(a); else delete behalten[a.key]; };
  const zeile = a => a.name + '\nbisher: ' + techemWertText(a.art, a.alt) + '\nTechem: ' + techemWertText(a.art, a.neu);
  const frage = (l, einzeln) => frageAuswahl('Eingetragene Angaben behalten?', (l.length === 1 ? 'Die Techem-Abrechnung nennt einen anderen Wert:' : 'Die Techem-Abrechnung nennt andere Werte:') + '\n\n' + l.map(zeile).join('\n\n'),
    [{ wert: 'behalten', text: l.length === 1 ? 'Bisherigen Wert behalten' : 'Alle bisherigen Werte behalten', haupt: true }, { wert: 'techem', text: l.length === 1 ? 'Wert aus der Abrechnung nehmen' : 'Alle Werte aus der Abrechnung nehmen' }]
      .concat(einzeln ? [{ wert: 'einzeln', text: 'Einzeln entscheiden' }] : [], [{ wert: 'abbruch', text: 'Abbrechen, nichts übernehmen' }]), 'abbruch');
  const w = await frage(fragen, fragen.length > 1); if (w === 'abbruch') return null;
  if (w !== 'einzeln') { fragen.forEach(a => setze(a, w === 'behalten')); return erg; }
  for (const a of fragen) { const x = await frage([a], false); if (x === 'abbruch') return null; setze(a, x === 'behalten'); }
  return erg;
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
async function techemUebernehmen() {
  const beleg = _techemBeleg; if (!beleg) return;
  const sel = document.getElementById('techem_einheit');
  ensureIds();
  if (!sel.value) { alert('Bitte eine Einheit auswählen.'); return; }
  const mieter = techemMieterLesen(); if (!mieter) return; /* US-183 */
  const schon = nkTechemStatus(beleg, +sel.value || 0, state.objekt.techem, state.einheiten).gleich; /* US-170 */
  if (schon && sel.value !== String(schon.einheitId)) {
    if (!confirm('Diese Abrechnung ist schon der Einheit „' + state.einheiten.find(e => e.id === schon.einheitId).name + '“ zugeordnet.\n\nOK: Verbrauch dort entfernen und der gewählten Einheit zuordnen.\nAbbrechen: nichts ändern.')) return;
  }
  const zielE = state.einheiten.find(e => e.id === +sel.value);
  const klar = await techemAbweichungenKlaeren(beleg, zielE, !!schon); /* US-181 */
  if (!klar || _techemBeleg !== beleg) return;
  /* nimm: Wert aus der Abrechnung schreiben? (leeres Feld oder so entschieden); unklar: ohne Rückfrage geändert, also markieren */
  const nimm = key => !(klar.entschieden.has(key) && key in klar.behalten), unklar = key => !klar.entschieden.has(key);
  if (schon && sel.value !== String(schon.einheitId)) {
    const rest = nkTechemImporteErgaenzen(state.objekt.techem.importe, state.kosten).filter(i => i.fp !== schon.fp);
    state.kosten.forEach((k, i) => { if (k.techem && k.verbrauch) store.setKostenVerbrauch(i, schon.einheitId, nkTechemVerbrauch(rest, schon.einheitId, k.techem)); });
    const vorher = state.einheiten.find(e => e.id === schon.einheitId); delete vorher.techem;
    store.setObjektFeld('techem', Object.assign({}, state.objekt.techem, { importe: rest }));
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
  const fp = nkTechemFingerprint(beleg), heute = new Date(), am = heute.getFullYear() + '-' + String(heute.getMonth() + 1).padStart(2, '0') + '-' + String(heute.getDate()).padStart(2, '0');
  /* US-183: Abrechnungen für verschiedene Zeiten derselben Einheit (Mieterwechsel) zählen zusammen */
  const importe = nkTechemImporteErgaenzen((state.objekt.techem || {}).importe, state.kosten, { fp, einheitId, von: beleg.von, bis: beleg.bis, nvon: beleg.nvon, nbis: beleg.nbis, mieter: beleg.mieterName || '', am, mengen: nkTechemMengen(beleg) });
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
  /* US-181: vorhandene Position: gleiche Werte bleiben, abweichende nur, wenn so entschieden. Ohne Rückfrage geändert wird nur beim
     angehakten Zusammenführen (dort gilt laut Hinweis der Betrag der Abrechnung); das markiert eine blaue Ecke. */
  const techemBetragSetzen = (idx, key, betrag) => { const k = store.kosten(idx), alt = +k.betrag || 0, abw = alt && !k.vorjahr && Math.abs(alt - betrag) > 0.01;
    if (nimm('betrag|' + key)) store.setKostenBetrag(idx, betrag, 'techem', { pruefen: abw ? unklar('betrag|' + key) : undefined }); };
  const techemWertSetzen = (idx, feld, wert, key) => { const alt = store.kosten(idx)[feld], gleich = typeof wert === 'number' ? Math.abs((+alt || 0) - wert) <= 0.05 : alt === wert;
    if (gleich || !nimm(key)) return;
    store.setKostenFeld(idx, feld, wert); if (alt) store.setKostenVorschlagFeld(idx, feld, unklar(key)); };
  const alsTechem = (idx, key) => { const k = state.kosten[idx]; k.techem = key; };
  /* Fund 2026-07-11 (Ralf): "Ihre Kosten" einer schluessel="flaeche"-Position ergibt sich bei Techem
     aus Gesamtkosten : Gesamtfläche x Ihre Fläche. NeKoFix berechnet den Anteil dagegen selbst aus
     der in "Objekt & Einheiten" hinterlegten Fläche (nkFactor/nkFaktorFuer liest e.flaeche) – ohne
     Abgleich würde NeKoFix bei abweichender/fehlender Fläche einen anderen Betrag als die Techem-
     Abrechnung errechnen. Deshalb hier synchronisieren: leer/0 wird direkt übernommen (keine
     Markierung nötig, nichts überschrieben).
     US-181: eine abweichende Fläche wird nur nach Rückfrage ersetzt. */
  const flaechenPos = beleg.positionen.filter(p => p.schluessel === 'flaeche');
  if (flaechenPos.length && einheitIdx >= 0) {
    const pdfFlaeche = flaechenPos[0].ihreMenge;
    const aktuell = +state.einheiten[einheitIdx].flaeche || 0;
    /* setEinheitFeld() erwartet für Nicht-"name"-Felder deutsches Zahlenformat (Punkt =
       Tausendertrennzeichen, Komma = Dezimal, s. nkParseBetrag) – ein roher JS-Float wie 86.1 würde
       sonst als "861" fehlinterpretiert (Punkt fälschlich als Tausendertrennzeichen entfernt).
       nkFmtZahl() erzeugt genau dieses Format und rundtripped korrekt zurück. */
    if (!aktuell || (Math.abs(aktuell - pdfFlaeche) > 0.05 && nimm('flaeche|' + einheitId))) {
      store.setEinheitFeld(einheitIdx, 'flaeche', nkFmtZahl(pdfFlaeche));
      if (state.einheiten[einheitIdx].vorschlag) store.setEinheitVorschlagFeld(einheitIdx, 'flaeche', false);
    }
  }
  const belegMv = mieter.wahl ? techemMieterAnwenden(state.einheiten[einheitIdx], mieter, beleg.anrede) : null; /* US-183 */
  ensureIds(); commit();
  if (belegMv && mieter.wahl === 'behalten') klar.behalten['mieter|' + belegMv.id] = JSON.stringify(mieter.name);
  /* Vermieter-Name/Anschrift/IBAN: leere Felder füllen, abweichende nur nach Rückfrage (US-181). */
  const z = state.zahlung || {};
  [['empfaenger', beleg.kontoinhaber || beleg.absenderName], ['anschrift', beleg.absenderAnschrift], ['iban', nkFmtIban(beleg.iban)]].forEach(([feld, neuerWert]) => {
    if (!neuerWert || !(String(z[feld] || '').trim() === '' || (klar.entschieden.has(feld) && nimm(feld)))) return;
    store.setZahlungFeld(feld, neuerWert);
    if (z.vorschlag && z.vorschlag[feld]) store.setZahlungVorschlagFeld(feld, false);
  });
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
  function techemHeizBlockUebernehmen(rubrik, bez) {
    const flaeche = beleg.positionen.find(p => p.rubrik === rubrik && p.schluessel === 'flaeche');
    const verbrauch = beleg.positionen.find(p => p.rubrik === rubrik && p.schluessel === 'verbrauch');
    if (!verbrauch) return { flaeche: null, verbrauch: null };
    let hidx = nkTechemPositionIndex(state.kosten, NK_TECHEM_HEIZUNG);
    const gesamt = (flaeche ? flaeche.gesamtbetrag : 0) + verbrauch.gesamtbetrag;
    if (hidx < 0) {
      store.addKostenPos({ bez: bez, betrag: gesamt, typ: 'heizung', schluessel: 'verbrauch', einheit: verbrauch.einheit, verbrauch: {}, gesamtmenge: verbrauch.gesamtmenge });
      hidx = state.kosten.length - 1;
    } else {
      techemBetragSetzen(hidx, NK_TECHEM_HEIZUNG, gesamt);
      techemWertSetzen(hidx, 'gesamtmenge', verbrauch.gesamtmenge, 'gesamtmenge|' + NK_TECHEM_HEIZUNG);
    }
    alsTechem(hidx, NK_TECHEM_HEIZUNG);
    store.setKostenVerbrauch(hidx, einheitId, nkTechemVerbrauch(importe, einheitId, NK_TECHEM_HEIZUNG));
    /* Energieart: Ralfs Vorgabe "herausfinden, welcher Typ Heizung das ist" – aus der
       Verbrauchsanalyse-Zeile "Menge <Energieträger> in <Einheit>" abgeleitet (s. calc.js
       nkTechemEnergieartKey). Unbekannt -> nichts setzen, die bestehende Energieart-Auswahl im
       Heizung-Reiter bleibt die Abfrage (kein Raten).
       Eine abweichende, schon gesetzte Energieart wird nur nach Rückfrage ersetzt (US-181). */
    const key = nkTechemEnergieartKey(beleg.energietraeger, verbrauch.einheit);
    if (key) techemWertSetzen(hidx, 'energieart', key, 'energieart');
    /* Gebäude-CO2 (Gesamt-kg/-Kosten), auf diesen Block entfallender Anteil: Techems eigene
       "CO2-Abgabe"-Werte als Vorschlag für die Felder, die laut Hinweistext sonst "von der
       Brennstoffrechnung" übernommen werden – leer/0 direkt setzen, abweichend bereits gepflegte
       Werte erst nach Rückfrage überschreiben (US-181). Nur fossile Brennstoffe verursachen eine CO2-Abgabe
       (nkEnergieart(...).fossil-Prüfung greift ohnehin beim Abzug selbst, s. calc.js
       nkMieterAbrechnung/nkHeizBlockMieterProzent) – hier zusätzlich: ohne Anteil (0 %) nichts setzen.
       Ralf-Fund 2026-07-13 (Rechenkette auf S.2 nachvollzogen: "Anlieferung Brennstoff 7.947,75 ./.
       CO2-Kosten Vermieter -220,08 = Verbrauch 7.727,67" – exakt der Vermieteranteil aus S.4/4):
       Techem verrechnet den Vermieteranteil an der CO2-Abgabe bereits VOR der Heizung/Warmwasser-
       Aufteilung mit dem rohen Brennstoffpreis. "Ihre Heizkosten" (und damit auch NeKoFix' importierte
       Beträge) sind also schon NETTO des Vermieteranteils. co2Informativ=true markiert das für
       nkMieterAbrechnung: CO2 wird weiterhin angezeigt/erläutert, aber NICHT zusätzlich vom
       Mieterbetrag abgezogen (sonst Doppelzählung). Gilt nur für den Techem-Import – bei manuell
       erfassten Heizkosten (ohne diese Vorverrechnung) bleibt der Abzug wie bisher aktiv. */
    const co2 = nkTechemCo2(beleg);
    if (co2) {
      const hk = store.kosten(hidx), hatte = +hk.co2Kg || +hk.co2Kosten, anders = hatte && (Math.abs((+hk.co2Kg || 0) - co2.kg) > 0.5 || Math.abs((+hk.co2Kosten || 0) - co2.kosten) > 0.5);
      if (nimm('co2')) {
        store.setKostenFeld(hidx, 'co2Kg', co2.kg);
        store.setKostenFeld(hidx, 'co2Kosten', co2.kosten);
        if (anders) store.setKostenVorschlagFeld(hidx, 'co2', unklar('co2'));
      }
      /* Behält der Nutzer seinen eigenen Betrag, ist der Vermieteranteil darin nicht vorab abgezogen. */
      if (nimm('betrag|' + NK_TECHEM_HEIZUNG)) store.setKostenFeld(hidx, 'co2Informativ', true);
    }
    return { flaeche: flaeche, verbrauch: verbrauch };
  }
  const heiz = techemHeizBlockUebernehmen('Heizkosten', 'Heizung');
  const sonstigePositionen = beleg.positionen.filter(p => p !== heiz.flaeche && p !== heiz.verbrauch);
  sonstigePositionen.forEach(p => {
    let idx = techemPositionFinden(p);
    if (idx < 0) {
      store.addKostenPos({ bez: p.bez, betrag: p.gesamtbetrag, schluessel: p.schluessel, rubrik: p.rubrik, einheit: p.einheit, verbrauch: p.schluessel === 'verbrauch' ? {} : undefined, gesamtmenge: p.schluessel === 'verbrauch' ? p.gesamtmenge : undefined });
      idx = state.kosten.length - 1;
    } else {
      techemBetragSetzen(idx, p.key, p.gesamtbetrag);
      techemWertSetzen(idx, 'schluessel', p.schluessel, 'schluessel|' + p.key);
      if (p.einheit) techemWertSetzen(idx, 'einheit', p.einheit, 'einheit|' + p.key);
      if (p.schluessel === 'verbrauch') techemWertSetzen(idx, 'gesamtmenge', p.gesamtmenge, 'gesamtmenge|' + p.key);
    }
    alsTechem(idx, p.key);
    if (p.schluessel === 'verbrauch') store.setKostenVerbrauch(idx, einheitId, nkTechemVerbrauch(importe, einheitId, p.key));
  });
  ensureIds();
  ueberfuehren.forEach(([k, key]) => { const von = state.kosten.indexOf(k), ziel = nkTechemPositionIndex(state.kosten, key); if (von >= 0 && ziel >= 0) techemZusammenfuehren(von, ziel); });
  if (nkTechemKennung(beleg) !== '|') state.einheiten[einheitIdx].techem = nkTechemKennung(beleg);
  store.setObjektFeld('techem', { positionen: inhalt.positionen, teile: inhalt.teile, behalten: klar.behalten, importe: importe });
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
  const einheit = state.einheiten.find(e => e.id === einheitId), mvIdx = techemAktiveMvIndex(einheitIdx), mv = einheit && (belegMv || einheit.mv[mvIdx]);
  const aufg = [], neu = (art, text, step, ziel, pruef) => aufg.push(Object.assign({ id: 'techem-' + einheitId + '-' + art, text: text, step: step, erledigt: false }, ziel ? { ziel: ziel } : {}, pruef ? { pruef: pruef } : {}));
  const E = 'Einheit „' + einheitName + '“: ';
  if (!(+einheit.flaeche > 0)) neu('flaeche', E + 'Fläche eintragen', 0, { art: 'einheit', id: einheitId }, 'flaeche');
  if (neuAngelegteEinheit) neu('personen', E + 'Personenzahl prüfen (vorbelegt mit ' + (+einheit.personen || 0) + ')', 0, { art: 'einheit', id: einheitId });
  if (mv && !String(mv.mieter || '').trim()) neu('name', E + 'Mieternamen eintragen', 7, { art: 'mieter', id: mv.id }, 'mieter');
  if (mv && mieter.wahl === 'beide') neu('vertrag-' + mv.id, E + 'Miete und Vorauszahlung für „' + mv.mieter + '“ eintragen', 7, { art: 'mieter', id: mv.id });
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
