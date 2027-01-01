/* view-protokoll.js – Übergabeprotokoll (US-163). Hauptweg ist Papier: vorbereiten, drucken, vor Ort ausfüllen, danach
   Zählerstände und Schlüssel nachtragen und den Scan ablegen. „Am Gerät ausfüllen“ füllt dasselbe Blatt am Bildschirm.
   Geöffnet wird es aus der Checkliste „Mieterwechsel“ (view-wechsel.js). wx.prot: 0 = zu, 1..3 = Schritt, 4 = am Gerät. */
let wpSchon=false; const wpOffen=new Set();
const WP_UNTERLAGEN=['Hausordnung','Hinweise zum Heizen und Lüften','Bedienungsanleitungen','Wohnungsgeberbestätigung','Datenschutzhinweise'];
function _wpArt(){ return wx.ph==='auszug'?'aus':'ein'; }
/* Alles, was Ansicht und PDF brauchen. u = aktuelle Übergabe, v = Gegenstück zum Vergleich (kann null sein). */
function _wpDaten(e){ const P=nkProtokoll(e.protokoll), w=e.wechsel, d=nkWechselDaten(e,state.objekt), art=_wpArt(), alt=w.altId||(w.leer?0:(nkWechselAlt(e,state.objekt)||{}).id)||0, key=String(art==='aus'?alt:(w.neuId||'neu'));
  const leer=nkProtokoll({raeume:[],ueb:{neu:{}}}).ueb.neu, U=P.ueb[key]||leer, A=alt?P.ueb[String(alt)]:null, m=art==='aus'?e.mv.find(x=>x.id===alt):d.neu;
  return { P, art, key, u:U[art], v:A?A[art==='aus'?'ein':'aus']:null, name:m?m.mieter:art==='aus'?U.name:w.nach, tag:U[art].tag||(art==='aus'?d.aus:d.ein) }; }
/* Eine Änderung: geprüfte Kopie holen, ändern, speichern. zeig = Feld, das nach dem Neuzeichnen den Fokus bekommt. */
function _wpAendere(tun, zeig){ const e=_wxE(); if(!e) return; const x=_wpDaten(e), P=x.P; e.protokoll=P; tun(P,()=>{ if(!P.ueb[x.key]) P.ueb[x.key]=nkProtokoll({raeume:[],ueb:{neu:{}}}).ueb.neu; P.ueb[x.key].name=x.name||''; return P.ueb[x.key][x.art]; });
  commit(); if(zeig!==undefined) wxZeige(zeig); }
/* Werte des künftigen Mieters („neu“) nach dem Anlegen seinem Mietverhältnis geben, beim Verwerfen entfernen (id 0). */
function wpZuordnen(e, id){ const u=e.protokoll&&e.protokoll.ueb; if(!u||!u.neu) return; if(id) u[id]=u.neu; delete u.neu; }
function wpAuf(){ wx.prot=wx.prot?0:1; wxZeige('wp_knopf'); }
function wpSchritt(n){ if(n===2||n===4){ if(!ensurePdfLib()) return; } wx.prot=n; wxZeige(n<4?'wp_s'+n:'wp_zurueck'); }
/* ---------- Listen: Räume, Punkte, Zähler, Schlüssel ---------- */
function wpText(liste, id, feld, v, raum){ _wpAendere(P=>{ const l=liste==='t'?P.raeume.find(r=>r.id===raum).t:P[liste], x=l.find(y=>y.id===id); if(x) x[feld]=v.trim(); }); }
function wpNeu(liste, raum){ const id=nkProtokoll(_wxE().protokoll).nr+1; if(raum) wpOffen.add(raum);
  _wpAendere(P=>{ P.nr=id; if(liste==='t') P.raeume.find(r=>r.id===raum).t.push({id,n:'',z:''}); else P[liste].push(liste==='zae'?{id,a:'',ort:'',nr:''}:{id,a:'',nr:''}); },'wp_n_'+id); }
function wpRaumNeu(){ const n=_wxWert('wp_raum'); if(!n) return; const el=document.getElementById('wp_raum'); el.value=''; _wpAendere(P=>{ const id=++P.nr; P.raeume.push({id,n,t:nkProtokollPunkte(n).map(p=>({id:++P.nr,n:p,z:''}))}); wpOffen.add(id); },'wp_raum'); }
function wpWeg(liste, id, raum){ const e=_wxE(), P=nkProtokoll(e.protokoll), l=liste==='t'?P.raeume.find(r=>r.id===raum).t:P[liste], x=l.find(y=>y.id===id);
  _wxAendere(e,'„'+(x.n||x.a||'Eintrag')+'“ entfernt.',()=>{ l.splice(l.indexOf(x),1); e.protokoll=P; }); }
function wpBlock(k, an){ _wpAendere(P=>{ P.bl[k]=an; }); }
function wpWert(feld, v){ _wpAendere((P,u)=>{ u()[feld]=v; }); }
function wpStand(art, id, v){ _wpAendere((P,u)=>{ u()[art][id]=v.trim(); }); const el=document.getElementById('wp_i_'+id); if(el) el.innerHTML=_wpInfo(_wpDaten(_wxE()),art,id); }
function _wpInfo(x, art, id){ const r=art==='st'?nkZaehlerVergleich(x.v&&x.v.st[id],x.u.st[id],x.art==='aus'?'Einzug':'Auszug'):x.art==='aus'?nkSchluesselVergleich(x.v&&x.v.sch[id],x.u.sch[id]):{text:''}; return r.text?'<span class="'+(r.warn?'wx-rot':'wx-mut')+'">'+esc(r.text)+'</span>':''; }
/* ---------- Ansicht ---------- */
function _wpEingabe(id, label, wert, tun, mehr){ return '<input type="text"'+(id?' id="'+id+'"':'')+' aria-label="'+label+'" value="'+esc(wert)+'" onchange="'+tun+'" '+(mehr||'')+'>'; }
function _wpWegKnopf(liste, id, raum){ return '<button type="button" class="linklike" aria-label="Eintrag entfernen" onclick="wpWeg(\''+liste+'\','+id+(raum?','+raum:'')+')">löschen</button>'; }
function _wpSonstiges(x){ return '<div class="wp-box"><h4><label for="wp_sonst">Sonstiges</label></h4><p class="wx-mut">Freier Text, der im Protokoll steht. Auf dem Ausdruck bleiben darunter Zeilen zum Schreiben frei.</p><textarea id="wp_sonst" onchange="wpWert(\'sonst\',this.value)">'+esc(x.u.sonst)+'</textarea></div>'; }
function _wpStaende(x){ return '<div class="wp-box"><h4>Zählerstände</h4>'+x.P.zae.map(z=>'<div class="wp-z" style="--sp:3"><span>'+esc(z.a)+' <span class="wx-mut">'+esc([z.ort,z.nr].filter(Boolean).join(', '))+'</span></span><input type="text" inputmode="decimal" data-freitext id="wp_st_'+z.id+'" aria-label="Stand '+esc(z.a+' '+z.ort)+'" value="'+esc(x.u.st[z.id]||'')+'" onchange="wpStand(\'st\','+z.id+',this.value)"><span id="wp_i_'+z.id+'">'+_wpInfo(x,'st',z.id)+'</span></div>').join('')+'</div>'+
  '<div class="wp-box"><h4>Schlüssel '+(x.art==='aus'?'zurückgegeben':'übergeben')+'</h4>'+x.P.sch.map(s=>'<div class="wp-z" style="--sp:3"><span>'+esc(s.a)+' <span class="wx-mut">'+esc(s.nr)+'</span></span><input type="number" min="0" id="wp_sch_'+s.id+'" aria-label="Anzahl '+esc(s.a)+'" value="'+esc(x.u.sch[s.id]||'')+'" onchange="wpStand(\'sch\','+s.id+',this.value)"><span id="wp_i_'+s.id+'">'+_wpInfo(x,'sch',s.id)+'</span></div>').join('')+'</div>'+
  (x.art==='aus'?'<div class="wp-box"><h4><label for="wp_adr">Neue Anschrift</label></h4>'+_wpEingabe('wp_adr','Neue Anschrift',x.u.adr,"wpWert('adr',this.value.trim())",'placeholder="für die Nebenkosten- und die Kautionsabrechnung" style="width:100%"')+'</div>':''); }
function _wpScan(ei){ return '<div class="wp-box"><h4>Unterschriebenes Protokoll</h4><p class="wx-mut">Scan oder Handyfoto. Die Datei kommt in den Ordner des Mieters, und der Punkt in der Checkliste wird abgehakt.</p><button type="button" class="btn-ghost" onclick="wxDokument('+ei+',wpAbgelegt)">Scan ablegen</button></div>'; }
function wpAbgelegt(){ const e=_wxE(); if(!e) return; e.wechsel.L[wx.ph].forEach(p=>{ if(p.a==='Protokoll ablegen'&&!p.s) p.s=heute(); }); commit(); wxZeige('wp_knopf'); }
function _wpAuf(id){ return (wpOffen.has(id)?' open':'')+' ontoggle="wpOffen[this.open?\'add\':\'delete\']('+id+')"'; }
function wpHtml(e, ei){ const x=_wpDaten(e), P=x.P, s=wx.prot;
  if(s===4) return '<div class="wx-innen wp-innen">'+_wpGeraet(x,ei)+'</div>';
  let h='<div class="wx-phasen">'+[['1. Vorbereiten','Räume, Zähler, Schlüssel'],['2. Drucken','Vor Ort von Hand ausfüllen'],['3. Nachtragen','Stände, Schlüssel, Scan']].map(([a,b],i)=>'<button type="button" id="wp_s'+(i+1)+'" aria-pressed="'+(s===i+1)+'" onclick="wpSchritt('+(i+1)+')"><b>'+a+'</b><span class="wx-mut">'+b+'</span></button>').join('')+'</div>';
  if(s===1) h+='<div class="wp-box"><h4>Räume und Ausstattung</h4><p class="wx-mut">Gilt für diese Wohnung und wird beim nächsten Mal wieder vorgeschlagen. Der letzte bekannte Zustand, zum Beispiel „Anstrich 12/2020“, wird mitgedruckt.</p>'+
      P.raeume.map(r=>'<details'+_wpAuf(r.id)+'><summary>'+esc(r.n)+' <span class="wx-mut">'+r.t.length+(r.t.length===1?' Punkt':' Punkte')+'</span></summary>'+r.t.map(t=>'<div class="wp-z">'+_wpEingabe('wp_n_'+t.id,'Punkt',t.n,"wpText('t',"+t.id+",'n',this.value,"+r.id+")")+_wpEingabe('wp_z_'+t.id,'Letzter bekannter Zustand',t.z,"wpText('t',"+t.id+",'z',this.value,"+r.id+")",'placeholder="letzter bekannter Zustand"')+_wpWegKnopf('t',t.id,r.id)+'</div>').join('')+
        '<div class="wx-kopf"><button type="button" class="linklike" onclick="wpNeu(\'t\','+r.id+')">+ Punkt</button><button type="button" class="linklike" onclick="wpWeg(\'raeume\','+r.id+')">Raum löschen</button></div></details>').join('')+
      '<form class="wx-neu" onsubmit="event.preventDefault();wpRaumNeu()"><input type="text" id="wp_raum" aria-label="Raum ergänzen" placeholder="Raum ergänzen, zum Beispiel Arbeitszimmer"><button class="btn-ghost">Hinzufügen</button></form></div>'+
    '<div class="wp-box"><h4>Zähler</h4>'+P.zae.map(z=>'<div class="wp-z" style="--sp:3">'+_wpEingabe('wp_n_'+z.id,'Zähler',z.a,"wpText('zae',"+z.id+",'a',this.value)",'placeholder="Zähler"')+_wpEingabe('','Ort',z.ort,"wpText('zae',"+z.id+",'ort',this.value)",'placeholder="Ort"')+_wpEingabe('wp_znr_'+z.id,'Zählernummer',z.nr,"wpText('zae',"+z.id+",'nr',this.value)",'placeholder="Nummer"')+_wpWegKnopf('zae',z.id)+'</div>').join('')+'<p><button type="button" class="linklike" onclick="wpNeu(\'zae\')">+ Zähler</button></p></div>'+
    '<div class="wp-box"><h4>Schlüssel</h4>'+P.sch.map(z=>'<div class="wp-z">'+_wpEingabe('wp_n_'+z.id,'Schlüssel',z.a,"wpText('sch',"+z.id+",'a',this.value)",'placeholder="Schlüssel"')+_wpEingabe('','Schließungsnummer',z.nr,"wpText('sch',"+z.id+",'nr',this.value)",'placeholder="Schließung-Nr."')+_wpWegKnopf('sch',z.id)+'</div>').join('')+'<p><button type="button" class="linklike" onclick="wpNeu(\'sch\')">+ Schlüssel</button></p></div>'+
    _wpSonstiges(x)+'<div class="wp-box"><h4>Was soll noch auf das Blatt?</h4>'+Object.keys(NK_PROTOKOLL_BLOECKE).map(k=>'<label class="wp-ck"><input type="checkbox" '+(P.bl[k]?'checked':'')+' onchange="wpBlock(\''+k+'\',this.checked)">'+esc(NK_PROTOKOLL_BLOECKE[k])+'</label>').join('')+'</div>'+
    '<button type="button" class="btn-primary" onclick="wpSchritt(2)">Weiter zum Drucken</button>';
  if(s===2){ const n=wpPdf(e).internal.getNumberOfPages(); h+='<div class="wp-box"><h4>'+(x.art==='aus'?'Auszug':'Einzug')+(x.name?' mit '+esc(x.name):'')+'</h4><div class="wx-felder" style="margin-top:8px">'+_wpTermin(x)+'</div>'+
    '<p class="wx-mut">'+n+' Seiten. Drucke zwei Ausfertigungen, eine für dich und eine für den Mieter. Vor Ort kreuzt ihr je Punkt „i. O.“ an oder schreibt den Mangel daneben. Am Ende unterschreiben beide.</p><button type="button" class="btn-primary" id="wp_pdf" onclick="wpSpeichern()">PDF zum Ausdrucken</button></div>'+
    '<p class="wx-mut">Lieber mit Laptop oder Tablet? <button type="button" class="linklike" onclick="wpSchritt(4)">Am Gerät ausfüllen</button></p>'; }
  if(s===3) h+=_wpStaende(x)+_wpScan(ei)+'<p class="wx-mut">Mängel musst du nicht abtippen, sie stehen im Scan. Hat sich etwas dauerhaft geändert, zum Beispiel ein neuer Anstrich, trag es unter „Vorbereiten“ ein. Dann steht es im nächsten Protokoll.</p>';
  return '<div class="wx-innen wp-innen">'+h+'</div>'; }
function _wpTermin(x){ return _wxFeld('Datum der Übergabe','<input type="date" id="wp_tag" value="'+esc(x.tag)+'" onchange="wpWert(\'tag\',this.value)">')+_wxFeld('Uhrzeit','<input type="time" id="wp_zeit" value="'+esc(x.u.zeit)+'" onchange="wpWert(\'zeit\',this.value)">'); }
/* ---------- Am Gerät ausfüllen ---------- */
function _wpPk(u, id){ return u.pk[id]||(u.pk[id]={o:false,m:'',w:'',b:''}); }
function wpPunkt(id, feld, v){ _wpAendere((P,u)=>{ const p=_wpPk(u(),id); p[feld]=v; if(feld==='o'&&v) Object.assign(p,{m:'',w:'',b:''}); if(feld==='m'&&v) p.o=false; }, feld==='o'||feld==='m'?(feld==='m'&&v?'wp_w_':'wp_'+feld+'_')+id:undefined); }
function wpRest(rid){ _wpAendere((P,u)=>{ const U=u(); P.raeume.find(r=>r.id===rid).t.forEach(t=>{ const p=_wpPk(U,t.id); if(!p.m) p.o=true; }); },'wp_rest_'+rid); }
function wpVomAuszug(id){ const m=_wpDaten(_wxE()).v.pk[id].m; wpPunkt(id,'m',m); }
function _wpGeraet(x, ei){ return '<div class="wx-kopf"><h3>Am Gerät ausfüllen</h3><button type="button" class="linklike" id="wp_zurueck" onclick="wpSchritt(2)">Zurück zum Ausdruck für Papier</button></div><div class="wx-felder" style="margin-top:8px">'+_wpTermin(x)+'</div>'+_wpStaende(x)+
  '<div class="wp-box"><h4>Räume</h4>'+x.P.raeume.map(r=>{ const f=r.t.filter(t=>{ const p=x.u.pk[t.id]; return p&&(p.o||p.m); }).length;
    return '<details'+_wpAuf(r.id)+'><summary>'+esc(r.n)+' <span class="wx-mut">'+f+' von '+r.t.length+' geprüft</span></summary>'+r.t.map(t=>{ const p=x.u.pk[t.id]||{}, a=x.art==='ein'&&x.v&&x.v.pk[t.id]&&x.v.pk[t.id].m;
      return '<div class="wp-pk"><label class="wp-ck"><input type="checkbox" id="wp_o_'+t.id+'" '+(p.o?'checked':'')+' onchange="wpPunkt('+t.id+',\'o\',this.checked)">'+esc(t.n)+' in Ordnung</label>'+(t.z?'<span class="wx-mut">Zuletzt: '+esc(t.z)+'</span>':'')+
        (a&&!p.m?'<div class="wx-mut">Beim Auszug notiert: '+esc(a)+' <button type="button" class="linklike" onclick="wpVomAuszug('+t.id+')">Besteht noch, übernehmen</button></div>':'')+
        '<div class="wp-z" style="--sp:'+(p.m?3:1)+'">'+_wpEingabe('wp_m_'+t.id,'Mangel oder Bemerkung zu '+esc(t.n),p.m||'','wpPunkt('+t.id+",'m',this.value.trim())",'placeholder="Mangel oder Bemerkung"')+
        (p.m?'<select id="wp_w_'+t.id+'" aria-label="Wer behebt es?" onchange="wpPunkt('+t.id+',\'w\',this.value)">'+[['','Wer behebt es? offen'],['Mieter','Mieter behebt es'],['Vermieter','Vermieter behebt es']].map(([v,l])=>'<option value="'+v+'"'+(v===(p.w||'')?' selected':'')+'>'+l+'</option>').join('')+'</select><input type="date" aria-label="Bis wann?" value="'+esc(p.b||'')+'" onchange="wpPunkt('+t.id+',\'b\',this.value)">':'')+'</div></div>'; }).join('')+
      '<p><button type="button" class="linklike" id="wp_rest_'+r.id+'" onclick="wpRest('+r.id+')">Übrige sind in Ordnung</button></p></details>'; }).join('')+'</div>'+_wpSonstiges(x)+
  '<div class="wp-box"><h4>Unterschreiben</h4><p class="wx-mut">Lade das ausgefüllte PDF herunter, druckt und unterschreibt es. Was nicht geprüft ist, bleibt auf dem Blatt offen.</p><button type="button" class="btn-primary" id="wp_pdf" onclick="wpSpeichern()">PDF zum Unterschreiben</button></div>'+_wpScan(ei); }
/* ---------- PDF (mm, A4). Neutral formuliert, weil der Mieter es mit unterschreibt. ---------- */
function wpSpeichern(){ const e=_wxE(), x=_wpDaten(e); wpPdf(e).save(pdfSafeName('Uebergabeprotokoll '+(x.art==='aus'?'Auszug':'Einzug')+' '+e.name+(x.name?' '+x.name:''))+'.pdf'); }
function wpPdf(e){ const x=_wpDaten(e), P=x.P, u=x.u, v=x.v||{st:{},sch:{}}, aus=x.art==='aus', titel='Übergabeprotokoll '+(aus?'Auszug':'Einzug'), d=neuesPdf('mm'), L=15, R=195, U=280; let y=18;
  const F=(g,st)=>{ d.setFont('Arimo',st||'normal'); d.setFontSize(g||9.5); }, t=(s,px,g,st,o)=>{ F(g,st); d.text(String(s),px,y,o); }, neu=()=>{ d.addPage(); y=18; }, platz=h=>{ if(y+h>U) neu(); };
  const li=(a,b,yy)=>{ d.setDrawColor(120); d.setLineWidth(.2); d.line(a,yy==null?y+1:yy,b,yy==null?y+1:yy); };
  const box=(px,yy,an)=>{ d.setDrawColor(60); d.setLineWidth(.25); d.rect(px,yy-3.2,3.8,3.8); if(an){ d.setLineWidth(.5); d.line(px+.7,yy-2.5,px+3.1,yy-.1); d.line(px+3.1,yy-2.5,px+.7,yy-.1); } };
  const H=(s,h)=>{ platz(h||30); y+=5; t(s,L,12.5,'bold'); li(L,R,y+1.8); y+=8; }, leer=n=>{ for(let i=0;i<n;i++){ platz(9); y+=2; li(L,R); y+=6.5; } };
  const zeile=(xs,c,h)=>{ F(); const z=c.map((s,i)=>s?d.splitTextToSize(String(s),(xs[i+1]||R)-xs[i]-2):[]), hh=Math.max(h,Math.max(...z.map(a=>a.length))*4.2+3); if(y-5+hh>U&&y>40) return false;
    z.forEach((a,i)=>{ F(); if(a.length) d.text(a,xs[i],y); }); d.setDrawColor(190); d.setLineWidth(.15); d.line(L,y-5+hh,R,y-5+hh); y+=hh; return true; };
  const tab=(k,xs,rows,h,nach)=>{ const kz=()=>{ d.setTextColor(90); k.forEach((s,i)=>t(s,xs[i],8)); d.setTextColor(0); li(L,R,y+1.5); y+=6.5; }; platz(7+h); kz(); rows.forEach((r,i)=>{ let y0=y; if(!zeile(xs,r,h)){ neu(); kz(); y0=y; zeile(xs,r,h); } if(nach) nach(y0,i); }); };
  const kreuz=a=>a.forEach(s=>{ platz(7); box(L,y); t(s,L+6); y+=6.5; });
  const absatz=(s,px)=>{ F(); d.splitTextToSize(String(s),R-px).forEach(l=>{ platz(5); t(l,px); y+=4.6; }); };
  const datum=s=>s?fmtDatum(s):'';
  t(titel,L,18,'bold'); y+=9;
  [['Wohnung',[state.objekt.addr,e.name].filter(Boolean).join(', ')],['Vermieter',(state.zahlung||{}).empfaenger],['Mieter',x.name],['Datum, Uhrzeit',[datum(x.tag),u.zeit?u.zeit+' Uhr':''].filter(Boolean).join(', ')],['Weitere Anwesende','']].forEach(([k,w])=>{ t(k,L,9.5,'bold'); if(w){ absatz(w,L+42); y+=1.9; } else { li(L+42,R); y+=6.5; } });
  H('Zählerstände'); tab(['Zähler','Ort','Nummer','Stand Einzug','Stand Auszug'],[L,52,86,120,158],P.zae.map(z=>[z.a,z.ort,z.nr,aus?v.st[z.id]:u.st[z.id],aus?u.st[z.id]:'']).concat([['','','','','']]),8.5);
  if(P.bl.kontakt){ H(aus?'Neue Anschrift und Kontakt des Mieters':'Kontakt des Mieters',40); if(aus&&u.adr){ absatz(u.adr,L); y+=3; } (aus?(u.adr?[]:['Straße, Hausnummer','PLZ, Ort']).concat('E-Mail','Telefon'):['E-Mail','Telefon','Kontakt für Notfälle']).forEach(k=>{ platz(8); t(k,L); li(L+42,R); y+=8; }); }
  if(P.raeume.length){ H('Zustand der Räume',45); t('i. O. ankreuzen oder Mangel eintragen (was, wo, wie groß). Gemeinsam Fotos machen.',L,8.5); y+=6;
    P.raeume.forEach(r=>{ platz(34); y+=2; t(r.n,L,11,'bold'); y+=5.5; tab(['Punkt','letzter bekannter Zustand','i. O.','Mangel oder Bemerkung'],[L,62,107,120],r.t.map(p=>[p.n,p.z,'',(u.pk[p.id]||{}).m]).concat([['Sonstiges','','','']]),8,(y0,i)=>{ if(i<r.t.length) box(108,y0,(u.pk[r.t[i].id]||{}).o); }); y+=3; }); }
  H('Gesamteindruck',62); kreuz(['Keine Schäden festgestellt','Schäden wie oben eingetragen']); y+=2; t('Die Wohnung wurde übergeben:',L); y+=6.5; kreuz(['leer','besenrein','gründlich gereinigt (Fenster, Böden, Bad, Küche)','mit folgenden Gegenständen, die nicht zur Wohnung gehören:']); leer(1);
  const rest=P.raeume.flatMap(r=>r.t.filter(p=>(u.pk[p.id]||{}).w).map(p=>[r.n+', '+p.n+': '+u.pk[p.id].m,u.pk[p.id].w,datum(u.pk[p.id].b)]));
  if(P.bl.rest||rest.length){ H('Restarbeiten',45); tab(['Was ist zu tun?','Wer?','Bis wann?'],[L,125,160],rest.concat([['','',''],['','',''],['','','']].slice(Math.min(2,rest.length))),9); }
  if(P.bl.einb){ H('Übernommene oder eingebaute Gegenstände',45); tab(['Gegenstand',aus?'bleibt':'vom Vormieter',aus?'wird entfernt':'vom Mieter eingebaut'],[L,115,150],[['','',''],['','',''],['','','']],8.5,y0=>{ box(116,y0); box(151,y0); }); }
  H('Schlüssel',Math.min(100,24+8.5*(P.sch.length+1))); tab(['Art','Schließung-Nr.',aus?'beim Einzug übergeben':'übergeben',aus?'zurückgegeben':''],[L,75,115,160],P.sch.map(s=>[s.a,s.nr,aus?v.sch[s.id]:u.sch[s.id],aus?u.sch[s.id]:'']).concat([['','','','']]),8.5);
  if(!aus&&P.bl.kaution){ H('Kaution'); kreuz(['Überwiesen am ____________________  Betrag ____________________ €','Bürgschaft oder andere Sicherheit: ________________________________________','Ratenzahlung vereinbart, erste Rate am ____________________']); }
  if(!aus&&P.bl.unter){ H('Übergebene Unterlagen',52); kreuz(WP_UNTERLAGEN.concat('____________________________________________')); }
  H('Sonstiges',Math.min(200,95+5*u.sonst.split('\n').length)); if(u.sonst.trim()){ u.sonst.trim().split('\n').forEach(z=>z.trim()?absatz(z,L):(y+=3)); y+=2; } leer(4);
  platz(44); y+=4; t('Mit ihrer Unterschrift bestätigen beide Seiten den oben festgehaltenen Zustand. Jede Seite erhält eine Ausfertigung.',L,9); y+=22;
  const un=P.bl.zeuge?[['Vermieter',L,68],['Mieter',75,131],['Zeuge',138,R]]:[['Vermieter',L,98],['Mieter',112,R]]; un.forEach(([,a,b])=>li(a,b,y)); y+=4.5; un.forEach(([n,a])=>t('Ort, Datum, '+n,a,8));
  const n=d.internal.getNumberOfPages(), fuss=d.splitTextToSize([titel,e.name,datum(x.tag)].filter(Boolean).join(', '),130)[0]; for(let i=1;i<=n;i++){ d.setPage(i); y=290; d.setTextColor(110); t(fuss,L,8); t('Seite '+i+' von '+n,R,8,'normal',{align:'right'}); d.setTextColor(0); }
  return d; }
