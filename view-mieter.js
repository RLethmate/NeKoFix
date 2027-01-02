/* view-mieter.js (US-118 AC-4) – Reiter „Objekt/Einheiten", „Vorauszahlung (Soll)" und
   „Mieter & Vertrag": Einheiten, Mietverhältnisse, Vertrag, Mieterhöhung/Index/Staffel,
   Chronik, Vorauszahlungen. Aus view.js herausgelöst; nutzt state/store (core.js), ui (view-shell.js). */
/* Ralf-Vorgabe 2026-07-13: Anzahl Einheiten/Gesamtfläche/Ø Kaltmiete pro m² oben im Reiter „Gebäude
   & Einheiten" als Ovale (.pill, wie bei „Mieter & Vertrag" m²/Pers./€ je m²) – laufende Kontrolle,
   ob die Summe zur tatsächlichen Liegenschaft passt (s. auch die Gesamtmenge-Anzeige bei
   importierten Verbrauchs-Kostenarten, calc.js nkVerbrauchGesamt). Eigene Funktion (nicht nur
   Teil von renderEinheiten()), damit updEinheit() sie bei jeder Flächen-Eingabe live nachziehen
   kann, OHNE die Eingabefelder komplett neu zu rendern (das würde Fokus/Cursor zerstören –
   dasselbe Muster wie updVertrag() beim Gesamtkalt-Feld). */
function renderEinhSummary(){
  const einhSum = document.getElementById('einh_summary');
  if(!einhSum) return;
  const t = nkTotals(state.einheiten);
  const gesamtKaltmiete = state.einheiten.reduce((s,e)=>{
    const aktivMv = (e.mv||[]).find(m=>m.laeuft) || (e.mv||[])[(e.mv||[]).length-1];
    return s + (aktivMv ? nkMieteHeute(aktivMv,state.objekt,heute()) : 0);
  }, 0);
  const eurQm = t.flaeche>0 ? gesamtKaltmiete/t.flaeche : 0;
  einhSum.innerHTML =
    '<span class="pill">'+t.einheiten+' Einh.</span>'+
    '<span class="pill">'+nkFmtZahl(t.flaeche)+' m²</span>'+
    (t.flaeche>0 ? '<span class="pill">'+nkFmtBetrag(eurQm)+' EUR/m²</span>' : '');
}
function renderEinheiten(){
  ensureIds();
  renderEinhSummary();
  const box = document.getElementById('einheiten_box'); box.innerHTML='';
  const vjSnap = ui.zeigeVorjahr ? nkFindVorjahr(objekte, aktivIdx) : null; /* US-59 */
  const vjOn = ui.zeigeVorjahr && !!vjSnap;
  state.einheiten.forEach((e,ei)=>{
    const vjE = vjSnap ? nkVorjahrEinheit(vjSnap, e.name) : null; /* US-59: Einheit über Namen matchen */
    /* Ralf-Feedback 2026-07-06: Einheit (m²) im Feld statt nur im Label; oninput-Felder rendern nicht
       bei jeder Eingabe neu, daher eigenes onblur-Reformat (wie bei den Betragsfeldern).
       Ralf-Vorgabe 2026-07-13: blaues Eck, solange eine per Techem-Import abweichend gesetzte Fläche
       nicht bestätigt ist (s. techem.js techemUebernehmen, e.vorschlag.flaeche). */
    const flaecheVorschlag = !!(e.vorschlag && e.vorschlag.flaeche);
    const flaecheInp = vjOn
      ? vjFeld(vjE && vjE.flaeche!=null ? nkFmtZahl(vjE.flaeche)+' m²' : null)
      : '<span class="feld-wrap'+(flaecheVorschlag?' unbestaetigt':'')+'" id="einh-flaeche-wrap-'+ei+'"><input class="short" type="text" inputmode="decimal" value="'+nkFmtFeld(e.flaeche)+' m²" oninput="updEinheit('+ei+',\'flaeche\',this.value)" onblur="this.value=nkFmtFeld(nkParseBetrag(this.value))+\' m²\'">'+(flaecheVorschlag?'<button type="button" class="vorschlag-tri" title="Fläche aus Techem-Import übernehmen – bitte prüfen, dann anklicken (oder den Wert anpassen)" onclick="einheitFlaecheVorschlagUebernehmen('+ei+')"></button>':'')+'</span>';
    const personenInp = vjOn
      ? vjFeld(vjE && vjE.personen!=null ? vjE.personen : null)
      : '<input class="short" type="number" value="'+e.personen+'" oninput="updEinheit('+ei+',\'personen\',+this.value)">';
    /* Ralf-Vorgabe 2026-07-10: Anzahl Rauchwarnmelder je Einheit – Basis für die daraus abgeleiteten
       Termine (jährliche Wartung durch die Mieter, Austausch alle 10 Jahre) im Reiter "Termine &
       Wartung" (nkRwmTermine). Ohne Anzahl entsteht dort kein Termin. */
    const rwmInp = vjOn
      ? vjFeld(vjE && vjE.rwmAnzahl!=null ? vjE.rwmAnzahl : null)
      : '<input class="short" type="number" min="0" step="1" value="'+(+e.rwmAnzahl||0)+'" oninput="updEinheit('+ei+',\'rwmAnzahl\',+this.value)">';
    /* US-96: unbeheizte Fläche (z. B. Terrasse) – wird bei den Heiz-Grundkosten von der Fläche abgezogen. */
    const unbeheiztInp = vjOn
      ? vjFeld(vjE && vjE.unbeheizt!=null ? nkFmtZahl(vjE.unbeheizt)+' m²' : null)
      : '<input class="short" type="text" inputmode="decimal" value="'+nkFmtFeld(e.unbeheizt||0)+' m²" oninput="updEinheit('+ei+',\'unbeheizt\',this.value)" onblur="this.value=nkFmtFeld(nkParseBetrag(this.value))+\' m²\'">';
    /* Ralf-Feedback 2026-07-06: Beschriftung über statt neben dem Feld (wie überall sonst, .hf statt
       .unit-f) – die inline-Labels ließen die Zeile zu breit werden, das "×" brach dadurch schlecht
       um und machte die Karte höher als nötig. */
    box.insertAdjacentHTML('beforeend',
      '<div class="unit-card einheit-card"'+(vjOn?'':' ondragover="einheitDragOver(event)" ondragleave="dndLeave(event)" ondrop="einheitDrop(event,'+ei+')"')+'>'+
        '<div class="unit-head">'+
          (vjOn||state.einheiten.length<2?'':'<button type="button" class="drag-grip einh-grip" id="einh_grip_'+ei+'" draggable="true" ondragstart="einheitDragStart(event,'+ei+')" ondragend="ui.drag=null" onkeydown="einheitTaste(event,'+ei+')" title="Ziehen, um die Reihenfolge zu ändern (oder Pfeiltasten hoch und runter)" aria-label="'+esc(e.name)+' verschieben">⠿</button>')+
          '<input class="unit-name" id="einh_name_'+ei+'" value="'+esc(e.name)+'" oninput="updEinheit('+ei+',\'name\',this.value)"'+(vjOn?' readonly':'')+'>'+
          '<label class="hf hf-1u"><span>Fläche</span>'+flaecheInp+'</label>'+
          '<label class="hf hf-1u" title="Unbeheizte Fläche (z. B. Terrasse, Balkon). Wird nur bei den Heiz-Grundkosten von der Fläche abgezogen (US-96), sonst bleibt die volle Fläche maßgeblich."><span>unbeheizt</span>'+unbeheiztInp+'</label>'+
          '<label class="hf hf-1u"><span>Personen</span>'+personenInp+'</label>'+
          '<label class="hf hf-1u" title="Anzahl Rauchwarnmelder in dieser Einheit – Basis für Wartungs-/Austausch-Termine (Reiter Termine &amp; Wartung)"><span>Rauchmelder</span>'+rwmInp+'</label>'+
          (vjOn?'':einheitMieterLink(e,ei))+
          (vjOn?'':'<button class="row-del" title="Einheit entfernen" onclick="delEinheit('+ei+')" style="margin-left:auto;">×</button>')+
        '</div>'+
      '</div>');
  });
  setVjTitel('vjt_einh'); /* US-59 */
  renderMieterVertrag(); /* hält den Mieter-&-Vertrag-Reiter konsistent (gekoppelt) */
}
/* US-81: Mietverhältnis-Zeilen (Mieter, Zeitraum, Vertrag-Detail) einer Einheit. */
/* US-102: einheitliches beschriftetes Feld (wie im Heizung-Reiter) für das Vertrags-Detail. */
function hfFeld(cap, inp, cls){ return '<label class="hf'+(cls?' '+cls:'')+'"><span>'+cap+'</span>'+inp+'</label>'; }
/* Spalten-Raster „Mieter & Vertrag" (Dummy2, 2026-07-05): wie hfFeld, aber Platzierung über
   grid-column statt hf-Nu-Breitenklasse – col ist ein Linienname des .mv-grid-Templates (c1..c7). */
function mvf(cap, inp, col){ return '<label class="hf" style="grid-column:'+col+'"><span>'+cap+'</span>'+inp+'</label>'; }
/* Ralf-Feedback 2026-07-07: bei mehreren Mietverhältnissen je Einheit war der Beginn eines weiteren
   kaum zu erkennen (ging optisch nahtlos in die Chronik/Mieterhöhungen des vorigen über) – die
   Spaltenüberschriften wiederholen sich jetzt vor JEDEM Mietverhältnis (nicht nur einmal je Einheit),
   ab dem zweiten zusätzlich mit Trennlinie/Abstand nach oben. */
function mvHeadrow(mi, anzahl){
  /* US-191: Nummern nur noch im Vorjahresvergleich; sonst steht der aktuelle Mieter oben und frühere darunter. */
  const mieterLbl = anzahl>1 ? 'Mieter '+(mi+1) : 'Mieter';
  return '<div class="mv-grid mv-headrow'+(mi>0?' mv-headrow-repeat':'')+'">'+
    '<span class="lbl" style="grid-column:c0">Anrede</span>'+
    '<span class="lbl" style="grid-column:c1">'+mieterLbl+'</span>'+
    '<span class="lbl" style="grid-column:c3">von</span>'+
    '<span class="lbl" style="grid-column:c4">bis</span>'+
    '<span class="lbl" style="grid-column:c5">läuft</span>'+
  '</div>';
}
/* ---------- US-191: frühere Mieter als eine Zeile, auf Klick mit allen Angaben ---------- */
function mvAufklappen(id){ ui.mvAuf.add(id); state.einheiten.forEach(e=>{ if((e.mv||[]).some(m=>m.id===id)) ui.mvWeitere.add(e.id); }); }
function _mvUmschalten(menge,id,knopf){ if(menge.has(id)) menge.delete(id); else menge.add(id); renderEinheiten(); const b=document.getElementById(knopf); if(b) b.focus({preventScroll:true}); }
function mvStaffelHtml(e,karten){
  if(e.mv.length<2) return karten.join('');
  const st=nkMieterStaffel(e,state.objekt,heute()), von=art=>e.mv.map((m,i)=>i).filter(i=>st[i]===art), neueste=l=>l.sort((a,b)=>String(e.mv[b].von||'').localeCompare(String(e.mv[a].von||'')));
  const kopf=(id,auf,ruf,text,mehr)=>'<button type="button" class="mv-frueher" id="'+id+'" aria-expanded="'+auf+'" onclick="'+ruf+'"><span class="chev" aria-hidden="true">'+(auf?'▾':'▸')+'</span><b>'+text+'</b><span class="hint">'+mehr+'</span></button>';
  const zeile=i=>{ const m=e.mv[i], auf=ui.mvAuf.has(m.id)||!!m.mieterVorschlag;
    return kopf('mvauf-'+m.id,auf,'_mvUmschalten(ui.mvAuf,'+m.id+',this.id)',esc(m.mieter||'ohne Namen'),(m.von?fmtDatum(m.von):'?')+' – '+(m.laeuft?'läuft':fmtDatum(m.bis||'')))+(auf?'<div class="mv-frueher-inhalt">'+karten[i]+'</div>':''); };
  const w=neueste(von('weitere')), wAuf=ui.mvWeitere.has(e.id)||w.some(i=>e.mv[i].mieterVorschlag), z=neueste(von('zeile'));
  return von('voll').map(i=>karten[i]).join('<div class="mv-abstand"></div>')+
    (z.length?'<div class="mv-staffel"><span class="mv-cap-upper">Frühere Mieter im Abrechnungszeitraum</span>'+z.map(zeile).join('')+'</div>':'')+
    (w.length?'<div class="mv-staffel">'+kopf('mvweitere-'+e.id,wAuf,'_mvUmschalten(ui.mvWeitere,'+e.id+',this.id)',w.length===1?'1 weiterer Mieter':w.length+' weitere Mieter','außerhalb des Abrechnungszeitraums')+(wAuf?'<div class="mv-frueher-inhalt">'+w.map(zeile).join('')+'</div>':'')+'</div>':'');
}
function mvZeilen(e, ei){
  const vjSnap = ui.zeigeVorjahr ? nkFindVorjahr(objekte, aktivIdx) : null; /* US-59 */
  const vjOn = ui.zeigeVorjahr && !!vjSnap;
  const karten=e.mv.map((m,mi)=>{
      if(vjOn){
        /* US-59: ohne Vertragsteil – nur Mieter + Zeitraum aus dem Vorjahr, read-only (Match je Einheit/Position). */
        const vm = vjSnap ? nkVorjahrMv(vjSnap, e.name, mi, m.mieter) : null;
        const inp=(v)=> '<input class="vj-field'+(vm?'':' vj-none')+'" type="text" readonly tabindex="-1" title="Vorjahreswert (zum Vergleich)" value="'+(vm?esc(String(v)):'–')+'">';
        const bisTxt = vm ? (vm.laeuft?'läuft':fmtDatum(vm.bis||'')) : '';
        return mvHeadrow(mi,e.mv.length)+'<div class="mv-grid mv-summary vj-mv-row">'+
          '<div style="grid-column:c1">'+inp(vm?(vm.mieter||''):'')+'</div>'+
          '<div style="grid-column:c3">'+inp(vm?fmtDatum(vm.von||''):'')+'</div>'+
          '<div style="grid-column:c4">'+inp(bisTxt)+'</div>'+
          '<div class="hint mv-vcenter" style="grid-column:c5 / -1">'+(vm?'aus Vorjahr':'kein Vorjahres-Mietverhältnis')+'</div>'+
        '</div>';
      }
      /* Warndreieck: eigene, IMMER vorhandene Gutter-Spalte (aux1) statt inline im Namensfeld –
         Erscheinen/Verschwinden verschiebt dadurch „Von" & Co. nicht mehr (Dummy2-Prinzip).
         Ralf-Vorgabe 2026-07-10: ohne Mieterhöhungstyp gibt es kein eigenes "Nächste Anpassung"-
         Feld mehr – die Warnung liest sich stattdessen aus dem nächsten offenen Chronik-Eintrag
         (nkChronikNaechsteOffene), konsistent mit "das ist ja schon ein Chronik-Eintrag". */
      const naOhneTyp = m.mhTyp ? null : nkChronikNaechsteOffene(m.chronik, heute());
      const warnHtml = m.mhTyp
        ? (mhWarnung(m) ? '<span title="Mieterhöhung fällig – Ankündigung noch nicht verschickt">'+WARN_ICON+'</span>' : '')
        : ((naOhneTyp && (nkIndexFaellig(naOhneTyp,heute())||nkBaldFaellig(naOhneTyp,heute(),3))) ? '<span title="Anpassung bald fällig ('+fmtDatum(naOhneTyp)+')">'+WARN_ICON+'</span>' : '');
      /* Ralf-Konzept 2026-07-07 (Dummy5): Anrede zieht vor den Mieternamen, das Mieterfeld wird
         2 Hauptspalten breit (c1/c3, wie Kaltmiete+Stellplätze darunter) – das Warndreieck bekommt
         dafür eine eigene Gutter-Spalte (c1w) vor c1, statt der jetzt vom Mieterfeld belegten aux1.
         Der bisherige "Vertrag"-Aufklapper (mehr ▾/weniger ▴, expandedMV) entfällt: Kaltmiete-
         Gleichung/Anrede/E-Mail sind jetzt immer sichtbar, nur Mieterhöhungen/Chronik bleiben
         eigene Leisten (siehe mhAutomatikSection/Chronik-Abschnitt unten). */
      let row=mvHeadrow(0,1)+'<div class="mv-grid mv-summary">'+
        '<div style="grid-column:c0"><select onchange="updVertrag('+ei+','+mi+',\'anrede\',this.value)"><option value=""'+(m.anrede?'':' selected')+'>neutral</option><option value="herr"'+(m.anrede==="herr"?" selected":"")+'>Herr</option><option value="frau"'+(m.anrede==="frau"?" selected":"")+'>Frau</option></select></div>'+
        '<div class="mv-aux warn" style="grid-column:c1w">'+warnHtml+'</div>'+
        '<div style="grid-column:c1 / c3"><span class="feld-wrap'+(m.mieterVorschlag?' unbestaetigt':'')+'" id="mvname-wrap-'+ei+'-'+mi+'"><input id="mvname-'+ei+'-'+mi+'" value="'+esc(m.mieter)+'" oninput="updMV('+ei+','+mi+',\'mieter\',this.value)">'+(m.mieterVorschlag?'<button type="button" class="vorschlag-tri" title="Mieter-Name aus Techem-Import übernehmen – bitte prüfen, dann anklicken (oder den Namen anpassen)" onclick="mvMieterVorschlagUebernehmen('+ei+','+mi+')"></button>':'')+'</span></div>'+
        '<div style="grid-column:c3"><input type="date" value="'+m.von+'" onchange="updMV('+ei+','+mi+',\'von\',this.value)" onblur="renderEinheiten()"></div>'+
        (m.laeuft
            ? '<div class="hint mv-vcenter" style="grid-column:c4" title="laufendes Mietverhältnis – Ende = Abrechnungszeitraum">läuft</div>'
            : '<div style="grid-column:c4"><input type="date" value="'+(m.bis||'')+'" onchange="updMV('+ei+','+mi+',\'bis\',this.value)" onblur="renderEinheiten()"></div>')+
        '<div class="mv-vcenter" style="grid-column:c5" title="läuft – offenes Ende (Ende = Abrechnungszeitraum)"><input type="checkbox" '+(m.laeuft?'checked':'')+' onchange="updMVLaeuft('+ei+','+mi+',this.checked)"></div>'+
        '<div class="mv-vcenter" style="grid-column:c6">'+(e.mv.length>1?'<button class="row-del mv-fh" title="Mietverhältnis entfernen" onclick="delMV('+ei+','+mi+')">×</button>':'')+'</div>'+ /* US: × erst ab 2 Mietverhältnissen (delMV wirkt erst dann) */
        '</div>';
      {
        const chronik=m.chronik||[], notizen=chronik.map((c,ci)=>({c,ci})).filter(x=>!nkChronikInMietentwicklung(x.c,m)); /* US-199: Mietanpassungen stehen in der Mietentwicklung */
        /* US-109-Schliff: umgekehrte Reihenfolge – zuletzt hinzugefügter Eintrag oben (unabhängig vom
           Datum, damit ein neuer Eintrag immer ganz oben erscheint); ci bleibt der Original-Index. */
        /* Ralf-Vorgabe 2026-07-07: nicht nur "ähnlich" der Termine-Seite, sondern die dortige Zeile
           1:1 übernehmen – inkl. der breiten Farbfläche (terminTageBadge, aus view-termine.js) statt
           eines Punkts, zwei Zeilen l1 (Badge+Notiz) / l2 (Datum+Aktionen) statt Datum+Notiz auf
           Zeile 1. Einzige bewusste Abweichung: die Notiz bleibt eine mehrzeilig wachsende
           .chronik-notiz statt der einzeiligen .termin-bez-in, weil Chronik-Text oft länger ist als
           eine Termin-Bezeichnung (z. B. der auto-generierte Indexmiete-Text). Kein "Vertrag öffnen"-
           Link wie in der Termine-Übersicht – wir befinden uns hier ja bereits im Vertrag. */
        const chronikRows=notizen.reverse().map(({c,ci})=>{
          const delCall='delChronik('+ei+','+mi+','+ci+')';
          const cTage=c.datum?nkTageBis(c.datum, heute()):null;
          let l2='<input type="date" class="termin-datum-in" value="'+(c.datum||'')+'" onchange="updChronik('+ei+','+mi+','+ci+',\'datum\',this.value)" onblur="renderEinheiten()">'+
            '<input type="time" class="termin-zeit-in" value="'+(c.zeit||'')+'" title="Uhrzeit (optional)" onchange="updChronik('+ei+','+mi+','+ci+',\'zeit\',this.value)">'+
            chronikArtSelect(ei,mi,ci,c.art||'sonstiges')+chronikIntervallSelect(ei,mi,ci,c.intervallMonate)+
            '<label class="termin-verschickt" title="Termin/Ankündigung bereits verschickt bzw. erledigt mitgeteilt"><input type="checkbox" '+(c.angekuendigt?'checked':'')+' onchange="setChronikAngekuendigt('+ei+','+mi+','+ci+',this.checked)"> angekündigt</label>';
          /* Ralf-Vorgabe: "Datei anhängen" rechts der "angekündigt"-Checkbox – liegt hier bereits
             danach (termin-akt schiebt sich per margin-left:auto ohnehin ans Zeilenende). */
          l2+='<span class="termin-akt">';
          if(typeof dokVerfuegbar==='function' && dokVerfuegbar()){
            const dateien=c.dateien||[];
            const chips=dateien.map(nm=>'<span class="dok-chip">'+esc(nm)+' <button type="button" class="linklike" onclick="dokOeffnen('+ei+','+mi+',\''+jsArg(encodeURIComponent(nm))+'\')">öffnen</button></span>').join('');
            l2+='<button type="button" class="linklike" title="Datei anfügen" onclick="dokChronikAnhang('+ei+','+mi+','+ci+')">Datei'+(dateien.length?' ('+dateien.length+')':'')+'</button>'+chips;
          } else l2+='<button type="button" class="linklike" title="In diesem Browser nicht möglich" onclick="dokChronikAnhang('+ei+','+mi+','+ci+')">Datei</button>';
          l2+='<button type="button" class="linklike" title="Status umschalten (offen/erledigt) – löscht nicht" onclick="toggleChronikErledigtUi('+ei+','+mi+','+ci+')">'+(c.erledigt?'offen':'erledigt')+'</button>'+
            '<button type="button" class="row-del" title="Eintrag löschen" onclick="'+delCall+'">×</button>'+
          '</span>';
          return '<div class="termin-row'+(c.erledigt?' erledigt':'')+'">'+
            '<div class="termin-l1">'+terminTageBadge({erledigt:c.erledigt, tage:cTage, tageFarbe:nkTageFarbe(cTage)})+
              '<textarea rows="1" class="chronik-notiz" title="Notiz" oninput="updChronik('+ei+','+mi+','+ci+',\'text\',this.value); autoGrow(this)" placeholder="Notiz, zum Beispiel Absprachen oder Reparaturen">'+esc(c.text)+'</textarea>'+
            '</div>'+
            '<div class="termin-l2">'+l2+'</div>'+
          '</div>';
        }).join('');
        /* US-121 Phase 4 + Dummy2-Transfer (2026-07-05): .mv-grid statt .hf-raster – Kopfzeile
           (mv-summary oben) UND alle Formular-/Chronik-Zeilen hier teilen sich dasselbe Spalten-
           Raster (siehe .mv-grid in index.html), garantiert gleiche Spaltengrenzen. Eigene Zeile je
           Themengruppe (gleiche Lehre wie bei den Heizungs-Gleichungen: sonst hängt der Umbruch vom
           verfügbaren Platz statt vom Inhalt ab). Der Index-/Staffel-Block selbst (indexBlock) ist
           inhaltlich unverändert, nur hinter einer Lasche versteckt (mhAutomatikSection) – Konzept
           dafür folgt in einer eigenen Iteration. */
        const opPlus='<span class="mv-aux op">+</span>', opEq='<span class="mv-aux op">=</span>';
        /* Dummy-Feinschliff 2026-07-05: Kaltmiete + Stellplätze × Preis = Gesamt als eine sichtbare
           Gleichungs-Zeile (vorher: "Aktuelle Grundmiete" separat, kein Gesamt-Ergebnis sichtbar). */
        /* US-185: obere Zeile = Miete zu Beginn des Zeitraums, untere = zuletzt gültiger Stand */
        const stufen=nkMieteStufen(m,state.objekt), endMiete=stufen[stufen.length-1].betrag, abText=k=>k?' ab '+monatLabel(k):'';
        const st0=nkStellStart(m), stell=nkStellAm(m,_bisMonat()).betrag, gesamtMiete=stufen[0].betrag+st0.betrag, standAb=_mieteStandAb(m,stufen);
        /* Ralf-Konzept 2026-07-07 (Dummy5): kein Vertrag-Aufklapper mehr – dieser gesamte Block ist
           jetzt immer sichtbar, kein eigener .detail-cell-Tint-Wrapper mehr nötig. Kaltmiete/„Miete
           bei Einzug"/„Letzte Anpassung"/E-Mail beginnen bei c0 (kein Leerraum mehr unter der jetzt
           weiter oben sitzenden Anrede-Spalte). Gewerblich zieht aus der Summary-Zeile in diese
           Gleichungs-Zeile (dieselbe Spalte c5 wie „läuft" oben – zwei Zeilen teilen sich die Spalte). */
        const chronikOpen=ui.expandedChronik.has(m.id);
        const gesamtWarm=nkSollMonat(endMiete, nkVorausStand(m,state.objekt.bis), stell);
        row+=
          /* Ralf-Vorgabe 2026-07-10: "Miete bei Einzug"/"Urspr. NK/Monat" und "Letzte/Nächste
             Anpassung" sind hier raus – erstere sind ohne Mieterhöhungstyp praktisch der einzige Ort
             für den Ausgangswert (siehe indexBlock()-Zweig typ===''), mit Typ deckt der jeweilige
             Automatik-Zweig (idxAusgangsmiete/stafAusgangsmiete/"Alte Kaltmiete") das schon ab.
             "Letzte/Nächste Anpassung" ergeben sich aus der Chronik (Historie bzw. nächster offener
             Eintrag, siehe warnHtml oben) statt aus einem eigenen, unverknüpften Datumsfeld. */
          /* Preisfelder zeigen jetzt durchgängig "€" im Wert (Ralf-Feedback 2026-07-06: "Preis je
             Stellplatz" hatte keins) – onblur haengt es nach dem Reformat wieder an, da nkFmtBetrag
             selbst kein Waehrungszeichen liefert (nkParseBetrag parst trotz "€"-Suffix korrekt,
             parseFloat bricht einfach an der ersten Nicht-Zahl ab). */
          '<div class="mv-grid">'+
            (m.mhTyp
              ? mvf('Grundmiete'+abText(stufen[0].ab),'<input type="text" class="ro" readonly tabindex="-1" id="miete-'+ei+'-'+mi+'" value="'+nkFmtBetrag(stufen[0].betrag)+' €">','c0 / aux1')
              : mvf('Grundmiete'+abText(stufen[0].ab),'<input type="text" id="miete-'+ei+'-'+mi+'" title="Kaltmiete ohne Nebenkosten und Stellplatz, wie sie im Abrechnungszeitraum galt" inputmode="decimal" value="'+nkFmtBetrag(m.grundmiete||0)+' €" oninput="updVertrag('+ei+','+mi+',\'grundmiete\',this.value,1)" onblur="this.value=nkFmtBetrag(nkParseBetrag(this.value))+\' €\'">','c0 / aux1'))+
            opPlus+
            mvf('Stellplätze gesamt','<input type="text" inputmode="decimal" id="stellgesamt-'+ei+'-'+mi+'" title="Monatlicher Preis für alle Stellplätze zusammen" value="'+nkFmtBetrag(st0.betrag)+' €" oninput="updStell('+ei+','+mi+',\'betrag\',nkParseBetrag(this.value))" onchange="updStell('+ei+','+mi+',\'betrag\',nkParseBetrag(this.value),true)">','c2')+
            '<span class="mv-aux op">für</span>'+
            mvf('Anzahl Stellplätze','<input type="number" min="0" step="1" id="stellanzahl-'+ei+'-'+mi+'" value="'+st0.anzahl+'" oninput="updStell('+ei+','+mi+',\'anzahl\',+this.value)" onchange="updStell('+ei+','+mi+',\'anzahl\',+this.value,true)">','c3')+
            opEq+
            mvf('Gesamt','<input type="text" class="ro" readonly tabindex="-1" id="gesamtkalt-'+ei+'-'+mi+'" value="'+nkFmtBetrag(gesamtMiete)+' €">','c4')+
            '<div class="hf" style="grid-column:c5"><span class="mv-cap-upper">Gewerbl.</span><label class="gewerbl" title="gewerblich / umsatzsteuerpflichtig"><input type="checkbox" '+(m.gewerblich?'checked':'')+' onchange="updMV('+ei+','+mi+',\'gewerblich\',this.checked)"> ja</label></div>'+
          '</div>'+
          mieteAbZeilen(m,ei,mi,stufen)+
          (vjOn?'':stellVerlaufHtml(e,m,ei,mi))+ /* US-202 */
          /* Warmmiete auch hier sichtbar (Ralf-Vorgabe 2026-07-10). US-187: Die Nebenkosten sind hier und unter „Vorauszahlung (Soll)“
             eintragbar; beide Felder schreiben denselben Wert (updNkVertrag). */
          '<div class="mv-grid">'+
            mvf('Gesamt (kalt)'+abText(standAb),'<input type="text" class="ro" readonly tabindex="-1" id="gesamtkalt2-'+ei+'-'+mi+'" value="'+nkFmtBetrag(endMiete+stell)+' €">','c0 / aux1')+
            opPlus+
            mvf(standAb?'NK'+abText(_nkStandAb(m)):'Nebenkosten/Monat','<input type="text" inputmode="decimal" id="nkmonat-'+ei+'-'+mi+'"'+(vjOn?' class="ro" readonly tabindex="-1"':'')+' title="Nebenkosten-Vorauszahlung im Monat, derselbe Wert wie unter „Vorauszahlung (Soll)“" value="'+nkFmtBetrag(nkVorausStand(m,state.objekt.bis))+' €" oninput="updNkVertrag('+ei+','+mi+',this.value)" onchange="updNkVertrag('+ei+','+mi+',this.value,true)">','c2')+
            opEq+
            mvf('Gesamt (warm)','<input type="text" class="ro" readonly tabindex="-1" id="gesamtwarm-'+ei+'-'+mi+'" value="'+nkFmtBetrag(gesamtWarm)+' €">','c4')+
          '</div>'+
          (vjOn?'':nkVerlaufHtml(e,m,ei,mi))+ /* US-201 */
          '<div class="mv-grid">'+
            mvf('E-Mail','<input type="email" value="'+esc(m.email)+'" oninput="store.setMvFeld('+ei+','+mi+',\'email\',this.value)" placeholder="mieter@example.de">','c0 / c3')+
          '</div>'+
          mhAutomatikSection(m,ei,mi)+ /* US-68/US-121: Index-/Staffelmiete hinter der "Mieterhöhungen"-Leiste (Dummy5, 2026-07-07) */
          /* US-109-Schliff (angepasst 2026-07-07): "+ Chronik-Eintrag" nur sichtbar, wenn die
             "Chronik"-Leiste aufgeklappt ist; Einträge neueste zuerst. */
          '<div class="mv-grid section-bar-wrap"><div style="grid-column:c0 / c5"><button type="button" class="status-toggle section-bar" onclick="toggleChronik('+m.id+')">Notizen &amp; Dokumente <span class="summary">'+(notizen.length?notizen.length+(notizen.length===1?' Eintrag':' Einträge'):'')+'</span><span class="chev">'+(chronikOpen?'▴':'▾')+'</span></button></div></div>'+
          (chronikOpen
            ? '<div class="chronik-titel"><button type="button" class="chronik-add" style="margin-left:0" onclick="addChronik('+ei+','+mi+')">+ Notiz</button></div>'+'<div class="chronik-liste">'+chronikRows+'</div>'
            : '');
      }
      return row;
    });
  return vjOn?karten.join(''):mvStaffelHtml(e,karten);
}
/* US-81: Reiter "Mieter & Vertrag" - je Einheit die Mietverhaeltnisse samt Vertrag-Detail. */
function renderMieterVertrag(){
  ensureIds();
  const box = document.getElementById('mieter_vertrag_box'); if(!box) return;
  _wxObjekt(); const entwurf=_wxEntwurf(box); wx._edit=wx.edit+wx.ph+wx.auf+wx.vorlage; /* US-161 */
  if(wx.inter){ box.innerHTML=inHtml(); return; }
  if(wx.vorlage){ box.innerHTML=wxVorlageHtml(); entwurf(); return; }
  box.innerHTML=ui.zeigeVorjahr?'':'<div class="wx-vorlage-link"><button type="button" class="linklike" id="in_knopf" onclick="inAuf(true)">Texte für Interessenten</button><button type="button" class="linklike" id="wx_vorlage" onclick="wxVorlageAuf(true)">Vorlage für Mieterwechsel</button></div>';
  state.einheiten.forEach((e,ei)=>{
    const lz = leerstandZa(e);
    /* Ralf-Vorgabe 2026-07-08: zweite Pille neben der Fläche mit der Kaltmiete pro m² – als
       Kennzahl auf Basis des laufenden (sonst: zuletzt hinzugefügten) Mietverhältnisses, da die
       Pille je Einheit einmal sitzt, nicht je Mietverhältnis. */
    const aktivMv = e.mv.find(m=>m.laeuft) || e.mv[e.mv.length-1];
    const eurQmPill = (aktivMv && (+e.flaeche||0)>0) ? ' <span class="pill">'+nkFmtBetrag(nkMieteHeute(aktivMv,state.objekt,heute())/(+e.flaeche||1))+' €/m²</span>' : '';
    const leerHint = lz>NK_LEERSTAND_EPS ? '<div class="leer-hint">'+WARN_ICON+' Leerstand: '+Math.round(lz*100)+' % des Zeitraums (trägt der Vermieter).</div>' : '';
    box.insertAdjacentHTML('beforeend',
      '<div class="unit-card einheit-card">'+
        '<div class="unit-head"><button type="button" class="einh-titel" onclick="einheitOeffnen('+ei+')" title="Bezeichnung, Fläche und Personen unter „Gebäude &amp; Einheiten“ ändern"><b>'+esc(e.name)+'</b> <span class="pill">'+(+e.flaeche||0)+' m² · '+(+e.personen||0)+' Pers.</span>'+eurQmPill+'</button>'+
          wxKnopf(e,ei)+
        '</div>'+
        wxBereich(e,ei)+
        mvZeilen(e,ei)+
        leerHint+
        (nkUeberlappungTageEinheit(e, state.objekt.bis)>0 ? '<div class="leer-hint" style="color:var(--nachzahlung);">'+WARN_ICON+' Überschneidende Mietzeiträume: '+nkUeberlappungTageEinheit(e, state.objekt.bis)+' Tag(e) doppelt belegt – bitte Zeiträume prüfen.</div>' : '')+
      '</div>');
  });
  /* US-66: Chronik-Textfelder initial an ihren Inhalt anpassen. */
  document.querySelectorAll('#mieter_vertrag_box .chronik-notiz').forEach(autoGrow);
  entwurf();
  setVjTitel('vjt_mieter'); /* US-59 */
  nkMvDebugOverlay(); /* ?debug=1: Spalten-Raster sichtbar machen (auch in Safari live prüfbar) */
}
/* Raster-Debug (2026-07-06): mit ?debug=1 (oder &debug=1) in der URL zeichnet jede .mv-grid-Zeile
   ihre eigenen Spalten-Tracks sichtbar ein – nutzt grid-template-columns:inherit, damit der Browser
   selbst rechnet (kein Nachrechnen/Copy der --mv-*-Werte nötig, funktioniert daher gleich in jedem
   Browser inkl. Safari). Nur in Mieter & Vertrag relevant (einziger .mv-grid-Nutzer). */
function nkMvDebugAktiv(){ return /[?&]debug=1(&|$)/i.test(location.search); }
function nkMvDebugOverlay(){
  if(!nkMvDebugAktiv()) return;
  document.querySelectorAll('#mieter_vertrag_box .mv-grid').forEach(function(row){
    if(row.querySelector(':scope > .mv-debug-ov')) return;
    var ov=document.createElement('div');
    ov.className='mv-debug-ov';
    ov.innerHTML='<i></i><i class="a"></i><i></i><i class="a"></i><i></i><i class="a"></i><i></i><i></i><i></i><i></i>';
    row.appendChild(ov);
  });
}
/* US-66: Textarea-Höhe an den Inhalt anpassen (auto-grow). */
function autoGrow(el){ if(!el) return; el.style.height='auto'; el.style.height=(el.scrollHeight)+'px'; }
/* Ralf-Feedback 2026-07-06: Adresse (Objekt UND Vermieter) jetzt in Straße/PLZ/Ort getrennt statt
   einem Freitextfeld – state.objekt.addr/state.zahlung.anschrift bleiben je EINE kombinierte Zeile
   (siehe nkJoinAdresse in calc.js), zusammengesetzt aus den drei Feldern bei jeder Eingabe. */
function recomputeObjAdresse(){
  const s=document.getElementById('obj_strasse').value, p=document.getElementById('obj_plz').value, o=document.getElementById('obj_ort').value;
  store.setObjektFeld('addr', nkJoinAdresse(s,p,o));
}
document.getElementById('obj_strasse').addEventListener('input',recomputeObjAdresse); /* US-65: Adresse ändert NICHT den Objektnamen im Header (ComboBox) – nur "Speichern unter" benennt um */
document.getElementById('obj_plz').addEventListener('input',recomputeObjAdresse);
document.getElementById('obj_ort').addEventListener('input',recomputeObjAdresse);
/* Datum nur in den Zustand schreiben; Neu-Zeichnen erst beim Verlassen (sonst wirft type=date beim Tippen der Jahreszahl raus). */
document.getElementById('obj_von').addEventListener('change',e=>{store.setObjektFeld('von',e.target.value); renderObjTitle();});
document.getElementById('obj_bis').addEventListener('change',e=>{store.setObjektFeld('bis',e.target.value); renderObjTitle();});
document.getElementById('obj_von').addEventListener('blur',renderEinheiten);
document.getElementById('obj_bis').addEventListener('blur',renderEinheiten);
/* US-51: Vermieter & Zahlungsangaben */
document.getElementById('z_empfaenger').addEventListener('input',e=>{store.setZahlungFeld('empfaenger',e.target.value); zVorschlagAbgelehnt('empfaenger','z_empfaenger_wrap');});
function recomputeZAdresse(){
  zVorschlagAbgelehnt('anschrift','z_strasse_wrap');
  const s=document.getElementById('z_strasse').value, p=document.getElementById('z_plz').value, o=document.getElementById('z_ort').value;
  store.setZahlungFeld('anschrift', nkJoinAdresse(s,p,o));
}
document.getElementById('z_strasse').addEventListener('input',recomputeZAdresse);
document.getElementById('z_plz').addEventListener('input',recomputeZAdresse);
document.getElementById('z_ort').addEventListener('input',recomputeZAdresse);
document.getElementById('z_iban').addEventListener('input',e=>{store.setZahlungFeld('iban',e.target.value); zVorschlagAbgelehnt('iban','z_iban_wrap'); updateIbanHint();});
/* Ralf-Feedback 2026-07-06: IBAN in 4er-Gruppen sichtbar machen, sobald das Feld verlassen wird
   (nicht bei jedem Tastendruck, sonst springt der Cursor mitten im Tippen). */
document.getElementById('z_iban').addEventListener('blur',e=>{ const f=nkFmtIban(e.target.value); e.target.value=f; store.setZahlungFeld('iban',f); updateIbanHint(); });
document.getElementById('z_bic').addEventListener('input',e=>store.setZahlungFeld('bic',e.target.value));
document.getElementById('z_frist').addEventListener('input',e=>{store.setZahlungFeld('frist',e.target.value); autoGrow(e.target);});
/* US-07: CO2-Einstellungen (Denkmal-Halbierung, manueller Vermieteranteil Wohnen) */
(function(){
  const dk=document.getElementById('co2_denkmal');
  if(dk) dk.addEventListener('change',e=>{ store.setObjektFeld('co2Denkmal', e.target.checked); renderCo2Settings(); });
  const ov=document.getElementById('co2_override');
  if(ov) ov.addEventListener('input',e=>{ const v=e.target.value; store.setObjektFeld('co2ProzentOverride', nkZahlLesen(v,'%').leer?'':nkParseBetrag(v)); renderCo2Settings(); });
})();

/* Store (Zustandsmutationen) ausgelagert nach core.js (US-33b/US-34). */

/* Ralf-Fund 2026-07-13: die Fläche-Eingabe rendert bewusst nicht komplett neu (Fokus/Cursor würde
   beim Tippen verloren gehen, s. Kommentar bei flaecheInp) – dadurch blieb die Ovale-Summenanzeige
   oben (renderEinhSummary) beim Tippen unverändert stehen. Jetzt gezielt nachgezogen, ohne die
   Eingabefelder anzufassen. */
function updEinheit(ei,field,val){
  store.setEinheitFeld(ei,field,val);
  if(field==='flaeche'){
    renderEinhSummary();
    /* manuelle Korrektur bestätigt einen offenen Techem-Vorschlag zugleich (blaues Eck verschwindet) */
    const e=state.einheiten[ei];
    if(e.vorschlag && e.vorschlag.flaeche){ store.setEinheitVorschlagFeld(ei,'flaeche',false); const w=document.getElementById('einh-flaeche-wrap-'+ei); if(w) w.classList.remove('unbestaetigt'); const t=w&&w.querySelector('.vorschlag-tri'); if(t) t.remove(); }
  }
}
function einheitFlaecheVorschlagUebernehmen(ei){ store.setEinheitVorschlagFeld(ei,'flaeche',false); renderEinheiten(); }
/* US-166: Die Vorauszahlung zählt nur die Monate, in denen das Mietverhältnis im Zeitraum liegt. */
function mvMonateNachziehen(m){ const n=nkMvMonate(m,state.objekt); if(n==null||(n===+m.vmonate&&!nkVorausBis(m,state.objekt.bis).length)) return; m.vmonate=n; m.vjahr=(+m.vmonat||0)*n; recomputeVoraus(m); }
function vorausMonateKorrigieren(ei,mi){ mvMonateNachziehen(store.mv(ei,mi)); commit(); renderAll(); }
function updMV(ei,mi,field,val){ store.setMvFeld(ei,mi,field,val); if(field==='von'||field==='bis') mvAufklappen(store.mv(ei,mi).id); /* US-191: nicht beim Bearbeiten zuklappen */ if(field==='von'||field==='bis') mvMonateNachziehen(store.mv(ei,mi)); /* Datum: Neu-Zeichnen via onblur, nicht beim Tippen */
  if(field==='mieter') mvMieterVorschlagAbgelehnt(ei,mi); /* manuelle Eingabe verwirft einen evtl. offenen Techem-Namensvorschlag */
}
/* Techem-Import 2026-07-11: Mieter-Name-Vorschlag (WISO-Stil blaues Eck) bestätigen/verwerfen –
   ohne Voll-Rerender, damit der Cursor beim Tippen im Feld nicht verloren geht (wie updKostenBetrag). */
function mvMieterVorschlagUebernehmen(ei,mi){ store.setMvFeld(ei,mi,'mieterVorschlag',false); setFeldVorschlagUi('mvname-wrap-'+ei+'-'+mi,false); }
function mvMieterVorschlagAbgelehnt(ei,mi){ const m=state.einheiten[ei].mv[mi]; if(m.mieterVorschlag) mvMieterVorschlagUebernehmen(ei,mi); }
function updMVLaeuft(ei,mi,checked){ store.setMvFeld(ei,mi,'laeuft', !!checked); mvAufklappen(store.mv(ei,mi).id); mvMonateNachziehen(store.mv(ei,mi)); renderEinheiten(); } /* US-75: offenes Ende */
/* Ralf-Vorgabe 2026-07-08: Löschen sperren, solange im Dokumentenordner dieses Mietverhältnisses
   noch Dateien liegen (Mieter zieht aus, Unterlagen sollen nicht "verschwinden" – die Dateien
   selbst werden nie automatisch gelöscht, aber nach dem Löschen des Mietverhältnisses fehlt jede
   Referenz aus der App darauf). Prüft den ECHTEN Ordnerinhalt, nicht nur c.dateien in der Chronik,
   da auch über den allgemeinen Datei-Upload (dokUpload) Dateien dorthin gelangen können. */
async function delMV(ei,mi){
  const e=state.einheiten[ei]; const m=e&&e.mv[mi]; if(!m) return;
  if(typeof dokVerfuegbar==='function' && dokVerfuegbar()){
    try{
      const ctx=_dokCtx(ei,mi);
      const basis=await _dokBasisAktuell(false);
      if(basis){
        const dir=await _dokOrdner(basis,ctx.segs,false);
        const namen=[]; for await (const entry of dir.values()){ if(entry.kind==='file') namen.push(entry.name); }
        if(namen.length){
          alert('Dieses Mietverhältnis kann nicht gelöscht werden: im Dokumentenordner '+nkPfadText(...ctx.segs)+' liegen noch '+namen.length+' Datei(en). Bitte die Dateien vorher an anderer Stelle sichern oder aus dem Ordner entfernen, dann erneut versuchen.');
          return;
        }
      }
    }catch(e){ /* Ordner existiert nicht (NotFoundError) -> keine Dateien -> Löschen erlauben */ }
  }
  store.removeMv(ei,mi); renderEinheiten();
}
/* US-21: Vertrag & Anpassungs-Chronik je Mietverhältnis. toggleVertrag() entfaellt seit 2026-07-07
   (Mieter&Vertrag-Layout-Story) – Vertragsfelder sind jetzt immer sichtbar, kein Aufklapper mehr. */
/* Ralf-Vorgabe 2026-07-10: beim Aufklappen einer NOCH LEEREN Chronik direkt einen ersten Eintrag
   anlegen (statt nur die leere Liste + "+ Chronik-Eintrag"-Button zu zeigen) – zeigt sofort, wie
   ein Eintrag aussieht, ohne dass man extra klicken muss. Nur beim Öffnen, nur wenn leer. */
function toggleChronik(id){
  if(ui.expandedChronik.has(id)){ ui.expandedChronik.delete(id); renderEinheiten(); return; }
  ui.expandedChronik.add(id);
  const treffer=alleMV().find(x=>x.m.id===id);
  if(treffer && !(treffer.m.chronik||[]).some(c=>!nkChronikInMietentwicklung(c,treffer.m))){ addChronik(treffer.ei,treffer.mi); return; } /* addChronik rendert bereits neu */
  renderEinheiten();
}
function updVertrag(ei,mi,field,val,num){
  store.setVertragFeld(ei,mi,field, num? nkParseBetrag(val): val, num);
  /* Ralf-Feedback 2026-07-07: "Kaltmiete + Stellplätze × Preis = Gesamt" zog vorher erst nach, wenn
     ganz woanders hingeklickt wurde (Tab/Blur reichte nicht) – ein voller Re-Render hätte den Cursor
     mitten im Tippen aus dem Feld geworfen, deshalb hier nur das Zielfeld direkt patchen statt
     renderEinheiten() aufzurufen. */
  if(field==='grundmiete') _mieteAnzeige(ei,mi);
  /* Datum: Neu-Zeichnen via onblur */
}
/* ---------- US-185: Grundmiete ändert sich ab einem Monat (Aufbau wie vorausAb…, US-64) ---------- */
function mieteAbNeu(ei,mi){
  const m=store.mv(ei,mi), l=nkMieteListe(m), ab=_abMonat(m,l); if(!ab) return;
  store.setMieteAb(ei,mi,l.concat({ab, betrag:nkMieteAm(m,ab+'-01')})); renderEinheiten();
  const f=document.getElementById('mieteab-'+ei+'-'+mi+'-'+ab); if(f){ f.focus(); f.select(); }
}
function mieteAbSetzen(ei,mi,ab,neu){ store.setMieteAb(ei,mi,nkMieteListe(store.mv(ei,mi)).map(a=>a.ab===ab?Object.assign({},a,neu):a)); renderEinheiten(); }
function mieteAbWeg(ei,mi,ab){ store.setMieteAb(ei,mi,nkMieteListe(store.mv(ei,mi)).filter(a=>a.ab!==ab)); renderEinheiten(); }
/* Monat, ab dem der zuletzt gültige Stand aus Miete und Vorauszahlung gilt; leer, wenn sich im Zeitraum nichts ändert. */
function _mieteStandAb(m,stufen){ const monate=_vorausMonate(m), l=stufen.slice(1).concat(nkVorausListe(m),nkStellListe(m)).map(a=>a.ab).filter(k=>monate.indexOf(k)>0).sort(); return l[l.length-1]||''; }
function mieteAbZeilen(m,ei,mi,stufen){
  const arg=ei+','+mi, fest=m.mhTyp==='index'||m.mhTyp==='staffel', monate=_aenderMonate(m), l=fest?stufen.slice(1):nkMieteListe(m);
  const zeilen=l.map(a=>{
    if(fest) return '<div class="mv-grid">'+mvf('Grundmiete ab '+monatLabel(a.ab),'<input type="text" class="ro" readonly tabindex="-1" title="ergibt sich aus der '+(m.mhTyp==='index'?'Indexmiete':'Staffelmiete')+'" value="'+nkFmtBetrag(a.betrag)+' €">','c0 / aux1')+'</div>';
    const wahl=monate.slice(1).filter(k=>k===a.ab||!l.some(x=>x.ab===k)); if(!wahl.includes(a.ab)) wahl.unshift(a.ab);
    return '<div class="mv-grid miete-ab">'+
      mvf('Grundmiete ändert sich ab','<select onchange="mieteAbSetzen('+arg+',\''+a.ab+'\',{ab:this.value})">'+wahl.map(k=>'<option value="'+k+'"'+(k===a.ab?' selected':'')+'>'+monatLabel(k)+'</option>').join('')+'</select>','c0 / aux1')+
      mvf('auf','<input id="mieteab-'+ei+'-'+mi+'-'+a.ab+'" type="text" inputmode="decimal" aria-label="Grundmiete ab '+monatLabel(a.ab)+'" value="'+nkFmtBetrag(a.betrag)+' €" onchange="mieteAbSetzen('+arg+',\''+a.ab+'\',{betrag:nkParseBetrag(this.value)})">','c2')+
      '<div class="hf miete-ab-weg" style="grid-column:c3"><button type="button" class="row-del" title="Änderung löschen" aria-label="Änderung ab '+monatLabel(a.ab)+' löschen" onclick="mieteAbWeg('+arg+',\''+a.ab+'\')">×</button></div></div>'; }).join('');
  return zeilen+(!fest&&m.mhTyp!=='adhoc'&&monate.length-1>l.length?'<button type="button" class="linklike miete-ab-neu" onclick="mieteAbNeu('+arg+')">'+(l.length?'Weitere Änderung …':'Grundmiete ändert sich ab …')+'</button>':'');
}
/* US-68/US-70 (Redesign): Mieterhöhung als Stichtag-Modell. */
const NK_MONATSNAMEN=['Januar','Februar','März','April','Mai','Juni','Juli','August','September','Oktober','November','Dezember']; /* für das Anschreiben (pdf.js) */
function updMhTyp(ei,mi,val){
  const m=store.mv(ei,mi);
  /* US-185: Index/Staffel abgewählt: den Verlauf als einfache Beträge behalten, sonst gälte die letzte Miete rückwirkend */
  if((m.mhTyp==='index'&&(m.idxAnpassungen||[]).length||m.mhTyp==='staffel'&&m.stafEnde)&&val!=='index'&&val!=='staffel'){
    const st=nkMieteStufen(m,state.objekt); store.setMvFeld(ei,mi,'mhTyp',val); store.setMvNum(ei,mi,'grundmiete',st[0].betrag); store.setMieteAb(ei,mi,st.slice(1));
  }
  store.setMvFeld(ei,mi,'mhTyp',val);
  if(val==='index'){
    if(!m.idxEinzug) store.setMvFeld(ei,mi,'idxEinzug', m.von||state.objekt.von||'');
    if(m.idxAusgangsmiete===undefined||m.idxAusgangsmiete==='') store.setMvNum(ei,mi,'idxAusgangsmiete', +m.grundmiete||0);
    if(!m.idxFrequenz) store.setMvNum(ei,mi,'idxFrequenz',1);
  }
  if(val==='staffel'){
    if(!m.stafBeginn) store.setMvFeld(ei,mi,'stafBeginn', m.von||state.objekt.von||'');
    if(m.stafAusgangsmiete===undefined||m.stafAusgangsmiete==='') store.setMvNum(ei,mi,'stafAusgangsmiete', +m.grundmiete||0);
    if(!m.stafFrequenz) store.setMvNum(ei,mi,'stafFrequenz',1);
    staffelSync(ei,mi);
  }
  renderEinheiten();
}
/* Adhoc-Anpassung: kein eigener, jederzeit zusätzlich auslösbarer Button – Index/Staffel und Adhoc
   schließen sich nach Ralfs Rechtseinschätzung gegenseitig aus, deshalb ist "Adhoc" ein vierter,
   gleichrangiger Wert derselben "Mieterhöhung"-Combobox (updMhTyp), nicht ein Extra-Zustand daneben.
   Formularfelder liegen als Entwurf direkt auf dem Mietverhältnis (m.adhocDatum/-Betrag/-Notiz);
   "Übernehmen" wendet die Änderung an UND setzt mhTyp zurück auf "keine" (Adhoc ist ein einmaliges
   Ereignis ohne wiederkehrende Regel, anders als die persistenten idx-/staf-Felder). */
/* Ralf-Feedback 2026-07-08: updAdhoc wird auch per oninput (Notiz-Feld) aufgerufen – ein
   renderEinheiten() bei jedem Tastendruck ersetzt das Feld mitten im Tippen (Fokusverlust nach
   1-2 Zeichen), genau wie beim Gesamt-Refresh-Bug zuvor. Kein sichtbares Feld hängt von
   adhocDatum/adhocNotiz ab, daher hier – anders als bei updAdhocNum (Veränderung, speist die
   Alte+Veränderung=Neue-Gleichung) – kein Re-Render nötig. */
function updAdhoc(ei,mi,field,val){ store.setMvFeld(ei,mi,field,val); if(field==='adhocDatum'&&nkMieteListe(store.mv(ei,mi)).length) renderEinheiten(); /* US-185: alte Miete hängt dann vom Datum ab */ }
/* US-185: erster voller Monat ab dem Datum (wie bei Index und Staffel) */
function _adhocAb(m){ const d=m.adhocDatum||heute(); return d.slice(8)==='01'?d.slice(0,7):nkPlusTage(d.slice(0,7)+'-28',5).slice(0,7); }
function updAdhocNum(ei,mi,field,val){ store.setMvNum(ei,mi,field, nkParseBetrag(val)); renderEinheiten(); }
function adhocFelderLeeren(ei,mi){
  store.setMvFeld(ei,mi,'adhocDatum','');
  store.setMvFeld(ei,mi,'adhocBetrag','');
  store.setMvFeld(ei,mi,'adhocNotiz','');
}
function adhocAbbrechen(ei,mi){
  adhocFelderLeeren(ei,mi);
  store.setMvFeld(ei,mi,'mhTyp','');
  renderEinheiten();
}
function adhocUebernehmen(ei,mi){
  const m=store.mv(ei,mi);
  const betrag=+m.adhocBetrag||0;
  if(!betrag){ alert('Bitte zuerst die Veränderung in Euro eintragen.'); return; }
  const datum=m.adhocDatum||heute();
  const ab=_adhocAb(m), monate=_vorausMonate(m), basis=nkMieteAm(m,ab+'-01');
  const neue=nkCentRund(basis+betrag);
  if(monate.length&&ab>monate[0]) store.setMieteAb(ei,mi,nkMieteListe(m).filter(a=>a.ab!==ab).concat({ab, betrag:neue})); /* US-185 */
  else store.setMvNum(ei,mi,'grundmiete', neue);
  store.addChronik(ei,mi);
  const ci=store.mv(ei,mi).chronik.length-1;
  store.setChronikFeld(ei,mi,ci,'datum',datum);
  store.setChronikFeld(ei,mi,ci,'text','Adhoc '+eur(basis)+' → '+eur(neue)+' ('+(m.adhocNotiz||'ohne Angabe')+')');
  store.setChronikFeld(ei,mi,ci,'miete',{alt:basis, neu:neue, grund:m.adhocNotiz||'', ab}); /* US-199: Zeile der Mietentwicklung */
  adhocFelderLeeren(ei,mi);
  store.setMvFeld(ei,mi,'mhTyp','');
  renderEinheiten();
}
function updIdx(ei,mi,field,val){ store.setMvFeld(ei,mi,field,val); renderEinheiten(); }
function updIdxNum(ei,mi,field,val){ store.setMvNum(ei,mi,field, nkParseBetrag(val)); renderEinheiten(); }
/* Indexstand-Monat in Monat/Jahr getrennt pflegen (behebt das „Jahr fest"-Problem von type=month). */
function updIdxMonatTeil(ei,mi,which,teil,val){
  const m=store.mv(ei,mi);
  const field = which==='vor' ? 'idxVorMonat' : 'idxIndexMonat';
  const def = which==='vor'
    ? nkIndexBasisMonat(m.idxEinzug, m.idxAnpassungen)
    : nkIndexVerwendeterMonat(nkIndexStichtag(m));
  const cur=(m[field]||def||'').split('-'); let yy=cur[0]||'', mm=cur[1]||'';
  if(teil==='m') mm=String(val).padStart(2,'0'); else yy=String(val);
  store.setMvFeld(ei,mi,field, yy+'-'+mm);
  renderEinheiten();
}
/* US-199: Eine Index-Erhöhung wird in ihrer Zeile erledigt: Prozent eintragen, Schreiben erstellen, Versanddatum eintragen. Erst das
   Versanddatum macht sie gültig. Käme das Schreiben für den Stichtag zu spät (§ 557b Abs. 3 BGB), entscheidet der Vermieter über Beginn
   und Rhythmus; nichts verschiebt sich von selbst. Rückgabe false = abgebrochen. */
async function indexBeginnKlaeren(ei,mi,tag,verschickt){
  const m=store.mv(ei,mi), stichtag=nkIndexStichtag(m), beginn=nkIndexBeginn(m), frueh=nkIndexWirkungsdatum(stichtag,tag);
  if(frueh<=beginn || (m.idxBeginn&&m.idxBeginn.stichtag===stichtag&&m.idxBeginn.trotzdem)) return true;
  const w=await frageAuswahl('Zu spät für den '+fmtDatum(beginn), (verschickt?'Das Schreiben wurde am '+fmtDatum(tag)+' verschickt.':'Heute ist der '+fmtDatum(tag)+'.')+
    ' Eine Indexerhöhung gilt erst ab dem übernächsten Monat, nachdem der Mieter das Schreiben bekommen hat, hier also frühestens ab '+fmtDatum(frueh)+'. Kommt es erst im Folgemonat an, einen Monat später.\n\n'+
    'Vor jeder Indexerhöhung muss die Miete mindestens ein Jahr unverändert sein. Deshalb ist es sicherer, auch die folgenden Erhöhungen zu verschieben.'+(verschickt?'\n\nSteht im Schreiben ein anderes Datum, schicke es mit dem neuen Datum noch einmal.':''),
    [{wert:'alle',text:'Ab '+fmtDatum(frueh)+', folgende Erhöhungen mitverschieben',haupt:true},{wert:'eine',text:'Ab '+fmtDatum(frueh)+', folgende Erhöhungen nicht verschieben'},{wert:'bleibt',text:'Beim '+fmtDatum(beginn)+' bleiben'},{wert:'abbruch',text:'Abbrechen'}],'abbruch');
  if(w==='abbruch') return false;
  store.setMvFeld(ei,mi,'idxBeginn', w==='bleibt'?{stichtag, datum:beginn, trotzdem:true, folge:!!(m.idxBeginn&&m.idxBeginn.stichtag===stichtag&&m.idxBeginn.folge)}:{stichtag, datum:frueh, folge:w==='alle'});
  return true;
}
function _versandTag(id){ const v=(document.getElementById(id)||{}).value||''; if(!nkDatum(v)||v<'1990'){ alert('Bitte ein vollständiges Versanddatum eintragen.'); return ''; } if(v>heute()){ alert('Das Versanddatum liegt in der Zukunft. Trage es ein, wenn das Schreiben verschickt ist.'); return ''; } return v; }
async function indexVerschickt(ei,mi){
  const m=store.mv(ei,mi), id=m.id, proz=+m.idxProzent||0, tag=_versandTag('mh_versand_'+id); if(!tag) return;
  if(!proz){ alert('Bitte zuerst die Veränderung in % eintragen.'); return; }
  if(!(await indexBeginnKlaeren(ei,mi,tag,true))) return;
  const d=mhDatenIndex(ei,mi,null), stichtag=nkIndexStichtag(m), b=m.idxBeginn, a={datum:d.stichtag, prozent:proz, alteMiete:d.alteMiete, neueMiete:d.neueMiete, monat:d.monatBis, basisMonat:d.monatVon};
  if(b&&b.stichtag===stichtag&&b.folge) a.neuerRhythmus=true;
  if(nkIstAngekuendigt(m.ankuendigungen,stichtag)) store.setAnk(ei,mi,stichtag,null); /* früherer Haken ohne Datum */
  store.setMvFeld(ei,mi,'idxAnpassungen',(m.idxAnpassungen||[]).concat([a])); store.setMvNum(ei,mi,'grundmiete',a.neueMiete);
  store.setAnk(ei,mi,a.datum,{verschicktAm:tag, snapshot:d, typ:'Index'});
  ['idxProzent','idxIndexMonat','idxVorMonat','idxBeginn','idxSchreibenAm'].forEach(f=>store.setMvFeld(ei,mi,f,''));
  renderEinheiten();
}
/* Ältere Erhöhung ohne Versanddatum: nur das Datum nachtragen, der Beginn bleibt. */
function indexVersandNachtragen(ei,mi,idx){
  const m=store.mv(ei,mi), a=(m.idxAnpassungen||[])[idx], tag=_versandTag('mh_versand_'+m.id+'_'+idx); if(!a||!tag) return;
  store.setAnk(ei,mi,a.datum,{verschicktAm:tag, snapshot:nkAnkSnapshot(m.ankuendigungen,a.datum)||mhDatenIndex(ei,mi,idx), typ:'Index'}); renderEinheiten();
}
/* Letzte Erhöhung wieder öffnen: Die Eingaben stehen danach wieder in der offenen Zeile. */
function indexRueckgaengig(ei,mi){
  const m=store.mv(ei,mi), l=m.idxAnpassungen||[], a=l[l.length-1]; if(!a) return; const snap=nkAnkSnapshot(m.ankuendigungen,a.datum), va=nkAnkVerschicktAm(m.ankuendigungen,a.datum);
  if(!confirm('Erhöhung zum '+fmtDatum(a.datum)+' wieder öffnen?\n\nDanach gilt wieder die Miete von '+eur(a.alteMiete)+'. Deine Eingaben bleiben in der Zeile stehen.'+(va||snap?'\n\nDas Versanddatum'+(va?' ('+fmtDatum(va)+')':'')+' und der festgehaltene Stand des Schreibens werden verworfen.':''))) return;
  const ci=(m.chronik||[]).findIndex(c=>c.datum===a.datum&&!nkChronikMiete(c)&&nkChronikInMietentwicklung(c,m)); if(ci>=0) store.removeChronik(ei,mi,ci);
  store.setAnk(ei,mi,a.datum,null); store.setMvFeld(ei,mi,'idxAnpassungen',l.slice(0,-1)); store.setMvNum(ei,mi,'grundmiete',nkIndexAktuelleMiete(m.idxAusgangsmiete,l.slice(0,-1)));
  store.setMvNum(ei,mi,'idxProzent',+a.prozent||0); store.setMvFeld(ei,mi,'idxIndexMonat',a.monat||''); store.setMvFeld(ei,mi,'idxVorMonat',a.basisMonat||'');
  const st=nkIndexStichtag(m); store.setMvFeld(ei,mi,'idxBeginn',a.datum!==st?{stichtag:st, datum:a.datum, folge:!!a.neuerRhythmus}:''); renderEinheiten();
}
/* Einmalige Änderung zurücknehmen; bei älteren Einträgen ist der Bezug zur Miete unbekannt, dort wird nur die Zeile gelöscht. */
function adhocRueckgaengig(ei,mi,ci){
  const m=store.mv(ei,mi), c=(m.chronik||[])[ci], x=c&&nkChronikMiete(c); if(!x) return; const gleich=(a,b)=>Math.abs(a-b)<0.005;
  const inListe=!x.altbestand&&nkMieteListe(m).some(a=>a.ab===x.ab&&gleich(a.betrag,x.neu)), fest=!x.altbestand&&!inListe&&gleich(+m.grundmiete||0,x.neu), wirkt=inListe||fest;
  if(!confirm('Änderung vom '+fmtDatum(c.datum)+' löschen?\n\n'+(wirkt?'Danach gilt wieder die Miete von '+eur(x.alt)+'.':'Die eingetragene Grundmiete ändert sich dadurch nicht.')+((c.dateien||[]).length?'\n\nAngehängte Dateien bleiben im Ordner des Mieters.':''))) return;
  if(inListe) store.setMieteAb(ei,mi,nkMieteListe(m).filter(a=>a.ab!==x.ab)); if(fest) store.setMvNum(ei,mi,'grundmiete',x.alt);
  store.removeChronik(ei,mi,ci); renderEinheiten();
}
/* US-72: offene Mieterhöhung? (fälliger/bald fälliger Stichtag ohne verschickte Ankündigung)
   – steuert das Warn-Dreieck hinter dem Mieternamen, auch bei zugeklapptem Vertrag. */
function mhWarnung(m){
  if(!m || !m.mhTyp) return false;
  const h=heute(); const ank=m.ankuendigungen||{};
  if(m.mhTyp==='index'){
    const st=nkIndexBeginn(m);
    return (nkIndexFaellig(st,h) || nkBaldFaellig(st,h,3)) && !nkIstAngekuendigt(ank,st); /* AC-2a: angekündigte Anpassung warnt nicht mehr */
  }
  return false;
}
/* Nächste Erhöhung für die zugeklappte Leiste: {datum, faellig, bald} oder null. Staffeln gelten ohne Schreiben und werden nicht fällig. */
function mhNaechsteInfo(m){
  const h=heute();
  if(m.mhTyp==='index'){ const datum=nkIndexBeginn(m); if(!datum) return null; const offen=!nkIstAngekuendigt(m.ankuendigungen,datum), faellig=offen&&nkIndexFaellig(datum,h); return { datum, faellig, bald:offen&&!faellig&&nkBaldFaellig(datum,h,3) }; }
  if(m.mhTyp==='staffel'){ const n=nkStaffelPlan(m.stafBeginn,m.stafEnde,m.stafFrequenz,m.stafAusgangsmiete,m.stafBetrag).find(s=>s.datum>h); return n?{ datum:n.datum, faellig:false, bald:false }:null; }
  return null;
}
/* Aus „Termine & Wartung“: Mietentwicklung dieses Mieters aufgeklappt zeigen. */
function mhOeffnen(id){ ui.expandedAutomatik.add(id); go(7); setTimeout(()=>{ const el=document.getElementById('mh_'+id); if(el) el.scrollIntoView({behavior:'smooth',block:'center'}); },60); }
/* Automatik-Details hinter einer Leiste verstecken (Dummy5/Ralf-Konzept 2026-07-07, ersetzt die
   bisherige "▸ Automatik-Details"-Lasche durch die "┃ Mieterhöhungen"-Leiste): die bestehende
   indexBlock()-Ausgabe bleibt inhaltlich unverändert (Konzept dafür folgt in einer eigenen
   Iteration), sie wird nur ein-/ausklappbar gemacht; die Zusammenfassungszeile bleibt auch
   eingeklappt sichtbar. */
function toggleAutomatik(id){ if(ui.expandedAutomatik.has(id)) ui.expandedAutomatik.delete(id); else ui.expandedAutomatik.add(id); renderEinheiten(); }
function mhAutomatikSection(m,ei,mi){
  const info=mhNaechsteInfo(m);
  const open=ui.expandedAutomatik.has(m.id);
  /* Ralf-Feedback 2026-07-07: "┃"-Marker raus (half ohnehin nicht als Zustandssignal) – Formsprache
     wie der bestehende Kosten-Aufklapper (.status-toggle, Chevron-Drehung); aufgeklappter Inhalt
     bekommt zusätzlich ein weisses Panel (.index-block) als sichtbaren Kontrast zur getönten Karte. */
  let out='<div class="mv-grid section-bar-wrap" id="mh_'+m.id+'"><div style="grid-column:c0 / c5"><button type="button" class="status-toggle section-bar" onclick="toggleAutomatik('+m.id+')">Mietentwicklung <span class="chev">'+(open?'▴':'▾')+'</span></button></div></div>';
  if(open){
    out+=indexBlock(m,ei,mi); /* Details bereits vollständig sichtbar (inkl. eigener "Nächste Erhöhung"-Zeile) – keine doppelte Zusammenfassung. */
  } else if(info){
    out+='<div class="mv-grid" style="align-items:center;">'+
      '<div class="mh-titel" style="grid-column:c0 / c5;color:'+(info.faellig?'var(--nachzahlung)':'inherit')+';">Nächste Erhöhung zum <b>'+fmtDatum(info.datum)+'</b>'+
      (info.faellig?' <span style="color:var(--nachzahlung);">'+WARN_ICON+' fällig</span>':(info.bald?' <span>'+WARN_ICON+' bald fällig</span>':''))+
      '</div>'+
    '</div>';
  }
  return out;
}
/* US-69: vollständiges, self-contained Anschreiben-Datenobjekt (für PDF + Einfrieren). */
function mhDatenBasis(ei,mi,datum){
  const m=store.mv(ei,mi), monat=String(datum||'').slice(0,7), stell=nkStellAm(m,monat), e=state.einheiten[ei], z=state.zahlung||{};
  return {
    anredeText: nkAnrede(m), mieter:String(m.mieter||''),
    empfZeile2: (e.name||'')+' · '+(state.objekt.addr||''),
    objektAddr:String(state.objekt.addr||''), einheitName:String(e.name||''),
    vermieter:String(z.empfaenger||''), vermieterAnschrift:String(z.anschrift||''),
    iban:String(z.iban||''), bic:String(z.bic||''),
    stellAnzahl:stell.anzahl, stellGesamt:stell.betrag, nk:nkMonatNK(m,monat) /* US-201: Stand am Stichtag */
  };
}
function mhDatenIndex(ei,mi,idx){ /* idx==null => offene (pending) Anpassung */
  const m=store.mv(ei,mi);
  let datum,stichtag1,alteMiete,prozent,monatVon,monatBis,neueMiete;
  if(idx==null){
    const anz=(m.idxAnpassungen||[]).length;
    datum=nkIndexBeginn(m);
    stichtag1=anz?m.idxAnpassungen[anz-1].datum:(m.idxEinzug||'');
    alteMiete=nkIndexAktuelleMiete(m.idxAusgangsmiete,m.idxAnpassungen);
    prozent=+m.idxProzent||0;
    monatVon=m.idxVorMonat||nkIndexBasisMonat(m.idxEinzug,m.idxAnpassungen);
    monatBis=m.idxIndexMonat||nkIndexVerwendeterMonat(nkIndexStichtag(m)); /* nie neuer als zum vereinbarten Stichtag */
    neueMiete=nkIndexNeueMiete(alteMiete,prozent);
  } else {
    const a=m.idxAnpassungen[idx];
    datum=a.datum; stichtag1=idx>0?m.idxAnpassungen[idx-1].datum:(m.idxEinzug||'');
    alteMiete=a.alteMiete; prozent=a.prozent; monatVon=a.basisMonat; monatBis=a.monat; neueMiete=a.neueMiete;
  }
  return Object.assign(mhDatenBasis(ei,mi,datum), {typ:'index', stichtag:datum, stichtag1,
    alteMiete, prozent, monatVon, monatBis, rohNeu:alteMiete+nkIndexErhoehungsbetrag(alteMiete,prozent),
    neueMiete, frist:nkMitteilungsfrist(datum)});
}
function mhDatenStaffel(ei,mi,datum,alteMiete,neueMiete,betrag){
  return Object.assign(mhDatenBasis(ei,mi,datum), {typ:'staffel', stichtag:datum,
    alteMiete:+alteMiete, neueMiete:+neueMiete, betrag:+betrag});
}
/* Unterschiede zwischen eingefrorenem Schnappschuss und aktuellem Stand (für die Warnung). */
function mhDiff(snap, live){
  const o=[];
  if((+snap.stellAnzahl||0)!==(+live.stellAnzahl||0)) o.push('Stellplätze: '+(+snap.stellAnzahl||0)+' → '+(+live.stellAnzahl||0));
  const sA=nkStellStart(snap).betrag, sN=nkStellStart(live).betrag; if(sA!==sN) o.push('Stellplätze gesamt: '+eur(sA)+' → '+eur(sN));
  if((+snap.nk||0)!==(+live.nk||0)) o.push('NK-Vorauszahlung: '+eur(snap.nk||0)+' → '+eur(live.nk||0));
  if((snap.mieter||'')!==(live.mieter||'')) o.push('Mieter: '+(snap.mieter||'')+' → '+(live.mieter||''));
  if((snap.vermieter||'')!==(live.vermieter||'')) o.push('Vermieter: '+(snap.vermieter||'')+' → '+(live.vermieter||''));
  if((snap.vermieterAnschrift||'')!==(live.vermieterAnschrift||'')) o.push('Vermieter-Anschrift geändert');
  if((snap.empfZeile2||'')!==(live.empfZeile2||'')) o.push('Mieter-/Objektanschrift geändert');
  return o;
}
function mhEntfernenBestaetigt(datumVerschickt, snap, live){
  const diff=mhDiff(snap, live);
  const txt='Das Anschreiben wurde am '+(datumVerschickt?fmtDatum(datumVerschickt):'—')+' als verschickt markiert und eingefroren.\n\n'+
    (diff.length?('Seither geändert:\n- '+diff.join('\n- ')+'\n\n'):'')+
    'Wenn du den Haken entfernst, wird der eingefrorene Stand verworfen; ein neu erzeugtes PDF entspricht dann nicht mehr dem versendeten Schreiben. Fortfahren?';
  return confirm(txt);
}
/* US-70: Staffel – gültige Miete automatisch aus dem Plan ableiten und als Soll setzen.
   Code-Review-Fund 2026-07-10: ohne Enddatum liefert nkStaffelPlan() eine leere Liste, wodurch
   nkStaffelMieteAm() unbemerkt für immer die reine Ausgangsmiete zurückgibt (die tatsächlich
   fällige, höhere Stufe wird nie gesetzt) – ohne Enddatum daher grundmiete NICHT überschreiben,
   statt sie still auf einen falschen Wert einzufrieren. §557a verlangt ohnehin ein Enddatum. */
function staffelSync(ei,mi){
  const m=store.mv(ei,mi);
  if(!m.stafEnde) return;
  const plan=nkStaffelPlan(m.stafBeginn, m.stafEnde, m.stafFrequenz, m.stafAusgangsmiete, m.stafBetrag);
  store.setMvNum(ei,mi,'grundmiete', nkStaffelMieteAm(plan, m.stafAusgangsmiete, heute()));
}
/* Staffel-Parameter ändern – schützt eingefrorene Ankündigungen, deren Stichtag durch die
   Änderung aus dem Plan fiele: Rückfrage mit 3 Ausgängen (Verwerfen / Löschen / Behalten). */
async function staffelParamAendern(ei,mi,field,val,isNum,render){
  const m=store.mv(ei,mi);
  const neuVal = isNum ? nkParseBetrag(val) : val;
  const altSet = new Set(nkStaffelPlan(m.stafBeginn,m.stafEnde,m.stafFrequenz,m.stafAusgangsmiete,m.stafBetrag).map(s=>s.datum));
  const probe = Object.assign({}, m, {[field]: isNum?+neuVal:neuVal});
  const neuSet = new Set(nkStaffelPlan(probe.stafBeginn,probe.stafEnde,probe.stafFrequenz,probe.stafAusgangsmiete,probe.stafBetrag).map(s=>s.datum));
  const ank = m.ankuendigungen||{};
  const verwaist = Object.keys(ank).filter(d=> ank[d]&&ank[d].snapshot && altSet.has(d) && !neuSet.has(d));
  if(verwaist.length){
    const n=verwaist.length, eine=n===1;
    const wahl=await frageAuswahl('Versendete Ankündigung'+(eine?'':'en')+' betroffen', (eine?'Eine versendete Ankündigung passt':n+' versendete Ankündigungen passen')+' nach dieser Änderung nicht mehr zum Staffelplan ('+verwaist.map(fmtDatum).join(', ')+').\n\nBehalten heißt: Sie bleib'+(eine?'t':'en')+' als Beleg gelistet.',
      [{wert:'behalten',text:'Ändern und Ankündigung'+(eine?'':'en')+' behalten',haupt:true},{wert:'loeschen',text:'Ändern und Ankündigung'+(eine?'':'en')+' löschen'},{wert:'verwerfen',text:'Nichts ändern'}], 'verwerfen');
    if(wahl==='verwerfen'){ renderEinheiten(); return; } /* Feld zurücksetzen */
    if(wahl==='loeschen'){ const map=Object.assign({},m.ankuendigungen||{}); verwaist.forEach(d=>delete map[d]); store.setMvFeld(ei,mi,'ankuendigungen',map); }
    render=true; /* das Feld hat den Fokus an die Rückfrage abgegeben */
  }
  if(isNum) store.setMvNum(ei,mi,field,+neuVal); else store.setMvFeld(ei,mi,field,neuVal);
  staffelSync(ei,mi);
  if(render) renderEinheiten(); /* Datumsfelder zeichnen erst via onblur neu (sonst kein Tippen der Jahreszahl) */
}
function updStaf(ei,mi,field,val){ staffelParamAendern(ei,mi,field,val,true,true); }
function updStafDatum(ei,mi,field,val){ staffelParamAendern(ei,mi,field,val,false,false); }
function staffelOrphanPdf(ei,mi,datum){
  if(typeof ensurePdfLib==='function' && !ensurePdfLib()) return;
  const m=store.mv(ei,mi); const snap=nkAnkSnapshot(m.ankuendigungen||{}, datum);
  if(snap) buildMieterhoehungPdf(snap).save('Mieterhoehung-'+pdfSafeName(m.mieter)+'.pdf');
}
function staffelOrphanLoeschen(ei,mi,datum){
  if(!confirm('Diesen versendeten Ankündigungs-Beleg wirklich löschen?')) return;
  store.setAnk(ei,mi,datum,null); renderEinheiten();
}
function staffelPlanRow(m,datum){
  const plan=nkStaffelPlan(m.stafBeginn, m.stafEnde, m.stafFrequenz, m.stafAusgangsmiete, m.stafBetrag);
  return plan.find(s=>s.datum===datum)||{datum, alteMiete:0, neueMiete:0};
}
function staffelAnkuendigung(ei,mi,datum,checked){
  const m=store.mv(ei,mi); const ankM=m.ankuendigungen||{};
  const r=staffelPlanRow(m,datum);
  const live=mhDatenStaffel(ei,mi,datum,r.alteMiete,r.neueMiete,(r.neueMiete-r.alteMiete));
  if(checked){
    store.setAnk(ei,mi,datum,{verschicktAm:heute(), snapshot:live, typ:'Staffel'});
  } else {
    const snap=nkAnkSnapshot(ankM,datum);
    if(snap && !mhEntfernenBestaetigt(nkAnkVerschicktAm(ankM,datum), snap, live)){ renderEinheiten(); return; }
    store.setAnk(ei,mi,datum,null);
  }
  renderEinheiten();
}
/* US-69: Mieterhöhungs-Anschreiben als PDF (eingefrorener Schnappschuss, sonst Live-Daten). */
async function indexAnschreibenPdf(ei,mi){
  if(typeof ensurePdfLib==='function' && !ensurePdfLib()) return;
  const m=store.mv(ei,mi);
  if(!(+m.idxProzent||0)){ alert('Bitte zuerst die Veränderung in % eintragen.'); return; }
  if(!(await indexBeginnKlaeren(ei,mi,heute(),false))) return;
  buildMieterhoehungPdf(mhDatenIndex(ei,mi,null)).save('Mieterhoehung-'+pdfSafeName(m.mieter)+'.pdf');
  store.setMvFeld(ei,mi,'idxSchreibenAm',heute()); renderEinheiten();
}
function indexAnschreibenPdfRow(ei,mi,idx){
  if(typeof ensurePdfLib==='function' && !ensurePdfLib()) return;
  const m=store.mv(ei,mi); const a=(m.idxAnpassungen||[])[idx]; if(!a) return;
  const snap=nkAnkSnapshot(m.ankuendigungen||{}, a.datum);
  buildMieterhoehungPdf(snap || mhDatenIndex(ei,mi,idx)).save('Mieterhoehung-'+pdfSafeName(m.mieter)+'.pdf');
}
function staffelAnschreibenPdf(ei,mi,datum,alteMiete,neueMiete,betrag){
  if(typeof ensurePdfLib==='function' && !ensurePdfLib()) return;
  const m=store.mv(ei,mi); const snap=nkAnkSnapshot(m.ankuendigungen||{}, datum);
  const daten=snap || mhDatenStaffel(ei,mi,datum,alteMiete,neueMiete,betrag);
  buildMieterhoehungPdf(daten).save('Mieterhoehung-'+pdfSafeName(m.mieter)+'.pdf');
}
/* US-199: Mietentwicklung als feste Liste. Zeilen wandern nie, die offene Erhöhung steht immer unten. */
function mietentwicklungHtml(m,ei,mi){
  const l=nkMietentwicklung(m,state.objekt), h=heute(), ank=m.ankuendigungen||{}, letzteI=(m.idxAnpassungen||[]).length-1, letzteE=l.filter(z=>z.art==='einmalig').pop();
  const jetzt=l.filter(z=>z.datum&&z.datum<=h).pop(), knopf=(t,f)=>'<button type="button" class="linklike" onclick="'+f+'">'+t+'</button>', wert=(a,n)=>a==null?'<b>'+eur(n)+'</b>':eur(a)+' → <b>'+eur(n)+'</b>';
  const versand=(id,f)=>'<label>verschickt am <input type="date" id="'+id+'" max="'+h+'"></label> <button type="button" class="btn-ghost" onclick="'+f+'">Eintragen</button>';
  const zeile=(z)=>{ let grund=esc(z.grund||''), rechts='';
    if(z.art==='index'){ const va=nkAnkVerschicktAm(ank,z.datum); grund='Index '+(z.von?nkMonatDE(z.von).replace('-','/')+' → ':'')+nkMonatDE(z.bis).replace('-','/')+', +'+nkFmtBetrag(z.prozent)+' %';
      rechts=(va?'<span class="st-ok">✓ verschickt '+fmtDatum(va)+'</span> ':versand('mh_versand_'+m.id+'_'+z.idx,'indexVersandNachtragen('+ei+','+mi+','+z.idx+')')+' ')+knopf('Schreiben (PDF)','indexAnschreibenPdfRow('+ei+','+mi+','+z.idx+')')+(z.idx===letzteI?' '+knopf('Rückgängig','indexRueckgaengig('+ei+','+mi+')'):''); }
    if(z.art==='staffel'){ const a=nkIstAngekuendigt(ank,z.datum), va=nkAnkVerschicktAm(ank,z.datum); grund='Staffel +'+eur(z.neu-z.alt);
      rechts='<label class="staffel-ank"><input type="checkbox" '+(a?'checked':'')+' onchange="staffelAnkuendigung('+ei+','+mi+',\''+jsArg(z.datum)+'\',this.checked)"> Schreiben verschickt'+(va?' '+fmtDatum(va):'')+'</label> '+knopf('Schreiben (PDF)','staffelAnschreibenPdf('+ei+','+mi+',\''+jsArg(z.datum)+'\','+z.alt+','+z.neu+','+nkCentRund(z.neu-z.alt)+')'); }
    if(z.art==='einmalig'){ grund='Einmalige Änderung'+(z.grund?': '+esc(z.grund):''); if(z===letzteE||z.altbestand) rechts=knopf(z.altbestand?'Löschen':'Rückgängig','adhocRueckgaengig('+ei+','+mi+','+z.ci+')'); }
    return '<div class="me-zeile'+(z===jetzt?' jetzt':'')+'"><span>'+(z.datum?fmtDatum(z.datum):'–')+'</span><span>'+wert(z.alt,z.neu)+(z===jetzt?' <span class="pill">gilt jetzt</span>':'')+'</span><span>'+grund+'</span><span class="me-rechts">'+rechts+'</span></div>'; };
  return '<div class="chronik-titel">Alle Mieten (Kaltmiete)</div><div class="me-liste">'+l.map(zeile).join('')+(m.mhTyp==='index'?indexOffeneZeile(m,ei,mi):'')+'</div>'+(m.mhTyp==='staffel'?'<div class="hint">Staffeln gelten automatisch ab ihrem Datum. Ein Schreiben ist freiwillig.</div>':'');
}
/* US-200: Erklärung am Info-Symbol, mit den Daten dieser Erhöhung. */
function indexFristText(beginn, monat){
  const f=nkIndexFristen(beginn,monat), h=heute(), m=x=>nkMonatDE(x).replace('-','/'); if(!f) return '';
  return 'Damit die Erhöhung zum '+fmtDatum(beginn)+' greift:\n\n'+
    (f.erscheint?'1. Ab Mitte '+m(f.erscheint)+': Der Index für '+m(monat)+' ist veröffentlicht. Veränderung eintragen und Schreiben erstellen.\n':'')+
    '2. Bis spätestens '+fmtDatum(f.frist)+': Das Schreiben muss beim Mieter angekommen sein, als Brief oder E-Mail. Es zählt der Tag, an dem es ankommt, nicht der Versandtag. Schicke es deshalb einige Tage früher ab.\n'+
    '3. Ab '+fmtDatum(beginn)+': Der Mieter zahlt die neue Miete.\n\n'+
    (f.frist<h?'Diese Frist ist vorbei. Kommt das Schreiben noch in diesem Monat an, gilt die Erhöhung ab '+fmtDatum(nkIndexWirkungsdatum(beginn,h))+'.':'Kommt es erst im Monat danach an, gilt die Erhöhung ab '+fmtDatum(f.spaeter)+'.')+
    '\n\nRegel (§ 557b Abs. 3 BGB): Die neue Miete gilt ab dem übernächsten Monat nach dem Eintreffen des Schreibens.';
}
/* Die offene Erhöhung: drei Schritte, der jeweils nächste ist hervorgehoben. */
function indexOffeneZeile(m,ei,mi){
  const st=nkIndexStichtag(m), beginn=nkIndexBeginn(m), h=heute(); if(!beginn) return '';
  const d=mhDatenIndex(ei,mi,null), proz=+m.idxProzent||0, schritt=!proz?1:(m.idxSchreibenAm?3:2), faellig=nkIndexFaellig(beginn,h), bald=!faellig&&nkBaldFaellig(beginn,h,3), frist=nkMitteilungsfrist(beginn);
  const monat=(w,t,wert)=>{ const p=String(wert||'').split('-'); return '<label>'+t+' (MM / JJJJ)<span class="mh-monyear"><select class="mh-month" onchange="updIdxMonatTeil('+ei+','+mi+',\''+w+'\',\'m\',this.value)">'+Array.from({length:12},(_,i)=>{const v=String(i+1).padStart(2,'0');return '<option value="'+v+'"'+(p[1]===v?' selected':'')+'>'+v+'</option>';}).join('')+'</select>'+
    '<input class="mh-year" type="number" min="2000" max="2100" value="'+(p[0]||'')+'" onchange="updIdxMonatTeil('+ei+','+mi+',\''+w+'\',\'y\',this.value)"></span></label>'; };
  const S=(n,t,inhalt)=>'<div class="me-schritt'+(n===schritt?' dran':'')+(n>schritt&&!proz?' spaeter':'')+'"><b>'+n+'. '+t+'</b>'+inhalt+'</div>';
  return '<div class="me-offen"><div class="me-zeile"><span><b>'+fmtDatum(beginn)+'</b></span><span>'+(proz?eur(d.alteMiete)+' → <b>'+eur(d.neueMiete)+'</b>':eur(d.alteMiete)+' → …')+'</span><span>Nächste Erhöhung'+(faellig?' <span class="st-offen">'+WARN_ICON+' fällig</span>':(bald?' '+WARN_ICON+' bald fällig':''))+(beginn!==st?' <span class="muted">(statt '+fmtDatum(st)+')</span>':'')+'</span>'+
    '<span class="me-rechts muted">'+(frist?(frist>=h?'Schreiben muss bis '+fmtDatum(frist)+' beim Mieter sein':'Frist war am '+fmtDatum(frist)):'')+' <span class="info" tabindex="0" role="img" title="'+esc(indexFristText(beginn,d.monatBis))+'" aria-label="'+esc(indexFristText(beginn,d.monatBis))+'">ⓘ</span></span></div>'+
    S(1,'Veränderung eintragen','<div class="mh-input-row">'+monat('vor','Vorheriger Index',d.monatVon)+monat('folge','Folge-Index vom',d.monatBis)+'<label>Veränderung %<input class="short" type="text" inputmode="decimal" value="'+(proz?nkFmtFeld(proz):'')+'" placeholder="z. B. 2,0" onchange="updIdxNum('+ei+','+mi+',\'idxProzent\',this.value)"></label></div>'+
      (proz?'<div class="muted">'+eur(d.alteMiete)+' + '+nkFmtFeld(proz)+' % = '+eur(d.rohNeu)+', abgerundet auf volle Euro: '+eur(d.neueMiete)+'</div>':''))+
    S(2,'Schreiben erstellen','<div><button type="button" class="'+(schritt===2?'btn-primary':'btn-ghost')+'"'+(proz?'':' disabled')+' onclick="indexAnschreibenPdf('+ei+','+mi+')">Schreiben (PDF)</button>'+(m.idxSchreibenAm?' <span class="muted">erstellt am '+fmtDatum(m.idxSchreibenAm)+'</span>':'')+'</div>')+
    S(3,'Nach dem Versand das Datum eintragen','<div><label>verschickt am <input type="date" id="mh_versand_'+m.id+'" max="'+h+'" value="'+(proz?h:'')+'"'+(proz?'':' disabled')+'></label> <button type="button" class="'+(schritt===3?'btn-primary':'btn-ghost')+'"'+(proz?'':' disabled')+' onclick="indexVerschickt('+ei+','+mi+')">Eintragen</button> <span class="muted">Erst danach gilt die neue Miete.</span></div>')+'</div>';
}
function indexBlock(m,ei,mi){
  const typ=m.mhTyp||'';
  let h='<div class="index-block">'+
    '<div class="hf-raster">'+hfFeld('Art der Mieterhöhung',
      '<select onchange="updMhTyp('+ei+','+mi+',this.value)">'+
      '<option value=""'+(typ===''?' selected':'')+'>— keine —</option>'+
      '<option value="index"'+(typ==='index'?' selected':'')+'>Index (§ 557b)</option>'+
      '<option value="staffel"'+(typ==='staffel'?' selected':'')+'>Staffel (§ 557a)</option>'+
      /* Ralf-Vorgabe: Adhoc als vierter, gleichrangiger Wert derselben Combobox – Index/Staffel und
         Adhoc schließen sich gegenseitig aus, kein eigener Button daneben (siehe adhocUebernehmen). */
      '<option value="adhoc"'+(typ==='adhoc'?' selected':'')+'>Einmalige Änderung</option>'+
      '</select>','hf-2u')+'</div>';
  if(typ===''){
    /* Ralf-Vorgabe 2026-07-10: "Miete bei Einzug"/"Urspr. NK/Monat" waren zuvor immer sichtbar,
       obwohl sie nur ohne Automatik-Typ ihren einzigen Zweck erfüllen (Index/Staffel/Adhoc haben
       je ein eigenes Ausgangswert-Feld, s. u.) – jetzt EIN Ort dafür statt zwei parallelen Feldern. */
    const vg=(m.vertragGrundmiete!==undefined?m.vertragGrundmiete:(m.grundmiete||0));
    const vnk=(m.vertragNK!==undefined?m.vertragNK:(m.vmonat||0));
    h+='<div class="mv-grid">'+
        mvf('Miete bei Einzug','<input type="text" inputmode="decimal" value="'+nkFmtBetrag(vg)+' €" oninput="updVertrag('+ei+','+mi+',\'vertragGrundmiete\',this.value,1)" onblur="this.value=nkFmtBetrag(nkParseBetrag(this.value))+\' €\'">','c0 / aux1')+
        mvf('Urspr. NK/Monat','<input type="text" inputmode="decimal" value="'+nkFmtBetrag(vnk)+' €" oninput="updVertrag('+ei+','+mi+',\'vertragNK\',this.value,1)" onblur="this.value=nkFmtBetrag(nkParseBetrag(this.value))+\' €\'">','c2')+
      '</div>';
  }
  if(typ==='adhoc'){
    const basis=nkMieteAm(m,_adhocAb(m)+'-01');
    const betrag=+m.adhocBetrag||0;
    const neue=basis+betrag;
    h+='<div class="mv-grid">'+
        mvf('Datum','<input type="date" value="'+(m.adhocDatum||heute())+'" onchange="updAdhoc('+ei+','+mi+',\'adhocDatum\',this.value)">','c0 / aux1')+
      '</div>'+
      '<div class="mv-grid" style="margin-top:6px;">'+
        mvf('Alte Kaltmiete','<input type="text" class="ro" readonly tabindex="-1" value="'+eur(basis)+'">','c0 / aux1')+
        '<span class="mv-aux op">+</span>'+
        mvf('Veränderung','<input class="short" type="text" inputmode="decimal" value="'+(betrag?nkFmtBetrag(betrag)+' €':'')+'" placeholder="z. B. 14,00 €" onchange="updAdhocNum('+ei+','+mi+',\'adhocBetrag\',this.value)">','c2')+
        '<span class="mv-aux op">=</span>'+
        mvf('Neue Kaltmiete','<input type="text" class="ro" readonly tabindex="-1" value="'+eur(neue)+'">','c3')+
      '</div>'+
      '<div class="mv-grid" style="margin-top:6px;">'+
        mvf('Grund (Notiz)','<input type="text" value="'+esc(m.adhocNotiz||'')+'" oninput="updAdhoc('+ei+','+mi+',\'adhocNotiz\',this.value)" placeholder="z. B. Modernisierung Bad">','c0 / c5')+
      '</div>'+
      '<div class="mv-grid" style="margin-top:10px;"><div style="grid-column:c0 / c5;display:flex;gap:10px;">'+
        '<button class="addrow" onclick="adhocUebernehmen('+ei+','+mi+')">Übernehmen</button>'+
        '<button class="addrow" onclick="adhocAbbrechen('+ei+','+mi+')">Abbrechen</button>'+
      '</div></div>';
  }
  if(typ==='index'){
    h+='<div class="heiz-felder">'+
      hfFeld('Referenzstichtag','<input type="date" value="'+(m.idxEinzug||'')+'" onchange="store.setMvFeld('+ei+','+mi+',\'idxEinzug\',this.value)" onblur="renderEinheiten()">')+
      hfFeld('Miete an Referenzstichtag','<input type="text" inputmode="decimal" value="'+nkFmtBetrag(m.idxAusgangsmiete||0)+' €" onchange="updIdxNum('+ei+','+mi+',\'idxAusgangsmiete\',this.value)">')+
      hfFeld('Start der Indexmiete','<input type="date" title="Ab hier zählen die Anpassungsintervalle. Die erste Erhöhung ist ein Intervall später möglich." value="'+nkIndexStart(m)+'" onchange="store.setMvFeld('+ei+','+mi+',\'idxStart\',this.value)" onblur="renderEinheiten()">')+
      hfFeld('Anpassungsintervall (Jahr/e)','<input type="number" min="1" step="1" value="'+(m.idxFrequenz||1)+'" onchange="updIdxNum('+ei+','+mi+',\'idxFrequenz\',+this.value)">')+
    '</div>';
    if(!nkIndexFrequenzGueltig(m.idxFrequenz||1)) h+='<div class="leer-hint" style="color:var(--nachzahlung);">'+WARN_ICON+' Frequenz muss eine ganze Zahl ab 1 Jahr sein (§ 557b).</div>';
  }
  if(typ==='staffel'){
    const plan=nkStaffelPlan(m.stafBeginn, m.stafEnde, m.stafFrequenz, m.stafAusgangsmiete, m.stafBetrag);
    const ank=m.ankuendigungen||{};
    /* Beginn/Enddatum koppeln: Zeitraum max. 15 Jahre, sonst kein (riesiger) Plan + Hinweis. */
    const spanZuGross = (function(){ const e=nkDatum(m.stafEnde); return !!(e && nkDatum(m.stafBeginn) && e > nkDatum(nkPlusJahre(m.stafBeginn,15))); })();
    h+='<div class="heiz-felder">'+
      hfFeld('Beginn','<input type="date" value="'+(m.stafBeginn||'')+'" onchange="updStafDatum('+ei+','+mi+',\'stafBeginn\',this.value)" onblur="renderEinheiten()">')+
      hfFeld('Enddatum','<input type="date" value="'+(m.stafEnde||'')+'" onchange="updStafDatum('+ei+','+mi+',\'stafEnde\',this.value)" onblur="renderEinheiten()">')+
      hfFeld('Miete bei Beginn','<input type="text" inputmode="decimal" value="'+nkFmtBetrag(m.stafAusgangsmiete||0)+' €" onchange="updStaf('+ei+','+mi+',\'stafAusgangsmiete\',this.value)">')+
      hfFeld('Erhöhung je Staffel','<input type="text" inputmode="decimal" value="'+((+m.stafBetrag||0)?nkFmtBetrag(m.stafBetrag)+' €':'')+'" placeholder="z. B. 25,00 €" onchange="updStaf('+ei+','+mi+',\'stafBetrag\',this.value)">')+
      hfFeld('Anpassung alle … Jahre','<input type="number" min="1" step="1" value="'+(m.stafFrequenz||1)+'" onchange="updStaf('+ei+','+mi+',\'stafFrequenz\',+this.value)">')+
    '</div>';
    if(!m.stafEnde) h+='<div class="leer-hint" style="color:var(--nachzahlung);">'+WARN_ICON+' Bitte ein Enddatum der Staffelvereinbarung angeben – ohne Enddatum wird die Miete NICHT automatisch auf die fällige Stufe angehoben.</div>';
    if(!nkIndexFrequenzGueltig(m.stafFrequenz||1)) h+='<div class="leer-hint" style="color:var(--nachzahlung);">'+WARN_ICON+' Frequenz muss eine ganze Zahl ab 1 Jahr sein (§ 557a).</div>';
    if(spanZuGross){
      h+='<div class="leer-hint" style="color:var(--nachzahlung);">'+WARN_ICON+' Der Zeitraum zwischen Beginn und Enddatum darf höchstens 15 Jahre betragen. Bitte Beginn und Enddatum prüfen.</div>';
    } else if(m.stafEnde && !plan.length){
      h+='<div class="hint">Keine Stichtage im Zeitraum.</div>';
    }
    /* Behaltene versendete Ankündigungen, deren Stichtag nicht (mehr) im Plan liegt. */
    const planSet=new Set(plan.map(s=>s.datum));
    const orphans=Object.keys(ank).filter(d=> ank[d]&&ank[d].snapshot&&ank[d].typ==='Staffel' && !planSet.has(d)).sort();
    if(orphans.length){
      h+='<div class="chronik-titel">Versendete Ankündigungen außerhalb des aktuellen Plans</div>';
      h+=orphans.map(d=>{ const snap=ank[d].snapshot; return '<div class="index-hist">'+
        '<div class="ih-text">'+fmtDatum(d)+': → <b>'+eur(snap.neueMiete)+'</b> <span class="hint">(verschickt am '+fmtDatum(ank[d].verschicktAm)+')</span></div>'+
        '<div class="ih-actions"><button class="addrow" onclick="staffelOrphanPdf('+ei+','+mi+',\''+jsArg(d)+'\')">Ankündigung als PDF</button>'+
        ' <button class="row-del" title="Beleg löschen" onclick="staffelOrphanLoeschen('+ei+','+mi+',\''+jsArg(d)+'\')">×</button></div>'+
      '</div>'; }).join('');
    }
  }
  if(!(typ==='staffel' && (!m.stafEnde || nkDatum(m.stafEnde)>nkDatum(nkPlusJahre(m.stafBeginn,15))))) h+=mietentwicklungHtml(m,ei,mi);
  h+='</div>';
  return h;
}
function addChronik(ei,mi){ store.addChronik(ei,mi); const m=store.mv(ei,mi); const ci=(m.chronik||[]).length-1; if(ci>=0) store.setChronikFeld(ei,mi,ci,'datum',heute()); renderEinheiten(); } /* US-109-Schliff: neuer Eintrag mit heutigem Datum -> steht bei „neueste zuerst" oben */
function delChronik(ei,mi,ci){ if(!confirm('Diese Notiz wirklich löschen?')) return; store.removeChronik(ei,mi,ci); renderEinheiten(); }
function updChronik(ei,mi,ci,field,val){ store.setChronikFeld(ei,mi,ci,field,val); /* Datum: Neu-Zeichnen via onblur */ }
function updChronikNum(ei,mi,ci,field,val){ store.setChronikFeld(ei,mi,ci,field,+val||0); renderEinheiten(); }
function setChronikErledigt(ei,mi,ci,checked){ store.setChronikFeld(ei,mi,ci,'erledigt',checked); renderEinheiten(); }
/* Ralf-Vorgabe 2026-07-07: Umschalt-Button statt Checkbox, wie "als erledigt"/"als geplant" auf
   der Termine-Seite (toggleErledigtUi in view-termine.js). */
function toggleChronikErledigtUi(ei,mi,ci){ const c=(store.mv(ei,mi).chronik||[])[ci]; if(c) setChronikErledigt(ei,mi,ci, !c.erledigt); }
function setChronikAngekuendigt(ei,mi,ci,checked){ store.setChronikFeld(ei,mi,ci,'angekuendigt',checked); renderEinheiten(); }
/* Ralf-Vorgabe 2026-07-07: Rubrik/Intervall-Auswahl 1:1 aus der Termine-Zeile (terminArtSelect/
   terminIntervallSelect, view-termine.js) übernommen, nur das Ziel ist ein Chronik-Eintrag statt
   eines objektweiten Termins. */
function chronikArtSelect(ei,mi,ci,art){ return '<select class="termin-sel" onchange="updChronik('+ei+','+mi+','+ci+',\'art\',this.value)">'+
  Object.keys(NK_TERMIN_ARTEN).map(k=>'<option value="'+k+'"'+(k===art?' selected':'')+'>'+esc(NK_TERMIN_ARTEN[k])+'</option>').join('')+'</select>'; }
function chronikIntervallSelect(ei,mi,ci,iv){ const opts=[[0,'einmalig'],[3,'vierteljährlich'],[6,'halbjährlich'],[12,'jährlich'],[24,'alle 2 Jahre']];
  return '<select class="termin-sel" onchange="updChronikNum('+ei+','+mi+','+ci+',\'intervallMonate\',this.value)">'+opts.map(o=>'<option value="'+o[0]+'"'+((+iv||0)===o[0]?' selected':'')+'>'+o[1]+'</option>').join('')+'</select>'; }
/* US-184: Reihenfolge der Einheiten; gilt überall, weil alle Reiter und die Abrechnung state.einheiten folgen. Nach unten gezogen landet
   die Einheit hinter dem Ziel, nach oben gezogen davor. */
function einheitDragStart(ev,ei){ ui.drag={kind:'einheit',ei:ei}; dndStart(ev); }
function einheitDragOver(ev){ if(ui.drag&&ui.drag.kind==='einheit') dndOver(ev); }
function einheitDrop(ev,nach){ dndLeave(ev); const d=ui.drag; if(!d||d.kind!=='einheit') return; ev.preventDefault(); ui.drag=null; einheitVerschieben(d.ei,nach); }
function einheitVerschieben(von,nach){ if(von===nach||nach<0||nach>=state.einheiten.length) return; wx.start=0; store.moveEinheit(von,nach); renderEinheiten(); }
function einheitTaste(ev,ei){ const d={ArrowUp:-1,ArrowDown:1}[ev.key]; if(!d) return; ev.preventDefault(); einheitVerschieben(ei,ei+d); const g=document.getElementById('einh_grip_'+Math.max(0,Math.min(ei+d,state.einheiten.length-1))); if(g) g.focus(); }
/* Summen der Vertragszeilen nachziehen, ohne neu zu zeichnen: oben der Stand zu Beginn, unten der letzte im Zeitraum. */
function _mieteAnzeige(ei,mi){
  const m=store.mv(ei,mi), stufen=nkMieteStufen(m,state.objekt), ende=stufen[stufen.length-1].betrag, stell=nkStellAm(m,_bisMonat()).betrag;
  const setze=(id,w)=>{ const el=document.getElementById(id+'-'+ei+'-'+mi); if(el) el.value=nkFmtBetrag(w)+' €'; };
  setze('gesamtkalt',stufen[0].betrag+nkStellStart(m).betrag); setze('gesamtkalt2',ende+stell); setze('gesamtwarm',nkSollMonat(ende,nkVorausStand(m,state.objekt.bis),stell));
}
/* US-202: Stellplätze zu Beginn. Beim Tippen nur rechnen, beim Verlassen Anzahl und Preis aufeinander abstimmen. */
function updStell(ei,mi,feld,wert,fertig){
  const m=store.mv(ei,mi), s=nkStellStart(m); if(m.stellGesamt!=null) s.betrag=+m.stellGesamt||0; /* beim Leeren der Anzahl bleibt der Preis bis zum Verlassen stehen */
  const neu=fertig?nkStellSetzen(s,feld,wert):Object.assign({},s,{[feld]:Math.max(0,+wert||0)});
  if(neu.anzahl!==s.anzahl||neu.betrag!==s.betrag) store.setStell(ei,mi,neu);
  if(fertig){ const g=document.getElementById('stellgesamt-'+ei+'-'+mi), a=document.getElementById('stellanzahl-'+ei+'-'+mi); if(g) g.value=nkFmtBetrag(neu.betrag)+' €'; if(a) a.value=neu.anzahl; }
  _mieteAnzeige(ei,mi);
}
/* US-184: vom Mieter zur Einheit springen, um Bezeichnung oder Fläche zu ändern */
function einheitOeffnen(ei){ go(0); const el=document.getElementById('einh_name_'+ei); if(!el) return; el.focus(); el.select(); el.scrollIntoView({block:'center'}); }
/* US-186: wer dort wohnt, mit Sprung zu „Mieter & Vertrag“. In einer Abrechnung für ein anderes Jahr steht der Stichtag dabei. */
function einheitMieterLink(e,ei){
  const x=nkMieterAm(e,state.objekt,heute()), m=e.mv[x.mi];
  return '<div class="hf einh-mieter"><span>'+(x.jetzt?'Aktueller Mieter':'Mieter am '+fmtDatum(x.stichtag))+'</span><button type="button" class="linklike" id="einh_mieter_'+ei+'" onclick="mieterOeffnen('+ei+','+x.mi+')" title="'+esc(m?m.mieter||'ohne Namen':'Leerstand')+' – unter „Mieter &amp; Vertrag“ öffnen">'+esc(m?m.mieter||'ohne Namen':'Leerstand')+'</button></div>';
}
function mieterOeffnen(ei,mi){
  wx.inter=false; wx.vorlage=false; const ziel=(state.einheiten[ei].mv||[])[mi]; if(ziel) mvAufklappen(ziel.id); go(7);
  const karte=document.querySelectorAll('#mieter_vertrag_box .einheit-card')[ei]; if(!karte) return;
  const el=document.getElementById('mvname-'+ei+'-'+mi)||karte.querySelector('.einh-titel'); el.focus({preventScroll:true}); el.scrollIntoView({block:'center'});
}
function addEinheit(){ store.addEinheit(); renderEinheiten(); }
function delEinheit(ei){ store.removeEinheit(ei); renderEinheiten(); }

/* ---------- Step 2 ---------- */
function recomputeVoraus(m){
  if(nkVorausBis(m,state.objekt.bis).length){ m.voraus=nkVorausSumme(m,state.objekt); m.vjahr=m.voraus-(+m.einmal||0); return; } /* US-64 */
  m.voraus = ui.vorausModus==='monatlich'
    ? nkVorauszahlungGesamt(m.vmonat, m.vmonate, m.einmal)
    : nkVorauszahlungGesamt(m.vjahr, 1, m.einmal);
}
function updVorausMV(ei, mi, field, val){
  store.setMvNum(ei,mi,field, nkParseBetrag(val));
  const m=store.mv(ei,mi); recomputeVoraus(m);
  const stufen=nkMieteStufen(m,state.objekt), gesamtWarm=nkSollMonat(stufen[0].betrag, m.vmonat, nkStellStart(m).betrag);
  _festStufen(m).forEach(a=>{ const nk=nkMonatNK(m,a.ab), n=document.getElementById('mietnk-'+ei+'-'+mi+'-'+a.ab), s=document.getElementById('mietsumme-'+ei+'-'+mi+'-'+a.ab); if(n) n.textContent=eur(nk); if(s) s.textContent=eur(nkSollLive(m,a.ab)); }); /* US-185 */
  const c=document.getElementById('gesamt-'+ei+'-'+mi); if(c) c.textContent=eur(gesamtWarm);
  /* „Mieter & Vertrag“ mitziehen, damit beide Reiter ohne vollen Re-Render synchron bleiben. */
  _mieteAnzeige(ei,mi); const stand=nkVorausStand(m,state.objekt.bis);
  const nkAnzeige=document.getElementById('nkmonat-'+ei+'-'+mi); if(nkAnzeige&&nkAnzeige!==document.activeElement) nkAnzeige.value=nkFmtBetrag(stand)+' €';
  const nkStart=document.getElementById('nkstart-'+ei+'-'+mi); if(nkStart&&nkStart!==document.activeElement) nkStart.value=nkFmtBetrag(m.vmonat)+' €'; /* US-201 */
  const sum=document.getElementById('vorsumme-'+ei+'-'+mi); if(sum) sum.textContent=eur(m.voraus); /* US-64 */
}
/* US-187: Nebenkosten unter „Mieter & Vertrag“ eintragen. Gemeint ist der angezeigte, zuletzt gültige Betrag: ohne Änderung im Jahr
   der Monatsbetrag, sonst die letzte Änderung (erst beim Verlassen des Feldes, weil dabei bezahlte Monate nachziehen). */
function updNkVertrag(ei,mi,val,fertig){
  const m=store.mv(ei,mi), l=nkVorausBis(m,state.objekt.bis), betrag=nkParseBetrag(val);
  if(!l.length){ if(!fertig||betrag!==(+m.vmonat||0)) updVorausMV(ei,mi,'vmonat',val); }
  else if(fertig) { const ab=l[l.length-1].ab; store.setVorausAb(ei,mi,nkVorausListe(m).map(a=>a.ab===ab?Object.assign({},a,{betrag}):a)); const z=document.getElementById('nkab-'+ei+'-'+mi+'-'+ab); if(z) z.value=nkFmtBetrag(betrag)+' €'; }
  if(!fertig) return;
  _mieteAnzeige(ei,mi); const nk=document.getElementById('nkmonat-'+ei+'-'+mi); if(nk) nk.value=nkFmtBetrag(nkVorausStand(m,state.objekt.bis))+' €';
}
function _nkStandAb(m){ const l=nkVorausBis(m,state.objekt.bis); return l.length?l[l.length-1].ab:_vorausMonate(m)[0]; }
/* ---------- US-64: Vorauszahlung ändert sich ab einem Monat ---------- */
function _vorausMonate(m){ return nkAktiveMonate(m.von, nkMvEnde(m,state.objekt.bis), state.objekt.von, state.objekt.bis); }
function _bisMonat(){ return String(state.objekt.bis||'').slice(0,7); }
/* US-201: Monate, ab denen sich ein Betrag ändern kann. Ohne Folgejahr auch nach dem Abrechnungszeitraum (bis in zwölf Monaten), weil
   „Zahlungen (Ist)“ bis heute weiterläuft. Gibt es das Folgejahr, gehört die Änderung dorthin. */
function _aenderMonate(m){
  const o=state.objekt; let ende=o.bis||''; if(ende&&!_folgejahrDa()) ende=[ende,nkPlusMonate(aktuellerMonatKey()+'-01',12)].sort().pop();
  if(!m.laeuft&&m.bis&&m.bis<ende) ende=m.bis;
  return nkAktiveMonate(m.von,ende,o.von,ende);
}
function _abMonat(m,l){ /* Vorschlag für die nächste Änderung: der laufende Monat, sonst der erste freie nach der letzten */
  const frei=_aenderMonate(m).slice(1).filter(k=>!l.some(a=>a.ab===k)), letzter=l.length?l[l.length-1].ab:'', jetzt=aktuellerMonatKey();
  return frei.find(k=>k===jetzt&&k>letzter)||frei.find(k=>k>letzter)||frei[0]||'';
}
function _abWahl(m,l,ab,name,aufruf){ const wahl=_aenderMonate(m).slice(1).filter(k=>k===ab||!l.some(x=>x.ab===k)); if(!wahl.includes(ab)) wahl.unshift(ab);
  return '<span class="ab-wahl">ab <select aria-label="'+name+' gilt ab" onchange="'+aufruf+'">'+wahl.map(k=>'<option value="'+k+'"'+(k===ab?' selected':'')+'>'+monatLabel(k)+'</option>').join('')+'</select></span>'; }
/* Werte aus früheren Abrechnungen desselben Objekts, nur zur Ansicht: [{ab, w, jahr}] */
function _frueher(e,m,wert){
  const von=state.objekt.von, n=objName(snapshot(),aktivIdx); if(!von) return [];
  return objekte.filter((d,i)=>i!==aktivIdx&&d&&d.objekt&&d.objekt.von<von&&objName(d,i)===n).sort((a,b)=>a.objekt.von.localeCompare(b.objekt.von))
    .flatMap(d=>{ const x=nkMvInJahr(d,e.name,m.mieter); return x?nkVerlauf(x,d.objekt,wert).map(s=>Object.assign(s,{jahr:nkObjektJahr(d)})):[]; });
}
function _verlaufZeile(ab,wert,info,weg){ return '<div class="me-zeile verlauf"><span>'+ab+'</span><span>'+wert+'</span><span class="muted">'+(info||'')+'</span><span class="me-rechts">'+(weg||'')+'</span></div>'; }
function _verlaufListe(titel,zeilen,knopf){ return (zeilen.length?'<div class="chronik-titel">'+titel+'</div><div class="me-liste">'+zeilen.join('')+'</div>':'')+knopf; }
function _nachZeitraum(ab){ return ab>_bisMonat()?(_folgejahrDa()?'zählt in der Abrechnung des Folgejahrs':'nach dem Abrechnungszeitraum'):''; }
/* US-201: Nebenkosten-Vorauszahlung über die Jahre. Ohne Änderung genügt das Feld darüber. */
function nkVerlaufHtml(e,m,ei,mi){
  const l=nkVorausListe(m), arg=ei+','+mi, alt=_frueher(e,m,nkMonatNK), erster=_vorausMonate(m)[0], folge=_folgejahrDa(), z=[];
  if(erster&&(l.length||alt.length)){
    alt.forEach(a=>z.push(_verlaufZeile('ab '+monatLabel(a.ab),'<b>'+eur(a.w)+'</b>','aus der Abrechnung '+a.jahr)));
    z.push(_verlaufZeile('ab '+monatLabel(erster),'<input type="text" inputmode="decimal" id="nkstart-'+ei+'-'+mi+'" aria-label="Nebenkosten ab '+monatLabel(erster)+'" value="'+nkFmtBetrag(m.vmonat)+' €" oninput="updVorausMV('+arg+',\'vmonat\',this.value)" onblur="this.value=nkFmtBetrag(nkParseBetrag(this.value))+\' €\'">'));
    l.forEach(a=>z.push(folge&&a.ab>_bisMonat()?_verlaufZeile('ab '+monatLabel(a.ab),'<b>'+eur(a.betrag)+'</b>',_nachZeitraum(a.ab))
      :_verlaufZeile(_abWahl(m,l,a.ab,'Nebenkosten','vorausAbSetzen('+arg+',\''+a.ab+'\',{ab:this.value})'),'<input type="text" inputmode="decimal" id="nkab-'+ei+'-'+mi+'-'+a.ab+'" aria-label="Nebenkosten ab '+monatLabel(a.ab)+'" value="'+nkFmtBetrag(a.betrag)+' €" onchange="vorausAbSetzen('+arg+',\''+a.ab+'\',{betrag:nkParseBetrag(this.value)})">',_nachZeitraum(a.ab),
        '<button type="button" class="row-del" title="Änderung löschen" aria-label="Änderung der Nebenkosten ab '+monatLabel(a.ab)+' löschen" onclick="vorausAbWeg('+arg+',\''+a.ab+'\')">×</button>')));
  }
  return _verlaufListe('Nebenkosten-Vorauszahlung',z,_abMonat(m,l)?'<button type="button" class="linklike miete-ab-neu nk-ab-neu" onclick="vorausAbNeu('+arg+')">Nebenkosten ändern sich ab …</button>':'');
}
/* US-202: Stellplätze über die Jahre, gleicher Aufbau. Frühere Jahre nur, wenn sich etwas geändert hat. */
function stellVerlaufHtml(e,m,ei,mi){
  const l=nkStellListe(m), arg=ei+','+mi, st0=nkStellStart(m), erster=_vorausMonate(m)[0], folge=_folgejahrDa(), z=[], txt=s=>'<b>'+eur(s.betrag)+'</b>'+(s.anzahl?' für '+s.anzahl+(s.anzahl===1?' Stellplatz':' Stellplätze'):'');
  const gleich=(a,b)=>a.anzahl===b.anzahl&&a.betrag===b.betrag, alt=_frueher(e,m,nkStellAm).filter((a,i,f)=>!i||!gleich(a.w,f[i-1].w));
  if(erster&&(l.length||alt.length>1||(alt.length&&!gleich(alt[0].w,st0)))){
    alt.forEach(a=>z.push(_verlaufZeile('ab '+monatLabel(a.ab),txt(a.w),'aus der Abrechnung '+a.jahr)));
    z.push(_verlaufZeile('ab '+monatLabel(erster),'<span id="stellstart-'+ei+'-'+mi+'">'+txt(st0)+'</span>'));
    l.forEach(a=>{ const vor='stellAbSetzen('+arg+',\''+a.ab+'\',', id=ei+'-'+mi+'-'+a.ab; z.push(folge&&a.ab>_bisMonat()?_verlaufZeile('ab '+monatLabel(a.ab),txt(a),_nachZeitraum(a.ab))
      :_verlaufZeile(_abWahl(m,l,a.ab,'Stellplätze',vor+'\'ab\',this.value)'),'<input type="text" inputmode="decimal" id="stellab-'+id+'" aria-label="Stellplätze gesamt ab '+monatLabel(a.ab)+'" value="'+nkFmtBetrag(a.betrag)+' €" onchange="stellAbSetzen('+arg+',\''+a.ab+'\',\'betrag\',nkParseBetrag(this.value))"> für <input type="number" class="anzahl" min="0" step="1" id="stellabanzahl-'+id+'" aria-label="Anzahl Stellplätze ab '+monatLabel(a.ab)+'" value="'+(+a.anzahl||0)+'" onchange="stellAbSetzen('+arg+',\''+a.ab+'\',\'anzahl\',+this.value)">',_nachZeitraum(a.ab),
        '<button type="button" class="row-del" title="Änderung löschen" aria-label="Änderung der Stellplätze ab '+monatLabel(a.ab)+' löschen" onclick="stellAbWeg('+arg+',\''+a.ab+'\')">×</button>')); });
  }
  return _verlaufListe('Stellplätze',z,_abMonat(m,l)?'<button type="button" class="linklike miete-ab-neu stell-ab-neu" onclick="stellAbNeu('+arg+')">Stellplätze ändern sich ab …</button>':'');
}
function _fokus(...ids){ const f=ids.map(i=>document.getElementById(i)).find(x=>x&&x.offsetParent); if(f){ f.focus(); f.select(); } }
function stellAbNeu(ei,mi){ const m=store.mv(ei,mi), l=nkStellListe(m), ab=_abMonat(m,l); if(!ab) return; store.setStellAb(ei,mi,l.concat(Object.assign({ab},nkStellAm(m,ab)))); renderEinheiten(); _fokus('stellab-'+ei+'-'+mi+'-'+ab); }
function stellAbSetzen(ei,mi,ab,feld,wert){ store.setStellAb(ei,mi,nkStellListe(store.mv(ei,mi)).map(a=>a.ab!==ab?a:feld==='ab'?Object.assign({},a,{ab:wert}):Object.assign({ab},nkStellSetzen({anzahl:+a.anzahl||0,betrag:+a.betrag||0},feld,wert)))); renderEinheiten(); }
function stellAbWeg(ei,mi,ab){ store.setStellAb(ei,mi,nkStellListe(store.mv(ei,mi)).filter(a=>a.ab!==ab)); renderEinheiten(); }
/* Monate im Zeitraum, in denen sich nur Miete oder Stellplätze ändern; unter „Vorauszahlung (Soll)“ nur zur Ansicht */
function _festStufen(m){ const l=nkVorausListe(m), bis=_bisMonat(); return [...new Set(nkMieteStufen(m,state.objekt).slice(1).concat(nkStellListe(m).filter(a=>a.ab<=bis)).map(a=>a.ab))].filter(k=>!l.some(a=>a.ab===k)).map(ab=>({ab,fest:true})); }
function vorausAbNeu(ei,mi){
  const m=store.mv(ei,mi), l=nkVorausListe(m), ab=_abMonat(m,l); if(!ab) return;
  store.setVorausAb(ei,mi,l.concat({ab, betrag:nkVorausAm(m,ab)})); renderVoraus(); renderEinheiten(); _fokus('vorab-'+ei+'-'+mi+'-'+ab,'nkab-'+ei+'-'+mi+'-'+ab);
}
function vorausAbSetzen(ei,mi,ab,neu){ store.setVorausAb(ei,mi,nkVorausListe(store.mv(ei,mi)).map(a=>a.ab===ab?Object.assign({},a,neu):a)); renderVoraus(); renderEinheiten(); }
function vorausAbWeg(ei,mi,ab){ store.setVorausAb(ei,mi,nkVorausListe(store.mv(ei,mi)).filter(a=>a.ab!==ab)); renderVoraus(); renderEinheiten(); }
/* Je Änderung eine eigene Gleichungszeile, darunter die Summe des Jahres. */
function vorausAbZeilen(m,ei,mi){
  const l=nkVorausListe(m), op=z=>'<td class="op-col">'+z+'</td>', arg=ei+','+mi;
  const stellZelle=k=>_stellZelle(nkStellAm(m,k)), zeilen=l.concat(_festStufen(m)).sort((a,b)=>a.ab.localeCompare(b.ab)).map(a=>{ const miete=nkMieteAm(m,a.ab+'-01'), nk=nkMonatNK(m,a.ab), id='-'+ei+'-'+mi+'-'+a.ab;
    if(a.fest) return '<tr class="voraus-ab miete-fest" title="geändert unter „Mieter &amp; Vertrag“"><td colspan="2">ab '+monatLabel(a.ab)+'</td><td class="num">'+eur(miete)+'</td>'+op('+')+stellZelle(a.ab)+op('+')+
      '<td class="num" id="mietnk'+id+'">'+eur(nk)+'</td>'+op('=')+'<td class="num" id="mietsumme'+id+'">'+eur(nkSollLive(m,a.ab))+'</td><td></td></tr>';
    return '<tr class="voraus-ab"><td colspan="2">'+_abWahl(m,l,a.ab,'Änderung','vorausAbSetzen('+arg+',\''+a.ab+'\',{ab:this.value})')+'</td>'+
      '<td class="num">'+eur(miete)+'</td>'+op('+')+stellZelle(a.ab)+op('+')+
      '<td class="num"><input id="vorab-'+ei+'-'+mi+'-'+a.ab+'" class="short" type="text" inputmode="decimal" aria-label="Nebenkosten ab '+monatLabel(a.ab)+'" value="'+nkFmtBetrag(a.betrag)+' €" onchange="vorausAbSetzen('+arg+',\''+a.ab+'\',{betrag:nkParseBetrag(this.value)})"></td>'+op('=')+
      '<td class="num">'+eur(nkSollLive(m,a.ab))+'</td><td><button type="button" class="row-del" title="Änderung löschen" onclick="vorausAbWeg('+arg+',\''+a.ab+'\')">×</button></td></tr>'; }).join('');
  const knopf=_abMonat(m,l)?'<button type="button" class="linklike" onclick="vorausAbNeu('+arg+')">'+(l.length?'Weitere Änderung …':'Betrag ändert sich ab …')+'</button>':'';
  const einmal=+m.einmal||0; /* US-190 */
  return zeilen+'<tr class="voraus-fuss"><td colspan="10">'+(nkVorausBis(m,state.objekt.bis).length||einmal?'<span>Nebenkosten-Vorauszahlung im Abrechnungszeitraum: <b id="vorsumme-'+ei+'-'+mi+'">'+eur(m.voraus)+'</b>'+(einmal?', davon Einmalzahlungen '+eur(einmal):'')+'</span>':'')+knopf+' <button type="button" class="linklike" onclick="go(6)" title="Einmalzahlungen stehen unter „Zahlungen (Ist)“">'+(einmal?'Einmalzahlungen ansehen':'Einmalzahlung erfassen …')+'</button>'+'</td></tr>';
}
function _stellZelle(s){ return '<td class="num">'+eur(s.betrag)+(s.anzahl>1?' <span class="muted">('+s.anzahl+')</span>':'')+'</td>'; } /* US-202 */
function renderVoraus(){
  const head=document.getElementById('voraus_head');
  const tb=document.querySelector('#tbl_voraus tbody'); tb.innerHTML='';
  // Aufgeräumt: monatliches Soll als Gleichung. Grundmiete/Stellplätze stammen aus dem Vertrag (read-only);
  // nur die Nebenkosten (NK-Vorauszahlung) werden hier erfasst. Gesamt = monatliche Warmmiete.
  // Operatoren als eigene Spalten: jede Zeile liest sich als Gleichung
  // Grundmiete + Stellplätze + Nebenkosten = Gesamt.
  head.innerHTML =
    '<tr>'+
      '<th>Mieter</th><th>Einheit</th>'+
      '<th class="num">Grundmiete</th><th class="op-col">+</th>'+
      '<th class="num">Stellplätze</th><th class="op-col">+</th>'+
      '<th class="num">Nebenkosten</th><th class="op-col">=</th>'+
      '<th class="num">Gesamt</th><th>Notiz</th>'+
    '</tr>';
  const vjSnap = ui.zeigeVorjahr ? nkFindVorjahr(objekte, aktivIdx) : null; /* US-59 */
  const vjOn = ui.zeigeVorjahr && !!vjSnap;
  /* US-166: bestehende Abweichungen nicht still ändern, sondern melden */
  const abw=vjOn?[]:nkVorausAbweichungen(state.einheiten,state.objekt), hin=document.getElementById('voraus_hinweis');
  if(hin) hin.innerHTML=abw.map(a=>'<div class="warn-box">Die Vorauszahlung von <b>'+esc(a.mieter)+'</b> ('+esc(a.einheit)+') rechnet mit '+a.ist+' Monaten, das Mietverhältnis hat im Abrechnungszeitraum aber '+a.soll+'. <button type="button" class="linklike" onclick="vorausMonateKorrigieren('+a.ei+','+a.mi+')">Auf '+a.soll+' Monat'+(a.soll===1?'':'e')+' korrigieren</button></div>').join('');
  abrechnungMV().forEach(({e,m,ei,mi})=>{
    recomputeVoraus(m);
    const mietStufen=nkMieteStufen(m,state.objekt), gesamtMonat=nkSollMonat(mietStufen[0].betrag, m.vmonat, nkStellStart(m).betrag);
    /* US-59: im Vorjahr-Modus die NK-Vorauszahlung (vmonat) read-only aus dem Vorjahr zeigen. */
    const vjV = vjSnap ? nkVorjahrVmonat(vjSnap, e.name, m.mieter) : null;
    const vmonatInp = vjOn
      ? vjFeld(vjV!=null ? nkFmtBetrag(vjV)+' €' : null)
      : '<input class="short" type="text" inputmode="decimal" value="'+nkFmtBetrag(m.vmonat)+' €" oninput="updVorausMV('+ei+','+mi+',\'vmonat\',this.value)" onblur="this.value=nkFmtBetrag(nkParseBetrag(this.value))+\' €\'">';
    const tr=document.createElement('tr');
    tr.innerHTML=
      '<td>'+esc(m.mieter)+(!vjOn&&(nkVorausListe(m).length||_festStufen(m).length)&&_vorausMonate(m).length?'<div class="hint">ab '+monatLabel(_vorausMonate(m)[0])+'</div>':'')+'</td>'+
      '<td><span class="pill">'+esc(e.name)+'</span></td>'+
      '<td class="num">'+eur(mietStufen[0].betrag)+'</td>'+
      '<td class="op-col">+</td>'+
      _stellZelle(nkStellStart(m))+
      '<td class="op-col">+</td>'+
      '<td class="num">'+vmonatInp+'</td>'+
      '<td class="op-col">=</td>'+
      '<td class="num" id="gesamt-'+ei+'-'+mi+'">'+eur(gesamtMonat)+'</td>'+
      '<td><textarea class="notiz-cell" rows="1" oninput="store.setMvFeld('+ei+','+mi+',\'notiz\',this.value)" placeholder="Notiz">'+esc(m.notiz)+'</textarea></td>';
    tb.appendChild(tr);
    if(!vjOn) tb.insertAdjacentHTML('beforeend', vorausAbZeilen(m,ei,mi)); /* US-64 */
  });
  setVjTitel('vjt_voraus'); /* US-59 */
}

/* ---------- Step 3 ---------- */
/* US-103: Warnung, wenn Direktkosten/Kleinreparaturen je Einheit die zulässigen Grenzen
   überschreiten (Einzelgrenze ~100 €, Jahresdeckel ~8 % der Jahreskaltmiete). */
function renderKleinrepWarn(){
  const box=document.getElementById('kleinrep_warn'); if(!box) return;
  const w=nkKleinrepWarnungen(state.einheiten, state.kosten, state.objekt);
  if(!w.length){ box.innerHTML=''; return; }
  const items=w.map(x=> x.art==='jahr'
    ? '<li>Einheit „'+esc(x.einheit)+'": Direktkosten '+eur(x.summe)+' überschreiten den Kleinreparatur-Jahresdeckel von '+eur(x.grenze)+' ('+x.prozent+' % der Jahreskaltmiete '+eur(x.jahresKalt)+').</li>'
    : '<li>Einheit „'+esc(x.einheit)+'": Einzelposition über '+eur(x.einzel)+' ('+x.positionen.map(esc).join(', ')+').</li>'
  ).join('');
  box.innerHTML='<div class="warn-box"><b>⚠ Kleinreparaturen/Direktkosten prüfen</b><ul>'+items+'</ul>'+
    '<span class="warn-note">Kleinreparaturen sind nur bis zu diesen Grenzen auf den Mieter abwälzbar (Kleinreparaturklausel) und <b>nicht</b> über die Betriebskosten umlagefähig. Grenzen als Orientierung – Einzelfall prüfen.</span></div>';
}
