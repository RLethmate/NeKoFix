/* view.js – Render-/View-Schicht und Init (US-33c).
   Geladen NACH calc.js und core.js, VOR pdf.js. Enthält UI-Konstanten, Render-
   Funktionen, Event-Handler und den Init-Block. Nutzt state/store/Persistenz aus core.js. */

/* State, Store, Persistenz: ausgelagert nach core.js (US-33b). `state`, `objekte`,
   `aktivIdx`, `store`, `commit`, `saveState/loadState` u. a. sind dort global definiert. */
/* US-81: „Mieter & Vertrag" als Index 7 angehängt (keine Umnummerierung der bestehenden
   data-step/go()-Indizes); die Anzeige-Reihenfolge steuert STEP_GROUPS. */
/* US-122: Index 0 hieß "Objekt", was in der neuen Gruppierung mit der Gruppenüberschrift "Objekt"
   kollidiert hätte; Index 5 "Abrechnung" kollidierte ebenso mit der Gruppe "Abrechnung" (entspricht
   jetzt der echten Panel-Überschrift "Fertige Abrechnung").
   US-123: "Vermieter & Zahlungsangaben" als eigener Reiter (Index 9) aus Index 0 herausgezogen;
   Index 0 heißt wieder "Gebäude & Einheiten" (entspricht seinem verbliebenen Inhalt), keine
   Umnummerierung bestehender data-step/go()-Indizes (wie bei Index 7 seinerzeit). */
/* Ralf-Vorgabe 2026-07-13: "Berechnung" war zu generisch (klang nach Gesamtmiete, dabei geht es hier
   ausschließlich um die Nebenkosten: Kostenanteil ./. Vorauszahlung = Saldo + Anpassungsvorschlag für
   die künftige Vorauszahlung). Umbenannt in "Nebenkosten-Saldo". */
/* Ralf-Vorgabe 2026-07-13: "Mietspiegel" als Index 10 angehängt (Muster US-81/US-123: kein
   Umnummerieren, Position über STEP_GROUPS). Bettet den RentMap-Prototyp per iframe ein.
   Ralf-Vorgabe 2026-07-15: nicht mehr Debug-only, für alle Nutzer sichtbar (s. DEBUG_ONLY_STEPS). */
/* Ralf-Vorgabe 2026-07-31: "Steuer & Belege" als Index 11 angehängt (gleiches Muster wie
   Mietspiegel oben – kein Umnummerieren, Position über STEP_GROUPS). Nimmt "Sonstige Ausgaben"
   und die reiterübergreifende Beleg-Übersicht aus dem Kosten-Reiter auf (US-135: NK-Abrechnung
   und steuerliche Beleg-Dokumentation sind zeitlich/thematisch getrennte Anwendungsfälle). */
const STEPS = ["Gebäude & Einheiten","Vorauszahlung (Soll)","Heizung","Kosten","Nebenkosten-Saldo","Fertige Abrechnung","Zahlungen (Ist)","Mieter & Vertrag","Termine & Wartung","Vermieter & Zahlungsangaben","Mietspiegel","Steuer & Belege"];
/* Ralf-Vorgabe 2026-07-14: "bis aktueller Monat" ist jetzt die Voreinstellung (US-83 – Monate
   sollen bis zum echten aktuellen Monat sichtbar sein, nicht nur bis zum Ende des
   Abrechnungszeitraums; passendes Markup dazu in index.html, s. #zv_faellig/#zahl_laeuft_hint). */
const ui = { current:0, activeMieter:0, vorausModus:"monatlich", zeigeVorjahr:false, nurUngeprueft:false, expandedKosten:new Set(), expandedAusgaben:new Set(), expandedHeizZeit:new Set(), expandedAutomatik:new Set(), expandedChronik:new Set(), mvAuf:new Set(), mvWeitere:new Set(), navPlausiOpen:false, drag:null, zahlBisAktuell:true, csvImport:{ buchungen:[], dateiname:"", fehler:null }, csvAutoProtokoll:false, termineAnsicht:"faellig", ersterStart:false, briefkopfOffen:{nk:true,mh:false}, briefkopfPreviewDok:"nk" }; /* AC-3 (US-118): gebündelter UI-/Sitzungs-State. expandedMV entfaellt (Mieter&Vertrag-Layout-Story 2026-07-07): Kaltmiete/Anrede/E-Mail immer sichtbar, kein Vertrag-Aufklapper mehr; expandedChronik neu fuer die "┃ Chronik"-Leiste. */

const eur = n => n.toLocaleString('de-DE',{style:'currency',currency:'EUR'});
const SCHLUESSEL = { flaeche:"nach Wohnfläche (m²)", person:"nach Personen", einheit:"nach Wohneinheit", verbrauch:"nach Verbrauch", direkt:"Direkt (eine Einheit)" };
/* US-22/US-50: Kurz-Restriktion und Schlüssel-Anzeige je Kostenposition. */
function restriktionText(k){
  if(k.schluessel==='direkt'){ const e=state.einheiten.find(x=>x.id===k.direktEinheit); return 'Direkt: '+(e?e.name:'—'); }
  const an=nkAusschlussNamen(k, state.einheiten); return an.length? 'ohne '+an.join(', ') : '';
}
function schluesselAnzeige(k){
  if(k.schluessel==='direkt') return restriktionText(k);
  const r=restriktionText(k); return SCHLUESSEL[k.schluessel]+(r?' ('+r+')':'');
}
function setSchluessel(idx,val){
  const k=store.kosten(idx); store.setKostenFeld(idx,'schluessel',val);
  if(val==='direkt' && !k.direktEinheit && state.einheiten[0]) store.setKostenFeld(idx,'direktEinheit',state.einheiten[0].id);
  if(val==='verbrauch') ui.expandedKosten.add(k.id); /* US-57: Verbrauch-Eingabe gleich sichtbar */
  store.setKostenVorschlagFeld(idx,'schluessel', false); /* manuelle Wahl bestätigt einen offenen Techem-Vorschlag zugleich */
  renderKosten();
}
function kostenSchluesselVorschlagUebernehmen(idx){ store.setKostenVorschlagFeld(idx,'schluessel', false); renderKosten(); }
/* US-57: Summe der erfassten Verbräuche (teilnehmende Einheiten) – für Anzeige. */
function verbrauchSumme(k){ return nkVerbrauchSumme(k, state.einheiten); }
/* US-124: Nicht erfasste Verbräuche bleiben als leeres Feld sichtbar, eine eingetragene 0 zählt als Wert. */
function verbrauchEingabe(val){ return /\d/.test(val) ? nkParseBetrag(val) : null; }
function verbrauchFeldWert(k,x,einheit){ return nkVerbrauchErfasst(k,x) ? 'value="'+nkFmtFeld(k.verbrauch[x.id])+' '+esc(einheit)+'"' : 'value="" placeholder="fehlt"'; }
function verbrauchHinweisHtml(k){ const l=nkVerbrauchLuecke(k, state.einheiten); return l ? '<div class="leer-hint" data-verbrauch-hinweis style="margin-top:6px;width:100%;">⚠ '+esc(l.text)+'</div>' : ''; }
function updKostenVerbrauch(idx,einheitId,val){ store.setKostenVerbrauch(idx,einheitId, verbrauchEingabe(val)); renderKosten(); }
const KOSTEN_KATALOG = [
  "Aufzug",
  "Beleuchtung / Allgemeinstrom",
  "Gartenpflege",
  "Gebäudereinigung",
  "Gebäudeversicherung",
  "Grundsteuer",
  "Hauswart",
  "Heizung & Warmwasser (Messdienst)",
  "Kabel-/Fernsehsignal",
  "Müllbeseitigung",
  "Schornsteinreinigung",
  "Straßenreinigung",
  "Ungezieferbekämpfung",
  "Wasser / Abwasser"
];
const WARN_ICON = '<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M10.29 3.86 1.82 18a2 2 0 0 0 1.71 3h16.94a2 2 0 0 0 1.71-3L13.71 3.86a2 2 0 0 0-3.42 0z"/><line x1="12" y1="9" x2="12" y2="13"/><line x1="12" y1="17" x2="12.01" y2="17"/></svg>';
const STATUS_BELEG={geschaetzt:"geschätzt",vorlaeufig:"vorläufig",geprueft:"geprüft"};
const VERFUEGBAR={fehlt:"fehlt",kommt:"kommt noch",vorhanden:"vorhanden"};
const STATUS_FARBE={geschaetzt:"var(--nachzahlung)",vorlaeufig:"#d99a2b",geprueft:"var(--accent)"}; /* US-100: geschätzt = rot (unsicher), vorläufig = gelb, geprüft = grün */
const VERFUEGBAR_FARBE={fehlt:"var(--nachzahlung)",kommt:"#d99a2b",vorhanden:"var(--accent)"};
function heute(){ return new Date().toISOString().slice(0,10); }

/* Rechenkern ausgelagert nach calc.js (testbar): nkTotals, nkFactor, nkAnteilOf, nkLineItemsFor */
const esc = nkEsc; /* US-36: Freitext-Escaping (aus calc.js) */
/* Sicheres String-Argument für Inline-Handler der Form onclick="f('…')" (Due Diligence
   2026-11-15, XSS über importierte Objektdateien): erst JS-String-Escaping (\ und '), dann
   HTML-Escaping für das Attribut. Der Handler erhält den Originalwert unverändert. */
const jsArg = s => esc(String(s==null?'':s).replace(/\\/g,'\\\\').replace(/'/g,"\\'").replace(/\r?\n|\r|\u2028|\u2029/g,' '));
function fmtDatum(s){ const p=String(s||'').split('-'); return p.length===3 ? p[2]+'.'+p[1]+'.'+p[0] : (s||''); }
function zeitraumText(){ return fmtDatum(state.objekt.von)+' – '+fmtDatum(state.objekt.bis); }
/* US-53: „das Jahr 2025" bei vollem Kalenderjahr, sonst „den Zeitraum …". */
function zeitraumSatz(){
  const v=String(state.objekt.von||''), b=String(state.objekt.bis||'');
  const mv=v.match(/^(\d{4})-01-01$/), mb=b.match(/^(\d{4})-12-31$/);
  if(mv && mb && mv[1]===mb[1]) return mv[1];
  return 'den Zeitraum '+fmtDatum(v)+' – '+fmtDatum(b);
}
function alleMV(){ const out=[]; state.einheiten.forEach((e,ei)=>{ (e.mv||[]).forEach((m,mi)=>{ out.push({e,m,ei,mi,za:nkZeitanteil(m.von,nkMvEnde(m,state.objekt.bis),state.objekt.von,state.objekt.bis)}); }); }); return out; }
/* US-161: nur Mieter mit Miettagen im Zeitraum. Ein Einzug erst im Folgejahr bekommt hier keine Abrechnung. */
function abrechnungMV(){ return alleMV().filter(x=>nkMvImZeitraum(x.m,state.objekt)); }
function leerstandZa(e){ const s=(e.mv||[]).reduce((a,m)=>a+nkZeitanteil(m.von,nkMvEnde(m,state.objekt.bis),state.objekt.von,state.objekt.bis),0); return Math.max(0,1-s); }

/* ---------- Stepper (US-54: seitliche Lasche, Gruppen, Kürzel, Versand-Ampel) ---------- */
const STEP_ABBR = ["GE","VZ","HE","KO","NS","AB","ZA","MV","TW","VM","MS","SB"];
/* US-122: themenbasierte Bereiche statt "Abrechnung erstellen"/"Nachverfolgung" (erzwungene
   Assistenten-Reihenfolge) statt strikter Reihenfolge. Siehe UX-Review-Navigation-und-Workflow.md.
   "Vorauszahlung (Soll)" bleibt bewusst inhaltlich unverändert (weiterhin editierbar) - der Umbau
   zur reinen Übersicht hängt am noch nicht gebauten Mieterhöhungs-Konzept.
   US-123: Vermieter & Zahlungsangaben (Index 9) zwischen Gebäude und Mieter & Vertrag einsortiert -
   entspricht der Objekt-Reihenfolge aus dem Dummy (Gebäude → Vermieter → Mieter & Vertrag). */
/* Ralf-Vorgabe 2026-07-13: Kosten direkt vor Fertige Abrechnung (Drag&Drop-Reihenfolge dort wirkt
   sich unmittelbar, nur einen Reiter weiter, auf das fertige Dokument aus) - dafür Nebenkosten-Saldo
   aus der Abrechnungs-Gruppe herausgezogen (nutzt die VEREINBARTE Vorauszahlung, nicht die
   tatsächlichen Zahlungseingänge - s. Rechtshinweis im Reiter selbst - deshalb bewusst NICHT mit
   „Zahlungen (Ist)" verschmolzen, sondern nur thematisch gruppiert). „Laufende Verwaltung" entfällt
   als eigene Rubrik (Termine & Wartung wandert zu Objekt) - ein Ein-Reiter-Rest wäre unausgewogen. */
const STEP_GROUPS = [
  { titel:"Objekt",              steps:[0,10,9,7,8] },
  { titel:"Abrechnung",          steps:[2,3,5] },
  { titel:"Zahlungen & Saldo",   steps:[1,6,4] },
  /* US-135: eigene Gruppe ganz unten – bewusst NICHT Teil der Abrechnungs-Kette, sondern ein
     zeitlich/thematisch getrennter, laufender Anwendungsfall (Beleg-Sammlung fürs Finanzamt). */
  { titel:"Steuer & Belege",     steps:[11] }
];
/* Nur im Debug-Modus sichtbare Reiter. Gleiche Prüfung wie nkMvDebugAktiv (view-mieter.js):
   explizit ?debug=1, nicht bloß Anwesenheit von ?debug. Aktuell leer - Mietspiegel (Index 10)
   ist seit Ralf-Vorgabe 2026-07-15 für alle Nutzer sichtbar, kein Reiter mehr debug-only. */
const DEBUG_ONLY_STEPS = new Set([]);
function nkStepDebugAktiv(){ return /[?&]debug=1(&|$)/i.test(location.search); }
function renderStepper(){
  const el = document.getElementById('stepper'); if(!el) return; el.innerHTML='';
  /* US-122/Ralf-Feedback 2026-07-06: kein Nummern-Kreis mehr (freie Navigation, keine erzwungene
     Reihenfolge) - .n ist ein reiner Punkt wie im Dummy-Vorschlag. Die „done"-Markierung (Position
     vor dem aktiven Schritt) implizierte trotzdem noch eine Reihenfolge/einen Fortschrittsbalken -
     entfernt; nur der jeweils aktive Punkt wird hervorgehoben, wie bei den anderen Menüpunkten. */
  STEP_GROUPS.forEach(g=>{
    const gt=document.createElement('div'); gt.className='nav-group'; gt.textContent=g.titel; el.appendChild(gt);
    g.steps.forEach(i=>{
      if(DEBUG_ONLY_STEPS.has(i) && !nkStepDebugAktiv()) return;
      const d=document.createElement('div');
      d.className='step'+(i===ui.current?' active':'');
      d.title=STEPS[i];
      d.innerHTML='<span class="n"></span><span class="lbl">'+STEPS[i]+'</span><span class="abbr">'+STEP_ABBR[i]+'</span>';
      d.onclick=()=>go(i);
      el.appendChild(d);
    });
  });
  renderNavPlausi();
}
/* US-144: Umgebung (live/test/lokal) sichtbar machen – fester Streifen und Präfix im Tab-Titel.
   Live bleibt unverändert. */
const UMGEBUNG=nkUmgebung(location.hostname);
/* US-186: Höhe der festgehaltenen Kopfzeile (bricht je nach Breite um), damit die Seitenleiste darunter stehen bleibt. */
function kopfHoeheMessen(){ const h=document.querySelector('header.app'); if(h) document.documentElement.style.setProperty('--kopf-h',h.offsetHeight+'px'); }
if(typeof ResizeObserver==='function') new ResizeObserver(kopfHoeheMessen).observe(document.querySelector('header.app'));
kopfHoeheMessen();
function zeigeUmgebung(){
  if(UMGEBUNG==='live') return;
  const test=UMGEBUNG==='test';
  document.documentElement.classList.add('umg-'+UMGEBUNG);
  document.title=(test?'[TEST] ':'[LOKAL] ')+document.title;
  const s=document.getElementById('umgebung_streifen'); if(!s) return;
  s.innerHTML=test?'<b>TESTINSTANZ</b><span>Nur Testdaten eingeben – deine Live-Daten sind hier nicht vorhanden.</span>':'<b>LOKALE ENTWICKLUNG</b>';
  s.hidden=false;
}
/* US-176: Hat der Browser eine Verbindung zu einem fremden Server blockiert, erklärt ein Hinweis Ursache und Lösung.
   Je Server ein Hinweis; „Nicht mehr hinweisen“ merkt sich den Server in diesem Browser. */
const BLOCKADE_KEY='nekofix-blockade-stumm';
let _blockadeAktuell=null; const _blockadeGesehen=new Set();
function _blockadeStumm(){ try{ const l=JSON.parse(localStorage.getItem(BLOCKADE_KEY)||'[]'); return Array.isArray(l)?l:[]; }catch(e){ return []; } }
function zeigeBlockierung(){
  const box=document.getElementById('blockade_hinweis'); if(!box||_blockadeAktuell) return;
  const stumm=_blockadeStumm();
  while(window._blockiert.length){
    const b=nkBlockierung(window._blockiert.shift()); if(!b||_blockadeGesehen.has(b.ziel)||stumm.includes(b.ziel)) continue;
    _blockadeGesehen.add(b.ziel); _blockadeAktuell=b;
    const was=b.ziel?'eine Verbindung zu „'+esc(b.ziel)+'“':'fremden Programmcode';
    box.innerHTML='<b>Dein Browser hat '+was+' blockiert.</b>'+
      '<p>'+(b.ziel?'Diese Verbindung ist in NeKoFix nicht vorgesehen. Es wurde nichts darüber übertragen.':'Dieser Code gehört nicht zu NeKoFix und wurde nicht ausgeführt.')+' Deine Eingaben sind nicht verloren.</p>'+
      '<p><b>'+(b.erweiterung?'Ursache ist eine Browser-Erweiterung.':'Häufigste Ursache ist eine Browser-Erweiterung')+'</b>'+(b.erweiterung?'':', zum Beispiel ein Übersetzer oder eine Schreibhilfe.')+' So behebst du es:</p>'+
      '<ol><li>Schalte Erweiterungen und die automatische Übersetzung für '+esc(location.hostname||'NeKoFix')+' aus.</li><li>Lade die Seite neu.</li>'+
      '<li>Kommt der Hinweis wieder oder funktioniert etwas nicht? Kopiere die Angaben und schick sie über das <a href="https://nekofix.de/#pricing" target="_blank" rel="noopener">Feedback-Formular</a> („Feedback &amp; Problem melden“). Sie enthalten keine Objektdaten.</li></ol>'+
      '<div class="bl-knoepfe"><button type="button" class="linklike" onclick="blockadeKopieren(this)">Angaben kopieren</button><button type="button" class="linklike" onclick="blockadeZu(true)">Dazu nicht mehr hinweisen</button><button type="button" class="linklike" onclick="blockadeZu()">Schließen</button></div>';
    box.hidden=false; return;
  }
}
function blockadeZu(stumm){
  if(stumm&&_blockadeAktuell) try{ localStorage.setItem(BLOCKADE_KEY, JSON.stringify(_blockadeStumm().concat(_blockadeAktuell.ziel))); }catch(e){}
  _blockadeAktuell=null; document.getElementById('blockade_hinweis').hidden=true; zeigeBlockierung();
}
async function blockadeKopieren(knopf){
  const b=_blockadeAktuell; if(!b) return;
  const t='NeKoFix '+APP_VERSION+' ('+BUILD_DATE+')\nBlockiert: '+(b.ziel||'Programmcode')+'\nRegel: '+b.regel+'\nErweiterung: '+(b.erweiterung?'ja':'unklar')+'\nBrowser: '+navigator.userAgent;
  try{ await navigator.clipboard.writeText(t); knopf.textContent='Kopiert'; }catch(e){ prompt('Bitte diese Angaben kopieren:', t.replace(/\n/g,' | ')); }
}
const NAV_KEY="nekofix-nav-collapsed";
function updateNavToggleGlyph(){ const s=document.getElementById('sidenav'); const b=s&&s.querySelector('.nav-toggle'); if(b) b.textContent = s.classList.contains('collapsed')?'»':'«'; }
function toggleNav(){ const s=document.getElementById('sidenav'); if(!s) return; s.classList.toggle('collapsed'); try{ localStorage.setItem(NAV_KEY, s.classList.contains('collapsed')?'1':'0'); }catch(e){} updateNavToggleGlyph(); }
function initNav(){ const s=document.getElementById('sidenav'); if(!s) return; let c='0'; try{ c=localStorage.getItem(NAV_KEY)||'0'; }catch(e){} if(c==='1') s.classList.add('collapsed'); updateNavToggleGlyph(); }
/* US-80: Dokument-Anker – Info-Lasche je Schritt, global gemerkter Einklapp-Zustand
   (eigener LS-Key, objektübergreifend). Einmal zugeklappt bleibt sie überall zu. */
const DOK_KEY="nekofix-dok-zu";
function dokZu(){ try{ return localStorage.getItem(DOK_KEY)==="1"; }catch(e){ return false; } }
function applyDokAnker(){ document.body.classList.toggle('dok-zu', dokZu()); }
function toggleDokAnker(){ const v=!dokZu(); try{ localStorage.setItem(DOK_KEY, v?"1":"0"); }catch(e){} applyDokAnker(); }
/* US-54: dauerhaft sichtbare Versand-/Plausi-Ampel; bereit = keine blockierenden Fehler. */
/* US-149: Aufgabenliste über der Plausibilitätsprüfung – hält fest, was nach einem Import noch zu tun ist. */
/* US-193: fehlende Kontoauszüge als eine Aufgabe. Nur in der Seitenleiste, nicht in der Versand-Prüfung. */
function auszugFehlt(){ const id=state.objekt&&state.objekt.id; return nkAuszugFehlt(objekte.map((d,i)=>i===aktivIdx?state:d).filter(d=>d&&d.objekt&&d.objekt.id===id), state, heute()); }
function aufgabenAlle(){ const l=nkAufgaben(state), f=auszugFehlt(); return f.length ? l.concat({ id:'auszug', text:(f.length===1?'Kontoauszug für ':'Kontoauszüge für ')+nkMonateText(f)+' in den Ordner „Eingang“ legen und einlesen', step:3, ziel:null, auto:false, erledigt:false }) : l; }
function renderNavAufgaben(){
  const box=document.getElementById('nav_aufgaben'); if(!box) return;
  const alle=aufgabenAlle(); if(!alle.length){ box.innerHTML=''; return; }
  const offen=alle.filter(a=>!a.erledigt), fertig=alle.filter(a=>a.erledigt), auf=ui.navAufgabenOpen;
  const zeile=a=>'<div class="aufgabe'+(a.erledigt?' erledigt':'')+'">'+
    (a.auto ? '<span class="aufgabe-auto" title="Erledigt sich von selbst, sobald der Wert erfasst oder bestätigt ist">'+(a.erledigt?'✓':'•')+'</span>'
            : '<input type="checkbox"'+(a.erledigt?' checked':'')+' aria-label="Aufgabe erledigt" onchange="aufgabeHaken('+esc(JSON.stringify(a.id))+',this.checked)">')+
    '<button type="button" onclick="aufgabeOeffnen('+esc(JSON.stringify(a.id))+')" title="Zum Reiter „'+STEPS[a.step]+'“">'+esc(a.text)+'</button></div>';
  box.innerHTML='<button class="nav-plausi-head nav-aufg-head'+(auf?' open':'')+' '+(offen.length?'offen':'ok')+'" onclick="toggleNavAufgaben()" title="Aufgaben – klicken für die Liste">'+
    '<span class="aufg-zahl">'+(offen.length||'✓')+'</span><span class="np-label">'+(offen.length?(offen.length===1?'Aufgabe offen':'Aufgaben offen'):'Aufgaben erledigt')+'</span><span class="np-caret">'+(auf?'▴':'▾')+'</span></button>'+
    (auf?'<div class="nav-plausi-list">'+offen.concat(fertig).map(zeile).join('')+(fertig.length?'<button type="button" class="linklike" onclick="aufgabenAufraeumen()">Erledigte entfernen</button>':'')+'</div>':'');
}
function toggleNavAufgaben(){
  const s=document.getElementById('sidenav');
  if(s && s.classList.contains('collapsed')){ s.classList.remove('collapsed'); try{ localStorage.setItem(NAV_KEY,'0'); }catch(e){} ui.navAufgabenOpen=false; }
  ui.navAufgabenOpen=!ui.navAufgabenOpen; renderNavAufgaben();
}
function aufgabeHaken(id,val){ if(id==='auszug'){ const f=auszugFehlt(); if(f.length) store.setObjektFeld('auszugBis', f[f.length-1]); renderNavPlausi(); return; } /* US-193 */
  store.setAufgabeErledigt(id,val); renderNavPlausi(); }
function aufgabenAufraeumen(){ store.removeErledigteAufgaben(nkAufgaben(state).filter(a=>a.erledigt).map(a=>a.id)); renderNavPlausi(); }
/* Zum betroffenen Reiter springen und die Stelle kurz hervorheben. */
function aufgabeOeffnen(id){
  const a=aufgabenAlle().find(x=>x.id===id); if(!a) return; if(a.ziel&&a.ziel.art==='mieter') mvAufklappen(a.ziel.id); go(a.step);
  if(id.startsWith('t-betrag-')) betragHerkunftZeigen(a.ziel.id); /* US-171 */
  if(id.startsWith('t-doppelt-')) techemDoppeltFragen(a.ziel.id); /* US-170 */
  const z=a.ziel||{}; let el=null;
  if(z.art==='einheit') el=document.getElementById('einh-flaeche-wrap-'+state.einheiten.findIndex(e=>e.id===z.id));
  if(z.art==='zahlung') el=document.getElementById(z.id==='anschrift'?'z_strasse_wrap':'z_'+z.id+'_wrap');
  if(z.art==='mieter') state.einheiten.forEach((e,ei)=>(e.mv||[]).forEach((m,mi)=>{ if(m.id===z.id) el=document.getElementById('mvname-wrap-'+ei+'-'+mi); }));
  if(z.art==='ausgabe'){ ausgabeOeffnen(z.id); el=document.getElementById('arow-'+state.ausgaben.findIndex(a=>a.id===z.id)); }
  if(z.art==='kosten'){ const i=state.kosten.findIndex(k=>k.id===z.id); el=document.getElementById(a.step===2?'heiz-energieart-wrap-'+i:'krow-'+i); }
  if(!el) return;
  setTimeout(()=>{ el.scrollIntoView({behavior:'smooth',block:'center'}); el.classList.remove('aufgabe-ziel'); void el.offsetWidth; el.classList.add('aufgabe-ziel'); },60);
}
function renderNavPlausi(){
  renderNavAufgaben();
  const box=document.getElementById('nav_plausi'); if(!box) return;
  const r=nkPlausibilitaet(state, nkFindVorjahr(objekte, aktivIdx));
  const fehler=r.punkte.filter(p=>p.level==='fehler').length;
  const warn=r.punkte.filter(p=>p.level==='warn').length;
  const kurz=r.bereit ? '✓ Versandfertig' : (fehler+' offene'+(fehler===1?'r Punkt':' Punkte'));
  const symMap={ok:'✓',warn:'!',fehler:'✗'};
  let html='<button class="nav-plausi-head'+(ui.navPlausiOpen?' open':'')+' '+(r.bereit?'ok':'bad')+'" onclick="toggleNavPlausi()" title="Plausibilitätsprüfung – klicken für Details">'+
    '<span class="dot"></span><span class="np-label">'+kurz+'</span><span class="np-caret">'+(ui.navPlausiOpen?'▴':'▾')+'</span></button>';
  if(ui.navPlausiOpen){
    html+='<div class="nav-plausi-list">'+r.punkte.map(p=>'<div class="plausi-item '+p.level+'">'+symMap[p.level]+' '+esc(p.text)+'</div>').join('')+'</div>';
  } else if(warn>0){
    html+='<div class="nav-plausi-sub">'+warn+' Hinweis'+(warn===1?'':'e')+'</div>';
  }
  box.innerHTML=html;
}
function toggleNavPlausi(){
  const s=document.getElementById('sidenav');
  if(s && s.classList.contains('collapsed')){ s.classList.remove('collapsed'); try{ localStorage.setItem(NAV_KEY,'0'); }catch(e){} }
  ui.navPlausiOpen=!ui.navPlausiOpen; renderNavPlausi();
}
/* AC-1 (US-118): EINE Schritt->Render-Zuordnung für go() und renderAll(), damit ein neuer Reiter
   nur an einer Stelle registriert wird (vorher doppelt und inkonsistent gepflegt).
   US-118 AC-4: Die Render-Funktionen liegen seit dem view.js-Split in eigenen Dateien
   (view-mieter/-kosten/-heizung/-abrechnung/-termine.js), die NACH view-shell.js geladen
   werden. Darum werden sie hier verzögert (Arrow) statt direkt referenziert – so ist die
   Tabelle unabhängig von der Lade-/Deklarationsreihenfolge und erst zur Aufrufzeit gebunden. */
const RENDERERS = {
  0: () => renderEinheiten(),     /* Objekt/Einheiten */
  7: () => renderMieterVertrag(), /* Mieter & Vertrag */
  1: () => renderVoraus(),        /* Vorauszahlung */
  2: () => renderHeizung(),       /* Heizung */
  3: () => renderKosten(),        /* Kosten */
  4: () => computeView(),         /* Berechnung */
  5: () => renderDoc(),           /* Abrechnung */
  6: () => renderZahlungen(),     /* Zahlungen */
  8: () => { wx.eben.clear(); renderTermine(); },       /* Termine & Wartung */
  /* Vermieter & Zahlungsangaben (Index 9) hat kein eigenes Render, ist statisches Markup –
     autoGrow(z_frist) muss aber erneut laufen, sobald das Panel sichtbar wird: beim initialen
     fillObjektKopf() (Panel noch display:none) liefert scrollHeight einen falschen (zu kleinen)
     Wert, das Feld wirkte dadurch wie leer/kollabiert (Ralf-Fund 2026-07-06). */
  9: () => { const el=document.getElementById('z_frist'); if(el) autoGrow(el); renderBriefkopf(); /* US-136 */ },
  /* Mietspiegel (Index 10): RentMap-iframe erst beim ersten Öffnen laden, damit der
     externe Prototyp nicht bei jedem App-Start angefragt wird.
     Quelle: das mit ausgelieferte statische Bundle unter mietspiegel/. Der frühere Rückfall auf einen
     Dev-Server (localhost:3001) ist mit der Verbindungssperre entfallen (US-176).
     Die Objektadresse (state.objekt.addr) wird als ?address=... mitgegeben - RentMap fliegt sie
     automatisch an; embed=1 startet dort mit eingeklappter Einstellungs-Lasche. Der src wird nur
     bei geänderten Parametern neu gesetzt, sonst würde das iframe bei jedem Reiterwechsel neu laden. */
  10: () => {
    const f=document.getElementById('ms_frame'); if(!f) return;
    const adr=((state.objekt&&state.objekt.addr)||'').trim();
    /* Wohnfläche + aktuelle Grundmiete der ersten Einheit mit gültigen Werten mitgeben
       (jüngstes Mietverhältnis = letzter mv-Eintrag) - RentMap belegt damit "Mein Objekt"
       vor und zeigt das Spannen-Urteil ohne weitere Eingaben. */
    let size=0, rent=0;
    for(const e of (state.einheiten||[])){
      const m=(e.mv||[])[ (e.mv||[]).length-1 ];
      const miete=m?nkMieteHeute(m,state.objekt,heute()):0;
      if(e.flaeche>0 && miete>0){ size=e.flaeche; rent=miete; break; }
    }
    /* Datenschutz (2026-11-15): Adresse/Fläche/Miete als #-Fragment statt ?-Query – der Teil nach #
       verlässt den Browser nie, landet also auch nicht im Zugriffslog unseres Servers. Das
       Mietspiegel-Bundle liest dafür zuerst location.hash (Patch in mietspiegel/assets/index-*.js). */
    const params='#embed=1'
      +(adr?'&address='+encodeURIComponent(adr):'')
      +(size&&rent?'&size='+size+'&rent='+rent:'');
    const apply=(base)=>{
      const src=base+params; const alt=f.getAttribute('src')||'';
      if(alt===src) return;
      f.setAttribute('src',src);
      /* Ändert sich nur das Fragment, lädt ein iframe nicht neu – das Bundle liest die Werte aber
         nur beim Start. Dann gezielt neu laden. */
      if(alt && alt.split('#')[0]===src.split('#')[0]){
        try{ f.contentWindow.location.hash=params.slice(1); f.contentWindow.location.reload(); }
        catch(e){ f.setAttribute('src','about:blank'); setTimeout(()=>f.setAttribute('src',src),0); }
      }
    };
    apply('mietspiegel/'); /* mit Slash: nur so bleiben die relativen Pfade des Bundles intakt */
  },
  11: () => renderSteuerBelege(), /* US-135: Sonstige Ausgaben + reiterübergreifende Beleg-Übersicht */
};
function go(i){
  /* Sichtbarkeit ZUERST umschalten, dann rendern: RENDERERS[9] misst scrollHeight (autoGrow für
     z_frist) – auf einem noch display:none-Panel liefert das einen falschen (zu kleinen) Wert
     (Ralf-Fund 2026-07-06, sichtbares Symptom: Zahlungsfrist-Feld wirkte leer/kollabiert). */
  ui.current=i;
  document.querySelectorAll('.panel').forEach(p=>p.classList.toggle('active', +p.dataset.step===i));
  /* US-135: der CSV-Import-Aktionsstreifen ist reiterunabhängig (dieselbe Übernahme betrifft
     Kostenarten, Sonstige Ausgaben UND Mieter-Zahlungen), aber nur sinnvoll sichtbar, solange
     einer der beiden Reiter aktiv ist, die ihn tatsächlich nutzen. */
  const streifen=document.getElementById('beleg_aktionsstreifen'); 
  /* US-148: Knöpfe stehen rechts neben der Überschrift des Reiters, der sie braucht (Kosten, Steuer & Belege, Zahlungen). */
  if(streifen){ const da=(i===3 || i===11 || i===6); streifen.hidden=!da; streifen.classList.toggle('nur-konto', i===6);
    const panel=document.querySelector('.panel[data-step="'+i+'"]'); if(da && panel) panel.insertBefore(streifen, panel.firstChild); }
  if((i===3 || i===11) && typeof eingangStatusAktualisieren==='function') eingangStatusAktualisieren(); /* US-138: Zähler des Beleg-Eingangs */
  const r=RENDERERS[i]; if(r) r();
  renderStepper();
  renderSchnellstart(); /* UX-Review 2026-07-15 (Kano): Sichtbarkeits-Bedingung (frisches Objekt) bei jedem Reiterwechsel neu prüfen */
  window.scrollTo({top:0,behavior:'smooth'});
}

/* ---------- Step 1 ---------- */
function fillObjektKopf(){
  const set = (id,v)=>{ const el=document.getElementById(id); if(el) el.value = v||''; };
  /* Ralf-Feedback 2026-07-06: Straße/PLZ/Ort getrennte Felder statt einem Freitextfeld – Anzeige
     wird aus der weiterhin kombinierten Adresszeile abgeleitet (nkSplitAdresse), s. calc.js. */
  const objSpl = nkSplitAdresse(state.objekt.addr);
  set('obj_strasse', objSpl.strasse); set('obj_plz', objSpl.plz); set('obj_ort', objSpl.ort);
  set('obj_von', state.objekt.von); set('obj_bis', state.objekt.bis);
  /* US-51: Vermieter & Zahlungsangaben */
  const z = state.zahlung || {};
  const zSpl = nkSplitAdresse(z.anschrift);
  set('z_empfaenger', z.empfaenger);
  set('z_strasse', zSpl.strasse); set('z_plz', zSpl.plz); set('z_ort', zSpl.ort);
  set('z_iban', z.iban); set('z_bic', z.bic); set('z_frist', z.frist);
  const frist=document.getElementById('z_frist'); if(frist) autoGrow(frist);
  updateIbanHint();
  /* Techem-Import 2026-07-11: bereits vorhandene Vermieter-Angaben werden beim Import nicht still
     überschrieben, sondern als unbestätigter Vorschlag markiert (WISO-Stil blaues Eck, s. US-90 /
     .vorschlag-tri) – z.vorschlag wird von techemUebernehmen() gesetzt. */
  const zv = z.vorschlag || {};
  setFeldVorschlagUi('z_empfaenger_wrap', zv.empfaenger, 'Vermieter-Name aus Techem-Import übernehmen – bitte prüfen, dann anklicken (oder den Wert anpassen)', ()=>zVorschlagUebernehmen('empfaenger','z_empfaenger_wrap'));
  setFeldVorschlagUi('z_strasse_wrap', zv.anschrift, 'Vermieter-Anschrift aus Techem-Import übernehmen – bitte prüfen (Straße/PLZ/Ort), dann anklicken', ()=>zVorschlagUebernehmen('anschrift','z_strasse_wrap'));
  setFeldVorschlagUi('z_iban_wrap', zv.iban, 'IBAN aus Techem-Import übernehmen – bitte prüfen, dann anklicken (oder den Wert anpassen)', ()=>zVorschlagUebernehmen('iban','z_iban_wrap'));
}
/* Generisches WISO-Stil-Eck (US-90): zeigt/entfernt das blaue Dreieck oben rechts in `wrapId` und
   verdrahtet den Klick-Handler. Ursprünglich nur für Vorjahres-Kosten (view-kosten.js), seit
   2026-07-11 auch für Techem-Import-Vorschläge (Vermieter-Felder, Mieter-Name) genutzt. */
function setFeldVorschlagUi(wrapId, aktiv, titel, onAccept){
  const wrap=document.getElementById(wrapId); if(!wrap) return;
  wrap.classList.toggle('unbestaetigt', !!aktiv);
  let btn=wrap.querySelector('.vorschlag-tri');
  if(aktiv){
    if(!btn){ btn=document.createElement('button'); btn.type='button'; btn.className='vorschlag-tri'; wrap.appendChild(btn); }
    btn.title=titel; btn.onclick=onAccept;
  } else if(btn){ btn.remove(); }
}
function zVorschlagUebernehmen(field, wrapId){ store.setZahlungVorschlagFeld(field,false); setFeldVorschlagUi(wrapId,false); }
/* Bei manueller Eingabe gilt der Vorschlag als abgelehnt/übernommen – Dreieck verschwindet. */
function zVorschlagAbgelehnt(field, wrapId){ if(state.zahlung && state.zahlung.vorschlag && state.zahlung.vorschlag[field]) zVorschlagUebernehmen(field, wrapId); }
function updateIbanHint(){
  const el=document.getElementById('z_iban_hint'); if(!el) return;
  const iban=(state.zahlung&&state.zahlung.iban)||'';
  if(!iban.trim()){ el.textContent=''; el.className='iban-hint'; return; }
  if(nkIbanGueltig(iban)){ el.textContent='✓ IBAN gültig'; el.className='iban-hint ok'; }
  else { el.textContent='⚠ IBAN ungültig (Prüfziffer/Länge)'; el.className='iban-hint bad'; }
}
/* ---------- US-136: Briefkopf (Logo + Textvorlagen), GLOBAL über alle Objekte ----------
   Bewusst im Reiter "Vermieter & Zahlungsangaben" untergebracht, aber unterhalb der
   objektbezogenen Felder klar per .zahlungs-box/-titel abgegrenzt (mit Ralf abgestimmt). */
function renderBriefkopf(){
  const box=document.getElementById('briefkopf_box'); if(!box) return;
  bkMigriereLogoMasse(); /* Ralf-Fund 2026-08-06: vor dem Fix gespeicherte Logos hatten keine
    logoW/logoH -> Selbstheilung statt "erneut hochladen" verlangen. */
  const logoImg = briefkopf.logo ? '<img src="'+briefkopf.logo+'" alt="Logo">' : 'Kein Logo';
  box.innerHTML =
    '<div class="zahlungs-box">'
    +'<h3 class="zahlungs-titel">Briefkopf &amp; Textvorlagen <span class="bk-hinweis">– gilt für ALLE Objekte, nicht nur dieses</span></h3>'
    +'<div class="bk-logo-row">'
      +'<div class="bk-logo-thumb">'+logoImg+'</div>'
      +'<div>'
        +'<button type="button" class="btn-ghost" onclick="document.getElementById(\'bk_logo_input\').click()">Logo hochladen…</button> '
        +(briefkopf.logo ? '<button type="button" class="btn-ghost" onclick="bkLogoRemove()">Logo entfernen</button>' : '')
        +'<input type="file" id="bk_logo_input" accept="image/png,image/jpeg" style="display:none" onchange="bkLogoUpload(this)">'
        +'<p class="hint">PNG oder JPG, max. 200&nbsp;KB. Erscheint oben rechts im Kopfbereich der Nebenkostenabrechnung und des Mieterhöhungs-Schreibens.</p>'
      +'</div>'
    +'</div>'
    +'<div class="bk-block bk-block-info">'
      +'<div class="bk-block-head"><label>Anrede</label>'
        +'<button type="button" class="status-toggle" onclick="go(7)">Zum Reiter „Mieter &amp; Vertrag"</button>'
      +'</div>'
      +'<p class="hint">Wird je Mieter festgelegt (Herr/Frau/neutral) und dort angepasst, nicht hier.</p>'
    +'</div>'
    +bkGruppeHtml('nk','Nebenkostenabrechnung')
    +bkGruppeHtml('mh','Mieterhöhung Index/Staffel')
    +'<div class="bk-preview">'
      +'<label for="bk_preview_dok">Live-Vorschau (Muster-Daten)</label> '
      +'<select id="bk_preview_dok" onchange="ui.briefkopfPreviewDok=this.value; bkPreviewRender();">'
        +'<option value="nk"'+(ui.briefkopfPreviewDok==='nk'?' selected':'')+'>Nebenkostenabrechnung</option>'
        +'<option value="mh_index"'+(ui.briefkopfPreviewDok==='mh_index'?' selected':'')+'>Mieterhöhung (Index)</option>'
        +'<option value="mh_staffel"'+(ui.briefkopfPreviewDok==='mh_staffel'?' selected':'')+'>Mieterhöhung (Staffel)</option>'
      +'</select>'
      +'<div class="bk-preview-wrap"><iframe id="bk_preview_frame" title="PDF-Vorschau"></iframe></div>'
    +'</div>'
    +'</div>';
  bkPreviewRender();
}
function bkGruppeHtml(gruppe, titel){
  const offen = ui.briefkopfOffen[gruppe] ? ' open' : '';
  const inner = nkBriefkopfTexteListe().filter(t=>t.gruppe===gruppe).map(t=>{
    const val=briefkopfText(t.key), istStandard=briefkopfIstStandard(t.key);
    return '<div class="bk-block">'
      +'<div class="bk-block-head"><label>'+nkEsc(t.label)+'</label>'
        +'<button type="button" class="status-toggle" id="bk_reset_'+t.key+'" onclick="bkTextReset(\''+jsArg(t.key)+'\')"'+(istStandard?' hidden':'')+'>Standard wiederherstellen</button>'
      +'</div>'
      +'<textarea id="bk_text_'+t.key+'" oninput="bkTextInput(\''+jsArg(t.key)+'\')">'+nkEsc(val)+'</textarea>'
      +(t.platzhalter.length ? '<p class="hint">Platzhalter: '+t.platzhalter.map(p=>'{{'+p+'}}').join(', ')+'</p>' : '')
      +'<div id="bk_warn_'+t.key+'">'+bkWarnHtml(t.key, val)+'</div>'
    +'</div>';
  }).join('');
  return '<details class="bk-grp"'+offen+' ontoggle="ui.briefkopfOffen[\''+jsArg(gruppe)+'\']=this.open"><summary>'+titel+'</summary>'+inner+'</details>';
}
/* Sichtbare Warnung (Stil wie die IBAN-Prüfung), falls ein Pflicht-Platzhalter im bearbeiteten
   Text fehlt – sonst leer. */
function bkWarnHtml(key, text){
  const pflicht=nkBriefkopfPlatzhalter(key);
  const fehlend=nkPlatzhalterFehlend(pflicht, text);
  if(!fehlend.length) return '';
  return '<span class="iban-hint bad">⚠ Platzhalter '+fehlend.map(p=>'{{'+p+'}}').join(', ')+' fehlt – im PDF erscheint an dieser Stelle nichts. Verfügbar: '+pflicht.map(p=>'{{'+p+'}}').join(', ')+'</span>';
}
function bkTextInput(key){
  const el=document.getElementById('bk_text_'+key); if(!el) return;
  store.setBriefkopfText(key, el.value);
  const warn=document.getElementById('bk_warn_'+key); if(warn) warn.innerHTML=bkWarnHtml(key, el.value);
  const btn=document.getElementById('bk_reset_'+key); if(btn) btn.hidden=false;
  bkSchedulePreview();
}
function bkTextReset(key){ store.resetBriefkopfText(key); renderBriefkopf(); }
/* Selbstheilung für Logos, die VOR dem logoW/logoH-Fix hochgeladen wurden (Ralf-Fund 2026-08-06):
   solche Altstände haben ein Bild, aber keine Naturmaße -> nkLogoBox() griff auf den 1x1-Fallback
   zurück und verzerrte das Logo ins Quadrat. Einmalig serverlos nachladen und die Maße ergänzen,
   statt vom Nutzer ein erneutes Hochladen zu verlangen. `_bkMigrating` verhindert Mehrfachstarts,
   während img.onload noch aussteht (renderBriefkopf() ruft diese Funktion bei jedem Rebuild auf). */
let _bkMigrating=false;
function bkMigriereLogoMasse(){
  if(!briefkopf.logo || briefkopf.logoW || _bkMigrating) return;
  _bkMigrating=true;
  const img=new Image();
  img.onload=()=>{ _bkMigrating=false; store.setBriefkopfLogo(briefkopf.logo, img.naturalWidth, img.naturalHeight); renderBriefkopf(); };
  img.onerror=()=>{ _bkMigrating=false; };
  img.src=briefkopf.logo;
}
function bkLogoUpload(input){
  const file=input.files && input.files[0]; input.value=''; if(!file) return;
  if(!/^image\/(png|jpeg)$/.test(file.type)){ alert('Bitte eine PNG- oder JPG-Datei auswählen.'); return; }
  if(file.size > 300*1024){ alert('Das Logo ist zu groß (max. ca. 200 KB). Bitte eine kleinere Datei wählen.'); return; }
  const reader=new FileReader();
  reader.onload=()=>{
    const dataUrl=reader.result;
    if(dataUrl.length > 280*1024){ alert('Das Logo ist zu groß (max. ca. 200 KB). Bitte eine kleinere Datei wählen.'); return; }
    const img=new Image();
    img.onload=()=>{ store.setBriefkopfLogo(dataUrl, img.naturalWidth, img.naturalHeight); renderBriefkopf(); };
    img.onerror=()=>{ alert('Die Datei konnte nicht als Bild gelesen werden.'); };
    img.src=dataUrl;
  };
  reader.onerror=()=>{ alert('Die Datei konnte nicht gelesen werden.'); };
  reader.readAsDataURL(file);
}
function bkLogoRemove(){ store.removeBriefkopfLogo(); renderBriefkopf(); }
let _bkPreviewTimer=null;
function bkSchedulePreview(){ clearTimeout(_bkPreviewTimer); _bkPreviewTimer=setTimeout(bkPreviewRender, 400); }
let _bkPreviewUrl=null;
function bkPreviewRender(){
  const frame=document.getElementById('bk_preview_frame'); if(!frame || typeof buildBriefkopfPreviewDoc!=='function') return;
  try{
    const doc=buildBriefkopfPreviewDoc(ui.briefkopfPreviewDok||'nk');
    const url=URL.createObjectURL(doc.output('blob'));
    const alt=_bkPreviewUrl; frame.src=url; _bkPreviewUrl=url;
    if(alt) setTimeout(()=>URL.revokeObjectURL(alt), 1000); /* erst freigeben, nachdem das iframe die neue URL geladen hat */
  }catch(e){ /* z. B. Muster-Daten (noch) unvollständig – Vorschau bleibt einfach stehen */ }
}
/* US-59: read-only Vorjahr-Feld (blau kursiv) für den Vergleich. val null/leer -> "–". */
function vjFeld(val){
  const has = val!=null && val!=='';
  return '<input class="short vj-field'+(has?'':' vj-none')+'" type="text" readonly tabindex="-1" title="Vorjahreswert (zum Vergleich)" value="'+(has?val:'–')+'">';
}
/* US-59: Titel-Zusatz „ aus Vorjahr JJJJ (Alt+v)" (blau kursiv), wenn der Vergleich aktiv ist und ein
   Vorjahr existiert; sonst leer. Wird in den Reiter-Titeln gesetzt (kein Layout-Sprung). */
function vjTitelSuffix(){
  if(!ui.zeigeVorjahr) return '';
  const vj=nkFindVorjahr(objekte, aktivIdx);
  return vj? ' aus Vorjahr '+(nkObjektJahr(vj)||'')+' (Alt+v)' : ''; /* führendes geschütztes Leerzeichen, sonst verschluckt das Rendering den Abstand */
}
function setVjTitel(id){ const el=document.getElementById(id); if(el) el.textContent=vjTitelSuffix(); }

/* US-81: Objekt-Reiter zeigt nur noch die physischen Einheiten (Name, m², Personen). */

/* ---------- App-Rahmen: Version, Datei-Menü, Speichern, Objektverwaltung (US-118 AC-4) ---------- */
/* PDF-Export (US-18) ausgelagert nach pdf.js (US-33). */

/* ---------- Version / Header (US-30) ---------- */
/* Versionsanzeige im Header. Seit dem Abschalten von GitHub Pages (2026-12-25) stempelt kein Deploy
   mehr automatisch: Coolify liefert die Dateien unverändert aus. Vor jedem PR version-setzen.sh ausführen. */
const APP_MAJOR="0";
const APP_VERSION="v-0.231.0";
const BUILD_DATE="2027-01-01";
function toggleDateiMenu(forceClose){ const m=document.getElementById('datei_menu'); if(!m) return; m.hidden = forceClose ? true : !m.hidden; const s=document.getElementById('mru_sub'); if(s) s.hidden=true; /* US-91: Submenü „Zuletzt verwendet" beim Öffnen/Schließen zurücksetzen */ }
document.addEventListener('click', e=>{ const m=document.getElementById('datei_menu'); if(m && !m.hidden && !e.target.closest('.menu')){ m.hidden=true; const s=document.getElementById('mru_sub'); if(s) s.hidden=true; } });

/* ---------- View: Objektwahl, Render-Orchestrierung, Header ---------- */
/* STORAGE_KEY, ensureIds, snapshot, ladeDaten, makeFreshDaten, objektLabel, objSignatur,
   objektJahr, saveState, loadState, resetState, commit: in core.js (US-33b). */
function setSaveStatus(t){ const el=document.getElementById('save_status'); if(el){ el.textContent=t; } }
/* US-84: Dokument-Modell – Statusanzeige zeigt „gespeichert" vs. „ungespeicherte Änderungen".
   Der Arbeitsstand wird weiter laufend im Browser gehalten (Absturzschutz); „gespeichert" ist
   nur der zuletzt explizit bestätigte Stand. */
function updateSaveStatus(){
  const el=document.getElementById('save_status'); if(!el) return;
  if(istGespeichert()){ el.textContent='✓ Gespeichert'; el.classList.remove('dirty'); el.title='Der aktuelle Stand ist gespeichert.'; }
  else { el.textContent='● Ungespeicherte Änderungen'; el.classList.add('dirty'); el.title='Es gibt ungespeicherte Änderungen. Speichern mit Strg/Cmd+S oder über „Datei → Speichern". Der Arbeitsstand ist im Browser zwischengespeichert (Absturzschutz).'; }
}
onStateChange(function(){ updateSaveStatus(); renderNavAufgaben(); abschlussPruefen(); }); /* US-149: Aufgaben folgen jeder Änderung */
onPersist(function(ok){ if(!ok){ setSaveStatus('⚠ nicht gespeichert'); speicherFehlerMelden(); } else { updateSaveStatus(); } });
/* US-137: Speicherfehler (z. B. voller Browser-Speicher) einmal pro Sitzung verständlich melden;
   eine aktive Sperre hat ihren eigenen Hinweis. */
function speicherFehlerMelden(){
  if(speicherSperre() || speicherFehlerMelden._gemeldet) return;
  const name=letzterSpeicherFehler(); if(!name) return;
  speicherFehlerMelden._gemeldet=true;
  const voll=/quota/i.test(name);
  setTimeout(()=>alert((voll?'Der Speicher dieses Browsers ist voll – deine letzten Änderungen konnten nicht gespeichert werden.':'Deine letzten Änderungen konnten im Browser nicht gespeichert werden ('+name+').')
    +'\n\nBitte sichere jetzt alle Objekte als Datei (Datei → Alle Objekte sichern).'+(voll?' Platz schaffen kannst du, indem du nicht mehr benötigte Objekte löschst oder ein kleineres Logo verwendest.':'')),0);
}
/* US-84: expliziter Speicherbefehl – setzt den gespeicherten Stand (Dokument).
   US-141: ist ein Objektordner verknüpft, schreibt „Speichern" die Objektdatei zusätzlich dorthin
   (die Datei auf dem eigenen Rechner ist die primäre Ablage, der Browser-Speicher Zwischenablage). */
function speichern(){
  markGespeichert(); nkSpeicherDauerhaftAnfragen();
  if(typeof dokJsonAutoSpeichern!=='function') return;
  if(ordnerFehlt('Gespeichert – aber nur in diesem Browser. Eine Datei im Objektordner entsteht hier nicht.')) return;
  dokJsonAutoSpeichern(nkClone(snapshot()), aktivIdx).then(function(r){
    if(r.ok){ updateSaveStatus(); return; }
    if(r.grund==='kein-zugriff') alert('Im Browser gespeichert. Die Objektdatei im Ordner „'+r.ordner+'" wurde nicht aktualisiert, weil der Zugriff auf den Ordner nicht erteilt ist.');
    else if(r.grund==='fehler') alert('Im Browser gespeichert. Die Objektdatei im Ordner „'+r.ordner+'" konnte nicht geschrieben werden: '+r.fehler);
  });
}
/* US-175: „Speichern" aus Menü oder mit Strg+S. Hat das Objekt noch keinen Ordner, wird er jetzt gewählt – sonst bliebe der Stand
   still nur im Browser. Interne Aufrufe (Objektwechsel, PDF) nutzen weiter speichern() ohne Dialog. */
async function speichernBefehl(){
  if(!document.getElementById('namensdlg_overlay').hidden) return;
  speichern();
  if(typeof dokVerfuegbar!=='function' || !dokVerfuegbar()) return;
  ensureObjektId();
  const id=state.objekt.id; if(_dokObjektRootCache[id] || await _dokObjektRootLaden(id)) return;
  if(!_objektOhneNamen() && await dokJahrgangOrdnerUebernehmen()){ /* US-180 */
    markGespeichert(); const r=await dokJsonAutoSpeichern(nkClone(snapshot()), aktivIdx); updateSaveStatus();
    alert(r.ok?'Gespeichert unter:\n'+nkPfadText(r.ordner, r.dateiname):'Im Browser gespeichert. Die Objektdatei konnte nicht geschrieben werden'+(r.fehler?': '+r.fehler:'.')); return; }
  const neu=_objektOhneNamen(), addr=state.objekt.addr;
  openNamensDialog('Wo soll das Objekt gespeichert werden?', (neu?'Gib dem Objekt einen Namen, z. B. „Lindenhof" oder „Musterstr. 12".':'Name des Ordners für dieses Objekt. Hat es schon einen Ordner, brich ab und wähle „Datei → Objektordner verknüpfen…".')
    +' Im nächsten Schritt wählst du, wo der Ordner angelegt wird. Bis dahin liegt der Stand nur in diesem Browser.'+DOK_ERLAUBNIS_TEXT, neu?(addr&&addr!=='Neues Objekt'?addr:''):(state.objekt.name||addr), 'Ordner wählen', _ersterOrdnerMitName);
}
function _objektOhneNamen(){ const n=(state.objekt.name||'').trim(); return !n || n==='Neues Objekt'; }
async function _ersterOrdnerMitName(name){
  const erg=await _dokOrdnerFuerNamenAnlegen(name); if(!erg) return {ok:false};
  /* Ein schon benanntes Objekt behält seinen Namen: Über ihn gehören die Jahrgänge eines Objekts zusammen. */
  const o=nkClone(snapshot()); if(_objektOhneNamen()){ o.objekt.name=name; if(!o.objekt.addr || o.objekt.addr==='Neues Objekt') o.objekt.addr=name; }
  if(!(await dokDateiFrei(erg.root, nkObjektDateiname(o)))) return {ok:false};
  const farbNr=_objFarbenLaden()[objName(snapshot(),aktivIdx)]; /* US-182: Farbe zieht beim Benennen mit um */
  state.objekt.name=o.objekt.name; state.objekt.addr=o.objekt.addr; objFarbeSetzen(objName(snapshot(),aktivIdx),farbNr);
  _dokObjektRootCache[state.objekt.id]=erg.root; await _dokObjektRootSetzen(state.objekt.id, erg.root);
  markGespeichert(); renderAll();
  const r=await dokJsonAutoSpeichern(nkClone(snapshot()), aktivIdx); updateSaveStatus();
  return {ok:true, msg:r.ok?'Gespeichert unter:\n'+nkPfadText(erg.eltern.name, erg.ordnername, r.dateiname)+'\n\nAb jetzt schreibt „Speichern" immer in diesen Ordner.':'Der Ordner „'+erg.ordnername+'" ist angelegt, aber die Objektdatei konnte nicht geschrieben werden'+(r.fehler?': '+r.fehler:'.')};
}
/* Speicher: „Speichern unter…" wie im Office – legt aus dem AKTUELLEN (ggf. geänderten) Stand ein
   NEUES Dokument an und schaltet darauf um. Das Ausgangsobjekt wird auf seinen zuletzt
   gespeicherten Stand zurückgesetzt (Änderungen dort verworfen). So bleiben Quelle und Kopie
   getrennt (z. B. Folgejahr aus einem bestehenden Jahr ableiten). */
async function speichernUnter(){
  /* Ralf-Vorgabe 2026-07-08, seit US-141 für alle Objekte (Chromium): die JSON landet als Kind des
     Objektordners statt an einem beliebigen, unabhängigen Ort – dafür wird hier (statt im freien
     Speichern-Dialog) explizit nach dem Namen gefragt, der zugleich den Ordnernamen bestimmt.
     Firefox/Safari: freier Speicherort (kein Ordnerzugriff).
     Namensabfrage läuft über den seitenintegrierten Dialog (nicht mehr prompt()) - siehe
     openNamensDialog weiter oben: dessen "Speichern"-Klick ruft dokJsonSpeichern()/
     showDirectoryPicker() direkt auf, ohne dass ein blockierender nativer Dialog vorher die
     Aktivierung verstreichen lässt. */
  const mitOrdner = typeof dokVerfuegbar==='function' && dokVerfuegbar(); /* US-141: in Chromium immer der Objektordner */
  if(mitOrdner){
    const vorschlag = state.objekt.name || state.objekt.addr || '';
    openNamensDialog('Speichern unter…', 'Name für dieses Objekt (bestimmt auch den Ordnernamen). Legt aus dem aktuellen Stand ein neues, eigenständiges Objekt an. Ein weiteres Jahr desselben Objekts kommt in den bestehenden Ordner, sonst wählst du danach den Ordner.'+DOK_ERLAUBNIS_TEXT, vorschlag, 'Speichern', _speichernUnterMitName);
    return;
  }
  const modSnap = nkClone(snapshot());            /* aktueller, evtl. geänderter Stand = die Kopie */
  modSnap.objekt = modSnap.objekt || {};
  const res = await schreibeDatei(JSON.stringify(nkMitHerkunft(modSnap,UMGEBUNG),null,2), nkObjektDateiname(modSnap));
  if(!res.ok) return;                              /* vom Nutzer abgebrochen */
  const neuerName = nkNameAusDateiname(res.dateiname);
  if(neuerName) modSnap.objekt.name = neuerName;
  _speichernUnterUebernehmen(modSnap);
}
async function _speichernUnterMitName(neuerName){
  const modSnap = nkClone(snapshot());
  modSnap.objekt = modSnap.objekt || {};
  if(neuerName.trim()) modSnap.objekt.name = neuerName.trim();
  /* US-180: Weiteres Jahr desselben Objekts = gleiche Nummer, gleicher Ordner. Das Ausgangsobjekt zählt mit seinem gespeicherten
     Stand, auf den es gleich zurückfällt. Sonst eine neue, eigenständige Identität (Fork). */
  const jahrgang = await dokJahrgangId(modSnap, objekte.map((d,i)=>i===aktivIdx?(savedData[i]||d):d));
  modSnap.objekt.id = jahrgang || naechsteObjektId();
  const res = await dokJsonSpeichern(modSnap.objekt, nkObjektDateiname(modSnap), JSON.stringify(nkMitHerkunft(modSnap,UMGEBUNG),null,2));
  if(!res.ok) return {ok:false}; /* Dialog bleibt offen, erneuter Klick = neue Aktivierung */
  _speichernUnterUebernehmen(modSnap);
  return {ok:true, msg:jahrgang?'Gespeichert unter:\n'+nkPfadText(await dokObjektOrdnerName(jahrgang), res.dateiname):''};
}
/* 1) Ausgangsobjekt auf den gespeicherten Stand zurücksetzen (Änderungen verwerfen).
   2) Neues Dokument aus dem geänderten Stand anlegen, benennen und aktiv schalten. */
function _speichernUnterUebernehmen(modSnap){
  if(savedData[aktivIdx]) verwerfeAenderungen();
  objekte.push(modSnap); aktivIdx=objekte.length-1; ladeDaten(modSnap); ensureIds();
  renderAll(); neuerVerlauf(); markGespeichert(); markDateiGesichert(); updateSaveStatus();
}
/* US-84: PDF/Abrechnung nur aus dem gespeicherten Stand. Bei Änderungen: erst speichern. */
/* US-177: ausgefüllte E-Mail öffnen; Dateien kann ein Browser nicht anhängen, die zieht der Nutzer hinein. Ob ein mailto-Link ankommt,
   kann die App nicht erkennen (ohne eingerichtetes Programm bleibt eine weiße Seite). Deshalb fragt sie einmal und merkt sich die Antwort.
   Immer als Link in einem neuen Tab: in einem unsichtbaren iframe lässt sich Webmail nicht öffnen. */
const MAILWEG_KEY='nekofix-mailweg', MAILWEGE={gmail:'Gmail im Browser',programm:'Mailprogramm auf diesem Gerät',kopieren:'anderer Anbieter, Text kopieren'};
function mailWeg(){ let w=''; try{ w=localStorage.getItem(MAILWEG_KEY)||''; }catch(e){} return MAILWEGE[w]?w:''; }
async function mailWegFragen(){
  const w=await frageAuswahl('Womit schreibst du deine E-Mails?','NeKoFix öffnet dann eine ausgefüllte E-Mail. Bei Gmail gehen Empfänger, Betreff und Text dabei direkt an Google, das PDF erst, wenn du es hineinziehst. Die Antwort gilt für diesen Browser und lässt sich später ändern.',
    [{wert:'gmail',text:'Gmail im Browser',haupt:true},{wert:'programm',text:'Mailprogramm auf diesem Gerät, z. B. Apple Mail oder Outlook'},{wert:'kopieren',text:'Anderer Anbieter, z. B. GMX oder WEB.DE: Text kopieren'}],'');
  if(w) try{ localStorage.setItem(MAILWEG_KEY,w); }catch(e){} return w; }
function mailWegHtml(){ const w=mailWeg(); return w?' <span class="mailweg">Eingestellt: '+MAILWEGE[w]+'. <button type="button" class="linklike" onclick="mailWegAendern(this)">Ändern</button></span>':''; }
async function mailWegAendern(knopf){ const o=knopf.parentNode; if(await mailWegFragen()) o.outerHTML=mailWegHtml(); }
function mailOeffnen(url){ const a=document.createElement('a'); a.href=url; a.target='_blank'; a.rel='noopener'; document.body.appendChild(a); a.click(); a.remove(); }
/* m={an,betreff,text}; laden() lädt die Dateien herunter. Zuerst die E-Mail öffnen: Safari erlaubt den neuen Tab nur unmittelbar nach dem
   Klick. Liefert den Hinweis als HTML, '' bei Abbruch. */
async function mailSenden(m, dateien, laden){
  const w=mailWeg()||await mailWegFragen(); if(!w) return '';
  const namen=dateien.map(d=>'„'+esc(d)+'“').join(' und '), zieh=namen?'<b>Letzter Schritt:</b> Zieh '+namen+' aus deinen Downloads in die E-Mail. ':'';
  if(w==='kopieren'){ const ok=await textKopieren(m.text); laden();
    return (ok?'Der Text ist kopiert. Öffne eine neue E-Mail und füge ihn ein. ':'Das Kopieren hat nicht geklappt. Nutze bitte „Text kopieren“. ')+'Betreff: „'+esc(m.betreff)+'“. '+zieh+mailWegHtml(); }
  const url=w==='gmail'?nkGmailUrl(m.an,m.betreff,m.text):nkMailto(m.an,m.betreff,m.text); mailOeffnen(url); laden();
  return zieh+'Keine E-Mail aufgegangen oder nur eine weiße Seite? <a href="'+esc(url)+'" target="_blank" rel="noopener">E-Mail noch einmal öffnen</a>'+(w==='gmail'?'.':' oder unter „Ändern“ einen anderen Weg wählen.')+mailWegHtml(); }
/* Teilen-Menü des Betriebssystems, z. B. für AirDrop. Welche Programme dort stehen, bestimmt das System. */
function kannTeilen(){ try{ return !!(navigator.share&&navigator.canShare&&navigator.canShare({files:[new File(['x'],'x.pdf',{type:'application/pdf'})]})); }catch(e){ return false; } }
/* '' = geteilt, sonst eine Meldung */
async function teilen(files, titel, text){ try{ await navigator.share({files,title:titel,text}); return ''; }
  catch(e){ return e&&e.name==='AbortError'?'Teilen abgebrochen.':'Das Teilen hat nicht geklappt. Klicke bitte noch einmal darauf oder nimm den Weg über die E-Mail.'; } }
async function textKopieren(t){ try{ await navigator.clipboard.writeText(t); return true; }catch(e){ return false; } }
function pdfStandOk(){
  // US-90: Plausi-Tor – kein PDF, solange aus dem Vorjahr vorbelegte Kostenbeträge nicht übernommen sind.
  const offen=nkOffeneVorjahrKosten(state.kosten);
  if(offen.length){ alert('Vor dem PDF bitte die aus dem Vorjahr vorbelegten Kostenbeträge prüfen und übernehmen.\n\nNoch offen ('+offen.length+'):\n'+offen.map(k=>'• '+(k.bez||'(ohne Bezeichnung)')).join('\n')+'\n\nÜbernehmen: blaues Dreieck ▲ anklicken oder den Wert anpassen (oder „Alle übernehmen").'); return false; }
  if(istGespeichert()) return true;
  if(confirm('Es gibt ungespeicherte Änderungen. Die Abrechnung soll auf dem gespeicherten Stand beruhen.\n\nJetzt speichern und fortfahren?')){ speichern(); return true; }
  return false;
}
/* US-91: Office-Stil – aktuelles Objekt als Titel im Header (kein Dauer-Dropdown mehr).
   markRecent() hält die „Zuletzt verwendet"-Liste aktuell (wird bei jedem Objektwechsel über renderAll erreicht). */
function markRecent(){ if(objekte[aktivIdx]) mruPush(objSignatur(objekte[aktivIdx])); }
/* Ralf-Vorgabe 2026-07-10: Header-Titel „Name · Jahr" war ein einziges, nicht editierbares Textfeld –
   jetzt zwei eigene Felder: links NUR der selbst vergebene Name, als Combobox der zuletzt verwendeten
   Objekte (wie „Datei → Zuletzt verwendet", aber direkt im Header wählbar, je Name nur einmal – die
   zuletzt genutzte Jahres-Instanz); rechts ein Jahr-Feld, das zwischen den Jahrgängen DESSELBEN
   Objekts springen kann (gruppiert wie im „Objekt öffnen"-Dialog: gleicher Name = dasselbe Objekt).
   Nur ein Jahrgang vorhanden -> Jahr-Feld deaktiviert (nichts zum Springen). */
function objNameMruListe(){
  const list=[]; const seen=new Set();
  mru.forEach(sig=>{ const i=objekte.findIndex(d=>objSignatur(d)===sig); if(i<0) return;
    const name=objName(objekte[i],i); if(seen.has(name)) return; seen.add(name); list.push({idx:i, name}); });
  return list;
}
function objJahrListe(idx){
  const name=objekte[idx]?objName(objekte[idx],idx):'';
  return objekte.map((d,i)=>({idx:i, name:objName(d,i), jahr:objektJahr(d)}))
    .filter(it=>it.name===name)
    .sort((a,b)=>String(a.jahr||'').localeCompare(String(b.jahr||'')));
}
/* US-155: Farbe je Objekt (alle Jahrgänge gleich), damit man das falsche Objekt sofort bemerkt. Punkte und
   Streifen nur ab zwei Objekten; die Kopfzeile trägt die Farbe immer (US-182, ein neues erstes Objekt beginnt mit Petrol). Reihenfolge
   nicht ändern, gemerkt ist die Nummer. Neue Töne: Kontrast zu Weiß mindestens 5,5. Bewusst ohne Gelb, Rot und Grün (Testinstanz, Status). Gemerkt je Objektname in diesem Browser. */
const OBJ_FARBEN=[['Petrol','#15616D'],['Violett','#5b3fa0'],['Braun','#7a4a1e'],['Blau','#1f4f9e'],['Magenta','#9c2a6b'],['Anthrazit','#3f4a57'],['Taubenblau','#4d648a'],['Flieder','#75598f'],['Altrosa','#8f5068'],['Nougat','#80604c'],['Dunkles Orange','#a84300']];
const OBJ_FARBEN_KEY='nekofix-objektfarben-v1';
function _objNamen(){ return [...new Set(objekte.map((d,i)=>objName(i===aktivIdx?snapshot():d,i)))]; }
function _objFarbenLaden(){ let g={}; try{ const o=JSON.parse(localStorage.getItem(OBJ_FARBEN_KEY)); if(o&&typeof o==='object'&&!Array.isArray(o)) g=o; }catch(e){}
  const neu=nkObjektFarben(_objNamen(), g, OBJ_FARBEN.length); if(JSON.stringify(neu)!==JSON.stringify(g)) _objFarbenMerken(neu); return neu; }
function _objFarbenMerken(f){ try{ localStorage.setItem(OBJ_FARBEN_KEY, JSON.stringify(f)); }catch(e){} }
function objFarbe(name){ return _objNamen().length<2 ? null : OBJ_FARBEN[_objFarbenLaden()[name]]; }
function objPunkt(name){ const f=objFarbe(name); return f?'<span class="obj-punkt" style="background:'+f[1]+'" aria-hidden="true"></span>':''; }
function objFarbeSetzen(name,nr){ const f=_objFarbenLaden(); f[name]=nr; _objFarbenMerken(f); renderObjektFarbe(); }
function objFarbeWeiter(name){ objFarbeSetzen(name,(_objFarbenLaden()[name]+1)%OBJ_FARBEN.length); renderObjektDialog(); }
/* US-182: Farbe direkt unter „Gebäude & Einheiten" wählen; gilt für alle Jahre des Objekts. */
function objFarbeWaehlen(nr){ objFarbeSetzen(objName(snapshot(),aktivIdx),nr); const b=document.querySelectorAll('#obj_farben button')[nr]; if(b) b.focus(); }
function renderObjektFarbe(){ const nr=objekte.length?_objFarbenLaden()[objName(snapshot(),aktivIdx)]:-1, f=OBJ_FARBEN[nr], r=document.documentElement;
  const box=document.getElementById('obj_farben'); if(box) box.innerHTML=OBJ_FARBEN.map((x,i)=>'<button type="button" style="background:'+x[1]+'" title="'+x[0]+'" aria-label="'+x[0]+'" aria-pressed="'+(i===nr)+'" onclick="objFarbeWaehlen('+i+')"></button>').join('');
  r.classList.toggle('mehrere-objekte',!!f&&_objNamen().length>1); if(f) r.style.setProperty('--objfarbe',f[1]); else r.style.removeProperty('--objfarbe'); }
function renderObjTitle(){
  markRecent(); renderObjektFarbe();
  const nameSel=document.getElementById('obj_title_select'), jahrSel=document.getElementById('obj_jahr_select');
  if(!nameSel || !jahrSel) return;
  if(!objekte.length){ nameSel.innerHTML='<option>—</option>'; jahrSel.innerHTML=''; jahrSel.disabled=true; return; }
  const aktName=objName(objekte[aktivIdx],aktivIdx);
  const namen=objNameMruListe();
  if(!namen.some(n=>n.name===aktName)) namen.unshift({idx:aktivIdx, name:aktName}); /* aktives Objekt immer enthalten */
  nameSel.innerHTML=namen.map(n=>'<option value="'+n.idx+'"'+(n.name===aktName?' selected':'')+'>'+esc(n.name)+'</option>').join('');
  const jahre=objJahrListe(aktivIdx);
  jahrSel.disabled = jahre.length<=1;
  jahrSel.innerHTML=jahre.map(j=>'<option value="'+j.idx+'"'+(j.idx===aktivIdx?' selected':'')+'>'+esc(objektZeitraum(j.idx===aktivIdx?snapshot():objekte[j.idx])||'—')+'</option>').join('');
}
function onObjTitelChange(sel){ waehleObjekt(+sel.value); }
function onObjJahrChange(sel){ waehleObjekt(+sel.value); }
/* US-91: „Öffnen"-Dialog – alle Objekte, Suche, progressive Gruppierung (nkObjekteGruppieren). */
function openObjektDialog(){ const s=document.getElementById('objekt_suche'); if(s) s.value=''; renderObjektDialog();
  const ov=document.getElementById('objekt_overlay'); if(ov) ov.hidden=false; if(s) s.focus(); }
function closeObjektDialog(){ const ov=document.getElementById('objekt_overlay'); if(ov) ov.hidden=true; }
function waehleObjekt(idx){ closeObjektDialog(); switchObjekt(idx); }
/* Ralf-Fund 2026-07-10: ein natives prompt()/confirm() VOR showDirectoryPicker() (docs.js) lässt
   Chromes kurze "User Activation" nach dem ursprünglichen Menü-Klick verstreichen - der Ordner-
   Dialog öffnet sich danach lautlos nicht mehr. Diese beiden seitenintegrierten Dialoge ersetzen
   die nativen prompt()/confirm()-Aufrufe VOR einer Ordnerauswahl: ihr eigener "Weiter"-Klick ist
   selbst ein frischer Klick, der showDirectoryPicker() direkt im selben Handler öffnen kann,
   unabhängig davon, wie lange der Dialog vorher offen stand. Callback-Vertrag: async, ohne Argument
   (Bestätigungs-Dialog) bzw. mit dem eingegebenen Namen (Namens-Dialog); liefert {ok:false} bei
   Abbruch/Fehler (Dialog bleibt offen, erneuter "Weiter"-Klick = neue frische Aktivierung) oder
   {ok:true, msg?} bei Erfolg (Dialog schließt, msg wird danach angezeigt). */
/* US-159: Rückfrage mit ausgeschriebenen Antworten statt „OK/Abbrechen“. antworten=[{wert,text,haupt}];
   liefert den Wert der gewählten Antwort, bei Escape (oder einer neuen Rückfrage) den Wert `abbruch`. */
let _frageCallback = null, _frageAbbruchWert = null;
function frageAuswahl(titel, text, antworten, abbruch){
  if(_frageCallback) _frageAbbruch();
  document.getElementById('fragedlg_titel').textContent=titel; document.getElementById('fragedlg_text').textContent=text;
  const box=document.getElementById('fragedlg_knoepfe'); box.innerHTML=''; box.classList.toggle('untereinander', antworten.length>2);
  antworten.forEach(a=>{ const b=document.createElement('button'); b.type='button'; b.id='fragedlg_'+a.wert; b.className=a.haupt?'btn-primary':'btn-ghost'; b.textContent=a.text; b.onclick=()=>_frageAntwort(a.wert); box.appendChild(b); });
  document.getElementById('fragedlg_overlay').hidden=false; (box.querySelector('.btn-primary')||box.firstChild).focus();
  return new Promise(res=>{ _frageCallback=res; _frageAbbruchWert=abbruch; });
}
function _frageAntwort(val){ document.getElementById('fragedlg_overlay').hidden=true; const cb=_frageCallback; _frageCallback=null; if(cb) cb(val); }
function _frageAbbruch(){ _frageAntwort(_frageAbbruchWert); }
async function frageJaNein(titel, text, ja, nein){
  return (await frageAuswahl(titel, text, [{wert:'nein',text:nein||'Nein'},{wert:'ja',text:ja||'Ja',haupt:true}], 'nein'))==='ja';
}
let _namensdialogCallback = null;
function openNamensDialog(titel, hint, vorschlag, weiterLabel, onWeiter){
  const t=document.getElementById('namensdlg_titel'); if(t) t.textContent=titel;
  const h=document.getElementById('namensdlg_hint'); if(h) h.textContent=hint||'';
  const inp=document.getElementById('namensdlg_input'); if(inp) inp.value=vorschlag||'';
  const b=document.getElementById('namensdlg_weiter'); if(b) b.textContent=weiterLabel||'Weiter';
  _namensdialogCallback=onWeiter;
  const ov=document.getElementById('namensdlg_overlay'); if(ov) ov.hidden=false;
  if(inp){ inp.focus(); inp.select(); }
}
function closeNamensDialog(){ const ov=document.getElementById('namensdlg_overlay'); if(ov) ov.hidden=true; _namensdialogCallback=null; }
async function _namensdialogWeiter(){
  const inp=document.getElementById('namensdlg_input');
  const name=(inp&&inp.value||'').trim();
  if(!name){ alert('Bitte einen Namen eingeben.'); if(inp) inp.focus(); return; }
  const cb=_namensdialogCallback; if(!cb) return;
  const erg=await cb(name);
  if(erg && erg.ok){ closeNamensDialog(); if(erg.msg) alert(erg.msg); }
}
let _bestaetigdialogCallback = null;
function openBestaetigDialog(titel, text, weiterLabel, onWeiter){
  const t=document.getElementById('bestaetigdlg_titel'); if(t) t.textContent=titel;
  const x=document.getElementById('bestaetigdlg_text'); if(x) x.textContent=text;
  const b=document.getElementById('bestaetigdlg_weiter'); if(b) b.textContent=weiterLabel||'Weiter';
  _bestaetigdialogCallback=onWeiter;
  const ov=document.getElementById('bestaetigdlg_overlay'); if(ov) ov.hidden=false;
}
function closeBestaetigDialog(){ const ov=document.getElementById('bestaetigdlg_overlay'); if(ov) ov.hidden=true; _bestaetigdialogCallback=null; }
async function _bestaetigdialogWeiter(){
  const cb=_bestaetigdialogCallback; if(!cb) return;
  const erg=await cb();
  if(erg && erg.ok){ closeBestaetigDialog(); if(erg.msg) alert(erg.msg); }
}
function renderObjektDialog(){
  const box=document.getElementById('objekt_liste'); if(!box) return;
  const q=(((document.getElementById('objekt_suche')||{}).value)||'').toLowerCase().trim();
  const items=objekte.map((d,i)=>({ idx:i, name:String((d.objekt&&(d.objekt.name||d.objekt.addr))||('Objekt '+(i+1))).trim(), jahr:objektJahr(d), label:objektLabel(d,i) }));
  const farbKnopf=n=>{ const f=objFarbe(n); return f?'<button type="button" class="farb-knopf" title="Farbe: '+f[0]+' – klicken für die nächste" aria-label="Farbe von '+esc(n)+' ändern, jetzt '+f[0]+'" onclick="objFarbeWeiter('+esc(JSON.stringify(n))+')">'+objPunkt(n)+'</button>':''; };
  const match=it=> !q || it.label.toLowerCase().includes(q);
  if(nkObjekteGruppieren(items.map(it=>({name:it.name, jahr:it.jahr})))){
    box.className='dlg-list';
    const order=[], map={};
    items.forEach(it=>{ if(!map[it.name]){ map[it.name]=[]; order.push(it.name); } map[it.name].push(it); });
    box.innerHTML=order.map(name=>{ const yrs=map[name].filter(match); if(!yrs.length) return '';
      return '<div class="dlg-grp-name">'+farbKnopf(name)+esc(name)+'</div><div class="dlg-years">'+
        yrs.map(it=>'<button class="dlg-yr'+(it.idx===aktivIdx?' dlg-cur':'')+'" onclick="waehleObjekt('+it.idx+')">'+esc(objektZeitraum(objekte[it.idx])||'—')+'</button>').join('')+'</div>'; }).join('')
      || '<div class="dlg-grp-name">Kein Treffer</div>';
  } else {
    box.className='dlg-list dlg-flat';
    const hits=items.filter(match);
    box.innerHTML=hits.map(it=>'<div class="dlg-zeile">'+farbKnopf(it.name)+'<button class="'+(it.idx===aktivIdx?'dlg-cur':'')+'" onclick="waehleObjekt('+it.idx+')">'+esc(it.label)+'</button></div>').join('') || '<button disabled>Kein Treffer</button>';
  }
}
/* US-91: „Zuletzt verwendet" – MRU als Flyout im Datei-Menü. */
function toggleMruSub(ev){ ev.stopPropagation(); const s=document.getElementById('mru_sub'); if(!s) return; if(s.hidden){ renderMruSub(); s.hidden=false; } else s.hidden=true; }
function renderMruSub(){ const s=document.getElementById('mru_sub'); if(!s) return;
  const list=[]; mru.forEach(sig=>{ const i=objekte.findIndex(d=>objSignatur(d)===sig); if(i>=0 && !list.some(x=>x.idx===i)) list.push({idx:i, label:objektLabel(objekte[i],i)}); });
  if(!list.length){ s.innerHTML='<button disabled>– noch keine –</button>'; return; }
  s.innerHTML=list.map((x,n)=>'<button onclick="waehleObjekt('+x.idx+');toggleDateiMenu(true)"><span class="mru-num">'+(n+1)+'</span><span style="flex:1">'+esc(x.label)+'</span></button>').join('')
    +'<div class="menu-sep"></div><button onclick="openObjektDialog();toggleDateiMenu(true)">Alle Objekte öffnen…</button>'; }
function renderAll(){ renderObjTitle(); renderVorjahrBanner(); renderSchnellstart(); fillObjektKopf();
  renderAbrStatus();
  renderEinheiten(); renderVoraus(); renderKosten();
  const r=RENDERERS[ui.current]; if(r) r(); /* aktuellen Reiter über dieselbe Tabelle wie go() rendern */
  renderStepper(); }
/* Speicher: Objektwechsel mit Schutz vor stillem Mitschleppen ungespeicherter Änderungen.
   Bei ungespeichertem Stand eine Rückfrage mit drei Antworten (US-159). Ohne Speichern geht es zurück
   auf den gespeicherten Stand; ein nie gespeichertes neues Objekt (kein savedData) behält seinen
   Arbeitsstand. Ist alles gespeichert, läuft der Wechsel ohne Verzögerung durch. */
async function switchObjekt(idx){
  idx=Math.max(0,Math.min(+idx,objekte.length-1));
  if(idx===aktivIdx){ return; }
  if(!istGespeichert()){
    const verwerfen=!!savedData[aktivIdx];
    const wahl=await frageAuswahl('Änderungen speichern?', '„'+objektLabel(snapshot(),aktivIdx)+'“ hat ungespeicherte Änderungen.'+(verwerfen?'':' Es wurde noch nie gespeichert, der Stand bleibt aber im Browser erhalten.'),
      [{wert:'speichern',text:'Speichern und wechseln',haupt:true},{wert:'ohne',text:verwerfen?'Änderungen verwerfen und wechseln':'Ohne Speichern wechseln'},{wert:'bleiben',text:'In diesem Objekt bleiben'}], 'bleiben');
    if(wahl==='bleiben'){ renderObjTitle(); return; }
    if(wahl==='speichern') speichern(); else if(verwerfen) verwerfeAenderungen();
  }
  saveState(); aktivIdx=idx; ladeDaten(objekte[aktivIdx]); ensureIds(); renderAll(); neuerVerlauf(); saveState(); updateSaveStatus();
}
/* US-91: Anlegen bewusst bestätigen (Objekte entstehen sonst zu beiläufig). Das aktuelle Objekt
   bleibt erhalten und ist über „Öffnen"/„Zuletzt verwendet" wieder erreichbar. */
/* Ralf-Vorgabe 2026-07-09: "Neu" hieß bisher immer "Neues Objekt" (irreführend, sobald mehrere
   Objekte existieren) und fragte erst NACH dem Anlegen beiläufig nach einem Dokumentenordner.
   Jetzt: Name zuerst abfragen (mit Tipp zur verkürzten Anschrift, Ralf-Vorgabe 2026-07-10: Name vor
   Ordner - Vermieter haben den Objektnamen im Kopf, den Speicherort überlegen sie sich danach), Name
   direkt in Straße & Hausnummer übernehmen. Die Namensabfrage läuft über den seitenintegrierten
   Dialog (nicht mehr prompt()) - ein blockierender nativer Dialog VOR showDirectoryPicker() lässt
   die dafür nötige "User Activation" verstreichen, siehe openNamensDialog weiter oben. Ohne
   Datenablage-Unterstützung (kein Chromium) bleibt es beim einfachen Rückfrage-Confirm (kein Ordner
   involviert, daher unkritisch). */
async function neuesObjekt(){
  const v2moeglich = typeof dokVerfuegbar==='function' && dokVerfuegbar();
  if(v2moeglich){
    openNamensDialog('Neues Objekt anlegen', 'Tipp: eine kurze/verkürzte Anschrift eignet sich gut, z. B. „Lindenhof" oder „Musterstr. 12". Im nächsten Schritt wählst du den Ordner, in dem das Objekt angelegt wird.'+DOK_ERLAUBNIS_TEXT, '', 'Ordner wählen', _neuesObjektMitName);
    return;
  }
  if(!confirm('Neues, leeres Objekt anlegen?\n\nDas aktuelle Objekt bleibt erhalten und ist über „Datei → Öffnen" oder „Zuletzt verwendet" wieder erreichbar.')) return;
  saveState();
  const frisch = makeFreshDaten();
  objekte.push(frisch); aktivIdx=objekte.length-1; ladeDaten(frisch); ensureIds(); ui.current=0; renderAll(); go(0); neuerVerlauf(); saveState(); updateSaveStatus();
  ordnerFehlt('Objekt angelegt – aber ohne Objektordner.'); /* US-145 */
}
async function _neuesObjektMitName(name){
  const erg = await _dokOrdnerFuerNamenAnlegen(name); /* Picker + Unterordner, ohne Id-Cache (die Objekt-ID entsteht erst unten) */
  if(!erg) return {ok:false}; /* abgebrochen/fehlgeschlagen - Dialog bleibt offen, erneuter Klick = neue Aktivierung */
  const frisch = makeFreshDaten();
  frisch.objekt.name=name; frisch.objekt.addr=name;
  if(!(await dokDateiFrei(erg.root, nkObjektDateiname(frisch)))) return {ok:false}; /* US-175 */
  saveState();
  objekte.push(frisch); aktivIdx=objekte.length-1; ladeDaten(frisch); ensureIds();
  _dokObjektRootCache[state.objekt.id]=erg.root; await _dokObjektRootSetzen(state.objekt.id, erg.root);
  /* Ralf-Vorgabe 2026-07-09: bislang entstand beim Anlegen NUR der Ordner, keine Objektdatei –
     "Speichern" (Strg+S) schreibt nach wie vor nur ins localStorage, "Speichern unter…" hätte eine
     ZWEITE, eigenständige Objekt-ID angelegt. Daher hier direkt die erste JSON in den neuen Ordner
     schreiben (dokJsonSpeichern findet den Root schon im Cache, fragt also nicht erneut). */
  const dateiname = nkObjektDateiname(snapshot());
  const schreibRes = await dokJsonSpeichern(state.objekt, dateiname, JSON.stringify(nkMitHerkunft(snapshot(),UMGEBUNG),null,2), true);
  if(schreibRes.ok){ markGespeichert(); markDateiGesichert(); } /* US-173: liegt schon als Datei im Ordner, also nichts Ungespeichertes */
  ui.current=0; renderAll(); go(0); neuerVerlauf(); saveState(); updateSaveStatus();
  /* Der Browser liefert aus Sicherheitsgründen keinen absoluten Dateisystem-Pfad, nur Ordnernamen –
     daher als Orientierung die Namenskette statt eines echten Pfads. */
  return {ok:true, msg:'Ordner angelegt:\n'+nkPfadText(erg.eltern.name, erg.ordnername)+'\n\nDort liegen künftig die Belege und die Objektdatei ('+(schreibRes.ok?dateiname:'Fehler beim Schreiben')+') dieses Objekts.'};
}
/* US-91: aktuelles Objekt löschen (mit Bestätigung) – damit versehentlich angelegte Objekte
   wieder entfernt werden können.
   Ralf-Vorgabe 2026-07-13: der verknüpfte Dokumentenordner wird NIE angefasst (weder gelöscht noch
   verschoben) – die File System Access API kennt keinen Papierkorb, removeEntry() löscht endgültig.
   Stattdessen nennt der Warnhinweis den Ordnernamen, damit sichtbar bleibt, was ggf. manuell im
   Finder/Explorer aufzuräumen ist (dort gibt es einen echten Papierkorb). */
async function objektLoeschen(){
  if(!objekte.length) return;
  const name = objektLabel(objekte[aktivIdx], aktivIdx);
  let ordnerHinweis = '';
  if(state.objekt.id && typeof dokObjektOrdnerName==='function'){
    const on = await dokObjektOrdnerName(state.objekt.id);
    if(on) ordnerHinweis = '\n\nHinweis: der verknüpfte Objektordner „'+on+'" bleibt davon unberührt auf der Festplatte erhalten – bei Bedarf dort manuell aufräumen.';
  }
  const msg = (objekte.length<=1
    ? 'Dies ist das einzige Objekt. „Löschen" leert es und lädt ein neues, leeres Objekt.\n\nFortfahren?'
    : 'Objekt „'+name+'" wirklich löschen? Das kann nicht rückgängig gemacht werden.') + ordnerHinweis;
  if(!confirm(msg)) return;
  /* US-175: vor dem Löschen prüfen, ob ein anderer Jahrgang den Ordner noch nutzt – danach trägt das neue, leere Objekt oft dieselbe Nummer. */
  const altId=state.objekt.id, geteilt=objekte.some((d,i)=>i!==aktivIdx&&d.objekt&&d.objekt.id===altId);
  deleteAktivesObjekt(); if(!geteilt && typeof dokObjektOrdnerVergessen==='function') await dokObjektOrdnerVergessen(altId, true); sicherungBannerAuffrischen(); ui.current=0; renderAll(); go(0); neuerVerlauf(); updateSaveStatus();
}
/* US-76/US-84: Backup-Hinweis nach PDF-Export. „Gespeichert" (US-84) bedeutet nur localStorage,
   nicht „als Datei auf dem PC". Daher wird der Hinweis nur eingeblendet, wenn der aktuelle Stand
   NICHT als Datei gesichert ist (istDateiGesichert). Aufruf aus pdf.js; „×" blendet aus. */
function showBackupHinweis(){ const b=document.getElementById('backup_hinweis'); if(!b) return; b.style.display = istDateiGesichert() ? 'none' : 'flex'; }
function dismissBackupHinweis(){ const b=document.getElementById('backup_hinweis'); if(b) b.style.display='none'; }
/* US-65/US-173: Datei in den Download-Ordner legen. Bewusst ohne den Speicherdialog von Chrome: Er warnt mit „Website kann
   vorgenommene Änderungen sehen", was dem Versprechen „alle Daten bleiben auf deinem Rechner" zu widersprechen scheint. */
async function schreibeDatei(json, vorschlag){
  const blob=new Blob([json],{type:'application/json;charset=utf-8'});
  const a=document.createElement('a'); a.href=URL.createObjectURL(blob); a.download=vorschlag;
  document.body.appendChild(a); a.click(); document.body.removeChild(a); URL.revokeObjectURL(a.href);
  return { ok:true, dateiname:vorschlag };
}
/* US-76/US-173: aktuelles Objekt sichern (Knopf nach dem PDF): in den Objektordner, falls verknüpft, sonst als Download. */
async function exportObjekt(){
  const d=nkClone(snapshot()), r=await dokJsonAutoSpeichern(d, aktivIdx);
  let wo; if(r.ok) wo='im Objektordner „'+r.ordner+'“'; else { await schreibeDatei(JSON.stringify(nkMitHerkunft(d,UMGEBUNG),null,2), nkObjektDateiname(d)); dateiStandMerken(d); wo='im Download-Ordner deines Browsers'; }
  nkSpeicherDauerhaftAnfragen(); dismissBackupHinweis(); /* US-137 */
  alert('Gesichert: „'+nkObjektDateiname(d)+'“ '+wo+'.');
  return true;
}
/* US-137/US-173: alle Objekte in EINE Sicherungsdatei schreiben (Wiederherstellung über „Aus Datei…"), ohne erneute Ordnerwahl:
   neben die Objektordner, sonst in den Download-Ordner. Die Uhrzeit im Namen verhindert, dass eine Sicherung eine frühere ersetzt. */
async function exportAlleObjekte(){
  saveState();
  const jetzt=new Date(), z=n=>String(n).padStart(2,'0'), stand=nkClone(objekte);
  const name='NeKoFix-Sicherung-'+jetzt.getFullYear()+'-'+z(jetzt.getMonth()+1)+'-'+z(jetzt.getDate())+'-'+z(jetzt.getHours())+z(jetzt.getMinutes())+z(jetzt.getSeconds())+'.json';
  const json=JSON.stringify(nkMitHerkunft(nkSicherungBauen(stand, jetzt.toISOString()),UMGEBUNG),null,2);
  const ordner=await dokInElternordner(name, json); if(!ordner) await schreibeDatei(json, name);
  stand.forEach(dateiStandMerken); nkSpeicherDauerhaftAnfragen(); dismissBackupHinweis();
  alert('Gesichert: '+stand.length+' Objekt'+(stand.length===1?'':'e')+' in „'+name+'“ '+(ordner?'im Ordner „'+ordner+'“':'im Download-Ordner deines Browsers')+'.\n\nWiederherstellen: Datei → Objekt öffnen… → Aus Datei… (JSON).');
  return true;
}
/* US-165: Vor dem Jahreswechsel klären, wer zum Periodenende auszieht. Setzt „läuft" in der Kopie d;
   Rückgabe false = abgebrochen. */
async function _auszuegeKlaeren(d){
  const u=nkEndeUnklar(d); if(!u.length) return true;
  const am=fmtDatum(d.objekt.bis), setze=(x,bleibt)=>{ d.einheiten[x.ei].mv[x.mi].laeuft=bleibt; }, wer=x=>'„'+x.mieter+'“ ('+x.einheit+')';
  const frage=(l,einzeln)=>{ const n=l.length===1;
    return frageAuswahl('Auszug zum '+am+'?', (n?'Bei '+wer(l[0])+' ist':'Bei diesen Mietern ist')+' der '+am+' als Ende eingetragen'+(n?'.':':\n'+l.map(x=>'• '+wer(x)).join('\n'))+'\n\n'+(n?'Zieht dieser Mieter aus oder läuft der Vertrag weiter?':'Ziehen sie aus oder laufen die Verträge weiter?')+' Wer auszieht, wird nicht ins neue Jahr übernommen.',
      [{wert:'bleibt',text:n?'Vertrag läuft weiter':'Alle Verträge laufen weiter'},{wert:'auszug',text:n?'Mieter zieht aus':'Alle ziehen aus'}].concat(einzeln?[{wert:'einzeln',text:'Einzeln entscheiden'}]:[], [{wert:'abbruch',text:'Abbrechen, kein neues Jahr anlegen'}]), 'abbruch'); };
  const w=await frage(u, u.length>1); if(w==='abbruch') return false;
  if(w!=='einzeln'){ u.forEach(x=>setze(x,w==='bleibt')); return true; }
  for(const x of u){ const e=await frage([x],false); if(e==='abbruch') return false; setze(x,e==='bleibt'); }
  return true;
}
/* US-11: Folgejahr aus dem aktiven Objekt anlegen */
async function neuesJahrAusVorjahr(){
  const jahrAlt=objektJahr(snapshot()); const jahrNeu=jahrAlt?(+jahrAlt+1):'';
  if(!confirm('Neues Abrechnungsjahr'+(jahrNeu?' '+jahrNeu:'')+' aus „'+objektLabel(snapshot(),aktivIdx)+'" anlegen?\n\nStammdaten, Kostenarten und Verteilerschlüssel werden übernommen. Die Kostenbeträge werden mit den Vorjahreswerten vorbelegt und markiert; sie sind aktiv zu prüfen und zu übernehmen. Verbräuche, CO₂-Werte und Arbeitskosten (§ 35a) beginnen leer. Ausgezogene Mieter werden nicht übernommen. Ein Einzug im neuen Jahr behält sein Datum.')) return;
  saveState();
  const quelle=nkClone(snapshot()); if(nkEndeUnklar(quelle).length && !(await _auszuegeKlaeren(quelle))) return;
  const neu=nkVorjahrUebernehmen(quelle);
  if(objekte.some(d=>objSignatur(d)===objSignatur(neu)) && !confirm('Für diese Adresse und diesen Zeitraum gibt es bereits ein Objekt. Trotzdem ein weiteres anlegen?')) return;
  /* US-161: laufende Checklisten ziehen ins neue Jahr um, damit sie nicht doppelt gepflegt werden. */
  if(neu.einheiten.some(e=>e.wechsel)){ const sauber=istGespeichert(); state.einheiten.forEach(e=>{ delete e.wechsel; }); objekte[aktivIdx]=snapshot(); if(sauber){ savedSigs[aktivIdx]=nkSig(objekte[aktivIdx]); savedData[aktivIdx]=nkClone(objekte[aktivIdx]); } }
  objekte.push(neu); aktivIdx=objekte.length-1; ladeDaten(objekte[aktivIdx]); ensureIds(); ui.current=0; renderAll(); go(0); neuerVerlauf(); saveState(); updateSaveStatus();
  vorjahrHinweisEinmal();
}
/* US-90: Einmalige Erklärung des Vorbeleg-/Übernehmen-Musters (beim ersten Jahreswechsel). */
function vorjahrHinweisEinmal(){
  try{ if(localStorage.getItem('nk_vorjahr_hint')) return; localStorage.setItem('nk_vorjahr_hint','1'); }catch(e){}
  alert('So funktioniert der Jahreswechsel:\n\n• Die Kostenbeträge sind mit den Vorjahreswerten vorbelegt und mit einem blauen Dreieck ▲ (oben rechts im Feld) markiert.\n• Prüfe jeden Wert und übernimm ihn: Klick auf das ▲ oder den Wert anpassen.\n• Solange noch Werte offen sind, lässt sich kein PDF erstellen.\n\nMit „Alle übernehmen" oben bestätigst du alle Werte auf einmal.');
}
function renderVorjahrBanner(){
  const box=document.getElementById('vorjahr_banner'); if(!box) return;
  if(!state.vorjahr){ box.innerHTML=''; return; }
  const offen=nkOffeneVorjahrKosten(state.kosten).length;
  if(!offen){ box.innerHTML=''; return; }
  box.innerHTML='<div class="vorjahr-banner"><span class="vb-text"><b>Aus dem Vorjahr vorbelegt.</b> '+offen+' Kostenbetr'+(offen===1?'ag ist':'äge sind')+' mit ▲ markiert und noch zu übernehmen: bitte prüfen und das blaue Dreieck anklicken (oder den Wert anpassen). Vor dem PDF müssen alle übernommen sein.</span><button onclick="confirmVorjahr()">Alle übernehmen</button></div>';
}
function confirmVorjahr(){
  state.vorjahr=false;
  (state.kosten||[]).forEach((k,i)=>{ if(k.vorjahr) store.betragBestaetigen(i); });
  (state.einheiten||[]).forEach(e=>{ e.vorjahr=false; (e.mv||[]).forEach(m=>{ m.vorjahr=false; }); });
  renderAll(); neuerVerlauf(); saveState(); updateSaveStatus();
}
/* UX-Review 2026-07-15 (Kano): optionaler Schnellstart-Hinweis – beantwortet "was mache ich
   zuerst?" beim allerersten Start (Beispieldaten) und bei jedem frischen, noch leeren Objekt
   (keine Kosten erfasst). Kein Zwangs-Wizard: nur klickbare Reiter-Links in der empfohlenen
   Reihenfolge; "×" blendet ihn dauerhaft aus (localStorage, objektübergreifend wie DOK_KEY). */
const SCHNELLSTART_KEY="nekofix-schnellstart-weg";
function schnellstartWeg(){ try{ return localStorage.getItem(SCHNELLSTART_KEY)==="1"; }catch(e){ return false; } }
function dismissSchnellstart(){ try{ localStorage.setItem(SCHNELLSTART_KEY,"1"); }catch(e){} renderSchnellstart(); }
function renderSchnellstart(){
  const box=document.getElementById('schnellstart_banner'); if(!box) return;
  const frisch=!(state.kosten||[]).length;
  const zeigen=!schnellstartWeg() && !(state.objekt&&state.objekt.freigeschaltet) && (frisch || ui.ersterStart);
  if(!zeigen){ box.innerHTML=''; return; }
  const step=(i,txt)=>'<button type="button" class="ss-step" onclick="go('+i+')">'+txt+'</button>';
  /* US-148: je Schritt eine Zeile; auf „Gebäude & Einheiten" offen, auf den übrigen Reitern eingeklappt. */
  box.innerHTML='<div class="schnellstart-banner"><details class="ss-text"'+(ui.current===0?' open':'')+'><summary>Schnellstart – so entsteht die erste Abrechnung</summary>'+
    (ui.ersterStart&&!frisch?'<div class="ss-demo">Zum Ausprobieren sind Beispieldaten geladen; ein eigenes Objekt legst du über „Datei → Neues Objekt …" an.</div>':'')+
    '<ol><li>'+step(0,'Gebäude & Einheiten')+' erfassen (Adresse, Zeitraum, Flächen)</li>'+
    '<li>'+step(7,'Mieter & Vertrag')+' erfassen (Mieter, Vorauszahlung)</li>'+
    '<li>'+step(2,'Heizung')+' und '+step(3,'Kosten')+' erfassen</li>'+
    '<li>'+step(5,'Fertige Abrechnung')+' prüfen und als PDF erzeugen</li></ol>'+
    '<div class="ss-demo">Die Reihenfolge ist nur eine Empfehlung – alle Bereiche sind jederzeit frei erreichbar.</div></details>'+
    '<button class="ss-x" onclick="dismissSchnellstart()" title="Hinweis dauerhaft ausblenden" aria-label="Hinweis dauerhaft ausblenden">×</button></div>';
}
/* UX-Review 2026-07-15 (Kano): ruhiger "Fertig!"-Moment – einmal je Objekt+Jahr (gleicher Schlüssel
   wie die Freischaltung, nkFreischaltKey), nur wenn das PDF versandfertig (freigeschaltet, ohne
   Wasserzeichen) erzeugt wurde. Aufruf aus pdf.js nach erfolgreichem Mieter-PDF-Export/-Versand. */
const FERTIG_KEY="nekofix-fertig-gezeigt";
function zeigeFertigMoment(){
  if(!(state.objekt && state.objekt.freigeschaltet)) return;
  let gezeigt=[]; try{ gezeigt=JSON.parse(localStorage.getItem(FERTIG_KEY)||'[]'); }catch(e){ gezeigt=[]; }
  if(!Array.isArray(gezeigt)) gezeigt=[];
  const key=nkFreischaltKey(state.objekt);
  if(gezeigt.indexOf(key)>=0) return;
  try{ localStorage.setItem(FERTIG_KEY, JSON.stringify(gezeigt.concat(key))); }catch(e){}
  const f=nkFertigMoment(state.einheiten, state.kosten, state.objekt);
  const t=document.getElementById('fertigdlg_text');
  if(t) t.textContent='Die Abrechnung'+(f.jahr?' '+f.jahr:'')+' für „'+((state.objekt.name||state.objekt.addr)||'')+'" ist versandfertig: '+
    f.mieter+' Mietverhältnis'+(f.mieter===1?'':'se')+' in '+f.einheiten+' Einheit'+(f.einheiten===1?'':'en')+', '+eur(f.summe)+' Kosten verteilt.';
  const ov=document.getElementById('fertigdlg_overlay'); if(ov) ov.hidden=false;
}
function closeFertigDialog(){ const ov=document.getElementById('fertigdlg_overlay'); if(ov) ov.hidden=true; }
/* US-147: Willkommensfenster beim ersten Start. Ohne Vorgabe aus der Adresse fragt es, womit es
   losgehen soll, und lässt sich nur über eine der Antworten verlassen. */
function zeigeWillkommen(){
  const fragen=startwahlOffen(), frisch=!(state.kosten||[]).length;
  const t=document.getElementById('willkommen_text');
  if(t) t.textContent = fragen ? 'Möchtest du dir NeKoFix zuerst mit Beispieldaten ansehen oder gleich mit deinem eigenen Objekt beginnen?'
    : (frisch ? 'Du startest mit einem leeren Objekt – du kannst sofort deine eigenen Daten erfassen (Gebäude & Einheiten, Mieter, Kosten).'
              : 'Zum Ausprobieren sind Beispieldaten geladen; ein eigenes Objekt legst du über „Datei → Neues Objekt …" an.');
  const w=document.getElementById('willkommen_wahl'), f=document.getElementById('willkommen_fuss');
  if(w) w.hidden=!fragen; if(f) f.hidden=fragen;
  const ov=document.getElementById('willkommen_overlay'); if(ov) ov.hidden=false;
}
function startwahl(art){
  if(!startwahlOffen()) return;
  if(art==='datei'){ document.getElementById('obj_import').click(); return; } /* Fenster bleibt offen, bis der Import gelingt */
  startwahlAbschliessen(true);
  ladeDaten(art==='demo' ? nkClone(_beispielDaten) : makeFreshDaten());
  if(state.objekt && !state.objekt.name) state.objekt.name=state.objekt.addr||'';
  ensureIds(); objekte=[snapshot()]; aktivIdx=0; savedSigs=objekte.map(d=>nkSig(d)); savedData=objekte.map(d=>nkClone(d));
  closeWillkommen(); ui.current=0; renderAll(); go(0); neuerVerlauf(); saveState(); updateSaveStatus();
}
/* US-147: Import während der Startfrage ersetzt den leeren Platzhalter. */
function startwahlDurchImport(){ if(!startwahlOffen()) return; startwahlAbschliessen(true); closeWillkommen(); }
function closeWillkommen(){ const ov=document.getElementById('willkommen_overlay'); if(ov) ov.hidden=true; }
/* US-144: Live-Dateien kommen nicht in die Testinstanz; Testdateien nur nach Rückfrage ins Live-System. */
function importHerkunftErlaubt(herkunft){
  const regel=nkImportRegel(UMGEBUNG, herkunft);
  if(regel==='sperren'){ alert('Diese Datei stammt aus dem Live-System. In der Testinstanz können keine Live-Daten geöffnet werden.'); return false; }
  if(regel==='fragen') return confirm(UMGEBUNG==='test'
    ? 'Die Herkunft dieser Datei ist unbekannt (sie wurde vor Einführung der Kennzeichnung gespeichert).\n\nIn die Testinstanz gehören keine echten Daten. Enthält die Datei nur Testdaten?'
    : 'Diese Datei stammt aus einer Testumgebung. Trotzdem in dein Live-System übernehmen?');
  return true;
}
function importObjekt(ev){ const f=ev.target.files&&ev.target.files[0]; if(!f){ return; }
  const dateiname=f.name; /* Speicher: Objektname (Header) folgt dem Dateinamen, nicht dem Adressfeld */
  const r=new FileReader();
  r.onload=function(){ try{ const {herkunft, daten:roh}=nkHerkunftTrennen(JSON.parse(r.result));
      if(!importHerkunftErlaubt(herkunft)) return;
      /* Due Diligence 2026-11-15 / US-137: Strukturprüfung vor Übernahme; Einzelobjekt oder Sicherungsdatei */
      const gelesen=nkSicherungLesen(roh);
      if(gelesen.fehler){ alert(gelesen.fehler); return; }
      if(gelesen.sicherung){ importSicherung(gelesen.objekte); return; }
      const d=gelesen.objekte[0];
      const sig=JSON.stringify(d);
      if(objekte.some(x=>JSON.stringify(x)===sig) && !confirm('Dieses Objekt ist bereits vorhanden (identische Daten). Trotzdem importieren?')) return;
      const nameAusDatei=nkNameAusDateiname(dateiname); /* Speicher: Header-Name aus Dateiname (ohne .json/NeKoFix-/-JJJJ) */
      if(nameAusDatei){ d.objekt=d.objekt||{}; d.objekt.name=nameAusDatei; }
      saveState(); startwahlDurchImport(); objekte.push(d); aktivIdx=objekte.length-1; ladeDaten(d); ensureIds(); ui.current=0; renderAll(); go(0); neuerVerlauf(); markGespeichert(); markDateiGesichert(); updateSaveStatus(); /* US-173: liegt ja als Datei vor */
    }catch(e){ alert('Datei konnte nicht gelesen werden.'); } finally{ ev.target.value=''; } };
  r.readAsText(f); }
/* US-137: Sicherungsdatei einlesen – jedes noch nicht (identisch) vorhandene Objekt wird ergänzt;
   bestehende Objekte bleiben unverändert. */
function importSicherung(liste){
  const vorhanden=new Set(objekte.map(x=>JSON.stringify(x)));
  const neu=liste.filter(d=>!vorhanden.has(JSON.stringify(d)));
  const doppelt=liste.length-neu.length;
  if(!neu.length){ alert('Alle '+liste.length+' Objekte der Sicherung sind bereits vorhanden – nichts zu tun.'); return; }
  if(!confirm('Sicherungsdatei mit '+liste.length+' Objekt'+(liste.length===1?'':'en')+'.\n\n'+neu.length+' werden ergänzt'+(doppelt?', '+doppelt+' sind bereits identisch vorhanden und werden übersprungen':'')+'. Bestehende Objekte bleiben unverändert.\n\nFortfahren?')) return;
  saveState(); startwahlDurchImport();
  neu.forEach(d=>{ objekte.push(nkClone(d)); savedSigs.push(nkSig(d)); savedData.push(nkClone(d)); dateiStandMerken(d); });
  aktivIdx=objekte.length-1; ladeDaten(objekte[aktivIdx]); ensureIds(); ui.current=0; renderAll(); go(0); neuerVerlauf(); markGespeichert(); markDateiGesichert(); updateSaveStatus();
  alert(neu.length+' Objekt'+(neu.length===1?'':'e')+' wiederhergestellt.');
}

/* ---------- App-Rahmen: Status, Verlauf (Undo/Redo), Vorjahr-Umschaltung (US-118 AC-4) ---------- */
/* ---------- US-192: Abrechnung abschließen, danach vor Änderungen nachfragen ---------- */
let _abBasis=null, _abTimer=0, _abFeld=null;
function istAbgeschlossen(d){ return (d||state).abrechnungStatus==='abgeschlossen'; }
function abrStatusText(d){ const am=((d||state).objekt||{}).abgeschlossenAm; return istAbgeschlossen(d)?'Abgeschlossen'+(am?' am '+fmtDatum(am):''):'In Arbeit'; }
function renderAbrStatus(){ const b=document.getElementById('abr_status'); if(b){ b.textContent=(istAbgeschlossen()?'✓ ':'')+abrStatusText(); } renderAbrJahre(); renderAbschluss(); }
function abrAbschliessen(zu){ store.setAbrechnungStatus(zu?'abgeschlossen':'inArbeit',heute()); abschlussBasis(); }
/* Vergleichsstand: letzter Stand, in dem das Ergebnis dem abgeschlossenen entsprach */
function abschlussBasis(){ clearTimeout(_abTimer); _abTimer=0; _abBasis=istAbgeschlossen()?{sig:nkAbrechnungsSig(snapshot()),daten:nkClone(snapshot())}:null; renderAbrStatus(); }
function abschlussPruefen(){
  if(!istAbgeschlossen()){ _abBasis=null; return; }
  if(!_abBasis){ abschlussBasis(); return; }
  if(nkAbrechnungsSig(snapshot())===_abBasis.sig){ _abBasis.daten=nkClone(snapshot()); clearTimeout(_abTimer); _abTimer=0; return; }
  _abFeld=document.activeElement; if(!_abTimer) _abTimer=setTimeout(_abschlussFragen,0);
}
/* Erst fragen, wenn das Feld verlassen ist und kein anderer Dialog offen steht. */
async function _abschlussFragen(){
  _abTimer=0; if(!_abBasis||!istAbgeschlossen()||nkAbrechnungsSig(snapshot())===_abBasis.sig) return;
  const f=document.activeElement, tippt=f&&f===_abFeld&&(f.tagName==='TEXTAREA'||(f.tagName==='INPUT'&&!/^(checkbox|radio|button|submit)$/.test(f.type))), csv=document.getElementById('csv_overlay');
  if(tippt||_frageCallback||document.querySelector('.overlay-obj:not([hidden])')||(csv&&csv.style.display!=='none')){ _abTimer=setTimeout(_abschlussFragen,300); return; }
  const w=await frageAuswahl('Abgeschlossene Abrechnung ändern?','Die Abrechnung '+objektZeitraum(snapshot())+' ist '+abrStatusText().replace('A','a')+'. Deine Änderung wirkt sich auf sie aus.',
    [{wert:'zurueck',text:'Änderung zurücknehmen',haupt:true},{wert:'bleibt',text:'Ändern, Abrechnung bleibt abgeschlossen'},{wert:'oeffnen',text:'Ändern und wieder in Arbeit nehmen'}],'zurueck');
  if(!_abBasis) return;
  if(w==='zurueck'){ histErsetze(_abBasis.daten); renderAll(); updateHistButtons(); updateSaveStatus(); abschlussBasis(); }
  else if(w==='oeffnen') abrAbschliessen(false); else abschlussBasis();
}
document.addEventListener('focusout',()=>{ if(_abTimer){ clearTimeout(_abTimer); _abTimer=setTimeout(_abschlussFragen,0); } });
/* US-82: Undo/Redo – Bedienung. Datenlogik liegt in core.js (histUndo/histRedo/histReset). */
function undo(){ if(histUndo()){ renderAll(); abschlussBasis(); } updateHistButtons(); }
function redo(){ if(histRedo()){ renderAll(); abschlussBasis(); } updateHistButtons(); }
function neuerVerlauf(){ histReset(); updateHistButtons(); abschlussBasis(); } /* an Objekt-Grenzen (Wechsel/Neu/Import/Vorjahr/Start) */
function updateHistButtons(){
  const u=document.getElementById('btn_undo'), r=document.getElementById('btn_redo');
  if(u) u.disabled=!histCanUndo();
  if(r) r.disabled=!histCanRedo();
}
/* saveState, loadState, resetState, commit/scheduleSave: in core.js (US-33b). */
/* US-194/195: Wächter für alle Zahlenfelder (type=text, inputmode=decimal). Läuft vor den Feld-Handlern (capture), deshalb kann kein Feld ihn
   umgehen. 1. Tausenderpunkte rücken beim Tippen nach (nkPunkteNachziehen). 2. Nicht eindeutig Lesbares erreicht die Daten nie; beim
   Verlassen kommt der alte Wert zurück, mit Hinweis. 3. Springt ein Wert etwa um das Tausendfache, wird nachgefragt.
   Ein per Skript geänderter Wert kann das „change“ beim Verlassen unterdrücken, dann wird es nachgeholt. data-freitext nimmt ein Feld aus. */
let _zahlHinweisTimer=0;
function zahlHinweisZu(){ clearTimeout(_zahlHinweisTimer); document.getElementById('zahl_hinweis').hidden=true; }
function zahlHinweis(el, text){ const h=document.getElementById('zahl_hinweis'), r=el.getBoundingClientRect(); h.textContent=text; h.hidden=false;
  h.style.left=Math.max(8,Math.min(r.left,innerWidth-h.offsetWidth-8))+'px'; h.style.top=Math.max(8,Math.min(r.bottom+4,innerHeight-h.offsetHeight-8))+'px';
  clearTimeout(_zahlHinweisTimer); _zahlHinweisTimer=setTimeout(zahlHinweisZu, 9000); }
(function(){
  let vorher=null, offen=null, basis=null, frei=false;
  const zahlfeld=el=>el instanceof HTMLInputElement && el.inputMode==='decimal' && el.type==='text' && !el.readOnly && !('freitext' in el.dataset);
  const alt=el=>basis&&basis.el===el?basis:{ text:'', einheit:'', wert:0 };
  const merke=el=>{ const einheit=el.value.replace(/^[\s\d.,+-]+/,''); basis={ el, text:el.value, einheit, wert:nkZahlLesen(el.value,einheit).wert }; };
  const melde=(el,art)=>{ frei=true; try{ el.dispatchEvent(new Event(art,{bubbles:true})); }finally{ frei=false; } };
  const zurueck=(el,b)=>{ el.value=b.text; melde(el,'input'); if(el.hasAttribute('oninput')&&el.hasAttribute('onchange')) melde(el,'change'); if(!el.isConnected&&RENDERERS[ui.current]) RENDERERS[ui.current](); };
  document.addEventListener('focusin', e=>{ if(zahlfeld(e.target)) merke(e.target); }, true);
  document.addEventListener('beforeinput', e=>{ vorher=zahlfeld(e.target)?{ el:e.target, text:e.target.value }:null; }, true);
  document.addEventListener('input', e=>{ const v=vorher, el=e.target; vorher=null; if(frei || !zahlfeld(el)) return; zahlHinweisZu();
    if(v && v.el===el && (/^delete/.test(e.inputType||'') || (e.inputType==='insertText' && /^\d$/.test(e.data||'')))){ const r=nkPunkteNachziehen(v.text, el.value, el.selectionStart); if(r){ el.value=r.text; el.setSelectionRange(r.pos, r.pos); offen=el; } }
    if(!nkZahlLesen(el.value, alt(el).einheit).ok) e.stopPropagation(); }, true);
  document.addEventListener('change', e=>{ const el=e.target; if(el===offen) offen=null; if(frei || !zahlfeld(el)) return;
    const b=alt(el), r=nkZahlLesen(el.value, b.einheit), d=el.dataset, grenze=r.ok&&!r.leer&&((d.min&&r.wert<+d.min)||(d.max&&r.wert>+d.max));
    if(!r.ok || grenze){ e.stopPropagation(); const text=el.value.trim(); zurueck(el,b);
      zahlHinweis(el, (grenze?'„'+text+'“ liegt nicht zwischen '+d.min+' und '+d.max+'.':'„'+text+'“ ist keine eindeutige Zahl.')+(/\d/.test(b.text)?' Es bleibt bei „'+b.text.trim()+'“.':' Das Feld bleibt leer.')+(grenze?'':' Schreibe zum Beispiel 1.234,50.')); return; }
    if(!r.leer && nkTausenderSprung(b.wert, r.wert)){ e.stopPropagation(); const neu=el.value.trim();
      frageAuswahl('Stimmt dieser Wert?','Der Wert ändert sich etwa um das Tausendfache: von „'+b.text.trim()+'“ auf „'+neu+'“.',[{wert:'zurueck',text:'Nein, zurück zu '+b.text.trim(),haupt:true},{wert:'neu',text:'Ja, '+neu+' stimmt'}],'zurueck')
        .then(w=>{ if(w==='neu') melde(el,'change'); else zurueck(el,b); renderNavPlausi(); }); return; }
    merke(el); }, true);
  document.addEventListener('blur', e=>{ if(e.target!==offen) return; offen=null; e.target.dispatchEvent(new Event('change',{bubbles:true})); }, true);
  ['wheel','touchmove'].forEach(n=>document.addEventListener(n, zahlHinweisZu, { capture:true, passive:true })); /* nur eigenes Scrollen: Springt die Seite beim Feldwechsel, soll der Hinweis lesbar bleiben */
})();
document.addEventListener('input', commit);  /* Sicherheitsnetz für nicht über den Store laufende Eingaben */
document.addEventListener('change', commit);
window.addEventListener('beforeunload', function(e){ if(_resetInProgress || speicherSperre()) return; saveState(); if(!istGespeichert()){ e.preventDefault(); e.returnValue=''; } }); /* US-84: bei ungespeicherten Änderungen warnen (Arbeitsstand bleibt im Browser); _resetInProgress (core.js): resetState() lässt hier NICHT erneut den alten Stand zurückschreiben */
/* US-82: Button-Status nach jeder Eingabe aktualisieren (nach commit, daher hier registriert). */
document.addEventListener('input', updateHistButtons);
document.addEventListener('change', updateHistButtons);
/* US-82: Tastenkürzel – Strg/Cmd+Z = Undo, Strg/Cmd+Shift+Z bzw. Strg/Cmd+Y = Redo. */
document.addEventListener('keydown', function(e){
  if(!(e.metaKey||e.ctrlKey) || e.altKey) return;
  const k=(e.key||'').toLowerCase();
  if(k==='z'){ e.preventDefault(); if(e.shiftKey) redo(); else undo(); }
  else if(k==='y'){ e.preventDefault(); redo(); }
  else if(k==='s'){ e.preventDefault(); if(e.shiftKey) speichernUnter(); else speichernBefehl(); } /* US-84: Strg/Cmd+S speichern, +Shift = Speichern unter */
  else if(k==='o'){ e.preventDefault(); toggleDateiMenu(true); openObjektDialog(); } /* US-91: Strg+O = Öffnen-Dialog */
  else if(k==='n'){ e.preventDefault(); neuesObjekt(); } /* US-91: Strg+N = Neu (Browser fängt es ggf. ab) */
});

/* US-59: Vorjahres-Toggle per Alt+V (Microsoft-Entsprechung der Option-Taste auf dem Mac). Über
   e.code='KeyV', weil Alt+V auf dem Mac als Sonderzeichen ankommt; preventDefault verhindert das. */
document.addEventListener('keydown', function(e){
  if(e.metaKey||e.ctrlKey || !e.altKey) return;
  if(e.code!=='KeyV' && (e.key||'').toLowerCase()!=='v') return;
  e.preventDefault(); toggleVorjahr();
});

/* US-59: Vorjahreswerte ein-/ausblenden. Ohne auffindbares Vorjahr nur ein kurzer Hinweis im Titel. */
function toggleVorjahr(){
  const vj=nkFindVorjahr(objekte, aktivIdx);
  if(!ui.zeigeVorjahr && !vj){ flashKeinVorjahr(); return; }
  ui.zeigeVorjahr=!ui.zeigeVorjahr;
  renderAll(); /* alle Reiter (Einheiten, Vorauszahlung, Kosten …) + Titel mitziehen */
}

/* US-59: Kosten-Titel im Vorjahr-Modus ergänzen: "Kosten" schwarz, " aus Vorjahr JJJJ (Alt+V)"
   blau kursiv. Kein eigenes Element/keine Extra-Zeile -> kein Layout-Sprung. */
function renderKostenTitel(){
  const base=document.getElementById('kosten_titel_base'), vjs=document.getElementById('kosten_titel_vj');
  if(!base||!vjs) return;
  if(vjs.classList.contains('vj-titel-hint')) return; /* laufenden „kein Vorjahr"-Hinweis nicht überschreiben */
  const vj = ui.zeigeVorjahr ? nkFindVorjahr(objekte, aktivIdx) : null;
  if(ui.zeigeVorjahr && vj){ base.textContent='Kosten'; vjs.textContent=' aus Vorjahr '+(nkObjektJahr(vj)||'')+' (Alt+v)'; }
  else { base.textContent='Kosten erfassen'; vjs.textContent=''; }
}

/* US-59: kurzer Hinweis im Titel, wenn es kein Vorjahr-Objekt gibt (2,5 s, dann zurück). */
function flashKeinVorjahr(){
  const vjs=document.getElementById('kosten_titel_vj'); if(!vjs) return;
  vjs.textContent=' kein Vorjahr gefunden'; vjs.classList.add('vj-titel-hint');
  clearTimeout(flashKeinVorjahr._t);
  flashKeinVorjahr._t=setTimeout(()=>{ vjs.classList.remove('vj-titel-hint'); vjs.textContent=''; }, 2500);
}

/* Bibliotheken bei Bedarf nachladen (Due Diligence 2026-11-15): Excel (SheetJS) und PDF-Lesen
   (pdf.js) liegen selbst gehostet in vendor/ und werden erst geladen, wenn sie gebraucht werden –
   kein CDN mehr (keine IP-Übertragung an Dritte, keine fremde Skriptquelle) und ein leichterer
   App-Start. jsPDF und qrcode-generator (PDF-Export) werden weiterhin direkt in index.html geladen. */
const _nkSkripte={};
function nkLadeSkript(src){
  if(!_nkSkripte[src]) _nkSkripte[src]=new Promise((res,rej)=>{
    const s=document.createElement('script'); s.src=src;
    s.onload=()=>res();
    s.onerror=()=>{ delete _nkSkripte[src]; rej(new Error('Skript konnte nicht geladen werden: '+src)); };
    document.head.appendChild(s);
  });
  return _nkSkripte[src];
}
async function nkLadeXlsx(){
  if(!(window.XLSX && window.XLSX.utils)) await nkLadeSkript('vendor/xlsx.full.min.js');
  return window.XLSX;
}
async function nkLadePdfJs(){
  if(typeof pdfjsLib==='undefined') await nkLadeSkript('vendor/pdf.min.js');
  pdfjsLib.GlobalWorkerOptions.workerSrc='vendor/pdf.worker.min.js';
  return pdfjsLib;
}

/* ---------- US-137: Schutz vor Datenverlust ---------- */
/* Browser um dauerhaften Speicher bitten (schützt vor automatischem Aufräumen). Nur nach einer
   ausdrücklichen Sicherungs-Aktion, weil Firefox dafür nachfragt; einmal pro Sitzung. */
function nkSpeicherDauerhaftAnfragen(){
  if(nkSpeicherDauerhaftAnfragen._erledigt) return; nkSpeicherDauerhaftAnfragen._erledigt=true;
  try{ if(navigator.storage && navigator.storage.persist){
    navigator.storage.persisted().then(p=>{ if(!p) return navigator.storage.persist(); }).catch(()=>{}); } }catch(e){}
}
/* Mehrtab-Schutz: speichert ein anderer Tab, ist dieser Tab veraltet. Er schreibt dann nicht mehr
   (sonst würde er die Änderungen des anderen Tabs still überschreiben) und bittet ums Neuladen. */
window.addEventListener('storage', function(e){
  if(e.key!==STORAGE_KEY || e.storageArea!==localStorage) return;
  sperreSpeichern('fremdTab'); zeigeSpeicherSperre();
});
function zeigeSpeicherSperre(){
  const grund=speicherSperre(); if(!grund) return;
  let box=document.getElementById('speicher_sperre');
  if(!box){ box=document.createElement('div'); box.id='speicher_sperre'; box.className='speicher-sperre'; document.body.appendChild(box); }
  const texte={
    fremdTab:'<b>NeKoFix ist in einem anderen Tab geöffnet und hat dort gespeichert.</b> Damit sich die beiden Tabs nicht gegenseitig überschreiben, speichert dieser Tab nicht mehr. Lade die Seite neu, um mit dem aktuellen Stand weiterzuarbeiten. Änderungen, die du seitdem in diesem Tab gemacht hast, werden nicht übernommen.',
    neuereVersion:'<b>Deine gespeicherten Daten stammen aus einer neueren Version von NeKoFix.</b> Sie wurden nicht verändert. Bitte lade die Seite neu (ggf. mit Strg/Cmd+Umschalt+R), damit die aktuelle Version geladen wird.',
    defektOhneKopie:'<b>Der gespeicherte Stand ist nicht lesbar und konnte nicht automatisch gesichert werden.</b> Damit er nicht verloren geht, speichert NeKoFix vorerst nicht. Lade die Rohdaten herunter und melde dich über das Feedback-Formular.'
  };
  box.innerHTML='<span>'+(texte[grund]||'Speichern ist vorübergehend gesperrt.')+'</span>'
    +(grund==='defektOhneKopie'?'<button class="bh-save" onclick="ladeRohdatenHerunter()">Rohdaten herunterladen</button>':'<button class="bh-save act-green" onclick="location.reload()">Neu laden</button>');
}
function ladeRohdatenHerunter(){
  const p=ladeProblem(); const raw=(p&&p.raw)||(function(){ try{ return localStorage.getItem(DEFEKT_KEY)||localStorage.getItem(STORAGE_KEY)||''; }catch(e){ return ''; } })();
  if(!raw){ alert('Keine Rohdaten gefunden.'); return; }
  const a=document.createElement('a'); a.href=URL.createObjectURL(new Blob([raw],{type:'application/json;charset=utf-8'})); a.download='NeKoFix-Rohdaten-'+Date.now()+'.json';
  document.body.appendChild(a); a.click(); document.body.removeChild(a); URL.revokeObjectURL(a.href);
}
/* Beim Start: Ladeprobleme melden und ggf. an eine fällige Sicherung erinnern. */
function zeigeSpeicherHinweise(){
  const p=ladeProblem();
  if(p && p.art==='defekt' && p.gesichert){
    setTimeout(()=>{ if(confirm('Der zuletzt im Browser gespeicherte Stand war nicht lesbar ('+p.grund+'). Er wurde unverändert als Kopie aufbewahrt; geladen wurden stattdessen die Beispieldaten.\n\nRohdaten jetzt als Datei herunterladen?')) ladeRohdatenHerunter(); },0);
  }
  if(speicherSperre()) zeigeSpeicherSperre();
  renderSicherungBanner();
}
function sicherungBannerAuffrischen(){ const b=document.getElementById('sicherung_banner'); if(b && b.innerHTML) renderSicherungBanner(); } /* während der Arbeit nur aktualisieren oder ausblenden, nie neu einblenden */
/* US-173: nennt die betroffenen Objekte. Leere Objekte und unveränderte Beispieldaten zählen nicht. */
function renderSicherungBanner(){
  const b=document.getElementById('sicherung_banner'); if(!b) return;
  const offen=(ui.ersterStart || renderSicherungBanner._weg) ? [] : ungesicherteObjekte([makeFreshDaten(), _beispielRoh]);
  if(!offen.length){ b.innerHTML=''; return; }
  const n=offen.length, namen=offen.slice(0,3).map(x=>'„'+esc(x.name)+'“').join(', ')+(n>3?' und '+(n-3)+' weitere':''), nie=offen.every(x=>x.nie);
  b.innerHTML='<div class="backup-hinweis" style="display:flex"><span class="bh-text"><b>Datensicherung:</b> '
    +(nie ? 'Von '+namen+' gibt es noch keine Datei auf deinem Rechner, nur den Stand in diesem Browser.' : 'Von '+namen+' gibt es keine aktuelle Datei auf deinem Rechner (älter als 30 Tage oder noch keine).')
    +' Beim Löschen der Browserdaten ginge '+(n===1?'er':'das')+' verloren.</span>'
    +'<button class="bh-save act-green" onclick="exportAlleObjekte()">Jetzt sichern</button>'
    +'<button class="bh-x" onclick="renderSicherungBanner._weg=true;renderSicherungBanner()" title="Hinweis ausblenden" aria-label="Hinweis ausblenden">×</button></div>';
}
