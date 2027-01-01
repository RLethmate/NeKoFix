/* NeKoFix – Dokumentenablage (US-109, US-131, US-138, US-141), klassisches Script (nach calc.js/
   core.js/view-*.js). Speichert Belege/Fotos in ECHTEN Ordnern (File System Access API, nur
   Chromium). Verzeichnis-Handles werden in IndexedDB persistiert. Kein Backend/Cloud.

   US-141 (Ralf, 2026-11-30): nur noch EIN Ablageschema – jedes Objekt hat seinen eigenen
   Objektordner (Handle in IndexedDB unter "objroot:<objektId>"). Der frühere global gewählte
   Ordner für alle Objekte (v1) entfiel ersatzlos (noch keine Nutzer mit realen Daten). Aufbau:
     <Objektordner>/NeKoFix-<Objekt>-<Jahr>.json   Objektdatei je Jahrgang
     <Objektordner>/Eingang/                       Belege zum Einlesen (US-138), Doppel in Eingang/Doppelt
     <Objektordner>/Kontoauszüge/                  importierte Kontoauszüge (US-193/196)
     <Objektordner>/Belege/<Jahr>/                 abgeheftete Belege (US-131/US-138)
     <Objektordner>/Papierkorb/                    gelöschte Dateien (US-139)
     <Objektordner>/<Einheit>/<Mieter>/<Jahr>/     Mieterdokumente (US-109)
   Daneben, für alle Objekte gemeinsam: Formulare/ (US-169, Handle unter "formulare", view-interessenten.js)
   Ralf-Vorgabe 2026-07-10: Jahr steht INNERHALB von Einheit/Mieter statt als oberste Ebene – die
   meisten Mietverhältnisse laufen über mehrere Jahre. */
let _dokObjektRootCache = {}; /* {[objektId]: FileSystemDirectoryHandle} */
function dokVerfuegbar(){ return typeof window.showDirectoryPicker === 'function'; }
/* US-145: Safari und Firefox haben keinen Ordnerzugriff. Statt stiller Lücken erscheint an jeder
   betroffenen Stelle derselbe Hinweis (ohne Unterbrechung). Außerhalb von Live zählt er mit, damit
   sichtbar wird, wie oft die Einschränkung im Alltag stört. */
let _ordnerHinweisAnzahl=0, _ordnerHinweisTimer=null;
function ordnerFehlt(was){
  if(dokVerfuegbar()) return false;
  _ordnerHinweisAnzahl++;
  const el=document.getElementById('ordner_hinweis'); if(!el) return true;
  const ua=navigator.userAgent, browser=/Firefox\//.test(ua)?'Firefox':(/Safari\//.test(ua)&&!/Chrom(e|ium)\//.test(ua)?'Safari':'Dieser Browser');
  document.getElementById('ordner_hinweis_text').innerHTML='<b>'+esc(was)+'</b><br>'+esc(browser)+' erlaubt NeKoFix keinen Zugriff auf Ordner. In Chrome, Edge oder Brave funktioniert es.'+
    (UMGEBUNG!=='live' ? '<br><span class="ordner-hinweis-zahl">Hinweis Nr. '+_ordnerHinweisAnzahl+' seit dem Öffnen der Seite</span>' : '');
  el.hidden=false; clearTimeout(_ordnerHinweisTimer); _ordnerHinweisTimer=setTimeout(function(){ el.hidden=true; }, 12000);
  return true;
}
function _dokIdb(){ return new Promise((res,rej)=>{ const r=indexedDB.open('nekofix-docs',1);
  r.onupgradeneeded=function(){ r.result.createObjectStore('h'); };
  r.onsuccess=function(){ res(r.result); }; r.onerror=function(){ rej(r.error); }; }); }
async function _dokIdbSet(k,v){ const db=await _dokIdb(); return new Promise((res,rej)=>{ const t=db.transaction('h','readwrite'); t.objectStore('h').put(v,k); t.oncomplete=function(){res();}; t.onerror=function(){rej(t.error);}; }); }
async function _dokIdbGet(k){ const db=await _dokIdb(); return new Promise((res,rej)=>{ const t=db.transaction('h','readonly'); const q=t.objectStore('h').get(k); q.onsuccess=function(){res(q.result);}; q.onerror=function(){rej(q.error);}; }); }
async function _dokPerm(h){ if(!h) return false; const o={mode:'readwrite'}; try{ if((await h.queryPermission(o))==='granted') return true; return (await h.requestPermission(o))==='granted'; }catch(e){ return false; } }
/* Nur abfragen, nie einen Rechte-Dialog auslösen – für stille Pfade ohne Nutzerklick (z. B. Zähler
   des Eingangs beim Öffnen eines Reiters). */
async function _dokPermStill(h){ if(!h) return false; try{ return (await h.queryPermission({mode:'readwrite'}))==='granted'; }catch(e){ return false; } }
/* US-141: Standard-Unterordner (Eingang, Belege, Papierkorb) anlegen, falls sie fehlen. */
async function _dokStandardOrdner(root){
  for(const segs of nkAblageStandardOrdner()){ let d=root; for(const s of segs){ d=await d.getDirectoryHandle(s,{create:true}); } }
}
/* ---------- Objektordner je Objekt (Ralf-Vorgabe 2026-07-08, seit US-141 einziges Schema) ---------- */
function _dokObjektRootKey(objektId){ return 'objroot:'+objektId; }
async function _dokObjektRootLaden(objektId){ try{ return (await _dokIdbGet(_dokObjektRootKey(objektId)))||null; }catch(e){ return null; } }
async function _dokObjektRootSetzen(objektId, handle){ await _dokIdbSet(_dokObjektRootKey(objektId), handle); }
/* Ralf-Vorgabe 2026-07-13: "Objekt löschen" fasst den verknüpften Dokumentenordner NICHT an (kein
   Papierkorb über die File System Access API verfügbar, removeEntry() löscht endgültig – s.
   objektLoeschen() in view-shell.js) – nur der Name für den Warnhinweis, kein Zugriff/Berechtigung
   nötig (reine Anzeige). */
/* US-173: Nach dem Löschen eines Objekts die Verknüpfung vergessen (Ordner und Dateien bleiben unberührt). Objekt-IDs werden
   wiederverwendet; ein neues Objekt würde sonst in den Ordner des gelöschten schreiben. */
async function dokObjektOrdnerVergessen(objektId, sicher){ if(!objektId || !sicher && objekte.some(d=>d.objekt&&d.objekt.id===objektId)) return;
  delete _dokObjektRootCache[objektId]; try{ await _dokIdbSet(_dokObjektRootKey(objektId), null); }catch(e){} }
/* US-173: Der Browser fragt nach einer Ordnerwahl mit eigenem, nicht änderbarem Text um Erlaubnis („Website kann …"). */
const DOK_ERLAUBNIS_TEXT=' Dein Browser fragt danach, ob diese Website den Ordner bearbeiten darf. Damit erlaubst du NeKoFix nur, dort auf deinem Rechner zu speichern – es wird nichts ins Internet übertragen.';
/* US-173: Datei in den Ordner schreiben, in dem die Objektordner liegen. null = nicht möglich, der Aufrufer weicht aus. */
async function dokInElternordner(dateiname, text){
  if(!dokVerfuegbar()) return null;
  try{ const eltern=await _dokIdbGet('eltern'); if(!eltern || !(await _dokPerm(eltern))) return null;
    const fh=await eltern.getFileHandle(dateiname,{create:true}), w=await fh.createWritable(); await w.write(text); await w.close(); return eltern.name;
  }catch(e){ return null; }
}
async function dokObjektOrdnerName(objektId){
  const cached = _dokObjektRootCache[objektId];
  if(cached) return cached.name;
  const h = await _dokObjektRootLaden(objektId);
  return h ? h.name : '';
}
/* Ralf-Fund 2026-07-09/2026-07-10: ein natives prompt()/confirm() VOR showDirectoryPicker() lässt
   die dafür nötige "User Activation" verstreichen (die Zeit, die der Nutzer zum Lesen/Tippen im
   blockierenden Dialog braucht) - der Picker öffnet sich danach lautlos nicht mehr ("da passiert
   nichts"). Reines Weglassen EINES Dialogs reicht nicht, da schon ein einziger blockierender Dialog
   davor genügt. Lösung: der Picker wird direkt aus einem eigenen, frischen Klick heraus aufgerufen
   (seitenintegrierte Dialoge mit "Weiter"-Button in view-shell.js, siehe openNamensDialog/
   openBestaetigDialog) statt nach einem nativen prompt()/confirm(). Dieser Helfer kapselt NUR
   Picker + Unterordner-Anlage (ohne Id-Cache) - für neuesObjekt(), wo die Objekt-ID laut Ralf-
   Vorgabe (Name zuerst) erst NACH der Ordnerauswahl entsteht. */
async function _dokOrdnerFuerNamenAnlegen(name){
  const ordnername=nkDokSegment(name||'Objekt');
  let eltern;
  try{ eltern=await window.showDirectoryPicker({mode:'readwrite'}); }catch(e){ return null; /* abgebrochen */ }
  if(!(await _dokPerm(eltern))){ alert('Kein Schreibzugriff auf den gewählten Ordner.'); return null; }
  let root;
  try{ root=await eltern.getDirectoryHandle(ordnername,{create:true}); }
  catch(e){ alert('Ordner „'+ordnername+'" konnte nicht angelegt werden: '+((e&&e.message)||e)); return null; }
  try{ await _dokStandardOrdner(root); }catch(e){ /* Unterordner entstehen sonst beim ersten Gebrauch */ }
  try{ await _dokIdbSet('eltern', eltern); }catch(e){ /* Vorschlag für „Formulare“ (US-169) und Ziel der Gesamtsicherung (US-173) */ }
  return { eltern:eltern, root:root, ordnername:ordnername };
}
/* US-175: Vor dem ERSTEN Schreiben in einen Ordner: liegt dort schon eine gleichnamige Objektdatei (etwa von einem gelöschten
   Objekt), nie still überschreiben, sondern fragen. true = schreiben. */
async function dokDateiFrei(root, dateiname){
  try{ await root.getFileHandle(dateiname); }catch(e){ if(e && e.name==='NotFoundError') return true; }
  return (await frageAuswahl('Objektdatei schon vorhanden', 'Im Ordner „'+root.name+'“ liegt bereits „'+dateiname+'“. Beim Ersetzen geht der Inhalt dieser Datei verloren. Willst du sie behalten, wähle einen anderen Namen. Öffnen kannst du sie über „Datei → Objekt öffnen“.',
    [{wert:'ersetzen',text:'Vorhandene Datei ersetzen'},{wert:'name',text:'Anderen Namen wählen',haupt:true}], 'name'))==='ersetzen';
}
/* US-180: Nummer eines anderen Jahrgangs desselben Objekts, dessen Ordner schon verknüpft ist, sonst 0. Jahrgänge teilen sich
   Nummer und Ordner. andere = alle Objekte außer daten. */
async function dokJahrgangId(daten, andere){
  if(!dokVerfuegbar()) return 0;
  for(const id of nkJahrgangIds(andere, daten)){ const root=_dokObjektRootCache[id] || await _dokObjektRootLaden(id);
    if(root && await _dokPerm(root)){ _dokObjektRootCache[id]=root; return id; } }
  return 0;
}
/* US-180: Das aktive Objekt hat keinen Ordner, ein anderer Jahrgang aber schon: dessen Ordner übernehmen. Eine vorhandene Datei
   desselben Jahres wird nur nach Zustimmung ersetzt. Liefert den Ordner oder null. */
async function dokJahrgangOrdnerUebernehmen(){
  const objekt=state.objekt, daten=snapshot(), id=await dokJahrgangId(daten, objekte.filter((d,i)=>i!==aktivIdx)); if(!id) return null;
  const root=_dokObjektRootCache[id]; if(!(await dokDateiFrei(root, nkObjektDateiname(daten))) || state.objekt!==objekt) return null;
  objekt.id=id; neuerVerlauf(); saveState(); return root; /* Rückgängig über den Nummernwechsel hinweg löste die Verknüpfung */
}
/* Liefert den Stammordner des übergebenen Objekts (mit Id-Cache); fragt beim allerersten Mal
   EINMALIG nach dem ÜBERGEORDNETEN Ordner (über den o. g. Helfer) und legt darin einen Unterordner
   mit dem Objektnamen an. Null bei Abbruch/fehlender Objekt-ID/fehlendem Browser-Support. Wird nur
   noch aus Kontexten aufgerufen, in denen dem Aufruf KEIN blockierender Dialog vorausgeht (Datei-
   Anhang-Buttons; speichernUnter() über den seitenintegrierten Namens-Dialog). */
async function dokObjektRootSicherstellen(objekt){
  if(!dokVerfuegbar() || !objekt || !objekt.id) return null;
  let root=_dokObjektRootCache[objekt.id] || await _dokObjektRootLaden(objekt.id);
  if(root){ _dokObjektRootCache[objekt.id]=root; return root; }
  if(objekt===state.objekt && (root=await dokJahrgangOrdnerUebernehmen())) return root; /* US-180 */
  const erg=await _dokOrdnerFuerNamenAnlegen(objekt.name||objekt.addr||'Objekt');
  if(!erg) return null;
  _dokObjektRootCache[objekt.id]=erg.root; await _dokObjektRootSetzen(objekt.id, erg.root);
  /* Der Browser liefert aus Sicherheitsgründen keinen absoluten Dateisystem-Pfad, nur Ordnernamen –
     daher als Orientierung die Namenskette statt eines echten Pfads. */
  alert('Ordner angelegt:\n'+nkPfadText(erg.eltern.name, erg.ordnername)+'\n\nDort liegen künftig die Belege und die Objektdatei dieses Objekts.');
  return erg.root;
}
/* Liefert den Objektordner des AKTUELLEN Objekts. promptWennFehlt=false: nie einen Dialog
   aufreißen (z. B. beim stillen Nachladen einer Dateiliste); true: bei Bedarf anlegen lassen
   (explizite Nutzeraktion). */
async function _dokBasisAktuell(promptWennFehlt){
  if(!state.objekt) return null;
  ensureObjektId();
  let root=_dokObjektRootCache[state.objekt.id] || await _dokObjektRootLaden(state.objekt.id);
  if(root){ _dokObjektRootCache[state.objekt.id]=root; return root; }
  return promptWennFehlt ? await dokObjektRootSicherstellen(state.objekt) : null;
}
/* US-141: einen BESTEHENDEN Ordner direkt als Objektordner verknüpfen (z. B. nach gelöschtem
   Browser-Speicher, Browser- oder Rechnerwechsel: Objektdatei aus dem Ordner öffnen, dann den
   Ordner wieder verknüpfen). Aufruf direkt aus einem Menü-Klick (User Activation für den Picker). */
async function dokObjektOrdnerVerknuepfen(){
  if(ordnerFehlt('Objektordner können hier nicht verknüpft werden.')) return false;
  if(!state.objekt) return false;
  ensureObjektId();
  let h;
  try{ h=await window.showDirectoryPicker({mode:'readwrite'}); }catch(e){ return false; /* abgebrochen */ }
  if(!(await _dokPerm(h))){ alert('Kein Schreibzugriff auf den Ordner „'+h.name+'".'); return false; }
  try{ await _dokStandardOrdner(h); }catch(e){ alert('Unterordner konnten nicht angelegt werden: '+((e&&e.message)||e)); return false; }
  _dokObjektRootCache[state.objekt.id]=h; await _dokObjektRootSetzen(state.objekt.id, h);
  alert('Objektordner verknüpft: „'+h.name+'"\n\nBelege und Kontoauszüge (.csv) zum Einlesen legst du dort in den Unterordner „Eingang".');
  if(typeof renderAll==='function') renderAll();
  eingangStatusAktualisieren();
  return true;
}
function _dokCtx(ei,mi){ const e=state.einheiten[ei], m=e&&e.mv[mi]; if(!m) return null;
  const jahr=(typeof objektJahr==='function')?objektJahr(snapshot()):'';
  return { segs:nkDokPfadObjekt(jahr, e.name, m.mieter), e:e, m:m }; }
/* Wirft statt still null zurückzugeben – Aufrufer bekommen so eine konkrete, im Alert anzeigbare
   Fehlermeldung statt des immer gleichen "konnte nicht speichern" (Ralf-Feedback 2026-07-08). */
async function _dokOrdner(basis, segs, create){
  if(!basis) throw new Error('Kein Dokumentenordner gewählt.');
  /* Ralf-Vorgabe 2026-08-06: Ordnernamen nennen statt des unpräzisen "Dokumentenordner" – basis.name
     ist der tatsächliche, vom Nutzer vergebene/gewählte Ordnername. */
  if(!(await _dokPerm(basis))) throw new Error('Kein Schreibzugriff auf den Ordner „'+(basis.name||'?')+'" – bitte Zugriff erneut erteilen.');
  let d=basis; for(const s of segs){ d=await d.getDirectoryHandle(s,{create:!!create}); } return d;
}
/* Liste der Dateien im Mieter-Ordner in den zugehörigen Container rendern. */
async function dokListe(ei,mi){ const ctx=_dokCtx(ei,mi); if(!ctx) return;
  const box=document.querySelector('.dok-liste[data-mid="'+ctx.m.id+'"]'); if(!box) return;
  if(!dokVerfuegbar()){ box.innerHTML='<span class="hint">Nur in Chrome/Edge/Brave verfügbar.</span>'; return; }
  const basis=await _dokBasisAktuell(false);
  if(!basis){ box.innerHTML='<span class="hint">Noch kein Objektordner verknüpft.</span>'; return; }
  try{ const dir=await _dokOrdner(basis,ctx.segs,false);
    const namen=[]; for await (const entry of dir.values()){ if(entry.kind==='file') namen.push(entry.name); } namen.sort();
    box.innerHTML = namen.length
      ? namen.map(nm=>'<div class="dok-item"><span>'+esc(nm)+'</span> <button type="button" class="linklike" onclick="dokOeffnen('+ei+','+mi+',\''+jsArg(encodeURIComponent(nm))+'\')">öffnen</button> <button type="button" class="row-del" title="Datei löschen" onclick="dokLoeschen('+ei+','+mi+',\''+jsArg(encodeURIComponent(nm))+'\')">×</button></div>').join('')
      : '<span class="hint">Noch keine Dateien in diesem Mieter-Ordner.</span>';
  }catch(e){ box.innerHTML='<span class="hint">Noch keine Dateien (Ordner wird beim ersten Upload angelegt).</span>'; }
}
/* Nach dem Render alle sichtbaren Dokument-Listen laden. */
function dokAutoLoad(){ if(!dokVerfuegbar()) return; document.querySelectorAll('.dok-liste[data-ei]').forEach(el=>{ dokListe(+el.dataset.ei, +el.dataset.mi); }); }
async function _dokSchreibe(ctx, file){
  const basis=await _dokBasisAktuell(true); if(!basis) throw new Error('Kein Dokumentenordner gewählt.');
  const dir=await _dokOrdner(basis,ctx.segs,true);
  const fh=await dir.getFileHandle(file.name,{create:true}); const w=await fh.createWritable(); await w.write(file); await w.close(); return file.name; }
async function dokUpload(ei,mi,fertig){
  if(ordnerFehlt('Dokumente können hier nicht abgelegt werden.')) return;
  const basis=await _dokBasisAktuell(true); if(!basis) return;
  const inp=document.createElement('input'); inp.type='file'; inp.multiple=true;
  inp.onchange=async function(){ const ctx=_dokCtx(ei,mi); const files=[...inp.files]; let ok=0;
    for(const f of files){ try{ await _dokSchreibe(ctx,f); ok++; }catch(e){ alert('Konnte „'+f.name+'“ nicht speichern: '+((e&&e.message)||e)); } }
    dokListe(ei,mi); if(ok&&fertig) fertig(); };
  inp.click(); }
async function dokOeffnen(ei,mi,encName){ const name=decodeURIComponent(encName); const ctx=_dokCtx(ei,mi);
  try{ const basis=await _dokBasisAktuell(false); const dir=await _dokOrdner(basis,ctx.segs,false); const fh=await dir.getFileHandle(name); const file=await fh.getFile();
    const url=URL.createObjectURL(file); window.open(url,'_blank'); setTimeout(()=>URL.revokeObjectURL(url),60000); }
  catch(e){ alert('Datei nicht gefunden – wurde sie evtl. außerhalb verschoben/gelöscht?'); } }
/* US-139: Mieterdokument in den Papierkorb verschieben (statt endgültig löschen); die Chronik-
   Verweise werden gemerkt und beim Wiederherstellen erneuert. */
async function dokLoeschen(ei,mi,encName){ const name=decodeURIComponent(encName);
  const ctx=_dokCtx(ei,mi); if(!ctx) return;
  let pkName='';
  try{ const basis=await _dokBasisAktuell(false);
    if(basis && !(await _dokPerm(basis))){ zeigeDokZugriffDialog(basis, {basis:basis, fn:function(){ return dokLoeschen(ei,mi,encName); }}); return; }
    const dir=await _dokOrdner(basis,ctx.segs,false);
    pkName=await _dokVerschieben(dir, name, await _papierkorbDir(basis), name);
  }catch(e){ pkName=''; }
  const chronik=[]; (ctx.m.chronik||[]).forEach((c,ci)=>{ if(c.dateien && c.dateien.indexOf(name)>=0){ chronik.push(ci); c.dateien=c.dateien.filter(x=>x!==name); } });
  const eintrag = pkName ? nkPapierkorbEintrag({ id:_papierkorbId(), typ:'dok', segs:ctx.segs, name:name, mvId:ctx.m.id, chronik:chronik, papierkorbName:pkName, geloeschtAm:new Date().toISOString().slice(0,10) }) : null;
  if(eintrag) store.addPapierkorb(eintrag); else if(typeof scheduleSave==='function') scheduleSave();
  dokListe(ei,mi); if(typeof renderMieterVertrag==='function') renderMieterVertrag();
  if(eintrag) zeigeRueckgaengig('„'+name+'" in den Papierkorb verschoben.', function(){ return papierkorbWiederherstellen(eintrag.id); });
}
/* US-109: Datei an einen Chronik-Eintrag anhängen (in den Mieter-Ordner schreiben + Namen merken). */
async function dokChronikAnhang(ei,mi,ci){
  if(ordnerFehlt('Dateien können hier nicht an die Chronik angehängt werden.')) return;
  const basis=await _dokBasisAktuell(true); if(!basis) return;
  const inp=document.createElement('input'); inp.type='file';
  inp.onchange=async function(){ const f=inp.files[0]; if(!f) return; const ctx=_dokCtx(ei,mi);
    try{ await _dokSchreibe(ctx,f); const c=(ctx.m.chronik||[])[ci]; if(c){ if(!c.dateien) c.dateien=[]; if(c.dateien.indexOf(f.name)<0) c.dateien.push(f.name); }
      if(typeof scheduleSave==='function') scheduleSave(); if(typeof renderMieterVertrag==='function') renderMieterVertrag(); }
    catch(e){ alert('Konnte „'+f.name+'“ nicht speichern: '+((e&&e.message)||e)); } };
  inp.click(); }
/* ---------- US-131: Belege für Kosten/Sonstige Ausgaben (objektbezogen, nicht mieterbezogen) ----------
   Eigener Zweig "Belege/<Zurechnungsjahr>" im selben Objekt-Stammordner wie oben (dieselbe
   Ordner-Wahl/Rechte-Prüfung über _dokBasisAktuell/_dokPerm/_dokOrdner), aber unabhängig vom
   Einheit/Mieter/Jahr-Zweig – eine Heizöl-Rechnung gehört keinem einzelnen Mieter. Anders als beim
   oben ungenutzten dokListe/dokAutoLoad-Muster steht hier, welche Belege zu welcher Position
   gehören, direkt im State (k.belege/a.belege, s. core.js) – nur das eigentliche Schreiben/Öffnen/
   Löschen der Datei läuft über das Dateisystem. */
/* Ralf-Feedback 2026-07-30: SHA-256-Hash einer Datei für die Duplikat-Erkennung (nkBelegDuplikat,
   calc.js). Reiner Browser-Helfer (Web Crypto API), kein Teil der reinen, getesteten Funktionen. */
async function nkDateiHash(file){
  const buf = await file.arrayBuffer();
  const digest = await crypto.subtle.digest('SHA-256', buf);
  return [...new Uint8Array(digest)].map(b => b.toString(16).padStart(2,'0')).join('');
}
/* US-138: Namen aller Dateien eines Ordners (für die Kollisionsprüfung nkFreierDateiname). */
async function _dokDateinamen(dir){ const namen=[]; for await (const [n,h] of dir.entries()){ if(h.kind==='file') namen.push(n); } return namen; }
/* US-138: Datei schreiben, ohne eine vorhandene zu überschreiben – liefert den tatsächlich
   verwendeten (ggf. um " (2)" ergänzten) Namen. */
async function _dokSchreibeFrei(dir, wunschName, inhalt){
  const name=nkFreierDateiname(wunschName, await _dokDateinamen(dir));
  const fh=await dir.getFileHandle(name,{create:true}); const w=await fh.createWritable(); await w.write(inhalt); await w.close();
  return name;
}
/* US-138: Datei verschieben = kopieren, Kopie per Hash prüfen, erst dann das Original löschen
   (FileSystemHandle.move() ist außerhalb des browsereigenen Speichers nicht verlässlich
   verfügbar; Kopieren + Löschen ist im Projekt bewährt, s. belegNamenAktualisieren). Schlägt die
   Prüfung fehl, wird die Kopie entfernt und das Original bleibt unangetastet. Liefert den
   Zielnamen. erwarteterHash optional (spart ein erneutes Lesen des Originals). */
async function _dokVerschieben(quellDir, name, zielDir, zielWunschName, erwarteterHash){
  const zielName=await _dokKopieren(await (await quellDir.getFileHandle(name)).getFile(), name, zielDir, zielWunschName, erwarteterHash);
  await quellDir.removeEntry(name);
  return zielName;
}
async function _dokKopieren(datei, name, zielDir, zielWunschName, erwarteterHash){
  const hash=erwarteterHash || await nkDateiHash(datei);
  const zielName=await _dokSchreibeFrei(zielDir, zielWunschName, datei);
  const kopie=await (await zielDir.getFileHandle(zielName)).getFile();
  if((await nkDateiHash(kopie))!==hash){ await zielDir.removeEntry(zielName).catch(()=>{}); throw new Error('Kopie von „'+name+'" stimmt nicht mit dem Original überein – Original bleibt liegen.'); }
  return zielName;
}
/* US-138: Wunsch-Dateiname eines Belegs. Neue Belege (schema 2) heißen
   "<Datum> <Lieferant> <Bezeichnung> <Betrag>.<ext>" (nkBelegDateinameNeu); ältere Belege behalten
   ihr Kürzel-Schema (nkBelegDateiname) – Ralf-Vorgabe 2026-11-30: vorhandene nicht umbenennen. */
function _belegWunschName(art, pos, beleg, belegIdx, jahr){
  if(beleg.schema===2){
    return nkBelegDateinameNeu({
      datum: beleg.belegdatum || (art==='ausgabe' ? pos.datum : '') || '',
      lieferant: beleg.lieferant || pos.dienstleister || '',
      bez: pos.bez || '',
      betrag: (beleg.betrag!=null && beleg.betrag!=='') ? beleg.betrag : pos.betrag,
      originalName: beleg.originalName || beleg.dateiname,
    });
  }
  return nkBelegDateiname({ zurechnungsjahr:jahr, laufendeNummer:pos.id, belegNr:belegIdx+1, bez:pos.bez, dienstleister:pos.dienstleister||'', betrag:pos.betrag, originalName:beleg.originalName||beleg.dateiname });
}
/* US-171: dieselbe Rechnung liegt schon in einer anderen Datei vor? Rückgabe: 'neu' | 'kopie' | null (abbrechen). */
async function _belegZwillingFragen(kosten, ausgaben, x, name){
  const z=nkBelegZwilling(kosten, ausgaben, x); if(!z) return 'neu';
  const w=await frageAuswahl('Rechnung schon abgelegt?', '„'+name+'“ hat denselben Betrag ('+eur(x.betrag)+') und dasselbe Datum ('+fmtDatum(x.datum)+') wie „'+z.dateiname+'“ bei „'+z.bez+'“.',
    [{wert:'kopie',text:'Dieselbe Rechnung: ablegen, aber nicht noch einmal zählen',haupt:true},{wert:'neu',text:'Andere Rechnung: zusätzlich zählen'},{wert:'abbruch',text:'Nicht ablegen'}], 'abbruch');
  return w==='abbruch'?null:w;
}
/* US-171: Ausgabe ist z. B. über den Kontoauszug schon angelegt? Rückgabe: ID, 'neu' oder null (abbrechen). */
async function _ausgabeZwillingFragen(ausgaben, x, name){
  const a=nkAusgabeZwilling((ausgaben||[]).filter(p=>!(p.belege||[]).length), { betrag:x.betrag, name:x.lieferant, datum:x.datum }); if(!a) return 'neu';
  const w=await frageAuswahl('Ausgabe schon erfasst?', 'Zu „'+name+'“ passt die vorhandene Ausgabe „'+(a.bez||'ohne Bezeichnung')+'“ ('+(a.dienstleister||'')+', '+eur(a.betrag)+(a.datum?', '+fmtDatum(a.datum):'')+').',
    [{wert:'zuordnen',text:'Beleg dieser Ausgabe zuordnen',haupt:true},{wert:'neu',text:'Neue Ausgabe anlegen'},{wert:'abbruch',text:'Nicht ablegen'}], 'abbruch');
  return w==='abbruch'?null:w==='neu'?'neu':a.id;
}
/* ===== US-172: eine Belegablage für alle Wege (Position, anderer Jahrgang, Eingang) =====
   belegeAblegen: Dateien des Nutzers. a = { j (Index in objekte), files, art, posId | neu (Vorlage einer neuen Ausgabe),
   umsatzId (US-150: Buchung der Jahresliste), posSetzen (Buchung an die Position binden) }.
   Rückgabe: { art, posId } der Position; posId fehlt, wenn nichts abgelegt wurde. */
const _belegDaten=j=>j===aktivIdx?snapshot():objekte[j];
async function belegeAblegen(a){
  const leer={ art:a.art, posId:a.posId };
  if(ordnerFehlt('Belege können hier nicht abgelegt werden.')) return leer;
  if(a.j===aktivIdx) ensureIds(); /* IDs müssen gesetzt sein, bevor sie in Ordner-/Dateinamen einfließen */
  else if(!objekte[a.j].objekt.id){ ensureObjektId(); _jahrgangAendern(a.j, x=>{ x.objekt.id=state.objekt.id; }); }
  /* Ralf-Vorgabe 2026-07-30: Belege liegen IMMER im Objekt-Stammordner (bei Bedarf selbstständig angelegt). */
  const basis=await dokObjektRootSicherstellen(_belegDaten(a.j).objekt); if(!basis) return leer;
  /* Ralf-Vorgabe 2026-08-06: Schreibzugriff SOFORT nach der Nutzeraktion prüfen, VOR Hash und Erkennung – sonst
     verstreicht die nötige "User Activation". Fehlt er, holt ein Dialog die Freigabe nach und wiederholt alles. */
  if(!(await _dokPerm(basis))){ zeigeDokZugriffDialog(basis, { basis:basis, fn:async()=>{ await belegeAblegen(a); renderAll(); } }); return leer; }
  let ziel={ art:a.art, posId:a.posId, neu:a.neu };
  for(const file of a.files){
    /* US-151: Werte aus PDF-Text bzw. XRechnung; Scans ohne Text bleiben leer. */
    let erkannt=null; try{ erkannt=await _belegInhaltErkennen(file); }catch(e){ erkannt=null; }
    const g=erkannt||{};
    const r=await _belegAblegen(Object.assign({}, a, ziel, { basis:basis, name:file.name, hash:await nkDateiHash(file), gelesen:g, datum:g.datum||nkDatumAusDateiname(file.name), quelle:'ablage',
      speichern:(dir,name)=>_dokSchreibeFrei(dir, name, file) }));
    if(r.status==='fehler') alert('Konnte „'+file.name+'" nicht speichern: '+r.grund);
    if(r.status!=='abgelegt') continue;
    if(ziel.neu) ziel={ art:r.art, posId:r.posId }; /* weitere Dateien gehören zur selben neuen Ausgabe */
    if(!g.datum && !g.lieferant && (g.betrag==null||g.betrag==='')) zeigeRueckgaengig('„'+file.name+'“: keine Werte lesbar (z. B. Scan). Bitte Betrag und Datum bei Bedarf eintragen.', null);
  }
  return { art:ziel.art, posId:ziel.posId };
}
/* Gemeinsamer Kern: prüfen, ablegen, eintragen. Zusätzlich zu oben: gelesen { betrag, datum, lieferant }, datum (Belegdatum),
   bestaetigt (Werte vom Nutzer geprüft), speichern(dir, wunschName) -> Dateiname. Vor dem Speichern wird nichts verändert. */
async function _belegAblegen(a){
  let { art, posId, neu }=a, kopie=false;
  const d=_belegDaten(a.j), objJahr=objektJahr(d), umsaetze=d.objekt.umsaetze||[], u=a.umsatzId!=null ? umsaetze.find(x=>x.id===a.umsatzId) : null;
  const gelesen=Object.assign({}, a.gelesen), abbruch={ status:'abbruch' };
  const dup=nkBelegDuplikat(d.kosten||[], d.ausgaben||[], a.hash);
  if(dup && !confirm('Diese Datei ist inhaltsgleich bereits als „'+dup.dateiname+'" bei „'+dup.bez+'" hinterlegt.\n\nTrotzdem zusätzlich ablegen?')) return abbruch;
  if(!dup){
    const w=await _belegZwillingFragen(d.kosten, d.ausgaben, gelesen, a.name); if(!w) return abbruch;
    kopie=w==='kopie';
    if(kopie){ if(neu){ const z=nkBelegZwilling(d.kosten, d.ausgaben, gelesen); art=z.art; posId=z.id; neu=null; } delete gelesen.betrag; } /* Kopie gehört zur schon erfassten Rechnung */
  }
  if(neu){ /* gibt es die Ausgabe schon, z. B. über den Kontoauszug oder von Hand? */
    const frei=(d.ausgaben||[]).filter(p=>!umsaetze.some(q=>u && q!==u && q.pos && q.pos.art==='ausgabe' && q.pos.id===p.id));
    const w=await _ausgabeZwillingFragen(frei, u ? { betrag:Math.abs(u.betrag), datum:u.datum, lieferant:u.name } : gelesen, a.name); if(!w) return abbruch;
    if(w!=='neu'){ posId=w; neu=null; }
  }
  if(u){ gelesen.lieferant=u.name||gelesen.lieferant||''; if((gelesen.betrag==null||gelesen.betrag==='') && !(u.belege||[]).length && !kopie) gelesen.betrag=Math.abs(+u.betrag||0); /* weiterer Beleg ohne lesbaren Betrag: offen lassen statt doppelt zählen (US-157) */ }
  if(neu) neu=Object.assign({}, neu, { id:_naechstePosId(d) });
  const pos=neu || ((art==='kosten'?d.kosten:d.ausgaben)||[]).find(p=>p.id===posId); if(!pos) return { status:'fehler', grund:'Position nicht mehr vorhanden' };
  const werte=nkBelegWerte(art, pos, gelesen, objJahr), jahr=art==='ausgabe' ? (werte.zurechnungsjahr||pos.zurechnungsjahr||objJahr) : objJahr;
  const beleg={ dateiname:'', jahr:jahr, angehaengtAm:heute(), schlussrechnung:false, hash:a.hash, originalName:a.name, schema:2, quelle:a.quelle, belegdatum:a.datum||'' };
  if(gelesen.lieferant) beleg.lieferant=gelesen.lieferant;
  if(gelesen.betrag!=null && gelesen.betrag!=='') beleg.betrag=+gelesen.betrag;
  try{ beleg.dateiname=await a.speichern(await _dokOrdner(a.basis, nkBelegPfad(jahr), true), _belegWunschName(art, pos, beleg, (pos.belege||[]).length, jahr)); }
  catch(e){ return { status:'fehler', grund:(e&&e.message)||String(e) }; }
  const key=a.hash||beleg.dateiname, eintrag={ art:art, posId:pos.id, neu:neu, werte:werte, bestaetigt:a.bestaetigt, beleg:beleg, umsatzId:u?u.id:null, key:key, posSetzen:a.posSetzen };
  if(a.j===aktivIdx){ nkBelegEintragen(state, eintrag); commit(); if(art==='kosten' && 'betrag' in werte){ finalizeVorjahrWennFertig(); renderVorjahrBanner(); } }
  else { _jahrgangAendern(a.j, x=>nkBelegEintragen(x, eintrag)); saveState(); }
  if(u) await umsatzGleicheAnbieten('umsatz:'+a.j+':'+u.id, key);
  return { status:'abgelegt', art:art, posId:pos.id, bez:pos.bez||'', dateiname:beleg.dateiname };
}
/* Kurzform für eine Position des aktiven Jahrgangs; dateien = eine Datei oder mehrere. */
async function belegHochladen(art, idx, dateien, umsatz){
  ensureIds(); const pos=art==='kosten' ? store.kosten(idx) : store.ausgabe(idx); if(!pos) return;
  return belegeAblegen({ j:aktivIdx, files:[].concat(dateien), art:art, posId:pos.id, umsatzId:umsatz?umsatz.id:null });
}
/* Ralf-Vorgabe 2026-08-06: Zugriffs-Dialog – zeigt den konkreten Ordnernamen und fordert die
   Freigabe aus einem frischen Klick auf "Zugriff erteilen" heraus erneut an (gültige User
   Activation, anders als der automatische Versuch in _dokPerm() mitten im Upload-Ablauf). Bei
   Erfolg wird der ursprünglich ausgelöste Upload automatisch wiederholt. */
let _dokZugriffRetry=null;
function zeigeDokZugriffDialog(basis, retry){
  _dokZugriffRetry = retry;
  const t=document.getElementById('dokzugriffdlg_text');
  if(t) t.textContent='Kein Schreibzugriff mehr auf den Ordner „'+((basis&&basis.name)||'?')+'" (kann z. B. nach einem Browser-Neustart passieren). Zugriff jetzt erneut erteilen?';
  const ov=document.getElementById('dokzugriffdlg_overlay'); if(ov) ov.hidden=false;
}
function closeDokZugriffDialog(){ const ov=document.getElementById('dokzugriffdlg_overlay'); if(ov) ov.hidden=true; _dokZugriffRetry=null; }
async function dokZugriffErteilen(){
  const retry=_dokZugriffRetry; if(!retry){ closeDokZugriffDialog(); return; }
  const ok = await _dokPerm(retry.basis);
  if(!ok){
    const t=document.getElementById('dokzugriffdlg_text');
    if(t) t.textContent='Zugriff weiterhin verweigert. Bitte in den Browser-Einstellungen (Website-Berechtigungen) prüfen, ob lokale Dateizugriffe für diese Seite blockiert sind.';
    return; /* Dialog offen lassen, damit der Hinweis sichtbar bleibt */
  }
  closeDokZugriffDialog();
  await retry.fn(); /* wiederholt den unterbrochenen Schritt */
}
/* Klick-Auswahl als Fallback zu Drag & Drop – eine oder mehrere Dateien auf einmal. */
function belegAuswaehlen(art, idx){
  if(ordnerFehlt('Belege können hier nicht abgelegt werden.')) return;
  const inp=document.createElement('input'); inp.type='file'; inp.multiple=true;
  inp.onchange=async function(){ await belegHochladen(art, idx, [...inp.files]);
    if(art==='ausgabe' && typeof renderAusgaben==='function') renderAusgaben();
    if(art==='kosten' && typeof renderKosten==='function') renderKosten(); };
  inp.click();
}
/* Drag & Drop einer/mehrerer Dateien auf eine BESTEHENDE Position. */
async function belegDrop(art, idx, ev){
  ev.preventDefault(); if(ev.currentTarget&&ev.currentTarget.classList) ev.currentTarget.classList.remove('drag-over');
  if(ordnerFehlt('Belege können hier nicht abgelegt werden.')) return;
  const files=(ev.dataTransfer&&ev.dataTransfer.files)?[...ev.dataTransfer.files]:[];
  await belegHochladen(art, idx, [...files]);
  if(art==='ausgabe' && typeof renderAusgaben==='function') renderAusgaben();
  if(art==='kosten' && typeof renderKosten==='function') renderKosten();
}
/* Ralf-Feedback 2026-07-30: die allgemeine Ablagefläche muss zwischen Kostenart (NK) und Sonstiger
   Ausgabe (steuerrelevant) unterscheiden können – analog zum "Ziel"-Dropdown beim CSV-Import
   (view-csv.js umsatzZielSelect). Statt sofort zu entscheiden, öffnet sich ein kleiner, seiten-
   integrierter Dialog mit derselben Ziel-Auswahl; erst danach wird der Beleg zugeordnet. */
let _belegZielPendingFiles = null, _belegZielUmsatz = null;
let _belegZielJahrgang=null; /* US-160: Index in objekte, wenn der Beleg in einen anderen Jahrgang gehört */
function openBelegZielDialog(files, umsatz, jahrgang){
  if(!files.length) return;
  _belegZielJahrgang = jahrgang!=null && jahrgang!==aktivIdx ? jahrgang : null;
  const kostenListe=_belegZielJahrgang===null ? state.kosten : (objekte[_belegZielJahrgang].kosten||[]);
  _belegZielUmsatz = umsatz||null;
  _belegZielPendingFiles = files;
  const opt=(v,t)=>'<option value="'+esc(v)+'">'+esc(t)+'</option>';
  let h = (umsatz ? opt('', '– bitte wählen –') : '')+opt('ausgabe', 'Sonstige Ausgabe (steuerrelevant, neu anlegen)');
  const kostenOptionen = kostenListe.filter(k=>umsatz||k.typ!=='heizung').map(k=>opt('kosten:'+k.id, k.bez)).join('');
  h += '<optgroup label="Kostenart">'+(_belegZielJahrgang===null?opt('kosten_neu','+ neue Kostenart …'):'')+kostenOptionen+'</optgroup>';
  const sel=document.getElementById('belegzieldlg_select'); if(sel){ sel.innerHTML=h; sel.value=umsatz?'':'ausgabe'; }
  const neuName=document.getElementById('belegzieldlg_neu_name'); if(neuName){ neuName.hidden=true; neuName.value=''; }
  const ov=document.getElementById('belegzieldlg_overlay'); if(ov) ov.hidden=false;
}
function closeBelegZielDialog(){ _belegZielPendingFiles=null; _belegZielUmsatz=null; const ov=document.getElementById('belegzieldlg_overlay'); if(ov) ov.hidden=true; }
function _belegZielDialogAuswahlGeaendert(){
  const sel=document.getElementById('belegzieldlg_select'), neuName=document.getElementById('belegzieldlg_neu_name');
  if(neuName) neuName.hidden = !sel || sel.value!=='kosten_neu';
}
async function _belegZielDialogWeiter(){
  const files=_belegZielPendingFiles; if(!files || !files.length){ closeBelegZielDialog(); return; }
  const sel=document.getElementById('belegzieldlg_select'); const val=sel?sel.value:'ausgabe';
  if(!val){ alert('Bitte wählen, wohin der Beleg gehört.'); return; }
  const umsatz=_belegZielUmsatz, j=_belegZielJahrgang!==null?_belegZielJahrgang:aktivIdx, objJahr=objektJahr(_belegDaten(j));
  const a={ j:j, files:[...files], art:'kosten', umsatzId:umsatz?umsatz.id:null, posSetzen:true };
  if(val==='ausgabe'){
    a.art='ausgabe'; a.neu=Object.assign(nkAusgabeNeu(objJahr), { herkunft:'beleg' }, umsatz
      ? { bez:umsatz.zweck||umsatz.name||'', dienstleister:umsatz.name||'', datum:umsatz.datum||'', betrag:Math.abs(umsatz.betrag), zurechnungsjahr:umsatz.jahr||objJahr }
      : Object.assign(nkDateiVorschlagAusName(files[0].name, objJahr), nkDatumAusDateiname(files[0].name) ? { vorschlag:{ datum:true } } : {}));
  } else if(val==='kosten_neu'){
    const name=((document.getElementById('belegzieldlg_neu_name')||{}).value||'').trim();
    if(!name){ alert('Bitte einen Namen für die neue Kostenart eingeben.'); return; }
    store.addKostenOben(name); ensureIds();
    a.posId=(state.kosten.find(k=>k.bez===name)||{}).id;
  } else a.posId=+val.slice(7);
  closeBelegZielDialog();
  const r=await belegeAblegen(a);
  if(umsatz || j!==aktivIdx){ renderAll(); return; }
  const idx=(r.art==='kosten'?state.kosten:state.ausgaben).findIndex(p=>p.id===r.posId); if(idx>=0) belegZeileAufblinken(r.art, idx);
}
/* Ralf-Feedback 2026-07-30: Aufblinken + Hinscrollen zur Zielzeile, damit sichtbar wird, wohin ein
   über die allgemeine Ablagefläche zugeordneter Beleg gelandet ist. Bei Kostenarten wird die
   Detailkarte gleich mit aufgeklappt (sonst wäre der neue Beleg-Chip unsichtbar). */
function belegZeileAufblinken(art, idx){
  /* US-135: Kostenarten leben im Reiter "Kosten" (Step 3), Sonstige Ausgaben seit dem Reiter-Split
     im Reiter "Steuer & Belege" (Step 11) – das Ziel des Beleg-Zieldialogs kann in einem anderen
     Reiter liegen als dem, in dem gerade importiert/abgelegt wurde. In dem Fall erst dorthin
     wechseln (go() rendert dabei automatisch mit), sonst reicht ein gezielter Re-Render. */
  const zielStep = art==='kosten' ? 3 : 11;
  if(art==='kosten'){ const k=state.kosten[idx]; if(k) ui.expandedKosten.add(k.id); }
  /* Sonstige Ausgaben stehen in einem einklappbaren <details> (Ralf-Feedback 2026-07-30) – ohne
     dieses Aufklappen wäre die Zielzeile zwar im DOM, aber unsichtbar und das Aufblinken liefe ins
     Leere. Seit Ralf-Vorgabe 2026-08-06 (Beleg-Aufklapper je Zeile, analog Kosten) zusätzlich die
     Zeile selbst aufklappen, sonst wäre der neue Beleg-Chip im Detailbereich unsichtbar. */
  if(art==='ausgabe'){ ensureIds(); const a=state.ausgaben[idx]; if(a) ausgabeOeffnen(a.id); }
  else if(ui.current !== zielStep) go(zielStep);
  else if(typeof renderKosten==='function') renderKosten();
  setTimeout(function(){
    const el=document.getElementById(art==='kosten' ? 'krow-'+idx : 'arow-'+idx);
    if(!el) return;
    el.scrollIntoView({behavior:'smooth', block:'center'});
    el.classList.add('beleg-aufblink');
    setTimeout(function(){ el.classList.remove('beleg-aufblink'); }, 1600);
  }, 60);
}
async function belegDropNeu(ev){
  ev.preventDefault(); if(ev.currentTarget&&ev.currentTarget.classList) ev.currentTarget.classList.remove('drag-over');
  if(ordnerFehlt('Belege können hier nicht abgelegt werden.')) return;
  const files=(ev.dataTransfer&&ev.dataTransfer.files)?[...ev.dataTransfer.files]:[];
  openBelegZielDialog(files);
}
/* Ralf-Feedback 2026-07-30: Klick auf die allgemeine Ablagefläche soll wie bei den einzelnen
   Beleg-Dropzones (belegAuswaehlen) einen Datei-Auswahldialog öffnen, statt nur auf Drag & Drop zu
   reagieren. */
function belegAuswaehlenNeu(){
  if(ordnerFehlt('Belege können hier nicht abgelegt werden.')) return;
  const inp=document.createElement('input'); inp.type='file'; inp.multiple=true;
  inp.onchange=function(){ openBelegZielDialog([...inp.files]); };
  inp.click();
}
/* Objekt-Stammordner NUR lesen (nie einen Dialog aufreißen) – für die reinen Lesepfade unten. */
async function _belegBasisVorhanden(){
  if(!state.objekt || !state.objekt.id) return null;
  return _dokObjektRootCache[state.objekt.id] || await _dokObjektRootLaden(state.objekt.id) || null;
}
async function belegOeffnen(art, idx, belegIdx){
  const pos = art==='kosten' ? store.kosten(idx) : store.ausgabe(idx);
  const beleg = pos && pos.belege && pos.belege[belegIdx]; if(beleg) await belegDateiOeffnen(state.objekt, beleg);
}
async function belegDateiOeffnen(objekt, beleg){ /* US-160: auch für andere Jahrgänge */
  try{
    const basis=objekt.id ? (_dokObjektRootCache[objekt.id] || await _dokObjektRootLaden(objekt.id)) : await _belegBasisVorhanden();
    const dir=await _dokOrdner(basis, nkBelegPfad(beleg.jahr), false);
    const fh=await dir.getFileHandle(beleg.dateiname); const file=await fh.getFile();
    const url=URL.createObjectURL(file); window.open(url,'_blank'); setTimeout(()=>URL.revokeObjectURL(url),60000);
  }catch(e){ alert('Datei nicht gefunden – wurde sie evtl. außerhalb verschoben/gelöscht?'); }
}
/* US-139: Löschen verschiebt die Datei in <Objektordner>/Papierkorb/ (kein endgültiges Löschen,
   die File System Access API kennt keinen System-Papierkorb). Statt einer Rückfrage gibt es danach
   „Rückgängig". Ist die Datei nicht mehr auffindbar (extern verschoben), wird nur die Referenz
   entfernt – wie bisher, ohne Absturz. */
async function belegLoeschen(art, idx, belegIdx){
  const pos = art==='kosten' ? store.kosten(idx) : store.ausgabe(idx);
  const beleg = pos && pos.belege && pos.belege[belegIdx]; if(!beleg) return;
  let pkName='';
  try{
    const basis=await _belegBasisVorhanden();
    if(basis && !(await _dokPerm(basis))){ zeigeDokZugriffDialog(basis, {basis:basis, fn:function(){ return belegLoeschen(art, idx, belegIdx); }}); return; }
    const dir=await _dokOrdner(basis, nkBelegPfad(beleg.jahr), false);
    pkName=await _dokVerschieben(dir, beleg.dateiname, await _papierkorbDir(basis), beleg.dateiname, beleg.hash);
  }catch(e){ pkName=''; }
  ensureIds();
  const eintrag = pkName ? nkPapierkorbEintrag({ id:_papierkorbId(), typ:'beleg', art:art, posId:pos.id, bez:pos.bez, beleg:nkClone(beleg), papierkorbName:pkName, geloeschtAm:new Date().toISOString().slice(0,10) }) : null;
  store.removeBeleg(art, idx, belegIdx);
  if(eintrag) store.addPapierkorb(eintrag);
  _belegNeuZeichnen(art);
  if(eintrag) zeigeRueckgaengig('„'+beleg.dateiname+'" in den Papierkorb verschoben.', function(){ return papierkorbWiederherstellen(eintrag.id); });
  else zeigeRueckgaengig('Verweis auf „'+beleg.dateiname+'" entfernt (Datei war nicht mehr im Ordner).', null);
}
function _belegNeuZeichnen(art){
  if(art==='ausgabe' && typeof renderAusgaben==='function') renderAusgaben();
  if(art==='kosten' && typeof renderKosten==='function') renderKosten();
  if(typeof renderPapierkorb==='function') renderPapierkorb();
}
function belegSchlussrechnung(art, idx, belegIdx){
  store.toggleSchlussrechnung(art, idx, belegIdx);
  if(art==='ausgabe' && typeof renderAusgaben==='function') renderAusgaben();
  if(art==='kosten' && typeof renderKosten==='function') renderKosten();
}
/* Ralf-Feedback 2026-07-30: vorher bekam ein Beleg seinen Kürzel-Namen NUR einmalig beim Ablegen –
   wurden Dienstleister/Betrag/Zurechnungsjahr DANACH ausgefüllt oder geändert, blieb der alte,
   weniger aussagekräftige Name stehen. Diese Funktion benennt alle Belege einer Position auf den
   aktuell zutreffenden Namen um (Datei lesen, unter neuem Namen schreiben, alte entfernen) und wird
   aus den Feld-Änderungshandlern in view-kosten.js aufgerufen, sobald sich einer der drei Werte
   ändert. Läuft still im Hintergrund; eine nicht mehr auffindbare Datei wird übersprungen statt
   den Namen im State zu verwerfen (US-109-Muster: Datei-Ordner-Trennung bleibt tolerant). */
async function belegNamenAktualisieren(art, idx){
  if(!dokVerfuegbar()) return;
  const pos = art==='kosten' ? store.kosten(idx) : store.ausgabe(idx);
  if(!pos || !pos.belege || !pos.belege.length) return;
  const basis = await _belegBasisVorhanden(); if(!basis) return;
  const jahrAktuell = art==='ausgabe' ? (pos.zurechnungsjahr||objektJahr(snapshot())) : objektJahr(snapshot());
  let geaendert=false;
  for(let i=0;i<pos.belege.length;i++){
    const beleg=pos.belege[i];
    const altesJahr=beleg.jahr||jahrAktuell;
    const neuerName=_belegWunschName(art, pos, beleg, i, jahrAktuell);
    /* schema 2 kann durch den Kollisionszähler " (2)" tragen – gleicher Kern gilt als unverändert. */
    const kernGleich = beleg.dateiname===neuerName || (beleg.schema===2 && beleg.dateiname.replace(/ \(\d+\)(\.[^.]+)?$/,'$1')===neuerName);
    if(kernGleich && altesJahr===jahrAktuell) continue; /* nichts zu tun */
    try{
      const altDir=await _dokOrdner(basis, nkBelegPfad(altesJahr), false);
      const neuDir=await _dokOrdner(basis, nkBelegPfad(jahrAktuell), true);
      let zielName;
      if(beleg.schema===2){
        /* Kollisionsfrei verschieben; die eigene, noch vorhandene Datei zählt nicht als Kollision. */
        const datei=await (await altDir.getFileHandle(beleg.dateiname)).getFile();
        const andere=(await _dokDateinamen(neuDir)).filter(n=>!(altesJahr===jahrAktuell && n===beleg.dateiname));
        zielName=nkFreierDateiname(neuerName, andere);
        if(zielName===beleg.dateiname && altesJahr===jahrAktuell) continue;
        const fh=await neuDir.getFileHandle(zielName,{create:true}); const w=await fh.createWritable(); await w.write(datei); await w.close();
        await altDir.removeEntry(beleg.dateiname).catch(()=>{});
      } else {
        const datei=await (await altDir.getFileHandle(beleg.dateiname)).getFile();
        const neuFh=await neuDir.getFileHandle(neuerName,{create:true});
        const w=await neuFh.createWritable(); await w.write(datei); await w.close();
        await altDir.removeEntry(beleg.dateiname).catch(()=>{});
        zielName=neuerName;
      }
      beleg.dateiname=zielName; beleg.jahr=jahrAktuell; geaendert=true;
    }catch(e){ /* Datei extern verschoben/gelöscht - Name im State bewusst unangetastet lassen */ }
  }
  if(geaendert){ if(typeof scheduleSave==='function') scheduleSave();
    if(art==='ausgabe' && typeof renderAusgaben==='function') renderAusgaben();
    if(art==='kosten' && typeof renderKosten==='function') renderKosten(); }
}
/* Entprellt (600 ms), damit nicht jeder einzelne Tastenanschlag im Dienstleister-/Betragsfeld
   sofort eine Datei-Umbenennung auf der Platte auslöst – erst wenn kurz Ruhe ist, wird umbenannt. */
let _belegRenameTimer={};
function belegNamenAktualisierenDebounced(art, idx){
  const key=art+':'+idx;
  clearTimeout(_belegRenameTimer[key]);
  _belegRenameTimer[key]=setTimeout(function(){ belegNamenAktualisieren(art, idx); }, 600);
}

/* ---------- US-139: Papierkorb ----------
   Gelöschte Belege/Mieterdokumente liegen in <Objektordner>/Papierkorb/; die Einträge (wohin die
   Datei zurückgehört) stehen im Jahrgang (state.papierkorb). Wiederherstellen bringt die Datei an
   ihren Platz zurück; existiert die Position nicht mehr, geht ein Beleg zurück in den Eingang.
   Endgültig gelöscht wird nur über „Papierkorb leeren…" mit Bestätigung. */
async function _papierkorbDir(root){ let d=root; for(const s of nkAblagePfad('papierkorb')) d=await d.getDirectoryHandle(s,{create:true}); return d; }
function _papierkorbId(){ return Date.now().toString(36)+'-'+Math.random().toString(36).slice(2,7); }
async function papierkorbWiederherstellen(id){
  const e=(state.papierkorb||[]).find(x=>x.id===id); if(!e) return;
  const root=await _belegBasisVorhanden();
  if(!root){ alert('Kein Objektordner verknüpft – Wiederherstellen nicht möglich.'); return; }
  if(!(await _dokPerm(root))){ zeigeDokZugriffDialog(root, {basis:root, fn:function(){ return papierkorbWiederherstellen(id); }}); return; }
  try{
    const pk=await _papierkorbDir(root);
    if(e.typ==='beleg'){
      const ziel=nkPapierkorbZiel(e, snapshot());
      if(ziel){
        const dir=await _dokOrdner(root, nkBelegPfad(e.beleg.jahr), true);
        const name=await _dokVerschieben(pk, e.papierkorbName, dir, e.beleg.dateiname, e.beleg.hash);
        store.addBeleg(ziel.art, ziel.idx, Object.assign(nkClone(e.beleg), { dateiname:name }));
        if(ziel.art==='kosten') store.setKostenFeld(ziel.idx,'verfuegbar','vorhanden'); else store.setAusgabeFeld(ziel.idx,'verfuegbar','vorhanden');
        store.removePapierkorb(id); _belegNeuZeichnen(ziel.art);
      } else {
        const name=await _dokVerschieben(pk, e.papierkorbName, await _eingangDir(root,true), e.beleg.originalName||e.beleg.dateiname, e.beleg.hash);
        store.removePapierkorb(id); if(typeof renderPapierkorb==='function') renderPapierkorb(); eingangStatusAktualisieren();
        alert('Die Position „'+(e.bez||'')+'" gibt es nicht mehr. Der Beleg liegt wieder im Eingang („'+name+'") und kann neu abgeheftet werden.');
      }
    } else {
      let dir=root; for(const sg of e.segs) dir=await dir.getDirectoryHandle(sg,{create:true});
      const name=await _dokVerschieben(pk, e.papierkorbName, dir, e.name);
      state.einheiten.forEach(ein=>(ein.mv||[]).forEach(m=>{ if(m.id!==e.mvId) return; (e.chronik||[]).forEach(ci=>{ const c=(m.chronik||[])[ci]; if(c){ if(!c.dateien) c.dateien=[]; if(c.dateien.indexOf(name)<0) c.dateien.push(name); } }); }));
      store.removePapierkorb(id);
      if(typeof renderMieterVertrag==='function') renderMieterVertrag();
      if(typeof renderPapierkorb==='function') renderPapierkorb();
    }
  }catch(err){ alert('Wiederherstellen fehlgeschlagen: '+((err&&err.message)||err)+'\n\nDie Datei bleibt im Papierkorb.'); }
}
async function papierkorbOeffnen(id){
  const e=(state.papierkorb||[]).find(x=>x.id===id); if(!e) return;
  try{ const root=await _belegBasisVorhanden(); const f=await (await (await _papierkorbDir(root)).getFileHandle(e.papierkorbName)).getFile();
    const url=URL.createObjectURL(f); window.open(url,'_blank'); setTimeout(()=>URL.revokeObjectURL(url),60000); }
  catch(err){ alert('Datei nicht gefunden – wurde sie evtl. außerhalb verschoben/gelöscht?'); }
}
/* Endgültig löschen – nur die Einträge DIESES Jahrgangs; Dateien anderer Jahrgänge im selben
   Papierkorb-Ordner bleiben unangetastet. */
async function papierkorbLeeren(){
  const liste=state.papierkorb||[]; if(!liste.length) return;
  if(!confirm(liste.length+' Datei(en) aus dem Papierkorb dieses Jahrgangs endgültig löschen?\n\nDas kann nicht rückgängig gemacht werden.')) return;
  const root=await _belegBasisVorhanden();
  if(root){ if(!(await _dokPerm(root))) return;
    const pk=await _papierkorbDir(root); for(const e of liste){ await pk.removeEntry(e.papierkorbName).catch(()=>{}); } }
  store.leerePapierkorb(); if(typeof renderPapierkorb==='function') renderPapierkorb();
}
/* Kurzer Hinweis unten mit „Rückgängig" (10 s). fn=null: nur Hinweis. */
let _rueckgaengigTimer=null, _rueckgaengigFn=null;
function zeigeRueckgaengig(text, fn){
  const el=document.getElementById('undo_toast'); if(!el) return;
  _rueckgaengigFn=fn;
  document.getElementById('undo_toast_text').textContent=text;
  document.getElementById('undo_toast_btn').hidden=!fn;
  el.hidden=false; clearTimeout(_rueckgaengigTimer);
  _rueckgaengigTimer=setTimeout(function(){ el.hidden=true; _rueckgaengigFn=null; }, 10000);
}
async function rueckgaengigAusfuehren(){
  const fn=_rueckgaengigFn; const el=document.getElementById('undo_toast'); if(el) el.hidden=true; _rueckgaengigFn=null;
  if(fn) await fn();
}
/* ---------- US-138: Beleg-Eingang einlesen und abheften ----------
   Der Nutzer legt Belege in <Objektordner>/Eingang/. „Eingang einlesen" (Klick, keine Hintergrund-
   überwachung) liest die Dateien, verschiebt inhaltsgleiche Doppel nach Eingang/Doppelt/ und zeigt
   eine Prüfliste mit Vorschlägen (Datum, Lieferant, Betrag, Jahr, Ziel-Position). Erst „Abheften"
   verschiebt die bestätigten Dateien nach Belege/<Jahr>/ (Name: nkBelegDateinameNeu) und hängt sie
   an die Position – auch in einem anderen, bereits angelegten Jahrgang desselben Objekts.
   Nicht zugeordnete oder nicht lesbare Dateien bleiben im Eingang. */
let _eingang = null; /* {root, eintraege:[…], fertig:boolean} */
async function _eingangDir(root, create){ let d=root; for(const s of nkAblagePfad('eingang')){ d=await d.getDirectoryHandle(s,{create:!!create}); } return d; }
async function _eingangDateien(root){
  let dir; try{ dir=await _eingangDir(root,false); }catch(e){ return []; }
  const out=[]; for await (const [n,h] of dir.entries()){ if(h.kind==='file' && nkEingangDateiRelevant(n)) out.push(n); }
  return out.sort((a,b)=>a.localeCompare(b,'de'));
}
/* Knopf/Zähler im Aktionsstreifen (Reiter Kosten und Steuer & Belege). Fragt den Zugriff nur
   still ab – ohne erteilten Zugriff erscheint „Eingang prüfen", erst der Klick fordert ihn an. */
async function eingangStatusAktualisieren(){
  const btn=document.getElementById('eingang_btn'); if(!btn) return;
  if(!state.objekt){ btn.hidden=true; return; }
  btn.hidden=false;
  if(!dokVerfuegbar()){ btn.textContent='Beleg-Eingang'; btn.title='In diesem Browser nicht möglich'; return; }
  const root=await _belegBasisVorhanden();
  if(!root){ btn.textContent='Beleg-Eingang einrichten'; btn.title='Objektordner anlegen; danach Belege und Kontoauszüge (.csv) in dessen Unterordner „Eingang" legen'; return; }
  if(!(await _dokPermStill(root))){ btn.textContent='Eingang prüfen'; btn.title='Zugriff auf den Objektordner „'+root.name+'" erteilen und den Eingang einlesen'; return; }
  const n=(await _eingangDateien(root)).length;
  btn.textContent = n ? 'Eingang einlesen ('+n+')' : 'Eingang leer';
  btn.title = n ? (n+' Datei(en) im Ordner '+nkPfadText(root.name,'Eingang')+' – einlesen und abheften') : ('Lege Belege und Kontoauszüge (.csv) in den Ordner '+nkPfadText(root.name,'Eingang')+', dann hier einlesen');
}
async function eingangEinlesen(){
  if(ordnerFehlt('Der Beleg-Eingang ist hier nicht möglich.')) return;
  ensureIds();
  const root=await dokObjektRootSicherstellen(state.objekt); if(!root) return;
  if(!(await _dokPerm(root))){ zeigeDokZugriffDialog(root, {basis:root, fn:eingangEinlesen}); return; }
  let eingangDir;
  try{ eingangDir=await _eingangDir(root,true); }catch(e){ alert('Ordner „Eingang" konnte nicht angelegt werden: '+((e&&e.message)||e)); return; }
  const namen=await _eingangDateien(root);
  /* Hash und Lesbarkeit je Datei */
  const roh=[];
  for(const name of namen){
    try{
      const f=await (await eingangDir.getFileHandle(name)).getFile();
      if(!f.size){ roh.push({name, hash:'', fehler:'leere Datei'}); continue; }
      roh.push({name, hash:await nkDateiHash(f)});
    }catch(e){ roh.push({name, hash:'', fehler:(e&&e.message)||'nicht lesbar'}); }
  }
  objekte[aktivIdx]=snapshot();
  const klass=nkEingangKlassifizieren(roh, nkObjektBelegHashes(objekte, state.objekt.id));
  /* Doppel sofort nach Eingang/Doppelt verschieben (Ralf-Vorgabe 2026-11-30). */
  let doppelDir=null;
  for(const e of klass){
    if(e.status!=='doppelt') continue;
    try{
      if(!doppelDir){ doppelDir=root; for(const s of nkAblagePfad('doppelt')) doppelDir=await doppelDir.getDirectoryHandle(s,{create:true}); }
      e.zielName=await _dokVerschieben(eingangDir, e.name, doppelDir, e.name, e.hash);
      e.ergebnis='doppelt';
    }catch(err){ e.ergebnis='fehler'; e.grund='Doppel konnte nicht verschoben werden: '+((err&&err.message)||err); }
  }
  const jahrgaenge=nkObjektJahrgaenge(objekte, state.objekt.id);
  const aktJahr=objektJahr(snapshot());
  const eintraege=[];
  for(const e of klass){
    if(e.status!=='neu'){ eintraege.push(e); continue; }
    if(/\.csv$/i.test(e.name)){ /* US-193: Kontoauszüge bekommen eine eigene Zeile, andere CSV-Dateien bleiben Belege */
      try{ e.auszug=nkParseUmsatzCsv(nkCsvText(await (await (await eingangDir.getFileHandle(e.name)).getFile()).arrayBuffer())); e.konto=nkKontoauszugInfo(e.auszug, state.objekt); }catch(err){ e.konto=null; }
      if(e.konto){ eintraege.push(e); continue; }
      e.csvFremd=true;
    }
    /* US-140: Werte aus dem Inhalt (PDF-Text, XRechnung/ZUGFeRD-XML) als markierte Vorschläge;
       Dateiname-Datum nur als Rückfall. */
    let erkannt=null;
    try{ erkannt=await _belegInhaltErkennen(await (await eingangDir.getFileHandle(e.name)).getFile()); }catch(err){ erkannt=null; }
    const vName=nkEingangVorschlag(e.name, [], aktJahr);
    const vorschlag={};
    const datum = (erkannt&&erkannt.datum) ? (vorschlag.datum=true, erkannt.datum) : vName.datum;
    const jahr = (erkannt&&(erkannt.zeitraumBis||erkannt.datum)) ? (vorschlag.jahr=true, nkBelegZieljahr(erkannt, aktJahr)) : vName.jahr;
    const lieferant = (erkannt&&erkannt.lieferant) ? (vorschlag.lieferant=true, erkannt.lieferant) : '';
    const betrag = (erkannt&&erkannt.betrag!=='' && erkannt.betrag!=null) ? (vorschlag.betrag=true, nkFmtBetrag(erkannt.betrag)) : '';
    const d=objekte[jahrgaenge[jahr]!==undefined ? jahrgaenge[jahr] : aktivIdx];
    const vZiel=nkEingangVorschlag(e.name+' '+lieferant, (d&&d.kosten)||[], aktJahr);
    eintraege.push(Object.assign(e, { datum, jahr, lieferant, betrag, vorschlag,
      zeitraum: erkannt&&erkannt.zeitraumVon ? (fmtDatum(erkannt.zeitraumVon)+' – '+fmtDatum(erkannt.zeitraumBis)) : '',
      ziel: vZiel.zielKostenId!=null && jahrgaenge[jahr]!==undefined ? ('kosten:'+vZiel.zielKostenId) : '' }));
  }
  eintraege.sort((a,b)=>(b.konto?1:0)-(a.konto?1:0) || (a.konto?a.konto.von.localeCompare(b.konto.von):0)); /* Kontoauszüge zuerst, ältester oben: Mieten decken den ältesten offenen Monat */
  _eingang={ root, objektId:state.objekt.id, eintraege, fertig:false };
  renderEingangDialog();
  const ov=document.getElementById('eingangdlg_overlay'); if(ov) ov.hidden=false;
  eingangStatusAktualisieren();
}
/* US-140: Text einer Datei für die Erkennung: XML direkt, PDF über pdf.js (lokal aus vendor/,
   isEvalSupported:false wie beim Techem-Import). Andere Arten (Fotos, Office): keine Erkennung. */
async function _belegInhaltErkennen(file){
  const n=String(file.name||'').toLowerCase();
  if(/\.xml$/.test(n)) return nkBelegXmlErkennen(await file.text());
  if(!/\.pdf$/.test(n) || typeof nkLadePdfJs!=='function') return null;
  const lib=await nkLadePdfJs();
  const doc=await lib.getDocument({ data:new Uint8Array(await file.arrayBuffer()), isEvalSupported:false }).promise;
  let zeilen=[];
  for(let p=1; p<=Math.min(doc.numPages, 3); p++){
    const c=await (await doc.getPage(p)).getTextContent();
    zeilen=zeilen.concat(nkPdfZeilenAusItems(c.items.map(it=>({ str:it.str, x:it.transform[4], y:it.transform[5], w:it.width||0 }))));
  }
  return nkBelegTextErkennen(zeilen);
}
function _eingangOffeneVorschlaege(e){ return Object.keys(e.vorschlag||{}).filter(k=>e.vorschlag[k]); }
function eingangVorschlagOk(i, feld){ if(!_eingang) return; const e=_eingang.eintraege[i]; if(e&&e.vorschlag){ delete e.vorschlag[feld]; renderEingangDialog(); } }
function eingangAlleVorschlaegeOk(){ if(!_eingang) return; _eingang.eintraege.forEach(e=>{ e.vorschlag={}; }); renderEingangDialog(); }
function closeEingangDialog(){ const ov=document.getElementById('eingangdlg_overlay'); if(ov) ov.hidden=true; _eingang=null; eingangStatusAktualisieren(); }
function _eingangZielOptionen(e, jahrgaenge){
  const opt=(v,t)=>'<option value="'+esc(v)+'"'+(e.ziel===v?' selected':'')+'>'+esc(t)+'</option>';
  let h=opt('', '— im Eingang lassen —');
  const j=jahrgaenge[e.jahr]; if(j===undefined) return h;
  const d = j===aktivIdx ? snapshot() : objekte[j];
  h+=opt('ausgabe', 'Sonstige Ausgabe (steuerrelevant, neu anlegen)');
  const ks=(d.kosten||[]).filter(k=>k.id!=null);
  if(ks.length) h+='<optgroup label="Kostenart">'+ks.map(k=>opt('kosten:'+k.id, k.bez||'(ohne Bezeichnung)')).join('')+'</optgroup>';
  return h;
}
function renderEingangDialog(){
  const box=document.getElementById('eingangdlg_liste'), info=document.getElementById('eingangdlg_info'), ok=document.getElementById('eingangdlg_ok');
  if(!box || !_eingang) return;
  const E=_eingang.eintraege, nAuszug=E.filter(e=>e.konto && !e.ergebnis).length;
  E.forEach(e=>{ if(e.konto && !e.ergebnis) e.konto=nkKontoauszugInfo(e.auszug, state.objekt); }); /* nach jedem Import neu: Auszüge können sich überschneiden */
  objekte[aktivIdx]=snapshot();
  const jahrgaenge=nkObjektJahrgaenge(objekte, state.objekt.id);
  const jahre=Object.keys(jahrgaenge).sort();
  const zaehl=st=>E.filter(e=>(e.ergebnis||e.status)===st).length;
  if(!E.length){ info.textContent='Der Eingang ist leer. Lege Belege und Kontoauszüge (.csv) in den Ordner '+nkPfadText(_eingang.root.name,'Eingang')+' und lies ihn dann erneut ein.'; box.innerHTML=''; if(ok) ok.hidden=true; return; }
  if(_eingang.fertig){
    info.textContent='Ergebnis: '+zaehl('abgeheftet')+' abgeheftet, '+E.filter(e=>e.status==='neu' && e.ergebnis!=='abgeheftet' && e.ergebnis!=='importiert').length+' im Eingang verblieben, '+zaehl('doppelt')+' als Doppel nach „Eingang/Doppelt" verschoben, '+zaehl('nicht_lesbar')+' nicht lesbar.';
  } else {
    info.textContent=(nAuszug>1?nAuszug+' Kontoauszüge: Beginne mit dem ältesten, nach jedem Import öffnet sich der nächste. Überschneidungen zählen nicht doppelt. ':E.some(e=>e.konto)?'Kontoauszüge öffnest du mit „Prüfen und importieren“. ':'')+(E.some(e=>e.konto) && !E.some(e=>e.status==='neu' && !e.konto)?'':'Prüfe die Vorschläge und wähle je Beleg das Ziel. „Abheften" verschiebt die Datei nach „Belege/<Jahr>" und benennt sie nach Datum, Lieferant, Bezeichnung und Betrag. Ohne Ziel bleibt sie im Eingang.');
  }
  if(ok) ok.hidden=_eingang.fertig || !E.some(e=>e.status==='neu' && !e.konto);
  const alle=document.getElementById('eingangdlg_alle'); if(alle) alle.hidden=_eingang.fertig || !E.some(e=>e.status==='neu' && !e.ergebnis && _eingangOffeneVorschlaege(e).length);
  box.innerHTML='<div class="eingang-kopf"><span>Datei</span><span>Datum</span><span>Lieferant</span><span>Betrag (€)</span><span>Jahr</span><span>Ziel</span></div>'+E.map((e,i)=>{
    const datei='<span class="eingang-datei" title="'+esc(e.name)+'">'+esc(e.name)+(e.status==='neu' && !e.ergebnis && !e.konto ? ' <button type="button" class="linklike" onclick="eingangOeffnen('+i+')">öffnen</button>' : '')+'</span>';
    if(e.konto && !e.ergebnis){ const k=e.konto, o=state.objekt;
      return '<div class="eingang-zeile eingang-info eingang-konto">'+datei+'<span class="eingang-text"><b>Kontoauszug</b> · '+k.anzahl+(k.anzahl===1?' Buchung':' Buchungen')+(k.von?', '+esc(fmtDatum(k.von)+' – '+fmtDatum(k.bis)):'')+(k.bekannt?' · '+k.bekannt+' schon übernommen':'')+
        ' <button type="button" class="btn-ghost" onclick="eingangKontoauszug('+i+')">Prüfen und importieren</button>'+
        (k.ausserhalb?'<br><span class="csv-orange">Keine Buchung liegt im geöffneten Zeitraum '+esc(fmtDatum(o.von)+' – '+fmtDatum(o.bis))+'. Wechsle vor dem Import eventuell das Jahr.</span>':'')+'</span></div>'; }
    if(e.status==='doppelt' || e.status==='nicht_lesbar' || e.ergebnis){
      let txt;
      if(e.ergebnis==='importiert') txt='importiert, liegt jetzt als „'+e.zielName+'" im Ordner „Kontoauszüge"';
      else       if(e.ergebnis==='abgeheftet') txt='abgeheftet als „'+e.zielName+'" ('+e.zielText+')';
      else if(e.ergebnis==='doppelt' && e.fundstelle.papierkorb) txt='liegt bereits im Papierkorb ('+(e.fundstelle.jahr||'')+') als „'+(e.fundstelle.dateiname||'')+'" – dort wiederherstellen; Kopie nach „Eingang/Doppelt" verschoben';
      else if(e.ergebnis==='doppelt') txt='Doppel von „'+(e.fundstelle.dateiname||'')+'"'+(e.fundstelle.bez?' ('+e.fundstelle.bez+(e.fundstelle.jahr?', '+e.fundstelle.jahr:'')+')':'')+' – nach „Eingang/Doppelt" verschoben';
      else if(e.status==='nicht_lesbar') txt='nicht lesbar: '+e.grund+' – bleibt im Eingang';
      else txt=(e.grund||'bleibt im Eingang');
      return '<div class="eingang-zeile eingang-info eingang-'+esc(e.ergebnis||e.status)+'">'+datei+'<span class="eingang-text">'+esc(txt)+'</span></div>';
    }
    const jahrOpts=jahre.concat(jahre.indexOf(e.jahr)<0 && e.jahr ? [e.jahr] : []).sort().map(j=>'<option value="'+esc(j)+'"'+(j===e.jahr?' selected':'')+'>'+esc(j)+(jahrgaenge[j]===undefined?' (fehlt)':'')+'</option>').join('');
    const warn = jahrgaenge[e.jahr]===undefined ? '<span class="eingang-text">Abrechnungsjahr '+esc(e.jahr||'?')+' noch nicht angelegt – bleibt im Eingang</span>' : '';
    /* US-140: aus dem Inhalt erkannte Werte tragen die blaue Ecke, bis sie bestätigt (Klick auf
       die Ecke) oder geändert werden. */
    const vs=e.vorschlag||{};
    const wrap=(feld, html)=> vs[feld]
      ? '<span class="feld-wrap unbestaetigt eingang-feld">'+html+'<button type="button" class="vorschlag-tri" title="Aus dem Beleg erkannt – bitte prüfen. Klick übernimmt den Wert." onclick="eingangVorschlagOk('+i+',\''+feld+'\')"></button></span>'
      : '<span class="eingang-feld">'+html+'</span>';
    const offen=_eingangOffeneVorschlaege(e).length ? '<span class="eingang-text">Aus dem Beleg erkannte Werte (blaue Ecke) bitte prüfen und bestätigen'+(e.zeitraum?' · Leistungszeitraum '+esc(e.zeitraum):'')+'</span>' : (e.zeitraum?'<span class="eingang-text">Leistungszeitraum '+esc(e.zeitraum)+'</span>':'');
    const fremd=e.csvFremd ? '<span class="eingang-text">Nicht als Kontoauszug erkannt (erwartet wird der CSV-Export einer VR- oder Volksbank). Die Datei wird wie ein Beleg behandelt.</span>' : '';
    return '<div class="eingang-zeile">'+datei+
      wrap('datum','<input type="date" value="'+esc(e.datum||'')+'" onchange="eingangFeld('+i+',\'datum\',this.value)">')+
      wrap('lieferant','<input value="'+esc(e.lieferant||'')+'" placeholder="z. B. Stadtwerke" onchange="eingangFeld('+i+',\'lieferant\',this.value)">')+
      wrap('betrag','<input value="'+esc(e.betrag||'')+'" placeholder="0,00" inputmode="decimal" onchange="eingangFeld('+i+',\'betrag\',this.value)">')+
      wrap('jahr','<select onchange="eingangFeld('+i+',\'jahr\',this.value)">'+jahrOpts+'</select>')+
      '<select onchange="eingangFeld('+i+',\'ziel\',this.value)">'+_eingangZielOptionen(e, jahrgaenge)+'</select>'+warn+offen+fremd+
    '</div>';
  }).join('');
}
function eingangFeld(i, feld, wert){
  if(!_eingang) return; const e=_eingang.eintraege[i]; if(!e) return;
  e[feld]=wert;
  if(e.vorschlag && e.vorschlag[feld]){ delete e.vorschlag[feld]; if(feld!=='datum' && feld!=='jahr') renderEingangDialog(); } /* geändert = geprüft */
  if(feld==='datum' && /^\d{4}/.test(wert||'')){ e.jahr=String(wert).slice(0,4); }
  if(feld==='datum' || feld==='jahr'){ e.ziel = String(e.ziel||'').indexOf('kosten:')===0 ? '' : e.ziel; renderEingangDialog(); }
}
/* US-193: Kontoauszug aus dem Eingang im vorhandenen Prüfdialog zeigen. Die Prüfliste bleibt im Hintergrund erhalten. */
async function eingangKontoauszug(i){
  if(!_eingang) return; const e=_eingang.eintraege[i], root=_eingang.root; if(!e) return;
  try{ const f=await (await (await _eingangDir(root,false)).getFileHandle(e.name)).getFile(), hash=await nkDateiHash(f), bytes=await f.arrayBuffer();
    umsaetzeZeigen(bytes, e.name, { root, name:e.name, hash, nr:_eingang.eintraege.filter(x=>x.konto&&x.ergebnis).length+1, gesamt:_eingang.eintraege.filter(x=>x.konto).length }); }
  catch(err){ alert('Datei nicht gefunden oder nicht lesbar – wurde sie evtl. außerhalb verschoben/gelöscht?'); return; }
  const ov=document.getElementById('eingangdlg_overlay'); if(ov) ov.hidden=true;
}
/* Nach dem Import: Datei nach „Kontoauszüge“ verschieben, damit der Eingang leer wird. Liefert den Satz für die Meldung.
   Scheitert das, bleibt sie im Eingang; die Buchungen zählen beim nächsten Mal trotzdem nicht doppelt. */
async function kontoauszugAblegen(){
  const q=ui.csvImport&&ui.csvImport.quelle; if(!q) return dokVerfuegbar()?'':'\n\nDie Datei bleibt an ihrem Ort: Dieser Browser kann sie nicht in den Objektordner verschieben.'; if(q.fertig) return '';
  if(q.handle){ q.fertig=true; return '\n\n'+await _auszugVerschieben(q); }
  q.fertig=true;
  const ov=document.getElementById('csv_overlay'); if(ov) ov.style.display='none';
  try{
    let ziel=q.root; for(const s of nkAblagePfad('kontoauszug')) ziel=await ziel.getDirectoryHandle(s,{create:true});
    const name=await _dokVerschieben(await _eingangDir(q.root,false), q.name, ziel, q.name, q.hash);
    const e=_eingang&&_eingang.root===q.root&&_eingang.eintraege.find(x=>x.konto&&x.name===q.name); if(e){ e.ergebnis='importiert'; e.zielName=name; _eingang.weiter=true; }
    const n=_naechsterAuszug(); return '\n\nDie Datei liegt jetzt unter '+nkPfadText(q.root.name,'Kontoauszüge',name)+'.'+(n>=0?'\n\nAls Nächstes folgt „'+_eingang.eintraege[n].name+'“.':'');
  }catch(err){ return '\n\nDie Datei konnte nicht verschoben werden und bleibt im Eingang: '+((err&&err.message)||err); }
}
/* US-196: Rechte für eine ausgewählte Datei einholen, solange der Klick auf „Importieren“ noch gilt. Ohne Erlaubnis geht der Import weiter,
   nur das Verschieben entfällt. false = nicht weitermachen (Doppelklick oder Dialog inzwischen geschlossen). */
async function kontoauszugRechte(){
  const c=ui.csvImport, q=c&&c.quelle; if(!q || !q.handle || q.fertig) return true;
  if(q.wartet) return false; q.wartet=true;
  try{ q.root=await _dokBasisAktuell(false); q.pfad=q.root?await q.root.resolve(q.handle).catch(()=>null):null;
    q.liegtDort=!!q.pfad && q.pfad.length>1 && q.pfad[0].normalize('NFC')===nkAblagePfad('kontoauszug')[0];
    q.darf=!!q.root && !q.liegtDort && await _dokPerm(q.root); q.darfWeg=q.darf && await _dokPerm(q.handle); }
  finally{ q.wartet=false; }
  return ui.csvImport===c;
}
/* Ausgewählte Datei nach „Kontoauszüge“ verschieben: kopieren, Kopie per Hash prüfen, erst dann das Original entfernen. Liefert den Hinweis. */
async function _auszugVerschieben(q){
  if(!q.root) return 'Die Datei bleibt an ihrem Ort, weil für dieses Objekt noch kein Objektordner eingerichtet ist.';
  if(q.liegtDort) return 'Die Datei liegt bereits unter '+nkPfadText(q.root.name, ...q.pfad)+'.';
  if(!q.darf) return 'Die Datei bleibt an ihrem Ort, weil der Zugriff auf den Objektordner nicht erlaubt wurde.';
  let name='';
  try{
    let ziel=q.root; for(const s of nkAblagePfad('kontoauszug')) ziel=await ziel.getDirectoryHandle(s,{create:true});
    const datei=await q.handle.getFile();
    for await(const [n,h] of ziel.entries()){ if(h.kind!=='file') continue; const f=await h.getFile(); if(f.size===datei.size && await nkDateiHash(f)===q.hash) return 'Dieselbe Datei liegt bereits unter '+nkPfadText(q.root.name,'Kontoauszüge',n)+'. Die ausgewählte Datei wurde nicht verändert.'; }
    name=await _dokKopieren(datei, q.name, ziel, q.name, q.hash);
  }catch(err){ return 'Die Datei konnte nicht verschoben werden und bleibt an ihrem Ort: '+((err&&err.message)||err); }
  const ort=nkPfadText(q.root.name,'Kontoauszüge',name);
  try{ if(!q.darfWeg || typeof q.handle.remove!=='function') throw new Error(); await q.handle.remove(); }
  catch(err){ return 'Die Datei wurde nach '+ort+' kopiert. Das Original konnte NeKoFix nicht entfernen, du kannst es selbst löschen.'; }
  eingangStatusAktualisieren();
  return 'Die Datei wurde verschoben und liegt jetzt unter '+ort+'.';
}
/* Mehrere Kontoauszüge: nach einem gelungenen Import den nächsten öffnen. Auszüge eines anderen Zeitraums bleiben mit ihrem Hinweis in der Liste. */
function _naechsterAuszug(){ return _eingang && state.objekt && state.objekt.id===_eingang.objektId ? _eingang.eintraege.findIndex(e=>e.konto && !e.ergebnis && !e.konto.ausserhalb) : -1; }
function eingangNaechsterAuszug(){ if(!_eingang || !_eingang.weiter) return; _eingang.weiter=false; const i=_naechsterAuszug(); if(i>=0) eingangKontoauszug(i); }
/* Prüfliste nach dem Kontoauszug wieder zeigen, solange dort noch etwas offen ist und dasselbe Objekt geöffnet ist. */
function eingangWiederZeigen(){
  if(!_eingang) return;
  if(!state.objekt || state.objekt.id!==_eingang.objektId || !_eingang.eintraege.some(e=>e.status==='neu' && !e.ergebnis)){ closeEingangDialog(); return; }
  renderEingangDialog(); const ov=document.getElementById('eingangdlg_overlay'); if(ov) ov.hidden=false; eingangStatusAktualisieren();
}
async function eingangOeffnen(i){
  if(!_eingang) return; const e=_eingang.eintraege[i]; if(!e) return;
  try{ const dir=await _eingangDir(_eingang.root,false); const f=await (await dir.getFileHandle(e.name)).getFile();
    const url=URL.createObjectURL(f); window.open(url,'_blank'); setTimeout(()=>URL.revokeObjectURL(url),60000); }
  catch(err){ alert('Datei nicht gefunden – wurde sie evtl. außerhalb verschoben/gelöscht?'); }
}
/* Nächste freie Positions-ID eines (nicht aktiven) Jahrgangs – gleiche Logik wie ensureIds(). */
function _naechstePosId(d){ let max=0; const b=o=>{ if(o&&o.id>max) max=o.id; };
  (d.einheiten||[]).forEach(e=>{ b(e); (e.mv||[]).forEach(b); }); (d.kosten||[]).forEach(b); (d.ausgaben||[]).forEach(b);
  (d.einheiten||[]).forEach(e=>{ const w=e.wechsel||{}; [w.altId,w.neuId,...Object.keys((e.protokoll&&e.protokoll.ueb)||{})].forEach(id=>b({id:Math.round(+id)||0})); }); /* wie ensureIds: IDs ausgezogener Mieter nie neu vergeben */ return max+1; }
/* Änderung an einem NICHT aktiven Jahrgang: auf den Arbeitsstand UND den gespeicherten Stand
   anwenden, damit ein späteres „Verwerfen" beim Wechsel in dieses Jahr die Zuordnung der bereits
   verschobenen Datei nicht verliert. War der Jahrgang sauber gespeichert, bleibt er es. */
function _jahrgangAendern(j, fn){
  const sauber = savedSigs[j]===nkSig(objekte[j]);
  fn(objekte[j]); if(savedData[j]) fn(savedData[j]);
  if(sauber) savedSigs[j]=nkSig(objekte[j]);
}
async function eingangAbheften(){
  if(!_eingang || _eingang.fertig) return;
  const root=_eingang.root;
  if(!(await _dokPerm(root))){ zeigeDokZugriffDialog(root, {basis:root, fn:async function(){ const ov=document.getElementById('eingangdlg_overlay'); if(ov) ov.hidden=false; await eingangAbheften(); }}); return; }
  let eingangDir; try{ eingangDir=await _eingangDir(root,false); }catch(e){ alert('Ordner „Eingang" nicht gefunden.'); return; }
  objekte[aktivIdx]=snapshot();
  const jahrgaenge=nkObjektJahrgaenge(objekte, state.objekt.id);
  for(const e of _eingang.eintraege){
    if(e.status!=='neu' || e.ergebnis || e.konto) continue;
    if(!e.ziel){ e.grund='kein Ziel gewählt – bleibt im Eingang'; continue; }
    if(_eingangOffeneVorschlaege(e).length){ e.grund='erkannte Werte noch nicht bestätigt – bleibt im Eingang'; continue; } /* US-140: nichts ungeprüft übernehmen */
    const j=jahrgaenge[e.jahr];
    if(j===undefined){ e.grund='Abrechnungsjahr '+(e.jahr||'?')+' noch nicht angelegt – bleibt im Eingang'; continue; }
    const angaben={ betrag:String(e.betrag||'').trim() ? nkParseBetrag(e.betrag) : '', datum:e.datum||'', lieferant:String(e.lieferant||'').trim() }, alsAusgabe=e.ziel==='ausgabe';
    const r=await _belegAblegen({ j:j, basis:root, name:e.name, hash:e.hash, gelesen:angaben, datum:angaben.datum, quelle:'eingang', bestaetigt:true, art:alsAusgabe?'ausgabe':'kosten', posId:alsAusgabe?undefined:+String(e.ziel).slice(7),
      neu:alsAusgabe ? Object.assign(nkAusgabeNeu(e.jahr), { herkunft:'beleg', bez:nkDateiVorschlagAusName(e.name, e.jahr).bez, datum:angaben.datum, dienstleister:angaben.lieferant, betrag:+angaben.betrag||0, zurechnungsjahr:e.jahr }) : null,
      speichern:(dir,name)=>_dokVerschieben(eingangDir, e.name, dir, name, e.hash) });
    if(r.status!=='abgelegt'){ e.grund=(r.status==='fehler'?r.grund+' – ':'')+'bleibt im Eingang'; continue; }
    e.zielName=r.dateiname; e.zielText=(r.art==='ausgabe'?'Sonstige Ausgabe':(r.bez||'Kostenart'))+', '+e.jahr;
    e.ergebnis='abgeheftet';
  }
  _eingang.fertig=true;
  saveState();
  if(typeof renderAll==='function') renderAll();
  renderEingangDialog();
  eingangStatusAktualisieren();
}
/* US-141: „Speichern" schreibt die Objektdatei zusätzlich in den Objektordner, wenn er verknüpft
   ist. Aufruf aus speichern() (Nutzeraktion: Menü oder Strg+S) – fehlt der Zugriff, wird er dort
   angefragt; ohne Ordner bleibt es still beim Speichern im Browser. daten/idx werden beim Aufruf
   festgehalten: speichern() läuft auch unmittelbar vor einem Objektwechsel (switchObjekt), das
   asynchrone Schreiben darf dann nicht schon das neue Objekt erwischen. */
async function dokJsonAutoSpeichern(daten, idx){
  if(!dokVerfuegbar() || !daten || !daten.objekt || !daten.objekt.id) return { ok:false, grund:'kein-ordner' };
  const oid=daten.objekt.id;
  const root=_dokObjektRootCache[oid] || await _dokObjektRootLaden(oid);
  if(!root) return { ok:false, grund:'kein-ordner' };
  _dokObjektRootCache[oid]=root;
  if(!(await _dokPerm(root))) return { ok:false, grund:'kein-zugriff', ordner:root.name };
  const dateiname=nkObjektDateiname(daten);
  try{
    const fh=await root.getFileHandle(dateiname,{create:true}); const w=await fh.createWritable(); await w.write(JSON.stringify(nkMitHerkunft(daten,UMGEBUNG),null,2)); await w.close();
    dateiStandMerken(daten);
    return { ok:true, dateiname:dateiname, ordner:root.name };
  }catch(e){ return { ok:false, grund:'fehler', ordner:root.name, fehler:(e&&e.message)||String(e) }; }
}
/* Ralf-Vorgabe 2026-07-08: JSON-Speicherstand ("Speichern unter") als KIND des
   Objekt-Stammordners ablegen statt an einem beliebigen, unabhängigen Ort (showSaveFilePicker) –
   siehe speichernUnter() in view-shell.js. Legt den Stammordner bei Bedarf gleich mit an. */
async function dokJsonSpeichern(objekt, dateiname, jsonText, geprueft){
  const root=await dokObjektRootSicherstellen(objekt);
  if(!root) return { ok:false };
  if(!geprueft && !(await dokDateiFrei(root, dateiname))){ await dokObjektOrdnerVergessen(objekt.id); return { ok:false }; }
  try{
    const fh=await root.getFileHandle(dateiname,{create:true}); const w=await fh.createWritable(); await w.write(jsonText); await w.close();
    return { ok:true, dateiname:dateiname };
  }catch(e){ alert('Konnte „'+dateiname+'" nicht speichern: '+((e&&e.message)||e)); return { ok:false }; }
}
/* Ralf-Vorgabe 2026-07-08: kompletten Dokumentenordner in einen neuen Stammordner umziehen
   (verschieben, nicht nur kopieren – Original wird nach vollständig erfolgreichem Kopieren
   geleert, damit nicht zwei Stände parallel existieren). Bricht der Kopiervorgang irgendwo ab,
   bleibt der bisherige Ordner unangetastet aktiv – es wird NIE gelöscht, bevor nicht alles
   vollständig kopiert ist. Zieht den Ordner des aktuellen Objekts um (gleicher Name im neuen
   Elternordner). */
async function _dokKopiereRekursiv(quelle, ziel){
  for await (const [name, handle] of quelle.entries()){
    if(handle.kind==='directory'){
      const unterZiel=await ziel.getDirectoryHandle(name,{create:true});
      await _dokKopiereRekursiv(handle, unterZiel);
    } else {
      const datei=await handle.getFile();
      const zielHandle=await ziel.getFileHandle(name,{create:true});
      const w=await zielHandle.createWritable(); await w.write(datei); await w.close();
    }
  }
}
async function _dokLoescheInhalt(dir){
  const namen=[]; for await (const name of dir.keys()){ namen.push(name); }
  for(const name of namen){ await dir.removeEntry(name,{recursive:true}); }
}
/* Öffnet den seitenintegrierten Bestätigungs-Dialog statt eines nativen confirm() - dessen eigener
   "Weiter"-Klick ruft showDirectoryPicker() direkt auf (siehe _dokOrdnerUmziehenWeiter unten), ohne
   dass vorher ein blockierender nativer Dialog die Aktivierung verstreichen lässt. */
async function dokOrdnerUmziehen(){
  if(ordnerFehlt('Objektordner können hier nicht umgezogen werden.')) return;
  const quelle = await _dokBasisAktuell(false);
  if(!quelle){ alert('Für dieses Objekt ist noch kein Objektordner verknüpft – nichts zum Umziehen.'); return; }
  const bezeichnung = '„'+quelle.name+'" (Objekt „'+(state.objekt.name||state.objekt.addr)+'")';
  openBestaetigDialog(
    'Objektordner umziehen',
    'Alle Dateien aus '+bezeichnung+' in einen neuen Ordner verschieben?\n\nDanach ist der neue Ordner aktiv; der bisherige wird geleert.'+DOK_ERLAUBNIS_TEXT,
    'Ordner wählen',
    function(){ return _dokOrdnerUmziehenWeiter(quelle, bezeichnung); }
  );
}
async function _dokOrdnerUmziehenWeiter(quelle, bezeichnung){
  let elternOderZiel;
  try{ elternOderZiel=await window.showDirectoryPicker({mode:'readwrite'}); }catch(e){ return {ok:false}; /* vom Nutzer abgebrochen, Dialog bleibt offen */ }
  if(!(await _dokPerm(quelle))){ alert('Kein Schreibzugriff auf den bisherigen Ordner '+bezeichnung+' – Umzug abgebrochen, nichts wurde verändert.'); return {ok:false}; }
  if(!(await _dokPerm(elternOderZiel))){ alert('Kein Schreibzugriff auf den neu gewählten Ordner „'+elternOderZiel.name+'" – Umzug abgebrochen, nichts wurde verändert.'); return {ok:false}; }
  try{
    /* Der gewählte Ordner ist der neue ELTERNORDNER, der Objektordner (gleicher Name wie bisher)
       wird darin neu angelegt – konsistent mit dokObjektRootSicherstellen(). */
    const ziel=await elternOderZiel.getDirectoryHandle(quelle.name,{create:true});
    await _dokKopiereRekursiv(quelle, ziel);
    await _dokLoescheInhalt(quelle);
    _dokObjektRootCache[state.objekt.id]=ziel; await _dokObjektRootSetzen(state.objekt.id, ziel);
    alert('Umzug abgeschlossen. Der Objektordner liegt jetzt hier:\n'+nkPfadText(elternOderZiel.name, ziel.name));
    if(typeof renderMieterVertrag==='function') renderMieterVertrag();
    return {ok:true};
  }catch(e){
    alert('Umzug fehlgeschlagen: '+((e&&e.message)||e)+'\n\nDer bisherige Ordner '+bezeichnung+' bleibt unverändert aktiv, es sind keine Daten verloren gegangen.');
    return {ok:false};
  }
}
