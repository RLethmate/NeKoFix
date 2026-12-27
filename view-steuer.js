/* view-steuer.js (US-150) – Jahresliste „Ausgaben laut Kontoauszug" im Reiter „Steuer & Belege":
   je Abbuchung eine Zeile mit Beleg-Status. Die Buchungen liegen am Objekt (objekt.umsaetze) und werden
   beim Kontoauszug-Import ergänzt (view-csv.js); die Auswertung rechnet nkSteuerListe (calc.js). */
function steuerJahr(liste){ const j=ui.steuerJahr; return (j && liste.jahre.includes(j)) ? j : (objektJahr(snapshot()) || liste.jahre[0] || ''); }
function setSteuerJahr(v){ ui.steuerJahr=v; renderJahresliste(); }
function setSteuerNurOffen(v){ ui.steuerNurOffen=!!v; renderJahresliste(); }
function _steuerAuswahl(){ const l=nkSteuerListe(state, objektJahr(snapshot())), jahr=steuerJahr(l);
  return { l:l, jahr:jahr, zeilen:l.zeilen.filter(z=>z.jahr===jahr), ohne:l.ohneBuchung.filter(b=>!b.jahr || String(b.jahr)===jahr), erst:(state.objekt.erstattungen||[]).filter(e=>String(e.datum).slice(0,4)===jahr) }; }
/* US-157: Betrag des zugeordneten Belegs weicht ab und ist noch nicht mit „passt so“ bestätigt. */
function _hatDifferenz(z){ return !!(z.abgleich && z.abgleich.differenz && z.u.differenzOk!==z.abgleich.differenz); }
function _differenzText(a){ return 'Differenz '+eur(Math.abs(a.differenz))+' ('+(a.belege>1?a.belege+' Belege':'Beleg')+' '+eur(a.summeBelege)+', '+(a.buchungen>1?a.buchungen+' Buchungen':'Buchung')+' '+eur(a.summeBuchungen)+')'; }
function _differenzHtml(z){
  const a=z.abgleich; if(!a) return '';
  if(a.differenz===null) return '<br><span class="muted">Belegbetrag unbekannt, Summe nicht geprüft</span>';
  if(!a.differenz) return '';
  return _hatDifferenz(z) ? '<div class="st-diff">'+esc(_differenzText(a))+' <button type="button" class="linklike" title="Abweichung bestätigen, zum Beispiel bei Skonto" onclick="umsatzAktion('+z.u.id+',\'differenz\')">passt so</button></div>'
    : '<div class="st-diff muted">'+esc(_differenzText(a))+', bestätigt</div>';
}
function renderJahresliste(){
  const box=document.getElementById('jahresliste_inhalt'); if(!box) return;
  const { l, jahr, zeilen, ohne, erst }=_steuerAuswahl();
  document.getElementById('jahresliste_jahr').textContent=jahr;
  if(!l.zeilen.length){
    box.innerHTML='<p class="hint">Hier erscheint nach dem Einlesen des Kontoauszugs jede Abbuchung mit der Angabe, ob ihr Beleg abgelegt ist. Hast du den Kontoauszug schon früher importiert, lies ihn einmal erneut ein: Bereits übernommene Beträge werden dabei nicht noch einmal gezählt.</p>'+
      '<button type="button" class="btn-ghost" onclick="document.getElementById(\'csv_import\').click()">Kontoauszug (.csv) importieren</button>';
    return;
  }
  const n=s=>zeilen.filter(z=>z.status===s), summe=a=>a.reduce((t,z)=>t+Math.abs(z.u.betrag),0), fehlt=n('fehlt');
  const teile=['<b>'+zeilen.length+'</b> Buchungen · <b>'+eur(summe(zeilen))+'</b>', '<span class="st-ok">'+n('beleg').length+' mit Beleg</span>'];
  if(n('pruefen').length) teile.push('<span class="st-offen">'+n('pruefen').length+' prüfen</span>');
  if(fehlt.length) teile.push('<span class="st-offen">'+fehlt.length+(fehlt.length===1?' fehlt':' fehlen')+' ('+eur(summe(fehlt))+')</span>');
  const diff=zeilen.filter(_hatDifferenz).length; if(diff) teile.push('<span class="st-offen">'+diff+' mit Differenz</span>');
  if(n('ohne').length) teile.push(n('ohne').length+' ohne Belegpflicht');
  const sichtbar=ui.steuerNurOffen ? zeilen.filter(z=>z.status==='fehlt'||z.status==='pruefen'||_hatDifferenz(z)) : zeilen;
  const kopf='<div class="st-kopf"><span>'+teile.join(' · ')+'</span><span class="st-werkzeug">'+
    (l.jahre.length>1?'<label>Jahr <select onchange="setSteuerJahr(this.value)">'+l.jahre.map(j=>'<option'+(j===jahr?' selected':'')+'>'+esc(j)+'</option>').join('')+'</select></label>':'')+
    '<label><input type="checkbox"'+(ui.steuerNurOffen?' checked':'')+' onchange="setSteuerNurOffen(this.checked)"> nur offene</label>'+
    '<button type="button" class="btn-ghost" onclick="exportJahresliste()">Als Excel</button></span></div>';
  const auf=(id,k)=>'<button type="button" class="linklike" title="'+esc(k.dateiname)+'" onclick="steuerBelegOeffnen('+id+')">öffnen</button>';
  const status=z=>{ const id=z.u.id;
    if(z.status==='beleg') return (_hatDifferenz(z)?'<span class="st-offen">Beleg</span> ':'<span class="st-ok">✓ Beleg</span> ')+auf(id,z.beleg)+_differenzHtml(z);
    if(z.status==='pruefen') return '<span class="st-offen" title="Betrag und Datum passen, der Name nicht">prüfen</span> '+auf(id,z.beleg)+' <button type="button" class="linklike" onclick="umsatzAktion('+id+',\'passt\')">passt</button>';
    if(z.status==='ohne') return '<span class="muted">nicht nötig</span>';
    const v=z.vorschlag, vHtml=v?'<div class="st-diff">Beleg über '+eur(+v.betrag)+' vorhanden, Differenz '+eur(Math.abs(+v.betrag-Math.abs(z.u.betrag)))+' <button type="button" class="linklike" title="'+esc(v.dateiname)+'" onclick="belegListeOeffnen(\''+jsArg(v.key)+'\')">öffnen</button> <button type="button" class="linklike" onclick="umsatzAktion('+id+',\'beleg:'+jsArg(v.key)+'\')">zuordnen</button></div>':'';
    return vHtml+'<span class="st-offen">fehlt</span> <span class="beleg-drop" role="button" tabindex="0" title="Datei hierher ziehen oder klicken" ondragover="event.preventDefault();this.classList.add(\'drag-over\')" ondragleave="this.classList.remove(\'drag-over\')" ondrop="umsatzBelegDrop('+id+',event)" onclick="umsatzBelegWaehlen('+id+')" onkeydown="if(event.key===\'Enter\')umsatzBelegWaehlen('+id+')">Beleg ablegen</span>'; };
  const rows=sichtbar.map(z=>'<tr><td>'+fmtDatum(z.u.datum)+(String(z.u.datum||'').slice(0,4)!==z.jahr?'<br><span class="muted">Steuerjahr '+esc(z.jahr)+'</span>':'')+'</td>'+
    '<td class="zweck"><b>'+esc(z.u.name||'(ohne Name)')+'</b><br>'+esc(z.u.zweck||'')+'</td><td class="betrag">'+eur(Math.abs(z.u.betrag))+'</td>'+
    '<td class="zweck">'+esc(z.bez||'–')+'</td><td>'+status(z)+'</td><td>'+_umsatzMenue(z,l)+'</td></tr>').join('');
  box.innerHTML=kopf+(rows?'<div class="tabelle-scroll"><table class="csv-table st-tab"><thead><tr><th>Datum</th><th>Empfänger</th><th style="text-align:right">Betrag</th><th>Zuordnung</th><th>Beleg</th><th></th></tr></thead><tbody>'+rows+'</tbody></table></div>'
      :'<p class="hint">'+(zeilen.length?'Alles erledigt: Zu jeder Buchung liegt ein Beleg vor oder es ist keiner nötig.':'Keine Buchungen in diesem Jahr.')+'</p>')+
    (ohne.length?'<details class="st-ohne"><summary>Belege ohne Buchung ('+ohne.length+')</summary><p class="hint">Zum Beispiel bar bezahlt oder über ein anderes Konto. Gehört ein Beleg doch zu einer Buchung, ordne ihn dort über „Mehr …“ zu.</p>'+
      ohne.map(b=>'<div class="st-ohne-zeile"><span>'+esc(b.dateiname)+' <span class="muted">'+esc(b.bez)+'</span></span><span>'+(b.betrag!==''?eur(+b.betrag||0):'ohne Betrag')+'</span></div>').join('')+'</details>':'')+
    (erst.length?'<details class="st-ohne"><summary>Erstattungen ('+erst.length+') · '+eur(erst.reduce((s,e)=>s+e.betrag,0))+'</summary><p class="hint">In den Summen oben und bei den Kosten nicht abgezogen.</p>'+
      erst.map(e=>'<div class="st-ohne-zeile"><span>'+fmtDatum(e.datum)+' '+esc(e.name||'(ohne Name)')+' <span class="muted">'+esc(e.zweck)+'</span></span><span>'+eur(e.betrag)+'</span></div>').join('')+'</details>':'')+
    '<p class="hint">Maßgeblich ist zunächst das Buchungsdatum. Welchem Steuerjahr Zahlungen rund um den Jahreswechsel zuzurechnen sind, klärst du mit dem Steuerberater; das Jahr änderst du über „Mehr …“.</p>';
}
function _umsatzMenue(z, l){
  const o=(v,t)=>'<option value="'+esc(v)+'">'+esc(t)+'</option>', j=+z.jahr||0;
  const belege=l.ohneBuchung.concat(l.belege.filter(b=>!l.ohneBuchung.includes(b)));
  return '<select class="st-mehr" aria-label="Weitere Aktionen" onchange="const v=this.value;this.value=\'\';umsatzAktion('+z.u.id+',v)">'+o('','Mehr …')+o('ablegen','Beleg ablegen …')+
    (z.manuell?o('loesen','Belegzuordnung lösen'):'')+o('ohne',z.u.ohneBeleg?'Beleg doch nötig':'Kein Beleg nötig')+
    (j?o('jahr:'+(j-1),'Steuerjahr '+(j-1))+o('jahr:'+(j+1),'Steuerjahr '+(j+1)):'')+o('privat','Privat – aus der Liste entfernen')+
    (belege.length?'<optgroup label="Vorhandenen Beleg zuordnen">'+belege.map(b=>o('beleg:'+b.key,b.dateiname)).join('')+'</optgroup>':'')+'</select>';
}
function _umsatzZeile(id){ return nkSteuerListe(state, objektJahr(snapshot())).zeilen.find(z=>z.u.id===id); }
function umsatzAktion(id, val){
  const z=_umsatzZeile(id); if(!z || !val) return;
  if(val==='ablegen'){ umsatzBelegWaehlen(id); return; }
  if(val==='passt'){ store.linkUmsatzBeleg(id, z.beleg.key); }
  else if(val==='differenz'){ if(z.abgleich) store.setUmsatzFeld(id,'differenzOk', z.abgleich.differenz); }
  else if(val==='loesen'){ store.setUmsatzFeld(id,'belege',null); store.setUmsatzFeld(id,'differenzOk',null); }
  else if(val==='ohne'){ store.setUmsatzFeld(id,'ohneBeleg', z.u.ohneBeleg?null:true); }
  else if(val.indexOf('beleg:')===0){ const key=val.slice(6); store.setUmsatzFeld(id,'ohneBeleg',null); store.setUmsatzFeld(id,'belege',null); store.linkUmsatzBeleg(id, key); umsatzGleicheAnbieten(id, key); }
  else if(val.indexOf('jahr:')===0){
    /* Eine Sonstige Ausgabe hat ihr eigenes Zurechnungsjahr – dort ändern, damit beide Listen übereinstimmen. */
    const jahr=val.slice(5), ai=z.pos&&z.pos.art==='ausgabe' ? state.ausgaben.findIndex(a=>a.id===z.pos.id) : -1;
    store.setUmsatzFeld(id,'jahr',jahr); if(ai>=0){ updAusgabeFeld(ai,'zurechnungsjahr',jahr); belegNamenAktualisierenDebounced('ausgabe',ai); }
  }
  else if(val==='privat'){ umsatzPrivat(z); }
  renderSteuerBelege();
}
/* „Privat" gilt wie jede Zuordnung für den Zahlungsempfänger: Regel merken und seine Buchungen entfernen. */
function umsatzPrivat(z){
  const regeln=nkRegelUpsert(state.objekt.importRegeln||[], z.u, {art:'privat'});
  const weg=nkSteuerListe(state).zeilen.filter(x=>{ const r=nkMatchRegel(x.u, regeln); return r&&r.art==='privat'; });
  const inKosten=[...new Set(weg.filter(x=>x.u.pos&&x.pos).map(x=>x.bez))];
  if(!confirm((weg.length===1?'Diese Buchung':'Alle '+weg.length+' Buchungen')+' von „'+(z.u.name||'ohne Name')+'“ als privat entfernen?\n\nKünftige Kontoauszüge behandeln diesen Empfänger ebenfalls als privat. Beim Import kannst du das wieder ändern.'+
    (inKosten.length?'\n\nAchtung: Der bereits übernommene Betrag bei „'+inKosten.join('“, „')+'“ bleibt stehen. Bitte dort anpassen.':''))) return;
  store.setObjektFeld('importRegeln', regeln);
  store.setObjektFeld('erstattungen', (state.objekt.erstattungen||[]).filter(e=>(nkMatchRegel(e, regeln)||{}).art!=='privat'));
  const ids=weg.map(x=>x.u.id); store.setObjektFeld('umsaetze', state.objekt.umsaetze.filter(u=>!ids.includes(u.id)));
}
/* US-157: Hinweis an der Position (Sonstige Ausgaben, Beleg-Übersicht), wenn Belege und Betrag nicht übereinstimmen. */
function posDifferenzHtml(art, idx, pos){
  const d=nkPositionDifferenz(pos); if(!d || !d.differenz) return '';
  const text='Differenz '+eur(Math.abs(d.differenz))+' ('+(d.belege>1?d.belege+' Belege':'Beleg')+' '+eur(d.summeBelege)+', erfasst '+eur(d.betrag)+')';
  return pos.differenzOk===d.differenz ? '<div class="st-diff muted">'+esc(text)+', bestätigt</div>'
    : '<div class="st-diff">'+esc(text)+' <button type="button" class="linklike" title="Abweichung bestätigen, zum Beispiel bei Skonto" onclick="event.stopPropagation();posDifferenzOk(\''+jsArg(art)+'\','+idx+')">passt so</button>'+
      (d.belege===1?' <button type="button" class="linklike" title="Der Betrag des Belegs wurde falsch gelesen: auf den erfassten Betrag ändern" onclick="event.stopPropagation();belegBetragKorrigieren(\''+jsArg(art)+'\','+idx+')">Belegbetrag korrigieren</button>':'')+'</div>';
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
function belegListeOeffnen(key){
  const b=nkBelegListe(state.kosten, state.ausgaben).find(x=>x.key===key); if(!b) return;
  belegOeffnen(b.art, (b.art==='kosten'?state.kosten:state.ausgaben).findIndex(p=>p.id===b.posId), b.belegIdx);
}
function steuerBelegOeffnen(id){
  const z=_umsatzZeile(id), b=z&&z.beleg; if(!b) return;
  belegOeffnen(b.art, (b.art==='kosten'?state.kosten:state.ausgaben).findIndex(p=>p.id===b.posId), b.belegIdx);
}
function umsatzBelegWaehlen(id){
  if(ordnerFehlt('Belege können hier nicht abgelegt werden.')) return;
  const inp=document.createElement('input'); inp.type='file'; inp.multiple=true;
  inp.onchange=()=>umsatzBelegDateien(id,[...inp.files]); inp.click();
}
function umsatzBelegDrop(id, ev){
  ev.preventDefault(); ev.currentTarget.classList.remove('drag-over');
  if(ordnerFehlt('Belege können hier nicht abgelegt werden.')) return;
  umsatzBelegDateien(id, [...((ev.dataTransfer&&ev.dataTransfer.files)||[])]);
}
/* Datei(en) an einer Buchung ablegen: schon vorhandene nur verknüpfen, sonst an der Position der Buchung
   ablegen; ist keine bekannt (z. B. nicht abgerechnete Buchung), fragt der Ziel-Dialog. */
async function umsatzBelegDateien(id, files){
  const neu=[]; let vorhanden='';
  for(const f of files){ const hash=await nkDateiHash(f); if(nkBelegDuplikat(state.kosten, state.ausgaben, hash)){ store.linkUmsatzBeleg(id, hash); vorhanden=hash; } else neu.push(f); }
  if(vorhanden) await umsatzGleicheAnbieten(id, vorhanden);
  const z=_umsatzZeile(id);
  if(neu.length && z){
    const idx=z.pos ? (z.pos.art==='kosten'?state.kosten:state.ausgaben).findIndex(p=>p.id===z.pos.id) : -1;
    if(idx<0){ openBelegZielDialog(neu, z.u); return; }
    for(const f of neu) await belegHochladen(z.pos.art, idx, f, z.u);
  }
  renderAll();
}
/* Ein Beleg über einen anderen Betrag (z. B. Jahresbescheid) deckt oft mehrere gleich hohe Abschläge ab. */
async function umsatzGleicheAnbieten(id, key){
  await _umsatzGleiche(id, key);
  const z=_umsatzZeile(id); if(z && _hatDifferenz(z)) zeigeRueckgaengig('„'+(z.u.name||'Buchung')+'“: '+_differenzText(z.abgleich)+'. Bitte prüfen.', null);
}
async function _umsatzGleiche(id, key){
  const l=nkSteuerListe(state), z=l.zeilen.find(x=>x.u.id===id), b=l.belege.find(x=>x.key===key); if(!z||!b) return;
  if(Math.abs((+b.betrag||0)-Math.abs(z.u.betrag))<0.005) return;
  const mehr=l.zeilen.filter(x=>x.u.id!==id && x.jahr===z.jahr && x.status==='fehlt' && x.u.betrag===z.u.betrag && nkNormName(x.u.name)===nkNormName(z.u.name));
  if(!mehr.length) return;
  const n=mehr.length, alle=await frageJaNein('Beleg für weitere Buchungen?', 'Gilt dieser Beleg auch für '+(n===1?'die weitere offene Buchung':'die '+n+' weiteren offenen Buchungen')+' über '+eur(Math.abs(z.u.betrag))+' an „'+z.u.name+'“, zum Beispiel bei einem Jahresbescheid?',
    n===1?'Ja, für beide':'Ja, für alle '+(n+1), 'Nein, nur für diese');
  if(alle){ mehr.forEach(x=>store.linkUmsatzBeleg(x.u.id, key)); renderSteuerBelege(); }
}
async function exportJahresliste(){
  if(!(await ensureXlsxLib())) return;
  const XL=window.XLSX, { jahr, zeilen, ohne, erst }=_steuerAuswahl(), wb=XL.utils.book_new();
  const T={ beleg:'Beleg vorhanden', pruefen:'Beleg prüfen', fehlt:'Beleg fehlt', ohne:'kein Beleg nötig' };
  const ws=XL.utils.aoa_to_sheet([['Buchungsdatum','Empfänger','Verwendungszweck','Betrag (€)','Zuordnung','Beleg-Status','Belegdatei','Steuerjahr','Differenz Beleg − Buchung (€)']].concat(
    zeilen.map(z=>[fmtDatum(z.u.datum), z.u.name||'', z.u.zweck||'', Math.abs(z.u.betrag), z.bez||'', T[z.status], z.beleg&&z.status!=='ohne'?z.beleg.dateiname:'', +z.jahr||z.jahr, z.abgleich&&z.abgleich.differenz?z.abgleich.differenz:'']), [['Summe','','',null]]));
  const n=zeilen.length; ws['D'+(n+2)]={ t:'n', f:n?'SUM(D2:D'+(n+1)+')':'0', v:Math.round(zeilen.reduce((s,z)=>s+Math.abs(z.u.betrag),0)*100)/100 };
  ws['!cols']=[12,32,46,12,24,18,48,10,28].map(w=>({wch:w}));
  XL.utils.book_append_sheet(wb, ws, 'Ausgaben '+jahr);
  const w2=XL.utils.aoa_to_sheet([['Belegdatum','Lieferant','Betrag (€)','Zuordnung','Belegdatei']].concat(ohne.map(b=>[fmtDatum(b.belegdatum), b.lieferant, b.betrag===''?'':+b.betrag, b.bez, b.dateiname])));
  w2['!cols']=[12,32,12,24,48].map(w=>({wch:w})); XL.utils.book_append_sheet(wb, w2, 'Belege ohne Buchung');
  if(erst.length){ const w3=XL.utils.aoa_to_sheet([['Buchungsdatum','Von','Verwendungszweck','Betrag (€)','Zuordnung']].concat(erst.map(e=>[fmtDatum(e.datum), e.name, e.zweck, e.betrag, e.bez||'Sonstige Ausgabe']))); w3['!cols']=[12,32,46,12,24].map(w=>({wch:w})); XL.utils.book_append_sheet(wb, w3, 'Erstattungen'); }
  XL.writeFile(wb, 'Ausgaben-'+jahr+'-'+String(state.objekt.name||'Objekt').replace(/[^\wäöüÄÖÜß-]+/g,'-')+'.xlsx');
}
