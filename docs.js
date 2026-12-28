/* NeKoFix – Dokumentenablage (US-109, US-131, US-138, US-141), klassisches Script (nach calc.js/
   core.js/view-*.js). Speichert Belege/Fotos in ECHTEN Ordnern (File System Access API, nur
   Chromium). Verzeichnis-Handles werden in IndexedDB persistiert. Kein Backend/Cloud.

   US-141 (Ralf, 2026-11-30): nur noch EIN Ablageschema – jedes Objekt hat seinen eigenen
   Objektordner (Handle in IndexedDB unter "objroot:<objektId>"). Der frühere global gewählte
   Ordner für alle Objekte (v1) entfiel ersatzlos (noch keine Nutzer mit realen Daten). Aufbau:
     <Objektordner>/NeKoFix-<Objekt>-<Jahr>.json   Objektdatei je Jahrgang
     <Objektordner>/Eingang/                       Belege zum Einlesen (US-138), Doppel in Eingang/Doppelt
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
  try{ await _dokIdbSet('eltern', eltern); }catch(e){ /* nur Vorschlag für den Ordner „Formulare“ (US-169) */ }
  return { eltern:eltern, root:root, ordnername:ordnername };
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
  const erg=await _dokOrdnerFuerNamenAnlegen(objekt.name||objekt.addr||'Objekt');
  if(!erg) return null;
  _dokObjektRootCache[objekt.id]=erg.root; await _dokObjektRootSetzen(objekt.id, erg.root);
  /* Der Browser liefert aus Sicherheitsgründen keinen absoluten Dateisystem-Pfad, nur Ordnernamen –
     daher als Orientierung die Namenskette statt eines echten Pfads. */
  alert('Ordner angelegt: „'+erg.eltern.name+'" / „'+erg.ordnername+'"\n\nDort liegen künftig die Belege und die Objektdatei dieses Objekts.');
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
  alert('Objektordner verknüpft: „'+h.name+'"\n\nBelege zum Einlesen legst du dort in den Unterordner „Eingang".');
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
  const datei=await (await quellDir.getFileHandle(name)).getFile();
  const hash=erwarteterHash || await nkDateiHash(datei);
  const zielName=await _dokSchreibeFrei(zielDir, zielWunschName, datei);
  const kopie=await (await zielDir.getFileHandle(zielName)).getFile();
  if((await nkDateiHash(kopie))!==hash){ await zielDir.removeEntry(zielName).catch(()=>{}); throw new Error('Kopie von „'+name+'" stimmt nicht mit dem Original überein – Original bleibt liegen.'); }
  await quellDir.removeEntry(name);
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
async function belegHochladen(art, idx, file, umsatz){ /* umsatz (US-150): Buchung der Jahresliste, zu der der Beleg gehört */
  if(ordnerFehlt('Belege können hier nicht abgelegt werden.')) return;
  ensureIds(); /* Sicherheit: Objekt-/Positions-ID müssen gesetzt sein, bevor sie in Ordner-/Dateinamen einfließen */
  /* Ralf-Vorgabe 2026-07-30: Belege liegen IMMER im Objekt-Stammordner (bei Bedarf selbstständig
     angelegt). */
  const basis=await dokObjektRootSicherstellen(state.objekt); if(!basis) return;
  /* Ralf-Vorgabe 2026-08-06: Schreibzugriff SOFORT nach der Nutzeraktion (Drop/Datei-Auswahl) prüfen,
     VOR der Hash-Berechnung/Duplikat-Prüfung unten – sonst kann die dafür nötige "User Activation"
     bis zur eigentlichen Schreib-Operation verstreichen (dieselbe Fehlerklasse wie der
     showDirectoryPicker()-Fund weiter oben). Bei fehlendem Zugriff ein Dialog zeigen, das die
     Freigabe aus einem frischen Klick heraus erneut anfordert und den Upload danach automatisch
     wiederholt, statt nur eine Fehlermeldung auszugeben. */
  if(!(await _dokPerm(basis))){ zeigeDokZugriffDialog(basis, {basis:basis, art:art, idx:idx, file:file, umsatz:umsatz}); return; }
  const pos = art==='kosten' ? store.kosten(idx) : store.ausgabe(idx); if(!pos) return;
  /* Ralf-Feedback 2026-07-30: Kostenarten bekommen jetzt ebenfalls ein Dienstleister-Feld (view-
     kosten.js appendKostenRow), damit auch dort abgelegte Belege ein aussagekräftiges Kürzel
     bekommen statt nur "<Jahr>-<Nummer>.pdf" ohne jeden Hinweis auf den Aussteller. */
  /* Ralf-Feedback 2026-07-30: inhaltsgleiche Datei erkennen, BEVOR sie erneut abgelegt wird. */
  const hash = await nkDateiHash(file);
  const dup = nkBelegDuplikat(state.kosten, state.ausgaben, hash);
  if(dup && !confirm('Diese Datei ist inhaltsgleich bereits als „'+dup.dateiname+'" bei „'+dup.bez+'" hinterlegt.\n\nTrotzdem zusätzlich ablegen?')) return;
  /* US-138: neues Namensschema "<Datum> <Lieferant> <Bezeichnung> <Betrag>" (schema 2); das
     Belegdatum kommt – solange es nicht anders erfasst ist – aus dem Dateinamen.
     US-151: Betrag, Datum und Lieferant werden aus PDF-Text bzw. XRechnung gelesen und als Vorschlag
     (blaue Ecke) in die leeren Felder der Position übernommen. Scans ohne Text bleiben leer. */
  let erkannt=null; try{ erkannt=await _belegInhaltErkennen(file); }catch(e){ erkannt=null; }
  const gelesen=Object.assign({}, erkannt||{});
  if(!dup){ const w=await _belegZwillingFragen(state.kosten, state.ausgaben, gelesen, file.name); if(!w) return; if(w==='kopie'){ delete gelesen.betrag; umsatz=umsatz&&Object.assign({}, umsatz, { betrag:0 }); } }
  if(umsatz){ gelesen.lieferant=umsatz.name||gelesen.lieferant||''; if((gelesen.betrag==null || gelesen.betrag==='') && !(umsatz.belege||[]).length) gelesen.betrag=Math.abs(+umsatz.betrag||0); /* weiterer Beleg ohne lesbaren Betrag: offen lassen statt doppelt zählen (US-157) */ }
  const objJahr=objektJahr(snapshot()), werte=nkBelegWerte(art, pos, gelesen, objJahr);
  const jahr = art==='ausgabe' ? (werte.zurechnungsjahr||pos.zurechnungsjahr||objJahr) : objJahr;
  const beleg = { dateiname:'', jahr:jahr, angehaengtAm:new Date().toISOString().slice(0,10), schlussrechnung:false, hash:hash, originalName:file.name,
    schema:2, quelle:'ablage', belegdatum:gelesen.datum||nkDatumAusDateiname(file.name) };
  if(gelesen.lieferant) beleg.lieferant=gelesen.lieferant;
  if(gelesen.betrag!=null && gelesen.betrag!=='') beleg.betrag=+gelesen.betrag;
  try{
    const dir=await _dokOrdner(basis, nkBelegPfad(jahr), true);
    beleg.dateiname = await _dokSchreibeFrei(dir, _belegWunschName(art, pos, beleg, (pos.belege||[]).length, jahr), file);
    store.setBelegWerte(art, idx, werte); store.addBeleg(art, idx, beleg);
    if(art==='kosten' && werte.betrag!==undefined){ finalizeVorjahrWennFertig(); renderVorjahrBanner(); }
    if(!erkannt || (!erkannt.datum && !erkannt.lieferant && (erkannt.betrag==null||erkannt.betrag===''))) zeigeRueckgaengig('„'+file.name+'“: keine Werte lesbar (z. B. Scan). Bitte Betrag und Datum bei Bedarf eintragen.', null);
    if(umsatz) store.linkUmsatzBeleg(umsatz.id, hash||beleg.dateiname);
    /* Ralf-Feedback 2026-07-30: bestehenden "Beleg"-Status (US-58, VERFUEGBAR) konsistent mitziehen,
       statt zwei getrennte, unsynchronisierte Beleg-Anzeigen zu haben – gilt jetzt für Kostenarten
       UND Sonstige Ausgaben (die Ampel wurde für Ausgaben nachgerüstet, s. renderAusgaben). */
    if(art==='kosten') store.setKostenFeld(idx,'verfuegbar','vorhanden');
    else store.setAusgabeFeld(idx,'verfuegbar','vorhanden');
    if(umsatz) await umsatzGleicheAnbieten('umsatz:'+aktivIdx+':'+umsatz.id, hash||beleg.dateiname);
  }catch(e){ alert('Konnte „'+file.name+'" nicht speichern: '+((e&&e.message)||e)); }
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
  if(typeof retry.fn==='function'){ await retry.fn(); return; } /* US-138: generischer Wiederholungs-Schritt (z. B. Eingang einlesen) */
  await belegHochladen(retry.art, retry.idx, retry.file, retry.umsatz);
  if(retry.art==='ausgabe' && typeof renderAusgaben==='function') renderAusgaben();
  if(retry.art==='kosten' && typeof renderKosten==='function') renderKosten();
}
/* US-160: Beleg in einem nicht aktiven Jahrgang ablegen, ohne dorthin zu wechseln. Gleiche Regeln wie belegHochladen;
   posId=null legt eine neue Sonstige Ausgabe aus der Buchung an. Rückgabe: ID der Position. */
async function belegInJahrgangAblegen(j, umsatzId, file, art, posId){
  const d=objekte[j]; if(!d) return posId;
  if(!d.objekt.id){ ensureObjektId(); _jahrgangAendern(j, x=>{ x.objekt.id=state.objekt.id; }); }
  const basis=await dokObjektRootSicherstellen(d.objekt); if(!basis) return posId;
  if(!(await _dokPerm(basis))){ zeigeDokZugriffDialog(basis, { basis:basis, fn:async()=>{ await belegInJahrgangAblegen(j, umsatzId, file, art, posId); renderAll(); } }); return posId; }
  const u=umsatzId!=null ? (d.objekt.umsaetze||[]).find(x=>x.id===umsatzId) : null, objJahr=objektJahr(d);
  let neu=null, pos=posId!=null ? ((art==='kosten'?d.kosten:d.ausgaben)||[]).find(p=>p.id===posId) : null;
  if(!pos){ if(art!=='ausgabe') return posId;
    pos=neu=Object.assign(nkAusgabeNeu(objJahr), { id:_naechstePosId(d), herkunft:'beleg' }, u ? { bez:u.zweck||u.name||'', dienstleister:u.name||'', datum:u.datum||'', betrag:Math.abs(u.betrag), zurechnungsjahr:u.jahr||objJahr } : {}); }
  const hash=await nkDateiHash(file), dup=nkBelegDuplikat(d.kosten||[], d.ausgaben||[], hash);
  if(dup && !confirm('Diese Datei ist inhaltsgleich bereits als „'+dup.dateiname+'" bei „'+dup.bez+'" hinterlegt.\n\nTrotzdem zusätzlich ablegen?')) return posId;
  let erkannt=null; try{ erkannt=await _belegInhaltErkennen(file); }catch(e){ erkannt=null; }
  const gelesen=Object.assign({}, erkannt||{}); let kopie=false;
  if(!dup){ const w=await _belegZwillingFragen(d.kosten, d.ausgaben, gelesen, file.name); if(!w) return posId; kopie=w==='kopie'; if(kopie) delete gelesen.betrag; }
  if(u){ gelesen.lieferant=u.name||gelesen.lieferant||''; if((gelesen.betrag==null||gelesen.betrag==='') && !(u.belege||[]).length && !kopie) gelesen.betrag=Math.abs(+u.betrag||0); }
  const werte=nkBelegWerte(art, pos, gelesen, objJahr), jahr=art==='ausgabe' ? (werte.zurechnungsjahr||pos.zurechnungsjahr||objJahr) : objJahr;
  const beleg={ dateiname:'', jahr:jahr, angehaengtAm:heute(), schlussrechnung:false, hash:hash, originalName:file.name, schema:2, quelle:'ablage', belegdatum:gelesen.datum||nkDatumAusDateiname(file.name) };
  if(gelesen.lieferant) beleg.lieferant=gelesen.lieferant;
  if(gelesen.betrag!=null && gelesen.betrag!=='') beleg.betrag=+gelesen.betrag;
  try{
    const dir=await _dokOrdner(basis, nkBelegPfad(jahr), true);
    beleg.dateiname=await _dokSchreibeFrei(dir, _belegWunschName(art, pos, beleg, (pos.belege||[]).length, jahr), file);
  }catch(e){ alert('Konnte „'+file.name+'" nicht speichern: '+((e&&e.message)||e)); return posId; }
  const id=pos.id, key=hash||beleg.dateiname;
  _jahrgangAendern(j, x=>{
    const l=art==='kosten' ? (x.kosten||(x.kosten=[])) : (x.ausgaben||(x.ausgaben=[])); let p=l.find(q=>q.id===id);
    if(!p){ if(!neu) return; p=nkClone(neu); l.push(p); }
    Object.keys(werte).forEach(f=>{ p[f]=werte[f]; if(!p.vorschlag) p.vorschlag={}; p.vorschlag[f]=true; });
    if('betrag' in werte){ p.betragAusBeleg=true; if(p.vorjahr) p.vorjahr=false; }
    if(!p.belege) p.belege=[]; p.belege.push(nkClone(beleg)); p.verfuegbar='vorhanden';
    const b=u&&(x.objekt.umsaetze||[]).find(q=>q.id===umsatzId);
    if(b){ if(neu) b.pos={ art:art, id:id }; delete b.ohneBeleg; if(!b.belege) b.belege=[]; if(!b.belege.includes(key)) b.belege.push(key); }
  });
  saveState();
  if(u) await umsatzGleicheAnbieten('umsatz:'+j+':'+umsatzId, key);
  return id;
}
/* Klick-Auswahl als Fallback zu Drag & Drop – eine oder mehrere Dateien auf einmal. */
function belegAuswaehlen(art, idx){
  if(ordnerFehlt('Belege können hier nicht abgelegt werden.')) return;
  const inp=document.createElement('input'); inp.type='file'; inp.multiple=true;
  inp.onchange=async function(){ for(const f of [...inp.files]){ await belegHochladen(art, idx, f); }
    if(art==='ausgabe' && typeof renderAusgaben==='function') renderAusgaben();
    if(art==='kosten' && typeof renderKosten==='function') renderKosten(); };
  inp.click();
}
/* Drag & Drop einer/mehrerer Dateien auf eine BESTEHENDE Position. */
async function belegDrop(art, idx, ev){
  ev.preventDefault(); if(ev.currentTarget&&ev.currentTarget.classList) ev.currentTarget.classList.remove('drag-over');
  if(ordnerFehlt('Belege können hier nicht abgelegt werden.')) return;
  const files=(ev.dataTransfer&&ev.dataTransfer.files)?[...ev.dataTransfer.files]:[];
  for(const f of files){ await belegHochladen(art, idx, f); }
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
  let h = (umsatz ? opt('', '– bitte wählen –') : '')+opt('ausgabe', 'Sonstige Ausgabe (neu anlegen)');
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
  const umsatz=_belegZielUmsatz; let art, idx;
  if(!val){ alert('Bitte wählen, wohin der Beleg gehört.'); return; }
  if(_belegZielJahrgang!==null){
    const j=_belegZielJahrgang; closeBelegZielDialog(); let id=val==='ausgabe'?null:+val.slice(7);
    for(const f of files) id=await belegInJahrgangAblegen(j, umsatz?umsatz.id:null, f, val==='ausgabe'?'ausgabe':'kosten', id);
    renderAll(); return;
  }
  if(val==='ausgabe'){
    const objJahr=objektJahr(snapshot());
    if(!umsatz){ let g=null; try{ g=await _belegInhaltErkennen(files[0]); }catch(e){ g=null; }
      const w=await _ausgabeZwillingFragen(state.ausgaben, g||{}, files[0].name); if(!w){ closeBelegZielDialog(); return; }
      if(w!=='neu'){ art='ausgabe'; idx=state.ausgaben.findIndex(a=>a.id===w); } }
    if(idx===undefined){
    const neu=Object.assign(nkAusgabeNeu(objJahr), { herkunft:'beleg' }, nkDateiVorschlagAusName(files[0].name, objJahr),
      nkDatumAusDateiname(files[0].name)&&!umsatz ? { vorschlag:{ datum:true } } : {},
      umsatz ? { bez:umsatz.zweck||umsatz.name||'', dienstleister:umsatz.name||'', datum:umsatz.datum||'', betrag:Math.abs(umsatz.betrag), zurechnungsjahr:umsatz.jahr||objJahr } : {});
    store.addAusgabePos(neu);
    art='ausgabe'; idx=state.ausgaben.length-1;
    }
  } else if(val==='kosten_neu'){
    const name=((document.getElementById('belegzieldlg_neu_name')||{}).value||'').trim();
    if(!name){ alert('Bitte einen Namen für die neue Kostenart eingeben.'); return; }
    store.addKostenOben(name);
    art='kosten'; idx=state.kosten.findIndex(k=>k.bez===name);
    if(idx<0){ closeBelegZielDialog(); return; }
  } else if(val.indexOf('kosten:')===0){
    const zielId=+val.slice(7);
    idx=state.kosten.findIndex(k=>k.id===zielId);
    if(idx<0){ closeBelegZielDialog(); return; }
    art='kosten';
  } else { closeBelegZielDialog(); return; }
  closeBelegZielDialog();
  if(umsatz){ ensureIds(); store.setUmsatzFeld(umsatz.id,'pos',{ art:art, id:(art==='kosten'?state.kosten:state.ausgaben)[idx].id }); }
  for(const f of files){ await belegHochladen(art, idx, f, umsatz); }
  if(umsatz){ renderAll(); return; }
  belegZeileAufblinken(art, idx);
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
  if(!root){ btn.textContent='Beleg-Eingang einrichten'; btn.title='Objektordner anlegen; danach Belege in dessen Unterordner „Eingang" legen'; return; }
  if(!(await _dokPermStill(root))){ btn.textContent='Eingang prüfen'; btn.title='Zugriff auf den Objektordner „'+root.name+'" erteilen und den Eingang einlesen'; return; }
  const n=(await _eingangDateien(root)).length;
  btn.textContent = n ? 'Eingang einlesen ('+n+')' : 'Eingang leer';
  btn.title = n ? (n+' Datei(en) im Ordner „'+root.name+' / Eingang" – einlesen und abheften') : ('Lege Belege in den Ordner „'+root.name+' / Eingang", dann hier einlesen');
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
  _eingang={ root, eintraege, fertig:false };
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
  h+=opt('ausgabe', 'Sonstige Ausgabe (neu anlegen)');
  const ks=(d.kosten||[]).filter(k=>k.id!=null);
  if(ks.length) h+='<optgroup label="Kostenart">'+ks.map(k=>opt('kosten:'+k.id, k.bez||'(ohne Bezeichnung)')).join('')+'</optgroup>';
  return h;
}
function renderEingangDialog(){
  const box=document.getElementById('eingangdlg_liste'), info=document.getElementById('eingangdlg_info'), ok=document.getElementById('eingangdlg_ok');
  if(!box || !_eingang) return;
  const E=_eingang.eintraege;
  objekte[aktivIdx]=snapshot();
  const jahrgaenge=nkObjektJahrgaenge(objekte, state.objekt.id);
  const jahre=Object.keys(jahrgaenge).sort();
  const zaehl=st=>E.filter(e=>(e.ergebnis||e.status)===st).length;
  if(!E.length){ info.textContent='Der Eingang ist leer. Lege Belege in den Ordner „'+_eingang.root.name+' / Eingang" und lies ihn dann erneut ein.'; box.innerHTML=''; if(ok) ok.hidden=true; return; }
  if(_eingang.fertig){
    info.textContent='Ergebnis: '+zaehl('abgeheftet')+' abgeheftet, '+E.filter(e=>e.status==='neu' && e.ergebnis!=='abgeheftet').length+' im Eingang verblieben, '+zaehl('doppelt')+' als Doppel nach „Eingang/Doppelt" verschoben, '+zaehl('nicht_lesbar')+' nicht lesbar.';
  } else {
    info.textContent='Prüfe die Vorschläge und wähle je Beleg das Ziel. „Abheften" verschiebt die Datei nach „Belege/<Jahr>" und benennt sie nach Datum, Lieferant, Bezeichnung und Betrag. Ohne Ziel bleibt sie im Eingang.';
  }
  if(ok) ok.hidden=_eingang.fertig || !E.some(e=>e.status==='neu');
  const alle=document.getElementById('eingangdlg_alle'); if(alle) alle.hidden=_eingang.fertig || !E.some(e=>e.status==='neu' && !e.ergebnis && _eingangOffeneVorschlaege(e).length);
  box.innerHTML='<div class="eingang-kopf"><span>Datei</span><span>Datum</span><span>Lieferant</span><span>Betrag (€)</span><span>Jahr</span><span>Ziel</span></div>'+E.map((e,i)=>{
    const datei='<span class="eingang-datei" title="'+esc(e.name)+'">'+esc(e.name)+(e.status==='neu' && !e.ergebnis ? ' <button type="button" class="linklike" onclick="eingangOeffnen('+i+')">öffnen</button>' : '')+'</span>';
    if(e.status==='doppelt' || e.status==='nicht_lesbar' || e.ergebnis){
      let txt;
      if(e.ergebnis==='abgeheftet') txt='abgeheftet als „'+e.zielName+'" ('+e.zielText+')';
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
    return '<div class="eingang-zeile">'+datei+
      wrap('datum','<input type="date" value="'+esc(e.datum||'')+'" onchange="eingangFeld('+i+',\'datum\',this.value)">')+
      wrap('lieferant','<input value="'+esc(e.lieferant||'')+'" placeholder="z. B. Stadtwerke" onchange="eingangFeld('+i+',\'lieferant\',this.value)">')+
      wrap('betrag','<input value="'+esc(e.betrag||'')+'" placeholder="0,00" inputmode="decimal" onchange="eingangFeld('+i+',\'betrag\',this.value)">')+
      wrap('jahr','<select onchange="eingangFeld('+i+',\'jahr\',this.value)">'+jahrOpts+'</select>')+
      '<select onchange="eingangFeld('+i+',\'ziel\',this.value)">'+_eingangZielOptionen(e, jahrgaenge)+'</select>'+warn+offen+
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
async function eingangOeffnen(i){
  if(!_eingang) return; const e=_eingang.eintraege[i]; if(!e) return;
  try{ const dir=await _eingangDir(_eingang.root,false); const f=await (await dir.getFileHandle(e.name)).getFile();
    const url=URL.createObjectURL(f); window.open(url,'_blank'); setTimeout(()=>URL.revokeObjectURL(url),60000); }
  catch(err){ alert('Datei nicht gefunden – wurde sie evtl. außerhalb verschoben/gelöscht?'); }
}
/* Nächste freie Positions-ID eines (nicht aktiven) Jahrgangs – gleiche Logik wie ensureIds(). */
function _naechstePosId(d){ let max=0; const b=o=>{ if(o&&o.id>max) max=o.id; };
  (d.einheiten||[]).forEach(e=>{ b(e); (e.mv||[]).forEach(b); }); (d.kosten||[]).forEach(b); (d.ausgaben||[]).forEach(b); return max+1; }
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
  const heute=new Date().toISOString().slice(0,10);
  for(const e of _eingang.eintraege){
    if(e.status!=='neu' || e.ergebnis) continue;
    if(!e.ziel){ e.grund='kein Ziel gewählt – bleibt im Eingang'; continue; }
    if(_eingangOffeneVorschlaege(e).length){ e.grund='erkannte Werte noch nicht bestätigt – bleibt im Eingang'; continue; } /* US-140: nichts ungeprüft übernehmen */
    const j=jahrgaenge[e.jahr];
    if(j===undefined){ e.grund='Abrechnungsjahr '+(e.jahr||'?')+' noch nicht angelegt – bleibt im Eingang'; continue; }
    const aktiv = j===aktivIdx;
    const d = aktiv ? snapshot() : objekte[j];
    const betrag = String(e.betrag||'').trim() ? nkParseBetrag(e.betrag) : '';
    const w0=await _belegZwillingFragen(d.kosten, d.ausgaben, { betrag:betrag, datum:e.datum, lieferant:e.lieferant }, e.name); if(!w0){ e.grund='bleibt im Eingang'; continue; }
    const kopie=w0==='kopie'; let zuAusgabe=null;
    if(e.ziel==='ausgabe' && !kopie){ const w1=await _ausgabeZwillingFragen(d.ausgaben, { betrag:betrag, datum:e.datum, lieferant:e.lieferant }, e.name); if(!w1){ e.grund='bleibt im Eingang'; continue; } if(w1!=='neu') zuAusgabe=w1; }
    if(e.ziel==='ausgabe' && kopie){ const z=nkBelegZwilling(d.kosten, d.ausgaben, { betrag:betrag, datum:e.datum, lieferant:e.lieferant }); if(z.art==='ausgabe') zuAusgabe=z.id; else e.ziel='kosten:'+z.id; } /* Kopie gehört zur schon erfassten Rechnung */
    const beleg = { dateiname:'', jahr:e.jahr, angehaengtAm:heute, schlussrechnung:false, hash:e.hash, originalName:e.name,
      schema:2, quelle:'eingang', belegdatum:e.datum||'', lieferant:String(e.lieferant||'').trim(), betrag:kopie?'':betrag };
    let art, pos, kIdx=-1, neueAusgabe=null;
    if(e.ziel==='ausgabe'){
      art='ausgabe';
      neueAusgabe=Object.assign(nkAusgabeNeu(e.jahr), { herkunft:'beleg', bez:nkDateiVorschlagAusName(e.name, e.jahr).bez, datum:e.datum||'', dienstleister:beleg.lieferant, betrag:betrag===''?0:betrag, zurechnungsjahr:e.jahr });
      pos=neueAusgabe; if(zuAusgabe!=null) pos=d.ausgaben.find(a=>a.id===zuAusgabe);
    } else {
      art='kosten';
      const kid=+String(e.ziel).slice(7);
      kIdx=(d.kosten||[]).findIndex(k=>k.id===kid); pos=d.kosten[kIdx];
      if(!pos){ e.grund='Kostenart nicht mehr vorhanden – bleibt im Eingang'; continue; }
    }
    try{
      const zielDir=await _dokOrdner(root, nkBelegPfad(e.jahr), true);
      e.zielName=await _dokVerschieben(eingangDir, e.name, zielDir, _belegWunschName(art, pos, beleg, (pos.belege||[]).length, e.jahr), e.hash);
    }catch(err){ e.grund='konnte nicht verschoben werden: '+((err&&err.message)||err)+' – bleibt im Eingang'; continue; }
    beleg.dateiname=e.zielName;
    e.zielText=(art==='ausgabe'?'Sonstige Ausgabe':(pos.bez||'Kostenart'))+', '+e.jahr;
    if(aktiv){
      if(art==='ausgabe'){ if(zuAusgabe==null){ store.addAusgabePos(neueAusgabe); ensureIds(); } const idx=zuAusgabe==null?state.ausgaben.length-1:state.ausgaben.findIndex(a=>a.id===zuAusgabe); store.addBeleg('ausgabe', idx, beleg); store.setAusgabeFeld(idx,'verfuegbar','vorhanden'); }
      else { store.setBelegWerte('kosten', kIdx, nkBelegWerte('kosten', pos, beleg, e.jahr), true); store.addBeleg('kosten', kIdx, beleg); store.setKostenFeld(kIdx,'verfuegbar','vorhanden'); }
    } else {
      const neueId = art==='ausgabe' ? _naechstePosId(objekte[j]) : null;
      _jahrgangAendern(j, function(dd){
        if(art==='ausgabe' && zuAusgabe!=null){ const a=(dd.ausgaben||[]).find(x=>x.id===zuAusgabe); if(a){ if(!a.belege) a.belege=[]; a.belege.push(nkClone(beleg)); a.verfuegbar='vorhanden'; } }
        else if(art==='ausgabe'){ if(!dd.ausgaben) dd.ausgaben=[]; dd.ausgaben.push(Object.assign(nkClone(neueAusgabe), { id:neueId, belege:[nkClone(beleg)], verfuegbar:'vorhanden' })); }
        else { const k=(dd.kosten||[]).find(x=>x.id===pos.id); if(k){ const w=nkBelegWerte('kosten', k, beleg, e.jahr); Object.assign(k, w); if('betrag' in w){ k.betragAusBeleg=true; k.vorjahr=false; } if(!k.belege) k.belege=[]; k.belege.push(nkClone(beleg)); k.verfuegbar='vorhanden'; } }
      });
    }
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
    if(objekte[idx] && objekte[idx].objekt && objekte[idx].objekt.id===oid) dateiSigs[idx]=nkSig(daten);
    return { ok:true, dateiname:dateiname, ordner:root.name };
  }catch(e){ return { ok:false, grund:'fehler', ordner:root.name, fehler:(e&&e.message)||String(e) }; }
}
/* Ralf-Vorgabe 2026-07-08: JSON-Speicherstand ("Speichern unter") als KIND des
   Objekt-Stammordners ablegen statt an einem beliebigen, unabhängigen Ort (showSaveFilePicker) –
   siehe speichernUnter() in view-shell.js. Legt den Stammordner bei Bedarf gleich mit an. */
async function dokJsonSpeichern(objekt, dateiname, jsonText){
  const root=await dokObjektRootSicherstellen(objekt);
  if(!root) return { ok:false };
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
    'Alle Dateien aus '+bezeichnung+' in einen neuen Ordner verschieben?\n\nDanach ist der neue Ordner aktiv; der bisherige wird geleert.',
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
    const alterName=quelle.name;
    _dokObjektRootCache[state.objekt.id]=ziel; await _dokObjektRootSetzen(state.objekt.id, ziel);
    alert('Umzug abgeschlossen: „'+alterName+'" → „'+ziel.name+'".');
    if(typeof renderMieterVertrag==='function') renderMieterVertrag();
    return {ok:true};
  }catch(e){
    alert('Umzug fehlgeschlagen: '+((e&&e.message)||e)+'\n\nDer bisherige Ordner '+bezeichnung+' bleibt unverändert aktiv, es sind keine Daten verloren gegangen.');
    return {ok:false};
  }
}
