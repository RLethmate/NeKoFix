/* view-steuer.js (US-160) – Reiter „Steuer & Belege": alle Ausgaben des Objekts mit ihren Belegen in EINER Liste,
   über alle Jahrgänge hinweg, gefiltert nach Steuerjahr oder Abrechnungsjahr. Gerechnet wird in calc.js
   (nkAusgabenListe, nkAusgabenAuswahl). Gespeichert bleibt alles in seinem Jahrgang: Buchungen in
   objekt.umsaetze, Sonstige Ausgaben in ausgaben. Zeilenschlüssel: "<art>:<Index in objekte>:<ID>". */
function _steuerJahrgaenge(){ return nkJahrgaengeDesObjekts(objekte.length ? objekte.map((d,i)=>i===aktivIdx?snapshot():d) : [snapshot()], objekte.length?aktivIdx:0); }
function _abrStart(){ return +String(state.objekt.von||'').slice(5,7)||1; }
function steuerListe(){ return nkAusgabenListe(_steuerJahrgaenge(), { steuerEnde:state.objekt.steuerEnde, abrStart:_abrStart() }); }
function steuerZeile(key){ return steuerListe().zeilen.find(z=>z.key===key); }
/* Daten eines Jahrgangs ändern: der aktive über den Store-Weg (Rückgängig), andere wie beim Beleg-Eingang. */
function steuerAendern(j, fn){ if(j===aktivIdx){ fn(state); commit(); } else { _jahrgangAendern(j, fn); saveState(); } }
function _steuerPos(j, art, id){ const d=j===aktivIdx?state:objekte[j]; return ((art==='kosten'?d.kosten:d.ausgaben)||[]).find(p=>p.id===id); }
function _posIdx(art, id){ return (art==='kosten'?state.kosten:state.ausgaben).findIndex(p=>p.id===id); }

/* ---------- Auswahl ---------- */
function _steuerWahl(l){
  const art=ui.steuerArt||'steuer', start=art==='abr'?l.aStart:l.sStart, akt=nkJahrVon(state.objekt.von, start);
  const jahre=art==='alles'?[]:[...new Set(l.zeilen.map(z=>z[art]).concat(l.erstattungen.map(e=>e[art]), akt).filter(Boolean))].sort((a,b)=>b-a);
  return { art:art, start:start, jahre:jahre, jahr:jahre.includes(ui.steuerJahr)?ui.steuerJahr:(jahre.includes(akt)?akt:jahre[0]), nurOffen:!!ui.steuerNurOffen };
}
function setSteuerArt(v){ ui.steuerArt=v; renderJahresliste(); }
function setSteuerJahr(v){ ui.steuerJahr=+v; renderJahresliste(); }
function setSteuerSicht(v){ ui.steuerSicht=v; renderJahresliste(); }
function setSteuerNurOffen(v){ ui.steuerNurOffen=!!v; renderJahresliste(); }
function setSteuerFolge(v){ ui.steuerOhneFolge=!v; renderJahresliste(); }
function setSteuerEnde(v){ ui.steuerZeitraumAuf=true; _steuerJahrgaenge().forEach(g=>steuerAendern(g.j, d=>{ if(+v===12) delete d.objekt.steuerEnde; else d.objekt.steuerEnde=+v; })); renderJahresliste(); }
function toggleSteuerGruppe(k){ const s=ui.steuerAuf||(ui.steuerAuf=new Set()); if(s.has(k)) s.delete(k); else s.add(k); renderJahresliste(); }
const STEUER_BEREICHE=[['kosten','Kosten der Abrechnung'],['ausgabe','Sonstige Ausgaben'],['','Noch nicht zugeordnet']];
function _gruppe(z){ return z.bereich ? (z.bez||'(ohne Bezeichnung)') : (z.name||'(ohne Name)'); }

/* ---------- Anzeige ---------- */
function renderAusgaben(){
  const dl=document.getElementById('dienstleister_liste');
  if(dl) dl.innerHTML=[...new Set(state.kosten.concat(state.ausgaben||[]).map(k=>k.dienstleister).filter(Boolean))].map(d=>'<option value="'+esc(d)+'">').join('');
  renderJahresliste();
}
function _differenzText(a){ return 'Differenz '+eur(Math.abs(a.differenz))+' ('+(a.belege>1?a.belege+' Belege':'Beleg')+' '+eur(a.summeBelege)+', '+(a.buchungen>1?a.buchungen+' Buchungen':'Buchung')+' '+eur(a.summeBuchungen)+')'; }
function _zeileDifferenzHtml(z){
  const a=z.abgleich;
  if(z.art!=='umsatz'){ const p=_steuerPos(z.j,z.art,z.id), i=z.j===aktivIdx?_posIdx(z.art,z.id):-1; return i>=0?posDifferenzHtml(z.art,i,p):(z.differenzOffen?'<div class="st-diff">Beleg und erfasster Betrag weichen ab</div>':''); }
  if(z.ohneBeleg) return '';
  const pos=z.pos&&z.pos.art==='ausgabe'&&z.pos.j===aktivIdx?_posIdx('ausgabe',z.pos.id):-1, posHtml=pos>=0&&!(a&&a.differenz)?'<div id="adiff-'+pos+'">'+posDifferenzHtml('ausgabe',pos,state.ausgaben[pos])+'</div>':'';
  if(!a) return posHtml;
  if(a.differenz===null) return '<div class="muted">Belegbetrag unbekannt, Summe nicht geprüft</div>';
  if(!a.differenz) return posHtml;
  return z.differenzOffen ? '<div class="st-diff">'+esc(_differenzText(a))+' <button type="button" class="linklike" title="Abweichung bestätigen, zum Beispiel bei Skonto" onclick="steuerAktion(\''+z.key+'\',\'differenz\')">passt so</button></div>'
    : '<div class="st-diff muted">'+esc(_differenzText(a))+', bestätigt</div>';
}
function _zeileBelegHtml(z){
  const auf=z.belege.map((b,i)=>'<button type="button" class="linklike" title="'+esc(b.dateiname)+'" onclick="steuerBelegOeffnen(\''+z.key+'\','+i+')">'+(z.belege.length>1?(i+1):'öffnen')+'</button>').join(' ');
  if(z.status==='ohne') return '<span class="muted">kein Beleg nötig</span>';
  if(z.unsicher) return '<span class="st-offen" title="Betrag und Datum passen, der Name nicht">prüfen</span> '+auf+' <button type="button" class="linklike" onclick="steuerAktion(\''+z.key+'\',\'passt\')">passt</button>';
  if(z.belege.length) return (z.status==='pruefen'?'<span class="st-offen">Beleg</span> ':'<span class="st-ok">✓ Beleg</span> ')+auf;
  if(z.ohneDatei) return '<span class="st-ok">✓ vorhanden</span> <span class="muted">(ohne Datei)</span>';
  const v=z.vorschlag;
  return (v?'<div class="st-diff">Beleg über '+eur(+v.betrag)+' vorhanden, Differenz '+eur(Math.abs(+v.betrag-z.betrag))+' <button type="button" class="linklike" title="'+esc(v.dateiname)+'" onclick="steuerVorschlagOeffnen(\''+z.key+'\')">öffnen</button> <button type="button" class="linklike" onclick="steuerAktion(\''+z.key+'\',\'beleg:'+jsArg(v.key)+'\')">zuordnen</button></div>':'')+
    (z.kommt?'<span class="muted">kommt noch</span> ':'')+'<span class="beleg-drop" role="button" tabindex="0" title="Datei hierher ziehen oder klicken" ondragover="event.preventDefault();this.classList.add(\'drag-over\')" ondragleave="this.classList.remove(\'drag-over\')" ondrop="steuerBelegDrop(\''+z.key+'\',event)" onclick="steuerBelegWaehlen(\''+z.key+'\')" onkeydown="if(event.key===\'Enter\')steuerBelegWaehlen(\''+z.key+'\')">Beleg ablegen</span>';
}
function _zeileMenue(z, l){
  const o=(v,t)=>'<option value="'+esc(v)+'">'+esc(t)+'</option>', sj=n=>nkJahrName(n,l.sStart), aj=n=>nkJahrName(n,l.aStart);
  let h=o('','Mehr …')+(z.status!=='ohne'?o('ablegen',z.belege.length?'Weiteren Beleg ablegen …':'Beleg ablegen …'):'');
  if(z.pos) h+=z.pos.art==='kosten' ? o('oeffnen','Zu den Kosten') : o('oeffnen','Ausgabe bearbeiten');
  if(z.art==='umsatz') h+=(z.manuell?o('loesen','Belegzuordnung lösen'):'')+o('ohne',z.ohneBeleg?'Beleg doch nötig':'Kein Beleg nötig');
  else if(!z.belege.length) h+=o('papier',z.ohneDatei?'Beleg fehlt doch':'Beleg liegt ohne Datei vor');
  if(z.extraGezahlt) h+=o('extra','Doch nicht mitzählen');
  if(z.datum && z.art!=='kosten') h+='<optgroup label="Steuerjahr">'+[z.steuer-1,z.steuer+1].map(n=>o('steuer:'+n,'zu '+sj(n)+' zählen')).join('')+'</optgroup>';
  if(z.art==='umsatz'){
    h+='<optgroup label="Abrechnungsjahr (Leistung)">'+[z.abr-1,z.abr+1].map(n=>o('abr:'+n,'zu '+aj(n)+' zählen')).join('')+(z.abrGeaendert?o('abr:','nach Zahlungsdatum'):'')+'</optgroup>'+o('ausschuettung','Ausschüttung – aus der Liste entfernen')+o('privat','Privat – aus der Liste entfernen');
    const frei=l.belege.filter(b=>!z.belege.some(x=>x.key===b.key));
    if(frei.length) h+='<optgroup label="Vorhandenen Beleg zuordnen">'+frei.map(b=>o('beleg:'+b.key,b.dateiname)).join('')+'</optgroup>';
  }
  return '<select class="st-mehr" aria-label="Weitere Aktionen" data-key="'+z.key+'" onchange="const v=this.value;this.value=\'\';steuerAktion(\''+z.key+'\',v)">'+h+'</select>';
}
function _zeileHtml(z, l, w, wo){ /* wo: 'gruppe' | 'datum' | 'folge' */
  const jahrText=[], nameS=nkJahrName(z.steuer,l.sStart), nameA=nkJahrName(z.abr,l.aStart);
  if(z.steuer && (w.art!=='steuer'||wo==='folge') && (w.art==='alles'||nameS!==nameA||z.versatz)) jahrText.push('Steuer '+nameS);
  if(z.abr && (w.art!=='abr'||z.abrGeaendert) && (nameA!==nkJahrName(z.steuer,l.sStart)||w.art==='alles')) jahrText.push('Abrechnung '+nameA);
  const offen=z.pos&&z.pos.art==='ausgabe'&&z.pos.j===aktivIdx&&ui.expandedAusgaben.has(z.pos.id);
  const titel=wo==='gruppe'?'':'<b>'+esc(z.bereich?_gruppe(z):'Nicht zugeordnet')+'</b><br>', name=[z.name,z.zweck].filter(Boolean).map(esc).join('<br><span class="muted">')+(z.name&&z.zweck?'</span>':'');
  return '<div class="st-zeile'+(wo==='gruppe'?' in-gruppe':'')+'" data-key="'+z.key+'"><span>'+(z.datum?fmtDatum(z.datum):'<span class="muted">ohne Datum</span>')+'</span>'+
    '<span class="st-text">'+titel+(name||(wo==='gruppe'?esc(_gruppe(z)):''))+(z.art!=='umsatz'?' <span class="herkunft-badge" title="Keine Buchung im Kontoauszug, zum Beispiel bar oder über ein anderes Konto bezahlt">ohne Kontobuchung</span>':'')+'</span>'+
    '<span class="st-betrag">'+eur(z.betrag)+'</span><span class="muted">'+jahrText.join('<br>')+'</span>'+
    '<span class="st-beleg">'+_zeileBelegHtml(z)+(z.ungezaehlt?'<br><button type="button" class="linklike" onclick="steuerAktion(\''+z.key+'\',\'extra\')">mitzählen</button>':'')+(wo==='folge'?(z.art!=='kosten'?'<br><button type="button" class="linklike" onclick="steuerAktion(\''+z.key+'\',\'steuer:'+w.jahr+'\')">zu '+esc(nkJahrName(w.jahr,l.sStart))+' zählen</button>':''):(z.versatz&&w.art==='steuer'?'<br><button type="button" class="linklike" title="Gezahlt am '+fmtDatum(z.datum)+'" onclick="steuerAktion(\''+z.key+'\',\'steuer:'+(z.steuer-z.versatz)+'\')">wieder zu '+esc(nkJahrName(z.steuer-z.versatz,l.sStart))+'</button>':''))+'</span>'+
    '<span>'+_zeileMenue(z,l)+'</span><div class="st-hinweis">'+_zeileDifferenzHtml(z)+'</div>'+(offen?ausgabeFormHtml(_posIdx('ausgabe',z.pos.id)):'')+'</div>';
}
function _summenHtml(s){
  const t=['<span class="st-ok">'+eur(s.beleg)+' belegt</span>'];
  if(s.pruefen) t.push('<span class="st-offen">'+eur(s.pruefen)+' prüfen</span>'); if(s.fehlt) t.push('<span class="st-offen">'+eur(s.fehlt)+' ohne Beleg</span>'); if(s.ohne) t.push('<span class="muted">'+eur(s.ohne)+' kein Beleg nötig</span>');
  return t.join(' · ');
}
function _steuerKopfHtml(l, w, a){
  const seg=(f,akt,liste)=>'<span class="st-seg" role="group">'+liste.map(([v,t])=>'<button type="button" aria-pressed="'+(akt===v)+'" onclick="'+f+'(\''+v+'\')">'+t+'</button>').join('')+'</span>';
  const s=a.summen, teil=(v,c)=>v>0?'<i style="flex:'+v+';background:'+c+'"></i>':'', heuteIso=heute();
  const wann=w.art==='alles'?'in allen Jahren':(w.art==='steuer'?'im Steuerjahr ':'im Abrechnungsjahr ')+nkJahrName(w.jahr,w.start);
  const ende=+state.objekt.steuerEnde||12, monat=m=>{ const t=new Date(Date.UTC(2025,m,0)).getUTCDate(); return t+'.'+String(m).padStart(2,'0')+'.'; };
  const folgeName=a.zeitraum?new Date(a.zeitraum.folgeVon).toLocaleDateString('de-DE',{month:'long',year:'numeric',timeZone:'UTC'}):'';
  return '<div class="st-leiste">'+seg('setSteuerArt',w.art,[['steuer','Steuerjahr'],['abr','Abrechnungsjahr'],['alles','Alle Jahre']])+
    '<details class="st-zeitraum"'+(ui.steuerZeitraumAuf?' open':'')+' ontoggle="ui.steuerZeitraumAuf=this.open"><summary>Zeiträume einstellen</summary><p><label>Steuerjahr endet am <select id="steuer_ende" onchange="setSteuerEnde(this.value)">'+
      [12,1,2,3,4,5,6,7,8,9,10,11].map(m=>'<option value="'+m+'"'+(m===ende?' selected':'')+'>'+monat(m)+(m===12?' (Kalenderjahr)':'')+'</option>').join('')+'</select></label></p>'+
      '<p>Abrechnungsjahr beginnt am 01.'+String(l.aStart).padStart(2,'0')+'. (aus dem Abrechnungszeitraum) <button type="button" class="linklike" onclick="go(0)">Zeitraum ansehen</button></p>'+
      '<p class="hint">Privat ist das Steuerjahr das Kalenderjahr. Ein abweichendes Wirtschaftsjahr kommt vor allem bei im Handelsregister eingetragenen Firmen vor; im Zweifel weiß es dein Steuerberater.</p></details></div>'+
    (w.art==='alles'?'':'<div class="st-jahre">'+w.jahre.map(j=>{ const z=nkJahrZeitraum(j,w.start), n=l.zeilen.filter(x=>x[w.art]===j&&!x.ungezaehlt&&(x.status==='fehlt'||x.status==='pruefen')).length, da=l.zeilen.some(x=>x[w.art]===j);
      return '<button type="button" class="st-jahr" aria-pressed="'+(j===w.jahr)+'" onclick="setSteuerJahr('+j+')"><b>'+nkJahrName(j,w.start)+(z.von<=heuteIso&&z.bis>=heuteIso?' (läuft)':'')+'</b><span>'+fmtDatum(z.von)+' – '+fmtDatum(z.bis)+'<br>'+(n?n+' offen':da?'alles belegt':'keine Ausgaben')+'</span></button>'; }).join('')+'</div>')+
    '<div class="st-summe"><b>'+eur(s.gesamt)+'</b> Ausgaben '+esc(wann)+'<div class="st-balken" aria-hidden="true">'+teil(s.beleg,'#2f9e55')+teil(s.pruefen,'#f2b705')+teil(s.fehlt,'#c9762b')+teil(s.ohne,'#a9b4be')+'</div>'+_summenHtml(s)+'</div>'+
    '<div class="st-leiste">'+seg('setSteuerSicht',ui.steuerSicht||'art',[['art','nach Kostenart'],['datum','nach Datum']])+
    '<label><input type="checkbox"'+(w.nurOffen?' checked':'')+' onchange="setSteuerNurOffen(this.checked)"> nur offene</label>'+
    (w.art==='steuer'?'<label><input type="checkbox"'+(ui.steuerOhneFolge?'':' checked')+' onchange="setSteuerFolge(this.checked)"> Folgemonat mitzeigen ('+esc(folgeName)+')</label>':'')+
    '<button type="button" class="linklike" onclick="exportJahresliste()">Als Excel</button><button type="button" class="linklike" id="steuer_zip" title="Alle Belege dieser Auswahl mit einer Übersicht als PDF und Excel" onclick="exportSteuerZip()">Für Steuerberater (.zip)</button><button type="button" class="linklike" onclick="addAusgabeRow()">+ Ausgabe hinzufügen</button></div>';
}
function _steuerGruppenHtml(l, w, a){
  const auf=ui.steuerAuf||new Set(), summe=(e,s)=>e.filter(z=>z.status===s).reduce((t,z)=>t+z.betrag,0); let h='';
  STEUER_BEREICHE.forEach(([b,titel])=>{
    const teil=a.zeilen.filter(z=>z.bereich===b); if(!teil.length) return; h+='<h3 class="st-bereich">'+titel+'</h3>';
    [...new Set(teil.map(_gruppe))].sort((x,y)=>x.localeCompare(y,'de')).forEach(n=>{
      const e=teil.filter(z=>_gruppe(z)===n), k=b+'|'+n, offen=auf.has(k)||e.some(z=>z.pos&&z.pos.art==='ausgabe'&&z.pos.j===aktivIdx&&ui.expandedAusgaben.has(z.pos.id));
      const f=summe(e,'fehlt'), p=summe(e,'pruefen'), konto=e.filter(z=>z.art==='umsatz').length;
      const abw=b==='kosten'?l.kostenAbgleich.filter(x=>e.some(z=>z.art==='umsatz'&&z.pos&&z.pos.j===x.j&&z.pos.id===x.id)):[];
      h+='<div class="st-gruppe"><button type="button" class="st-gzeile" aria-expanded="'+offen+'" onclick="toggleSteuerGruppe(\''+jsArg(k)+'\')"><span aria-hidden="true">'+(offen?'▾':'▸')+'</span><b>'+esc(n)+'</b><span class="st-betrag">'+eur(e.reduce((t,z)=>t+z.betrag,0))+'</span>'+
        '<span class="muted">'+(konto?konto+(konto===1?' Zahlung':' Zahlungen'):'ohne Kontobuchung')+'</span><span>'+([f?'<span class="st-offen">'+eur(f)+' ohne Beleg</span>':'',p?'<span class="st-offen">'+eur(p)+' prüfen</span>':''].filter(Boolean).join('<br>')||(e.every(z=>z.status==='ohne')?'<span class="muted">kein Beleg nötig</span>':'<span class="st-ok">✓ alles belegt</span>'))+(abw.length?'<br><span class="muted">weicht von „Kosten“ ab</span>':'')+'</span></button>'+
        (offen?abw.map(x=>'<div class="st-abw">Im Reiter „Kosten“ stehen für '+esc(x.jahr)+' '+eur(x.erfasst)+', vom Konto gezahlt wurden '+eur(x.gezahlt)+'. Für die Abrechnung gilt der Reiter „Kosten“, hier wird nichts geändert.</div>').join('')+e.map(z=>_zeileHtml(z,l,w,'gruppe')).join(''):'')+'</div>';
    });
  });
  return h;
}
function renderJahresliste(){
  const box=document.getElementById('jahresliste_inhalt'); if(!box || ui.current!==11) return;
  const anl=document.getElementById('ziel_anleitung'); if(anl && !anl.firstChild) anl.innerHTML=zielAnleitungHtml(); /* US-189 */
  /* Fokus im Bearbeiten-Formular über das Neuzeichnen retten (z. B. nach dem Umbenennen der Belegdatei). */
  const ae=document.activeElement, form=ae&&ae.closest&&ae.closest('.ausg-form'), merk=form?{ id:form.id, n:[...form.querySelectorAll('input')].indexOf(ae), v:ae.value, s:ae.type==='text'?ae.selectionStart:null }:null;
  const l=steuerListe(), w=_steuerWahl(l), a=nkAusgabenAuswahl(l,w);
  const kontoFehlt=!l.zeilen.some(z=>z.art==='umsatz');
  let h=_steuerKopfHtml(l,w,a);
  if(kontoFehlt) h+='<p class="hint">Mit dem Kontoauszug erscheint hier jede Abbuchung mit der Angabe, ob ihr Beleg abgelegt ist. Hast du ihn schon früher importiert, lies ihn einmal erneut ein: Bereits übernommene Beträge werden dabei nicht noch einmal gezählt. <button type="button" class="linklike" onclick="document.getElementById(\'csv_import\').click()">Kontoauszug (.csv) importieren</button></p>';
  h+='<div class="st-liste">'+(a.zeilen.length?(ui.steuerSicht==='datum'?a.zeilen.map(z=>_zeileHtml(z,l,w,'datum')).join(''):_steuerGruppenHtml(l,w,a)):'<p class="hint">'+(a.alle?'Alles erledigt: In dieser Auswahl fehlt kein Beleg.':'Keine Ausgaben in dieser Auswahl.')+'</p>')+'</div>';
  if(a.ungezaehlt.length) h+='<div class="st-folge"><h3>Kosten ohne eigene Kontobuchung</h3><p class="hint"><b>Nicht</b> in der Summe oben enthalten, weil sie in einer der Buchungen stecken können, zum Beispiel Heizung und Warmwasser im Gas-Abschlag. Hast du sie zusätzlich bezahlt, etwa bar oder über ein anderes Konto, zähle sie mit.</p>'+
    a.ungezaehlt.map(z=>_zeileHtml(z,l,w,'datum')).join('')+'</div>';
  if(w.art==='steuer' && !ui.steuerOhneFolge){
    h+='<div class="st-folge"><h3>Folgemonat: '+esc(new Date(a.zeitraum.folgeVon).toLocaleDateString('de-DE',{month:'long',year:'numeric',timeZone:'UTC'}))+'</h3><p class="hint">Zur Prüfung durch den Steuerberater, <b>nicht</b> in der Summe oben enthalten. Regelmäßige Zahlungen kurz nach dem Jahreswechsel können noch zum alten Jahr gehören.</p>'+
      (a.folge.length?a.folge.map(z=>_zeileHtml(z,l,w,'folge')).join('')+'<p class="st-fsumme">Summe Folgemonat <b>'+eur(a.folgeSumme)+'</b></p>':'<p class="hint">'+(a.zeitraum.folgeVon>heute()?'Liegt noch in der Zukunft.':w.nurOffen?'Keine offenen Zahlungen.':'Keine Zahlungen erfasst.')+'</p>')+'</div>';
  }
  if(a.lose.length) h+='<details class="st-ohne"><summary>Belege ohne passende Buchung ('+a.lose.length+')</summary><p class="hint">Sie liegen bei Kosten, die auch vom Konto bezahlt wurden, und zählen oben nicht mit. Gehört ein Beleg zu einer Buchung, ordne ihn dort über „Mehr …“ zu.</p>'+
    a.lose.map(b=>'<div class="st-ohne-zeile"><span>'+esc(b.dateiname)+' <span class="muted">'+esc(b.bez)+'</span></span><span>'+(b.betrag!==''?eur(+b.betrag||0):'ohne Betrag')+'</span></div>').join('')+'</details>';
  if(a.erstattungen.length) h+='<details class="st-ohne"><summary>Erstattungen ('+a.erstattungen.length+') · '+eur(a.erstattungen.reduce((s,e)=>s+e.betrag,0))+'</summary><p class="hint">In den Summen oben und bei den Kosten nicht abgezogen.</p>'+
    a.erstattungen.map(e=>'<div class="st-ohne-zeile"><span>'+fmtDatum(e.datum)+' '+esc(e.name||'(ohne Name)')+' <span class="muted">'+esc(e.zweck)+'</span></span><span>'+eur(e.betrag)+'</span></div>').join('')+'</details>';
  box.innerHTML=h;
  const neu=merk&&document.getElementById(merk.id), el=neu&&neu.querySelectorAll('input')[merk.n];
  if(el){ el.focus(); if(merk.s!==null){ el.value=merk.v; el.setSelectionRange(merk.s,merk.s); } }
}

/* ---------- Aktionen je Zeile ---------- */
async function steuerAktion(key, val){
  const z=steuerZeile(key); if(!z || !val) return;
  const u=fn=>steuerAendern(z.j, d=>{ const x=(d.objekt.umsaetze||[]).find(x=>x.id===z.id); if(x) fn(x); });
  if(val==='ablegen'){ steuerBelegWaehlen(key); return; }
  if(val==='oeffnen'){ await steuerPosOeffnen(z.pos); return; }
  if(val==='privat'||val==='ausschuettung'){ umsatzPrivat(z, val); renderSteuerBelege(); return; }
  if(val==='passt') _verknuepfen(z, z.belege[0].key);
  else if(val==='differenz') u(x=>{ x.differenzOk=z.abgleich.differenz; });
  else if(val==='loesen') u(x=>{ delete x.belege; delete x.differenzOk; });
  else if(val==='ohne') u(x=>{ if(x.ohneBeleg) delete x.ohneBeleg; else x.ohneBeleg=true; });
  else if(val==='extra') steuerAendern(z.j, d=>{ const p=(d.kosten||[]).find(x=>x.id===z.id); if(p){ if(p.extraGezahlt) delete p.extraGezahlt; else p.extraGezahlt=true; } });
  else if(val==='papier') steuerAendern(z.j, d=>{ const p=((z.art==='kosten'?d.kosten:d.ausgaben)||[]).find(x=>x.id===z.id); if(p) p.verfuegbar=z.ohneDatei?'fehlt':'vorhanden'; });
  else if(val.indexOf('beleg:')===0){ const b=val.slice(6); u(x=>{ delete x.ohneBeleg; delete x.differenzOk; x.belege=[b]; }); renderSteuerBelege(); await umsatzGleicheAnbieten(key, b); }
  else if(val.indexOf('steuer:')===0) _steuerjahrSetzen(z, +val.slice(7));
  else if(val.indexOf('abr:')===0){
    const n=val.slice(4), a=_abrStart(), normal=nkJahrVon(z.datum,a), zr=n&&nkJahrZeitraum(n,a);
    u(x=>{ if(!n || +n===normal) delete x.leistung; else x.leistung=+n<normal?zr.bis:zr.von; });
  }
  renderSteuerBelege();
}
function _verknuepfen(z, beleg){ steuerAendern(z.j, d=>{ const x=(d.objekt.umsaetze||[]).find(x=>x.id===z.id); if(!x) return; delete x.ohneBeleg; if(!x.belege) x.belege=[]; if(!x.belege.includes(beleg)) x.belege.push(beleg); }); }
/* Gespeichert wird wie bisher das Jahr relativ zum Kalenderjahr der Zahlung; so bleibt es richtig, wenn sich das
   Ende des Steuerjahrs ändert. Eine Sonstige Ausgabe hat ihr eigenes Zurechnungsjahr, es wird mitgeführt. */
function _steuerjahrSetzen(z, ziel){
  const jahr=String(+z.datum.slice(0,4)+z.versatz+(ziel-z.steuer)), pos=z.pos&&z.pos.art==='ausgabe'?z.pos:null;
  if(z.art==='umsatz') steuerAendern(z.j, d=>{ const x=(d.objekt.umsaetze||[]).find(x=>x.id===z.id); if(x) x.jahr=jahr; });
  if(!pos) return;
  if(pos.j===aktivIdx){ const i=_posIdx('ausgabe',pos.id); store.setAusgabeFeld(i,'zurechnungsjahr',jahr); store.bestaetigePosWert('ausgabe',i,'zurechnungsjahr'); belegNamenAktualisierenDebounced('ausgabe',i); }
  else steuerAendern(pos.j, d=>{ const p=(d.ausgaben||[]).find(x=>x.id===pos.id); if(p) p.zurechnungsjahr=jahr; });
}
/* „Privat" und „Ausschüttung“ (US-197) gelten wie jede Zuordnung für den Zahlungsempfänger: Regel merken und seine Buchungen in allen Jahrgängen entfernen. */
function umsatzPrivat(z, art){
  const wort=art==='ausschuettung'?'Ausschüttung':'privat';
  const l=steuerListe(), u={ name:z.name, iban:'', zweck:z.zweck, betrag:-z.betrag, datum:z.datum };
  const roh=((z.j===aktivIdx?state:objekte[z.j]).objekt.umsaetze||[]).find(x=>x.id===z.id); if(roh) Object.assign(u, roh);
  const regel=nkRegelUpsert([], u, {art}), trifft=x=>nkZielPrivat(nkMatchRegel(x, regel));
  const jg=_steuerJahrgaenge(), weg=l.zeilen.filter(x=>x.art==='umsatz' && trifft((jg.find(g=>g.j===x.j).d.objekt.umsaetze||[]).find(y=>y.id===x.id)||{}));
  const inKosten=[...new Set(weg.filter(x=>x.pos).map(x=>x.bez))];
  if(!confirm((weg.length===1?'Diese Buchung':'Alle '+weg.length+' Buchungen')+' von „'+(z.name||'ohne Name')+'“ als '+wort+' entfernen?\n\nKünftige Kontoauszüge behandeln diesen Empfänger ebenfalls als '+wort+'. Beim Import kannst du das wieder ändern.'+
    (inKosten.length?'\n\nAchtung: Der bereits übernommene Betrag bei „'+inKosten.join('“, „')+'“ bleibt stehen. Bitte dort anpassen.':''))) return;
  jg.forEach(g=>steuerAendern(g.j, d=>{ const o=d.objekt, fps=new Set((o.umsaetze||[]).filter(trifft).map(nkUmsatzFingerprint));
    o.importRegeln=nkRegelUpsert((o.importRegeln||[]).filter(r=>!(r.typ==='buchung'&&fps.has(r.schluessel))), u, {art}); /* US-189: Ausnahmen je Buchung gelten dann nicht mehr */
    if(o.umsaetze) o.umsaetze=o.umsaetze.filter(x=>!trifft(x)); if(o.erstattungen) o.erstattungen=o.erstattungen.filter(x=>!trifft(x)); }));
}
/* Position hinter einer Zeile bearbeiten; liegt sie in einem anderen Jahrgang, zuerst dorthin wechseln. */
async function steuerPosOeffnen(pos){
  if(!pos) return;
  if(pos.j!==aktivIdx){ const d=objekte[pos.j]; if(!confirm('Diese Position gehört zu „'+objektLabel(d,pos.j)+'“.\n\nDorthin wechseln, um sie zu bearbeiten?')) return; await switchObjekt(pos.j); if(aktivIdx!==pos.j) return; }
  belegZeileAufblinken(pos.art, _posIdx(pos.art,pos.id));
}

/* ---------- Belege ---------- */
function steuerBelegOeffnen(key, n){ const z=steuerZeile(key), b=z&&z.belege[n||0]; if(b) _belegAusListeOeffnen(b); }
function steuerVorschlagOeffnen(key){ const z=steuerZeile(key); if(z&&z.vorschlag) _belegAusListeOeffnen(z.vorschlag); }
function _belegAusListeOeffnen(b){ const id=+String(b.posId).split(':')[1], p=_steuerPos(b.j,b.art,id), x=p&&(p.belege||[])[b.belegIdx]; if(x) belegDateiOeffnen(b.j===aktivIdx?state.objekt:objekte[b.j].objekt, x); }
function steuerBelegWaehlen(key){
  if(ordnerFehlt('Belege können hier nicht abgelegt werden.')) return;
  const inp=document.createElement('input'); inp.type='file'; inp.multiple=true;
  inp.onchange=()=>steuerBelegDateien(key,[...inp.files]); inp.click();
}
function steuerBelegDrop(key, ev){
  ev.preventDefault(); ev.currentTarget.classList.remove('drag-over');
  if(ordnerFehlt('Belege können hier nicht abgelegt werden.')) return;
  steuerBelegDateien(key, [...((ev.dataTransfer&&ev.dataTransfer.files)||[])]);
}
/* Datei(en) an einer Zeile ablegen: schon vorhandene nur verknüpfen, sonst an der Position der Zeile ablegen;
   ist keine bekannt (z. B. nicht abgerechnete Buchung), fragt der Ziel-Dialog. */
async function steuerBelegDateien(key, files){
  let z=steuerZeile(key); if(!z || !files.length) return;
  const neu=[]; let vorhanden='';
  for(const f of files){
    const hash=z.art==='umsatz'?await nkDateiHash(f):null;
    if(hash && _steuerJahrgaenge().some(g=>nkBelegDuplikat(g.d.kosten||[], g.d.ausgaben||[], hash))){ _verknuepfen(z, hash); vorhanden=hash; } else neu.push(f);
  }
  if(vorhanden) await umsatzGleicheAnbieten(key, vorhanden);
  z=steuerZeile(key);
  if(neu.length && z){
    const pos=z.pos&&z.pos.j===z.j?z.pos:null, u=z.art==='umsatz'?((z.j===aktivIdx?state:objekte[z.j]).objekt.umsaetze||[]).find(x=>x.id===z.id):undefined;
    if(!pos){ openBelegZielDialog(neu, u, z.j); return; }
    await belegeAblegen({ j:z.j, files:neu, art:pos.art, posId:pos.id, umsatzId:u?u.id:null });
  }
  renderAll();
}
/* Ein Beleg über einen anderen Betrag (z. B. Jahresbescheid) deckt oft mehrere gleich hohe Abschläge ab. */
async function umsatzGleicheAnbieten(key, beleg){
  await _umsatzGleiche(key, beleg);
  const z=steuerZeile(key); if(z && z.differenzOffen && z.abgleich) zeigeRueckgaengig('„'+(z.name||'Buchung')+'“: '+_differenzText(z.abgleich)+'. Bitte prüfen.', null);
}
async function _umsatzGleiche(key, beleg){
  const l=steuerListe(), z=l.zeilen.find(x=>x.key===key), b=l.belege.find(x=>x.key===beleg); if(!z||!b) return;
  if(Math.abs((+b.betrag||0)-z.betrag)<0.005) return;
  const mehr=l.zeilen.filter(x=>x.key!==key && x.art==='umsatz' && x.steuer===z.steuer && x.status==='fehlt' && x.betrag===z.betrag && nkNormName(x.name)===nkNormName(z.name));
  if(!mehr.length) return;
  const n=mehr.length, alle=await frageJaNein('Beleg für weitere Buchungen?', 'Gilt dieser Beleg auch für '+(n===1?'die weitere offene Buchung':'die '+n+' weiteren offenen Buchungen')+' über '+eur(z.betrag)+' an „'+z.name+'“, zum Beispiel bei einem Jahresbescheid?',
    n===1?'Ja, für beide':'Ja, für alle '+(n+1), 'Nein, nur für diese');
  if(alle){ mehr.forEach(x=>_verknuepfen(x, beleg)); renderSteuerBelege(); }
}
/* US-157: Hinweis an der Position, wenn Belege und Betrag nicht übereinstimmen. */
function posDifferenzHtml(art, idx, pos){
  const d=nkPositionDifferenz(pos); if(!d || !d.differenz) return '';
  const text='Differenz '+eur(Math.abs(d.differenz))+' ('+(d.belege>1?d.belege+' Belege':'Beleg')+' '+eur(d.summeBelege)+', erfasst '+eur(d.betrag)+')';
  return pos.differenzOk===d.differenz ? '<div class="st-diff muted">'+esc(text)+', bestätigt</div>'
    : '<div class="st-diff">'+esc(text)+' <button type="button" class="linklike" title="Abweichung bestätigen, zum Beispiel bei Skonto" onclick="posDifferenzOk(\''+jsArg(art)+'\','+idx+')">passt so</button>'+
      (d.belege===1?' <button type="button" class="linklike" title="Der Betrag des Belegs wurde falsch gelesen: auf den erfassten Betrag ändern" onclick="belegBetragKorrigieren(\''+jsArg(art)+'\','+idx+')">Belegbetrag korrigieren</button>':'')+'</div>';
}
function belegBetragKorrigieren(art, idx){
  const pos=(art==='kosten'?state.kosten:state.ausgaben)[idx]; if(!pos) return;
  store.setBelegBetrag(art, idx, 0, +pos.betrag||0); belegNamenAktualisierenDebounced(art, idx); renderSteuerBelege();
}
function posDifferenzOk(art, idx){
  const pos=(art==='kosten'?state.kosten:state.ausgaben)[idx], d=nkPositionDifferenz(pos); if(!d) return;
  if(art==='kosten') store.setKostenFeld(idx,'differenzOk',d.differenz); else store.setAusgabeFeld(idx,'differenzOk',d.differenz);
  renderSteuerBelege();
}

/* ---------- Sonstige Ausgabe bearbeiten (Formular in der aufgeklappten Zeile) ---------- */
function ausgabeFormHtml(idx){
  const a=state.ausgaben[idx]; if(!a) return '';
  const vorschlag=nkAusgabeJahrVorschlag(a.datum, objektJahr(snapshot())), abweichend=!!(vorschlag && String(a.zurechnungsjahr||'')!==vorschlag), vf=a.verfuegbar||'fehlt';
  const feld=(t,h)=>'<label><span>'+t+'</span>'+h+'</label>';
  return '<div class="ausg-form" id="arow-'+idx+'">'+
    feld('Bezeichnung','<input value="'+esc(a.bez)+'" placeholder="z. B. Wärmepumpe" oninput="updAusgabeFeld('+idx+',\'bez\',this.value)">')+
    feld('Betrag',posFeldHtml('ausgabe',idx,a,'betrag','<input class="short" type="text" inputmode="decimal" data-feld="betrag" value="'+nkFmtBetrag(a.betrag)+' €" oninput="updAusgabeBetrag('+idx+',this.value)" onblur="this.value=nkFmtBetrag(nkParseBetrag(this.value))+\' €\';ausgabeDifferenzZeigen('+idx+')">'))+
    feld('Dienstleister',posFeldHtml('ausgabe',idx,a,'dienstleister','<input value="'+esc(a.dienstleister||'')+'" list="dienstleister_liste" oninput="updAusgabeFeld('+idx+',\'dienstleister\',this.value)">'))+
    feld('Belegdatum',posFeldHtml('ausgabe',idx,a,'datum','<input type="date" value="'+esc(a.datum||'')+'" onchange="updAusgabeDatum('+idx+',this.value)">'))+
    feld('Steuerjahr',posFeldHtml('ausgabe',idx,a,'zurechnungsjahr','<input class="short" type="text" inputmode="numeric" title="Bei Rechnungen nahe dem Jahreswechsel gegebenenfalls mit dem Steuerberater abstimmen" value="'+esc(a.zurechnungsjahr||'')+'" onchange="updAusgabeJahr('+idx+',this.value)">')+
      (abweichend?' <button type="button" class="reset-btn" title="Auf Jahr aus dem Belegdatum ('+esc(vorschlag)+') zurücksetzen" onclick="resetAusgabeJahr('+idx+')">↺</button>':''))+
    '<div class="ausg-beleg">'+cddHtml('ausgabe','verfuegbar',idx,vf,VERFUEGBAR,VERFUEGBAR_FARBE)+belegSpalteHtml('ausgabe',idx,a)+'</div><div id="adiff-form-'+idx+'">'+posDifferenzHtml('ausgabe',idx,a)+'</div>'+
    '<div class="ausg-aktionen">'+(Object.keys(a.vorschlag||{}).length>1?'<button type="button" class="linklike" title="Alle mit blauer Ecke markierten Werte übernehmen" onclick="ausgabeAlleBestaetigen('+idx+')">Werte stimmen</button>':'')+
      '<button type="button" class="linklike" onclick="deleteAusgabeRow('+idx+')">Ausgabe löschen</button><button type="button" class="btn-ghost" onclick="ausgabeFertig('+a.id+')">Fertig</button></div></div>';
}
function ausgabeFertig(id){ ui.expandedAusgaben.delete(id); renderAusgaben(); }
/* Auswahl so stellen, dass die Ausgabe sichtbar ist, und ihr Formular öffnen. */
function ausgabeOeffnen(id){
  ui.expandedAusgaben.add(id); ui.steuerNurOffen=false;
  const z=steuerListe().zeilen.find(x=>x.pos&&x.pos.art==='ausgabe'&&x.pos.j===aktivIdx&&x.pos.id===id);
  if(z && ui.steuerArt!=='alles') ui.steuerJahr=z[ui.steuerArt||'steuer'];
  if(ui.current!==11) go(11); else renderAusgaben();
}
function addAusgabeRow(){
  store.addAusgabe(); ensureIds(); const a=state.ausgaben[state.ausgaben.length-1]; ausgabeOeffnen(a.id);
  const f=document.getElementById('arow-'+(state.ausgaben.length-1)); if(f){ f.scrollIntoView({block:'center'}); f.querySelector('input').focus(); }
}

/* ---------- Excel: genau die gezeigte Auswahl, Folgemonat auf eigenem Blatt ---------- */
async function exportJahresliste(){
  if(!(await ensureXlsxLib())) return;
  const l=steuerListe(), w=_steuerWahl(l);
  window.XLSX.writeFile(_steuerMappe(l, w, nkAusgabenAuswahl(l,w)), 'Ausgaben-'+_steuerDateiname(w)+'.xlsx');
}
function _steuerJahrText(w){ return w.art==='alles'?'alle Jahre':nkJahrName(w.jahr,w.start).replace('/','-'); }
function _steuerDateiname(w){ return (w.art==='steuer'?'Steuerjahr-':w.art==='abr'?'Abrechnungsjahr-':'')+_steuerJahrText(w).replace(' ','-')+'-'+String(state.objekt.name||'Objekt').replace(/[^\p{L}\p{N}_-]+/gu,'-'); }
const STEUER_STATUS={ beleg:'Beleg vorhanden', pruefen:'Beleg prüfen', fehlt:'Beleg fehlt', ohne:'kein Beleg nötig' };
/* belegName: Name einer Belegdatei in der Übersicht (im ZIP kann er abweichen oder die Datei fehlen). */
function _steuerMappe(l, w, a, belegName){
  const XL=window.XLSX, wb=XL.utils.book_new(), dn=belegName||(b=>b.dateiname);
  const T=STEUER_STATUS, B={ kosten:'Kosten der Abrechnung', ausgabe:'Sonstige Ausgabe', '':'nicht zugeordnet' };
  const blatt=(zeilen,name)=>{
    const ws=XL.utils.aoa_to_sheet([['Zahlungsdatum','Empfänger','Verwendungszweck','Betrag (€)','Bereich','Zuordnung','Beleg-Status','Belegdatei','Steuerjahr','Abrechnungsjahr','Quelle','Differenz Beleg − Buchung (€)']].concat(
      zeilen.map(z=>[z.datum?fmtDatum(z.datum):'', z.name, z.zweck, z.betrag, B[z.bereich], z.bez, T[z.status], z.belege.length?z.belege.map(dn).join('; '):(z.ohneDatei?'liegt ohne Datei vor':''), z.steuer?nkJahrName(z.steuer,l.sStart):'', z.abr?nkJahrName(z.abr,l.aStart):'', z.art==='umsatz'?'Konto':'ohne Kontobuchung', z.abgleich&&z.abgleich.differenz?z.abgleich.differenz:'']), [['Summe','','',null]]));
    const n=zeilen.length; ws['D'+(n+2)]={ t:'n', f:n?'SUM(D2:D'+(n+1)+')':'0', v:Math.round(zeilen.reduce((s,z)=>s+z.betrag*100,0))/100 };
    ws['!cols']=[13,32,46,12,22,24,18,48,12,16,20,28].map(x=>({wch:x})); XL.utils.book_append_sheet(wb, ws, name);
  };
  const jahr=_steuerJahrText(w);
  blatt(a.zeilen.slice().reverse(), 'Ausgaben '+jahr);
  if(w.art==='steuer' && !ui.steuerOhneFolge) blatt(a.folge, 'Folgemonat '+a.zeitraum.folgeVon.slice(0,7));
  if(a.ungezaehlt.length) blatt(a.ungezaehlt, 'Ohne eigene Kontobuchung');
  if(a.lose.length){ const w2=XL.utils.aoa_to_sheet([['Belegdatum','Lieferant','Betrag (€)','Zuordnung','Belegdatei']].concat(a.lose.map(b=>[fmtDatum(b.belegdatum), b.lieferant, b.betrag===''?'':+b.betrag, b.bez, dn(b)]))); w2['!cols']=[12,32,12,24,48].map(x=>({wch:x})); XL.utils.book_append_sheet(wb, w2, 'Belege ohne Buchung'); }
  if(a.erstattungen.length){ const w3=XL.utils.aoa_to_sheet([['Buchungsdatum','Von','Verwendungszweck','Betrag (€)','Zuordnung']].concat(a.erstattungen.map(e=>[fmtDatum(e.datum), e.name, e.zweck, e.betrag, e.bez||'Sonstige Ausgabe']))); w3['!cols']=[12,32,46,12,24].map(x=>({wch:x})); XL.utils.book_append_sheet(wb, w3, 'Erstattungen'); }
  return wb;
}

/* ---------- US-132: alles für den Steuerberater in einer ZIP-Datei ----------
   Belege der Auswahl, dazu dieselbe Übersicht als PDF und Excel. Der Filter „nur offene“ gilt hier nicht: Wer Unterlagen
   übergibt, braucht sie vollständig. Fehlende Belege und nicht gefundene Dateien stehen ausdrücklich in der Übersicht. */
async function exportSteuerZip(){
  if(ordnerFehlt('Die Belege können hier nicht zusammengestellt werden.')) return;
  const l=steuerListe(), w=Object.assign(_steuerWahl(l),{nurOffen:false}), a=nkAusgabenAuswahl(l,w); if(ui.steuerOhneFolge) a.folge=[];
  const x=nkExportBelege(a);
  if(!a.zeilen.length && !x.dateien.length){ alert('In dieser Auswahl gibt es keine Ausgaben und keine Belege.'); return; }
  let root=null;
  if(x.dateien.length){
    root=await _belegBasisVorhanden();
    if(!root){ alert('Der Ordner mit den Belegen ist nicht verknüpft. Verknüpfe ihn über „Datei → Objektordner verknüpfen…“ und versuche es dann noch einmal.'); return; }
    if(!(await _dokPerm(root))){ zeigeDokZugriffDialog(root,{basis:root,fn:exportSteuerZip}); return; }
  }
  if(!ensurePdfLib() || !(await ensureXlsxLib())) return;
  const knopf=t=>{ const b=document.getElementById('steuer_zip'); if(b){ b.disabled=!!t; b.textContent=t||'Für Steuerberater (.zip)'; } };
  try{
    const dateien=[], fehlt=new Set();
    for(const [i,d] of x.dateien.entries()){
      knopf('Beleg '+(i+1)+' von '+x.dateien.length+' …');
      try{ const f=await (await (await _dokOrdner(root,nkBelegPfad(d.beleg.jahr),false)).getFileHandle(d.beleg.dateiname)).getFile(); dateien.push({name:'Belege/'+d.name, daten:new Uint8Array(await f.arrayBuffer())}); }
      catch(e){ fehlt.add(d.name); }
    }
    const name=b=>{ const n=x.nameVon(b); return fehlt.has(n)?n+' (Datei nicht gefunden)':n; };
    const pdf=_steuerPdf(l,w,a,name,b=>fehlt.has(x.nameVon(b))), xl=window.XLSX.write(_steuerMappe(l,w,a,name),{type:'array',bookType:'xlsx'});
    const zip=nkZip([{name:'Übersicht.pdf',daten:new Uint8Array(pdf.output('arraybuffer'))},{name:'Übersicht.xlsx',daten:new Uint8Array(xl)}].concat(dateien));
    const url=URL.createObjectURL(new Blob([zip],{type:'application/zip'})), el=document.createElement('a'); el.href=url; el.download='Steuerunterlagen-'+_steuerDateiname(w)+'.zip'; document.body.appendChild(el); el.click(); el.remove(); setTimeout(()=>URL.revokeObjectURL(url),60000);
    const offen=a.zeilen.filter(z=>z.status==='fehlt'||z.status==='pruefen').length;
    if(fehlt.size) alert('Die ZIP-Datei ist fertig, aber '+(fehlt.size===1?'eine Belegdatei wurde':fehlt.size+' Belegdateien wurden')+' im Objektordner nicht gefunden:\n\n'+[...fehlt].slice(0,10).join('\n')+(fehlt.size>10?'\n…':'')+'\n\nIn der Übersicht sind sie gekennzeichnet. Wurden sie außerhalb von NeKoFix verschoben oder gelöscht?');
    else zeigeRueckgaengig('ZIP-Datei erstellt: '+dateien.length+(dateien.length===1?' Beleg':' Belege')+(offen?', '+offen+(offen===1?' Ausgabe':' Ausgaben')+' noch ohne geprüften Beleg':'')+'.', null);
  }catch(e){ alert('Die ZIP-Datei konnte nicht erstellt werden: '+((e&&e.message)||e)); }
  finally{ knopf(''); }
}
function _steuerPdf(l, w, a, belegName, istWeg){
  const zeile=z=>({ datum:z.datum?fmtDatum(z.datum):'ohne', name:z.name||z.zweck||'', bez:z.bez||'nicht zugeordnet', jahr:w.art==='abr'?(z.abr?nkJahrName(z.abr,l.aStart):''):(z.steuer?nkJahrName(z.steuer,l.sStart):''), betrag:z.betrag,
    offen:z.status==='fehlt'||z.status==='pruefen'||z.belege.some(istWeg), beleg:(z.status==='pruefen'?'Bitte prüfen: ':'')+(z.belege.length?z.belege.map(belegName).join('; '):z.ohneDatei?'liegt ohne Datei vor':STEUER_STATUS[z.status]) });
  const alt=a.zeilen.slice().reverse(), teile=STEUER_BEREICHE.map(([b,titel])=>({titel, zeilen:alt.filter(z=>z.bereich===b).map(zeile)})).filter(t=>t.zeilen.length);
  if(a.folge.length) teile.push({ titel:'Folgemonat', hinweis:'Zur Prüfung, nicht in der Gesamtsumme enthalten.', zeilen:a.folge.map(zeile) });
  if(a.ungezaehlt.length) teile.push({ titel:'Kosten ohne eigene Kontobuchung', hinweis:'Nicht in der Gesamtsumme enthalten, weil sie in einer der Buchungen stecken können.', zeilen:a.ungezaehlt.map(zeile) });
  if(a.lose.length) teile.push({ titel:'Belege ohne passende Buchung', hinweis:'Nicht in der Gesamtsumme enthalten.', zeilen:a.lose.map(b=>({ datum:b.belegdatum?fmtDatum(b.belegdatum):'ohne', name:b.lieferant, bez:b.bez, jahr:'', betrag:+b.betrag||0, beleg:belegName(b), offen:istWeg(b) })) });
  if(a.erstattungen.length) teile.push({ titel:'Erstattungen', hinweis:'In der Gesamtsumme nicht abgezogen.', zeilen:a.erstattungen.map(e=>({ datum:fmtDatum(e.datum), name:e.name||e.zweck||'', bez:e.bez||'Sonstige Ausgabe', jahr:'', betrag:+e.betrag||0, beleg:'' })) });
  const s=a.summen, zr=w.art==='alles'?'':(w.art==='steuer'?'Steuerjahr ':'Abrechnungsjahr ')+nkJahrName(w.jahr,w.start), z=w.art==='alles'?null:nkJahrZeitraum(w.jahr,w.start);
  return buildSteuerPdf({ titel:'Ausgaben und Belege'+(zr?' – '+zr:''), teile,
    unter:[[state.objekt.name,state.objekt.addr].filter(Boolean).join(', '), (z?'Zeitraum '+fmtDatum(z.von)+' bis '+fmtDatum(z.bis)+' · ':'')+'erstellt am '+fmtDatum(heute()),
      'Gesamtsumme '+eur(s.gesamt)+': '+eur(s.beleg)+' belegt, '+eur(s.pruefen)+' zu prüfen, '+eur(s.fehlt)+' ohne Beleg, '+eur(s.ohne)+' kein Beleg nötig'] });
}
