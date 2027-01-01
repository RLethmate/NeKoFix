/* view-csv.js (US-118 AC-4) – Kontoumsatz-Import (Bank-CSV, US-85 ff.): Review-UI,
   Zuordnung, Übernahme, xlsx-Prüfprotokoll. Aus view.js herausgelöst. */
/* US-85: Kontoumsätze aus VR-/Volksbank-CSV einlesen und als read-only Vorschau zeigen.
   Geparst wird über die reine Funktion nkParseUmsatzCsv (calc.js). UTF-8 erzwungen (Umlaute).
   Zuordnung zu Mietern/Kostenarten und Übernahme folgen in US-86–88. */
function setCsvAutoProtokoll(v){ ui.csvAutoProtokoll=!!v; }
function importUmsaetze(ev){ const f=ev.target.files&&ev.target.files[0]; if(!f){ return; }
  const dateiname=f.name; const r=new FileReader();
  r.onload=function(){ try{ umsaetzeZeigen(r.result, dateiname); } catch(e){ alert('CSV konnte nicht gelesen werden.'); } finally{ ev.target.value=''; } };
  r.readAsArrayBuffer(f); }
/* US-196: Datei so auswählen, dass sie nach dem Import verschoben werden kann. Ohne Ordnerzugriff (Safari, Firefox) bleibt die einfache Auswahl. */
async function kontoauszugWaehlen(){
  const einfach=()=>document.getElementById('csv_import').click();
  if(!dokVerfuegbar() || typeof window.showOpenFilePicker!=='function'){ einfach(); return; }
  let h; try{ [h]=await window.showOpenFilePicker({ id:'nekofix-auszug', types:[{ description:'Kontoauszug (.csv)', accept:{ 'text/csv':['.csv'], 'text/plain':['.txt'] } }] }); }
  catch(e){ if(!e || e.name!=='AbortError') einfach(); return; }
  try{ const f=await h.getFile(), hash=await nkDateiHash(f); umsaetzeZeigen(await f.arrayBuffer(), f.name, { handle:h, name:f.name, hash }); }
  catch(e){ alert('CSV konnte nicht gelesen werden.'); }
}
/* Prüfdialog für einen Kontoauszug öffnen. quelle (US-196): {handle, name, hash} einer ausgewählten Datei; quelle (US-193): {root, name, hash} einer Datei aus dem Eingang, sonst leer. */
function umsaetzeZeigen(bytes, dateiname, quelle){
  const res=nkParseUmsatzCsv(nkCsvText(bytes)); /* US-171/188: Zeichensatz erkennen */
  ui.csvImport={ buchungen:res.buchungen||[], dateiname:dateiname, fehler:res.fehler, unlesbar:res.unlesbar||[], beispiel:res.beispiel, header:res.header||[], konto:res.konto||{}, betragIdx:(res.betragIdx==null?-1:res.betragIdx), quelle:quelle||null };
  renderUmsatzReview(); nkLadeXlsx().catch(()=>{}); /* Excel-Bibliothek fürs Prüfprotokoll schon im Hintergrund holen */
}
/* US-85: Anzeige-Mapping der reinen Vorsortierung (calc.js: nkVorsortierung) auf Badge + Label. */
function umsatzKategorie(b, ziel){
  const art=(ziel||{}).art; /* US-197: ein gewähltes Ziel geht vor der Vorsortierung */
  if(art==='ausgabe'&&b.betrag<0) return {key:'kosten', label:'Steuerrelevante Ausgabe'};
  if(art==='ausschuettung') return {key:'ignor', label:'Ausschüttung'};
  if(art==='privat') return {key:'ignor', label:'Privat'};
  if(art==='ignorieren') return {key:'ignor', label:'Nicht abgerechnet'};
  const key=nkVorsortierung(b);
  if(key==='eingang') return {key:'eingang', label:'Zahlungseingang'};
  if(key==='kosten')  return {key:'kosten',  label:'Kosten'};
  return {key:'ignor', label:'ggf. ignorieren'};
}
/* US-188: zeigt, was in der Datei steht, damit die Ursache erkennbar ist */
function csvBeispiel(x){ return x?' In Zeile '+x.zeile+' steht als '+(x.datumOk?'Betrag „'+esc(x.betrag):'Datum „'+esc(x.datum))+'“, erwartet wird z. B. '+(x.datumOk?'„-123,45“':'„31.12.2025“')+'.':''; }
function closeUmsatzReview(){ const o=document.getElementById('csv_overlay'); if(o) o.style.display='none'; if(ui.csvImport&&ui.csvImport.quelle) eingangWiederZeigen(); }
/* US-86/130: Ziel einer Buchung kodieren/dekodieren für das <select> (Wert <-> Regel-Ziel). */
function umsatzZielWert(ziel){ if(!ziel) return ''; if(ziel.art==='ignorieren'||nkZielPrivat(ziel)) return ziel.art;
  if(ziel.art==='mieter') return 'mieter:'+ziel.einheitId+':'+ziel.mvId; if(ziel.art==='kosten') return 'kosten:'+ziel.bez;
  if(ziel.art==='ausgabe') return 'ausgabe'; return ''; }
function umsatzWertZiel(val){ if(val==='ignorieren'||val==='privat'||val==='ausschuettung') return {art:val};
  if(val==='ausgabe') return {art:'ausgabe'};
  if(val.indexOf('mieter:')===0){ const p=val.split(':'); return {art:'mieter', einheitId:+p[1], mvId:+p[2]}; }
  if(val.indexOf('kosten:')===0) return {art:'kosten', bez:val.slice(7)}; return null; }
/* US-86/130: Ziel-Dropdown – Mietverhältnisse + bestehende Kostenarten + „Sonstige Ausgabe"
   (nicht umlagefähig, US-130) + „ignorieren". */
function umsatzZielSelect(b, i, regeln){
  const sel=umsatzZielWert(nkMatchRegel(b, regeln));
  const opt=(v,t)=>'<option value="'+esc(v)+'"'+(sel===v?' selected':'')+'>'+esc(t)+'</option>';
  let h='<select class="csv-ziel" onchange="setUmsatzZiel('+i+',this.value)">'+opt('','— nicht zugeordnet —')+opt('privat','Privat (nicht speichern)')+(b.betrag<0||sel==='ausschuettung'?opt('ausschuettung','Ausschüttung an Eigentümer'):'')+opt('ignorieren','Nicht abrechnen'+(b.betrag<0?' (nur Liste)':''))+opt('ausgabe','Sonstige Ausgabe (steuerrelevant, nicht umlagefähig)');
  const mv=[]; (state.einheiten||[]).forEach(e=>(e.mv||[]).forEach(m=>mv.push(opt('mieter:'+e.id+':'+m.id, e.name+' · '+(m.mieter||'')))));
  if(mv.length) h+='<optgroup label="Mieter">'+mv.join('')+'</optgroup>';
  /* Kostenarten: bestehende + bereits per Regel angelegte Bezeichnungen (damit eine neue sichtbar bleibt) */
  const bez=[...new Set([].concat((state.kosten||[]).map(k=>k.bez), regeln.filter(r=>r.ziel&&r.ziel.art==='kosten').map(r=>r.ziel.bez)).map(x=>String(x||'').trim()).filter(Boolean))];
  h+='<optgroup label="Kostenart">'+opt('kosten_neu','+ neue Kostenart …')+bez.map(z=>opt('kosten:'+z, z)).join('')+'</optgroup>';
  h+='</select>';
  /* US-189: Vorschlag mit blauer Ecke; „nur diese Buchung“, wenn der Empfänger mehrfach vorkommt */
  const v=csvVorschlag(b), n=csvGruppe(b).length;
  if(v) h='<span class="feld-wrap unbestaetigt">'+h+'<button type="button" class="vorschlag-tri" onclick="csvVorschlagOk('+i+')" title="Vorschlag: '+esc(v.grund)+'. Klicken zum Bestätigen" aria-label="Vorschlag bestätigen: '+esc(v.grund)+'"></button></span>';
  if(n>1) h+='<label class="csv-einzel" title="Ohne Haken gilt das Ziel für alle '+n+' Buchungen dieses Empfängers in der Datei und für künftige"><input type="checkbox"'+(csvEinzeln(b,i)?' checked':'')+' onchange="csvEinzelnSetzen('+i+',this.checked)"> nur diese Buchung</label>';
  return h;
}
/* US-189: Vorschläge für Buchungen ohne Regel. Sie werden erst mit „Importieren“ oder einem Klick auf die blaue Ecke zur Regel. */
function csvRegeln(){
  const c=ui.csvImport, o=state.objekt, basis=o.importRegeln||[]; c.abgelehnt=c.abgelehnt||new Set(); c.einzeln=c.einzeln||{};
  const belege=nkBelegListe(state.kosten, state.ausgaben), ab=nkBelegeZuUmsaetzen(c.buchungen, belege);
  const andere=nkJahrgaengeDesObjekts(objekte, aktivIdx).filter(g=>g.j!==aktivIdx).reverse().reduce((l,g)=>l.concat(g.d.objekt.importRegeln||[]),[]);
  c.vorschlaege=nkZielVorschlaege(c.buchungen, basis, { einheiten:state.einheiten, kosten:state.kosten, objekt:o, gesehen:o.importGesehen, belege:ab.map(a=>a&&a.sicher?belege[a.beleg]:null), andere, abgelehnt:c.abgelehnt, ohneText:['geteilt','fremd'].includes(kontoPruefung().art) });
  c.gruppen=new Map(); c.buchungen.forEach(b=>{ const k=nkRegelSchluessel(b), s=k.typ+'|'+k.schluessel; if(!c.gruppen.has(s)) c.gruppen.set(s,[]); c.gruppen.get(s).push(b); });
  c.einzelFps=new Set(basis.concat(c.vorschlaege).filter(r=>r.typ==='buchung').map(r=>r.schluessel));
  return basis.concat(c.vorschlaege.map(({grund,...r})=>r));
}
function csvVorschlag(b){ const c=ui.csvImport; if(nkMatchRegel(b, state.objekt.importRegeln||[])) return null;
  const fp=nkUmsatzFingerprint(b), k=nkRegelSchluessel(b), l=c.vorschlaege||[];
  return l.find(r=>r.typ==='buchung'&&r.schluessel===fp)||l.find(r=>r.typ===k.typ&&r.schluessel===k.schluessel)||null; }
function csvGruppe(b){ const k=nkRegelSchluessel(b); return (k.typ!=='buchung' && ui.csvImport.gruppen && ui.csvImport.gruppen.get(k.typ+'|'+k.schluessel))||[b]; }
/* Haken gesetzt? Bei gemischten Empfängern (Einbau und Wartung derselben Firma) ist er vorbelegt. */
function csvEinzeln(b,i){ const c=ui.csvImport; if(c.einzeln && i in c.einzeln) return c.einzeln[i];
  const fps=c.einzelFps||new Set(); if(!fps.size) return false;
  if(fps.has(nkUmsatzFingerprint(b))) return true;
  return !nkMatchRegel(b, (state.objekt.importRegeln||[]).concat(c.vorschlaege||[])) && csvGruppe(b).some(x=>fps.has(nkUmsatzFingerprint(x))); }
function csvEinzelnSetzen(i,an){
  const c=ui.csvImport, b=c.buchungen[i], ziel=nkMatchRegel(b, csvRegeln()); c.einzeln[i]=!!an;
  if(an){ if(ziel) store.setObjektFeld('importRegeln', nkRegelUpsert(state.objekt.importRegeln||[], b, ziel, true)); }
  else { let r=nkRegelUpsert(state.objekt.importRegeln||[], b, null, true); if(ziel && !nkMatchRegel(b, r)) r=nkRegelUpsert(r, b, ziel); store.setObjektFeld('importRegeln', r); }
  renderUmsatzReview();
}
function csvVorschlagOk(i){ const v=csvVorschlag(ui.csvImport.buchungen[i]); if(!v) return;
  store.setObjektFeld('importRegeln', (state.objekt.importRegeln||[]).concat({ schluessel:v.schluessel, typ:v.typ, ziel:v.ziel })); renderUmsatzReview(); }
function toggleNurVorschlag(v){ ui.csvImport.nurVorschlag=!!v; renderUmsatzReview(); }
/* Ausgaben ohne Ziel trotzdem in die Liste „Steuer & Belege“? Vorgabe ja, außer das Konto gehört auch zu anderen Objekten. */
function csvOffeneMerken(){ const c=ui.csvImport; return c.offeneMerken==null ? !['geteilt','fremd'].includes(kontoPruefung().art) : c.offeneMerken; }
/* US-189: aufklappbare Anleitung, im Import und unter „Steuer & Belege“ */
const ZIEL_ANLEITUNG=[
  ['Miete, Nebenkosten, Stellplatz','der Mieter','Zählt unter „Zahlungen (Ist)“.'],
  ['Nachzahlung oder Einmalzahlung des Mieters','der Mieter','Danach unter „Zahlungen (Ist)“ den Zahltag anklicken und „Keine Miete“ wählen, sonst zählt sie als Miete.'],
  ['Rückzahlung eines Guthabens an den Mieter','der Mieter','Bleibt in der Liste für die Steuer und ändert den Mietstand nicht.'],
  ['Grundsteuer, Müll, Wasser, Versicherung, Hausmeister, Heizungswartung','die passende Kostenart','Laufende Kosten, umlagefähig.'],
  ['Kontoführung, Gebühren im Kontoabschluss','Sonstige Ausgabe','Verwaltungskosten, nicht umlagefähig.'],
  ['Hausverwaltung, Steuerberatung, Rechtsberatung','Sonstige Ausgabe','Steuerrelevant. Verwaltungskosten sind bei Wohnraum nicht umlagefähig, auch nicht mit Rechnung oder Vereinbarung.'],
  ['Reparatur, neue Heizung, auch Abschläge','Sonstige Ausgabe','Instandsetzung oder Anschaffung, nicht umlagefähig. Wie sie steuerlich abgesetzt wird, klärt die Steuerberatung.'],
  ['Darlehensrate','Nicht abrechnen (nur Liste)','Bleibt in der Liste. Zinsen und Tilgung behandelt das Finanzamt verschieden, deshalb die Zinsbescheinigung mitgeben.'],
  ['Kaution','Nicht abrechnen','Ist keine Miete.'],
  ['Ausschüttung oder Entnahme an Eigentümer','Ausschüttung an Eigentümer','Verwendung des Überschusses, keine Ausgabe des Objekts. Gehört nicht in die Liste für die Steuer.'],
  ['Private Zahlung, Umbuchung auf ein eigenes Konto','Privat (nicht speichern)','Gehört nicht in die Liste für die Steuer.']];
function zielAnleitungHtml(){ return '<details class="rechts-info" data-ziel-anleitung><summary>ⓘ Welche Buchung gehört wohin?</summary><div><table class="ziel-anleitung"><thead><tr><th>Buchung</th><th>Ziel</th><th>Warum</th></tr></thead><tbody>'+
  ZIEL_ANLEITUNG.map(z=>'<tr><td>'+esc(z[0])+'</td><td><b>'+esc(z[1])+'</b></td><td>'+esc(z[2])+'</td></tr>').join('')+'</tbody></table>'+
  '<p>Im Zweifel „Sonstige Ausgabe“ wählen: Dann steht der Betrag in der Liste „Steuer &amp; Belege“ und die Mieter zahlen ihn nicht mit. Grundlage: § 1 und § 2 BetrKV. Das ersetzt keine Steuerberatung.</p></div></details>'; }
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
  const einzeln=csvEinzeln(tx,i), k=einzeln?{typ:'buchung',schluessel:nkUmsatzFingerprint(tx)}:nkRegelSchluessel(tx);
  if(!ziel) (ui.csvImport.abgelehnt=ui.csvImport.abgelehnt||new Set()).add(k.typ+'|'+k.schluessel); /* abgewählter Vorschlag kommt nicht wieder */
  store.setObjektFeld('importRegeln', nkRegelUpsert(state.objekt.importRegeln||[], tx, ziel, einzeln));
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
  const privat=e=>nkZielPrivat(nkMatchRegel(e, state.objekt.importRegeln||[]));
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
async function _nurFuerDieListe(regeln){
  const bs=ui.csvImport.buchungen.filter(b=>!b.unlesbar), o=state.objekt, bekannt=nkSchonUebernommen(bs, o.importGesehen);
  const ausserhalb=bs.filter((b,i)=>b.betrag<0 && !bekannt[i] && b.datum && o.von && o.bis && (b.datum<o.von||b.datum>o.bis) && (nkMatchRegel(b, regeln)||{}).art==='kosten');
  const gemerkt=new Set((o.umsaetze||[]).filter(u=>u.nurListe).map(nkUmsatzKey));
  if(!ausserhalb.length || ausserhalb.every(b=>gemerkt.has(nkUmsatzKey(b)))) return new Set(ausserhalb);
  const n=ausserhalb.length, zr=fmtDatum(o.von)+' – '+fmtDatum(o.bis), wahl=await frageAuswahl('Zahlungen aus einem anderen Zeitraum',
    (n===1?'Eine Zahlung':n+' Zahlungen')+' für Kostenarten ('+eur(ausserhalb.reduce((s,b)=>s-b.betrag,0))+') '+(n===1?'liegt':'liegen')+' außerhalb des Abrechnungszeitraums '+zr+'.\n\nIn der Liste „Steuer & Belege“ erscheinen sie in jedem Fall. Sollen sie auch zu den Kosten dieser Abrechnung zählen? Für die Kosten eines anderen Jahres liest du den Auszug später dort ein.',
    [{wert:'liste',text:'Nein, nur in die Liste aufnehmen',haupt:true},{wert:'kosten',text:'Ja, zu den Kosten dieser Abrechnung zählen'},{wert:'abbruch',text:'Import abbrechen'}], 'abbruch');
  return wahl==='abbruch' ? null : new Set(wahl==='liste'?ausserhalb:[]);
}
/* US-193: Zeitraum und Tag des Imports merken, damit die Monatserinnerung weiß, welche Monate vollständig sind. */
function auszugMerken(){ const t=ui.csvImport.buchungen.map(b=>b.datum).filter(Boolean).sort(); if(t.length) store.setObjektFeld('auszuege', (state.objekt.auszuege||[]).concat({ von:t[0], bis:t[t.length-1], am:heute() })); }
async function uebernehmeUmsaetze(){
  if(!(await kontoauszugRechte())) return; /* US-196: direkt nach dem Klick, sonst lässt der Browser die Frage nicht zu */
  const konto=kontoPruefung();
  if(konto.art==='fremd' && !confirm('Das Konto '+kontoKurz()+' gehört bisher zu „'+konto.andere.join('“, „')+'“.\n\nWirklich in „'+konto.name+'“ importieren?')) return;
  if(konto.art==='neu' && !confirm('„'+konto.name+'“ nutzt bisher ein anderes Konto als '+kontoKurz()+'.\n\nTrotzdem in dieses Objekt importieren?')) return;
  const zielRegeln=csvRegeln(), offeneMerken=csvOffeneMerken(), nVorschlag=ui.csvImport.buchungen.filter(b=>!b.unlesbar&&csvVorschlag(b)).length; /* US-189 */
  const nurListe=await _nurFuerDieListe(zielRegeln); if(nurListe===null || !ui.csvImport) return;
  ensureIds();
  /* US-171: alles auf Kopien vorbereiten und erst nach der letzten Rückfrage schreiben – ein Abbruch ändert nichts. */
  const o=state.objekt, r2=v=>Math.round(v*100)/100, trim=x=>String(x||'').trim();
  let buchungen=ui.csvImport.buchungen.filter(b=>!b.unlesbar), regeln=zielRegeln, gesehen=(o.importGesehen||[]).map(nkFpLang); /* US-188 */
  let umsaetze=nkClone(o.umsaetze||[]), gebucht=nkClone(nkGebucht(o, state.kosten)).map(g=>Object.assign(g,g.fp?{fp:nkFpLang(g.fp)}:{}));
  const altbestand=!o.gebucht && gesehen.length>0, info=[], aufgaben=[], getrennt=new Set();
  const frage=async(titel,text,antworten)=>{ const w=await frageAuswahl(titel, text, antworten.concat({wert:'abbruch',text:'Import abbrechen'}), 'abbruch'); return w==='abbruch'||!ui.csvImport ? null : w; };
  const zeile=b=>fmtDatum(b.datum)+' · '+(b.name||'ohne Name')+' · '+eur(Math.abs(b.betrag));
  const auszug=l=>l.slice(0,8).join('\n')+(l.length>8?'\n… und '+(l.length-8)+' weitere':'');
  /* 1. Dieselbe Buchung mit geändertem Text oder Buchungstag */
  const zugeordnet=b=>['kosten','mieter','ausgabe'].includes((nkMatchRegel(b,regeln)||{}).art);
  /* US-189: auch Einträge, die bisher nur in der Liste stehen (ohne Ziel, „Nicht abrechnen“) */
  const rest=gesehen.slice(), nurInListe=umsaetze.map(nkUmsatzFingerprint).filter(f=>{ const j=rest.indexOf(f); if(j>=0) rest.splice(j,1); return j<0; });
  const aehnlich=nkAehnlicheBuchungen(buchungen, gesehen.concat(nurInListe)).filter(a=>zugeordnet(a.b)||(nurInListe.includes(a.fpAlt)&&!nkZielPrivat(nkMatchRegel(a.b,regeln))));
  if(aehnlich.length){
    const w=await frage('Schon übernommene Buchungen?', 'Betrag und Gegenkonto stimmen mit einer schon übernommenen Buchung überein, nur Text oder Buchungstag weichen ab:\n\n'+auszug(aehnlich.map(a=>zeile(a.b))),
      [{wert:'gleich',text:'Ja, dieselben: nicht noch einmal zählen',haupt:true},{wert:'neu',text:'Nein, weitere Zahlungen'}]); if(!w) return;
    if(w==='gleich') aehnlich.forEach(a=>{ const fp=nkUmsatzFingerprint(a.b); if(gesehen.includes(a.fpAlt)) gesehen.push(fp);
      const g=gebucht.find(e=>e.fp===a.fpAlt); if(g) g.fp=fp;
      const u=umsaetze.find(x=>nkUmsatzFingerprint(x)===a.fpAlt); if(u) Object.assign(u,{datum:a.b.datum,name:a.b.name||'',iban:a.b.iban||'',zweck:a.b.zweck||''}); });
  }
  /* 2. Zahlungen, die in einem anderen Objekt oder Jahrgang schon als Kosten zählen */
  const woanders=new Map(), hier=nkSchonUebernommen(buchungen, gesehen);
  objekte.forEach((d,ix)=>{ if(ix===aktivIdx||!d||!d.objekt) return; const fremd=new Set(nkGebucht(d.objekt, d.kosten).filter(e=>e.art!=='mieter').map(e=>nkFpLang(e.fp)));
    if(fremd.size) buchungen.forEach((b,i)=>{ if(!hier[i] && b.betrag<0 && !nurListe.has(b) && ['kosten','ausgabe'].includes((nkMatchRegel(b,regeln)||{}).art) && fremd.has(nkUmsatzFingerprint(b))) woanders.set(b, objName(d,ix)+(objektJahr(d)?' '+objektJahr(d):'')); }); });
  if(woanders.size){
    const w=await frage('Schon in einem anderen Objekt erfasst?', 'Diese Zahlungen zählen bereits zu den Kosten von „'+[...new Set(woanders.values())].join('“, „')+'“:\n\n'+auszug([...woanders.keys()].map(zeile)),
      [{wert:'weglassen',text:'Hier nicht übernehmen',haupt:true},{wert:'auch',text:'Auch hier zählen'}]); if(!w) return;
    if(w==='weglassen'){ buchungen=buchungen.filter(b=>!woanders.has(b)); info.push(woanders.size+' Zahlung(en) wurden weggelassen, weil sie schon in einem anderen Objekt oder Jahr zählen.'); }
  }
  /* 3. Zuordnung schon übernommener Buchungen geändert: vom alten Ziel abziehen und neu buchen */
  const um=nkUmbuchungen(buchungen, regeln, gesehen, gebucht, state.kosten); um.umbenannt.forEach(([alt,neu])=>{ regeln=nkRegelKostenartUmbenennen(regeln, alt, neu); });
  const abzug=new Map(), behalten=[], zielText=z=>z.art==='kosten'?'„'+z.bez+'“':z.art==='mieter'?'Mieter '+(((state.einheiten.find(e=>e.id===z.einheitId)||{mv:[]}).mv.find(m=>m.id===z.mvId)||{}).mieter||''):z.art==='ausgabe'?'Sonstige Ausgabe':z.art==='privat'?'Privat':z.art==='ausschuettung'?'Ausschüttung':'Nicht abrechnen';
  const mvVon=id=>{ for(let ei=0;ei<state.einheiten.length;ei++){ const mi=state.einheiten[ei].mv.findIndex(m=>m.id===id); if(mi>=0) return {ei,mi,m:state.einheiten[ei].mv[mi]}; } return null; };
  const vonText=e=>e.art==='kosten'?'„'+((state.kosten.find(k=>k.id===e.id)||{}).bez||'?')+'“':e.art==='mieter'?'Mieter '+((mvVon(e.id)||{m:{}}).m.mieter||''):'Sonstige Ausgabe';
  if(um.liste.length){
    const w=await frage('Zuordnung geändert', 'Diese Buchungen sind schon übernommen, gehören jetzt aber woandershin:\n\n'+auszug(um.liste.map(x=>zeile(x.b)+': '+vonText(x.eintrag)+' → '+zielText(x.ziel))),
      [{wert:'um',text:'Umbuchen: alt abziehen, neu zuordnen',haupt:true},{wert:'nein',text:'Bisherige Beträge so lassen'}]); if(!w) return;
    if(w==='um'){
      const stimmt=e=>{ if(e.ohneBetrag) return true;
        if(e.art==='kosten'){ const k=state.kosten.find(x=>x.id===e.id); return !k.betragAusBeleg && Math.abs((+k.betrag||0)-(+k.sockel||0)-nkGebuchtSumme(gebucht,'kosten',e.id))<0.006; }
        if(e.sonder){ const v=mvVon(e.id); return !!v && (v.m.sonder||[]).some(x=>x.id===e.sonder); } /* US-190 */
        if(e.art==='mieter'){ const v=mvVon(e.id); return !!v && Math.abs(((v.m.erhalten||{})[e.monat]||0)-nkGebuchtSumme(gebucht,'mieter',e.id,e.monat))<0.006; }
        const a=(state.ausgaben||[]).find(x=>x.id===e.id); return !!a && !(a.belege||[]).length && Math.abs((+a.betrag||0)-e.betrag)<0.006; };
      const ok=um.liste.map(x=>stimmt(x.eintrag));
      um.liste.forEach((x,n)=>{ const e=x.eintrag; gebucht=gebucht.filter(g=>g!==e); const p=gesehen.indexOf(e.fp); if(p>=0) gesehen.splice(p,1);
        umsaetze.filter(u=>nkUmsatzFingerprint(u)===e.fp).forEach(u=>{ delete u.pos; });
        if(ok[n]){ if(!e.ohneBetrag){ const s=(e.sonder?'sonder':e.art)+':'+e.id+':'+(e.sonder||e.monat||''); abzug.set(s, r2((abzug.get(s)||0)+e.betrag)); } }
        else behalten.push({ e, b:x.b }); });
      info.push(um.liste.length+' Buchung(en) wurden umgebucht.');
      if(behalten.length) info.push('Bei '+[...new Set(behalten.map(x=>vonText(x.e)))].join(', ')+' wurde der bisherige Betrag von Hand geändert. Dort hat NeKoFix nichts abgezogen, siehe „Aufgaben“.');
    } else { const lassen=new Set(um.liste.map(x=>x.b)); buchungen=buchungen.filter(b=>!lassen.has(b)); }
  }
  const nach=(art,id,monat,wert)=>r2((+wert||0)-(abzug.get(art+':'+id+':'+(monat||''))||0));
  /* US-179: Mieten ohne genannten Monat decken zuerst den ältesten offenen Monat */
  const mietKopie=id=>{ const v=mvVon(id); if(!v) return null; const erhalten=Object.assign({},v.m.erhalten||{}); abzug.forEach((w,s)=>{ const [art,i,k]=s.split(':'); if(art==='mieter'&&+i===id) erhalten[k]=r2((+erhalten[k]||0)-w); }); return Object.assign({},v.m,{erhalten}); };
  const planen=nurNeue=>nkPlanMieten(nkImportPlan(buchungen.filter(b=>!nurListe.has(b)), regeln, { kostenBez:(state.kosten||[]).map(k=>k.bez), gesehen:gesehen, erstattungen:o.erstattungen||[], objektJahr:objektJahr(snapshot()), nurNeue:nurNeue }),
    mietKopie, { objekt:o, gebucht, tage:umsaetze.map(u=>u.datum).concat(gebucht.map(e=>e.datum)), auszug:buchungen.map(b=>b.datum) });
  let plan=planen(false);
  /* US-150: früher übernommene Kostenart fehlt (gelöscht oder vor US-150 umbenannt) – nicht ungefragt erneut anlegen. */
  const wieder=plan.kosten.filter(k=>k.wieder).map(k=>k.bez); let nurNeue=false;
  if(wieder.length){
    const w=await frage(wieder.length===1?'Kostenart erneut anlegen?':'Kostenarten erneut anlegen?', 'Früher schon übernommen, steht aber nicht mehr unter diesem Namen in der Liste:\n\n'+wieder.join('\n')+'\n\nHast du nur den Namen geändert, wähle „Nein“. Sonst werden die Beträge doppelt gezählt.',
      [{wert:'umbenannt',text:'Nein, nur umbenannt: ohne sie importieren',haupt:true},{wert:'anlegen',text:'Ja, erneut anlegen und importieren'}]); if(!w) return;
    if(w==='umbenannt'){ nurNeue=true; plan=planen(true); }
  }
  const finde=bez=>state.kosten.findIndex(x=>trim(x.bez)===bez);
  /* US-170: Zahlungen für Kosten, die schon in der Techem-Abrechnung stecken, nicht ein zweites Mal als Kostenart anlegen. */
  const neuDoppelt=nkTechemDoppelte(plan.kosten.filter(k=>finde(k.bez)<0).map(k=>({bez:k.bez,betrag:k.summe})), o.techem);
  if(neuDoppelt.length){
    const w=await frage('Schon in der Techem-Abrechnung enthalten?', neuDoppelt.map(d=>'„'+d.bez+'“ ('+eur(d.betrag)+') → vermutlich in „'+d.zielBez+'“').join('\n')+'\n\nEnthaltene Zahlungen werden dieser Kostenart zugeordnet, ihr Betrag bleibt aber der aus der Abrechnung.',
      [{wert:'enthalten',text:'Ja, enthalten: nicht noch einmal zählen',haupt:true},{wert:'getrennt',text:'Nein, das sind zusätzliche Kosten'}]); if(!w) return;
    if(w==='getrennt') neuDoppelt.forEach(d=>getrennt.add(d.bez));
    else { neuDoppelt.forEach(d=>{ const z=state.kosten[nkTechemPositionIndex(state.kosten, d.key)]; if(z) regeln=nkRegelKostenartUmbenennen(regeln, d.bez, trim(z.bez)); }); plan=planen(nurNeue||!wieder.length); }
  }
  /* 4. Steht schon ein Betrag da, der nicht aus erkannten Zahlungen stammt? Gleich hoch = dieselben Kosten, sonst nachfragen. */
  const wahlK=new Map(), wahlM=new Map(), offenK=[], offenM=[];
  plan.kosten.forEach(k=>{ const x=state.kosten[finde(k.bez)]; if(!x || x.betragAusBeleg || x.vorjahr || (o.techem && x.techem)) return;
    const alt=nach('kosten',x.id,'',x.betrag), bank=nkGebuchtSumme(gebucht,'kosten',x.id); if(!alt || Math.abs(alt-(+x.sockel||0)-bank)<0.006) return;
    if(!altbestand && Math.abs(alt-bank-k.summe)<0.006) wahlK.set(k.bez,'behalten'); else offenK.push({k,alt,bank}); });
  const mieten=new Map(); plan.posten.filter(p=>p.art==='mieter').forEach(p=>{ const s=p.id+':'+p.monat; mieten.set(s, r2((mieten.get(s)||0)+p.betrag)); });
  mieten.forEach((summe,s)=>{ const [id,monat]=[+s.split(':')[0],s.split(':')[1]], v=mvVon(id); if(!v) return;
    const alt=nach('mieter',id,monat,(v.m.erhalten||{})[monat]), bank=nkGebuchtSumme(gebucht,'mieter',id,monat); if(!alt || Math.abs(alt-bank)<0.006) return;
    if(!altbestand && Math.abs(alt-bank-summe)<0.006) wahlM.set(s,'behalten'); else offenM.push({s,v,monat,alt,bank,summe}); });
  const antworten=[{wert:'ersetzen',text:'Zahlungen übernehmen, bisherigen Betrag ersetzen'},{wert:'behalten',text:'Bisherigen Betrag behalten, Zahlungen nur zuordnen'},{wert:'addieren',text:'Beides zusammenzählen (es sind weitere Kosten)'}];
  if(offenK.length){
    const w=await frage('Es steht schon ein Betrag da', 'Bei diesen Kostenarten ist ein Betrag erfasst, der nicht aus erkannten Zahlungen stammt:\n\n'+auszug(offenK.map(x=>'„'+x.k.bez+'“: erfasst '+eur(x.alt)+(x.bank?' (davon Zahlungen '+eur(x.bank)+')':'')+', neu im Kontoauszug '+eur(x.k.summe)))+'\n\nSind es dieselben Kosten, dürfen sie nicht zusammengezählt werden.', antworten); if(!w) return;
    offenK.forEach(x=>wahlK.set(x.k.bez,w));
  }
  if(offenM.length){
    const w=await frage('Zahlungseingang schon erfasst?', 'Für diese Monate steht schon ein Betrag unter „erhalten“, der nicht aus erkannten Zahlungen stammt:\n\n'+auszug(offenM.map(x=>(x.v.m.mieter||'Mieter')+', '+x.monat.slice(5)+'/'+x.monat.slice(0,4)+': erfasst '+eur(x.alt)+', neu im Kontoauszug '+eur(x.summe))),
      [antworten[0],antworten[1],{wert:'addieren',text:'Beides zusammenzählen (weitere Zahlung)'}]); if(!w) return;
    offenM.forEach(x=>wahlM.set(x.s,w));
  }
  /* 5. Sonstige Ausgaben, die über ihren Beleg oder von Hand schon erfasst sind (US-146, US-171) */
  const ausgBelege=nkBelegListe(state.kosten, state.ausgaben).filter(b=>b.art==='ausgabe');
  const ueberBeleg=nkBelegeZuUmsaetzen(plan.ausgaben.map(a=>({ betrag:-a.betrag, name:a.dienstleister, datum:a.datum })), ausgBelege);
  const vergeben=new Set(gebucht.filter(e=>e.art==='ausgabe').map(e=>e.id)); umsaetze.forEach(u=>{ if(u.pos&&u.pos.art==='ausgabe') vergeben.add(u.pos.id); }); abzug.forEach((v,s)=>{ if(s.startsWith('ausgabe:')) vergeben.add(+s.split(':')[1]); });
  const vorhanden=plan.ausgaben.map((a,i)=>{ if(ueberBeleg[i]&&ueberBeleg[i].sicher) return ausgBelege[ueberBeleg[i].beleg].posId;
    const z=nkAusgabeZwilling(state.ausgaben, { betrag:a.betrag, name:a.dienstleister, zweck:a.bez, datum:a.datum }, vergeben); if(!z) return null; vergeben.add(z.id); return z.id; });
  const vorab=nkUmsaetzeErgaenzen(umsaetze, buchungen, regeln, state.kosten, state.ausgaben, b=>nurListe.has(b), offeneMerken);
  if(!plan.kosten.length && !plan.zahlungen.length && !plan.ausgaben.length && !plan.erstattungen.length && !plan.anMieter.length && !vorab.neu && !vorab.entfernt && !um.liste.length && !aehnlich.length){
    if(um.umbenannt.length || nVorschlag) store.setObjektFeld('importRegeln', regeln);
    if(!plan.offen) auszugMerken(); const abgelegt=plan.offen ? '' : await kontoauszugAblegen(); if(abgelegt) closeUmsatzReview(); /* US-193 */
    alert('Nichts zu übernehmen.'+(info.length?' '+info.join(' '):'')+(plan.bekannt?(' '+plan.bekannt+' Buchung(en) wurden schon früher übernommen.'):'')+(plan.offen?(' '+plan.offen+' Buchung(en) sind noch nicht zugeordnet.'):'')+abgelegt); eingangNaechsterAuszug(); return;
  }

  /* ---- ab hier wird geschrieben ---- */
  abzug.forEach((wert,s)=>{ const [art,id,monat]=s.split(':');
    if(art==='kosten'){ const i=state.kosten.findIndex(k=>k.id===+id); if(i>=0) store.setKostenBetrag(i, r2((+state.kosten[i].betrag||0)-wert), 'zahlung'); }
    if(art==='sonder'){ const v=mvVon(+id); if(v) store.setSonder(v.ei, v.mi, (v.m.sonder||[]).filter(x=>x.id!==+monat)); }
    if(art==='mieter'){ const v=mvVon(+id); if(v) store.setErhalten(v.ei, v.mi, monat, r2(((v.m.erhalten||{})[monat]||0)-wert)); }
    if(art==='ausgabe'){ const i=state.ausgaben.findIndex(a=>a.id===+id); if(i>=0) store.removeAusgabe(i); } });
  behalten.forEach(x=>{ if(x.e.art==='kosten') aufgaben.push({ id:'umbuchung-'+x.e.id+'-'+x.e.fp, text:vonText(x.e)+': '+eur(x.e.betrag)+' ('+(x.b.name||'ohne Name')+') gehört nicht mehr hierher. Betrag prüfen', step:3, ziel:{art:'kosten',id:x.e.id}, erledigt:false });
    else aufgaben.push({ id:'umbuchung-'+x.e.art+'-'+x.e.id+'-'+x.e.fp, text:vonText(x.e)+(x.e.monat?' ('+x.e.monat+')':'')+': '+eur(x.e.betrag)+' ('+(x.b.name||'ohne Name')+') gehört nicht mehr hierher. Betrag prüfen', step:x.e.art==='mieter'?6:11, erledigt:false }); });
  store.setObjektFeld('importRegeln', regeln);
  const nachweis=(p,id,extra)=>gebucht.push(Object.assign({ fp:p.fp||nkUmsatzFingerprint(p.b), art:p.art, id:id, betrag:p.betrag, datum:p.b.datum||'', name:p.b.name||'', zweck:p.b.zweck||'' }, extra||{}));
  const teile=[];
  if(plan.kosten.length) teile.push(plan.kosten.length+' Kostenart(en)'+(plan.neueKosten.length?(' ('+plan.neueKosten.length+' neu)'):''));
  if(plan.umgelegt) info.push(plan.umgelegt+(plan.umgelegt===1?' Mieteingang nennt':' Mieteingänge nennen')+' keinen Monat und '+(plan.umgelegt===1?'wurde':'wurden')+' einem anderen Monat als dem Zahltag zugeordnet. Prüfen unter „Zahlungen (Ist)“.');
  if(plan.zahlungen.length) teile.push(plan.zahlungen.length+' Zahlungseingang/-gänge');
  let markiert=0; const abweichend=[], inTechem=[], statt=[], gleich=[];
  plan.kosten.forEach(k=>{
    let idx=finde(k.bez);
    if(idx<0){ store.addKosten(k.bez); ensureIds(); idx=finde(k.bez); if(idx>=0) store.setKostenFeld(idx,'herkunft','csv'); /* US-131: Herkunfts-Badge nur für neu angelegte, nicht bei Aufaddieren auf eine manuell angelegte Position */ }
    if(idx<0) return;
    const x=state.kosten[idx], alt=+x.betrag||0, bank=nkGebuchtSumme(gebucht,'kosten',x.id), techem=!!(o.techem && x.techem);
    plan.posten.filter(p=>p.art==='kosten'&&p.bez===k.bez).forEach(p=>nachweis(p, x.id, Object.assign({ bez:k.bez }, techem?{ohneBetrag:true}:{})));
    if(techem){ inTechem.push(k.bez); return; } /* US-170: der Betrag der Abrechnung gilt, Zahlungen kommen nicht obendrauf */
    if(getrennt.has(k.bez)) store.setKostenFeld(idx,'techemGetrennt',true);
    if(x.betragAusBeleg){ /* US-151: Betrag stammte aus den Belegen – die Zahlungen ersetzen ihn, statt ihn zu verdoppeln */
      const ab=Math.abs(alt-bank-k.summe)>0.005; store.setKostenBetrag(idx, r2(bank+k.summe), 'zahlung', { sockel:null, pruefen:ab }); if(ab) abweichend.push(k.bez); return; }
    if(x.vorjahr){ store.setKostenBetrag(idx, r2(bank+k.summe), 'zahlung', { sockel:null }); statt.push(k.bez); return; } /* US-171: der Vorjahreswert ist nur eine Vorbelegung */
    const w=wahlK.get(k.bez);
    if(w==='ersetzen'){ store.setKostenBetrag(idx, r2(bank+k.summe), 'zahlung', { sockel:null, pruefen:false }); return; }
    if(w==='behalten'){ gleich.push(k.bez); return; }
    store.setKostenBetrag(idx, r2(alt+k.summe), 'zahlung', { sockel:w==='addieren'?r2(alt-bank):undefined, pruefen:alt>0||undefined });
    if(alt>0) markiert++;
  });
  mieten.forEach((summe,s)=>{ const id=+s.split(':')[0], monat=s.split(':')[1], v=mvVon(id); if(!v) return;
    const cur=(v.m.erhalten||{})[monat]||0, bank=nkGebuchtSumme(gebucht,'mieter',id,monat), w=wahlM.get(s);
    plan.posten.filter(p=>p.art==='mieter'&&p.id===id&&p.monat===monat).forEach(p=>nachweis(p, id, { monat:monat }));
    if(w==='behalten'){ gleich.push((v.m.mieter||'Mieter')+' '+monat.slice(5)+'/'+monat.slice(0,4)); return; }
    store.setErhalten(v.ei, v.mi, monat, r2(w==='ersetzen'?bank+summe:cur+summe));
    if(cur>0 && w!=='ersetzen'){ store.setErhaltenVorschlag(v.ei, v.mi, monat, true); markiert++; } });
  /* US-130: jede Buchung bleibt eine eigene Position (keine Summierung wie bei Kostenarten) –
     eine Anschaffung soll als einzelner, wiedererkennbarer Beleg erhalten bleiben. */
  const ausgIds=plan.ausgaben.map((a,i)=>{ if(vorhanden[i]!=null) return vorhanden[i]; store.addAusgabePos(a); ensureIds(); return a.id; });
  const ausgPosten=buchungen.filter(b=>b.betrag<0&&!nurListe.has(b)&&(nkMatchRegel(b,regeln)||{}).art==='ausgabe'), schonG=nkSchonUebernommen(ausgPosten, gesehen);
  ausgPosten.filter((b,i)=>!schonG[i]).forEach((b,i)=>{ if(ausgIds[i]!=null) nachweis({ art:'ausgabe', betrag:Math.abs(b.betrag), b:b }, ausgIds[i]); });
  const ausgUebersprungen=vorhanden.filter(x=>x!=null).length, ausgNeu=plan.ausgaben.length-ausgUebersprungen;
  if(ausgNeu) teile.push(ausgNeu+' sonstige Ausgabe(n)');
  /* US-150: Ausgaben für die Jahresliste merken; nicht Zugeordnetes bleibt als Aufgabe sichtbar. */
  ensureIds(); const gemerkt=nkUmsaetzeErgaenzen(umsaetze, buchungen, regeln, state.kosten, state.ausgaben, b=>nurListe.has(b), offeneMerken);
  gebucht.filter(e=>e.art==='ausgabe').forEach(e=>{ const u=gemerkt.liste.find(x=>!x.pos&&nkUmsatzFingerprint(x)===e.fp); if(u && state.ausgaben.some(a=>a.id===e.id)) u.pos={art:'ausgabe',id:e.id}; });
  if(gemerkt.neu || gemerkt.entfernt || gemerkt.liste.length) store.setObjektFeld('umsaetze', gemerkt.liste);
  erstattungenMerken(plan.erstattungen);
  const eigenIban=nkNormIban((ui.csvImport.konto||{}).iban); if(eigenIban && !(o.konten||[]).includes(eigenIban)) store.setObjektFeld('konten', (o.konten||[]).concat(eigenIban)); /* US-155 */
  const aufgId='csv-offen-'+ui.csvImport.dateiname;
  if(gemerkt.offen) aufgaben.push({ id:aufgId, text:'Kontoauszug „'+ui.csvImport.dateiname+'“: '+gemerkt.offen+(gemerkt.offen===1?' Ausgabe ist':' Ausgaben sind')+' nicht zugeordnet und '+(offeneMerken?(gemerkt.offen===1?'steht':'stehen')+' unter „Steuer & Belege“ bei „Noch nicht zugeordnet“':(gemerkt.offen===1?'fehlt':'fehlen')+' in der Liste „Steuer & Belege“')+'. Kontoauszug erneut einlesen und zuordnen', step:11, erledigt:false });
  else if((o.aufgaben||[]).some(a=>a.id===aufgId)) store.removeErledigteAufgaben([aufgId]);
  store.addAufgaben(aufgaben);
  store.setObjektFeld('importGesehen', gesehen.concat(plan.fingerprints)); store.setObjektFeld('gebucht', gebucht);
  if(statt.length && typeof finalizeVorjahrWennFertig==='function'){ finalizeVorjahrWennFertig(); renderVorjahrBanner(); }
  if(ui.csvAutoProtokoll) exportUmsatzProtokoll(); /* US-108: Prüfprotokoll auf Wunsch direkt öffnen (vor dem Schließen, solange die Daten noch da sind) */
  auszugMerken(); const abgelegt=await kontoauszugAblegen(); /* US-193: erst buchen, dann die Datei aus dem Eingang nehmen */
  closeUmsatzReview(); renderAll();
  go(ui.current); /* US-157: im aktuellen Reiter bleiben; die Meldung nennt, was übernommen wurde */
  alert((teile.length?('Übernommen: '+teile.join(' und ')+'.'):'')
    +(plan.bekannt?(' '+plan.bekannt+' Buchung(en) waren schon früher übernommen und wurden übersprungen.'):'')
    +(gemerkt.neu?(' '+gemerkt.neu+' Ausgabe(n) stehen jetzt in der Liste unter „Steuer & Belege“.'):'')
    +(gemerkt.entfernt?(' '+gemerkt.entfernt+' private Buchung(en) oder Ausschüttung(en) wurden aus der Liste entfernt.'):'')
    +(ausgUebersprungen?(' '+ausgUebersprungen+' sonstige Ausgabe(n) waren schon erfasst und wurden nicht doppelt angelegt.'):'')
    +(info.length?'\n\n'+info.join('\n'):'')
    +(gleich.length?'\n\nBetrag war schon erfasst und bleibt unverändert, die Zahlungen sind zugeordnet: '+gleich.join(', ')+'.':'')
    +(statt.length?'\n\nStatt des Vorjahreswerts gelten jetzt die Zahlungen: '+statt.join(', ')+'.':'')
    +(plan.erstattungen.length?('\n\n'+(plan.erstattungen.length===1?'Eine Erstattung':plan.erstattungen.length+' Erstattungen')+' erkannt. Die erfassten Kosten bleiben unverändert; was zu prüfen ist, steht links unter „Aufgaben“.'):'')
    +(plan.anMieter.length?('\n\nZahlungen an Mieter zählen nicht als negative Miete und wurden nicht verrechnet: '+plan.anMieter.map(zeile).join('; ')+'.'):'')
    +(nVorschlag?('\n\n'+nVorschlag+' Buchung(en) wurden nach Vorschlag zugeordnet. NeKoFix merkt sich das für den nächsten Auszug.'):'')
    +(plan.offen?('\n\n'+plan.offen+' Buchung(en) ohne Ziel zählen weder als Kosten noch als Zahlung.'+(gemerkt.offen?(offeneMerken?' Davon '+(gemerkt.offen===1?'steht 1 Ausgabe':'stehen '+gemerkt.offen+' Ausgaben')+' unter „Steuer & Belege“ bei „Noch nicht zugeordnet“.':' '+(gemerkt.offen===1?'1 Ausgabe fehlt':gemerkt.offen+' Ausgaben fehlen')+' damit in der Liste „Steuer & Belege“.'):'')):'')
    +(markiert?('\n\n'+markiert+' Feld(er) hatten bereits einen Wert – dort wurde aufaddiert und mit einem blauen Dreieck ▲ markiert: bitte prüfen, dann ▲ anklicken (oder den Wert anpassen).'):'')
    +(inTechem.length?('\n\nBei '+inTechem.join(', ')+' bleibt der Betrag aus der Techem-Abrechnung. Die Zahlungen wurden zugeordnet, aber nicht addiert.'):'')
    +(abweichend.length?('\n\nBei '+abweichend.join(', ')+' weicht die Summe der Zahlungen von der Summe der Belege ab. Übernommen wurden die Zahlungen, markiert mit ▲.'):'')
    +(plan.kosten.length?'\n\nWoraus sich ein Betrag zusammensetzt, zeigt im Reiter „Kosten“ der Link „Woher kommt der Betrag?“ in den Details einer Kostenart.':'')+abgelegt);
  eingangNaechsterAuszug();
}
/* US-171: Woraus setzt sich der Betrag einer Kostenart zusammen? */
async function betragHerkunftZeigen(id){
  const k=state.kosten.find(x=>x.id===id); if(!k) return; const h=nkBetragHerkunft(k, state.objekt, state.kosten);
  const zl=h.zahlungen.slice().sort((a,b)=>String(a.datum).localeCompare(String(b.datum))).map(e=>fmtDatum(e.datum)+' · '+(e.name||'ohne Name')+(e.zweck?' · '+e.zweck:'')+': '+eur(e.betrag));
  const belege=(k.belege||[]).map(b=>(b.dateiname||'Beleg')+': '+(b.betrag!=null&&b.betrag!==''?eur(b.betrag):'ohne Betrag'));
  const text=[{ techem:'Der Betrag stammt aus der Techem-Abrechnung.', beleg:'Der Betrag ist die Summe der Belege.', vorjahr:'Der Betrag ist der noch nicht bestätigte Vorjahreswert.', hand:'Der Betrag wurde von Hand erfasst oder stammt aus einem älteren Import ohne Nachweis.', bank:'Der Betrag stammt aus Zahlungen im Kontoauszug.' }[h.quelle]];
  if(zl.length) text.push((h.quelle==='bank'?'Zahlungen':'Zugeordnete Zahlungen (nicht im Betrag enthalten)')+':\n'+zl.join('\n')+(h.quelle==='bank'?'\nSumme der Zahlungen: '+eur(h.bank):''));
  if(h.rest) text.push((h.rest>0?'Dazu von Hand oder aus älteren Importen: ':'Von Hand niedriger angesetzt um: ')+eur(Math.abs(h.rest)));
  if(belege.length) text.push('Belege'+(h.quelle==='beleg'?'':' (zum Vergleich)')+':\n'+belege.join('\n'));
  const antw=[{wert:'zu',text:'Schließen',haupt:true}]; if(h.quelle==='bank' && h.rest) antw.push({wert:'summe',text:'Auf die Summe der Zahlungen setzen ('+eur(h.bank)+')'},{wert:'ok',text:'Der Betrag stimmt so'});
  const w=await frageAuswahl('„'+k.bez+'“: '+eur(h.betrag), text.join('\n\n'), antw, 'zu'), i=state.kosten.indexOf(k); if(i<0) return;
  if(w==='summe'){ store.setKostenBetrag(i, h.bank, 'zahlung', { sockel:null, pruefen:false }); renderAll(); }
  if(w==='ok'){ store.betragAlsRichtigMerken(i, h.rest); renderAll(); }
}
function renderUmsatzReview(){
  const o=document.getElementById('csv_overlay'), box=document.getElementById('csv_modal'); if(!o||!box) return;
  if(ui.csvImport.fehler){
    box.innerHTML='<h2>Kontoumsätze importieren</h2><div class="csv-err">'+esc(ui.csvImport.fehler)+'</div>'+
      '<div class="csv-foot"><span class="csv-note">Erwartet wird ein VR-/Volksbank-CSV-Export (mit der Spalte „Bezeichnung Auftragskonto"). Andere Bankformate folgen später.</span>'+
      '<button class="csv-close" onclick="closeUmsatzReview()">Schließen</button></div>';
    o.style.display='flex'; return;
  }
  const bs=ui.csvImport.buchungen, regeln=csvRegeln(), anleitungOffen=!!box.querySelector('[data-ziel-anleitung][open]');
  const pos=bs.filter(b=>b.betrag>0), neg=bs.filter(b=>b.betrag<0);
  const sumPos=pos.reduce((s,b)=>s+b.betrag,0), sumNeg=neg.reduce((s,b)=>s+b.betrag,0);
  const daten=bs.map(b=>b.datum).filter(Boolean).sort();
  const zeitraum=daten.length?(fmtDatum(daten[0])+' – '+fmtDatum(daten[daten.length-1])):'–';
  const istPrivat=b=>nkZielPrivat(nkMatchRegel(b, regeln)); /* US-150 */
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
  let nErst=0,sErst=0,nMieter=0,sMieter=0,nKosten=0,sKosten=0,nAusgabe=0,sAusgabe=0,nIgnor=0,nPrivat=0,nAussch=0,sAussch=0,nOffen=0;
  bs.forEach(b=>{ if(b.unlesbar) return; const z=nkMatchRegel(b, regeln);
    if(istErstattung(b)){ nErst++; sErst+=b.betrag; } else if(!z){ nOffen++; } else if(z.art==='mieter'){ nMieter++; sMieter+=b.betrag; }
    else if(z.art==='kosten'){ nKosten++; sKosten+=Math.abs(b.betrag); }
    else if(z.art==='ausgabe'){ nAusgabe++; sAusgabe+=Math.abs(b.betrag); } else if(z.art==='privat'){ nPrivat++; } else if(z.art==='ausschuettung'){ nAussch++; sAussch+=Math.abs(b.betrag); } else { nIgnor++; } });
  /* US-86: Filter „nur nicht zugeordnete" – Originalindex i bleibt erhalten (für setUmsatzZiel). */
  const schonDa=nkSchonUebernommen(bs, state.objekt.importGesehen), nBekannt=schonDa.filter(Boolean).length; /* US-152 */
  const nurOffen=!!ui.csvImport.nurOffen, rowsArr=[];
  const nurOhneBeleg=!!ui.csvImport.nurOhneBeleg, nurVorschlag=!!ui.csvImport.nurVorschlag, nVorschlag=bs.filter(b=>!b.unlesbar&&csvVorschlag(b)).length, nOffenAus=bs.filter(b=>!b.unlesbar&&b.betrag<0&&!nkMatchRegel(b,regeln)).length;
  bs.forEach((b,i)=>{ if(nurOffen && nkMatchRegel(b, regeln)) return;
    if(nurVorschlag && !csvVorschlag(b)) return;
    if(nurOhneBeleg && (!brauchtBeleg(b,i) || (abgleich[i]&&abgleich[i].sicher))) return;
    const k=umsatzKategorie(b, nkMatchRegel(b, regeln)); const cls=b.betrag>0?'pos':(b.betrag<0?'neg':'');
    rowsArr.push('<tr'+(schonDa[i]?' class="csv-bekannt"':'')+'><td>'+esc(b.buchungstag||'')+'</td><td>'+esc(b.name||'')+'</td><td class="zweck">'+esc(b.zweck||'')+'</td>'+
      '<td class="betrag '+cls+'">'+nkFmtBetrag(b.betrag)+' €</td><td>'+belegZelle(b,i)+'</td><td><span class="csv-badge '+k.key+'">'+esc(k.label)+'</span></td>'+
      '<td>'+umsatzZielSelect(b,i,regeln)+(istErstattung(b)?'<br><span class="csv-orange" title="Der Betrag im Reiter „Kosten“ ist maßgeblich. NeKoFix legt nur eine Aufgabe zum Prüfen an.">Erstattung – Kosten bleiben unverändert</span>':'')+(schonDa[i]?'<br><span class="muted" title="Aus einem früheren Kontoauszug bekannt – wird nicht noch einmal gezählt">schon übernommen</span>':'')+'</td></tr>'); });
  const rows=rowsArr.join('');
  const filterZeile='<div class="csv-filterzeile"><label class="csv-filter"><input type="checkbox"'+(nurOffen?' checked':'')+' onchange="toggleNurOffen(this.checked)"> nur nicht zugeordnete</label> <label class="csv-filter"><input type="checkbox"'+(nurOhneBeleg?' checked':'')+' onchange="toggleNurOhneBeleg(this.checked)"> nur ohne Beleg</label>'+(nVorschlag||nurVorschlag?' <label class="csv-filter"><input type="checkbox"'+(nurVorschlag?' checked':'')+' onchange="toggleNurVorschlag(this.checked)"> nur Vorschläge ('+nVorschlag+')</label>':'')+'</div>'+
    (nVorschlag?'<div class="csv-hinweis csv-vorschlag-hinweis"><b>'+nVorschlag+' Ziele sind vorgeschlagen</b> (blaue Ecke). Bitte prüfen: „Importieren“ übernimmt sie. Der Grund steht an der blauen Ecke, ein Klick darauf bestätigt.</div>':'')+
    (nOffenAus?'<label class="csv-filter csv-offene-merken"><input type="checkbox"'+(csvOffeneMerken()?' checked':'')+' onchange="ui.csvImport.offeneMerken=this.checked"> '+(nOffenAus===1?'1 Ausgabe':nOffenAus+' Ausgaben')+' ohne Ziel trotzdem in die Liste „Steuer &amp; Belege“ aufnehmen, damit für die Steuer nichts fehlt</label>':'');
  /* US-107: Kontrollzeile – alle Buchungen berücksichtigt, Betragskontrolle, weiche Warnung, Vertrauens-Hinweis. */
  const netto=sumPos+sumNeg;
  const csvKontrolle = bs.length ? '<div class="csv-kontrolle"><b>Kontrolle:</b> '+(ui.csvImport.unlesbar.length?(bs.length-ui.csvImport.unlesbar.length)+' von '+bs.length:'alle '+bs.length)+' Buchungen berücksichtigt · Eingänge '+nkFmtBetrag(sumPos)+' € − Kosten '+nkFmtBetrag(Math.abs(sumNeg))+' € = <b>'+nkFmtBetrag(netto)+' €</b> (Saldo der Datei) '+(nOffen?'<span class="csv-orange">⚠ '+nOffen+' Umsätze bitte noch zuordnen, falls relevant</span>':'<span class="csv-ok">✓ alle zugeordnet</span>')+'<br><span class="csv-hinweis">Es wird nichts gespeichert, bis du auf „Importieren" klickst. Prüfe die Zuordnung und lade bei Bedarf das Prüfprotokoll (.xlsx).</span></div>' : '';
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
    statPill(nIgnor, 'nicht abgerechnet')+(nPrivat?statPill(nPrivat, 'privat'):'')+(nAussch?statPill(nAussch+' ('+nkFmtBetrag(sAussch)+' €)', 'Ausschüttung'):'')+
    statPill(nBeleg+' von '+nBrauch, 'mit Beleg'+(nPruefen?(' · '+nPruefen+' prüfen'):''))+
    (nBekannt?statPill(nBekannt, 'schon übernommen'):'')+
    '<span class="csv-stat'+(nOffen?' csv-offen':'')+'"><b>'+nOffen+'</b> nicht zugeordnet</span>'+
    '</div>' : '';
  const wrap0=box.querySelector('.csv-tablewrap'); const scroll0=wrap0?wrap0.scrollTop:0; /* Scroll-Position über das Re-Rendern erhalten */
  const kontoP=kontoPruefung(), importJahr=objektJahr(snapshot());
  box.innerHTML='<h2>Kontoumsätze importieren – Zuordnung'+(ui.csvImport.quelle&&ui.csvImport.quelle.gesamt>1?' ('+ui.csvImport.quelle.nr+' von '+ui.csvImport.quelle.gesamt+' Auszügen)':'')+'</h2>'+
    '<div class="csv-objekt"><span>Import in:</span> <b>'+esc(kontoP.name)+(importJahr?' · '+esc(importJahr):'')+'</b></div>'+kontoHinweisHtml(kontoP)+
    (ui.csvImport.unlesbar.length?'<div class="csv-konto warnung" role="alert"><b>Nicht lesbar:</b> In Zeile '+ui.csvImport.unlesbar.slice(0,10).join(', ')+(ui.csvImport.unlesbar.length>10?' …':'')+' der Datei fehlt ein gültiges Datum oder ein gültiger Betrag.'+csvBeispiel(ui.csvImport.beispiel)+' Diese Buchungen werden nicht übernommen, bitte trage sie von Hand ein.</div>':'')+
    (ui.csvImport.quelle&&ui.csvImport.quelle.handle?'<div class="csv-note">Nach dem Import verschiebt NeKoFix die Datei in den Objektordner unter „Kontoauszüge“. Der Browser fragt dafür eventuell nach der Erlaubnis.</div>':'')+
    csvMeta+zielAnleitungHtml()+
    (bs.length? csvSumme+csvKontrolle+filterZeile+
      '<div class="csv-tablewrap"><table class="csv-table"><thead><tr><th>Datum</th><th>Name</th><th>Verwendungszweck</th><th>Betrag</th><th>Beleg</th><th>Art</th><th>Ziel</th></tr></thead><tbody>'+rows+'</tbody></table></div>'
              : '<div class="csv-err">Keine Buchungen gefunden (Kopfzeile erkannt, aber keine Datenzeilen).</div>')+
    /* Ralf-Feedback 2026-07-30: Hinweistext über die volle Breite, Buttons in eigener Zeile darunter
       statt in einer gemeinsamen, dadurch zu schmal umbrechenden Zeile. */
    '<div class="csv-foot"><span class="csv-note">Zuordnungen werden als Regel am Objekt gemerkt (IBAN, Name oder Buchungstext) und beim nächsten Import automatisch vorgeschlagen. „Importieren" übernimmt: Kosten je Kostenart summiert (neue werden angelegt – Name/Rubrik später im Reiter „Kosten"), Zahlungseingänge als „erhalten" je Mieter/Monat. Zugeordnete Ausgaben erscheinen außerdem in der Liste unter „Steuer &amp; Belege“, auch „Nicht abrechnen“; „Privat“ und „Ausschüttung“ werden nicht gespeichert, nur der Empfänger als Regel. Eine Zuordnung gilt für alle Buchungen desselben Empfängers, außer du setzt den Haken „nur diese Buchung“. Bereits übernommene Buchungen werden beim erneuten Import übersprungen; fehlt eine früher übernommene Kostenart, fragt NeKoFix vor dem erneuten Anlegen nach.</span>'+
    '<div class="csv-foot-actions">'+
    (bs.length? '<label class="csv-autoprot"><input type="checkbox"'+(ui.csvAutoProtokoll?' checked':'')+' onchange="setCsvAutoProtokoll(this.checked)"> Prüfprotokoll nach Import öffnen</label>':'')+
    '<button class="csv-close csv-cancel" onclick="closeUmsatzReview()">Schließen</button>'+
    (bs.length? '<button class="csv-close csv-cancel" onclick="exportUmsatzProtokoll()" title="Exakte Original-Tabelle + Spalte „erfasst" + Kontrollsummen als Excel (selbstprüfend)">Prüfprotokoll (.xlsx)</button>':'')+
    '<button class="csv-close" onclick="uebernehmeUmsaetze()">Importieren</button></div></div>';
  if(anleitungOffen) box.querySelector('[data-ziel-anleitung]').open=true;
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
  const regeln=csvRegeln();
  const header=ui.csvImport.header||[]; const nCols=header.length;
  const bIdx=(ui.csvImport.betragIdx==null?-1:ui.csvImport.betragIdx);
  const erfasstVon=b=>{ if(b.unlesbar) return false; const z=nkMatchRegel(b,regeln); return !!(z&&(z.art==='mieter'||z.art==='kosten'||z.art==='ausgabe')); };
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
