/* view-interessenten.js – E-Mails an Mietinteressenten je Phase (US-164) mit eigenen Formularen als Anhang (US-168).
   Texte und Auswahl liegen im localStorage, die Dateien in einer eigenen IndexedDB. Beides gilt für alle Objekte und bleibt in
   diesem Browser. Daten von Interessenten speichert die App nicht. */
const IN_KEY='nekofix-interessenten', IN_LOESCHEN='Daten abgelehnter Interessenten löschen';
const inz={ ph:'besichtigung', ei:0, g:null, dateien:null, fehler:'' };
/* Gemerktes: {texte:{phase:Vorlage}, anhang:{phase:[Datei-Ids]}} */
function _inG(){ if(!inz.g){ const g=_wxLesen(IN_KEY), ob=x=>x&&typeof x==='object'&&!Array.isArray(x)?x:{}; inz.g={texte:ob(ob(g).texte),anhang:ob(ob(g).anhang)}; } return inz.g; }
function _inMerken(){ try{ localStorage.setItem(IN_KEY,JSON.stringify(_inG())); return true; }catch(e){ return false; } }
function inAuf(an, ei){ wx.inter=an; if(ei!=null) inz.ei=ei; if(an&&ui.current!==7) go(7); wxZeige(an?'in_zurueck':'in_knopf'); if(an&&!inz.dateien) _inLaden(); }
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
/* Inhalte bleiben im Speicher: Der Browser erlaubt das Teilen nur unmittelbar nach dem Klick. */
async function _inLaden(){ try{ inz.dateien=((await _inStore('readonly',s=>s.getAll()))||[]).sort((a,b)=>a.name.localeCompare(b.name,'de')); inz.fehler=''; }catch(e){ inz.dateien=[]; inz.fehler='Die Formularablage lässt sich in diesem Browser nicht öffnen. Im privaten Modus ist sie oft gesperrt.'; } if(wx.inter) wxZeige(); }
function _inAnhang(){ const ids=_inG().anhang[inz.ph]; return Array.isArray(ids)?(inz.dateien||[]).filter(d=>ids.includes(d.id)):[]; }
async function inAblegen(liste){ const fehler=[]; let neu=0; if(!inz.dateien) await _inLaden();
  for(const f of [...liste]){ const p=nkFormularPruefen(f.name,f.size); if(p.fehler){ fehler.push(f.name+': '+p.fehler); continue; }
    const da=inz.dateien.find(d=>d.name===f.name); if(da&&!confirm('„'+f.name+'“ gibt es schon. Durch die neue Datei ersetzen?')) continue;
    try{ const d={id:da?da.id:crypto.randomUUID(),name:f.name,typ:p.typ,groesse:f.size,daten:await f.arrayBuffer()}; await _inStore('readwrite',s=>s.put(d)); neu++;
      const a=_inG().anhang, l=Array.isArray(a[inz.ph])?a[inz.ph]:[]; if(!l.includes(d.id)) a[inz.ph]=l.concat(d.id); _inMerken(); }
    catch(e){ fehler.push(f.name+': Speichern hat nicht geklappt, vielleicht ist der Speicher des Browsers voll.'); } }
  if(neu&&navigator.storage&&navigator.storage.persist) navigator.storage.persist().catch(()=>{});
  await _inLaden(); if(fehler.length){ inz.fehler=fehler.join(' '); } wxZeige('in_datei_knopf'); }
function inAnhaengen(id, an){ const a=_inG().anhang, l=(Array.isArray(a[inz.ph])?a[inz.ph]:[]).filter(x=>x!==id); a[inz.ph]=an?l.concat(id):l; _inMerken(); wxZeige('in_d_'+id); }
async function inEntfernen(id){ const d=inz.dateien.find(x=>x.id===id); if(!d||!confirm('„'+d.name+'“ aus der Formularablage löschen? Das lässt sich nicht rückgängig machen.')) return;
  try{ await _inStore('readwrite',s=>s.delete(id)); const a=_inG().anhang; Object.keys(a).forEach(k=>{ if(Array.isArray(a[k])) a[k]=a[k].filter(x=>x!==id); }); _inMerken(); await _inLaden(); }catch(e){ inz.fehler='„'+d.name+'“ konnte nicht gelöscht werden.'; } wxZeige('in_datei_knopf'); }
function _inFile(d){ return new File([d.daten],d.name,{type:d.typ}); }
function _inHerunterladen(d){ const u=URL.createObjectURL(_inFile(d)), a=document.createElement('a'); a.href=u; a.download=d.name; document.body.appendChild(a); a.click(); a.remove(); setTimeout(()=>URL.revokeObjectURL(u),60000); }
function inOeffnen(id){ const d=inz.dateien.find(x=>x.id===id); if(d) _inHerunterladen(d); }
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
function _inAblageHtml(){ const an=_inAnhang().map(d=>d.id), l=inz.dateien;
  return '<div class="wp-box" ondragover="event.preventDefault()" ondrop="event.preventDefault();inAblegen(event.dataTransfer.files)"><h4>Deine Formulare</h4><p class="wx-mut">Lege hier eigene Vorlagen ab, zum Beispiel eine Selbstauskunft. Setze einen Haken bei allem, was in dieser Phase an die E-Mail soll.</p>'+
    (l==null?'<p class="wx-mut">Wird geladen …</p>':l.map(d=>'<div class="in-datei"><label class="wp-ck"><input type="checkbox" id="in_d_'+esc(d.id)+'" '+(an.includes(d.id)?'checked':'')+' onchange="inAnhaengen(\''+jsArg(d.id)+'\',this.checked)"><span>'+esc(d.name)+' <span class="wx-mut">'+_inGroesse(d.groesse)+'</span></span></label><button type="button" class="linklike" aria-label="'+esc(d.name)+' herunterladen" onclick="inOeffnen(\''+jsArg(d.id)+'\')">Herunterladen</button><button type="button" class="linklike" aria-label="'+esc(d.name)+' löschen" onclick="inEntfernen(\''+jsArg(d.id)+'\')">Löschen</button></div>').join(''))+
    '<p class="wx-rot" id="in_fehler" role="alert">'+esc(inz.fehler)+'</p><input type="file" id="in_datei" multiple hidden accept="'+Object.keys(NK_FORMULAR_TYPEN).map(x=>'.'+x).join(',')+'" onchange="inAblegen(this.files)"><button type="button" class="btn-ghost" id="in_datei_knopf" onclick="document.getElementById(\'in_datei\').click()">Formular hinzufügen</button>'+
    '<p class="wx-mut">Die Formulare gelten für alle Objekte und liegen nur in diesem Browser, nicht in der Objektdatei. Behalte deine Originale.</p></div>'; }
function inHtml(){ if(!state.einheiten[inz.ei]) inz.ei=0; const e=state.einheiten[inz.ei], mit=_inAnhang().length;
  return '<div class="wx-kopf"><h2>Texte für Interessenten</h2><button type="button" class="btn-ghost" id="in_zurueck" onclick="inAuf(false)">Zurück zu Mieter &amp; Vertrag</button></div>'+
    '<p class="wx-mut">Für den Inhalt deiner Texte und Formulare bist du selbst verantwortlich. Was du in welcher Phase fragen darfst, beschreibt die <a href="https://www.datenschutzkonferenz-online.de/media/oh/OH_Einholung_von_Selbstauskuenften_Mietinteressenten_V2.pdf" target="_blank" rel="noopener noreferrer">Orientierungshilfe der Datenschutzkonferenz</a>. NeKoFix speichert keine Daten von Interessenten.</p>'+
    '<div class="wx-phasen">'+Object.keys(NK_INTERESSENT).map(k=>'<button type="button" id="in_ph_'+k+'" aria-pressed="'+(k===inz.ph)+'" onclick="inPhase(\''+k+'\')"><b>'+NK_INTERESSENT[k].titel+'</b><span class="wx-mut">'+NK_INTERESSENT[k].wann+'</span></button>').join('')+'</div>'+
    '<div class="in-sp"><div><div class="wp-box">'+_wxFeld('Wohnung','<select id="in_ei" onchange="inWohnung(+this.value)">'+state.einheiten.map((x,i)=>'<option value="'+i+'"'+(i===inz.ei?' selected':'')+'>'+esc(x.name)+'</option>').join('')+'</select>')+'</div>'+_inAblageHtml()+
      (inz.ph==='absage'?'<div class="wp-box"><h4>Ans Löschen erinnern</h4>'+(e&&e.wechsel?'<div class="wx-felder" style="margin-top:8px">'+_wxFeld('Absage verschickt am','<input type="date" id="in_absage" value="'+heute()+'">')+'<button type="button" class="btn-ghost" onclick="inErinnern()">Erinnerung eintragen</button></div><p class="wx-rot" id="in_est" role="alert"></p><p class="wx-mut">Steht dann in der Checkliste von '+esc(e.name)+' und unter „Termine &amp; Wartung“.</p>':'<p class="wx-mut">Starte für diese Wohnung zuerst einen Mieterwechsel mit Checkliste. Dann kannst du hier eine Erinnerung eintragen.</p>')+'</div>':'')+
    '</div><div class="wp-box"><h4><label for="in_text">Text der E-Mail</label></h4><p class="wx-mut">Passe den Text an, er wird automatisch gespeichert. Wohnung, Adresse und dein Name werden bei anderen Wohnungen ausgetauscht.</p><textarea id="in_text" oninput="inTextGeaendert(this.value)">'+esc(_inText())+'</textarea><div class="wx-knoepfe" style="margin-top:10px"><button type="button" class="btn-primary" id="in_mail" onclick="inEmail()">'+(mit?'E-Mail mit Anhang ('+mit+')':'E-Mail öffnen')+'</button><button type="button" class="btn-ghost" onclick="inKopieren()">Text kopieren</button><button type="button" class="linklike" id="in_standard" '+(_inEigen()==null?'hidden':'')+' onclick="inStandard()">Standardtext wiederherstellen</button></div><p class="wx-mut" id="in_status" role="status"></p></div></div>'; }
