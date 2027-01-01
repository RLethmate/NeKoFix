/* view-abrechnung.js (US-118 AC-4) – Reiter „Berechnung", „Abrechnung" und „Zahlungen (Ist)":
   computeView, Plausibilität, Rechenweg, §35a, Freischaltung, Abrechnungsdokument, Zahlungen.
   Aus view.js herausgelöst. */
/* ---------- Step 5 ---------- */
function computeView(){
  const tb=document.querySelector('#tbl_ergebnis tbody'); tb.innerHTML='';
  /* US-59: im Vorjahr-Modus dieselbe Ergebnis-Tabelle aus den Vorjahresdaten berechnen (read-only, blau). */
  const vjSnap = ui.zeigeVorjahr ? nkFindVorjahr(objekte, aktivIdx) : null;
  const tbl=document.getElementById('tbl_ergebnis'); if(tbl) tbl.classList.toggle('vj-view', !!vjSnap);
  const ein = vjSnap ? (vjSnap.einheiten||[]) : state.einheiten;
  const kos = vjSnap ? (vjSnap.kosten||[]) : state.kosten;
  const obj = vjSnap ? (vjSnap.objekt||{}) : state.objekt;
  const ab=nkObjektAbrechnung(ein, kos, obj);
  ab.einheiten.forEach(er=>{
    er.mietverhaeltnisse.forEach(mv=>{
      const a=mv.brutto, v=mv.vorauszahlung, s=mv.saldo;
      const ustHint = mv.gewerblich ? ' <span class="pill" title="enthaltene Umsatzsteuer (je Kostenart 0/7/19 %)">inkl. USt '+eur(mv.ust)+'</span>' : '';
      const tr=document.createElement('tr');
      tr.innerHTML='<td>'+esc(mv.mieter)+' <span class="pill">'+esc(er.name)+'</span>'+ustHint+'</td>'+
        '<td class="num">'+eur(a)+'</td>'+
        '<td class="op-col">−</td>'+
        '<td class="num">'+eur(v)+'</td>'+
        '<td class="op-col">=</td>'+
        '<td class="num '+(s>0?'neg':'pos')+'">'+(s>0?'Nachzahlung ':'Guthaben ')+eur(Math.abs(s))+'</td>'+
        '<td class="num" title="Empfehlung: Anteil ÷ 12 Monate – statt der aktuellen NK-Vorauszahlung/Monat">'+eur(nkVorschlagVorauszahlung(a))+' statt '+eur(mv.nkMonat)+'</td>';
      tb.appendChild(tr);
    });
    if(er.leerstandZeitanteil>NK_LEERSTAND_EPS){
      const tr=document.createElement('tr');
      tr.innerHTML='<td class="muted">Leerstand (Vermieter) <span class="pill">'+esc(er.name)+'</span></td>'+
        '<td class="num">'+eur(er.leerstandBetrag)+'</td>'+
        '<td class="op-col">−</td>'+
        '<td class="num">–</td>'+
        '<td class="op-col">=</td>'+
        '<td class="num neg">trägt Vermieter</td>'+
        '<td class="num">–</td>';
      tb.appendChild(tr);
    }
  });
  const st=document.getElementById('sum_total'), sv=document.getElementById('sum_voraus');
  st.textContent=eur(ab.summeAnteil); sv.textContent=eur(ab.summeVoraus);
  st.classList.toggle('vj-betrag', !!vjSnap); sv.classList.toggle('vj-betrag', !!vjSnap);
  const saldo=ab.summeSaldo;
  const el=document.getElementById('sum_saldo');
  el.textContent=(saldo>=0?'+ ':'– ')+eur(Math.abs(saldo));
  el.className='val '+(vjSnap ? 'vj-betrag' : (saldo>0?'neg':'pos'));
  // US-07/AC9: kurz erläutern, welcher CO2-Fall greift (gilt fürs aktuelle Jahr).
  const ci=document.getElementById('co2_info');
  if(ci){ const t=co2GebaeudeText(); if(t && !vjSnap){ ci.textContent='CO2-Kostenaufteilung (CO2KostAufG): '+t; ci.hidden=false; } else { ci.hidden=true; ci.textContent=''; } }
  renderEurProQm(ein, kos); /* US-106: Nebenkosten je m² (Marktvergleich) */
  if(vjSnap){ const pb=document.getElementById('plausi_box'); if(pb) pb.innerHTML='<div class="plausi-item">Vorjahr-Ansicht – die Prüfung gilt für das aktuelle Jahr (Alt+v zum Zurückschalten).</div>'; }
  else renderPlausi();
  setVjTitel('vjt_berech'); /* US-59 */
}
/* US-106: Nebenkosten je m² (Marktvergleich) – ungedockter Klappbereich im Berechnung-Reiter. */
function renderEurProQm(ein, kos){
  const box=document.getElementById('eurqm_inhalt'); if(!box) return;
  const flaeche=nkTotals(ein||state.einheiten).flaeche;
  if(!(flaeche>0)){ box.innerHTML='<div class="hint">Für die €/m²-Kennzahl bitte Wohnflächen erfassen.</div>'; return; }
  const r=nkEurProQm(kos||state.kosten, flaeche);
  const eq=n=>nkFmtBetrag(n)+' €';
  const rows=r.zeilen.filter(z=>Math.round(z.betrag*100)!==0).map(z=>
    '<tr><td>'+esc(z.bez)+'</td><td class="num">'+eq(z.jahr)+'</td><td class="num">'+eq(z.monat)+'</td></tr>').join('');
  box.innerHTML='<p class="hint" style="margin:6px 0;">Zum Vergleich mit typischen Markt-Nebenkosten (Betriebskostenspiegel, meist €/m²·Monat). Bezogen auf '+nkFmtBetrag(flaeche)+' m² Gesamtfläche. Reine Kennzahl – ändert die Verteilung nicht.</p>'+
    '<table class="eurqm-tab"><thead><tr><th>Kostenart</th><th class="num">€/m²·Jahr</th><th class="num">€/m²·Monat</th></tr></thead><tbody>'+rows+
    '<tr class="eurqm-total"><td>Gesamt</td><td class="num">'+eq(r.gesamt.jahr)+'</td><td class="num">'+eq(r.gesamt.monat)+'</td></tr></tbody></table>'+
    jahresverlaufHtml();
}
/* UX-Review 2026-07-15 (Kano): sichtbarer Jahresvergleich – Balkendiagramm "Nebenkosten je m² und
   Monat" über alle gespeicherten Jahrgänge desselben Objekts (nkJahresverlauf). Erst ab zwei
   Jahren sinnvoll (ein einzelner Balken wäre nur Rauschen). Schlichtes Inline-SVG ohne Bibliothek:
   aktives Jahr Petrol, frühere Jahre gedämpft (#6E97A1); jeder Balken direkt beschriftet
   (Wert oben, Jahr unten – Identität hängt damit nie an der Farbe allein), Tooltip via <title>. */
function jahresverlaufHtml(){
  /* Live-Stand des aktiven Objekts einsetzen: objekte[aktivIdx] läuft dem Tippen bis zum
     entprellten saveState() (600 ms) hinterher – die Tabelle darüber rechnet aber live. */
  const liste=objekte.slice(); if(liste[aktivIdx]) liste[aktivIdx]=snapshot();
  const verlauf=nkJahresverlauf(liste, aktivIdx);
  if(verlauf.length<2) return '';
  const max=Math.max.apply(null, verlauf.map(v=>v.eurQmMonat).concat([0.01]));
  const bw=46, gap=14, padL=8, H=150, top=22, base=H-24;
  const W=padL*2+verlauf.length*bw+(verlauf.length-1)*gap;
  let s='';
  verlauf.forEach((v,i)=>{
    const x=padL+i*(bw+gap);
    const h=Math.max(2, Math.round((base-top)*(v.eurQmMonat/max)));
    const y=base-h;
    s+='<rect x="'+x+'" y="'+y+'" width="'+bw+'" height="'+h+'" rx="3" fill="'+(v.aktiv?'#15616D':'#6E97A1')+'"><title>'+esc(v.jahr)+': '+nkFmtBetrag(v.eurQmMonat)+' €/m²·Monat ('+nkFmtBetrag(v.gesamt)+' € gesamt, '+nkFmtBetrag(v.flaeche)+' m²)</title></rect>'+
      '<text x="'+(x+bw/2)+'" y="'+(y-6)+'" text-anchor="middle" class="jv-wert">'+nkFmtBetrag(v.eurQmMonat)+'</text>'+
      '<text x="'+(x+bw/2)+'" y="'+(base+16)+'" text-anchor="middle" class="jv-jahr'+(v.aktiv?' aktiv':'')+'">'+esc(v.jahr)+'</text>';
  });
  return '<div class="jv-box"><div class="jv-titel">Ihre Nebenkosten je m² und Monat über die Jahre</div>'+
    '<svg viewBox="0 0 '+W+' '+H+'" width="'+W+'" height="'+H+'" role="img" aria-label="Jahresvergleich: Nebenkosten je m² und Monat">'+
    '<line x1="0" y1="'+base+'" x2="'+W+'" y2="'+base+'" stroke="#dbe3e6"/>'+s+'</svg>'+
    '<p class="hint" style="margin:4px 0 6px;">Werte in €/m²·Monat, je gespeichertem Abrechnungsjahr dieses Objekts. Das aktuelle Jahr ist dunkel hervorgehoben.</p></div>';
}
/* US-14: Plausibilitätsprüfung + Rechenweg */
function renderPlausi(){
  const box=document.getElementById('plausi_box'); if(!box) return;
  const r=nkPlausibilitaet(state, nkFindVorjahr(objekte, aktivIdx));
  const sym={ok:'✓',warn:'!',fehler:'✗'};
  const head = r.bereit ? '<div class="plausi-head ok">✓ Bereit zum Versand</div>' : '<div class="plausi-head warn">Bitte vor dem Versand prüfen</div>';
  box.innerHTML = head + r.punkte.map(p=>'<div class="plausi-item '+p.level+'">'+sym[p.level]+' '+esc(p.text)+'</div>').join('');
}
function nkRechenweg(){
  const t=nkTotals(state.einheiten);
  const L=[];
  L.push('# Rechenweg – '+state.objekt.addr);
  L.push('');
  L.push('Abrechnungszeitraum: '+zeitraumText()+'  ');
  L.push('Erstellt: '+new Date().toLocaleString('de-DE'));
  L.push('');
  L.push('## Verteilungsbasis');
  L.push('- Gesamtfläche: '+t.flaeche+' m²');
  L.push('- Personen gesamt: '+t.personen);
  L.push('- Wohneinheiten: '+t.einheiten);
  L.push('');
  L.push('## Rechenregeln');
  L.push('- Anteil je Position = Gesamtkosten × Verteilerschlüssel-Faktor.');
  L.push('  - nach Fläche: Faktor = m² der Einheit ÷ Gesamtfläche');
  L.push('  - nach Personen: Faktor = Personen der Einheit ÷ Personen gesamt');
  L.push('  - nach Wohneinheit: Faktor = 1 ÷ Anzahl Wohneinheiten');
  L.push('- Zeitanteil = belegte Tage ÷ Tage des Abrechnungszeitraums; Mieteranteil = Einheiten-Anteil × Zeitanteil.');
  L.push('- Leerstand (nicht belegte Tage) trägt der Vermieter.');
  L.push('- Gewerblich (USt-pflichtig): Positionen netto = Betrag ÷ (1 + Vorsteuersatz), Summe netto + '+NK_UST_SATZ+' % USt = brutto.');
  L.push('- CO2-Kostenaufteilung (CO2KostAufG): Vermieteranteil aus dem spez. Ausstoß (Summe kg CO2 fossiler Heizblöcke ÷ Gebäudefläche) nach 10-Stufen-Modell; gewerblich pauschal 50 %; Denkmal-/Milieuschutz halbiert. Der Vermieteranteil wird von den fossilen Heizkosten des Mieters abgezogen.');
  L.push('- Saldo = Anteil − geleistete Vorauszahlung.');
  const co2T=co2GebaeudeText();
  if(co2T){ L.push(''); L.push('## CO2-Kostenaufteilung (Gebäude)'); L.push('- '+co2T); }
  L.push('');
  L.push('## Kostenpositionen');
  state.kosten.forEach(k=>{ L.push('- '+k.bez+': '+eur(k.betrag)+' · '+schluesselAnzeige(k)+(nkUmlageInfo(k.bez).umlagefaehig?'':' · NICHT umlagefähig')); });
  L.push('');
  L.push('## Herleitung je Mietverhältnis');
  L.push('Alle Anteile sind so auf Cent gerundet, dass sie zusammen genau die Gesamtkosten ergeben. Abweichungen von 1 Cent beim Nachrechnen sind möglich.');
  const ab=nkObjektAbrechnung(state.einheiten, state.kosten, state.objekt);
  ab.einheiten.forEach(er=>{
    er.mietverhaeltnisse.forEach(mv=>{
      const za=mv.zeitanteil;
      L.push('### '+mv.mieter+' – '+er.name+(mv.gewerblich?' (gewerblich)':''));
      L.push('Mietzeit '+fmtDatum(mv.von)+'–'+fmtDatum(mv.bis)+', Zeitanteil '+(za*100).toFixed(1)+' %');
      const fmtE=n=>(Number(n)||0).toLocaleString('de-DE',{maximumFractionDigits:2});
      const fmtP=n=>(Number(n)||0).toLocaleString('de-DE',{minimumFractionDigits:2,maximumFractionDigits:4});
      mv.zeilen.forEach(i=>{  // US-59: Gesamtkosten ÷ Einheiten = Preis/Einh. × Ihre Einheiten (× Zeit) = Anteil
        const direkt=i.schluessel==='direkt';
        const zt=(i.zeitanteil!=null?i.zeitanteil:za);
        const zeitTxt=zt<0.999?' × Zeit '+(zt*100).toFixed(1)+' %':'';
        if(direkt){
          L.push('- '+i.bez+': '+eur(i.gesamt)+' direkt (100 %)'+zeitTxt+' = '+eur(i.anteil));
        } else {
          L.push('- '+i.bez+': '+eur(i.gesamt)+' ÷ '+fmtE(i.basis)+' '+i.einheitLabel+' = '+fmtP(i.preisJeEinheit)+' €/'+i.einheitLabel+' × '+fmtE(i.ihreEinheiten)+' '+i.einheitLabel+zeitTxt+' = '+eur(i.anteil));
        }
      });
      const hatCo2 = mv.co2 && mv.co2.aktiv;
      const bruttoVor = (mv.bruttoVorCo2!=null) ? mv.bruttoVorCo2 : mv.brutto;
      if(mv.gewerblich) L.push('- Zwischensumme netto '+eur(mv.netto)+' + '+NK_UST_SATZ+' % USt '+eur(mv.ust)+' = '+eur(bruttoVor));
      else L.push('- Summe Anteil'+(hatCo2?' (vor CO2)':'')+': '+eur(bruttoVor));
      if(hatCo2){
        L.push('- CO2-Aufteilung: '+nkCo2Erklaerung(mv.co2));
        L.push('- CO2-Kosten Ihr Anteil '+eur(mv.co2.kostenMieter)+' × Vermieteranteil '+mv.co2.vermieterProzent+' % = Abzug '+eur(mv.co2.abzug));
        L.push('- Summe Anteil nach CO2: '+eur(mv.brutto));
      }
      L.push('- Vorauszahlung '+eur(mv.vorauszahlung)+' → '+(mv.saldo>0?'Nachzahlung ':'Guthaben ')+eur(Math.abs(mv.saldo)));
      L.push('');
    });
    if(er.leerstandZeitanteil>NK_LEERSTAND_EPS){ L.push('### Leerstand '+er.name+': '+(er.leerstandZeitanteil*100).toFixed(1)+' % → '+eur(er.leerstandBetrag)+' (trägt Vermieter)'); L.push(''); }
  });
  return L.join('\n');
}
function downloadRechenweg(){
  const md=nkRechenweg();
  const blob=new Blob([md],{type:'text/markdown;charset=utf-8'});
  const a=document.createElement('a'); a.href=URL.createObjectURL(blob); a.download='Rechenweg-NeKoFix.md';
  document.body.appendChild(a); a.click(); document.body.removeChild(a); URL.revokeObjectURL(a.href);
}

/* US-62: §35a als zwei Volltabellen (Abs. 2 Dienstleistungen, Abs. 3 Handwerker). */
function p35aTabelle(p, kat, titel, elster){
  const rows=(p.posten||[]).filter(x=>x.kategorie===kat);
  if(!rows.length) return '';
  let sg=0,sa=0,sw=0,body='';
  rows.forEach(x=>{ sg+=x.gesamt; sa+=x.arbeitskosten; sw+=x.anteil;
    body+='<tr><td>'+esc(x.bez)+'</td><td>'+(SCHLUESSEL[x.schluessel]||esc(x.schluessel||''))+'</td><td class="num">'+eur(x.gesamt)+'</td><td class="num">'+eur(x.arbeitskosten)+'</td><td class="num">'+eur(x.anteil)+'</td></tr>'; });
  return '<h3 class="p35a-h">'+titel+'</h3>'+
    '<table class="p35a-tab"><thead><tr><th>Abrechnungsposten</th><th>Schlüssel</th><th class="num">Gesamtkosten</th><th class="num">dav. Arbeitskosten</th><th class="num">Ihr Anteil</th></tr></thead><tbody>'+
    body+
    '<tr class="total-row"><td>Gesamtsumme</td><td></td><td class="num">'+eur(sg)+'</td><td class="num">'+eur(sa)+'</td><td class="num">'+eur(sw)+'</td></tr>'+
    '</tbody></table>'+
    '<div class="hint">Eintrag in Elster: '+elster+'. Den Betrag „Ihr Anteil" können Sie geltend machen (20 % der Arbeitskosten, Höchstbeträge beachten).</div>';
}
function p35aBlock(p){
  if(!p || !p.aktiv) return '';
  return '<div class="pay p35a-block"><h3>Steuerlich absetzbar (§35a EStG)</h3>'+
    '<div class="hint">Nach bestem Wissen ermittelt – keine Steuerberatung. Einzelbeträge ggf. der beigefügten Rechnung entnehmen. Steuerjahr '+NK_P35A_STEUERJAHR+'.</div>'+
    p35aTabelle(p,'dienstleistung','§35a Abs. 2 · Haushaltsnahe Dienstleistungen',NK_P35A.dienstleistung.elster)+
    p35aTabelle(p,'handwerker','§35a Abs. 3 · Handwerkerleistungen',NK_P35A.handwerker.elster)+
    '</div>';
}
/* ---------- Step 5 ---------- */
/* US-40: Freischaltungs-Banner im Reiter „Fertige Abrechnung". Ohne Freischaltung ist das PDF
   eine Vorschau (Wasserzeichen, in pdf.js); ein gültiger, an Objekt+Jahr gebundener Code schaltet
   das versandfertige PDF frei. Status persistiert am Objekt (objekt.freigeschaltet). */
function renderFreischalt(){
  const box=document.getElementById('freischalt_box'); if(!box) return;
  if(state.objekt && state.objekt.freigeschaltet){
    box.className='freischalt-box frei';
    box.innerHTML='<span class="fs-text">✓ <b>Versandfertiges PDF freigeschaltet</b> – die PDFs werden ohne Wasserzeichen erzeugt.</span>';
  } else {
    box.className='freischalt-box';
    box.innerHTML='<span class="fs-text"><b>Vorschau:</b> Erstellen, Prüfen und PDF-Vorschau sind kostenlos. Das versandfertige PDF (ohne Wasserzeichen) gibt es nach Freischaltung für dieses Objekt und Abrechnungsjahr.</span>'+
      '<button class="fs-btn act-green" onclick="freischaltenEinloesen()">Versandfertiges PDF freischalten</button>';
  }
}
function freischaltenEinloesen(){
  const code=(prompt('Freischalt-Code für dieses Objekt und Abrechnungsjahr eingeben:','')||'').trim();
  if(!code) return;
  if(nkFreischaltGueltig(code, state.objekt)){
    store.setObjektFeld('freigeschaltet', true);
    renderDoc(); updateSaveStatus();
    alert('Freigeschaltet. Die PDFs werden jetzt ohne Wasserzeichen erzeugt.');
  } else {
    alert('Dieser Code ist für dieses Objekt / Abrechnungsjahr nicht gültig. Bitte prüfen.');
  }
}
/* US-192: Zeitraum im Titel, andere Abrechnungen dieses Objekts und der Abschluss */
function renderAbrJahre(){
  const vj=ui.zeigeVorjahr?nkFindVorjahr(objekte,aktivIdx):null, t=document.getElementById('abr_zeitraum'); if(t) t.textContent=objektZeitraum(vj||snapshot());
  const box=document.getElementById('abr_jahre'), l=objekte.length?objJahrListe(aktivIdx).reverse():[]; if(!box) return;
  box.innerHTML=l.length<2?'':l.map(j=>{ const d=j.idx===aktivIdx?snapshot():objekte[j.idx], o=d.objekt||{};
    return '<button type="button" class="st-jahr" aria-pressed="'+(j.idx===aktivIdx)+'" onclick="abrJahrOeffnen('+j.idx+')"><b>'+esc(nkJahrName(j.jahr,+String(o.von||'').slice(5,7)||1))+'</b><span>'+fmtDatum(o.von)+' – '+fmtDatum(o.bis)+'<br>'+abrStatusText(d)+'</span></button>'; }).join('');
}
/* Wechselt den Jahrgang wie die Auswahl in der Kopfzeile und bleibt, wenn möglich, beim selben Mieter. */
async function abrJahrOeffnen(idx){
  const x=abrechnungMV()[ui.activeMieter]; await switchObjekt(idx); if(aktivIdx!==idx) return;
  const l=abrechnungMV(), i=x?l.findIndex(y=>y.e.name===x.e.name&&y.m.mieter===x.m.mieter):-1; ui.activeMieter=i>=0?i:Math.max(0,x?l.findIndex(y=>y.e.name===x.e.name):0); renderDoc();
}
function renderAbschluss(){
  const box=document.getElementById('abschluss_box'); if(!box) return;
  box.innerHTML=istAbgeschlossen()?'<span><b>✓ '+abrStatusText()+'.</b> NeKoFix fragt nach, bevor sich an dieser Abrechnung etwas ändert. Zahlungen kannst du weiter erfassen.</span><button type="button" class="linklike" id="abr_oeffnen" onclick="abrAbschliessen(false)">Wieder in Arbeit nehmen</button>'
    :'<button type="button" class="btn-ghost" id="abr_abschliessen" onclick="abrAbschliessen(true)">Abrechnung abschließen</button><span class="hint">Zum Beispiel nach dem Versand. Danach fragt NeKoFix nach, bevor sich an dieser Abrechnung etwas ändert.</span>';
}
function renderDoc(){
  renderAbrJahre(); renderAbschluss(); renderFreischalt(); /* US-40: Freischaltungs-Status/Button (unabhängig vom gewählten Mieter) */
  const list=abrechnungMV();
  const tabs=document.getElementById('mieter_tabs'); tabs.innerHTML='';
  if(ui.activeMieter>=list.length) ui.activeMieter=0;
  list.forEach((it,idx)=>{
    const b=document.createElement('div');
    b.className='mtab'+(idx===ui.activeMieter?' active':'');
    b.textContent=it.m.mieter+' · '+it.e.name; b.onclick=()=>{ui.activeMieter=idx;renderDoc();};
    tabs.appendChild(b);
  });
  const sel=list[ui.activeMieter]; if(!sel){ document.getElementById('doc').innerHTML=''; const vb0=document.getElementById('versand_box'); if(vb0) vb0.innerHTML=''; return; }
  const docEl=document.getElementById('doc');
  /* US-59: im Vorjahr-Modus das Dokument aus den Vorjahresdaten des passenden Mieters berechnen
     (read-only). Quelle „src" zeigt dann auf das Vorjahr-Snapshot; der PDF-/Versand-Export bleibt
     unangetastet (gilt fürs aktuelle Jahr) und wird in der VJ-Ansicht ausgeblendet. */
  const vjSnap = ui.zeigeVorjahr ? nkFindVorjahr(objekte, aktivIdx) : null;
  let e=sel.e, m=sel.m, src=state, vjDoc=false;
  if(docEl) docEl.classList.toggle('vj-view', !!vjSnap);
  setVjTitel('vjt_abr');
  if(vjSnap){
    const vjM=nkVorjahrMv(vjSnap, sel.e.name, sel.mi, sel.m.mieter);
    const vjE=nkVorjahrEinheit(vjSnap, sel.e.name);
    if(vjM && vjE){ e=vjE; m=vjM; src=vjSnap; vjDoc=true; }
    else {
      if(docEl) docEl.innerHTML='<div class="vorjahr-banner"><span class="vb-text">Für „'+esc(sel.m.mieter)+' · '+esc(sel.e.name)+'" gibt es kein Vorjahres-Mietverhältnis.</span></div>';
      const vbx=document.getElementById('versand_box'); if(vbx) vbx.innerHTML='';
      return;
    }
  }
  const ab=nkMieterAbrechnung(e, m, src.kosten, src.objekt, src.einheiten);
  const gew=ab.gewerblich, za=ab.zeitanteil, anteil=ab.brutto, saldo=ab.saldo;
  const rueck=nkMietrueckstand(m, nkMvEnde(m,src.objekt.bis), src.objekt.von, src.objekt.bis); /* US-79: separater Mietrückstand */
  /* US-59: Spaltenformat (Rechenweg) + US-58 Rubrik-Gruppierung mit Zwischensummen. */
  const fmtEinh=n=>(Number(n)||0).toLocaleString('de-DE',{maximumFractionDigits:2});
  const fmtPreis=n=>(Number(n)||0).toLocaleString('de-DE',{minimumFractionDigits:2,maximumFractionDigits:4});
  /* Ralf-Vorgabe 2026-07-11: Rechenweg als sichtbare Gleichung wie bei Techem – Gesamtkosten :
     Gesamteinheiten = Preis je Einheit × Ihre Einheiten = Ihr Anteil. Erleichtert den Abgleich
     gegen eine Techem-Abrechnung (gleicher Aufbau) und macht den Rechenweg für Mieter
     nachvollziehbar. Die vier op-col-Spalten (":"/"="/"×"/"=") kommen zu den bisherigen Spalten
     hinzu, deshalb COLS/leer() um 4 erhöht. */
  const COLS=gew?11:10, leer=c=>'<td colspan="'+c+'"></td>'; /* US-99: gewerblich = zusätzliche USt-Spalte */
  let rows='';
  nkRubrikenListe(src.objekt, src.kosten).forEach(rub=>{
    /* Fund im Code-Review 2026-07-10: nkRubrik(i) statt nkRubrik(src.kosten[ix]) – nach einem
       aktiven Heizkosten-Split (nkExpandHeizSplit) passt ein Index in ab.zeilen nicht mehr zum
       Original-Array src.kosten, das Zeilen-Objekt trägt seine Rubrik jetzt direkt mit. */
    const grp=ab.zeilen.filter(i=>Math.round(i.anteil*100)!==0 && nkRubrik(i)===rub); /* US-22/US-50 */
    if(!grp.length) return;
    rows+='<tr class="rubrik-row"><td colspan="'+COLS+'">'+esc(rub)+'</td></tr>';
    grp.forEach(i=>{
      const direkt=i.schluessel==='direkt';
      const basisC=direkt?'direkt':(fmtEinh(i.basis)+' '+i.einheitLabel);
      const preisC=direkt?'—':(fmtPreis(i.preisJeEinheit)+' €');
      const ihreC=direkt?'100 %':(fmtEinh(i.ihreEinheiten)+' '+i.einheitLabel);
      const zeitC=(i.zeitanteil<0.999)?' <span class="muted">(×'+Math.round(i.zeitanteil*100)+' %)</span>':'';
      const ustC = gew ? '<td class="num ust-col">'+(+i.vorsteuer||0)+'&nbsp;%</td>' : ''; /* US-99: Satz der Kostenart (0/7/19 %) */
      const op=s=>'<td class="op-col">'+(direkt?'':s)+'</td>'; /* Direktkosten sind keine Gleichung (100 % ohne Basis/Preis) */
      rows+='<tr><td>'+esc(i.bez)+'</td><td class="num">'+eur(i.gesamt)+'</td>'+op(':')+'<td class="num">'+basisC+'</td>'+op('=')+'<td class="num">'+preisC+'</td>'+op('×')+'<td class="num">'+ihreC+'</td>'+op('=')+ustC+'<td class="num">'+eur(i.wert)+zeitC+'</td></tr>';
    });
    const sub=grp.reduce((s,i)=>s+i.wert,0);
    rows+='<tr class="rubrik-subtotal"><td>Zwischensumme '+esc(rub)+'</td>'+leer(8)+(gew?'<td class="num"></td>':'')+'<td class="num">'+eur(sub)+'</td></tr>';
  });
  const summen = nkSummenZeilen(ab).map(z=>'<tr'+(z.art==='posten'?'':' class="total-row"')+'><td>'+esc(z.text)+'</td>'+leer(COLS-2)+'<td class="num">'+(z.betrag<0?'– ':'')+eur(Math.abs(z.betrag))+'</td></tr>').join(''); /* US-174 */
  docEl.innerHTML=
    '<h2>Betriebs- und Heizkostenabrechnung</h2>'+
    '<div class="meta">'+esc(src.objekt.addr)+' · Einheit '+esc(e.name)+' · Mieter: <b>'+esc(m.mieter)+'</b>'+(gew?' (gewerblich, umsatzsteuerpflichtig)':'')+'<br>Abrechnungszeitraum: '+(vjDoc?(fmtDatum(src.objekt.von)+'–'+fmtDatum(src.objekt.bis)):zeitraumText())+' · Mietzeit: '+fmtDatum(m.von)+'–'+fmtDatum(nkMvEnde(m,src.objekt.bis))+(m.laeuft?' (läuft)':'')+' ('+Math.round(za*100)+' % des Zeitraums)</div>'+
    '<div class="headline-box">'+  /* US-62: kompakter Ergebnis-Block (Messdienst-Stil) */
      '<div class="hl-row"><span>Ihr Anteil an den Gesamtkosten</span><span>'+eur(anteil)+'</span></div>'+
      '<div class="hl-row"><span>Ihre Vorauszahlung</span><span>'+eur(nkVorausSumme(m,src.objekt))+'</span></div>'+
      '<div class="hl-row hl-result"><span>'+(saldo>0?'Ihre Nachzahlung':'Ihr Guthaben')+'</span><span>'+eur(Math.abs(saldo))+'</span></div>'+
    '</div>'+
    '<table><thead><tr><th>Kostenart</th><th class="num">Gesamtkosten</th><th class="op-col"></th><th class="num">Gesamteinheiten</th><th class="op-col"></th><th class="num">Preis/Einh.</th><th class="op-col"></th><th class="num">Ihre Einheiten</th><th class="op-col"></th>'+(gew?'<th class="num ust-col">USt.</th>':'')+'<th class="num">'+(gew?'Ihr Anteil (netto)':'Ihr Anteil')+'</th></tr></thead><tbody>'+
    rows+
    summen+
    '</tbody></table>'+
    '<p class="hint" style="margin:4px 0 10px;">Gesamtkosten : Gesamteinheiten = Preis je Einheit &times; Ihre Einheiten = Ihr Anteil (Rechenweg je Kostenart). Alle Anteile sind so auf Cent gerundet, dass sie zusammen genau die Gesamtkosten ergeben. Abweichungen von 1 Cent beim Nachrechnen sind möglich.</p>'+
    (ab.co2.aktiv && !vjDoc
      ? '<div class="pay"><h3>CO2-Kostenaufteilung (CO2KostAufG)</h3>'+
        'CO2-Kosten gesamt (Gebäude): '+eur(co2KostenGesamt())+' · Ihr Anteil: '+eur(ab.co2.kostenMieter)+'<br>'+
        nkCo2Erklaerung(ab.co2)+
        (nkCo2VermieterHinweis(ab.co2) ? '<br>Davon trägt der Vermieter: <b>– '+eur(ab.co2.abzugGesamt)+'</b> ('+nkCo2VermieterHinweis(ab.co2)+').' : '')+
        '</div>'
      : '')+
    p35aBlock(ab.p35a)+  /* US-62: zwei Volltabellen (Abs. 2 / Abs. 3), nur private MV */
    '<div class="pay"><h3>Zahlungsmodalitäten</h3>'+
    (saldo>0
      ? 'Bitte überweisen Sie den Nachzahlungsbetrag innerhalb von '+esc(src.zahlung.frist)+' auf folgendes Konto:<br>'
        +'Empfänger: '+esc(src.zahlung.empfaenger)+' · IBAN: '+esc(src.zahlung.iban)+' · BIC: '+esc(src.zahlung.bic)+'<br>'
        +'Verwendungszweck: '+esc('NK-Abr. '+(src.objekt.addr||'')+'-'+e.name+'-'+m.mieter+'-'+(vjDoc?(nkObjektJahr(src)||''):zeitraumText()))
      : 'Das Guthaben wird Ihnen innerhalb von '+esc(src.zahlung.frist)+' auf Ihr hinterlegtes Konto erstattet.')
    +'<br><span class="hint">Hinweis: Einwendungen können Sie innerhalb von 12 Monaten nach Zugang geltend machen.</span></div>'+
    (rueck>0
      ? '<div class="pay"><h3>Mietrückstand (separat)</h3>'+
        'Für den Abrechnungszeitraum besteht ein offener Mietbetrag, unabhängig von dieser Nebenkostenabrechnung:<br>'+
        'Abrechnungssaldo (Nebenkosten): '+(saldo>0?'Nachzahlung ':'Guthaben ')+eur(Math.abs(saldo))+'<br>'+
        'Mietrückstand aus dem Abrechnungszeitraum: '+eur(rueck)+
        (saldo>0?'<br><b>Gesamt offener Betrag: '+eur(saldo+rueck)+'</b>':'')+
        '<br><span class="hint">Der Mietrückstand ist nicht Teil der Nebenkostenabrechnung und wird separat geltend gemacht.</span></div>'
      : '');
  /* US-52: Versand-Block – E-Mail (im Vertrag gepflegt) anzeigen, Senden per mailto oder Teilen-Menü (US-177). */
  /* US-59: im Vorjahr-Modus den PDF-Export sperren (Export gilt fürs aktuelle Jahr) – klarer als ein Hinweistext. */
  const ea=document.getElementById('export_actions');
  if(ea) ea.querySelectorAll('button').forEach(b=>{ b.disabled=vjDoc; b.title=vjDoc?'Im Vorjahr-Vergleich deaktiviert (Alt+v zum Zurückschalten)':''; });
  const vb=document.getElementById('versand_box');
  if(vb && vjDoc){ vb.innerHTML='<button class="btn-primary act-green" disabled title="Im Vorjahr-Vergleich deaktiviert (Alt+v zum Zurückschalten)">Per E-Mail senden</button>'; }
  else if(vb){
    const mail=(m.email||'').trim();
    vb.innerHTML=
      '<span class="unit-f">E-Mail: '+(mail?esc(mail)+' <button type="button" class="linklike" onclick="versandKopieren(\'an\')" aria-label="E-Mail-Adresse kopieren">kopieren</button>':'<span class="muted">– im Reiter „Mieter &amp; Vertrag“ eintragen –</span>')+'</span>'+
      '<button class="btn-primary act-green" onclick="emailPdfAktiv()">Per E-Mail senden</button>'+
      (kannTeilen()?'<button class="btn-ghost" onclick="sharePdfAktiv()">Teilen …</button>':'')+
      '<button class="btn-ghost" onclick="versandKopieren(\'text\')">Text kopieren</button>'+
      '<span class="hint" id="versand_status" role="status">Lädt das PDF herunter und öffnet eine ausgefüllte E-Mail. Das PDF ziehst du dann selbst hinein, denn ein Browser darf keine Dateien an E-Mails anhängen.'+mailWegHtml()+'</span>';
  }
}

/* ---------- Step 6: Zahlungseingänge (US-28) ---------- */
function monatLabel(key){ const p=String(key).split('-'); const n=['Jan','Feb','Mär','Apr','Mai','Jun','Jul','Aug','Sep','Okt','Nov','Dez']; return (n[(+p[1])-1]||'?')+' '+p[0]; }
/* nkMonatNK nach calc.js verschoben (US-35). */
/* US-74: Soll je Monat aus der in diesem Monat gültigen Miete; eingefrorenes Soll hat Vorrang. */
function monatSoll(m, key){ return nkSollAm(m, key); }
function monatErhalten(m, key){ return nkErhaltenAm(m, key); }
/* US-179: Zahltage eines Monats. Klick ordnet die Zahlung einem anderen Monat zu. */
function zahltageHtml(m,ei,mi,k){
  const l=(state.objekt.gebucht||[]).map((e,i)=>({e,i})).filter(x=>x.e.art==='mieter'&&x.e.id===m.id&&x.e.monat===k&&x.e.datum).sort((a,b)=>a.e.datum.localeCompare(b.e.datum));
  return l.map(({e,i})=>{ const bm=e.datum.slice(0,7), art=e.betrag<0?'zurückgebucht':bm<k?'im Voraus':bm>k?'nachgezahlt':'';
    return '<button type="button" class="zm-tag'+(art==='nachgezahlt'||e.betrag<0?' spaet':'')+'" title="'+esc(eur(e.betrag)+(e.zweck?' · '+e.zweck:''))+' – anderem Monat zuordnen" onclick="zahlungZuordnen('+ei+','+mi+','+i+')">'+(l.length>1?eur(e.betrag)+' ':'')+'am '+fmtDatum(e.datum)+(art?', '+art:'')+'</button>'; }).join('');
}
async function zahlungZuordnen(ei,mi,i,hinweis){
  const m=store.mv(ei,mi), e=(state.objekt.gebucht||[])[i]; if(!m||!e) return;
  if(e.betrag>0 && monatErhalten(m,e.monat)+0.005<e.betrag){ alert('Der Betrag unter „erhalten“ wurde im '+monatLabel(e.monat)+' von Hand geändert. Bitte passe beide Monate von Hand an.'); return; }
  const bm=e.datum.slice(0,7), p=n=>nkPlusMonate(bm+'-01',n).slice(0,7), monate=[...new Set([p(-2),p(-1),bm,p(1),e.monat])].sort();
  const w=await frageAuswahl(hinweis?'Wofür ist die Zahlung?':'Für welchen Monat gilt die Zahlung?', eur(e.betrag)+' vom '+fmtDatum(e.datum)+(e.zweck?'\n'+e.zweck:'')+'\n\nBisher zugeordnet: '+monatLabel(e.monat), monate.filter(k=>k!==e.monat).map(k=>({wert:k,text:monatLabel(k)})).concat(e.betrag>0?[{wert:'voraus',text:'Keine Miete: Einmalzahlung auf die Nebenkosten'},{wert:'abrechnung',text:'Keine Miete: Nachzahlung aus einer Nebenkostenabrechnung'}]:[]).concat({wert:'nein',text:hinweis?'Ist Miete, so lassen':'So lassen',haupt:true}), hinweis?'zu':'nein');
  if(w==='nein'){ if(hinweis){ store.zahlungIstMiete(i); renderZahlungen(); } return; }
  if(w==='zu') return;
  if(w==='voraus'||w==='abrechnung') store.zahlungAlsSonder(ei,mi,i,w); else store.setZahlungMonat(ei,mi,i,w); renderZahlungen();
}
/* Fällige Monate: ab Mietbeginn, frühestens ab dem Abrechnungszeitraum, bis heute. Gibt es schon ein Folgejahr, gehören
   spätere Monate dorthin. */
function _folgejahrDa(){ const n=objName(snapshot(),aktivIdx), b=state.objekt.bis; return !!b && objekte.some((d,i)=>i!==aktivIdx&&d&&d.objekt&&d.objekt.von>b&&objName(d,i)===n); }
function faelligeMonate(m){
  const heuteM=aktuellerMonatKey()+'-01', o=state.objekt, ab=[m.von||'',o.von||''].sort().pop(); let ende=m.laeuft?heuteM:(m.bis||heuteM);
  if(o.bis&&ende>o.bis&&_folgejahrDa()) ende=o.bis;
  return nkAktiveMonate(ab, ende, ab, heuteM);
}
/* ---------- US-190: Einmalzahlungen und geklärte Monate ---------- */
const SONDER_ARTEN=[['voraus','Einmalzahlung auf die Nebenkosten'],['abrechnung','Nachzahlung aus einer Abrechnung']];
function sonderHinweisHtml(m,ei,mi){
  const arg=ei+','+mi;
  return nkSonderHinweise(m,state.objekt.gebucht).map(h=>'<div class="warn-box sonder-hinweis">'+eur(h.e.betrag)+' vom '+fmtDatum(h.e.datum)+(h.e.zweck?' („'+esc(h.e.zweck)+'“)':'')+(h.grund==='zwilling'?' zählt im '+monatLabel(h.e.monat)+' als Miete, steht aber auch unten als Sonderzahlung.':' zählt im '+monatLabel(h.e.monat)+' als Miete, klingt aber nach einer Nach- oder Einmalzahlung.')+' <button type="button" class="linklike" onclick="zahlungZuordnen('+arg+','+h.i+',true)">Zuordnen …</button></div>').join('');
}
function sonderHtml(m,ei,mi){
  const arg=ei+','+mi, l=m.sonder||[], voraus=nkSonderSumme(m);
  const zeilen=l.map(x=>'<div class="sonder-zeile"><select aria-label="Art der Zahlung" onchange="sonderSetzen('+arg+','+x.id+',{art:this.value})">'+SONDER_ARTEN.map(a=>'<option value="'+a[0]+'"'+(a[0]===x.art?' selected':'')+'>'+a[1]+'</option>').join('')+'</select>'+
    (x.bank?'<span>'+fmtDatum(x.datum)+'</span><b>'+eur(x.betrag)+'</b><span class="hint">vom Kontoauszug</span>'
      :'<input type="date" aria-label="Datum der Zahlung" value="'+esc(x.datum||'')+'" onchange="sonderSetzen('+arg+','+x.id+',{datum:this.value})"><input id="sonder-'+ei+'-'+mi+'-'+x.id+'" class="short" type="text" inputmode="decimal" aria-label="Betrag der Zahlung" value="'+(+x.betrag?nkFmtBetrag(x.betrag)+' €':'')+'" placeholder="0,00 €" onchange="sonderSetzen('+arg+','+x.id+',{betrag:Math.abs(nkParseBetrag(this.value))})">')+
    '<button type="button" class="row-del" title="'+(x.bank?'Doch Miete: zählt wieder im Monat der Buchung':'Zahlung löschen')+'" onclick="store.removeSonder('+arg+','+x.id+');renderZahlungen()">×</button></div>').join('');
  return '<div class="sonder-box">'+zeilen+'<button type="button" class="linklike" onclick="sonderNeu('+arg+')">'+(l.length?'Weitere Einmalzahlung …':'Einmalzahlung erfassen …')+'</button>'+
    (voraus?'<span class="hint">'+eur(voraus)+' zählen in der Abrechnung '+zeitraumText()+' als Vorauszahlung.</span>':'')+'</div>';
}
function sonderNeu(ei,mi){
  const m=store.mv(ei,mi), o=state.objekt, h=heute(), id=nkSonderNeueId(m), datum=o.bis&&h>o.bis?o.bis:o.von&&h<o.von?o.von:h;
  store.setSonder(ei,mi,(m.sonder||[]).concat({id,art:'voraus',datum,betrag:0})); renderZahlungen();
  const f=document.getElementById('sonder-'+ei+'-'+mi+'-'+id); if(f) f.focus();
}
function sonderSetzen(ei,mi,id,neu){ store.setSonder(ei,mi,(store.mv(ei,mi).sonder||[]).map(x=>x.id===id?Object.assign({},x,neu):x)); renderZahlungen(); }
/* Wählbar ist jeder begonnene Monat; das Ende eines Abrechnungsjahres ist beschriftet. */
function _zuMonate(m){ const o=state.objekt, jetzt=aktuellerMonatKey(); return [...new Set(nkAktiveMonate(m.von,nkMvEnde(m,o.bis),o.von,o.bis).filter(k=>k<=jetzt).concat(faelligeMonate(m)))].sort(); }
function _zuSelect(monate,wert,ruf,label){
  const ende=String(state.objekt.bis||'').slice(0,7), l=wert&&wert!=='?'&&!monate.includes(wert)?[wert].concat(monate):monate;
  return '<label class="zahl-zu">'+label+' <select onchange="'+ruf+'">'+(wert==='?'?'<option value="?" selected disabled>unterschiedlich</option>':'')+'<option value="">nichts</option>'+l.map(k=>'<option value="'+k+'"'+(k===wert?' selected':'')+'>'+monatLabel(k)+(k===ende?' (ganzes Abrechnungsjahr)':'')+'</option>').join('')+'</select></label>';
}
function zahlZuSetzen(ei,mi,monat){ store.setZahlZu([store.mv(ei,mi)],monat); renderZahlungen(); }
function zahlZuAlle(monat){ store.setZahlZu(alleMV().map(x=>x.m),monat); renderZahlungen(); }
function zahlZuHtml(m,ei,mi){
  const zu=_zuMonate(m).filter(k=>nkMonatZu(m,k)), offen=nkCentRund(zu.reduce((s,k)=>s+Math.max(0,monatSoll(m,k)-monatErhalten(m,k)),0));
  return '<div class="zahl-zu-zeile">'+_zuSelect(_zuMonate(m),m.zahlZu||'','zahlZuSetzen('+ei+','+mi+',this.value)','Geklärt bis')+(zu.length?'<span class="hint">'+(offen>0.005?'Darin sind '+eur(offen)+' nicht erfasst. Sie zählen nicht als Rückstand.':'Diese Monate zählen nicht mehr zum Stand.')+'</span>':'')+'</div>';
}
function mietstandHtml(m){
  const f=faelligeMonate(m).filter(k=>!nkMonatZu(m,k)); if(!f.length) return '';
  const s=nkMietstand(m, f, _folgejahrDa()?String(state.objekt.bis).slice(0,7):''), art=s.stand>0.005?'rueck':s.stand<-0.005?'gut':'ok';
  const namen=s.offen.slice(0,4).map(monatLabel).join(', ')+(s.offen.length>4?' und '+(s.offen.length-4)+' weitere':'');
  return '<div class="zahl-stand '+art+'"><b>'+(art==='rueck'?'Rückstand '+eur(s.stand):art==='gut'?'Guthaben '+eur(-s.stand):'Ausgeglichen')+'</b> <span>Stand '+(m.zahlZu?'von '+monatLabel(f[0])+' ':'')+'bis '+monatLabel(f[f.length-1])+': Soll '+eur(s.soll)+', erhalten '+eur(s.erhalten)+
    (art==='rueck'?'. Offen: '+namen:s.offen.length?'. '+namen+(s.offen.length>1?' sind':' ist')+' durch andere Monate gedeckt, die Zuordnung änderst du mit einem Klick auf den Zahltag':'')+'</span></div>';
}
/* US-83: Ansicht im Zahlungen-Reiter – „bis aktueller Monat" (nur fällige Monate, Standard)
   oder „ganzer Abrechnungszeitraum". */
function aktuellerMonatKey(){ const d=new Date(); return d.getFullYear()+'-'+String(d.getMonth()+1).padStart(2,'0'); }
function setZahlBisAktuell(v){
  ui.zahlBisAktuell=v;
  const a=document.getElementById('zv_faellig'), b=document.getElementById('zv_jahr');
  if(a) a.classList.toggle('active', v); if(b) b.classList.toggle('active', !v);
  const h=document.getElementById('zahl_laeuft_hint'); if(h) h.style.display = v ? '' : 'none'; /* US-83: Hinweis nur in der Gegenwartssicht */
  renderZahlungen();
}
function renderZahlungen(){
  const box=document.getElementById('zahlungen_box'); box.innerHTML='';
  const alle=alleMV().map(x=>x.m), zuW=[...new Set(alle.map(m=>m.zahlZu||''))]; /* US-190 */
  if(alle.length>1) box.insertAdjacentHTML('beforeend','<div class="zahl-zu-alle">'+_zuSelect([...new Set(alle.flatMap(_zuMonate))].sort(),zuW.length>1?'?':zuW[0],'zahlZuAlle(this.value)','Für alle Mieter geklärt bis')+'<span class="hint">Für Monate, die du ohne NeKoFix schon geklärt oder abgerechnet hast. Sie zählen nicht zum Rückstand, die Abrechnung ändert sich nicht.</span></div>');
  alleMV().forEach(({e,m,ei,mi})=>{
    let monate=nkAktiveMonate(m.von, nkMvEnde(m,state.objekt.bis), state.objekt.von, state.objekt.bis);
    if(ui.zahlBisAktuell){ /* US-83: offene (ungehakte) Monate von Mietbeginn bis zum aktuellen Monat –
        Gegenwartssicht, bewusst auch über den Abrechnungszeitraum hinaus (z. B. 2025-Objekt, heute 2026). */
      monate=faelligeMonate(m)
        /* UX-Review 2026-07-15 (Kano): Monate mit unbestätigtem CSV-Import-Vorschlag (blaues Eck)
           bleiben sichtbar, auch wenn sie durch den Import rechnerisch voll beglichen sind – sonst
           verschwände die Markierung aus der Standard-Ansicht, bevor sie jemand prüfen kann. */
        .filter(k=>{ const soll=monatSoll(m,k); const erh=monatErhalten(m,k); return (!nkMonatZu(m,k) && (erh+0.005<soll || erh>soll+0.005)) /* US-179: auch Überzahltes zeigen, es erklärt offene Monate */ || (m.erhaltenVorschlag&&m.erhaltenVorschlag[k]); });
    }
    let sumSoll=0, sumErh=0, hatTeil=false;
    const zeile=k=>{
      const soll=monatSoll(m,k);
      const erhalten=monatErhalten(m,k,soll);
      const st=nkZahlStatus(erhalten, soll), zu=nkMonatZu(m,k);
      if(st==='teilweise'&&!zu) hatTeil=true;
      if(!zu){ sumSoll+=soll; sumErh+=erhalten; }
      /* US-97: Differenz zum Soll – bei Unterzahlung rot („offener Betrag"), bei Überzahlung blau. */
      const diffBetrag=Math.round((soll-erhalten)*100)/100; /* >0 offen, <0 Überzahlung */
      /* US-77: Zusammensetzung des Solls als Tooltip (im jeweiligen Monat gültige Werte). */
      const teile=nkSollTeile(nkMieteAm(m, k+'-01'), nkMonatNK(m, k), nkStellAm(m, k));
      const sollTitle=teile.length? eur(soll)+' = '+teile.map(t=>eur(t.betrag)+' '+t.label).join(' + ') : '';
      const geprueft=(st==='bezahlt'||st==='ueberzahlt');
      const diffHtml = zu ? '' : st==='teilweise'
          ? '<span class="zm-diff neg" title="Differenz zum Soll – noch offener Betrag">offener Betrag '+eur(diffBetrag)+'</span>'
          : st==='ueberzahlt'
          ? '<span class="zm-diff pos" title="mehr als das Soll erhalten">Überzahlung '+eur(Math.abs(diffBetrag))+'</span>'
          : '';
      /* UX-Review 2026-07-15 (Kano, blaue Ecke): CSV-Import hat auf einen bereits erfassten
         Monatswert aufaddiert → dasselbe Dreieck-Muster wie bei Kosten/Techem statt stiller
         Änderung; manuelle Eingabe (updErhalten) bestätigt zugleich. */
      const erhVorschlag=!!(m.erhaltenVorschlag&&m.erhaltenVorschlag[k]);
      return '<div class="zahl-monat '+(zu?'zu':st)+'">'+
        '<span class="zm-label">'+monatLabel(k)+'</span>'+
        '<span class="zm-soll"'+(sollTitle?' title="'+sollTitle+'"':'')+'>Soll '+eur(soll)+'</span>'+
        '<label class="zm-erh">erhalten <span class="feld-wrap'+(erhVorschlag?' unbestaetigt':'')+'"><input class="short" type="text" inputmode="decimal" value="'+(erhalten?nkFmtBetrag(erhalten)+' €':'')+'" placeholder="'+nkFmtBetrag(soll)+' €" onchange="updErhalten('+ei+','+mi+',\''+jsArg(k)+'\',this.value)">'+(erhVorschlag?'<button type="button" class="vorschlag-tri" title="Summe aus CSV-Import übernehmen (Bestandswert + importierte Zahlung) – bitte prüfen, dann anklicken (oder den Wert anpassen)" onclick="erhaltenVorschlagUebernehmen('+ei+','+mi+',\''+jsArg(k)+'\')"></button>':'')+'</span></label>'+
        diffHtml+zahltageHtml(m,ei,mi,k)+
        (zu?'<span class="zm-zu">geklärt</span>':'<button class="zm-pruef'+(geprueft?' aktiv':'')+'" title="'+(geprueft?'Geprüft – erneut klicken hebt es auf':'Zahlungseingang als korrekt bestätigen (setzt erhalten = Soll)')+'" onclick="toggleGeprueft('+ei+','+mi+',\''+jsArg(k)+'\')">'+(geprueft?'geprüft':'zu prüfen')+'</button>')+
      '</div>';
    };
    /* US-192: Der Abrechnungszeitraum und die Zeit danach getrennt; der Stand darüber bleibt eine Summe */
    const endeM=String(state.objekt.bis||'').slice(0,7), html=monate.map(zeile), teil=nach=>html.filter((h,i)=>(monate[i]>endeM)===nach).join('');
    const danach=ui.zahlBisAktuell&&!!endeM&&faelligeMonate(m).some(k=>k>endeM), abschnitt=(t,r)=>'<div class="zahl-abschnitt">'+t+'</div><div class="zahl-monate">'+(r||'<span class="hint">Nichts offen.</span>')+'</div>';
    const rows=html.join('');
    const offenBetrag=Math.max(0, Math.round((sumSoll-sumErh)*100)/100);
    const vorbei=state.objekt.bis && state.objekt.bis<heute(); /* erst nach dem Zeitraum ist Offenes ein Rückstand */
    const summary='Soll gesamt '+eur(sumSoll)+' · erhalten '+eur(sumErh)+' · '+(offenBetrag>0?'<span'+(vorbei?' style="color:var(--nachzahlung)"':'')+'>offen '+eur(offenBetrag)+(vorbei?' (Mietrückstand – bitte separat einfordern)':' (auch noch nicht fällige Monate)')+'</span>':'<span style="color:var(--accent)">vollständig</span>');
    box.insertAdjacentHTML('beforeend',
      '<div class="unit-card">'+
        '<div class="unit-head"><b>'+esc(m.mieter)+'</b> <span class="pill">'+esc(e.name)+'</span></div>'+
        '<div class="hint" style="margin:2px 0 6px;">Soll je Monat aus der jeweils gültigen Miete; „erhalten" frei erfassbar (auch Teilzahlungen). Voll bezahlte Monate frieren ihr Soll ein.</div>'+zahlZuHtml(m,ei,mi)+mietstandHtml(m)+sonderHinweisHtml(m,ei,mi)+
        (danach?(nkMvImZeitraum(m,state.objekt)?abschnitt('Im Abrechnungszeitraum '+objektZeitraum(snapshot()),teil(false)):'')+abschnitt('Seitdem, bis heute <button type="button" class="linklike" onclick="mieterOeffnen('+ei+','+mi+')" title="Miete, Nebenkosten und Stellplätze mit Monat eintragen">Betrag hat sich geändert …</button>',teil(true)):'<div class="zahl-monate">'+(rows||'<span class="hint">'+(ui.zahlBisAktuell?(m.zahlZu?'Bis zum aktuellen Monat nichts offen.':'Bis zum aktuellen Monat alles beglichen.'):'keine aktiven Monate im Zeitraum')+'</span>')+'</div>')+sonderHtml(m,ei,mi)+
        (ui.zahlBisAktuell?'':'<div class="leer-hint" style="margin-top:8px;">'+summary+'</div>')+
        (hatTeil? '<div class="legal" style="margin-top:6px;">Bei Teilzahlung wird – sofern der Mieter nichts anderes bestimmt – die NK-Vorauszahlung vorrangig vor der Kaltmiete getilgt (§ 366 Abs. 2 BGB; BGH, 21.03.2018, VIII ZR 84/17). Der offene Rest ist daher i. d. R. ein Kaltmieten-Rückstand.</div>' : '')+
      '</div>');
  });
}
function updErhalten(ei,mi,key,val){
  const betrag=nkParseBetrag(val);
  store.setErhalten(ei,mi,key,betrag);
  const mv0=store.mv(ei,mi); if(mv0.erhaltenVorschlag&&mv0.erhaltenVorschlag[key]) store.setErhaltenVorschlag(ei,mi,key,false); /* manuelle Eingabe bestätigt einen offenen CSV-Vorschlag zugleich (Kano/blaue Ecke) */
  const m=store.mv(ei,mi); const snap=m.sollSnap||{};
  if(!(key in snap)){ /* Soll einfrieren, sobald der Monat voll beglichen ist (bezahlt oder überzahlt) */
    const soll=nkSollLive(m, key);
    if(betrag+0.005>=soll && soll>0) store.setSollSnap(ei,mi,key, soll);
  }
  renderZahlungen();
}
/* US-74: „geprüft"-Toggle. Markiert den Monat als geprüft = voll beglichen (erhalten = Soll);
   erneuter Klick auf einen bereits beglichenen Monat hebt es wieder auf (erhalten leer, Soll
   wird wieder live berechnet). Beliebige Teilbeträge werden direkt im „erhalten"-Feld erfasst. */
function toggleGeprueft(ei,mi,key){
  const m=store.mv(ei,mi);
  const soll=monatSoll(m,key);
  const erh=monatErhalten(m,key,soll);
  if(soll>0 && erh+0.005>=soll){ /* bereits beglichen => Häkchen entfernen */
    store.clearSollSnap(ei,mi,key);
    updErhalten(ei,mi,key,'');
  } else { /* als geprüft/voll beglichen markieren */
    updErhalten(ei,mi,key, nkFmtBetrag(soll));
  }
}
/* UX-Review 2026-07-15 (Kano, blaue Ecke): CSV-Import-Summe eines Zahlungsmonats per Klick aufs
   Dreieck übernehmen (Wert bleibt, Markierung weg) – analog kostenBetragVorschlagUebernehmen. */
function erhaltenVorschlagUebernehmen(ei,mi,key){ store.setErhaltenVorschlag(ei,mi,key,false); renderZahlungen(); }
/* US-67: updMVNum entfernt – Miete/Stellplätze werden jetzt im Vertrag (updVertrag) gepflegt. */

