/* view-csv.js (US-118 AC-4) – Kontoumsatz-Import (Bank-CSV, US-85 ff.): Review-UI,
   Zuordnung, Übernahme, xlsx-Prüfprotokoll. Aus view.js herausgelöst. */
/* US-85: Kontoumsätze aus VR-/Volksbank-CSV einlesen und als read-only Vorschau zeigen.
   Geparst wird über die reine Funktion nkParseUmsatzCsv (calc.js). UTF-8 erzwungen (Umlaute).
   Zuordnung zu Mietern/Kostenarten und Übernahme folgen in US-86–88. */
function setCsvAutoProtokoll(v){ ui.csvAutoProtokoll=!!v; }
function importUmsaetze(ev){ const f=ev.target.files&&ev.target.files[0]; if(!f){ return; }
  const dateiname=f.name; const r=new FileReader();
  r.onload=function(){ try{ const res=nkParseUmsatzCsv(String(r.result||'')); ui.csvImport={ buchungen:res.buchungen||[], dateiname:dateiname, fehler:res.fehler, header:res.header||[], konto:res.konto||{}, betragIdx:(res.betragIdx==null?-1:res.betragIdx) }; renderUmsatzReview(); nkLadeXlsx().catch(()=>{}); /* Excel-Bibliothek fürs Prüfprotokoll schon im Hintergrund holen */ }
    catch(e){ alert('CSV konnte nicht gelesen werden.'); } finally{ ev.target.value=''; } };
  r.readAsText(f,'utf-8'); }
/* US-85: Anzeige-Mapping der reinen Vorsortierung (calc.js: nkVorsortierung) auf Badge + Label. */
function umsatzKategorie(b){
  const key=nkVorsortierung(b);
  if(key==='eingang') return {key:'eingang', label:'Zahlungseingang'};
  if(key==='kosten')  return {key:'kosten',  label:'Kosten'};
  return {key:'ignor', label:'ggf. ignorieren'};
}
function closeUmsatzReview(){ const o=document.getElementById('csv_overlay'); if(o) o.style.display='none'; }
/* US-86/130: Ziel einer Buchung kodieren/dekodieren für das <select> (Wert <-> Regel-Ziel). */
function umsatzZielWert(ziel){ if(!ziel) return ''; if(ziel.art==='ignorieren'||ziel.art==='privat') return ziel.art;
  if(ziel.art==='mieter') return 'mieter:'+ziel.einheitId+':'+ziel.mvId; if(ziel.art==='kosten') return 'kosten:'+ziel.bez;
  if(ziel.art==='ausgabe') return 'ausgabe'; return ''; }
function umsatzWertZiel(val){ if(val==='ignorieren'||val==='privat') return {art:val};
  if(val==='ausgabe') return {art:'ausgabe'};
  if(val.indexOf('mieter:')===0){ const p=val.split(':'); return {art:'mieter', einheitId:+p[1], mvId:+p[2]}; }
  if(val.indexOf('kosten:')===0) return {art:'kosten', bez:val.slice(7)}; return null; }
/* US-86/130: Ziel-Dropdown – Mietverhältnisse + bestehende Kostenarten + „Sonstige Ausgabe"
   (nicht umlagefähig, US-130) + „ignorieren". */
function umsatzZielSelect(b, i){
  const sel=umsatzZielWert(nkMatchRegel(b, state.objekt.importRegeln||[]));
  const opt=(v,t)=>'<option value="'+esc(v)+'"'+(sel===v?' selected':'')+'>'+esc(t)+'</option>';
  let h='<select class="csv-ziel" onchange="setUmsatzZiel('+i+',this.value)">'+opt('','— nicht zugeordnet —')+opt('privat','Privat (nicht speichern)')+opt('ignorieren','Nicht abrechnen'+(b.betrag<0?' (nur Liste)':''))+opt('ausgabe','Sonstige Ausgabe (nicht umlagefähig)');
  const mv=[]; (state.einheiten||[]).forEach(e=>(e.mv||[]).forEach(m=>mv.push(opt('mieter:'+e.id+':'+m.id, e.name+' · '+(m.mieter||'')))));
  if(mv.length) h+='<optgroup label="Mieter">'+mv.join('')+'</optgroup>';
  /* Kostenarten: bestehende + bereits per Regel angelegte Bezeichnungen (damit eine neue sichtbar bleibt) */
  const bez=[...new Set([].concat((state.kosten||[]).map(k=>k.bez), (state.objekt.importRegeln||[]).filter(r=>r.ziel&&r.ziel.art==='kosten').map(r=>r.ziel.bez)).map(x=>String(x||'').trim()).filter(Boolean))];
  h+='<optgroup label="Kostenart">'+opt('kosten_neu','+ neue Kostenart …')+bez.map(z=>opt('kosten:'+z, z)).join('')+'</optgroup>';
  return h+'</select>';
}
/* US-86: Zuordnung setzen -> als Regel am Objekt merken (IBAN/Name) -> auf gleiche Gegenkonten
   automatisch anwenden (Re-Render). Kein Schreiben in Kosten/Zahlungen (Übernahme: US-87/88). */
function setUmsatzZiel(i, val){
  const tx=ui.csvImport.buchungen[i]; if(!tx) return;
  let ziel;
  if(val==='kosten_neu'){
    const name=(prompt('Name der neuen Kostenart (später im Reiter „Kosten" anpassbar):', tx.name||'')||'').trim();
    if(!name){ renderUmsatzReview(); return; } /* abgebrochen */
    ziel={art:'kosten', bez:name};
  } else { ziel=umsatzWertZiel(val); }
  store.setObjektFeld('importRegeln', nkRegelUpsert(state.objekt.importRegeln||[], tx, ziel));
  renderUmsatzReview();
}
/* US-87/88: zugeordnete Buchungen übernehmen – Kosten je Kostenart summiert (neue werden
   angelegt), Zahlungen als „erhalten" je Mietverhältnis/Monat. Bereits übernommene werden über
   den Fingerabdruck übersprungen (Dedupe). Schreibt über den Store; danach App neu zeichnen.
   UX-Review 2026-07-15 (Kano, blaue Ecke): der Sammel-confirm() vor der Übernahme ist entfallen –
   „Importieren" ist bereits die bewusste Aktion (Review-Dialog: „nichts wird gespeichert, bis …").
   Stattdessen gilt die Regel der übrigen Importe (Techem): war ein Feld vorher leer/0, wird direkt
   gesetzt; hatte es schon einen Wert, wird aufaddiert UND als unbestätigter Vorschlag markiert
   (blaues Dreieck ▲ am Feld – k.vorschlag.betrag bzw. m.erhaltenVorschlag[monat]). */
/* US-155: Konto des Auszugs mit den Konten aller Objekte vergleichen (gemerkte Konten und Vermieter-IBAN). */
function kontoPruefung(){
  const name=objName(snapshot(),aktivIdx);
  const liste=objekte.map((d,i)=>{ const x=i===aktivIdx?snapshot():d; return { idx:i, jahr:objektJahr(x), name:objName(x,i), konten:(x.objekt&&x.objekt.konten)||[], zahlIban:(x.zahlung&&x.zahlung.iban)||'' }; });
  return Object.assign(nkKontoPruefung((ui.csvImport.konto||{}).iban, name, liste), { name:name, liste:liste });
}
function kontoKurz(){ const i=nkNormIban((ui.csvImport.konto||{}).iban); return '… '+i.slice(-4); }
function kontoHinweisHtml(p){
  const an=p.andere.map(n=>'„'+esc(n)+'“').join(', ');
  if(p.art==='fremd') return '<div class="csv-konto warnung" role="alert"><b>Falsches Objekt?</b> Das Konto '+esc(kontoKurz())+' gehört bisher zu '+an+', nicht zu „'+esc(p.name)+'“.<br>'+
    p.andere.map(n=>'<button type="button" class="btn-ghost" onclick="importObjektWechseln('+esc(JSON.stringify(n))+')">Zu „'+esc(n)+'“ wechseln</button>').join('')+'</div>';
  if(p.art==='neu') return '<div class="csv-konto warnung" role="alert"><b>Neues Konto:</b> „'+esc(p.name)+'“ nutzt bisher ein anderes Konto als '+esc(kontoKurz())+'. Bitte prüfen, ob der Auszug zu diesem Objekt gehört.</div>';
  if(p.art==='geteilt') return '<div class="csv-konto">Das Konto '+esc(kontoKurz())+' gehört auch zu '+an+'. Ordne hier nur Buchungen von „'+esc(p.name)+'“ zu.</div>';
  return '';
}
/* Zum anderen Objekt wechseln und denselben Auszug dort zeigen (gleiches Jahr, sonst der neueste Jahrgang). */
async function importObjektWechseln(name){
  const p=kontoPruefung(), jahr=objektJahr(snapshot()), l=p.liste.filter(o=>o.name===name).sort((a,b)=>String(b.jahr).localeCompare(String(a.jahr)));
  const ziel=l.find(o=>o.jahr===jahr)||l[0]; if(!ziel) return;
  await switchObjekt(ziel.idx); if(aktivIdx===ziel.idx) renderUmsatzReview();
}
/* US-154: Erstattungen am Objekt merken und je Kostenart eine Prüfaufgabe anlegen. Beträge bleiben unberührt. */
function erstattungenMerken(neue){
  if(!neue.length) return;
  const privat=e=>(nkMatchRegel(e, state.objekt.importRegeln||[])||{}).art==='privat';
  const liste=neue.map(e=>{ const k=e.art==='kosten' && state.kosten.find(x=>String(x.bez||'').trim()===e.bez); return Object.assign({}, e, k?{kostenId:k.id}:{}); });
  store.setObjektFeld('erstattungen', (state.objekt.erstattungen||[]).filter(e=>!privat(e)).concat(liste));
  const ids=[...new Set(liste.map(e=>e.kostenId).filter(x=>x!=null))];
  store.addAufgaben(ids.map(id=>({ id:'erstattung-k-'+id, text:'Erstattung prüfen', step:3, ziel:{art:'kosten',id:id}, pruef:'erstattung', erledigt:false }))
    .concat(liste.filter(e=>e.kostenId==null).map(e=>({ id:'erstattung-'+e.fp, step:e.art==='ausgabe'?11:3, erledigt:false,
      text:'Erstattung von '+eur(e.betrag)+' ('+(e.name||'ohne Name')+', '+fmtDatum(e.datum)+'): Es wurde nichts verrechnet. Prüfen, ob '+(e.art==='ausgabe'?'eine Sonstige Ausgabe':'die Kostenart „'+e.bez+'“')+' anzupassen ist' }))));
}
/* US-160: Zahlungen für Kostenarten, die außerhalb des Abrechnungszeitraums liegen (Auszug über den Jahreswechsel),
   nicht ungefragt zu den Kosten dieses Jahrgangs zählen. Rückgabe: Set der Buchungen, die nur in die Liste
   kommen; null = Import abbrechen. */
async function _nurFuerDieListe(){
  const bs=ui.csvImport.buchungen, o=state.objekt, bekannt=nkSchonUebernommen(bs, o.importGesehen);
  const ausserhalb=bs.filter((b,i)=>b.betrag<0 && !bekannt[i] && b.datum && o.von && o.bis && (b.datum<o.von||b.datum>o.bis) && (nkMatchRegel(b, o.importRegeln||[])||{}).art==='kosten');
  const gemerkt=new Set((o.umsaetze||[]).filter(u=>u.nurListe).map(nkUmsatzKey));
  if(!ausserhalb.length || ausserhalb.every(b=>gemerkt.has(nkUmsatzKey(b)))) return new Set(ausserhalb);
  const n=ausserhalb.length, zr=fmtDatum(o.von)+' – '+fmtDatum(o.bis), wahl=await frageAuswahl('Zahlungen aus einem anderen Zeitraum',
    (n===1?'Eine Zahlung':n+' Zahlungen')+' für Kostenarten ('+eur(ausserhalb.reduce((s,b)=>s-b.betrag,0))+') '+(n===1?'liegt':'liegen')+' außerhalb des Abrechnungszeitraums '+zr+'.\n\nIn der Liste „Steuer & Belege“ erscheinen sie in jedem Fall. Sollen sie auch zu den Kosten dieser Abrechnung zählen? Für die Kosten eines anderen Jahres liest du den Auszug später dort ein.',
    [{wert:'liste',text:'Nein, nur in die Liste aufnehmen',haupt:true},{wert:'kosten',text:'Ja, zu den Kosten dieser Abrechnung zählen'},{wert:'abbruch',text:'Import abbrechen'}], 'abbruch');
  return wahl==='abbruch' ? null : new Set(wahl==='liste'?ausserhalb:[]);
}
async function uebernehmeUmsaetze(){
  const konto=kontoPruefung();
  if(konto.art==='fremd' && !confirm('Das Konto '+kontoKurz()+' gehört bisher zu „'+konto.andere.join('“, „')+'“.\n\nWirklich in „'+konto.name+'“ importieren?')) return;
  if(konto.art==='neu' && !confirm('„'+konto.name+'“ nutzt bisher ein anderes Konto als '+kontoKurz()+'.\n\nTrotzdem in dieses Objekt importieren?')) return;
  const nurListe=await _nurFuerDieListe(); if(nurListe===null || !ui.csvImport) return;
  const fuerKosten=ui.csvImport.buchungen.filter(b=>!nurListe.has(b));
  const csvBelege=nkBelegListe(state.kosten, state.ausgaben);
  let plan=nkImportPlan(fuerKosten, state.objekt.importRegeln||[], { kostenBez:(state.kosten||[]).map(k=>k.bez), gesehen:state.objekt.importGesehen||[], erstattungen:state.objekt.erstattungen||[], objektJahr:objektJahr(snapshot()) });
  /* US-150: früher übernommene Kostenart fehlt (gelöscht oder vor US-150 umbenannt) – nicht ungefragt erneut anlegen. */
  const wieder=plan.kosten.filter(k=>k.wieder).map(k=>k.bez);
  if(wieder.length){
    const wahl=await frageAuswahl(wieder.length===1?'Kostenart erneut anlegen?':'Kostenarten erneut anlegen?', 'Früher schon übernommen, steht aber nicht mehr unter diesem Namen in der Liste:\n\n'+wieder.join('\n')+'\n\nHast du nur den Namen geändert, wähle „Nein“. Sonst werden die Beträge doppelt gezählt.',
      [{wert:'umbenannt',text:'Nein, nur umbenannt: ohne sie importieren',haupt:true},{wert:'anlegen',text:'Ja, erneut anlegen und importieren'},{wert:'abbruch',text:'Import abbrechen'}], 'abbruch');
    if(wahl==='abbruch' || !ui.csvImport) return;
    if(wahl==='umbenannt') plan=nkImportPlan(fuerKosten, state.objekt.importRegeln||[], { kostenBez:(state.kosten||[]).map(k=>k.bez), gesehen:state.objekt.importGesehen||[], erstattungen:state.objekt.erstattungen||[], objektJahr:objektJahr(snapshot()), nurNeue:true });
  }
  /* US-170: Zahlungen für Kosten, die schon in der Techem-Abrechnung stecken, nicht ein zweites Mal als Kostenart anlegen. */
  const getrennt=new Set(), neuDoppelt=nkTechemDoppelte(plan.kosten.filter(k=>!state.kosten.some(x=>String(x.bez||'').trim()===k.bez)).map(k=>({bez:k.bez,betrag:k.summe})), state.objekt.techem);
  if(neuDoppelt.length){
    const wahl=await frageAuswahl('Schon in der Techem-Abrechnung enthalten?', neuDoppelt.map(d=>'„'+d.bez+'“ ('+eur(d.betrag)+') → vermutlich in „'+d.zielBez+'“').join('\n')+'\n\nEnthaltene Zahlungen werden dieser Kostenart zugeordnet, ihr Betrag bleibt aber der aus der Abrechnung.',
      [{wert:'enthalten',text:'Ja, enthalten: nicht noch einmal zählen',haupt:true},{wert:'getrennt',text:'Nein, das sind zusätzliche Kosten'},{wert:'abbruch',text:'Import abbrechen'}], 'abbruch');
    if(wahl==='abbruch' || !ui.csvImport) return;
    if(wahl==='getrennt') neuDoppelt.forEach(d=>getrennt.add(d.bez));
    else {
      let r=state.objekt.importRegeln||[];
      neuDoppelt.forEach(d=>{ const z=state.kosten[nkTechemPositionIndex(state.kosten, d.key)]; if(z) r=nkRegelKostenartUmbenennen(r, d.bez, String(z.bez||'').trim()); });
      store.setObjektFeld('importRegeln', r);
      plan=nkImportPlan(fuerKosten, r, { kostenBez:(state.kosten||[]).map(k=>k.bez), gesehen:state.objekt.importGesehen||[], erstattungen:state.objekt.erstattungen||[], objektJahr:objektJahr(snapshot()), nurNeue:true });
    }
  }
  const merken=()=>nkUmsaetzeErgaenzen(state.objekt.umsaetze, ui.csvImport.buchungen, state.objekt.importRegeln||[], state.kosten, state.ausgaben, b=>nurListe.has(b));
  const vorab=merken();
  if(!plan.kosten.length && !plan.zahlungen.length && !plan.ausgaben.length && !plan.erstattungen.length && !vorab.neu && !vorab.entfernt){
    alert('Nichts zu übernehmen.'+(plan.bekannt?(' '+plan.bekannt+' Buchung(en) wurden schon früher übernommen.'):'')+(plan.offen?(' '+plan.offen+' Buchung(en) sind noch nicht zugeordnet.'):'')); return;
  }
  const teile=[];
  if(plan.kosten.length) teile.push(plan.kosten.length+' Kostenart(en)'+(plan.neueKosten.length?(' ('+plan.neueKosten.length+' neu)'):''));
  if(plan.zahlungen.length) teile.push(plan.zahlungen.length+' Zahlungseingang/-gänge');
  let markiert=0; const abweichend=[], inTechem=[];
  plan.kosten.forEach(k=>{
    let idx=state.kosten.findIndex(x=>String(x.bez||'').trim()===k.bez);
    if(idx<0){ store.addKosten(k.bez); idx=state.kosten.findIndex(x=>String(x.bez||'').trim()===k.bez); if(idx>=0) store.setKostenFeld(idx,'herkunft','csv'); /* US-131: Herkunfts-Badge nur für neu angelegte, nicht bei Aufaddieren auf eine manuell angelegte Position */ }
    if(idx>=0){ const alt=+state.kosten[idx].betrag||0;
      if(state.objekt.techem && state.kosten[idx].techem){ inTechem.push(k.bez); return; } /* US-170: der Betrag der Abrechnung gilt, Zahlungen kommen nicht obendrauf */
      if(getrennt.has(k.bez)) store.setKostenFeld(idx,'techemGetrennt',true);
      if(state.kosten[idx].betragAusBeleg){ /* US-151: Betrag stammte aus den Belegen – die Zahlungen ersetzen ihn, statt ihn zu verdoppeln */
        store.setKostenBetrag(idx, k.summe); store.setKostenFeld(idx,'betragAusBeleg',undefined); store.setKostenVorschlagFeld(idx,'betrag', Math.abs(alt-k.summe)>0.005); if(Math.abs(alt-k.summe)>0.005) abweichend.push(k.bez); return; }
      store.setKostenBetrag(idx, alt+k.summe);
      if(alt>0){ store.setKostenVorschlagFeld(idx,'betrag',true); markiert++; } }
  });
  plan.zahlungen.forEach(z=>{
    const ei=state.einheiten.findIndex(e=>e.id===z.einheitId); if(ei<0) return;
    const mi=state.einheiten[ei].mv.findIndex(m=>m.id===z.mvId); if(mi<0) return;
    const cur=(state.einheiten[ei].mv[mi].erhalten&&state.einheiten[ei].mv[mi].erhalten[z.monat])||0;
    store.setErhalten(ei, mi, z.monat, cur+z.betrag);
    if(cur>0){ store.setErhaltenVorschlag(ei, mi, z.monat, true); markiert++; }
  });
  /* US-130: jede Buchung bleibt eine eigene Position (keine Summierung wie bei Kostenarten) –
     eine Anschaffung soll als einzelner, wiedererkennbarer Beleg erhalten bleiben. */
  /* US-146: Ausgaben, die über ihren Beleg schon erfasst sind, nicht ein zweites Mal anlegen. */
  const ausgBelege=csvBelege.filter(b=>b.art==='ausgabe');
  const schonDa=nkBelegeZuUmsaetzen(plan.ausgaben.map(a=>({ betrag:-a.betrag, name:a.dienstleister, datum:a.datum })), ausgBelege);
  const ausgNeu=plan.ausgaben.filter((a,i)=>!(schonDa[i]&&schonDa[i].sicher));
  const ausgUebersprungen=plan.ausgaben.length-ausgNeu.length;
  ausgNeu.forEach(a=>{ store.addAusgabePos(a); });
  if(ausgNeu.length) teile.push(ausgNeu.length+' sonstige Ausgabe(n)');
  /* US-150: Ausgaben für die Jahresliste merken; nicht Zugeordnetes bleibt als Aufgabe sichtbar. */
  ensureIds(); const gemerkt=merken(); if(gemerkt.neu || gemerkt.entfernt || (state.objekt.umsaetze||[]).length) store.setObjektFeld('umsaetze', gemerkt.liste);
  erstattungenMerken(plan.erstattungen);
  const eigenIban=nkNormIban((ui.csvImport.konto||{}).iban); if(eigenIban && !(state.objekt.konten||[]).includes(eigenIban)) store.setObjektFeld('konten', (state.objekt.konten||[]).concat(eigenIban)); /* US-155 */
  const aufgId='csv-offen-'+ui.csvImport.dateiname;
  if(gemerkt.offen) store.addAufgaben([{ id:aufgId, text:'Kontoauszug „'+ui.csvImport.dateiname+'“: '+gemerkt.offen+(gemerkt.offen===1?' Ausgabe ist':' Ausgaben sind')+' nicht zugeordnet und '+(gemerkt.offen===1?'fehlt':'fehlen')+' in der Liste „Steuer & Belege“. Kontoauszug erneut einlesen und zuordnen', step:11, erledigt:false }]);
  else if((state.objekt.aufgaben||[]).some(a=>a.id===aufgId)) store.removeErledigteAufgaben([aufgId]);
  store.setObjektFeld('importGesehen', (state.objekt.importGesehen||[]).concat(plan.fingerprints));
  if(ui.csvAutoProtokoll) exportUmsatzProtokoll(); /* US-108: Prüfprotokoll auf Wunsch direkt öffnen (vor dem Schließen, solange die Daten noch da sind) */
  closeUmsatzReview(); renderAll();
  go(ui.current); /* US-157: im aktuellen Reiter bleiben; die Meldung nennt, was übernommen wurde */
  alert((teile.length?('Übernommen: '+teile.join(' und ')+'.'):'')
    +(plan.bekannt?(' '+plan.bekannt+' Buchung(en) waren schon früher übernommen und wurden übersprungen.'):'')
    +(gemerkt.neu?(' '+gemerkt.neu+' Ausgabe(n) stehen jetzt in der Liste unter „Steuer & Belege“.'):'')
    +(gemerkt.entfernt?(' '+gemerkt.entfernt+' private Buchung(en) wurden aus der Liste entfernt.'):'')
    +(ausgUebersprungen?(' '+ausgUebersprungen+' sonstige Ausgabe(n) waren über ihren Beleg schon erfasst und wurden nicht doppelt angelegt.'):'')
    +(plan.erstattungen.length?('\n\n'+(plan.erstattungen.length===1?'Eine Erstattung':plan.erstattungen.length+' Erstattungen')+' erkannt. Die erfassten Kosten bleiben unverändert; was zu prüfen ist, steht links unter „Aufgaben“.'):'')
    +(plan.offen?(' '+plan.offen+' nicht zugeordnete Buchung(en) wurden NICHT übernommen.'):'')
    +(markiert?('\n\n'+markiert+' Feld(er) hatten bereits einen Wert – dort wurde aufaddiert und mit einem blauen Dreieck ▲ markiert: bitte prüfen, dann ▲ anklicken (oder den Wert anpassen).'):'')
    +(inTechem.length?('\n\nBei '+inTechem.join(', ')+' bleibt der Betrag aus der Techem-Abrechnung. Die Zahlungen wurden zugeordnet, aber nicht addiert.'):'')
    +(abweichend.length?('\n\nBei '+abweichend.join(', ')+' weicht die Summe der Zahlungen von der Summe der Belege ab. Übernommen wurden die Zahlungen, markiert mit ▲.'):'')
    +(plan.kosten.length?'\n\nKosten ggf. im Reiter „Kosten" benennen und einer Rubrik zuordnen.':''));
}
function renderUmsatzReview(){
  const o=document.getElementById('csv_overlay'), box=document.getElementById('csv_modal'); if(!o||!box) return;
  if(ui.csvImport.fehler){
    box.innerHTML='<h2>Kontoumsätze importieren</h2><div class="csv-err">'+esc(ui.csvImport.fehler)+'</div>'+
      '<div class="csv-foot"><span class="csv-note">Erwartet wird ein VR-/Volksbank-CSV-Export (mit der Spalte „Bezeichnung Auftragskonto"). Andere Bankformate folgen später.</span>'+
      '<button class="csv-close" onclick="closeUmsatzReview()">Schließen</button></div>';
    o.style.display='flex'; return;
  }
  const bs=ui.csvImport.buchungen, regeln=state.objekt.importRegeln||[];
  const pos=bs.filter(b=>b.betrag>0), neg=bs.filter(b=>b.betrag<0);
  const sumPos=pos.reduce((s,b)=>s+b.betrag,0), sumNeg=neg.reduce((s,b)=>s+b.betrag,0);
  const daten=bs.map(b=>b.datum).filter(Boolean).sort();
  const zeitraum=daten.length?(fmtDatum(daten[0])+' – '+fmtDatum(daten[daten.length-1])):'–';
  const istPrivat=b=>(nkMatchRegel(b, regeln)||{}).art==='privat'; /* US-150 */
  /* US-146: abgeheftete Belege den Buchungen gegenüberstellen */
  const belege=nkBelegListe(state.kosten, state.ausgaben), abgleich=nkBelegeZuUmsaetzen(bs.map(b=>istPrivat(b)?Object.assign({},b,{betrag:0}):b), belege);
  const brauchtBeleg=(b,i)=>{ if(b.betrag>=0 || istPrivat(b)) return false; const z=nkMatchRegel(b, regeln); return !(z&&z.art==='ignorieren') || !!abgleich[i]; };
  const nBrauch=bs.filter(brauchtBeleg).length, nBeleg=abgleich.filter(a=>a&&a.sicher).length, nPruefen=abgleich.filter(a=>a&&!a.sicher).length;
  const belegZelle=(b,i)=>{ const a=abgleich[i];
    if(a){ const l=belege[a.beleg]; const t=esc(l.dateiname+' – '+l.bez);
      return a.sicher ? '<span class="csv-ok" title="Beleg erfasst: '+t+'">✓ erfasst</span>' : '<span class="csv-orange" title="Betrag und Datum passen, der Name nicht: '+t+'">prüfen</span>'; }
    return brauchtBeleg(b,i) ? '<span class="csv-ohne-beleg" title="Kein passender Beleg abgeheftet">fehlt</span>' : ''; };
  /* Zuordnungs-Status für die Summenzeile */
  const istErstattung=b=>b.betrag>0 && ['kosten','ausgabe'].includes((nkMatchRegel(b, regeln)||{}).art); /* US-154 */
  let nErst=0,sErst=0,nMieter=0,sMieter=0,nKosten=0,sKosten=0,nAusgabe=0,sAusgabe=0,nIgnor=0,nPrivat=0,nOffen=0;
  bs.forEach(b=>{ const z=nkMatchRegel(b, regeln);
    if(istErstattung(b)){ nErst++; sErst+=b.betrag; } else if(!z){ nOffen++; } else if(z.art==='mieter'){ nMieter++; sMieter+=b.betrag; }
    else if(z.art==='kosten'){ nKosten++; sKosten+=Math.abs(b.betrag); }
    else if(z.art==='ausgabe'){ nAusgabe++; sAusgabe+=Math.abs(b.betrag); } else if(z.art==='privat'){ nPrivat++; } else { nIgnor++; } });
  /* US-86: Filter „nur nicht zugeordnete" – Originalindex i bleibt erhalten (für setUmsatzZiel). */
  const schonDa=nkSchonUebernommen(bs, state.objekt.importGesehen), nBekannt=schonDa.filter(Boolean).length; /* US-152 */
  const nurOffen=!!ui.csvImport.nurOffen, rowsArr=[];
  const nurOhneBeleg=!!ui.csvImport.nurOhneBeleg;
  bs.forEach((b,i)=>{ if(nurOffen && nkMatchRegel(b, regeln)) return;
    if(nurOhneBeleg && (!brauchtBeleg(b,i) || (abgleich[i]&&abgleich[i].sicher))) return;
    const k=umsatzKategorie(b); const cls=b.betrag>0?'pos':(b.betrag<0?'neg':'');
    rowsArr.push('<tr'+(schonDa[i]?' class="csv-bekannt"':'')+'><td>'+esc(b.buchungstag||'')+'</td><td>'+esc(b.name||'')+'</td><td class="zweck">'+esc(b.zweck||'')+'</td>'+
      '<td class="betrag '+cls+'">'+nkFmtBetrag(b.betrag)+' €</td><td>'+belegZelle(b,i)+'</td><td><span class="csv-badge '+k.key+'">'+esc(k.label)+'</span></td>'+
      '<td>'+umsatzZielSelect(b,i)+(istErstattung(b)?'<br><span class="csv-orange" title="Der Betrag im Reiter „Kosten“ ist maßgeblich. NeKoFix legt nur eine Aufgabe zum Prüfen an.">Erstattung – Kosten bleiben unverändert</span>':'')+(schonDa[i]?'<br><span class="muted" title="Aus einem früheren Kontoauszug bekannt – wird nicht noch einmal gezählt">schon übernommen</span>':'')+'</td></tr>'); });
  const rows=rowsArr.join('');
  const filterZeile='<div class="csv-filterzeile"><label class="csv-filter"><input type="checkbox"'+(nurOffen?' checked':'')+' onchange="toggleNurOffen(this.checked)"> nur nicht zugeordnete</label> <label class="csv-filter"><input type="checkbox"'+(nurOhneBeleg?' checked':'')+' onchange="toggleNurOhneBeleg(this.checked)"> nur ohne Beleg</label></div>';
  /* US-107: Kontrollzeile – alle Buchungen berücksichtigt, Betragskontrolle, weiche Warnung, Vertrauens-Hinweis. */
  const netto=sumPos+sumNeg;
  const csvKontrolle = bs.length ? '<div class="csv-kontrolle"><b>Kontrolle:</b> alle '+bs.length+' Buchungen berücksichtigt · Eingänge '+nkFmtBetrag(sumPos)+' € − Kosten '+nkFmtBetrag(Math.abs(sumNeg))+' € = <b>'+nkFmtBetrag(netto)+' €</b> (Saldo der Datei) '+(nOffen?'<span class="csv-orange">⚠ '+nOffen+' Umsätze bitte noch zuordnen, falls relevant</span>':'<span class="csv-ok">✓ alle zugeordnet</span>')+'<br><span class="csv-hinweis">Es wird nichts gespeichert, bis du auf „Importieren" klickst. Prüfe die Zuordnung und lade bei Bedarf das Prüfprotokoll (.xlsx).</span></div>' : '';
  /* Ralf-Feedback 2026-07-30: die beiden Info-Zeilen (Datei-Meta/Zugeordnet) als gleich
     aufgebautes Raster statt zweier frei fließender Textzeilen – dieselbe Spaltenvorlage in
     beiden Zeilen sorgt dafür, dass die Werte optisch untereinander stehen. */
  const statPill = (n, label) => '<span class="csv-stat"><b>'+n+'</b> '+esc(label)+'</span>';
  const csvMeta = '<div class="csv-statrow csv-meta">'+
    statPill(esc(ui.csvImport.dateiname), '')+
    statPill(bs.length, 'Buchungen')+
    statPill(pos.length+' ('+nkFmtBetrag(sumPos)+' €)', 'Eingänge')+
    statPill(neg.length+' ('+nkFmtBetrag(Math.abs(sumNeg))+' €)', 'Kosten/Ausgänge')+
    statPill(esc(zeitraum), 'Zeitraum')+
    '</div>';
  const csvSumme = bs.length ? '<div class="csv-statrow csv-summe">'+
    statPill('Zugeordnet', '')+
    statPill(nMieter+' ('+nkFmtBetrag(sMieter)+' €)', 'Mieter-Eingänge')+
    statPill(nKosten+' ('+nkFmtBetrag(sKosten)+' €)', 'Kosten')+
    statPill(nAusgabe+' ('+nkFmtBetrag(sAusgabe)+' €)', 'sonstige Ausgabe(n)')+
    (nErst?statPill(nErst+' ('+nkFmtBetrag(sErst)+' €)', 'nur gemeldet (Erstattung)'):'')+
    statPill(nIgnor, 'nicht abgerechnet')+(nPrivat?statPill(nPrivat, 'privat'):'')+
    statPill(nBeleg+' von '+nBrauch, 'mit Beleg'+(nPruefen?(' · '+nPruefen+' prüfen'):''))+
    (nBekannt?statPill(nBekannt, 'schon übernommen'):'')+
    '<span class="csv-stat'+(nOffen?' csv-offen':'')+'"><b>'+nOffen+'</b> nicht zugeordnet</span>'+
    '</div>' : '';
  const wrap0=box.querySelector('.csv-tablewrap'); const scroll0=wrap0?wrap0.scrollTop:0; /* Scroll-Position über das Re-Rendern erhalten */
  const kontoP=kontoPruefung(), importJahr=objektJahr(snapshot());
  box.innerHTML='<h2>Kontoumsätze importieren – Zuordnung</h2>'+
    '<div class="csv-objekt"><span>Import in:</span> <b>'+esc(kontoP.name)+(importJahr?' · '+esc(importJahr):'')+'</b></div>'+kontoHinweisHtml(kontoP)+
    csvMeta+
    (bs.length? csvSumme+csvKontrolle+filterZeile+
      '<div class="csv-tablewrap"><table class="csv-table"><thead><tr><th>Datum</th><th>Name</th><th>Verwendungszweck</th><th>Betrag</th><th>Beleg</th><th>Vorschlag</th><th>Ziel</th></tr></thead><tbody>'+rows+'</tbody></table></div>'
              : '<div class="csv-err">Keine Buchungen gefunden (Kopfzeile erkannt, aber keine Datenzeilen).</div>')+
    /* Ralf-Feedback 2026-07-30: Hinweistext über die volle Breite, Buttons in eigener Zeile darunter
       statt in einer gemeinsamen, dadurch zu schmal umbrechenden Zeile. */
    '<div class="csv-foot"><span class="csv-note">Zuordnungen werden als Regel am Objekt gemerkt (IBAN bzw. Name) und beim nächsten Import automatisch vorgeschlagen. „Importieren" übernimmt: Kosten je Kostenart summiert (neue werden angelegt – Name/Rubrik später im Reiter „Kosten"), Zahlungseingänge als „erhalten" je Mieter/Monat. Zugeordnete Ausgaben erscheinen außerdem in der Liste unter „Steuer &amp; Belege“, auch „Nicht abrechnen“; „Privat“ wird nicht gespeichert, nur der Empfänger als Regel. Eine Zuordnung gilt immer für alle Buchungen desselben Empfängers. Bereits übernommene Buchungen werden beim erneuten Import übersprungen; fehlt eine früher übernommene Kostenart, fragt NeKoFix vor dem erneuten Anlegen nach.</span>'+
    '<div class="csv-foot-actions">'+
    (bs.length? '<label class="csv-autoprot"><input type="checkbox"'+(ui.csvAutoProtokoll?' checked':'')+' onchange="setCsvAutoProtokoll(this.checked)"> Prüfprotokoll nach Import öffnen</label>':'')+
    '<button class="csv-close csv-cancel" onclick="closeUmsatzReview()">Schließen</button>'+
    (bs.length? '<button class="csv-close csv-cancel" onclick="exportUmsatzProtokoll()" title="Exakte Original-Tabelle + Spalte „erfasst" + Kontrollsummen als Excel (selbstprüfend)">Prüfprotokoll (.xlsx)</button>':'')+
    '<button class="csv-close" onclick="uebernehmeUmsaetze()">Importieren</button></div></div>';
  const wrap1=box.querySelector('.csv-tablewrap'); if(wrap1) wrap1.scrollTop=scroll0;
  o.style.display='flex';
}
/* US-86: Filter „nur nicht zugeordnete" in der Review-Liste umschalten. */
function toggleNurOffen(v){ ui.csvImport.nurOffen=!!v; renderUmsatzReview(); }
function toggleNurOhneBeleg(v){ ui.csvImport.nurOhneBeleg=!!v; renderUmsatzReview(); } /* US-146 */
/* US-108: Prüfprotokoll des Imports als .xlsx – Reiter „Umsätze" (Originalzeilen + Kategorie/Ziel/
   erfasst) und „Kontrollsummen" mit lebenden Formeln (selbstprüfend). Nutzt SheetJS (excel.js). */
async function exportUmsatzProtokoll(){
  if(typeof ensureXlsxLib!=='function' || !(await ensureXlsxLib())) return;
  const XL=window.XLSX; const bs=ui.csvImport.buchungen||[]; if(!bs.length) return;
  const regeln=state.objekt.importRegeln||[];
  const header=ui.csvImport.header||[]; const nCols=header.length;
  const bIdx=(ui.csvImport.betragIdx==null?-1:ui.csvImport.betragIdx);
  const erfasstVon=b=>{ const z=nkMatchRegel(b,regeln); return !!(z&&(z.art==='mieter'||z.art==='kosten'||z.art==='ausgabe')); };
  const belege=nkBelegListe(state.kosten, state.ausgaben), abgleich=nkBelegeZuUmsaetzen(bs, belege); /* US-146: Belegname als letzte Spalte, damit die Formeln unverändert bleiben */
  /* Blatt „Umsätze" = exakte Kopie der Original-Tabelle, „erfasst" (x) als erste Spalte A. */
  const erklaerung='Alle importierten (erfassten) Umsätze sind in Spalte „erfasst" mit „x" gekennzeichnet.';
  const aoa=[[erklaerung], ['erfasst'].concat(header, ['Beleg'])];
  bs.forEach((b,i)=>{ const roh=b.roh||[]; const row=[erfasstVon(b)?'x':''];
    for(let j=0;j<nCols;j++){ row.push(j===bIdx ? (+b.betrag||0) : String(roh[j]==null?'':roh[j])); }
    const a=abgleich[i]; row.push(a ? (a.sicher?'':'prüfen: ')+belege[a.beleg].dateiname : '');
    aoa.push(row); });
  const wb=XL.utils.book_new();
  XL.utils.book_append_sheet(wb, XL.utils.aoa_to_sheet(aoa), 'Umsätze');
  /* Kontrollsummen – Formeln über „Umsätze": A=erfasst; Betrag-Spalte dynamisch (Original + 1 für erfasst). */
  const n=bs.length, first=3, last=n+2, q="'Umsätze'"; /* Datenzeilen: Zeile 3..(n+2) */
  const bCol=(bIdx>=0)?nkColLetter(bIdx+2):null; /* +1 für erfasst-Spalte, +1 für 1-basiert */
  const sumPos=bs.filter(b=>b.betrag>0).reduce((s,b)=>s+b.betrag,0);
  const sumNeg=bs.filter(b=>b.betrag<0).reduce((s,b)=>s+b.betrag,0);
  const erf=bs.filter(erfasstVon).length;
  const kAoa=[['Kontrolle','Wert'],['Buchungen gesamt',null],['Summe Eingänge (Betrag > 0)',null],['Summe Kosten (Betrag < 0)',null],['Netto (Datei-Saldo)',null],['davon erfasst (x)',null],['nicht erfasst',null]];
  const kws=XL.utils.aoa_to_sheet(kAoa);
  const setF=(r,f,v)=>{ const c={t:'n',f:f}; if(isFinite(v)) c.v=Math.round(v*100)/100; kws[XL.utils.encode_cell({r:r,c:1})]=c; };
  setF(1,'COUNTA('+q+'!A'+first+':A'+last+')', n);
  if(bCol){ setF(2,'SUMIF('+q+'!'+bCol+first+':'+bCol+last+',">0")', sumPos);
    setF(3,'SUMIF('+q+'!'+bCol+first+':'+bCol+last+',"<0")', sumNeg);
    setF(4,'SUM('+q+'!'+bCol+first+':'+bCol+last+')', sumPos+sumNeg); }
  setF(5,'COUNTIF('+q+'!A'+first+':A'+last+',"x")', erf);
  setF(6,'B2-B6', n-erf);
  XL.utils.book_append_sheet(wb, kws, 'Kontrollsummen');
  const base=(ui.csvImport.dateiname||'Umsaetze').replace(/\.[^.]+$/,'');
  XL.writeFile(wb, base+'_importiert.xlsx');
}
