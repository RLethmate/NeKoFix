/* view-interessenten.js – E-Mails an Mietinteressenten je Phase (US-164) mit eigenen Formularen als Anhang (US-168).
   Die Formulare gelten für alle Objekte und liegen im Ordner „Formulare“ neben den Objektordnern (US-169). Safari und Firefox haben
   keinen Ordnerzugriff, dort liegen sie in einer eigenen IndexedDB. Texte und Auswahl stehen im localStorage.
   Daten von Interessenten speichert die App nicht. */
const IN_KEY='nekofix-interessenten', IN_LOESCHEN='Daten abgelehnter Interessenten löschen';
const inz={ ph:'besichtigung', ei:0, g:null, dateien:null, fehler:'', ordner:null, eltern:null, lage:'' };
/* inz.lage: 'browser' (kein Ordnerzugriff möglich), 'waehlen' (noch kein Ordner), 'gesperrt' (Zugriff nach Neustart nicht erteilt), 'ordner'. */
/* Gemerktes: {texte:{phase:Vorlage}, anhang:{phase:[Datei-Ids]}}. Im Ordner ist die Id der Dateiname. */
function _inG(){ if(!inz.g){ const g=_wxLesen(IN_KEY), ob=x=>x&&typeof x==='object'&&!Array.isArray(x)?x:{}; inz.g={texte:ob(ob(g).texte),anhang:ob(ob(g).anhang)}; } return inz.g; }
function _inMerken(){ try{ localStorage.setItem(IN_KEY,JSON.stringify(_inG())); return true; }catch(e){ return false; } }
function inAuf(an, ei){ wx.inter=an; if(ei!=null) inz.ei=ei; if(an&&ui.current!==7) go(7); wxZeige(an?'in_zurueck':'in_knopf'); if(an) _inLaden(); }
function _inWer(){ const e=state.einheiten[inz.ei]||state.einheiten[0]||{}, z=state.zahlung||{}; return {wohnung:e.name,adresse:state.objekt.addr,vermieter:z.empfaenger}; }
function _inEigen(){ const t=_inG().texte[inz.ph]; return typeof t==='string'?t:null; }
function _inText(){ const v=_inEigen(); return nkVorlageFuellen(v==null?nkInteressentText(inz.ph,_inAnhang().length):v,_inWer()); }
function _inStatus(t){ const s=document.getElementById('in_status'); if(s) s.textContent=t; }
function inPhase(ph){ inz.ph=ph; wxZeige('in_ph_'+ph); }
function inWohnung(ei){ inz.ei=ei; wxZeige('in_ei'); }
/* Speichert bei jeder Eingabe. Ist der Text wieder der Standard, gilt auch wieder der Standard. */
function inTextGeaendert(v){ const g=_inG(), t=nkVorlageBilden(v,_inWer()); if(t===nkInteressentText(inz.ph,_inAnhang().length)) delete g.texte[inz.ph]; else g.texte[inz.ph]=t; const ok=_inMerken();
  document.getElementById('in_standard').hidden=_inEigen()==null; _inStatus(ok?'Gespeichert.':'Der Text konnte in diesem Browser nicht gespeichert werden.'); }
function inStandard(){ if(!confirm('Deinen eigenen Text für diese Phase löschen und den Standardtext wiederherstellen?')) return; delete _inG().texte[inz.ph]; _inMerken(); wxZeige('in_text'); }
async function inKopieren(){ const t=document.getElementById('in_text'); let ok=false; try{ await navigator.clipboard.writeText(t.value); ok=true; }catch(e){ t.focus(); t.select(); }
  _inStatus(ok?'Kopiert. Du kannst den Text jetzt in deine E-Mail einfügen.':'Der Text ist markiert. Kopiere ihn bitte mit Cmd+C oder Strg+C.'); }
/* ---------- Formularablage ---------- */
function _inDb(){ return new Promise((res,rej)=>{ const r=indexedDB.open('nekofix-formulare',1); r.onupgradeneeded=()=>r.result.createObjectStore('f',{keyPath:'id'}); r.onsuccess=()=>res(r.result); r.onerror=()=>rej(r.error); }); }
async function _inStore(modus, tun){ const db=await _inDb(); try{ return await new Promise((res,rej)=>{ const t=db.transaction('f',modus), q=tun(t.objectStore('f')); t.oncomplete=()=>res(q.result); t.onerror=t.onabort=()=>rej(t.error); }); } finally{ db.close(); } }
const IN_ORDNER='Formulare', _inNfc=t=>String(t).normalize('NFC');
const _inSort=l=>l.sort((a,b)=>a.name.localeCompare(b.name,'de'));
const _inAlt=()=>_inStore('readonly',s=>s.getAll()).then(l=>l||[]);
/* Inhalte bleiben im Speicher: Der Browser erlaubt das Teilen nur unmittelbar nach dem Klick. */
async function _inLaden(){ const nr=inz.lauf=(inz.lauf||0)+1; let lage='browser', dateien=[], fehler='', ordner=null, eltern=null;
  try{
    if(!dokVerfuegbar()) dateien=await _inAlt();
    else { ordner=await _dokIdbGet('formulare')||null; eltern=ordner?null:await _dokIdbGet('eltern')||null;
      if(!ordner){ lage='waehlen'; dateien=await _inAlt(); }
      else if(!(await _dokPermStill(ordner))) lage='gesperrt';
      else { lage='ordner'; fehler=await _inUmziehen(ordner); const r=await _inOrdnerLesen(ordner); dateien=r.dateien; fehler=[fehler,r.fehler].filter(Boolean).join(' '); } } }
  catch(e){ fehler=e&&e.name==='NotFoundError'?'Der Ordner „'+IN_ORDNER+'“ wurde nicht gefunden. Wurde er verschoben oder umbenannt? Wähle ihn bitte neu.':'Die Formularablage lässt sich nicht öffnen'+(lage==='browser'?'. Im privaten Modus ist sie oft gesperrt.':': '+((e&&e.message)||e)); if(ordner) lage='waehlen'; }
  if(nr!==inz.lauf) return; Object.assign(inz,{lage,dateien:_inSort(dateien),fehler,ordner,eltern}); if(wx.inter) _inZeige(); }
/* Neu zeichnen, ohne beim Tippen den Cursor oder ein schon eingetragenes Absagedatum zu verlieren. */
function _inZeige(){ const t=document.activeElement, tippt=t&&t.id==='in_text', a=tippt?[t.selectionStart,t.selectionEnd]:null; const ab=_wxWert('in_absage'); wxZeige(tippt?'in_text':undefined); const f=document.getElementById('in_absage'); if(f&&ab) f.value=ab; if(a){ const n=document.getElementById('in_text'); if(n) n.setSelectionRange(a[0],a[1]); } }
async function _inOrdnerLesen(dir){ const dateien=[], fehler=[];
  for await(const [name,h] of dir.entries()){ if(h.kind!=='file'||/^[.~]/.test(name)) continue; const f=await h.getFile(), p=nkFormularPruefen(name,f.size); if(p.typ) dateien.push({id:name,name:name,typ:p.typ,groesse:f.size,daten:await f.arrayBuffer()}); else if(f.size>NK_FORMULAR_MAX) fehler.push(name+' ist größer als 10 MB und wird nicht angezeigt.'); }
  return {dateien,fehler:fehler.join(' ')}; }
/* Bisher im Browser abgelegte Formulare in den Ordner übernehmen. Erst nach geprüfter Kopie wird das Original im Browser gelöscht. */
async function _inUmziehen(dir){ let alt=[]; try{ alt=await _inAlt(); }catch(e){ return ''; } if(!alt.length) return ''; const fehler=[], da=(await _inOrdnerLesen(dir)).dateien, a=_inG().anhang;
  for(const d of alt){ try{ const hash=await nkDateiHash(new Blob([d.daten])); let name=null;
      for(const x of da) if(_inNfc(x.name)===_inNfc(d.name)&&(await nkDateiHash(new Blob([x.daten])))===hash) name=x.name;
      if(name==null){ name=await _dokSchreibeFrei(dir,_inNfc(d.name),new Blob([d.daten])); if((await nkDateiHash(await (await dir.getFileHandle(name)).getFile()))!==hash) throw new Error('Kopie stimmt nicht überein'); }
      Object.keys(a).forEach(k=>{ if(Array.isArray(a[k])) a[k]=a[k].map(x=>x===d.id?name:x); }); _inMerken(); await _inStore('readwrite',s=>s.delete(d.id)); }
    catch(e){ fehler.push(d.name+' konnte nicht in den Ordner übernommen werden und bleibt im Browser.'); } }
  return fehler.join(' '); }
/* Ordner einmal für alle Objekte festlegen: „Formulare“ liegt neben den Objektordnern. Der Browser kann von einem Objektordner aus
   nicht nach oben gehen, deshalb muss der übergeordnete Ordner einmal gewählt werden. */
async function _inOrdnerSetzen(gewaehlt){
  const istObjekt=async d=>{ try{ await d.getDirectoryHandle('Eingang'); await d.getDirectoryHandle('Belege'); return true; }catch(e){ return false; } };
  const melde=t=>{ inz.fehler=t; wxZeige('in_ordner_knopf'); };
  if(!(await _dokPerm(gewaehlt))) return melde('Kein Schreibzugriff auf den Ordner „'+gewaehlt.name+'“.');
  if(await istObjekt(gewaehlt)) return melde('„'+gewaehlt.name+'“ ist der Ordner eines einzelnen Objekts. Wähle bitte den Ordner darüber, in dem deine Objektordner liegen.');
  try{ const dir=_inNfc(gewaehlt.name)===IN_ORDNER?gewaehlt:await gewaehlt.getDirectoryHandle(IN_ORDNER,{create:true}); if(dir!==gewaehlt&&await istObjekt(dir)) return melde('Dort gibt es schon ein Objekt mit dem Ordner „'+IN_ORDNER+'“. Wähle bitte einen anderen Ordner.');
    await _dokIdbSet('formulare',dir); }catch(e){ return melde('Der Ordner „'+IN_ORDNER+'“ konnte nicht angelegt werden: '+((e&&e.message)||e)); }
  await _inLaden(); const k=document.getElementById('in_datei_knopf'); if(k) k.focus(); }
async function inOrdnerWaehlen(){ let h; try{ const start=_dokObjektRootCache[state.objekt.id]; h=await window.showDirectoryPicker(Object.assign({mode:'readwrite',id:'nekofix-formulare'},start?{startIn:start}:{})); }catch(e){ return; /* abgebrochen */ } await _inOrdnerSetzen(h); }
async function inOrdnerAnlegen(){ if(inz.eltern) await _inOrdnerSetzen(inz.eltern); }
async function inZugriff(){ if(await _dokPerm(inz.ordner)) await _inLaden(); else { inz.fehler='Ohne Zugriff auf den Ordner kann NeKoFix deine Formulare nicht anhängen.'; wxZeige('in_zugriff'); } }
function _inAnhang(){ const l=_inG().anhang[inz.ph], ids=Array.isArray(l)?l.map(_inNfc):[]; return (inz.dateien||[]).filter(d=>ids.includes(_inNfc(d.id))); }
function _inIds(ph){ const l=_inG().anhang[ph||inz.ph]; return Array.isArray(l)?l:[]; }
/* Ersetzte und gelöschte Dateien bleiben im Unterordner „Papierkorb“, denn dort können Originale des Nutzers liegen. */
async function _inWegwerfen(d){ await _dokVerschieben(inz.ordner,d.name,await inz.ordner.getDirectoryHandle('Papierkorb',{create:true}),d.name); }
async function inAblegen(liste){ const fehler=[], dateien=[...liste], imOrdner=inz.lage==='ordner'; let neu=0; if(!imOrdner&&inz.lage!=='browser'){ inz.fehler=inz.lage==='gesperrt'?'Erlaube zuerst den Zugriff auf den Ordner.':'Lege zuerst den Ordner für deine Formulare fest.'; wxZeige(); return; }
  for(const f of dateien){ const p=nkFormularPruefen(f.name,f.size); if(p.fehler){ fehler.push(f.name+': '+p.fehler); continue; }
    const da=inz.dateien.find(d=>_inNfc(d.name)===_inNfc(f.name)); if(da&&!confirm('„'+f.name+'“ gibt es schon. Durch die neue Datei ersetzen?')) continue;
    try{ const d={id:da?da.id:crypto.randomUUID(),name:_inNfc(f.name),typ:p.typ,groesse:f.size,daten:await f.arrayBuffer()};
      if(imOrdner){ if(!(await _dokPerm(inz.ordner))) throw new Error('kein Zugriff'); if(da) await _inWegwerfen(da); d.id=d.name=await _dokSchreibeFrei(inz.ordner,d.name,f); } else await _inStore('readwrite',s=>s.put(d));
      neu++; inz.dateien=inz.dateien.filter(x=>x!==da).concat(d); const l=_inIds().filter(x=>!da||_inNfc(x)!==_inNfc(da.id)); _inG().anhang[inz.ph]=l.concat(d.id); _inMerken(); }
    catch(e){ fehler.push(f.name+': Speichern hat nicht geklappt'+(imOrdner?'. Prüfe bitte den Ordner „'+IN_ORDNER+'“.':', vielleicht ist der Speicher des Browsers voll.')); } }
  if(neu&&!imOrdner&&navigator.storage&&navigator.storage.persist) navigator.storage.persist().catch(()=>{});
  await _inLaden(); if(fehler.length) inz.fehler=[inz.fehler].concat(fehler).filter(Boolean).join(' '); wxZeige('in_datei_knopf'); }
function inAnhaengen(i, an){ const d=inz.dateien[i]; if(!d) return; const l=_inIds().filter(x=>_inNfc(x)!==_inNfc(d.id)); _inG().anhang[inz.ph]=an?l.concat(d.id):l; _inMerken(); wxZeige('in_d_'+i); }
async function inEntfernen(i){ const d=inz.dateien[i], imOrdner=inz.lage==='ordner'; if(!d||!confirm(imOrdner?'„'+d.name+'“ löschen? Die Datei wandert in den Unterordner „Papierkorb“ im Ordner „'+IN_ORDNER+'“.':'„'+d.name+'“ aus der Formularablage löschen? Das lässt sich nicht rückgängig machen.')) return; let fehler='';
  try{ if(imOrdner){ if(!(await _dokPerm(inz.ordner))) throw new Error('kein Zugriff'); await _inWegwerfen(d); } else await _inStore('readwrite',s=>s.delete(d.id)); Object.keys(_inG().anhang).forEach(k=>{ _inG().anhang[k]=_inIds(k).filter(x=>_inNfc(x)!==_inNfc(d.id)); }); _inMerken(); }catch(e){ fehler='„'+d.name+'“ konnte nicht gelöscht werden.'; }
  await _inLaden(); if(fehler) inz.fehler=fehler; wxZeige('in_datei_knopf'); }
function _inFile(d){ return new File([d.daten],d.name,{type:d.typ}); }
function _inHerunterladen(d){ const u=URL.createObjectURL(_inFile(d)), a=document.createElement('a'); a.href=u; a.download=d.name; document.body.appendChild(a); a.click(); a.remove(); setTimeout(()=>URL.revokeObjectURL(u),60000); }
function inOeffnen(i){ const d=inz.dateien[i]; if(d) _inHerunterladen(d); }
/* ---------- E-Mail ----------
   Ein mailto-Link kann keine Dateien mitgeben. Mit Anhang deshalb über „Teilen“, sonst Dateien laden und E-Mail ohne Anhang öffnen. */
function _inMailto(betreff, text){ const f=document.createElement('iframe'); f.hidden=true; f.src='mailto:?subject='+encodeURIComponent(betreff)+'&body='+encodeURIComponent(text.replace(/\n/g,'\r\n')); document.body.appendChild(f); setTimeout(()=>f.remove(),3000); }
async function inEmail(){ const text=document.getElementById('in_text').value, wo=nkVorlageFuellen('{Wohnung}',_inWer()), betreff='Wohnung '+wo, l=_inAnhang(), files=l.map(_inFile);
  if(files.length&&navigator.canShare&&navigator.canShare({files,text,title:betreff})){
    try{ await navigator.share({files,text,title:betreff}); _inStatus('Weitergegeben. Prüfe in der E-Mail bitte Empfänger, Text und Anhang.'); return; }
    catch(e){ if(e&&e.name==='AbortError'){ _inStatus('Abgebrochen.'); return; } } }
  l.forEach(_inHerunterladen); _inMailto(betreff,text);
  _inStatus(l.length?'Dein Browser kann Dateien nicht direkt an die E-Mail anhängen. '+(l.length===1?'Das Formular liegt':'Die Formulare liegen')+' jetzt in deinen Downloads. Zieh '+(l.length===1?'es':'sie')+' bitte in die geöffnete E-Mail.':'Die E-Mail öffnet sich in deinem E-Mail-Programm. Falls nicht, kopiere den Text.'); }
/* Lösch-Erinnerung: sechs Monate nach der Absage, als Punkt der laufenden Checkliste (damit auch unter „Termine & Wartung“). */
function inErinnern(){ const e=state.einheiten[inz.ei], ab=_wxWert('in_absage'), s=document.getElementById('in_est'); if(!e||!e.wechsel) return; if(!nkDatum(ab)){ s.textContent='Bitte das Datum der Absage eintragen.'; return; }
  const l=e.wechsel.L.ein, bis=nkPlusTage(ab,180), text='Erinnerung zum Löschen am '+_wxDatum(bis)+' eingetragen.';
  _wxAendere(e,text,()=>{ const p=l.find(x=>x.x===IN_LOESCHEN&&!x.s); if(p) p.d=bis; else l.push({x:IN_LOESCHEN,b:'',n:0,h:NK_LOESCH_HINWEIS,a:'',id:++e.wechsel.nr,s:'',d:bis}); }); }
function _inGroesse(n){ return n<1048576?Math.max(1,Math.round(n/1024))+' KB':nkFmtZahl(Math.round(n/104857.6)/10)+' MB'; }
function _inOrdnerHtml(){ const waehlen=t=>'<button type="button" class="btn-ghost" id="in_ordner_knopf" onclick="inOrdnerWaehlen()">'+t+'</button>';
  if(inz.lage==='gesperrt') return '<p class="wx-mut">Nach einem Neustart des Browsers musst du den Zugriff auf den Ordner „'+esc(inz.ordner.name)+'“ einmal bestätigen.</p><button type="button" class="btn-ghost" id="in_zugriff" onclick="inZugriff()">Zugriff erlauben</button>';
  if(inz.lage==='waehlen') return '<p class="wx-mut">Die Formulare gelten für alle Objekte. Sie kommen in einen Ordner „'+IN_ORDNER+'“ direkt neben deinen Objektordnern. '+(inz.eltern?'':'Wähle dafür einmal den Ordner, in dem deine Objektordner liegen.')+'</p><div class="wx-knoepfe">'+(inz.eltern?'<button type="button" class="btn-ghost" onclick="inOrdnerAnlegen()">In „'+esc(inz.eltern.name)+'“ anlegen</button>':'')+waehlen(inz.eltern?'Anderen Ordner wählen':'Ordner wählen')+'</div>';
  return '<input type="file" id="in_datei" multiple hidden accept="'+Object.keys(NK_FORMULAR_TYPEN).map(x=>'.'+x).join(',')+'" onchange="inAblegen(this.files)"><button type="button" class="btn-ghost" id="in_datei_knopf" onclick="document.getElementById(\'in_datei\').click()">Formular hinzufügen</button>'+
    '<p class="wx-mut">'+(inz.lage==='ordner'?'Gilt für alle Objekte und liegt im Ordner „'+esc(inz.ordner.name)+'“ neben deinen Objektordnern. Du kannst Dateien auch direkt dort ablegen. <button type="button" class="linklike" id="in_ordner_knopf" onclick="inOrdnerWaehlen()">Ordner ändern</button>':'Gilt für alle Objekte. Dieser Browser erlaubt keinen Zugriff auf Ordner, deshalb liegen die Formulare nur im Browser. Behalte deine Originale.')+'</p>'; }
function _inAblageHtml(){ const an=_inAnhang(), l=inz.dateien;
  return '<div class="wp-box" ondragover="event.preventDefault()" ondrop="event.preventDefault();inAblegen(event.dataTransfer.files)"><h4>Deine Formulare</h4><p class="wx-mut">Lege hier eigene Vorlagen ab, zum Beispiel eine Selbstauskunft. Setze einen Haken bei allem, was in dieser Phase an die E-Mail soll.</p>'+
    (l==null?'<p class="wx-mut">Wird geladen …</p>':l.map((d,i)=>'<div class="in-datei"><label class="wp-ck"><input type="checkbox" id="in_d_'+i+'" '+(an.includes(d)?'checked':'')+' onchange="inAnhaengen('+i+',this.checked)"><span>'+esc(d.name)+' <span class="wx-mut">'+_inGroesse(d.groesse)+'</span></span></label><button type="button" class="linklike" aria-label="'+esc(d.name)+' herunterladen" onclick="inOeffnen('+i+')">Herunterladen</button><button type="button" class="linklike" aria-label="'+esc(d.name)+' löschen" onclick="inEntfernen('+i+')">Löschen</button></div>').join(''))+
    '<p class="wx-rot" id="in_fehler" role="alert">'+esc(inz.fehler)+'</p>'+(l==null?'':_inOrdnerHtml())+'</div>'; }
function inHtml(){ if(!state.einheiten[inz.ei]) inz.ei=0; const e=state.einheiten[inz.ei], mit=_inAnhang().length;
  return '<div class="wx-kopf"><h2>Texte für Interessenten</h2><button type="button" class="btn-ghost" id="in_zurueck" onclick="inAuf(false)">Zurück zu Mieter &amp; Vertrag</button></div>'+
    '<p class="wx-mut">Für den Inhalt deiner Texte und Formulare bist du selbst verantwortlich. Was du in welcher Phase fragen darfst, beschreibt die <a href="https://www.datenschutzkonferenz-online.de/media/oh/OH_Einholung_von_Selbstauskuenften_Mietinteressenten_V2.pdf" target="_blank" rel="noopener noreferrer">Orientierungshilfe der Datenschutzkonferenz</a>. NeKoFix speichert keine Daten von Interessenten.</p>'+
    '<div class="wx-phasen">'+Object.keys(NK_INTERESSENT).map(k=>'<button type="button" id="in_ph_'+k+'" aria-pressed="'+(k===inz.ph)+'" onclick="inPhase(\''+k+'\')"><b>'+NK_INTERESSENT[k].titel+'</b><span class="wx-mut">'+NK_INTERESSENT[k].wann+'</span></button>').join('')+'</div>'+
    '<div class="in-sp"><div><div class="wp-box">'+_wxFeld('Wohnung','<select id="in_ei" onchange="inWohnung(+this.value)">'+state.einheiten.map((x,i)=>'<option value="'+i+'"'+(i===inz.ei?' selected':'')+'>'+esc(x.name)+'</option>').join('')+'</select>')+'</div>'+_inAblageHtml()+
      (inz.ph==='absage'?'<div class="wp-box"><h4>Ans Löschen erinnern</h4>'+(e&&e.wechsel?'<div class="wx-felder" style="margin-top:8px">'+_wxFeld('Absage verschickt am','<input type="date" id="in_absage" value="'+heute()+'">')+'<button type="button" class="btn-ghost" onclick="inErinnern()">Erinnerung eintragen</button></div><p class="wx-rot" id="in_est" role="alert"></p><p class="wx-mut">Steht dann in der Checkliste von '+esc(e.name)+' und unter „Termine &amp; Wartung“.</p>':'<p class="wx-mut">Starte für diese Wohnung zuerst einen Mieterwechsel mit Checkliste. Dann kannst du hier eine Erinnerung eintragen.</p>')+'</div>':'')+
    '</div><div class="wp-box"><h4><label for="in_text">Text der E-Mail</label></h4><p class="wx-mut">Passe den Text an, er wird automatisch gespeichert. Wohnung, Adresse und dein Name werden bei anderen Wohnungen ausgetauscht.</p><textarea id="in_text" oninput="inTextGeaendert(this.value)">'+esc(_inText())+'</textarea><div class="wx-knoepfe" style="margin-top:10px"><button type="button" class="btn-primary" id="in_mail" onclick="inEmail()">'+(mit?'E-Mail mit Anhang ('+mit+')':'E-Mail öffnen')+'</button><button type="button" class="btn-ghost" onclick="inKopieren()">Text kopieren</button><button type="button" class="linklike" id="in_standard" '+(_inEigen()==null?'hidden':'')+' onclick="inStandard()">Standardtext wiederherstellen</button></div><p class="wx-mut" id="in_status" role="status"></p></div></div>'; }
