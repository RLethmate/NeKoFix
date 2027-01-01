/* view-wechsel.js – Mieterwechsel mit Checklisten (US-161) und Namensschilder (US-162).
   Die Checkliste liegt je Einheit in e.wechsel und erscheint in „Mieter & Vertrag“ bei der Wohnung sowie mit ihren
   Terminen unter „Termine & Wartung“. Ausgelöst wird immer über Indizes, nie über Texte aus den Daten. */
const WX_VORLAGE_KEY='nekofix-mieterwechsel-vorlage', WX_SCHILD_KEY='nekofix-namensschild';
const wx={ obj:-1, auf:0, ph:'vor', edit:0, start:0, frueher:false, vorlage:false, mv:false, schild:false, T:null, S:null, eben:new Set(), alle:new Set() };
function _wxLesen(key){ try{ return JSON.parse(localStorage.getItem(key)); }catch(e){ return null; } }
function _wxSchreiben(key,wert){ try{ if(wert==null) localStorage.removeItem(key); else localStorage.setItem(key,JSON.stringify(wert)); }catch(e){} }
function wxVorlage(){ if(!wx.T) wx.T=nkWechselListen(_wxLesen(WX_VORLAGE_KEY))||nkWechselStandard(); return wx.T; }
function _wxVorlageSichern(){ _wxSchreiben(WX_VORLAGE_KEY, nkSig(wx.T)===nkSig(nkWechselStandard())?null:wx.T); }
function _wxE(){ return state.einheiten.find(e=>e.id===wx.auf&&e.wechsel)||null; }
function _wxListe(){ if(wx.vorlage) return wxVorlage()[wx.ph]; const e=_wxE(); return e?e.wechsel.L[wx.ph]:[]; }
function _wxDatum(d){ return d?fmtDatum(d):''; }
/* Beim Objektwechsel nichts vom vorigen Objekt offen lassen (IDs der Einheiten wiederholen sich). */
function _wxObjekt(){ if(wx.obj!==aktivIdx) Object.assign(wx,{obj:aktivIdx,auf:0,edit:0,start:0,frueher:false,mv:false,schild:false,prot:0,inter:false,eben:new Set(),alle:new Set()});
  state.einheiten.forEach(e=>{ if(e.wechsel&&!(e.wechsel.L&&nkSig(nkWechselListen(e.wechsel.L))===nkSig(e.wechsel.L))){ const L=nkWechselListen(e.wechsel.L); if(L) e.wechsel.L=L; else delete e.wechsel; } }); }
function wxZeige(fokus){ renderEinheiten(); if(ui.current===8) renderTermine(); if(fokus){ const el=document.getElementById(fokus); if(el){ el.focus(); if(el.select&&el.type==='text') el.select(); } } }
/* Änderung mit „Rückgängig“: Einheit vorher merken. Wurde sie inzwischen weiter bearbeitet, hilft der Pfeil in der Kopfzeile. */
function _wxAendere(e, text, tun){
  const vor=nkClone(e), idx=aktivIdx; tun(); ensureIds(); commit(); wxZeige();
  const danach=nkSig(e);
  zeigeRueckgaengig(text, ()=>{ const ei=aktivIdx===idx?state.einheiten.findIndex(x=>x.id===vor.id):-1;
    if(ei<0||nkSig(state.einheiten[ei])!==danach){ alert('Hier wurde inzwischen etwas anderes geändert. Nutze bitte die Pfeile „Rückgängig“ in der Kopfzeile.'); return; }
    state.einheiten[ei]=vor; commit(); wxZeige(); });
}
/* ---------- Einstieg bei der Wohnung ---------- */
function wxKnopf(e, ei){
  if(ui.zeigeVorjahr) return '';
  if(!e.wechsel) return '<button type="button" class="link-sm" id="wx_knopf_'+ei+'" aria-expanded="'+(wx.start===e.id)+'" onclick="wxStart('+ei+')">Mieterwechsel …</button>';
  const offen=nkWechselPunkte(e,state.objekt), u=offen.filter(o=>o.faellig<heute()).length, auf=wx.auf===e.id;
  return '<button type="button" class="btn-ghost wx-knopf" id="wx_knopf_'+ei+'" aria-expanded="'+auf+'" onclick="wxOeffne('+ei+')">Mieterwechsel '+(auf?'▾':'▸')+' '+(u?'<span class="wx-rot">'+u+' überfällig</span>':offen.length+' offen')+'</button>';
}
function wxBereich(e, ei){
  if(ui.zeigeVorjahr) return '';
  if(e.wechsel) return wx.auf===e.id?wxChecklisteHtml(e,ei):'';
  return wx.start===e.id?(wx.frueher?wxFrueherHtml(e,ei):wxStartHtml(e,ei)):'';
}
function wxStart(ei){ const e=state.einheiten[ei]; wx.start=wx.start===e.id?0:e.id; wx.frueher=false; wx.auf=0; wxZeige(wx.start?(nkWechselAlt(e,state.objekt)?'wx_aus_'+ei:'wx_ein_'+ei):''); }
function wxOeffne(ei, ph){ const e=state.einheiten[ei]; if(wx.auf===e.id&&!ph){ wx.auf=0; wxZeige('wx_knopf_'+ei); return; }
  Object.assign(wx,{auf:e.id,start:0,edit:0,mv:false,schild:false,prot:0,inter:false,vorlage:false,S:null,ph:ph||(e.wechsel.leer||e.wechsel.L.auszug.every(p=>p.s)?(e.wechsel.L.vor.every(p=>p.s)?'ein':'vor'):'auszug')});
  if(ui.current!==7) go(7); wxZeige('wx_knopf_'+ei); }
function _wxFeld(cap, inp){ return '<label class="wx-feld"><span>'+cap+'</span>'+inp+'</label>'; }
function wxStartHtml(e, ei){ const alt=nkWechselAlt(e,state.objekt), id=ei;
  return '<form class="wx-box" onsubmit="event.preventDefault();wxVorbereiten('+ei+')"><b>Mieterwechsel für '+esc(e.name)+'</b>'+
    '<p class="wx-mut">Mit der Checkliste bleibt der laufende Mietvertrag unverändert, bis du dort das neue Mietverhältnis anlegst. Fehlende Angaben kannst du später ergänzen.</p><div class="wx-felder">'+
    (alt?_wxFeld('Auszug '+esc(alt.mieter),'<input type="date" id="wx_aus_'+id+'" value="'+esc(alt.laeuft?'':alt.bis||'')+'">'):'<span class="wx-mut wx-leer">Wohnung steht leer</span>')+
    _wxFeld('Einzug','<input type="date" id="wx_ein_'+id+'">')+_wxFeld('Neuer Mieter','<input type="text" id="wx_name_'+id+'">')+'</div>'+
    '<p class="wx-rot" id="wx_fehler" role="alert"></p><div class="wx-knoepfe"><button class="btn-primary">Mit Checkliste vorbereiten</button>'+
    '<button type="button" class="btn-ghost" onclick="wxDirekt('+ei+')">Nur Mietverhältnis eintragen</button>'+
    '<button type="button" class="linklike" onclick="wx.frueher=true;wxZeige(\'wx_name_'+id+'\')">Früheren Mieter nachtragen</button>'+
    '<button type="button" class="linklike" onclick="wx.start=0;wxZeige(\'wx_knopf_'+ei+'\')">Abbrechen</button></div></form>'; }
function wxFrueherHtml(e, ei){ const id=ei;
  return '<form class="wx-box" onsubmit="event.preventDefault();wxFrueherEintragen('+ei+')"><b>Früheren Mieter nachtragen für '+esc(e.name)+'</b><p class="wx-mut">Für ein Mietverhältnis, das schon beendet ist.</p><div class="wx-felder">'+
    _wxFeld('Mieter','<input type="text" id="wx_name_'+id+'">')+_wxFeld('von','<input type="date" id="wx_von_'+id+'">')+_wxFeld('bis','<input type="date" id="wx_bis_'+id+'">')+'</div>'+
    '<p class="wx-rot" id="wx_fehler" role="alert"></p><div class="wx-knoepfe"><button class="btn-primary">Eintragen</button><button type="button" class="linklike" onclick="wx.frueher=false;wxZeige()">Zurück</button></div></form>'; }
function _wxWert(id){ const el=document.getElementById(id); return el?el.value.trim():''; }
function _wxMeldung(text){ const el=document.getElementById('wx_fehler'); if(el) el.textContent=text; return !!text; }
/* US-191: Ein früherer Mieter steht unter der Karte des aktuellen, oft außerhalb des Bildes. Deshalb nach dem Eintragen hinspringen. */
function _wxZumMieter(id){ const ei=state.einheiten.findIndex(e=>(e.mv||[]).some(m=>m.id===id)); if(ei>=0) mieterOeffnen(ei,state.einheiten[ei].mv.findIndex(m=>m.id===id)); }
/* ---------- Mietverhältnisse schreiben (ein Weg für alle Einstiege) ---------- */
function _wxNeuesMv(e, felder){
  const m=Object.assign(neuesMv(),felder); m.vmonate=nkMvMonate(m,state.objekt)||0; m.vjahr=m.vmonat*m.vmonate; m.voraus=m.vjahr;
  e.mv.push(m); e.mv.sort((a,b)=>String(a.von||'').localeCompare(String(b.von||''))); ensureIds(); mvAufklappen(m.id); return m; }
function _wxWechsle(e, alt, aus, ein, name, mehr){
  if(alt){ if(state.objekt.von&&aus<state.objekt.von) e.mv.splice(e.mv.indexOf(alt),1); else { alt.bis=aus; alt.laeuft=false; mvMonateNachziehen(alt); } }
  return _wxNeuesMv(e,Object.assign({mieter:name,von:ein,laeuft:true},mehr)); }
/* Liegt der Auszug in einem früheren Jahrgang, muss das Ende auch dort stehen. */
function _wxVorjahrHinweis(alt, aus){ return alt&&state.objekt.von&&nkPlusTage(aus,1)<state.objekt.von?' Trage den Auszug bitte auch im früheren Jahrgang ein.':''; }
function wxVorbereiten(ei){ const e=state.einheiten[ei], alt=nkWechselAlt(e,state.objekt);
  e.wechsel=nkWechselNeu({aus:_wxWert('wx_aus_'+ei),ein:_wxWert('wx_ein_'+ei),nach:_wxWert('wx_name_'+ei),leer:!alt,altId:alt?alt.id:0},wxVorlage()); commit(); wx.start=0; wxOeffne(ei,alt?'auszug':'vor'); }
function wxDirekt(ei){ const e=state.einheiten[ei], alt=nkWechselAlt(e,state.objekt), aus=_wxWert('wx_aus_'+ei), ein=_wxWert('wx_ein_'+ei), name=_wxWert('wx_name_'+ei);
  if(_wxMeldung(nkWechselFehler(e,state.objekt,{aus,ein,name,alt}))) return;
  let id=0;
  _wxAendere(e,'Mietverhältnis „'+name+'“ eingetragen'+(alt?', „'+alt.mieter+'“ endet am '+_wxDatum(aus):'')+'.'+_wxVorjahrHinweis(alt,aus),()=>{ id=_wxWechsle(e,alt,aus,ein,name).id; wx.start=0; }); _wxZumMieter(id); }
function wxFrueherEintragen(ei){ const e=state.einheiten[ei], name=_wxWert('wx_name_'+ei), von=_wxWert('wx_von_'+ei), bis=_wxWert('wx_bis_'+ei);
  if(_wxMeldung(nkFrueherFehler(e,state.objekt,{name,von,bis}))){ const da=name&&nkFrueherBelegt(e,state.objekt,{von,bis});
    if(da) document.getElementById('wx_fehler').insertAdjacentHTML('beforeend',' <button type="button" class="linklike" id="wx_zeigen" onclick="wx.start=0;wx.frueher=false;_wxZumMieter('+da.id+')">Anzeigen</button>'); return; }
  let id=0;
  _wxAendere(e,'Mietverhältnis „'+name+'“ eingetragen.',()=>{ const m=_wxNeuesMv(e,{mieter:name,von,bis,laeuft:false}); wx.start=0; wx.frueher=false; id=m.id; }); _wxZumMieter(id); }
function wxAnlegen(ei){ const e=state.einheiten[ei], w=e.wechsel, d=nkWechselDaten(e,state.objekt), alt=w.leer?null:nkWechselAlt(e,state.objekt), name=_wxWert('wx_mname_'+ei);
  const f=w.leer&&nkWechselAlt(e,state.objekt)?'Hier wohnt noch '+nkWechselAlt(e,state.objekt).mieter+'. Entferne oben den Haken bei „Kein Vormieter“.':nkWechselFehler(e,state.objekt,{aus:d.aus,ein:d.ein,name,alt});
  if(_wxMeldung(f)) return;
  const kalt=nkParseBetrag(_wxWert('wx_mkalt_'+ei)), voraus=nkParseBetrag(_wxWert('wx_mvor_'+ei));
  _wxAendere(e,'Mietverhältnis „'+name+'“ angelegt'+(alt?', „'+alt.mieter+'“ endet am '+_wxDatum(d.aus):'')+'.'+_wxVorjahrHinweis(alt,d.aus),()=>{
    const m=_wxWechsle(e,alt,d.aus,d.ein,name,{grundmiete:kalt,vmonat:voraus}); w.altId=alt?alt.id:0; w.neuId=m.id; w.nach=name; wpZuordnen(e,m.id); w.L.vor.concat(w.L.auszug,w.L.ein).forEach(p=>{ if(p.a==='MV') p.s=heute(); }); wx.mv=false; wx.S=null; }); }
/* Auszug/Einzug ändern: vor dem Anlegen nur in der Checkliste, danach in den Mietverhältnissen. */
function wxSetDatum(ei, k, v){ const e=state.einheiten[ei], w=e.wechsel, d=nkWechselDaten(e,state.objekt), o=state.objekt; let f='';
  if(d.fertig){ const aus=k==='aus'?v:d.aus, ein=k==='ein'?v:d.ein;
    if(k==='aus'&&!d.alt) f='Der Vormieter steht nicht mehr in diesem Jahrgang. Ändere den Auszug bitte im früheren Jahr.';
    else if(!v) f='Bitte ein Datum eintragen.';
    else if(o.von&&v<o.von) f='Dieses Datum liegt vor dem Abrechnungszeitraum. Ändere es bitte im früheren Jahr.';
    else f=nkWechselFehler(e,o,{aus,ein,name:d.neu.mieter,alt:d.alt,ohneId:d.neu.id});
    if(!f){ if(k==='ein'){ d.neu.von=v; mvMonateNachziehen(d.neu); } else { d.alt.bis=v; d.alt.laeuft=false; mvMonateNachziehen(d.alt); } } }
  if(f) alert(f); else { w[k]=v; commit(); }
  wxZeige('wx_d_'+k); }
function wxLeer(ei, an){ const w=state.einheiten[ei].wechsel; w.leer=an; if(an&&wx.ph==='auszug') wx.ph='vor'; commit(); wxZeige('wx_leer'); }
/* Entfernt nur die Checkliste. Ist der Wechsel vollzogen, wandern die Erledigt-Daten in die Chronik des neuen Mieters. */
function wxBeenden(ei){ const e=state.einheiten[ei], d=nkWechselDaten(e,state.objekt), w=e.wechsel;
  const done=Object.keys(NK_WECHSEL_PHASEN).filter(k=>!(k==='auszug'&&w.leer)).flatMap(k=>w.L[k]).filter(p=>p.s).sort((a,b)=>a.s.localeCompare(b.s));
  const chronik=d.fertig&&done.length;
  _wxAendere(e,'Checkliste für '+e.name+' entfernt, die Mietverhältnisse bleiben.'+(chronik?' Erledigtes steht unter „Notizen & Dokumente“ bei „'+d.neu.mieter+'“.':''),()=>{
    if(chronik){ store.addChronik(ei,e.mv.indexOf(d.neu)); const c=d.neu.chronik[d.neu.chronik.length-1]; c.datum=heute(); c.text='Mieterwechsel erledigt:\n'+done.map(p=>_wxDatum(p.s)+' '+p.x).join('\n'); }
    if(!d.fertig) wpZuordnen(e,0); delete e.wechsel; wx.auf=0; }); }
/* ---------- Checkliste ---------- */
function _wxFrist(p, faellig){ if(p.s) return 'erledigt am '+_wxDatum(p.s); return !faellig?'':faellig<heute()?'<span class="wx-rot">überfällig, '+_wxDatum(faellig)+'</span>':'bis '+_wxDatum(faellig); }
function _wxPhasen(text, anteil){ return '<div class="wx-phasen">'+Object.keys(NK_WECHSEL_PHASEN).map(k=>'<button type="button" id="wx_ph_'+k+'" aria-pressed="'+(k===wx.ph)+'" onclick="wx.ph=\''+k+'\';wx.edit=0;wxZeige(\'wx_ph_'+k+'\')"><b>'+NK_WECHSEL_PHASEN[k]+'</b><span class="wx-mut">'+text(k)+'</span>'+(anteil?'<i><u style="width:'+anteil(k)+'%"></u></i>':'')+'</button>').join('')+'</div>'; }
function wxChecklisteHtml(e, ei){
  const w=e.wechsel, d=nkWechselDaten(e,state.objekt), n=nkWechselPunkte(e,state.objekt)[0], fertig=k=>w.L[k].filter(p=>p.s).length, aus=k=>k==='auszug'&&w.leer;
  const alles=Object.keys(NK_WECHSEL_PHASEN).every(k=>aus(k)||fertig(k)===w.L[k].length);
  return '<div class="wx-box"><div class="wx-felder"><label class="wx-check"><input type="checkbox" id="wx_leer" '+(w.leer?'checked':'')+(d.fertig?' disabled':'')+' onchange="wxLeer('+ei+',this.checked)"> Kein Vormieter (Leerstand)</label>'+
    (w.leer?'':_wxFeld('Auszug','<input type="date" id="wx_d_aus" value="'+esc(d.aus)+'" onchange="wxSetDatum('+ei+',\'aus\',this.value)">'))+_wxFeld('Einzug','<input type="date" id="wx_d_ein" value="'+esc(d.ein)+'" onchange="wxSetDatum('+ei+',\'ein\',this.value)">')+'</div>'+
    _wxPhasen(k=>aus(k)?'entfällt':fertig(k)===w.L[k].length?'alles erledigt':fertig(k)+' von '+w.L[k].length+' erledigt',k=>aus(k)||!w.L[k].length?0:100*fertig(k)/w.L[k].length)+
    '<div class="wx-next">'+(n?'<b>Als Nächstes:</b> '+esc(n.p.x)+' '+_wxFrist(n.p,n.faellig):'Kein offener Punkt mit Termin.')+'</div>'+
    (aus(wx.ph)?'<p class="wx-mut">Kein Vormieter, deshalb ist beim Auszug nichts zu erledigen.</p>':
      '<div class="wx-kopf"><h3>'+NK_WECHSEL_PHASEN[wx.ph]+'</h3><button type="button" class="linklike" onclick="wxAlsVorlage()">Als meine Vorlage speichern</button></div>'+_wxListeHtml(e,ei,d))+
    '<div class="wx-ende"><button type="button" class="linklike" onclick="wxBeenden('+ei+')">'+(alles?'Mieterwechsel abschließen':'Mieterwechsel verwerfen')+'</button></div></div>'; }
function _wxListeHtml(e, ei, d){ return '<p class="wx-mut">Text ändern: Doppelklick oder Stift. Reihenfolge ändern: am Griff ⠿ ziehen oder Pfeiltasten.</p>'+
  (wpSchon=false,_wxListe().map((p,i)=>_wxPunkt(p,i,e,ei,d)).join(''))+
  '<form class="wx-neu" onsubmit="event.preventDefault();wxErgaenze()"><input type="text" id="wx_neu" aria-label="Eigenen Punkt ergänzen" placeholder="Eigenen Punkt ergänzen"><button class="btn-ghost">Hinzufügen</button></form>'; }
function _wxTage(p){ if(!p.b) return ''; const n=Math.abs(p.n); return (p.n?n+(n===1?' Tag ':' Tage ')+(p.n<0?'vor ':'nach '):'am Tag: ')+(p.b==='aus'?'Auszug':'Einzug'); }
function _wxPunkt(p, i, e, ei, d){
  if(wx.edit===i+1) return '<form class="wx-edit" onsubmit="event.preventDefault();wxSichern('+i+')" onkeydown="if(event.key===\'Escape\'){event.stopPropagation();wxBearbeite(-1);}">'+
    _wxFeld('Text','<input type="text" id="wx_etext" value="'+esc(p.x)+'">')+_wxFeld('Hinweis','<input type="text" id="wx_ehinweis" value="'+esc(p.h)+'">')+
    (wx.vorlage?_wxFeld('Tage (minus = vorher)','<input type="number" id="wx_etage" value="'+(+p.n||0)+'">')+_wxFeld('Bezug','<select id="wx_ebezug">'+[['','ohne Termin'],['aus','Auszug'],['ein','Einzug']].map(([v,t])=>'<option value="'+v+'"'+(v===p.b?' selected':'')+'>'+t+'</option>').join('')+'</select>')
      :_wxFeld('Termin','<input type="date" id="wx_edatum" value="'+esc(nkWechselFaellig(p,d))+'">'))+
    '<button class="btn-primary">Fertig</button><button type="button" class="linklike" onclick="wxBearbeite(-1)">Abbrechen</button></form>';
  let akt='', mehr='';
  if(!wx.vorlage){
    if(p.a==='SCHILD'){ akt='<button type="button" class="linklike" id="wx_schild" onclick="wxSchildAuf('+ei+')">'+(wx.schild?'Schild schließen':'Schild gestalten')+'</button>'; if(wx.schild) mehr=_wxSchildHtml(e); }
    else if(p.a==='MV'){ akt=d.fertig?'<span class="wx-mut">angelegt</span>':'<button type="button" class="linklike" id="wx_mv" onclick="wx.mv=!wx.mv;wxZeige(\'wx_mname_'+ei+'\')">'+(wx.mv?'schließen':'Anlegen')+'</button>'; if(wx.mv&&!d.fertig) mehr=_wxMvHtml(e,ei,d); }
    else if(p.a==='Protokoll ablegen'){ akt='<button type="button" class="linklike" id="wp_knopf" aria-expanded="'+!!wx.prot+'" onclick="wpAuf()">'+(wx.prot?'Protokoll schließen':'Protokoll erstellen')+'</button>'; if(wx.prot&&!wpSchon){ wpSchon=true; mehr=wpHtml(e,ei,d); } }
    else if(p.a==='INTERESSENTEN') akt='<button type="button" class="linklike" onclick="inAuf(true,'+ei+')">Texte öffnen</button>';
    else if(p.a) akt='<button type="button" class="linklike" onclick="wxDokument('+ei+')">'+esc(p.a)+'</button>'; }
  return '<div class="wx-p'+(p.s?' fertig':'')+(wx.vorlage?' vorlage':'')+'"><button type="button" class="wx-griff" aria-label="'+esc(p.x)+' verschieben" title="Ziehen oder Pfeiltasten" onpointerdown="wxZiehe(event,'+i+')" onkeydown="if(event.key===\'ArrowUp\'||event.key===\'ArrowDown\'){event.preventDefault();wxSchiebe('+i+','+i+'+(event.key===\'ArrowUp\'?-1:1));}">⠿</button>'+
    (wx.vorlage?'':'<input type="checkbox" id="wx_c_'+i+'" aria-label="'+esc(p.x)+'" '+(p.s?'checked':'')+' onchange="wxHake('+i+',this.checked)">')+
    '<span class="wx-t" title="Doppelklick zum Ändern" ondblclick="wxBearbeite('+i+')"><span class="wx-x">'+esc(p.x)+'</span>'+(p.h&&!p.s?'<span class="wx-mut wx-h">'+esc(p.h)+'</span>':'')+'</span>'+
    '<span class="wx-d wx-mut">'+(wx.vorlage?_wxTage(p):_wxFrist(p,nkWechselFaellig(p,d)))+'</span><span class="wx-a">'+akt+'</span>'+
    '<span class="wx-tun"><button type="button" class="linklike" onclick="wxBearbeite('+i+')" aria-label="'+esc(p.x)+' ändern" title="Ändern">✎</button><button type="button" class="linklike" onclick="wxLoesche('+i+')" aria-label="'+esc(p.x)+' löschen">löschen</button></span></div>'+mehr; }
/* Speichern je nach Ansicht: Vorlage im Browser, Checkliste im Objekt. */
function _wxSpeichern(fokus){ if(wx.vorlage) _wxVorlageSichern(); else commit(); wxZeige(fokus); }
function wxHake(i, an){ _wxListe()[i].s=an?heute():''; _wxSpeichern('wx_c_'+i); }
function wxErgaenze(){ const v=_wxWert('wx_neu'); if(!v) return; document.getElementById('wx_neu').value=''; const p={x:v,b:'',n:0,h:'',a:''}; if(!wx.vorlage){ const w=_wxE().wechsel; p.id=++w.nr; p.s=''; } _wxListe().push(p); _wxSpeichern('wx_neu'); }
function wxBearbeite(i){ wx.edit=i+1; wxZeige(i>=0?'wx_etext':''); }
function wxSichern(i){ const p=_wxListe()[i], t=_wxWert('wx_etext'); if(t) p.x=t; p.h=_wxWert('wx_ehinweis');
  if(wx.vorlage){ p.b=_wxWert('wx_ebezug'); p.n=Math.round(+_wxWert('wx_etage'))||0; }
  else { const e=_wxE(), v=_wxWert('wx_edatum'); if(v!==nkWechselFaellig(p,nkWechselDaten(e,state.objekt))) p.d=v; }
  wx.edit=0; _wxSpeichern(); }
function _wxVorlageAendern(text, tun){ const vor=nkClone(wxVorlage()); tun(); _wxVorlageSichern(); wxZeige(); zeigeRueckgaengig(text,()=>{ wx.T=vor; _wxVorlageSichern(); wxZeige(); }); }
function wxLoesche(i){ const l=_wxListe(), text='„'+l[i].x+'“ gelöscht.', tun=()=>{ l.splice(i,1); wx.edit=0; }; if(wx.vorlage) _wxVorlageAendern(text,tun); else _wxAendere(_wxE(),text,tun); }
function wxSchiebe(von, nach){ const l=_wxListe(); nach=Math.max(0,Math.min(l.length-1,nach)); if(von===nach) return; l.splice(nach,0,l.splice(von,1)[0]); _wxSpeichern(); const g=document.querySelectorAll('.wx-griff')[nach]; if(g) g.focus(); }
function wxZiehe(ev, i){ ev.preventDefault(); const g=ev.currentTarget, z=[...document.querySelectorAll('.wx-p')]; let n=i; if(z.length!==_wxListe().length) return; g.setPointerCapture(ev.pointerId); z[i].classList.add('zieh');
  g.onpointermove=e=>{ const m=z.map(x=>{ const q=x.getBoundingClientRect(); return q.top+q.height/2; }); n=m.filter((y,j)=>j!==i&&y<e.clientY).length; z.forEach((x,j)=>{ x.classList.toggle('davor',n<i&&j===n); x.classList.toggle('danach',n>i&&j===n); }); };
  g.onpointerup=()=>{ g.onpointermove=g.onpointerup=g.onpointercancel=null; if(n===i) wxZeige(); else wxSchiebe(i,n); }; g.onpointercancel=()=>wxZeige(); }
/* Dokumente landen im vorhandenen Ordner des betroffenen Mieters. */
function wxDokument(ei, fertig){ const e=state.einheiten[ei], d=nkWechselDaten(e,state.objekt), alt=e.wechsel.altId?e.mv.find(m=>m.id===e.wechsel.altId):null, m=wx.ph==='auszug'?alt:d.neu;
  if(!m){ alert(wx.ph==='auszug'?'Der Vormieter steht nicht in diesem Jahrgang. Lege die Datei bitte im früheren Jahr bei ihm ab.':'Lege zuerst das neue Mietverhältnis an, damit die Datei in den Ordner des neuen Mieters kommt.'); return; }
  dokUpload(ei,e.mv.indexOf(m),fertig); }
function _wxMvHtml(e, ei, d){ const alt=e.wechsel.leer?null:nkWechselAlt(e,state.objekt), leer=alt&&d.aus&&d.ein?nkTageInklusive(d.aus,d.ein)-2:0, id=ei;
  return '<form class="wx-innen" onsubmit="event.preventDefault();wxAnlegen('+ei+')"><div class="wx-felder">'+_wxFeld('Neuer Mieter','<input type="text" id="wx_mname_'+id+'" value="'+esc(e.wechsel.nach)+'">')+_wxFeld('Kaltmiete im Monat','<input type="text" inputmode="decimal" id="wx_mkalt_'+id+'" placeholder="z. B. 650,00">')+_wxFeld('Vorauszahlung im Monat','<input type="text" inputmode="decimal" id="wx_mvor_'+id+'" placeholder="z. B. 180,00">')+'</div>'+
    '<p class="wx-mut">'+(alt?'Beendet das Mietverhältnis '+esc(alt.mieter)+' zum '+(_wxDatum(d.aus)||'(Auszug oben eintragen)')+' und beginnt':'Beginnt')+' das neue am '+(_wxDatum(d.ein)||'(Einzug oben eintragen)')+'.'+(leer>0?' Dazwischen '+(leer===1?'steht 1 Tag':'stehen '+leer+' Tage')+' leer, diesen Anteil der Nebenkosten trägst du.':'')+'</p>'+
    '<p class="wx-rot" id="wx_fehler" role="alert"></p><button class="btn-primary">Mietverhältnis anlegen</button></form>'; }
/* ---------- Vorlage (gilt für alle Objekte und neue Mieterwechsel) ---------- */
function wxVorlageAuf(an){ Object.assign(wx,{vorlage:an,edit:0,schild:false,mv:false}); wxZeige(an?'wx_zurueck':'wx_vorlage'); }
function wxVorlageHtml(){ return '<div class="wx-kopf"><h2>Vorlage für Mieterwechsel</h2><button type="button" class="btn-ghost" id="wx_zurueck" onclick="wxVorlageAuf(false)">Zurück zu Mieter &amp; Vertrag</button></div><p class="wx-mut">Gilt für alle deine Objekte und jeden neuen Mieterwechsel. Bereits laufende Wechsel ändern sich nicht.</p>'+
  _wxPhasen(k=>wxVorlage()[k].length+' Punkte')+'<div class="wx-kopf"><h3>'+NK_WECHSEL_PHASEN[wx.ph]+'</h3><button type="button" class="linklike" onclick="wxVorlageStandard()">Auf Standard zurücksetzen</button></div>'+_wxListeHtml(); }
function wxVorlageStandard(){ _wxVorlageAendern('Vorlage „'+NK_WECHSEL_PHASEN[wx.ph]+'“ zurückgesetzt.',()=>{ wxVorlage()[wx.ph]=nkWechselStandard()[wx.ph]; wx.edit=0; }); }
function wxAlsVorlage(){ const e=_wxE(), d=nkWechselDaten(e,state.objekt), bz=wx.ph==='auszug'?'aus':'ein';
  _wxVorlageAendern('„'+NK_WECHSEL_PHASEN[wx.ph]+'“ als Vorlage gespeichert. Du findest sie oben unter „Vorlage für Mieterwechsel“.',()=>{ wxVorlage()[wx.ph]=e.wechsel.L[wx.ph].map(p=>{ const q={x:p.x,b:p.b,n:p.n,h:p.h,a:p.a};
    if(p.d!==undefined){ q.b=p.d&&d[bz]?bz:''; q.n=q.b?Math.round((new Date(p.d)-new Date(d[bz]))/864e5):0; } return q; }); }); }
/* ---------- Termine & Wartung ---------- */
function wxTermineHtml(){ _wxObjekt(); return state.einheiten.map((e,ei)=>{ if(!e.wechsel) return ''; const alle=nkWechselPunkte(e,state.objekt,true); if(!alle.length) return '';
  const key=o=>e.id+':'+o.p.id, kurz=alle.filter(o=>!o.p.s||wx.eben.has(key(o))), eben=kurz.filter(o=>o.p.s).length, zeigen=wx.alle.has(e.id)?alle:kurz.slice(0,3+eben), rest=alle.filter(o=>!kurz.slice(0,3+eben).includes(o)), f=rest.filter(o=>o.p.s).length;
  return '<div class="wx-termine"><div class="wx-kopf"><h3>Mieterwechsel '+esc(e.name)+'</h3><button type="button" class="linklike" onclick="wxOeffne('+ei+',\''+(alle.find(o=>!o.p.s)||alle[0]).k+'\')">Checkliste öffnen</button></div>'+
    zeigen.map(o=>'<div class="wx-tz'+(o.p.s?' fertig':'')+'"><span class="wx-mut">'+_wxFrist(o.p,o.faellig)+'</span><label><input type="checkbox" '+(o.p.s?'checked':'')+' onchange="wxTerminHake('+ei+',\''+o.k+'\','+o.i+',this.checked)"><span class="wx-x">'+esc(o.p.x)+'</span></label><span class="wx-mut">'+NK_WECHSEL_PHASEN[o.k]+'</span></div>').join('')+
    (rest.length?'<button type="button" class="linklike wx-rest" onclick="wxTermineAlle('+ei+')">'+(wx.alle.has(e.id)?'weniger zeigen':rest.length+' weitere zeigen'+(f?' (davon '+f+' erledigt)':''))+'</button>':'')+'</div>'; }).join(''); }
function wxTermineAlle(ei){ const id=state.einheiten[ei].id; if(!wx.alle.delete(id)) wx.alle.add(id); renderTermine(); }
function wxTerminHake(ei, k, i, an){ const e=state.einheiten[ei], p=e.wechsel.L[k][i], key=e.id+':'+p.id; p.s=an?heute():''; if(an) wx.eben.add(key); else wx.eben.delete(key); commit(); wxZeige(); }
function wxUeberfaellig(){ return state.einheiten.reduce((s,e)=>s+nkWechselPunkte(e,state.objekt).filter(o=>o.faellig<=heute()).length,0); }
/* Offene Punkte für den Kalender-Export; stabile UID, damit ein erneuter Import aktualisiert. */
function wxKalender(){ return state.einheiten.flatMap(e=>nkWechselPunkte(e,state.objekt).map(o=>({uid:'wechsel-'+(state.objekt.id||0)+'-'+e.id+'-'+o.p.id,datum:o.faellig,bez:o.p.x+' ('+e.name+')',notiz:o.p.h}))); }
/* ---------- US-162: Namensschild. Maße in mm, Schrift Arimo wie in den PDFs ---------- */
const WX_PT=72/25.4;
function _wxSchildDaten(e){ if(!wx.S){ const g=_wxLesen(WX_SCHILD_KEY)||{}, z=(v,s)=>+v>0?+v:s, d=nkWechselDaten(e,state.objekt); wx.S={ n:((d.neu?d.neu.mieter:e.wechsel.nach)||'Name').split(/\s+(?:&|und)\s+/).join('\n'), b:z(g.b,70), h:z(g.h,25), a:Math.round(z(g.a,4)), r:g.r!==false }; } return wx.S; }
function wxSchildAuf(ei){ wx.schild=!wx.schild; wx.S=null; if(wx.schild&&!ensurePdfLib()) wx.schild=false; wxZeige('wx_schild'); }
let _wxMess=null;
function _wxSchildMass(){ const S=wx.S; if(!_wxMess){ _wxMess=neuesPdf(); _wxMess.setFont('Arimo','bold'); _wxMess.setFontSize(100); }
  const zeilen=S.n.normalize('NFC').split('\n').map(x=>x.trim()).filter(Boolean); return Object.assign(nkSchildMass(zeilen.map(t=>_wxMess.getTextWidth(t)/100),S.b,S.h,S.a),{zeilen}); }
function wxSchildPdf(){ const S=wx.S, r=_wxSchildMass(), d=neuesPdf(), mm=x=>x*WX_PT; if(!r.ok) return null; d.setFont('Arimo','bold'); d.setFontSize(r.g*WX_PT); d.setLineWidth(mm(.15)); d.setDrawColor(130); if(!S.r) d.setLineDashPattern([mm(1.5),mm(1.5)],0);
  for(let i=0;i<S.a;i++){ const n=i%r.proBlatt; if(i&&!n) d.addPage(); const x=10+(n%r.sp)*S.b, y=10+Math.floor(n/r.sp)*S.h; d.rect(mm(x),mm(y),mm(S.b),mm(S.h)); r.zeilen.forEach((t,j)=>d.text(t,mm(x+S.b/2),mm(y+r.grund[j]),{align:'center'})); } return d; }
function wxSchildSpeichern(){ const d=wxSchildPdf(); if(d) d.save('Namensschilder.pdf'); }
function _wxSchildHtml(e){ const S=_wxSchildDaten(e), zahl=(k,cap,min,max)=>_wxFeld(cap,'<input type="number" id="wx_s_'+k+'" min="'+min+'" max="'+max+'" value="'+S[k]+'" oninput="wxSchildSetze(\''+k+'\',this.value)">');
  setTimeout(wxSchildVorschau,0);
  return '<div class="wx-innen"><div class="wx-felder">'+_wxFeld('Name, je Zeile ein Eintrag','<textarea rows="3" id="wx_s_n" oninput="wxSchildSetze(\'n\',this.value)">'+esc(S.n)+'</textarea>')+zahl('b','Breite in mm',10,190)+zahl('h','Höhe in mm',5,277)+zahl('a','Anzahl',1,200)+
    _wxFeld('Schnittlinie','<select id="wx_s_r" onchange="wxSchildSetze(\'r\',this.value)"><option value="1"'+(S.r?' selected':'')+'>durchgezogen</option><option value="0"'+(S.r?'':' selected')+'>gestrichelt</option></select>')+'</div>'+
    '<div class="wx-vorschau" id="wx_vorschau"></div><p class="wx-mut" id="wx_s_info"></p><button type="button" class="btn-primary" id="wx_s_pdf" onclick="wxSchildSpeichern()">PDF herunterladen</button></div>'; }
function wxSchildSetze(k, v){ const S=wx.S; S[k]=k==='n'?v:k==='r'?v==='1':k==='a'?Math.floor(+v):+v; _wxSchreiben(WX_SCHILD_KEY,{b:S.b,h:S.h,a:S.a,r:S.r}); wxSchildVorschau(); }
function wxSchildVorschau(){ const box=document.getElementById('wx_vorschau'); if(!box||!wx.S) return; const S=wx.S, r=_wxSchildMass(), info=document.getElementById('wx_s_info'); document.getElementById('wx_s_pdf').disabled=!r.ok;
  if(!r.ok){ box.innerHTML=''; info.textContent=r.zuGross?'Das Schild passt nicht auf ein A4-Blatt (höchstens 190 × 277 mm).':'Bitte Name, Maße (mindestens 10 × 5 mm) und Anzahl (1 bis 200) angeben.'; return; }
  box.innerHTML='<svg width="'+S.b+'mm" height="'+S.h+'mm" viewBox="0 0 '+S.b+' '+S.h+'" role="img" aria-label="Vorschau Namensschild"><rect x=".1" y=".1" width="'+(S.b-.2)+'" height="'+(S.h-.2)+'" fill="#fff" stroke="#888" stroke-width=".2"/>'+r.zeilen.map((t,i)=>'<text x="'+S.b/2+'" y="'+r.grund[i]+'" text-anchor="middle" font-family="Arial,Helvetica,sans-serif" font-weight="bold" font-size="'+r.g+'">'+esc(t)+'</text>').join('')+'</svg>';
  info.textContent='Schriftgröße '+Math.round(r.g*WX_PT)+' pt, automatisch so groß wie möglich. '+S.a+(S.a===1?' Schild':' Schilder')+' auf '+r.blaetter+(r.blaetter===1?' Blatt':' Blättern')+' A4. Beim Drucken „100 %“ oder „Tatsächliche Größe“ wählen.'; }
/* Eingaben in offenen Formularen überstehen ein Neuzeichnen (z. B. wenn daneben ein Vertragsfeld geändert wird). */
function _wxEntwurf(box){ const v={}; box.querySelectorAll('form [id^="wx_"]').forEach(el=>{ v[el.id]=el.value; }); return ()=>Object.keys(v).forEach(id=>{ const el=document.getElementById(id); if(el&&el.closest('form')&&(!/^wx_e(text|hinweis|datum|tage|bezug)$/.test(id)||wx._edit===wx.edit+wx.ph+wx.auf+wx.vorlage)) el.value=v[id]; }); }
