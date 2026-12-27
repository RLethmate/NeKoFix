/* view-kosten.js (US-118 AC-4) – Reiter „Kosten": Kostenzeilen, Rubriken, Drag&Drop,
   Status-/Verfügbarkeits-Dropdowns, Kostenart-Auswahl. Aus view.js herausgelöst. */
function renderKosten(){
  ensureIds();
  renderKleinrepWarn(); /* US-103 */
  const tb=document.querySelector('#tbl_kosten tbody'); tb.innerHTML='';
  /* US-59: Vorjahreswerte je Kostenart (über die Bezeichnung) einblenden, wenn der Toggle an ist.
     Dargestellt IM selben Betragsfeld (read-only, blau) – kein Layout-Sprung. */
  const vjSnap = ui.zeigeVorjahr ? nkFindVorjahr(objekte, aktivIdx) : null;
  const vjOn = ui.zeigeVorjahr && !!vjSnap; /* nur einblenden, wenn wirklich ein Vorjahr existiert */
  const vjMap = vjSnap ? nkVorjahrKostenMap(vjSnap) : null;
  /* Betragszelle: im Vorjahr-Modus den Vorjahreswert read-only/blau zeigen, sonst das normale,
     editierbare Feld (mit US-90-Übernahme-Dreieck). */
  function betragCellHtml(k, idx){
    if(vjOn){
      const key=nkNormName(k.bez), hit=vjMap&&(key in vjMap);
      /* US-104: prozentuale Veränderung aktueller Betrag ggü. Vorjahr – farbig, im selben Feld (kein Layout-Sprung). */
      const pct = hit ? nkProzentDelta(k.betrag, vjMap[key]) : null;
      const delta = (pct!=null)
        ? '<span class="vj-delta '+(pct>0?'up':pct<0?'down':'flat')+'" title="Veränderung gegenüber Vorjahr (aktuell '+nkFmtBetrag(k.betrag||0)+' €)">'+(pct>0?'+':'')+String(pct).replace('.',',')+' %</span>'
        : '';
      return '<td class="num"><span class="betrag-wrap"><input class="short vj-field'+(hit?'':' vj-none')+'" type="text" readonly tabindex="-1" title="Vorjahreswert (zum Vergleich)" value="'+(hit?nkFmtBetrag(vjMap[key])+' €':'–')+'">'+delta+'</span></td>';
    }
    /* Ralf-Vorgabe 2026-07-13: dieselbe blaue Ecke auch für einen unbestätigten Techem-Import-
       Betrag (k.vorschlag.betrag) – eigener Accept-Handler (kein Vorjahres-Übernehmen). Vorjahr
       hat Vorrang, falls (theoretisch) beides zutrifft. */
    const betragVorjahr = !!k.vorjahr, betragVorschlag = !betragVorjahr && !!(k.vorschlag && k.vorschlag.betrag);
    const betragTri = betragVorjahr
      ? '<button type="button" class="vorschlag-tri" title="Vorjahreswert übernehmen – bitte prüfen, dann anklicken (oder den Wert anpassen)" onclick="uebernehmeKostenVorjahr('+idx+')"></button>'
      : (betragVorschlag ? '<button type="button" class="vorschlag-tri" title="'+(k.betragAusBeleg?'Aus '+((k.belege||[]).length===1?'dem Beleg':'der Summe von '+(k.belege||[]).length+' Belegen')+' gelesen':'Importierten Betrag übernehmen (Techem oder Kontoauszug)')+' – bitte prüfen, dann anklicken (oder den Wert anpassen)" onclick="kostenBetragVorschlagUebernehmen('+idx+')"></button>' : '');
    return '<td class="num"><span class="betrag-wrap'+((betragVorjahr||betragVorschlag)?' unbestaetigt':'')+'"><input class="short" type="text" inputmode="decimal" value="'+nkFmtBetrag(k.betrag)+' €" oninput="updKostenBetrag('+idx+',this.value)" onblur="this.value=nkFmtBetrag(nkParseBetrag(this.value))+\' €\'">'+betragTri+'</span></td>';
  }
  /* US-58: eine Kostenzeile (+ Detail) anhängen. */
  function appendKostenRow(k, idx){
    /* Ralf-Vorgabe 2026-07-31: Ampel-Default auf "fehlt" vereinheitlicht (vorher "vorhanden") – in
       der jetzt gemeinsamen Beleg-Übersicht (Steuer & Belege) neben Ausgaben (Default "fehlt")
       wäre der alte Default sonst inkonsistent gewesen: neue Kostenart grün, neue Ausgabe rot,
       ohne dass der Nutzer etwas getan hat. */
    const st=k.status||'vorlaeufig', vf=k.verfuegbar||'fehlt';
    if(k.vorsteuer===undefined) k.vorsteuer=nkVorschlagVorsteuer(k.bez);
    let opts='';
    for(const key in SCHLUESSEL){ opts+='<option value="'+key+'"'+(k.schluessel===key?' selected':'')+'>'+SCHLUESSEL[key]+'</option>'; }
    const info = nkUmlageInfo(k.bez);
    const warn = info.umlagefaehig ? '' : ' <span class="warn" title="'+info.grund.replace(/"/g,'')+'">'+WARN_ICON+'</span>';
    const dots='<span class="dot" style="background:'+STATUS_FARBE[st]+'" title="Status: '+STATUS_BELEG[st]+'"></span>'+
               '<span class="dot" style="background:'+VERFUEGBAR_FARBE[vf]+'" title="Beleg: '+VERFUEGBAR[vf]+'"></span>';
    const open=ui.expandedKosten.has(k.id);
    const ausNamen=nkAusschlussNamen(k, state.einheiten);
    const tr=document.createElement('tr'); tr.id='krow-'+idx; if(k.vorjahr) tr.className='vorjahr';
    /* Ralf-Feedback 2026-07-31: Löschen-Kreuz der gesamten Position an den Anfang der Zeile
       gestellt (analog zum Löschen-Kreuz je Beleg-Chip in belegSpalteHtml). */
    tr.innerHTML=
      '<td class="act-col"><button class="row-del" title="Position entfernen" onclick="deleteKostenRow('+idx+')">×</button></td>'+
      '<td class="bez-col"><div class="bez-wrap"><span class="drag-grip" draggable="true" ondragstart="kostenDragStart(event,'+k.id+')" title="Ziehen zum Verschieben (Rubrik &amp; Reihenfolge)">⠿</span><span class="bez-cell"><input value="'+esc(k.bez)+'" oninput="updKostenBez('+idx+',this.value)" onchange="applyKostenart('+idx+',this.value)">'+warn+(k.vorjahr?' <span class="vorjahr-badge">aus Vorjahr</span>':'')+herkunftBadgeHtml(k)+'</span></div></td>'+
      betragCellHtml(k,idx)+
      '<td><span class="schluessel-cell"><span class="feld-wrap'+((k.vorschlag&&k.vorschlag.schluessel)?' unbestaetigt':'')+'" id="kv-schluessel-wrap-'+idx+'"><select title="Vorschlag – überschreibbar. Üblich: Fläche (z. B. Grundsteuer, Versicherung, Heizung), Personen (z. B. Wasser/Abwasser), Wohneinheit (z. B. Müll, Aufzug). „Direkt" ordnet die Position einer einzelnen Einheit zu 100 % zu." onchange="setSchluessel('+idx+',this.value)">'+opts+'</select>'+((k.vorschlag&&k.vorschlag.schluessel)?'<button type="button" class="vorschlag-tri" title="Verteilerschlüssel aus Techem-Import übernehmen – bitte prüfen, dann anklicken (oder ändern)" onclick="kostenSchluesselVorschlagUebernehmen('+idx+')"></button>':'')+'</span><button class="reset-btn" title="Verteilerschlüssel auf Vorschlag zurücksetzen" onclick="resetSchluessel('+idx+')">↺</button>'+
        (k.schluessel==='direkt'
          ? '<select class="direkt-select" title="Diese Kosten trägt eine Einheit zu 100 %" onchange="store.setKostenFeld('+idx+',\'direktEinheit\',+this.value)">'+state.einheiten.map(x=>'<option value="'+x.id+'"'+(k.direktEinheit===x.id?' selected':'')+'>'+esc(x.name)+'</option>').join('')+'</select>'
          : '<button class="teilnahme-chip'+(ausNamen.length?' aktiv':'')+'" title="Teilnehmende Einheiten festlegen" onclick="toggleKostenDetail('+k.id+')">'+(ausNamen.length?'ohne '+ausNamen.map(esc).join(', '):'alle')+'</button>')+
        '</span></td>'+
      '<td><button class="status-toggle" onclick="toggleKostenDetail('+k.id+')" title="Status & Notiz">'+dots+'<span class="chev">'+(open?'▴':'▾')+'</span></button></td>';
    tb.appendChild(tr);
    const rub=nkRubrik(k); /* US-89 Phase 2: Drop auf diese Zeile = davor einsortieren, deren Rubrik übernehmen */
    tr.ondragover=dndOver; tr.ondragleave=dndLeave; tr.ondrop=function(e){ rowDrop(e, k.id, rub); };
    if(open){
      /* US-100: farbiger Punkt VOR dem Text in jeder Option (z. B. „● geschätzt"); Option-Farbe = Status-Farbe. */
      let so=''; for(const key in STATUS_BELEG){ so+='<option value="'+key+'"'+(st===key?' selected':'')+' style="color:'+STATUS_FARBE[key]+'">●&nbsp;'+STATUS_BELEG[key]+'</option>'; }
      let vo=''; for(const key in VERFUEGBAR){ vo+='<option value="'+key+'"'+(vf===key?' selected':'')+' style="color:'+VERFUEGBAR_FARBE[key]+'">●&nbsp;'+VERFUEGBAR[key]+'</option>'; }
      let vsOpts=''; [0,7,19].forEach(s=>{ vsOpts+='<option value="'+s+'"'+((+k.vorsteuer||0)===s?' selected':'')+'>'+s+' %</option>'; });
      const ro=nkRubrikenListe(state.objekt, state.kosten).map(r=>'<option value="'+esc(r)+'"'+(nkRubrik(k)===r?' selected':'')+'>'+esc(r)+'</option>').join('');
      const d=document.createElement('tr'); d.className='detail-row';
      d.innerHTML='<td colspan="5"><div class="detail-grid">'+
        '<label>Rubrik <select onchange="updKosten('+idx+',\'rubrik\',this.value)">'+ro+'</select></label>'+
        /* US-100: eigenes Dropdown – Punkt + Text farbig, sowohl zugeklappt als auch in der geöffneten Liste (native Selects färben die Liste auf macOS nicht ein). */
        '<label>Status '+cddHtml('kosten', 'status', idx, st, STATUS_BELEG, STATUS_FARBE)+'</label>'+
        '<label>Beleg '+cddHtml('kosten', 'verfuegbar', idx, vf, VERFUEGBAR, VERFUEGBAR_FARBE)+'</label>'+
        /* Ralf-Feedback 2026-07-30: direkt neben die alte Beleg-Ampel gesetzt, damit nicht zwei
           gleichnamige "Beleg"-Bedienstellen in derselben Karte auseinanderliegen. Keine eigene
           Bezeichnung mehr nötig – der Kontext (direkt neben "Beleg") reicht, die Dropzone selbst
           sagt "PDF ablegen". */
        '<div class="notiz-field" style="flex:0 0 auto;min-width:0;">'+belegSpalteHtml('kosten', idx, k)+'</div>'+
        '<label title="Im Beleg enthaltene Vorsteuer">Vorsteuer <select onchange="updKosten('+idx+',\'vorsteuer\',+this.value)">'+vsOpts+'</select></label>'+
        /* US-32: §35a-Kategorie + begünstigter Arbeitskosten-Anteil */
        '<label title="Steuerlich begünstigt nach §35a EStG (haushaltsnahe Dienstleistung oder Handwerkerleistung)">§35a <select onchange="updKosten('+idx+',\'p35a\',this.value)">'+
          '<option value="keine"'+(nkP35aKategorie(k)===''?' selected':'')+'>keine</option>'+
          '<option value="dienstleistung"'+(nkP35aKategorie(k)==='dienstleistung'?' selected':'')+'>haushaltsnahe DL</option>'+
          '<option value="handwerker"'+(nkP35aKategorie(k)==='handwerker'?' selected':'')+'>Handwerker</option>'+
        '</select></label>'+
        '<label title="Begünstigter Arbeits-/Lohnanteil inkl. USt (ohne Material)">davon Arbeitskosten <input class="short" type="text" inputmode="decimal" value="'+nkFmtBetrag(k.arbeitskosten||0)+' €" onchange="updKostenArbeit('+idx+',this.value)"></label>'+
        '<label class="notiz-field">Notiz <input value="'+esc(k.notiz)+'" oninput="store.setKostenFeld('+idx+',\'notiz\',this.value)" placeholder="z. B. Zähler defekt, Belegquelle, …"></label>'+
        /* Ralf-Feedback 2026-07-30: Dienstleister auch bei normalen Kostenarten – ohne dieses Feld
           landet der Beleg-Dateiname beim Ablegen ohne jeden Aussteller-Hinweis (nur "<Jahr>-<Nr>"). */
        '<label class="notiz-field">Dienstleister '+posFeldHtml('kosten',idx,k,'dienstleister','<input value="'+esc(k.dienstleister||'')+'" list="dienstleister_liste" oninput="updKostenDienstleister('+idx+',this.value)" placeholder="z. B. Handwerksbetrieb">')+'</label>'+
      '</div>'+
      (k.schluessel==='direkt' ? '' :
       '<div class="teilnahme"><span class="teilnahme-lbl">Teilnehmende Einheiten:</span> '+
        state.einheiten.map(x=>'<label class="teilnahme-item"><input type="checkbox" '+(nkTeilnahme(x,k)?'checked':'')+' onchange="toggleTeilnahme('+idx+','+x.id+',this.checked)"> '+esc(x.name)+'</label>').join('')+
       '</div>')+
      (k.schluessel==='verbrauch' ?  /* US-57/US-59: Verbrauch je Einheit + Einheit-Label (kWh/m³) */
       '<div class="teilnahme"><span class="teilnahme-lbl">Verbrauch je Einheit:</span> '+
        '<label class="teilnahme-item">Einheit <span class="feld-wrap'+((k.vorschlag&&k.vorschlag.einheit)?' unbestaetigt':'')+'" id="kv-einheit-wrap-'+idx+'"><input class="short" type="text" value="'+esc(k.einheit||'')+'" placeholder="z. B. m³" onchange="updKosten('+idx+',\'einheit\',this.value)" style="max-width:64px">'+((k.vorschlag&&k.vorschlag.einheit)?'<button type="button" class="vorschlag-tri" title="Einheit aus Techem-Import übernehmen – bitte prüfen, dann anklicken (oder ändern)" onclick="kostenEinheitVorschlagUebernehmen('+idx+')"></button>':'')+'</span></label> '+
        state.einheiten.filter(x=>nkTeilnahme(x,k)).map(x=>'<label class="teilnahme-item">'+esc(x.name)+' <input class="short" type="text" inputmode="decimal" value="'+nkFmtZahl((k.verbrauch&&k.verbrauch[x.id])||0)+' '+esc(k.einheit||'')+'" onchange="updKostenVerbrauch('+idx+','+x.id+',this.value)"></label>').join('')+
        ' <span class="unit-f">Erfasst: '+nkFmtBetrag(verbrauchSumme(k))+' '+esc(k.einheit||'')+'</span>'+
        /* Ralf-Vorgabe 2026-07-13: Gesamtmenge der Liegenschaft (aus Techem-Import bereits auf dem
           ersten importierten Mieter-PDF enthalten) statt der bis zum letzten Import zwangsläufig
           unvollständigen Live-Summe – s. nkVerbrauchGesamt. Blaues Eck bei abweichendem Folgeimport. */
        ' <label class="teilnahme-item">Gesamtmenge <span class="feld-wrap'+((k.vorschlag&&k.vorschlag.gesamtmenge)?' unbestaetigt':'')+'" id="kv-gesamt-wrap-'+idx+'"><input class="short" type="text" inputmode="decimal" value="'+nkFmtZahl(k.gesamtmenge||0)+' '+esc(k.einheit||'')+'" onchange="updKostenGesamtmenge('+idx+',this.value)">'+((k.vorschlag&&k.vorschlag.gesamtmenge)?'<button type="button" class="vorschlag-tri" title="Gesamtmenge aus Techem-Import übernehmen – bitte prüfen, dann anklicken (oder den Wert anpassen)" onclick="kostenGesamtmengeVorschlagUebernehmen('+idx+')"></button>':'')+'</span></label>'+
       '</div>'
       : '')+
      '</td>';
      tb.appendChild(d);
    }
  }
  /* US-59: Heizblöcke ausgegraut (Pflege im Heizung-Reiter) statt komplett ausblenden. */
  function appendHeizHinweisRow(k){
    const tr=document.createElement('tr'); tr.className='heiz-ro'; tr.title='Heizkosten werden im Reiter „Heizung" gepflegt';
    tr.innerHTML='<td></td><td class="bez-col">'+esc(k.bez)+' <span class="pill">s. Heizung</span>'+(k.vorjahr?' <span class="vorjahr-badge">aus Vorjahr – im Reiter „Heizung" übernehmen</span>':'')+'</td>'+
      '<td class="num">'+eur(k.betrag||0)+'</td><td>'+schluesselAnzeige(k)+'</td><td></td>';
    tb.appendChild(tr);
  }
  /* US-59: nur im Vorjahr vorhandene Kostenart – temporäre, read-only Zeile (blau); verschwindet,
     sobald der Vorjahr-Modus wieder aus ist (sie wird nie in den State geschrieben). */
  function appendVjOnlyRow(vk){
    const tr=document.createElement('tr'); tr.className='vj-only-row';
    tr.innerHTML='<td></td><td class="bez-col">'+esc(vk.bez)+' <span class="vj-only-badge">nur Vorjahr</span></td>'+
      '<td class="num"><span class="betrag-wrap"><input class="short vj-field" type="text" readonly tabindex="-1" title="Vorjahreswert (nur im Vorjahr vorhanden)" value="'+nkFmtBetrag(vk.betrag)+' €"></span></td>'+
      '<td>'+schluesselAnzeige(vk)+'</td><td></td>';
    tb.appendChild(tr);
  }
  /* US-58/US-89: Positionen nach Rubrik (objekt-eigene Reihenfolge) gruppieren. Die Rubrik-
     Überschrift ist die Struktur-Fläche: ziehbar (umsortieren), ↑/↓/✎/× und Drop-Ziel. Leere
     Rubriken werden als Drop-Zone gezeigt, damit man Positionen per Drag hineinziehen kann. */
  const items=state.kosten.map((k,idx)=>({k,idx})).filter(o=>!(ui.nurUngeprueft && (o.k.status||'vorlaeufig')==='geprueft'));
  const liste=nkRubrikenListe(state.objekt, state.kosten);
  /* US-59: Kostenarten, die es nur im Vorjahr gab, im Vorjahr-Modus zusätzlich einblenden. */
  const curBez=new Set(state.kosten.map(k=>nkNormName(k.bez)).filter(Boolean));
  const vjOnly=(ui.zeigeVorjahr && vjSnap) ? (vjSnap.kosten||[]).filter(vk=>{ const key=nkNormName(vk.bez); return key && !curBez.has(key); }) : [];
  const extraRub=[]; vjOnly.forEach(vk=>{ const r=nkRubrik(vk); if(liste.indexOf(r)<0 && extraRub.indexOf(r)<0) extraRub.push(r); });
  const rubriken=liste.concat(extraRub);
  rubriken.forEach((rub,ri)=>{
    const transient = ri>=liste.length; /* nur-Vorjahr-Rubrik ohne Pendant im aktuellen Jahr */
    const grp=items.filter(o=>nkRubrik(o.k)===rub);
    const vjHere=vjOnly.filter(vk=>nkRubrik(vk)===rub);
    const hr=document.createElement('tr'); hr.className='rubrik-head'+(transient?' rubrik-head-vj':'');
    if(transient){
      hr.innerHTML='<td colspan="5"><div class="rh-inner"><span class="rh-name">'+esc(rub)+'</span> <span class="vj-only-badge">nur Vorjahr</span></div></td>';
    } else {
      hr.innerHTML='<td colspan="5"><div class="rh-inner">'+
        '<span class="rh-grip" draggable="true" ondragstart="rubrikHeadDragStart(event,'+ri+')" title="Rubrik ziehen, um sie umzusortieren">⠿</span>'+
        '<span class="rh-name">'+esc(rub)+'</span>'+
        '<span class="rh-tools">'+
        '<button class="rh-btn" title="nach oben" onclick="rubrikHoch('+ri+')"'+(ri===0?' disabled':'')+'>↑</button>'+
        '<button class="rh-btn" title="nach unten" onclick="rubrikRunter('+ri+')"'+(ri===liste.length-1?' disabled':'')+'>↓</button>'+
        '<button class="rh-btn" title="umbenennen" onclick="rubrikUmbenennen('+ri+')">✎</button>'+
        ((grp.length||vjHere.length)?'':'<button class="rh-btn rh-del" title="leere Rubrik löschen" onclick="rubrikLoeschen('+ri+')">×</button>')+
        '</span>'+
        '</div></td>';
      hr.ondragover=dndOver; hr.ondragleave=dndLeave; hr.ondrop=(function(r){ return function(e){ headDrop(e, r); }; })(rub);
    }
    tb.appendChild(hr);
    if(grp.length || vjHere.length){
      grp.forEach(o=>{ if(o.k.typ==='heizung') appendHeizHinweisRow(o.k); else appendKostenRow(o.k,o.idx); });
      vjHere.forEach(vk=>appendVjOnlyRow(vk));
      const sum = vjOn
        ? grp.reduce((s,o)=>{ const key=nkNormName(o.k.bez); return s+((vjMap&&key in vjMap)?vjMap[key]:0); },0)+vjHere.reduce((s,vk)=>s+(+vk.betrag||0),0)
        : grp.reduce((s,o)=>s+(+o.k.betrag||0),0);
      const sr=document.createElement('tr'); sr.className='rubrik-sum'+(vjOn?' vj-sum':''); sr.dataset.rub=rub;
      sr.innerHTML='<td></td><td>Zwischensumme '+esc(rub)+'</td><td class="num">'+eur(sum)+'</td><td colspan="2"></td>'; tb.appendChild(sr);
    } else {
      const er=document.createElement('tr'); er.className='rubrik-empty'; er.innerHTML='<td colspan="5">leer – Positionen hierher ziehen</td>';
      er.ondragover=dndOver; er.ondragleave=dndLeave; er.ondrop=(function(r){ return function(e){ headDrop(e, r); }; })(rub);
      tb.appendChild(er);
    }
  });
  const uc=document.getElementById('ungeprueft_count'); if(uc){ const n=nkUngeprueftAnzahl(state.kosten); uc.textContent = n? ' — '+n+' offen' : ' — alle geprüft'; }
  renderRubrikPicker();
  renderPicker();
  renderKostenTitel(); /* US-59: Titel-Suffix „aus Vorjahr …" konsistent mitführen */
  /* Die Beleg-Übersicht lebt seit US-135 im Reiter „Steuer & Belege", zeigt aber auch Kostenarten
     an – jede Änderung hier muss dort mitgezogen werden, auch wenn dieser Reiter gerade nicht
     sichtbar ist (harmlos, s. cddPick weiter unten). */
  renderBelegUebersicht();
}
/* US-135: eigener Reiter „Steuer & Belege" – Sonstige Ausgaben und die Beleg-Übersicht sind vom
   Reiter „Kosten" (Nebenkostenabrechnung) getrennt, weil sie einen eigenen, zeitlich versetzten
   Anwendungsfall (Steuererklärung) bedienen. */
function renderSteuerBelege(){
  renderAusgaben(); /* rendert am Ende auch die Beleg-Übersicht mit, s. dort */
  renderPapierkorb();
}
/* US-89-Schliff: Rubrik-Auswahl als Combobox (analog „Kostenart wählen …"). Das Dropdown listet die
   typischen, noch nicht angelegten Rubriken (Klick legt an); im Fuß eine „Eigene …". Sortieren/
   Umbenennen/Löschen passiert an den Rubrik-Überschriften in der Tabelle. */
function renderRubrikPicker(){
  const box=document.getElementById('rubrik_auswahl'); if(!box) return;
  const liste=nkRubrikenListe(state.objekt, state.kosten);
  const typisch=NK_RUBRIKEN.filter(r=>liste.indexOf(r)<0);
  box.innerHTML = typisch.length
    ? typisch.map(r=>'<button type="button" class="picker-item" data-r="'+esc(r)+'" onclick="addRubrikSofort(this.dataset.r)">'+esc(r)+'</button>').join('')
    : '<div class="pick-empty">Alle typischen Rubriken sind angelegt – eigene unten hinzufügen.</div>';
}
function toggleRubrikDropdown(ev){ if(ev) ev.stopPropagation(); const dd=document.getElementById('rubrik_dd'); dd.style.display = dd.style.display==='none' ? 'block' : 'none'; }
document.addEventListener('click', e=>{ const add=document.getElementById('rubrik_add'); const dd=document.getElementById('rubrik_dd'); if(dd && add && !add.contains(e.target)) dd.style.display='none'; });
function addRubrikSofort(name){ name=String(name||'').trim(); if(!name) return; store.addRubrik(name); const dd=document.getElementById('rubrik_dd'); if(dd) dd.style.display='none'; renderKosten(); }
function addEigeneRubrik(){ const inp=document.getElementById('rubrik_eigen'); const name=((inp&&inp.value)||'').trim(); if(!name) return; if(inp) inp.value=''; addRubrikSofort(name); }
function rubrikUmbenennen(i){ const liste=nkRubrikenListe(state.objekt, state.kosten); const alt=liste[i]; const neu=(prompt('Rubrik umbenennen:', alt)||'').trim(); if(!neu||neu===alt) return;
  if(liste.indexOf(neu)>=0){ alert('Diese Rubrik gibt es schon.'); return; } store.renameRubrik(alt, neu); renderKosten(); }
function rubrikLoeschen(i){ const liste=nkRubrikenListe(state.objekt, state.kosten); store.deleteRubrik(liste[i]); renderKosten(); }
function rubrikHoch(i){ store.moveRubrik(i, i-1); renderKosten(); }
function rubrikRunter(i){ store.moveRubrik(i, i+1); renderKosten(); }
/* US-89: Drag & Drop im Kosten-Reiter – einheitliches Modell für Positionen UND Rubriken.
   Gezogen wird nur über die jeweilige Griff-Lasche (⠿). Drop-Ziele:
   - Kostenzeile: Position davor einsortieren und deren Rubrik übernehmen.
   - Rubrik-Überschrift / leere Drop-Zone: Position in diese Rubrik (ans Ende) ODER, wenn eine
     Rubrik gezogen wird, diese vor die Ziel-Rubrik einsortieren.
   Reihenfolge/Rubrik/Rubriken-Reihenfolge persistieren über den Store. */
function dndStart(ev){ if(ev.dataTransfer){ ev.dataTransfer.effectAllowed='move'; try{ ev.dataTransfer.setData('text/plain','x'); }catch(e){} } }
function kostenDragStart(ev, id){ ui.drag={kind:'kosten', id:id}; dndStart(ev); }
function rubrikHeadDragStart(ev, ri){ const liste=nkRubrikenListe(state.objekt, state.kosten); ui.drag={kind:'rubrik', name:liste[ri]}; dndStart(ev); }
function dndOver(ev){ if(!ui.drag) return; ev.preventDefault(); if(ev.dataTransfer) ev.dataTransfer.dropEffect='move'; const el=ev.currentTarget; if(el&&el.classList) el.classList.add('drag-over'); }
function dndLeave(ev){ const el=ev.currentTarget; if(el&&el.classList) el.classList.remove('drag-over'); }
function rowDrop(ev, zielId, rubrik){ ev.preventDefault(); const el=ev.currentTarget; if(el&&el.classList) el.classList.remove('drag-over'); const d=ui.drag; ui.drag=null;
  if(!d || d.kind!=='kosten' || d.id===zielId) return; store.moveKosten(d.id, zielId, rubrik); renderKosten(); }
function headDrop(ev, rubrik){ ev.preventDefault(); const el=ev.currentTarget; if(el&&el.classList) el.classList.remove('drag-over'); const d=ui.drag; ui.drag=null; if(!d) return;
  if(d.kind==='kosten'){ store.moveKosten(d.id, null, rubrik); renderKosten(); }
  else if(d.kind==='rubrik' && d.name!==rubrik){ const liste=nkRubrikenListe(state.objekt, state.kosten); store.moveRubrik(liste.indexOf(d.name), liste.indexOf(rubrik)); renderKosten(); } }
function updKosten(idx,field,val){ store.setKostenFeld(idx,field,val); if(field==='einheit') store.setKostenVorschlagFeld(idx,'einheit', false); /* manuelle Korrektur bestätigt einen offenen Techem-Vorschlag zugleich */ renderKosten(); }
function kostenEinheitVorschlagUebernehmen(idx){ store.setKostenVorschlagFeld(idx,'einheit', false); renderKosten(); }
/* US-100: kleines Custom-Dropdown für Status/Verfügbarkeit – farbiger Punkt + Text, auch in der
   geöffneten Liste (native <option>-Farben werden auf macOS nicht gerendert). */
/* Ralf-Feedback 2026-07-30: "art" (kosten/ausgabe) zusätzlich zu "kind" in die ID aufgenommen –
   sonst würden gleich indizierte Kosten- und Ausgaben-Zeilen dieselbe Dropdown-ID "cdd-verfuegbar-3"
   erzeugen und sich beim Öffnen/Schließen gegenseitig stören. */
function cddHtml(art, kind, idx, cur, map, farbe){
  const id='cdd-'+art+'-'+kind+'-'+idx;
  const opts=Object.keys(map).map(key=>
    '<button type="button" class="cdd-opt'+(key===cur?' sel':'')+'" style="color:'+farbe[key]+'" onclick="cddPick(\''+jsArg(art)+'\',\''+jsArg(kind)+'\','+idx+',\''+jsArg(key)+'\')">●&nbsp;'+esc(map[key])+'</button>').join('');
  return '<span class="cdd" id="'+id+'">'+
    '<button type="button" class="cdd-btn" style="color:'+farbe[cur]+'" onclick="cddToggle(\''+jsArg(id)+'\',event)">●&nbsp;'+esc(map[cur])+' <span class="cdd-caret" aria-hidden="true">▾</span></button>'+
    '<div class="cdd-list" hidden>'+opts+'</div></span>';
}
function cddToggle(id, ev){ ev.stopPropagation();
  const box=document.getElementById(id); if(!box) return; const list=box.querySelector('.cdd-list'); const willOpen=list.hidden;
  document.querySelectorAll('.cdd-list').forEach(l=>l.hidden=true);
  list.hidden=!willOpen;
}
function cddPick(art, kind, idx, key){
  /* renderKosten()/renderAusgaben() rendern am Ende jeweils auch die Beleg-Übersicht mit – so
     bleibt deren Ampel synchron, egal von welcher Tabelle aus geändert wurde. */
  if(art==='kosten') updKosten(idx, kind==='status'?'status':'verfuegbar', key);
  else { store.setAusgabeFeld(idx,'verfuegbar',key); renderAusgaben(); }
}
document.addEventListener('click', function(){ document.querySelectorAll('.cdd-list').forEach(l=>l.hidden=true); });
/* US-32: begünstigten Arbeitskosten-Anteil (€) je Position setzen. */
function updKostenArbeit(idx,val){ store.setKostenFeld(idx,'arbeitskosten', nkParseBetrag(val)); renderKosten(); }
/* Ralf-Vorgabe 2026-07-13: manuelle Eingabe/Korrektur bestätigt die Gesamtmenge zugleich (blaues
   Eck verschwindet), analog zu den Mieter-/Vermieter-Vorschlägen aus dem Techem-Import. */
function updKostenGesamtmenge(idx,val){ store.setKostenFeld(idx,'gesamtmenge', nkParseBetrag(val)); store.setKostenVorschlagFeld(idx,'gesamtmenge', false); renderKosten(); }
function kostenGesamtmengeVorschlagUebernehmen(idx){ store.setKostenVorschlagFeld(idx,'gesamtmenge', false); renderKosten(); }
/* US-50: Teilnahme einer Einheit an einer Kostenart umschalten (ausgeschlossen = Liste von IDs). */
function toggleTeilnahme(idx, einheitId, checked){
  const k=store.kosten(idx); let aus=((k.ausgeschlossen)||[]).slice();
  if(checked) aus=aus.filter(id=>id!==einheitId);
  else if(aus.indexOf(einheitId)<0) aus.push(einheitId);
  store.setKostenFeld(idx,'ausgeschlossen',aus);
}
/* US-11/US-90: Betrag bearbeiten = Vorjahreswert aktiv übernehmen → Markierung (Dreieck/Zeile) aufheben. */
function updKostenBetrag(idx,val){ store.setKostenBetrag(idx, nkParseBetrag(val)); if(store.kosten(idx).betragAusBeleg){ const k0=store.kosten(idx), off=!!(k0.vorschlag&&k0.vorschlag.betrag); store.bestaetigePosWert('kosten',idx,'betrag',nkParseBetrag(val)); if(off) store.setKostenVorschlagFeld(idx,'betrag',true); } belegNamenAktualisierenDebounced('kosten',idx); const k=store.kosten(idx); if(k.vorjahr){ store.setKostenFeld(idx,'vorjahr',false); const r=document.getElementById('krow-'+idx); if(r){ r.classList.remove('vorjahr'); const b=r.querySelector('.vorjahr-badge'); if(b) b.remove(); const w=r.querySelector('.betrag-wrap'); if(w) w.classList.remove('unbestaetigt'); const t=r.querySelector('.vorschlag-tri'); if(t) t.remove(); } finalizeVorjahrWennFertig(); renderVorjahrBanner(); }
  /* Ralf-Vorgabe 2026-07-13: manuelle Korrektur bestätigt einen offenen Techem-Vorschlag zugleich. */
  if(k.vorschlag && k.vorschlag.betrag){ store.setKostenVorschlagFeld(idx,'betrag', false); const r=document.getElementById('krow-'+idx); const w=r&&r.querySelector('.betrag-wrap'); if(w){ w.classList.remove('unbestaetigt'); const t=w.querySelector('.vorschlag-tri'); if(t) t.remove(); } }
  refreshZwischensummen(); }
function kostenBetragVorschlagUebernehmen(idx){ store.setKostenVorschlagFeld(idx,'betrag', false); renderKosten(); }
/* US-59-Begleitfix: Zwischensummen je Rubrik live nachziehen (beim Tippen im Betragsfeld), ohne die
   Tabelle neu aufzubauen – sonst würde der Fokus im Eingabefeld verloren gehen. */
function refreshZwischensummen(){
  document.querySelectorAll('#tbl_kosten tr.rubrik-sum').forEach(sr=>{
    const rub=sr.dataset.rub; if(rub==null) return;
    const sum=state.kosten.filter(k=>nkRubrik(k)===rub).reduce((s,k)=>s+(+k.betrag||0),0);
    const cell=sr.querySelector('td.num'); if(cell) cell.textContent=eur(sum);
  });
}
/* US-90: Vorjahreswert per Klick auf das blaue Dreieck übernehmen (Wert bleibt, Markierung weg). */
function uebernehmeKostenVorjahr(idx){ const k=store.kosten(idx); if(!(k&&k.vorjahr)) return; store.setKostenFeld(idx,'vorjahr',false); finalizeVorjahrWennFertig(); renderKosten(); renderVorjahrBanner(); saveState(); updateSaveStatus(); }
/* US-90: keine offenen Vorjahr-Kostenbeträge mehr → Vorjahr-Modus abschließen (auch MV-Marken lösen). */
function finalizeVorjahrWennFertig(){ if(state.vorjahr && !nkOffeneVorjahrKosten(state.kosten).length){ state.vorjahr=false; (state.einheiten||[]).forEach(e=>{ e.vorjahr=false; (e.mv||[]).forEach(m=>{ m.vorjahr=false; }); }); saveState(); updateSaveStatus(); } }
function toggleKostenDetail(id){ if(ui.expandedKosten.has(id)) ui.expandedKosten.delete(id); else ui.expandedKosten.add(id); renderKosten(); }
function setNurUngeprueft(v){ ui.nurUngeprueft=v; renderKosten(); }
/* US-04: Auswahl-Liste der Kostenarten; bereits übernommene ausgegraut, nicht umlagefähige mit ! */
function renderPicker(){
  const box = document.getElementById('kosten_auswahl'); if(!box) return;
  const vorhanden = new Set(state.kosten.map(k=>k.bez));
  const sorted = KOSTEN_KATALOG.slice().sort((a,b)=>a.localeCompare(b,'de')).filter(name=>!vorhanden.has(name));
  box.innerHTML = sorted.length ? sorted.map(name=>{
    const info = nkUmlageInfo(name);
    const warn = info.umlagefaehig ? '' : ' <span class="warn" title="'+info.grund.replace(/"/g,'')+'">'+WARN_ICON+'</span>';
    return '<button type="button" class="picker-item" data-n="'+esc(name)+'" onclick="addKostenSofort(this.dataset.n)">'+esc(name)+warn+'</button>';
  }).join('') : '<div class="pick-empty">Alle typischen Kostenarten sind angelegt – eigene unten hinzufügen.</div>';
}
function toggleKostenDropdown(ev){ if(ev) ev.stopPropagation(); const dd=document.getElementById('kosten_dd'); dd.style.display = dd.style.display==='none' ? 'block' : 'none'; }
document.addEventListener('click', e=>{ const add=document.getElementById('kosten_add'); const dd=document.getElementById('kosten_dd'); if(dd && add && !add.contains(e.target)) dd.style.display='none'; });
/* Kostenart aus der Liste mit einem Klick übernehmen (oben in „Betriebskosten"); Dropdown bleibt
   offen, damit mehrere nacheinander hinzugefügt werden können (die übernommene verschwindet aus der Liste). */
function addKostenSofort(name){ name=String(name||'').trim(); if(!name) return; store.addKostenOben(name); renderKosten(); }
function addSonstigeKosten(){
  const inp = document.getElementById('sonstige_bez');
  const bez = (inp.value||'').trim();
  if(!bez) return;
  store.addKostenOben(bez);
  inp.value=''; renderKosten();
}
function deleteKostenRow(idx){ store.removeKosten(idx); renderKosten(); }
/* US-03: Kostenart setzen und passenden Verteilerschlüssel vorschlagen (überschreibbar). */
function applyKostenart(idx, val){ kostenartRegelnNachziehen(idx,val); store.setKostenart(idx,val); renderKosten(); }
function resetSchluessel(idx){ store.resetKostenSchluessel(idx); renderKosten(); }
/* Ralf-Feedback 2026-07-30: Dienstleister-/Bezeichnungs-Änderung soll bereits abgelegte Belege
   dieser Kostenart live umbenennen, nicht erst beim nächsten neuen Beleg (die Bezeichnung steht
   seit dem jüngsten Feedback ebenfalls im Kürzel). */
function updKostenDienstleister(idx,val){ store.setKostenFeld(idx,'dienstleister',val); posWertVonHand('kosten',idx,'dienstleister',val); belegNamenAktualisierenDebounced('kosten',idx); }
/* US-150: Import-Regeln folgen dem neuen Namen, solange er eindeutig ist. */
function kostenartRegelnNachziehen(idx,val){
  const alt=String((state.kosten[idx]||{}).bez||'').trim(), neu=String(val||'').trim(); if(alt===neu || !(state.objekt.importRegeln||[]).length) return;
  if(state.kosten.some((k,i)=>i!==idx && [alt,neu].includes(String(k.bez||'').trim()))) return;
  store.setObjektFeld('importRegeln', nkRegelKostenartUmbenennen(state.objekt.importRegeln, alt, neu));
}
function updKostenBez(idx,val){ kostenartRegelnNachziehen(idx,val); store.setKostenFeld(idx,'bez',val); belegNamenAktualisierenDebounced('kosten',idx); }

/* US-131: kleines Herkunfts-Badge (manuell bleibt unmarkiert, um die häufigste Herkunft nicht
   optisch aufzublähen) – für Kosten- und Ausgaben-Zeilen gleichermaßen. */
const HERKUNFT_LABEL = { csv: "CSV-Import", beleg: "aus Beleg" };
function herkunftBadgeHtml(pos){
  const lbl = HERKUNFT_LABEL[pos.herkunft];
  return lbl ? ' <span class="herkunft-badge" title="Herkunft dieser Position">'+esc(lbl)+'</span>' : '';
}
/* US-131: Dropzone + Beleg-Chips einer Position (Kosten oder Sonstige Ausgabe). Drag & Drop UND
   Klick-Auswahl lösen dieselbe Übernahme aus (belegDrop/belegAuswaehlen in docs.js); die
   Chip-Liste kommt direkt aus dem State (pos.belege), kein separates Nachladen vom Dateisystem
   nötig. Bei mehreren Belegen (Teilzahlungen) kann einer als Schlussrechnung markiert werden –
   bei genau einem Beleg reicht der bereits als Nachweis (s. nkBelegStatus). */
function belegSpalteHtml(art, idx, pos){
  if(!(typeof dokVerfuegbar==='function' && dokVerfuegbar())) return '<div class="beleg-drop" title="In diesem Browser nicht möglich" ondragover="event.preventDefault()" ondrop="belegDrop(\''+jsArg(art)+'\','+idx+',event)" onclick="belegAuswaehlen(\''+jsArg(art)+'\','+idx+')">PDF ablegen</div>';
  const belege = pos.belege||[];
  const chips = belege.map((b,bi)=>{
    const mehrere = belege.length>1;
    const sr = mehrere
      ? (b.schlussrechnung
          ? ' <b class="sr-marker" title="Als Schlussrechnung markiert">Schlussrechnung</b>'
          : ' <button type="button" class="linklike" onclick="belegSchlussrechnung(\''+jsArg(art)+'\','+idx+','+bi+')">als Schlussrechnung markieren</button>')
      : '';
    /* Ralf-Feedback 2026-07-31: Löschen-Kreuz vor den Dateinamen gestellt – die Namen sind
       unterschiedlich lang, ein nachgestelltes × sitzt dadurch bei jedem Chip an einer anderen
       Stelle und ist schlecht anzuklicken. */
    return '<span class="dok-chip">'+
      '<button type="button" class="row-del" title="Beleg löschen" onclick="belegLoeschen(\''+jsArg(art)+'\','+idx+','+bi+')">×</button> '+
      esc(b.dateiname)+(b.quelle==='eingang'?' <span class="herkunft-badge" title="Über den Beleg-Eingang abgeheftet">aus Eingang</span>':'')+
      ' <button type="button" class="linklike" onclick="belegOeffnen(\''+jsArg(art)+'\','+idx+','+bi+')">öffnen</button>'+sr+'</span>';
  }).join('');
  const status = nkBelegStatus(belege);
  const label = status==='kein_beleg' ? 'PDF ablegen' : (status==='unvollstaendig' ? 'unvollständig' : 'vollständig');
  return '<div class="beleg-drop" title="Beleg hierher ziehen oder klicken zum Auswählen" '+
      'ondragover="event.preventDefault();this.classList.add(\'drag-over\')" ondragleave="this.classList.remove(\'drag-over\')" '+
      'ondrop="belegDrop(\''+jsArg(art)+'\','+idx+',event)" onclick="belegAuswaehlen(\''+jsArg(art)+'\','+idx+')">'+esc(label)+'</div>'+
    (chips?'<div class="beleg-chips">'+chips+'</div>':'');
}
/* US-130: „Sonstige Ausgaben (nicht umlagefähig)" – eigener, von der Kosten-Liste getrennter
   Bereich im selben Reiter. Diese Positionen fließen NICHT in nkObjektAbrechnung ein, sie dienen
   nur der Dokumentation für die Steuererklärung des Vermieters. */
/* US-151: Feld mit blauer Ecke, solange sein aus dem Beleg gelesener Wert nicht bestätigt ist. */
function posFeldHtml(art,idx,pos,feld,html){
  if(!(pos.vorschlag&&pos.vorschlag[feld])) return html;
  const n=(pos.belege||[]).length;
  return '<span class="feld-wrap unbestaetigt pos-feld" data-feld="'+feld+'">'+html+'<button type="button" class="vorschlag-tri" title="'+(feld==='betrag'&&n>1?'Summe aus '+n+' Belegen':'Aus dem Beleg gelesen')+' – bitte prüfen, dann anklicken (oder den Wert anpassen)" onclick="posWertBestaetigen(\''+jsArg(art)+'\','+idx+',\''+feld+'\')"></button></span>';
}
function posWertBestaetigen(art,idx,feld){ store.bestaetigePosWert(art,idx,feld); if(art==='kosten') renderKosten(); else renderAusgaben(); }
function ausgabeAlleBestaetigen(idx){ Object.keys(state.ausgaben[idx].vorschlag||{}).forEach(f=>store.bestaetigePosWert('ausgabe',idx,f)); renderAusgaben(); }
/* Eingabe bestätigt den Vorschlag; nur die Ecke entfernen, damit der Fokus beim Tippen bleibt. */
function posWertVonHand(art,idx,feld,val){
  store.bestaetigePosWert(art,idx,feld,val);
  const zeile=document.getElementById((art==='kosten'?'krow-':'arow-')+idx), w=zeile&&[zeile,zeile.nextElementSibling].map(z=>z&&z.querySelector('.pos-feld[data-feld="'+feld+'"]')).find(Boolean);
  if(w){ w.classList.remove('unbestaetigt'); const t=w.querySelector('.vorschlag-tri'); if(t) t.remove(); }
}
/* US-157: nur den Hinweis erneuern, damit der Cursor beim Verlassen des Betragsfelds nicht verloren geht. */
function ausgabeDifferenzZeigen(idx){ const el=document.getElementById('adiff-'+idx); if(el) el.innerHTML=posDifferenzHtml('ausgabe',idx,state.ausgaben[idx]); }
function renderAusgaben(){
  const tb=document.querySelector('#tbl_ausgaben tbody'); if(!tb) return;
  tb.innerHTML='';
  const liste=state.ausgaben||[];
  /* Ralf-Feedback 2026-07-30: Autovervollständigung – bereits erfasste Dienstleister-Namen des
     Objekts (Kostenarten UND Sonstige Ausgaben) als Vorschlagsliste, damit man sie bei der
     nächsten Position nicht neu tippen muss. */
  const dl=document.getElementById('dienstleister_liste');
  if(dl) dl.innerHTML=[...new Set(state.kosten.map(k=>k.dienstleister).concat(liste.map(a=>a.dienstleister)).filter(Boolean))].map(d=>'<option value="'+esc(d)+'">').join('');
  liste.forEach((a,idx)=>{
    const jahrVorschlag=nkAusgabeJahrVorschlag(a.datum, objektJahr(snapshot()));
    const jahrAbweichend = !!(jahrVorschlag && String(a.zurechnungsjahr||'')!==jahrVorschlag);
    /* Ralf-Feedback 2026-07-30: dieselbe Ampel (fehlt/kommt noch/vorhanden) wie bei Kostenarten –
       eine Ausgabe kann angelegt werden, bevor die Rechnung überhaupt vorliegt. Default "fehlt"
       (nicht "vorhanden" wie bei Kostenarten), da eine frisch angelegte Position noch keinen Beleg
       hat; das Ablegen einer Datei setzt die Ampel automatisch auf "vorhanden" (belegHochladen). */
    const vf=a.verfuegbar||'fehlt';
    const tr=document.createElement('tr'); tr.id='arow-'+idx; /* Ralf-Feedback 2026-07-30: stabile ID fürs Aufblinken nach Beleg-Zuordnung */
    /* Ralf-Feedback 2026-07-31: Löschen-Kreuz der gesamten Position an den Anfang der Zeile gestellt
       (analog zum Löschen-Kreuz je Beleg-Chip) – so steht es immer an derselben Stelle, unabhängig
       davon, wie lang Bezeichnung/Dienstleister o. Ä. gerade sind. */
    /* Ralf-Vorgabe 2026-08-06: Beleg-Ampel + Ablegebereich standen bisher gestapelt (Span + Block
       nacheinander in derselben Zelle) und wichen damit vom Kosten-Reiter ab. Jetzt wie dort: die
       Zelle zeigt nur einen Aufklapper (Punkt, kein Text); erst aufgeklappt erscheinen Ampel-Dropdown
       und Ablegebereich nebeneinander (dasselbe .detail-grid-Muster wie appendKostenRow). Ausgaben
       haben – anders als Kostenarten – kein separates "Status"-Feld, daher nur ein Punkt statt zwei. */
    const open=ui.expandedAusgaben.has(a.id);
    tr.innerHTML=
      '<td class="act-col"><button class="row-del" title="Position entfernen" onclick="deleteAusgabeRow('+idx+')">×</button></td>'+
      '<td class="bez-col"><input value="'+esc(a.bez)+'" placeholder="z. B. Wärmepumpe" oninput="updAusgabeFeld('+idx+',\'bez\',this.value)">'+herkunftBadgeHtml(a)+(Object.keys(a.vorschlag||{}).length>1?' <button type="button" class="linklike" title="Alle mit blauer Ecke markierten Werte dieser Zeile übernehmen" onclick="ausgabeAlleBestaetigen('+idx+')">Werte stimmen</button>':'')+'<div id="adiff-'+idx+'">'+posDifferenzHtml('ausgabe',idx,a)+'</div></td>'+
      '<td class="num">'+posFeldHtml('ausgabe',idx,a,'betrag','<input class="short" type="text" inputmode="decimal" value="'+nkFmtBetrag(a.betrag)+' €" oninput="updAusgabeBetrag('+idx+',this.value)" onblur="this.value=nkFmtBetrag(nkParseBetrag(this.value))+\' €\';ausgabeDifferenzZeigen('+idx+')">')+'</td>'+
      '<td>'+posFeldHtml('ausgabe',idx,a,'dienstleister','<input value="'+esc(a.dienstleister||'')+'" placeholder="Dienstleister" list="dienstleister_liste" oninput="updAusgabeFeld('+idx+',\'dienstleister\',this.value)">')+'</td>'+
      '<td>'+posFeldHtml('ausgabe',idx,a,'datum','<input type="date" value="'+esc(a.datum||'')+'" onchange="updAusgabeDatum('+idx+',this.value)">')+'</td>'+
      '<td>'+posFeldHtml('ausgabe',idx,a,'zurechnungsjahr','<span class="feld-wrap"><input class="short" type="text" inputmode="numeric" style="max-width:64px" title="Zurechnungsjahr (Steuerjahr) – bei Rechnungen nahe dem Jahreswechsel ggf. mit dem Steuerberater abstimmen" value="'+esc(a.zurechnungsjahr||'')+'" onchange="updAusgabeJahr('+idx+',this.value)"></span>')+
        (jahrAbweichend?' <button type="button" class="reset-btn" title="Auf Jahr aus dem Belegdatum ('+esc(jahrVorschlag)+') zurücksetzen" onclick="resetAusgabeJahr('+idx+')">↺</button>':'')+
      '</td>'+
      '<td><button class="status-toggle" onclick="toggleAusgabeDetail('+a.id+')" title="Beleg"><span class="dot" style="background:'+VERFUEGBAR_FARBE[vf]+'" title="Beleg: '+VERFUEGBAR[vf]+'"></span><span class="chev">'+(open?'▴':'▾')+'</span></button></td>';
    tb.appendChild(tr);
    if(open){
      const d=document.createElement('tr'); d.className='detail-row';
      d.innerHTML='<td colspan="7"><div class="detail-grid">'+
        '<label>Beleg '+cddHtml('ausgabe', 'verfuegbar', idx, vf, VERFUEGBAR, VERFUEGBAR_FARBE)+'</label>'+
        '<div class="notiz-field" style="flex:0 0 auto;min-width:0;">'+belegSpalteHtml('ausgabe', idx, a)+'</div>'+
      '</div></td>';
      tb.appendChild(d);
    }
  });
  /* Ohne diesen Aufruf zeigt die Beleg-Übersicht neu angelegte/gelöschte/umbenannte Ausgaben erst
     nach dem nächsten Reiter-Wechsel – die Übersicht muss aber live mit dieser Tabelle mitziehen. */
  renderBelegUebersicht();
}
function addAusgabeRow(){ store.addAusgabe(); renderAusgaben(); }
function deleteAusgabeRow(idx){ store.removeAusgabe(idx); renderAusgaben(); }
/* Ralf-Vorgabe 2026-08-06: Beleg-Aufklapper je Ausgabe, analog toggleKostenDetail. */
function toggleAusgabeDetail(id){ if(ui.expandedAusgaben.has(id)) ui.expandedAusgaben.delete(id); else ui.expandedAusgaben.add(id); renderAusgaben(); }
function updAusgabeFeld(idx,field,val){
  store.setAusgabeFeld(idx,field,val);
  /* Ralf-Feedback 2026-07-30: korrigiert der Nutzer den Dienstleister-Namen einer per CSV
     angelegten Position, merkt sich die zugehörige Regel das – die nächste Teilzahlung derselben
     Firma übernimmt dann die korrigierte Schreibweise (s. nkImportPlan, calc.js). */
  if(field==='dienstleister'){
    posWertVonHand('ausgabe',idx,field,val);
    const a=state.ausgaben[idx];
    if(a.csvSchluessel){
      store.setObjektFeld('importRegeln', nkRegelSetDienstleister(state.objekt.importRegeln||[], a.csvSchluessel.schluessel, a.csvSchluessel.typ, val));
    }
    belegNamenAktualisierenDebounced('ausgabe',idx); /* Ralf-Feedback 2026-07-30: Beleg-Dateiname live nachziehen */
  }
  if(field==='bez') belegNamenAktualisierenDebounced('ausgabe',idx); /* Bezeichnung steht seit dem jüngsten Feedback ebenfalls im Kürzel */
}
/* Ralf-Feedback 2026-07-30: Bug gefunden – anders als updKostenBetrag wurde hier NICHT über
   nkParseBetrag geparst, bevor gespeichert wurde. Im schon formatierten Feld ("8.500,00 €") tippen
   ließ store.setAusgabeBetrag (rohes "+val") den Betrag still auf 0 zurücksetzen; die Anzeige sah
   nach dem Verlassen des Feldes trotzdem normal aus (onblur formatiert nur die Anzeige neu, schreibt
   aber nicht erneut in den State) – eine Diskrepanz zwischen Anzeige und gespeichertem Wert. */
function updAusgabeBetrag(idx,val){ store.setAusgabeBetrag(idx, nkParseBetrag(val)); posWertVonHand('ausgabe',idx,'betrag',nkParseBetrag(val)||0); belegNamenAktualisierenDebounced('ausgabe',idx); }
/* Zurechnungsjahr wird beim ERSTEN Setzen des Belegdatums vorbelegt; ist bereits ein Jahr gesetzt
   (manuell oder aus einem früheren Datum), bleibt es unangetastet – Abweichungen zeigt das ↺. */
function updAusgabeDatum(idx,val){
  store.setAusgabeFeld(idx,'datum',val); store.bestaetigePosWert('ausgabe',idx,'datum',val);
  const a=state.ausgaben[idx];
  if(!a.zurechnungsjahr) store.setAusgabeFeld(idx,'zurechnungsjahr', nkAusgabeJahrVorschlag(val, objektJahr(snapshot())));
  belegNamenAktualisierenDebounced('ausgabe',idx);
  renderAusgaben();
}
function updAusgabeJahr(idx,val){ store.setAusgabeFeld(idx,'zurechnungsjahr', val); store.bestaetigePosWert('ausgabe',idx,'zurechnungsjahr',val); belegNamenAktualisierenDebounced('ausgabe',idx); renderAusgaben(); }
function resetAusgabeJahr(idx){ const a=state.ausgaben[idx]; store.bestaetigePosWert('ausgabe',idx,'zurechnungsjahr'); store.setAusgabeFeld(idx,'zurechnungsjahr', nkAusgabeJahrVorschlag(a.datum, objektJahr(snapshot()))); belegNamenAktualisierenDebounced('ausgabe',idx); renderAusgaben(); }

/* US-131: Checklisten-Übersicht über alle beleg-pflichtigen Positionen (Kosten + Sonstige
   Ausgaben), mit Fortschritt "X von Y vorhanden" und Filter offen/vorhanden. Die Ampel je Zeile
   ist seit US-135 interaktiv (dieselbe cddHtml/cddPick-Komponente wie in den Kostenarten- und
   Ausgaben-Tabellen) – sie springt automatisch auf "vorhanden", sobald ein Beleg abgelegt wird,
   bleibt aber manuell überschreibbar (Wiedererkennungseffekt, Ralf-Feedback zum ASCII-Dummy). */
/* US-139: Papierkorb des Jahrgangs (Reiter Steuer & Belege) – gelöschte Belege und Mieter-
   dokumente mit Wiederherstellen; endgültig gelöscht wird nur über „Papierkorb leeren…". */
function renderPapierkorb(){
  const box=document.getElementById('papierkorb_inhalt'), zahl=document.getElementById('papierkorb_zahl');
  const liste=state.papierkorb||[];
  if(zahl) zahl.textContent = liste.length ? ' ('+liste.length+')' : '';
  if(!box) return;
  if(!liste.length){ box.innerHTML='<p class="hint">Der Papierkorb ist leer. Gelöschte Belege und Dokumente landen hier und lassen sich wiederherstellen.</p>'; return; }
  box.innerHTML = liste.map(e=>'<div class="beleg-uebersicht-zeile"><span>'+esc(e.typ==='dok'?e.name:(e.beleg&&e.beleg.dateiname)||e.papierkorbName)+' <span class="herkunft-badge">'+esc(nkPapierkorbHerkunft(e))+'</span></span>'+
    '<span class="hint">gelöscht am '+esc(fmtDatum(e.geloeschtAm))+'</span>'+
    '<span><button type="button" class="linklike" onclick="papierkorbOeffnen(\''+jsArg(e.id)+'\')">öffnen</button> · <button type="button" class="linklike" onclick="papierkorbWiederherstellen(\''+jsArg(e.id)+'\')">wiederherstellen</button></span></div>').join('')+
    '<p style="margin-top:8px;"><button type="button" class="btn-ghost" onclick="papierkorbLeeren()">Papierkorb leeren…</button></p>';
}
function setBelegFilter(v){ ui.belegFilter=v; renderBelegUebersicht(); }
function renderBelegUebersicht(){
  renderJahresliste(); /* US-150 */
  const items = nkBelegChecklist(state.kosten, state.ausgaben);
  const fortschritt = nkBelegFortschritt(items);
  const fEl=document.getElementById('beleg_uebersicht_fortschritt');
  if(fEl) fEl.textContent = fortschritt.gesamt ? ' — '+fortschritt.fertig+' von '+fortschritt.gesamt+' vorhanden' : '';
  const box=document.getElementById('beleg_uebersicht_inhalt'); if(!box) return;
  const filter = ui.belegFilter || 'alle';
  const sichtbar = items.filter(i => filter==='alle' || (filter==='offen' ? i.verfuegbar!=='vorhanden' : i.verfuegbar==='vorhanden'));
  const filterZeile = '<p class="filter-toggle">'+
    ['alle','offen','vorhanden'].map(f=>'<button type="button" class="linklike" style="font-weight:'+(filter===f?'700':'400')+'" onclick="setBelegFilter(\''+jsArg(f)+'\')">'+(f==='alle'?'Alle':f==='offen'?'Offen':'Vorhanden')+'</button>').join(' · ')+
    '</p>';
  /* Ralf-Feedback 2026-07-31: Klick-zum-Springen statt einer voll bedienbaren Übersicht – eine
     Kostenart wird weiterhin im Reiter "Kosten" gepflegt, ein Klick auf die Zeile springt dorthin,
     klappt sie auf und lässt sie kurz aufblinken (dieselbe belegZeileAufblinken()-Funktion wie beim
     Ziel-Dialog). cddToggle() ruft stopPropagation() auf, ein Ampel-Klick löst also nicht zugleich
     den Sprung aus. */
  const zeilen = sichtbar.length ? sichtbar.map(i =>
    '<div class="beleg-uebersicht-zeile" onclick="belegZeileAufblinken(\''+jsArg(i.art)+'\','+i.idx+')" title="Zur Position im Reiter „'+(i.art==='kosten'?'Kosten':'Steuer & Belege')+'" springen"><span>'+esc(i.bez||'(ohne Bezeichnung)')+herkunftBadgeHtml(i)+posDifferenzHtml(i.art,i.idx,(i.art==='kosten'?state.kosten:state.ausgaben)[i.idx])+'</span>'+
    '<span>'+eur(i.betrag||0)+' '+cddHtml(i.art, 'verfuegbar', i.idx, i.verfuegbar, VERFUEGBAR, VERFUEGBAR_FARBE)+'</span></div>'
  ).join('') : '<p class="hint">Keine Positionen in dieser Ansicht.</p>';
  box.innerHTML = filterZeile + zeilen;
}

