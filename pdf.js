/* NeKoFix – PDF-Export (US-18), ausgelagert aus index.html (US-33).
   Klassisches Script, nach calc.js und dem Haupt-Skript geladen. Nutzt die globalen
   Helfer/Daten (state, eur, fmtDatum, zeitraumText, alleMV, ui.activeMieter) und den
   Rechenkern (nkMieterAbrechnung, nkObjektAbrechnung, nkTotals). Erfordert jsPDF. */

function pdfSafeName(s){ return String(s).normalize('NFC').replace(/[^\p{L}\p{N}_ .-]/gu,'_').trim(); }
/* "YYYY-MM" → ausgeschriebener Monat + Jahr, z. B. "Januar 2025". */
function pdfMonatLang(ym){
  const mm=String(ym||'').match(/^(\d{4})-(\d{2})$/); if(!mm) return '';
  const namen=(typeof NK_MONATSNAMEN!=='undefined')?NK_MONATSNAMEN:['Januar','Februar','März','April','Mai','Juni','Juli','August','September','Oktober','November','Dezember'];
  return (namen[(+mm[2])-1]||mm[2])+' '+mm[1];
}
function ensurePdfLib(){
  if(!(window.jspdf && window.jspdf.jsPDF && window.NK_PDF_SCHRIFT)){
    alert("Die PDF-Bibliothek konnte nicht geladen werden. Bitte Internetverbindung prüfen, einen evtl. Adblocker deaktivieren und die Seite neu laden.");
    return false;
  }
  return true;
}
/* US-158: Die eingebaute PDF-Schrift kennt nur westeuropäische Zeichen („Yılmaz“ wurde zu „Y1lmaz“). Arimo hat
   dieselben Zeichenbreiten wie Helvetica und wird mit den verwendeten Zeichen ins PDF eingebettet. Zusammengesetzte
   Zeichen (z. B. u + Punkte, wie sie macOS in Dateinamen schreibt) werden vorher vereinigt. */
function neuesPdf(einheit, quer){
  const { jsPDF } = window.jspdf;
  const doc = new jsPDF({unit:einheit||'pt', format:'a4', orientation:quer?'landscape':'portrait', compress:true});
  [['normal','Arimo-Regular.ttf'],['bold','Arimo-Bold.ttf']].forEach(([stil,datei])=>{ doc.addFileToVFS(datei, window.NK_PDF_SCHRIFT[stil]); doc.addFont(datei,'Arimo',stil); });
  doc.setFont('Arimo','normal');
  const nfc=t=>Array.isArray(t)?t.map(nfc):(typeof t==='string'?t.normalize('NFC'):t);
  ['text','splitTextToSize'].forEach(f=>{ const orig=doc[f]; doc[f]=function(t,...rest){ return orig.call(doc, nfc(t), ...rest); }; });
  return doc;
}
/* US-158: Text in einer Tabellenspalte umbrechen statt abschneiden. Liefert die zusätzliche Höhe. */
function pdfZelle(doc, text, x, y, breite, zeile){
  const l=doc.splitTextToSize(_pdfZellText(text), breite); l.forEach((t,i)=>doc.text(t,x,y+i*zeile)); return (l.length-1)*zeile;
}
function pdfZeilen(doc, text, breite){ return doc.splitTextToSize(_pdfZellText(text), breite).length; }
function _pdfZellText(t){ return String(t||'').replace(/(\d) %/g,'$1\u00a0%'); } /* „30 %“ nicht trennen */
/* US-40: Vorschau-Wasserzeichen, solange das aktive Objekt nicht freigeschaltet ist – diagonal
   über jede Seite. Nach gültiger Freischaltung (state.objekt.freigeschaltet) erscheint kein Zeichen. */
function pdfWasserzeichen(doc){
  if(state.objekt && state.objekt.freigeschaltet) return;
  const ps=doc.internal.pageSize;
  const w=ps.getWidth?ps.getWidth():ps.width, h=ps.getHeight?ps.getHeight():ps.height;
  const txt='VORSCHAU – nicht zur Weitergabe';
  const angle=45, rad=angle*Math.PI/180;
  const n=doc.internal.getNumberOfPages();
  const hasG = typeof doc.GState==='function' && typeof doc.setGState==='function';
  for(let p=1;p<=n;p++){
    doc.setPage(p);
    if(doc.saveGraphicsState) doc.saveGraphicsState();
    if(hasG) doc.setGState(new doc.GState({opacity:0.12}));
    doc.setTextColor(170); doc.setFont(undefined,'bold'); doc.setFontSize(40);
    /* zentriert: jsPDF zentriert gedrehten Text nicht zuverlässig über align – daher den
       Start-Anker so setzen, dass der Textmittelpunkt auf der Seitenmitte liegt. */
    const tw=doc.getTextWidth(txt);
    doc.text(txt, w/2 - (tw/2)*Math.cos(rad), h/2 + (tw/2)*Math.sin(rad), {baseline:'middle', angle:angle});
    if(doc.restoreGraphicsState) doc.restoreGraphicsState();
  }
  doc.setTextColor(0); doc.setFont(undefined,'normal'); doc.setFontSize(10);
}
/* US-136: effektiver Text eines Briefkopf-Textbausteins (nutzerdefiniert oder Standard aus
   NK_BRIEFKOPF_TEXTE), mit den zur Verfügung stehenden dynamischen Werten befüllt. */
function bkText(key, werte){ return nkFuellePlatzhalter(briefkopfText(key), werte||{}); }
/* US-136: Logo oben rechts im Kopfbereich, innerhalb der Seitenränder, seitenverhältniserhaltend
   in eine feste Box eingepasst – ohne Absenderzeile (y≈70) bzw. Datum (y≈92) zu überlappen. */
function pdfLogo(doc, R){
  if(!briefkopf.logo) return;
  const box=nkLogoBox(briefkopf.logoW||1, briefkopf.logoH||1, 110, 46);
  const fmt=/^data:image\/png/i.test(briefkopf.logo) ? 'PNG' : 'JPEG';
  try{ doc.addImage(briefkopf.logo, fmt, R-box.w, 32, box.w, box.h); }
  catch(e){ /* beschädigtes/inkompatibles Bild – Kopf bleibt einfach ohne Logo */ }
}
/* US-136: Live-Vorschau der Briefkopf-/Textvorlagen-Einstellungen mit festen Muster-Daten
   (bewusst NICHT dem aktuell aktiven Mieter, s. Story) – dieselbe Erzeugung wie beim echten
   Export. dokTyp: 'nk' | 'mh_index' | 'mh_staffel'. */
/* Ralf-Fund 2026-08-06: die Vorschau soll die bereits real gepflegten Vermieter-/Zahlungsangaben
   (dasselbe Panel, direkt oberhalb) zeigen statt einer erfundenen Muster-Signatur – sonst wirkt es,
   als würde „die Vermieter-Signatur nicht übernommen". Nur die MIETER-seitigen Daten (Name,
   Beträge) bleiben synthetisch, da es dafür in einer globalen Einstellungsseite keinen „echten"
   Bezug gibt. Mit Platzhaltern, falls das aktive Objekt dort noch gar nichts eingetragen hat. */
function bkVermieterMuster(){
  const z=state.zahlung||{};
  return {
    empfaenger: z.empfaenger || 'M. Vermieter',
    anschrift: z.anschrift || 'Beispielweg 1, 12345 Musterstadt',
    iban: z.iban || 'DE89370400440532013000',
    bic: z.bic || '',
    frist: z.frist || '14 Tage nach Zugang'
  };
}
function buildBriefkopfPreviewDoc(dokTyp){
  /* Ralf-Fund 2026-08-06: ohne Titel-Metadaten schlägt der eingebettete PDF-Betrachter beim
     Speichern aus der Vorschau (blob:-URL, kein Dateiname in der URL selbst) einen langen,
     nummernhaltigen Namen vor – setProperties({title}) liefert stattdessen einen sprechenden. */
  if(dokTyp==='mh_index' || dokTyp==='mh_staffel'){
    const v=bkVermieterMuster();
    const doc=buildMieterhoehungPdf({
      typ: dokTyp==='mh_index' ? 'index' : 'staffel',
      mieter:'Max Mustermann', anredeText:'Guten Tag Herr Mustermann',
      empfZeile2:'Einheit 1 · Musterstr. 10, 12345 Musterstadt',
      vermieter:v.empfaenger, vermieterAnschrift:v.anschrift,
      stichtag:'2026-09-01', stichtag1:'2025-09-01', alteMiete:800, neueMiete:840, prozent:5,
      monatVon:'2025-01', monatBis:'2025-06', betrag:40, stellAnzahl:0, stellPreis:0, nk:150,
      iban:v.iban, bic:v.bic, objektAddr:'Musterstr. 10, 12345 Musterstadt', einheitName:'Einheit 1'
    });
    doc.setProperties({ title:'Musterdokument – Mieterhöhung '+(dokTyp==='mh_index'?'Index':'Staffel') });
    return doc;
  }
  /* Für die Nebenkostenabrechnung liest buildTenantPdf() intern global aus `state` (Objekt,
     Kosten, Einheiten) – die Werte werden für die Dauer des synchronen Aufrufs (kein await darin)
     durch Muster-Daten ersetzt und danach zwingend wiederhergestellt, damit das echte, aktive
     Objekt unangetastet bleibt. state.zahlung bleibt bewusst UNVERÄNDERT (s. o.). */
  const backup={ objekt:state.objekt, kosten:state.kosten, einheiten:state.einheiten };
  try{
    const bezahlt={}; for(let mo=1; mo<=11; mo++) bezahlt['2025-'+String(mo).padStart(2,'0')]=true; /* Dezember offen -> 1 Monat Mietrückstand für die Vorschau */
    const musterMieter={ mieter:'Max Mustermann', anrede:'Herr', von:'2025-01-01', bis:'2025-12-31', vmonat:150, vmonate:12, vjahr:1800, einmal:0, voraus:1800, grundmiete:800, stellAnzahl:0, stellPreis:0, bezahlt:bezahlt };
    const musterEinheit={ id:'muster', name:'Einheit 1', flaeche:75, personen:2, mv:[musterMieter] };
    state.objekt={ addr:'Musterstr. 10, 12345 Musterstadt', von:'2025-01-01', bis:'2025-12-31', co2Denkmal:false, co2ProzentOverride:'', freigeschaltet:true };
    state.kosten=[
      { bez:'Grundsteuer', betrag:1200, schluessel:'flaeche' },
      { bez:'Wasser / Abwasser', betrag:1600, schluessel:'person' },
      { bez:'Müllbeseitigung', betrag:900, schluessel:'einheit' }
    ];
    state.einheiten=[musterEinheit];
    const doc=buildTenantPdf({ e:musterEinheit, m:musterMieter });
    doc.setProperties({ title:'Musterdokument – Nebenkostenabrechnung' });
    return doc;
  } finally {
    Object.assign(state, backup);
  }
}
/* US-53: Abrechnung als amtliches PDF im DIN-Briefformat. */
function buildTenantPdf(sel){
  const doc = neuesPdf();
  const e=sel.e, m=sel.m;
  const ab=nkMieterAbrechnung(e, m, state.kosten, state.objekt, state.einheiten);
  const z=state.zahlung||{};
  const gew=ab.gewerblich, anteil=ab.brutto, saldo=ab.saldo;
  const rueck=nkMietrueckstand(m, nkMvEnde(m,state.objekt.bis), state.objekt.von, state.objekt.bis); /* US-79: separater Mietrückstand */
  const L=56, R=540, W=R-L;
  const nl=(t)=>{ if(y>780){ doc.addPage(); y=64; } doc.text(t,L,y); y+=14; };
  pdfLogo(doc, R); /* US-136: Logo oben rechts im Kopfbereich, falls hinterlegt */
  // Absenderzeile (klein)
  doc.setFontSize(8); doc.setTextColor(110);
  const abs=[z.empfaenger, z.anschrift].filter(Boolean).join(' · ');
  if(abs) doc.text(abs, L, 70);
  // Datum rechts
  doc.setFontSize(10); doc.setTextColor(0);
  doc.text(new Date().toLocaleDateString('de-DE'), R, 92, {align:'right'});
  // Empfänger-Anschriftfeld
  let y=110; doc.setFontSize(11);
  doc.text(String(m.mieter||''), L, y); y+=14;
  doc.text(String(e.name+' · '+state.objekt.addr), L, y);
  // Betreff
  y=180; doc.setFont(undefined,'bold'); doc.setFontSize(12);
  doc.splitTextToSize(bkText('nk_betreff',{zeitraum:zeitraumSatz()}), W).forEach(l=>{ doc.text(l,L,y); y+=16; });
  doc.setFont(undefined,'normal'); doc.setFontSize(10);
  // Anrede + Einleitung
  y+=8; nl(nkAnrede(m)+','); y+=4;
  doc.splitTextToSize(bkText('nk_einleitung',{zeitraum:zeitraumSatz()}), W).forEach(l=>nl(l));
  y+=8;
  // US-62: kompakter Ergebnis-Block oben (Messdienst-Stil, 3 Zeilen) – dezenter Kasten mit Rahmen.
  const boxB=R-260; // schmaler Kasten links
  doc.setDrawColor(0); doc.setLineWidth(0.8); doc.rect(L, y, boxB-L, 52, 'S');
  let yy=y+15; doc.setTextColor(0); doc.setFont(undefined,'normal'); doc.setFontSize(10);
  doc.text('Ihr Anteil an den Gesamtkosten', L+8, yy); doc.text(eur(anteil), boxB-8, yy, {align:'right'}); yy+=14;
  doc.text('Ihre Vorauszahlung', L+8, yy); doc.text(eur(ab.vorauszahlung), boxB-8, yy, {align:'right'}); yy+=16;
  doc.setFont(undefined,'bold'); doc.setFontSize(11);
  doc.text(saldo>0?'Ihre Nachzahlung':'Ihr Guthaben', L+8, yy); doc.text(eur(Math.abs(saldo)), boxB-8, yy, {align:'right'});
  doc.setFont(undefined,'normal'); doc.setFontSize(10); y+=52+12;
  // Tabellenkopf
  // US-59: Spaltenformat (Gesamt · Einheiten · Preis/Einh. · Ihre Einheiten · Anteil), je Rubrik gruppiert.
  // US-99: bei gewerblich enger schieben und eine USt-Spalte (links vom Netto-Anteil) einfügen.
  const cG=gew?226:250, cB=gew?300:330, cP=gew?366:400, cI=gew?432:470, cU=gew?490:null; // rechte Kanten der Zahlenspalten
  /* Ralf-Vorgabe 2026-07-11: Gleichung wie bei Techem ("Gesamt : Einh. = Preis × Ihre Einh. = Anteil")
     – Operator-Zeichen direkt nach der jeweils LINKEN Spaltenkante (linksbündig, kleiner fester
     Abstand), nicht mittig zwischen den Kanten: eine mittige Platzierung überlappt bei breiten
     Beträgen (z. B. "1.562,79 €") die rechtsbündige Zahl der NÄCHSTEN Spalte, da deren Breite variiert
     und über die Kantenmitte hinausreichen kann – Fund beim visuellen Test des PDF-Exports. */
  const opG=cG+6, opB=cB+6, opP=cP+6, opI=cI+6;
  const fmtE=n=>(Number(n)||0).toLocaleString('de-DE',{maximumFractionDigits:2});
  const fmtP=n=>(Number(n)||0).toLocaleString('de-DE',{minimumFractionDigits:2,maximumFractionDigits:4});
  doc.setFont(undefined,'bold'); doc.setFontSize(8);
  doc.text('Kostenart',L,y); doc.text('Gesamt',cG,y,{align:'right'}); doc.text('Einh.',cB,y,{align:'right'}); doc.text('Preis',cP,y,{align:'right'}); doc.text('Ihre Einh.',cI,y,{align:'right'}); if(gew) doc.text('USt.',cU,y,{align:'right'}); doc.text(gew?'Anteil netto':'Anteil',R,y,{align:'right'});
  doc.setFont(undefined,'normal'); doc.setFontSize(10); y+=4; doc.line(L,y,R,y); y+=13;
  nkRubrikenListe(state.objekt, state.kosten).forEach(rub=>{
    /* Fund im Code-Review 2026-07-10: nkRubrik(i) statt nkRubrik(state.kosten[ix]) – nach einem
       aktiven Heizkosten-Split (nkExpandHeizSplit) passt ein Index in ab.zeilen nicht mehr zum
       Original-Array state.kosten, das Zeilen-Objekt trägt seine Rubrik jetzt direkt mit. */
    const grp=ab.zeilen.filter(i=>Math.round(i.anteil*100)!==0 && nkRubrik(i)===rub);
    if(!grp.length) return;
    if(y>755){ doc.addPage(); y=64; }
    doc.setFont(undefined,'bold'); doc.setFontSize(9); doc.text(rub,L,y); doc.setFont(undefined,'normal'); doc.setFontSize(8); y+=13;
    let sub=0;
    grp.forEach(i=>{
      const bezB=cG-L-18-doc.getTextWidth(eur(i.gesamt)); if(y+(pdfZeilen(doc,i.bez,bezB)-1)*9>772){ doc.addPage(); y=64; }
      const direkt=i.schluessel==='direkt';
      const mehr=pdfZelle(doc,i.bez,L+10,y,bezB,9);
      doc.text(eur(i.gesamt),cG,y,{align:'right'});
      doc.text(direkt?'direkt':(fmtE(i.basis)+' '+i.einheitLabel),cB,y,{align:'right'});
      doc.text(direkt?'—':fmtP(i.preisJeEinheit),cP,y,{align:'right'});
      doc.text(direkt?'100 %':(fmtE(i.ihreEinheiten)+' '+i.einheitLabel),cI,y,{align:'right'});
      if(!direkt){ doc.setTextColor(140); doc.text(':',opG,y); doc.text('=',opB,y); doc.text('x',opP,y); doc.text('=',opI,y); doc.setTextColor(0); }
      // US-99: bei gewerblich den USt-Satz der Kostenart (0/7/19 %) in eigener Spalte ausweisen.
      if(gew) doc.text((+i.vorsteuer||0)+' %',cU,y,{align:'right'});
      doc.text(eur(i.wert)+(i.zeitanteil<0.999?' (×'+Math.round(i.zeitanteil*100)+'%)':''),R,y,{align:'right'}); y+=12+mehr; sub+=i.wert;
    });
    doc.setFont(undefined,'bold'); doc.text('Zwischensumme '+rub,L+10,y); doc.text(eur(sub),R,y,{align:'right'}); doc.setFont(undefined,'normal'); y+=15;
  });
  // US-174: Summenblock mit CO2-Abzug als eigener Zeile; bleibt zusammen auf einer Seite.
  // US-99: Nebenkosten teilen als Nebenleistung den Satz der Vermietung – einheitlich 19 % auf die Netto-Summe.
  const summen=nkSummenZeilen(ab); if(y+18+summen.length*14>790){ doc.addPage(); y=64; }
  doc.setFontSize(10); y+=2; doc.line(L,y,R,y); y+=16;
  summen.forEach(s=>{ const ende=s.art==='ende'; if(ende) doc.setFont(undefined,'bold'); doc.text(s.text,L,y); doc.text((s.betrag<0?'– ':'')+eur(Math.abs(s.betrag)),R,y,{align:'right'}); if(ende) doc.setFont(undefined,'normal'); y+=ende?16:14; });
  if(y>765){ doc.addPage(); y=64; } // US-142: der Hinweis hat jetzt drei Zeilen
  doc.setFontSize(8); doc.setTextColor(110);
  doc.text('Gesamtkosten : Gesamteinheiten = Preis je Einheit x Ihre Einheiten = Ihr Anteil (Rechenweg je Kostenart).',L,y); y+=10;
  doc.splitTextToSize('Alle Anteile sind so auf Cent gerundet, dass sie zusammen genau die Gesamtkosten ergeben. Abweichungen von 1 Cent beim Nachrechnen sind möglich.', W).forEach((l,n)=>{ if(n) y+=10; doc.text(l,L,y); }); doc.setFontSize(10); doc.setTextColor(0); y+=14;
  // US-07: CO2-Kostenaufteilung ausweisen (Anteil enthält den Abzug bereits).
  if(ab.co2 && ab.co2.aktiv){
    doc.setFontSize(9); doc.setTextColor(90);
    nl('CO2-Kostenaufteilung (CO2KostAufG):');
    const co2Hinweis = nkCo2VermieterHinweis(ab.co2);
    doc.splitTextToSize('CO2-Kosten gesamt (Gebäude) '+eur(co2KostenGesamt())+', Ihr Anteil '+eur(ab.co2.kostenMieter)+'. '+nkCo2Erklaerung(ab.co2)+(co2Hinweis?' Davon trägt der Vermieter – '+eur(ab.co2.abzugGesamt)+' ('+co2Hinweis+').':''), W).forEach(l=>nl(l));
    doc.setFontSize(10); doc.setTextColor(0); y+=6;
  }
  // Vorauszahlung/Saldo stehen bereits im Ergebnis-Block oben (US-62) – hier nicht wiederholen.
  y+=4;
  // US-62: §35a als zwei Volltabellen (nur private Mietverhältnisse)
  function p35aTab(kat, titel, elster){
    const rows=(ab.p35a.posten||[]).filter(x=>x.kategorie===kat);
    if(!rows.length) return;
    if(y>735){ doc.addPage(); y=64; }
    doc.setFont(undefined,'bold'); doc.setFontSize(9); doc.text(titel,L,y); doc.setFont(undefined,'normal'); doc.setFontSize(8);
    doc.text('Gesamtkosten',360,y,{align:'right'}); doc.text('dav. Arbeitsk.',450,y,{align:'right'}); doc.text('Ihr Anteil',R,y,{align:'right'}); y+=4; doc.line(L,y,R,y); y+=12;
    let sg=0,sa=0,sw=0;
    rows.forEach(x=>{ const bezB=360-L-10-doc.getTextWidth(eur(x.gesamt)); if(y+(pdfZeilen(doc,x.bez,bezB)-1)*9>775){doc.addPage();y=64;} sg+=x.gesamt;sa+=x.arbeitskosten;sw+=x.anteil;
      const mehr=pdfZelle(doc,x.bez,L,y,bezB,9); doc.text(eur(x.gesamt),360,y,{align:'right'}); doc.text(eur(x.arbeitskosten),450,y,{align:'right'}); doc.text(eur(x.anteil),R,y,{align:'right'}); y+=12+mehr; });
    doc.setFont(undefined,'bold'); doc.text('Gesamtsumme',L,y); doc.text(eur(sg),360,y,{align:'right'}); doc.text(eur(sa),450,y,{align:'right'}); doc.text(eur(sw),R,y,{align:'right'}); doc.setFont(undefined,'normal'); y+=12;
    doc.setFontSize(8); doc.setTextColor(110); doc.splitTextToSize('Eintrag in Elster: '+elster+'.', W).forEach(l=>nl(l)); doc.setTextColor(0); doc.setFontSize(10); y+=4;
  }
  if(ab.p35a && ab.p35a.aktiv){
    if(y>700){ doc.addPage(); y=64; }
    doc.setFont(undefined,'bold'); doc.setFontSize(10); nl('Steuerlich absetzbar (§35a EStG)'); doc.setFont(undefined,'normal');
    doc.setFontSize(8); doc.setTextColor(110); doc.splitTextToSize('Nach bestem Wissen ermittelt – keine Steuerberatung. Einzelbeträge ggf. der beigefügten Rechnung entnehmen. Steuerjahr '+NK_P35A_STEUERJAHR+'.', W).forEach(l=>nl(l)); doc.setTextColor(0); doc.setFontSize(10); y+=4;
    p35aTab('dienstleistung','§35a Abs. 2 · Haushaltsnahe Dienstleistungen', NK_P35A.dienstleistung.elster);
    p35aTab('handwerker','§35a Abs. 3 · Handwerkerleistungen', NK_P35A.handwerker.elster);
  }
  // US-92: Der frühere 12-Monats-Einwendungshinweis (§ 556 Abs. 3 BGB) wurde auf Wunsch entfernt –
  // es besteht keine Pflicht, die Einwendungsfrist des Mieters in der Abrechnung abzudrucken.
  y+=8;
  // Zahlungsmodalitäten – klare, kurzfristige Zahlungsaufforderung
  const vzweck='NK-Abr. '+(state.objekt.addr||'')+'-'+e.name+'-'+m.mieter+'-'+zeitraumText(); // US-55: Verwendungszweck
  if(saldo>0){
    doc.setFont(undefined,'bold');
    doc.splitTextToSize(bkText('nk_zahlungsaufforderung',{betrag:eur(saldo),frist:(z.frist||'14 Tage nach Zugang')}), W).forEach(l=>nl(l));
    doc.setFont(undefined,'normal');
    doc.splitTextToSize('Empfänger: '+(z.empfaenger||'')+'    IBAN: '+(z.iban||'')+'    BIC: '+(z.bic||''), W).forEach(l=>nl(l));
    doc.splitTextToSize('Verwendungszweck: '+vzweck, W).forEach(l=>nl(l));
    // US-93: Sicherheitshinweis gegen Bankverbindungs-Betrug.
    y+=3; doc.setFontSize(8); doc.setTextColor(110);
    doc.splitTextToSize(bkText('nk_sicherheitshinweis',{}), W).forEach(l=>{ if(y>790){doc.addPage();y=64;} doc.text(l,L,y); y+=11; });
    doc.setFontSize(10); doc.setTextColor(0); y+=4;
  } else {
    nl(bkText('nk_guthaben',{frist:((z.frist||'14 Tage').replace(/\s*nach Zugang/i,'').replace(/\bTage\b/,'Tagen'))}));
  }
  // US-55: GiroCode (EPC-QR) bei Nachzahlung – Überweisung per Banking-App ohne Abtippen.
  if(saldo>0 && nkIbanGueltig(z.iban)){
    const giro=nkGiroCode({ empfaenger:z.empfaenger, iban:z.iban, bic:z.bic, betrag:saldo, zweck:vzweck });
    let url=null;
    if(giro && typeof qrcode!=='undefined'){
      try{ if(qrcode.stringToBytesFuncs && qrcode.stringToBytesFuncs['UTF-8']) qrcode.stringToBytes=qrcode.stringToBytesFuncs['UTF-8'];
        const qr=qrcode(0,'M'); qr.addData(giro); qr.make(); url=qr.createDataURL(4,8); }catch(e){ url=null; }
    }
    if(url){ y+=6; const qs=80; if(y+qs>800){ doc.addPage(); y=64; }
      doc.addImage(url,'GIF',L,y,qs,qs);
      doc.setFontSize(9); doc.setFont(undefined,'bold'); doc.text('GiroCode Nebenkosten',L+qs+12,y+14); doc.setFont(undefined,'normal'); doc.setFontSize(8); doc.setTextColor(110);
      doc.splitTextToSize('Für die Nebenkosten-Nachzahlung. In Ihrer Banking-App scannen – Betrag, IBAN und Verwendungszweck sind hinterlegt. Bitte vor dem Absenden prüfen.', W-qs-12).forEach((l,i)=>doc.text(l,L+qs+12,y+28+i*11));
      doc.setTextColor(0); doc.setFontSize(10); y+=qs+10; }
  }
  // US-79: separater Mietrückstand-Block (neutral, kein Bestandteil der NK-Abrechnung)
  if(rueck>0){
    y+=8; if(y>700){ doc.addPage(); y=64; }
    doc.setFont(undefined,'bold'); doc.setFontSize(10); nl('Mietrückstand (separat)'); doc.setFont(undefined,'normal'); doc.setFontSize(9);
    doc.setTextColor(110);
    doc.splitTextToSize(bkText('nk_mietrueckstand_hinweis',{}), W).forEach(l=>nl(l));
    doc.setTextColor(0); doc.setFontSize(10);
    nl('Abrechnungssaldo (Nebenkosten): '+(saldo>0?'Nachzahlung ':'Guthaben ')+eur(Math.abs(saldo)));
    nl('Mietrückstand aus dem Abrechnungszeitraum: '+eur(rueck));
    if(saldo>0){ doc.setFont(undefined,'bold'); nl('Gesamt offener Betrag: '+eur(saldo+rueck)); doc.setFont(undefined,'normal'); }
    doc.setFont(undefined,'bold');
    doc.splitTextToSize(bkText('nk_mietrueckstand_aufforderung',{betrag:eur((saldo>0?saldo:0)+rueck),frist:(z.frist||'14 Tage nach Zugang')}), W).forEach(l=>{ if(y>790){doc.addPage();y=64;} doc.text(l,L,y); y+=13; });
    doc.setFont(undefined,'normal'); y+=2;
    // US-116: eigener GiroCode + Zahltext NUR für den Mietrückstand (getrennt vom NK-QR, eigener Zweck).
    if(nkIbanGueltig(z.iban)){
      doc.setFontSize(9);
      nl('Zahlungsangaben Miete (bitte getrennt von der Nebenkostenabrechnung überweisen):');
      const mzweck='Mietrückstand '+(state.objekt.addr||'')+'-'+e.name+'-'+m.mieter+'-'+zeitraumText();
      doc.splitTextToSize('Empfänger: '+(z.empfaenger||'')+'    IBAN: '+(z.iban||'')+'    BIC: '+(z.bic||''), W).forEach(l=>nl(l));
      doc.splitTextToSize('Verwendungszweck: '+mzweck, W).forEach(l=>nl(l));
      const giroM=nkGiroCode({ empfaenger:z.empfaenger, iban:z.iban, bic:z.bic, betrag:rueck, zweck:mzweck });
      let urlM=null;
      if(giroM && typeof qrcode!=='undefined'){
        try{ if(qrcode.stringToBytesFuncs && qrcode.stringToBytesFuncs['UTF-8']) qrcode.stringToBytes=qrcode.stringToBytesFuncs['UTF-8'];
          const qr=qrcode(0,'M'); qr.addData(giroM); qr.make(); urlM=qr.createDataURL(4,8); }catch(e){ urlM=null; }
      }
      if(urlM){ y+=6; const qs=80; if(y+qs>800){ doc.addPage(); y=64; }
        doc.addImage(urlM,'GIF',L,y,qs,qs);
        doc.setFontSize(9); doc.setFont(undefined,'bold'); doc.text('GiroCode Miete',L+qs+12,y+14); doc.setFont(undefined,'normal'); doc.setFontSize(8); doc.setTextColor(110);
        doc.splitTextToSize('Nur für den Mietrückstand ('+eur(rueck)+'). In Ihrer Banking-App scannen – Betrag, IBAN und Verwendungszweck sind hinterlegt. Bitte vor dem Absenden prüfen.', W-qs-12).forEach((l,i)=>doc.text(l,L+qs+12,y+28+i*11));
        doc.setTextColor(0); doc.setFontSize(10); y+=qs+10; }
      doc.setFontSize(10);
    }
  }
  y+=20;
  nl(bkText('nk_grussformel',{})); y+=18; nl(String(z.empfaenger||''));
  pdfWasserzeichen(doc); /* US-40: Vorschau bis Freischaltung */
  return doc;
}
function exportTenantPdf(){ if(!ensurePdfLib())return; if(!pdfStandOk())return; const sel=abrechnungMV()[ui.activeMieter]; if(sel){ buildTenantPdf(sel).save("Abrechnung-"+pdfSafeName(sel.m.mieter)+".pdf"); showBackupHinweis(); zeigeFertigMoment(); } } /* US-76: Backup-Hinweis nach Export; UX-Review 2026-07-15 (Kano): einmaliger "Fertig!"-Moment */
/* US-69: Mieterhöhungs-Anschreiben als DIN-Brief (Index § 557b oder Staffel § 557a).
   `a` = {typ:'index'|'staffel', stichtag, stichtag1, alteMiete, neueMiete, prozent, rohNeu,
   betrag, monatVon, monatBis, frist}. Briefkopf/Adresse wie buildTenantPdf (US-53). */
function buildMieterhoehungPdf(a){
  const doc = neuesPdf();
  const L=56, R=540, W=R-L; let y;
  const nl=(t)=>{ if(y>780){doc.addPage(); y=64;} doc.text(t,L,y); y+=14; };
  const par=(t)=>{ doc.splitTextToSize(t,W).forEach(l=>nl(l)); };
  const idx = a.typ==='index';
  const stell=(+a.stellAnzahl||0)*(+a.stellPreis||0); const nk=+a.nk||0;
  // Briefkopf (alle Werte aus a – self-contained, auch für eingefrorene Schnappschüsse)
  pdfLogo(doc, R); /* US-136: Logo oben rechts im Kopfbereich, falls hinterlegt */
  doc.setFontSize(8); doc.setTextColor(110);
  const abs=[a.vermieter, a.vermieterAnschrift].filter(Boolean).join(' · ');
  if(abs) doc.text(abs, L, 70);
  doc.setFontSize(10); doc.setTextColor(0);
  doc.text(new Date().toLocaleDateString('de-DE'), R, 92, {align:'right'});
  y=110; doc.setFontSize(11);
  doc.text(String(a.mieter||''), L, y); y+=14;
  doc.text(String(a.empfZeile2||''), L, y);
  // Betreff
  y=180; doc.setFont(undefined,'bold'); doc.setFontSize(12);
  const betreff = bkText(idx ? 'mh_betreff_index' : 'mh_betreff_staffel', {});
  doc.splitTextToSize(betreff, W).forEach(l=>{ doc.text(l,L,y); y+=16; });
  doc.setFont(undefined,'normal'); doc.setFontSize(10);
  y+=8; nl((a.anredeText||'Guten Tag')+','); y+=4;
  if(idx){
    const erh=a.alteMiete*(a.prozent/100);
    par(bkText('mh_einleitung_index',{})); y+=6;
    par('Die Ausgangsmiete beträgt mit Stichtag '+(a.stichtag1?fmtDatum(a.stichtag1):'—')+': '+nkFmtBetrag(a.alteMiete)+' EUR.'); y+=6;
    par('Gemäß Angabe des Statistischen Bundesamts beträgt die prozentuale Veränderung vom Indexstand des Monats '+pdfMonatLang(a.monatVon)+' bis zum gewählten Indexstand des Monats '+pdfMonatLang(a.monatBis)+': '+nkFmtBetrag(a.prozent)+' %.'); y+=2;
    doc.setTextColor(80); doc.setFontSize(8); nl('https://www.destatis.de/DE/Themen/Wirtschaft/Preise/Verbraucherpreisindex/Methoden/Internetprogramm.html'); doc.setFontSize(10); doc.setTextColor(0); y+=6;
    nl(nkFmtBetrag(a.alteMiete)+' EUR * '+nkFmtBetrag(a.prozent)+' % = '+nkFmtBetrag(erh)+' EUR'); y+=6;
    par('Somit setzt sich die Monatsmiete wie folgt zusammen (neue Nettokaltmiete auf volle Euro abgerundet):');
  } else {
    par(bkText('mh_einleitung_staffel',{})); y+=6;
    par('Die bisherige Nettokaltmiete beträgt: '+nkFmtBetrag(a.alteMiete)+' EUR.');
    par('Zum '+fmtDatum(a.stichtag)+' erhöht sie sich vereinbarungsgemäß um '+nkFmtBetrag(a.betrag)+' EUR.'); y+=6;
    par('Somit setzt sich die Monatsmiete wie folgt zusammen:');
  }
  // Zusammensetzung der monatlichen Miete (bisher / neu)
  y+=12; if(y>720){ doc.addPage(); y=64; }
  doc.setFont(undefined,'bold'); doc.text('Zusammensetzung der monatlichen Miete', L, y); doc.setFont(undefined,'normal'); y+=14;
  const cBis=440, cNeu=R;
  doc.setFontSize(8); doc.setTextColor(110);
  doc.text('bisher', cBis, y, {align:'right'}); doc.text('neu', cNeu, y, {align:'right'});
  doc.setFontSize(10); doc.setTextColor(0); y+=4; doc.line(L,y,R,y); y+=14;
  const zeile=(label,bis,neu)=>{ doc.text(String(label),L,y); doc.text(eur(bis),cBis,y,{align:'right'}); doc.text(eur(neu),cNeu,y,{align:'right'}); y+=14; };
  zeile('Nettokaltmiete', a.alteMiete, a.neueMiete);
  if(stell>0) zeile('Stellplatz ('+(+a.stellAnzahl||0)+' × '+nkFmtBetrag(a.stellPreis)+' EUR)', stell, stell);
  if(nk>0) zeile('Nebenkosten-Vorauszahlung', nk, nk);
  y+=2; doc.line(L,y,R,y); y+=14;
  const gesamtNeu=a.neueMiete+stell+nk;
  doc.setFont(undefined,'bold'); doc.text('Gesamtmiete monatlich',L,y); doc.text(eur(a.alteMiete+stell+nk),cBis,y,{align:'right'}); doc.text(eur(gesamtNeu),cNeu,y,{align:'right'}); doc.setFont(undefined,'normal'); y+=20;
  par(bkText('mh_dauerauftrag',{datum:fmtDatum(a.stichtag)})); y+=4;
  // US-55: GiroCode (EPC-QR) – Einrichtung in der Banking-App ohne Abtippen.
  if(nkIbanGueltig(a.iban) && gesamtNeu>0){
    const giro=nkGiroCode({ empfaenger:a.vermieter, iban:a.iban, bic:a.bic, betrag:gesamtNeu, zweck:'Miete '+(a.objektAddr||'')+'-'+(a.einheitName||'')+'-'+(a.mieter||'')+' ab '+fmtDatum(a.stichtag) });
    let url=null;
    if(giro && typeof qrcode!=='undefined'){
      try{ if(qrcode.stringToBytesFuncs && qrcode.stringToBytesFuncs['UTF-8']) qrcode.stringToBytes=qrcode.stringToBytesFuncs['UTF-8'];
        const qr=qrcode(0,'M'); qr.addData(giro); qr.make(); url=qr.createDataURL(4,8); }catch(e){ url=null; }
    }
    if(url){ y+=6; const qs=80; if(y+qs>800){ doc.addPage(); y=64; }
      doc.addImage(url,'GIF',L,y,qs,qs);
      doc.setFontSize(9); doc.setFont(undefined,'bold'); doc.text('GiroCode',L+qs+12,y+14); doc.setFont(undefined,'normal'); doc.setFontSize(8); doc.setTextColor(110);
      doc.splitTextToSize('In Ihrer Banking-App scannen – IBAN, neue Gesamtmiete und Verwendungszweck sind hinterlegt. Bitte vor dem Einrichten prüfen.', W-qs-12).forEach((l,i)=>doc.text(l,L+qs+12,y+28+i*11));
      doc.setTextColor(0); doc.setFontSize(10); y+=qs+10; }
  }
  par(bkText('mh_rueckfragen',{})); y+=10;
  nl(bkText('mh_grussformel',{})); y+=18; nl(String(a.vermieter||''));
  return doc;
}
/* US-52/US-177: Abrechnung an den Mieter schicken. „Per E-Mail senden“ lädt das PDF und öffnet die ausgefüllte E-Mail; das PDF zieht der
   Nutzer hinein. „Teilen …“ öffnet das Teilen-Menü des Systems. */
function _versandMail(sel){ return { an:(sel.m.email||'').trim(), betreff:'Betriebs- und Heizkostenabrechnung '+state.objekt.addr,
  text:nkAnrede(sel.m)+",\n\nanbei erhalten Sie die Betriebs- und Heizkostenabrechnung für "+zeitraumSatz()+" als PDF. Bei Fragen stehe ich Ihnen gern zur Verfügung.\n\nMit freundlichen Grüßen\n"+((state.zahlung&&state.zahlung.empfaenger)||"") }; }
function _versandStatus(html){ const s=document.getElementById('versand_status'); if(s) s.innerHTML=html; }
function _versandPdf(){ if(!ensurePdfLib()||!pdfStandOk()) return null; const sel=abrechnungMV()[ui.activeMieter]; return sel?{sel,doc:buildTenantPdf(sel),name:'Abrechnung-'+pdfSafeName(sel.m.mieter)+'.pdf'}:null; }
async function emailPdfAktiv(){ const v=_versandPdf(); if(!v) return; const m=_versandMail(v.sel), h=await mailSenden(m,[v.name],()=>v.doc.save(v.name)); if(!h) return;
  _versandStatus((m.an?'':'Für diesen Mieter ist keine E-Mail-Adresse hinterlegt, trag sie bitte in der E-Mail ein. ')+h); showBackupHinweis(); zeigeFertigMoment(); }
async function sharePdfAktiv(){ const v=_versandPdf(); if(!v) return; const m=_versandMail(v.sel);
  const fehler=await teilen([new File([v.doc.output('blob')],v.name,{type:'application/pdf'})],m.betreff,m.text); _versandStatus(esc(fehler||'Weitergegeben.')); if(!fehler){ showBackupHinweis(); zeigeFertigMoment(); } }
async function versandKopieren(was){ const sel=abrechnungMV()[ui.activeMieter]; if(!sel) return; const t=_versandMail(sel)[was];
  _versandStatus(await textKopieren(t)?(was==='an'?'E-Mail-Adresse kopiert.':'Text kopiert. Du kannst ihn jetzt in deine E-Mail einfügen.'):'Das Kopieren hat nicht geklappt. Markiere den Text bitte von Hand:<br><span style="white-space:pre-wrap">'+esc(t)+'</span>'); }
function exportAllTenantPdfs(){ if(!ensurePdfLib())return; if(!pdfStandOk())return; const list=abrechnungMV(); list.forEach(sel=> buildTenantPdf(sel).save("Abrechnung-"+pdfSafeName(sel.m.mieter)+"-"+pdfSafeName(sel.e.name)+".pdf")); if(list.length){ showBackupHinweis(); zeigeFertigMoment(); } } /* US-76: Backup-Hinweis nach Export; UX-Review 2026-07-15 (Kano): einmaliger "Fertig!"-Moment */
/* US-132: Übersicht der Ausgaben für den Steuerberater. o = { titel, unter:[Zeilen], teile:[{ titel, hinweis, zeilen:[{ datum, name,
   bez, jahr, betrag, beleg, offen }] }] }; je Teil eine Tabelle mit Summe. */
function buildSteuerPdf(o){
  const doc=neuesPdf('pt',true), L=42, R=800, U=555, S=[['Datum',L,56],['Empfänger',L+60,190],['Zuordnung',L+258,140],['Jahr',L+406,48],['Betrag',L+530,0],['Beleg',L+542,R-L-542]]; let y=52;
  const zeile=(t,x,g)=>{ doc.setFontSize(g||9); doc.text(t,x,y); };
  const kopf=()=>{ doc.setFont(undefined,'bold'); doc.setFontSize(9); S.forEach(([t,x])=>doc.text(t,x,y,t==='Betrag'?{align:'right'}:undefined)); doc.setFont(undefined,'normal'); y+=5; doc.line(L,y,R,y); y+=12; };
  doc.setFont(undefined,'bold'); zeile(o.titel,L,15); doc.setFont(undefined,'normal'); y+=18; o.unter.forEach(t=>doc.splitTextToSize(t,R-L).forEach(z=>{ zeile(z,L); y+=12; }));
  o.teile.forEach(teil=>{
    y+=14; if(y>U-70){ doc.addPage(); y=52; }
    doc.setFont(undefined,'bold'); zeile(teil.titel,L,11); doc.setFont(undefined,'normal'); y+=14;
    if(teil.hinweis) doc.splitTextToSize(teil.hinweis,R-L).forEach(z=>{ zeile(z,L); y+=12; });
    y+=2; kopf();
    teil.zeilen.forEach(z=>{
      const n=Math.max(pdfZeilen(doc,z.name,S[1][2]),pdfZeilen(doc,z.bez,S[2][2]),pdfZeilen(doc,z.beleg,S[5][2]));
      if(y+(n-1)*11>U){ doc.addPage(); y=52; kopf(); }
      doc.text(z.datum,S[0][1],y); pdfZelle(doc,z.name,S[1][1],y,S[1][2],11); pdfZelle(doc,z.bez,S[2][1],y,S[2][2],11); doc.text(z.jahr,S[3][1],y); doc.text(eur(z.betrag),S[4][1],y,{align:'right'});
      if(z.offen) doc.setFont(undefined,'bold'); pdfZelle(doc,z.beleg,S[5][1],y,S[5][2],11); doc.setFont(undefined,'normal'); y+=n*11+3;
    });
    if(y>U){ doc.addPage(); y=52; }
    doc.line(L,y-6,R,y-6); y+=6; doc.setFont(undefined,'bold'); doc.text('Summe',L,y); doc.text(eur(teil.zeilen.reduce((s,z)=>s+Math.round(z.betrag*100),0)/100),S[4][1],y,{align:'right'}); doc.setFont(undefined,'normal'); y+=12;
  });
  const n=doc.getNumberOfPages(); doc.setFontSize(8); for(let i=1;i<=n;i++){ doc.setPage(i); doc.text('Seite '+i+' von '+n,R,578,{align:'right'}); }
  return doc;
}
function exportOwnerOverviewPdf(){
  if(!ensurePdfLib())return; if(!pdfStandOk())return;
  const doc = neuesPdf();
  let y=56;
  doc.setFontSize(16); doc.text("Eigentümer-Gesamtübersicht",56,y); y+=22;
  doc.setFontSize(10); doc.text(state.objekt.addr+"  ·  Zeitraum: "+zeitraumText(),56,y); y+=22;
  doc.setFont(undefined,'bold');
  doc.text("Mieter / Einheit",56,y); doc.text("Anteil",330,y,{align:'right'}); doc.text("Vorauszahlung",440,y,{align:'right'}); doc.text("Saldo",540,y,{align:'right'});
  doc.setFont(undefined,'normal'); y+=6; doc.line(56,y,540,y); y+=14;
  const ab=nkObjektAbrechnung(state.einheiten, state.kosten, state.objekt);
  ab.einheiten.forEach(er=>{
    er.mietverhaeltnisse.forEach(mv=>{
      const a=mv.brutto, v=mv.vorauszahlung, s=mv.saldo;
      const bez=mv.mieter+" / "+er.name+(mv.gewerblich?" (gewerbl.)":""), bezB=264-doc.getTextWidth(eur(a)); if(y+(pdfZeilen(doc,bez,bezB)-1)*12>780){ doc.addPage(); y=64; }
      const mehr=pdfZelle(doc,bez,56,y,bezB,12); doc.text(eur(a),330,y,{align:'right'}); doc.text(eur(v),440,y,{align:'right'}); doc.text((s>0?"+":"")+eur(s),540,y,{align:'right'}); y+=14+mehr;
    });
    if(er.leerstandZeitanteil>NK_LEERSTAND_EPS){ if(y>780){ doc.addPage(); y=64; } const mehr=pdfZelle(doc,"Leerstand / "+er.name,56,y,264-doc.getTextWidth(eur(er.leerstandBetrag)),12); doc.text(eur(er.leerstandBetrag),330,y,{align:'right'}); doc.text("–",440,y,{align:'right'}); doc.text("Vermieter",540,y,{align:'right'}); y+=14+mehr; }
  });
  y+=4; doc.line(56,y,540,y); y+=16; doc.setFont(undefined,'bold');
  doc.text("Summe",56,y); doc.text(eur(ab.summeAnteil),330,y,{align:'right'}); doc.text(eur(ab.summeVoraus),440,y,{align:'right'}); doc.text(eur(ab.summeSaldo),540,y,{align:'right'});
  pdfWasserzeichen(doc); /* US-40: Vorschau bis Freischaltung */
  doc.save("Eigentuemer-Uebersicht.pdf");
  showBackupHinweis();
}
