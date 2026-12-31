/* core.js – Zustand, Store und Persistenz (US-33b, US-38).
   Geladen NACH calc.js und VOR dem View-Skript in index.html. Kein DOM-Zugriff.
   Persistenz meldet Erfolg/Fehler über onPersist(listener); die Statusanzeige übernimmt das View. */

/* ---------- In-Memory-State ---------- */
const state = {
  /* Ralf-Vorgabe 2026-08-03: reale Koeln-Adresse (Stadtteil Lindenthal, vorher Muenster) statt
     fiktiver Musterstadt, damit der Mietspiegel-Reiter (Debug) die Adresse geocoden und direkt den
     Vergleich zeigen kann. Universitaetsstrasse 14 liegt an der Universitaet zu Koeln (Lindenthal)
     - eine institutionelle, keine private Adresse. Gilt nur fuer frische Sitzungen - bestehende
     localStorage-Staende behalten ihre Adresse. */
  objekt: { addr:"Universitätsstraße 14, 50939 Köln", von:"2025-01-01", bis:"2025-12-31", co2Denkmal:false, co2ProzentOverride:"" },
  einheiten: [
    { id:1, name:"EG links", flaeche:70, personen:2, mv:[
      { mieter:"Mieter 1", von:"2025-01-01", bis:"2025-12-31", vmonat:150, vmonate:12, vjahr:1800, einmal:0, voraus:1800, grundmiete:800, stellAnzahl:1, stellPreis:40, bezahlt:{}, vertragGrundmiete:760, vertragNK:140, letzteAnpassung:"2025-09-01", naechsteAnpassung:"2026-09-01", chronik:[{datum:"2025-09-01",text:"Indexmiete +5 % (Grundmiete 760 → 800 €)"}] }
    ]},
    { id:2, name:"1. OG", flaeche:85, personen:3, mv:[
      { mieter:"Mieter 2", von:"2025-01-01", bis:"2025-08-31", vmonat:175, vmonate:8, vjahr:1400, einmal:0, voraus:1400, grundmiete:950, stellAnzahl:0, stellPreis:40, bezahlt:{} },
      { mieter:"Mieter 3",  von:"2025-10-01", bis:"2025-12-31", vmonat:175, vmonate:3, vjahr:525,  einmal:0, voraus:525, grundmiete:980, stellAnzahl:1, stellPreis:40, bezahlt:{} }
    ]},
    { id:3, name:"2. OG", flaeche:60, personen:1, mv:[
      { mieter:"Mieter 4", von:"2025-01-01", bis:"2025-12-31", vmonat:125, vmonate:12, vjahr:1500, einmal:0, voraus:1500, grundmiete:650, stellAnzahl:0, stellPreis:40, bezahlt:{} }
    ]}
  ],
  kosten: [
    { bez:"Grundsteuer",            betrag:1200, schluessel:"flaeche" },
    { bez:"Wasser / Abwasser",      betrag:1600, schluessel:"person"  },
    { bez:"Müllbeseitigung",        betrag:900,  schluessel:"einheit" },
    { bez:"Gebäudeversicherung",    betrag:600,  schluessel:"flaeche" },
    { bez:"Beleuchtung / Allgemeinstrom", betrag:300, schluessel:"flaeche" },
    { bez:"Hauswart",               betrag:1200, schluessel:"flaeche" },
    { bez:"Heizung & Warmwasser (Messdienst)", betrag:4800, schluessel:"flaeche" },
    /* US-05/06/07: fossiler Heizblock mit CO2-Angaben von der Brennstoffrechnung (Demo). */
    { bez:"Heizung (Erdgas)", typ:"heizung", energieart:"erdgas_kwh", einheit:"kWh", heizwert:1, menge:30000, preis:0.12, betrag:3600, schluessel:"flaeche", co2Kg:6030, co2Kosten:330 }
  ],
  /* US-130: Sonstige, nicht umlagefähige Ausgaben (z. B. Investitionen wie eine Wärmepumpe) –
     eigene Liste, getrennt von state.kosten, fließt NICHT in nkObjektAbrechnung ein. */
  ausgaben: [],
  zahlung:{ frist:"14 Tage nach Zugang", iban:"DE36 0000 0000 0000 0000 00", bic:"", empfaenger:"M. Vermieter", anschrift:"Musterstraße 12, 12345 Musterstadt" },
  abrechnungStatus:"inArbeit"
};
/* US-30: mehrere Objekte im Speicher; `state` ist immer das aktive Objekt */
let objekte = [], aktivIdx = 0;
const STORAGE_KEY="nekofix-state-v1";

/* ---------- US-34: dünne Zustands-Schicht (Store) ----------
   Einziger Ort, der tief in `state` schreibt, und löst zentral über commit() das
   Speichern aus. Rendering bleibt in der UI-Schicht (Handler rufen renderX()). */
function neuesMv(){ return {mieter:"Neuer Mieter",von:state.objekt.von,bis:state.objekt.bis,laeuft:true,vmonat:0,vmonate:12,vjahr:0,einmal:0,voraus:0,grundmiete:0,stellAnzahl:0,stellPreis:0,bezahlt:{}}; }
const store = {
  // Lesezugriffe
  mv(ei,mi){ return state.einheiten[ei].mv[mi]; },
  kosten(idx){ return state.kosten[idx]; },
  // Objekt
  setObjektFeld(field,val){ state.objekt[field]=val; commit(); },
  /* US-111: Termine & Wartung (objektbezogen). "naechster" = nächster Stichtag (ISO), intervallMonate=0 = einmalig. */
  addTermin(t){ if(!state.objekt.termine) state.objekt.termine=[];
    const id=state.objekt.termine.reduce((m,x)=>Math.max(m,x.id||0),0)+1;
    state.objekt.termine.push(Object.assign({ bez:'', art:'sonstiges', intervallMonate:0, naechster:'', zeit:'', notiz:'', erledigt:false, icsVerschickt:false }, t, { id:id })); commit(); },
  removeTermin(id){ state.objekt.termine=(state.objekt.termine||[]).filter(t=>t.id!==id); commit(); },
  setTerminFeld(id,field,val){ const t=(state.objekt.termine||[]).find(x=>x.id===id); if(t){ t[field]=val; commit(); } },
  /* „Erledigt": togglet nur den Status geplant/erledigt (kein Löschen; Löschen nur via ×). */
  toggleTerminErledigt(id){ const t=(state.objekt.termine||[]).find(x=>x.id===id); if(t){ t.erledigt=!t.erledigt; commit(); } },
  /* US-118 AC-2b: einheitlicher Ankündigungs-Speicher (Stichtag-keyed). entry=null -> löschen. */
  setAnk(ei,mi,stichtag,entry){ const m=state.einheiten[ei].mv[mi]; if(!m.ankuendigungen)m.ankuendigungen={};
    if(entry) m.ankuendigungen[stichtag]=entry; else delete m.ankuendigungen[stichtag]; commit(); },
  /* US-111: Ankündigung einer KOMMENDEN Index-Mieterhöhung (Vorab, ohne Snapshot) aus Termine-Reiter
     bzw. Vertragsteil merken; der nächste Stichtag rückt dadurch nach. Schreibt in die vereinte Map. */
  setMhAngekuendigt(ei,mi,datum,checked){ this.setAnk(ei,mi,datum, checked?{verschicktAm:"", typ:"Index"}:null); },
  setZahlungFeld(field,val){ if(!state.zahlung) state.zahlung={}; state.zahlung[field]=val; commit(); }, /* US-51 */
  /* Techem-Import 2026-07-11: Vermieter-Felder, die aus einer Techem-Abrechnung vorgeschlagen
     wurden, aber noch nicht bestätigt sind (WISO-Stil blaues Eck, s. .vorschlag-tri). */
  setZahlungVorschlagFeld(field,val){ if(!state.zahlung) state.zahlung={}; if(!state.zahlung.vorschlag) state.zahlung.vorschlag={}; state.zahlung.vorschlag[field]=val; commit(); },
  /* US-192: nur noch „inArbeit" oder „abgeschlossen" (mit Datum); ältere „Vorabzüge" gelten als in Arbeit */
  setAbrechnungStatus(val,datum){ state.abrechnungStatus=val; if(val==='abgeschlossen') state.objekt.abgeschlossenAm=datum; else delete state.objekt.abgeschlossenAm; commit(); },
  // Einheiten
  /* US-150: Buchung der Jahresliste ändern (null entfernt das Feld) bzw. Beleg von Hand zuordnen. */
  setUmsatzFeld(id,field,val){ const u=(state.objekt.umsaetze||[]).find(x=>x.id===id); if(!u) return; if(val===null) delete u[field]; else u[field]=val; commit(); },
  /* US-149: Aufgabenliste am Objekt (reist mit der Objektdatei mit, Rückgängig inklusive). */
  addAufgaben(neue){ if(!neue.length) return; state.objekt.aufgaben=nkAufgabenErgaenzen(state.objekt.aufgaben,neue); commit(); },
  setAufgabeErledigt(id,val){ const a=(state.objekt.aufgaben||[]).find(x=>x.id===id); if(a){ a.erledigt=!!val; commit(); } },
  removeErledigteAufgaben(ids){ state.objekt.aufgaben=(state.objekt.aufgaben||[]).filter(a=>!ids.includes(a.id)); if(!state.objekt.aufgaben.length) delete state.objekt.aufgaben; commit(); },
  addEinheit(){ const name=nkNaechsteEinheitName(state.einheiten.map(e=>e.name)); const id=state.einheiten.reduce((m,e)=>Math.max(m,e.id||0),0)+1; state.einheiten.push({ id, name, flaeche:0, personen:1, mv:[neuesMv()] }); commit(); },
  moveEinheit(von,nach){ state.einheiten=nkArrMove(state.einheiten, von, nach); commit(); }, /* US-184 */
  removeEinheit(ei){ if(state.einheiten.length>1){ state.einheiten.splice(ei,1); commit(); } },
  /* nkParseBetrag statt (+val): flaeche/unbeheizt zeigen seit US-121-Nachschliff die Einheit (z.B.
     "70 m²") im Feld selbst – (+val) würde daran (NaN) scheitern, nkParseBetrag ist tolerant. */
  setEinheitFeld(ei,field,val){ state.einheiten[ei][field] = field==='name'?val:nkParseBetrag(val); commit(); },
  /* Ralf-Vorgabe 2026-07-10 (Rauchwarnmelder): rohe Feldwerte (Datum) auf der Einheit setzen, OHNE
     nkParseBetrag – das würde ein ISO-Datum wie "2026-07-10" als Zahl fehlinterpretieren. */
  setEinheitDatum(ei,field,val){ state.einheiten[ei][field] = val; commit(); },
  /* Ralf-Vorgabe 2026-07-13: Fläche (u. ä.) aus Techem-Import, noch nicht bestätigt (WISO-Stil
     blaues Eck, wie setKostenVorschlagFeld/setZahlungVorschlagFeld). */
  setEinheitVorschlagFeld(ei,field,val){ const e=state.einheiten[ei]; if(!e.vorschlag) e.vorschlag={}; e.vorschlag[field]=val; commit(); },
  // Mietverhältnisse
  removeMv(ei,mi){ const mv=state.einheiten[ei].mv; if(mv.length>1){ this._verweiseLoesen('mieter', mv[mi].id); mv.splice(mi,1); commit(); } },
  setMvFeld(ei,mi,field,val){ state.einheiten[ei].mv[mi][field]=val; commit(); },
  setVorausAb(ei,mi,liste){ nkVorausAendern(state.einheiten[ei].mv[mi], liste, state.objekt); commit(); }, /* US-64 */
  setMieteAb(ei,mi,liste){ nkMieteAendern(state.einheiten[ei].mv[mi], liste); commit(); }, /* US-185 */
  setMvNum(ei,mi,field,val){ state.einheiten[ei].mv[mi][field]=+val; commit(); },
  setVertragFeld(ei,mi,field,val,num){ state.einheiten[ei].mv[mi][field]= num?(+val):val; commit(); },
  setBezahlt(ei,mi,key,checked){ const m=state.einheiten[ei].mv[mi]; if(!m.bezahlt)m.bezahlt={}; m.bezahlt[key]=checked; commit(); },
  setErhalten(ei,mi,key,val){ const m=state.einheiten[ei].mv[mi]; if(!m.erhalten)m.erhalten={}; m.erhalten[key]=+val||0; commit(); }, /* US-74 */
  /* UX-Review 2026-07-15 (Kano, blaue Ecke): CSV-Import hat auf einen bereits erfassten Monatswert
     aufaddiert – der Monat trägt bis zur Bestätigung ein Vorschlag-Flag (WISO-Stil blaues Eck,
     wie setKostenVorschlagFeld). val=false räumt Flag und leere Map wieder ab. */
  /* US-179: Zahlung vom Konto einem anderen Mietmonat zuordnen (ein Schritt für „Rückgängig“) */
  setZahlungMonat(ei,mi,eintrag,monat){ const m=state.einheiten[ei].mv[mi], e=(state.objekt.gebucht||[])[eintrag]; if(!e) return; const w=k=>nkErhaltenAm(m,k), alt=e.monat, a=nkCentRund(w(alt)-e.betrag), n=nkCentRund(w(monat)+e.betrag);
    if(!m.erhalten) m.erhalten={}; m.erhalten[alt]=a; m.erhalten[monat]=n; if(m.erhaltenVorschlag){ delete m.erhaltenVorschlag[alt]; delete m.erhaltenVorschlag[monat]; if(!Object.keys(m.erhaltenVorschlag).length) delete m.erhaltenVorschlag; } e.monat=monat; commit(); },
  /* US-190: Einmalzahlungen und abgeschlossene Monate */
  setSonder(ei,mi,liste){ nkSonderSetzen(state.einheiten[ei].mv[mi], liste); commit(); },
  zahlungAlsSonder(ei,mi,eintrag,art){ const e=(state.objekt.gebucht||[])[eintrag]; if(!e) return; nkSonderAusBuchung(state.einheiten[ei].mv[mi], e, art); commit(); },
  removeSonder(ei,mi,id){ nkSonderEntfernen(state.einheiten[ei].mv[mi], id, state.objekt.gebucht); commit(); },
  zahlungIstMiete(eintrag){ const e=(state.objekt.gebucht||[])[eintrag]; if(e){ e.mieteOk=true; commit(); } },
  setZahlZu(liste,monat){ liste.forEach(m=>{ if(monat) m.zahlZu=monat; else delete m.zahlZu; }); commit(); },
  setErhaltenVorschlag(ei,mi,key,val){ const m=state.einheiten[ei].mv[mi]; if(!m.erhaltenVorschlag) m.erhaltenVorschlag={};
    if(val) m.erhaltenVorschlag[key]=true; else delete m.erhaltenVorschlag[key];
    if(!Object.keys(m.erhaltenVorschlag).length) delete m.erhaltenVorschlag; commit(); },
  setSollSnap(ei,mi,key,val){ const m=state.einheiten[ei].mv[mi]; if(!m.sollSnap)m.sollSnap={}; m.sollSnap[key]=+val||0; commit(); }, /* US-74: Soll bei bezahltem Monat einfrieren */
  clearSollSnap(ei,mi,key){ const m=state.einheiten[ei].mv[mi]; if(m.sollSnap&&key in m.sollSnap){ delete m.sollSnap[key]; commit(); } }, /* US-74: Einfrieren aufheben (z. B. beim Ent-Haken von „geprüft") */
  // Chronik
  /* Ralf-Vorgabe 2026-07-07: Chronik-Eintrag mit denselben Feldern wie ein Wartungstermin
     (Zeit/Rubrik/Intervall/angekündigt) – 1:1-Feldparität mit der Termine-Zeile (view-termine.js). */
  addChronik(ei,mi){ const m=state.einheiten[ei].mv[mi]; if(!m.chronik)m.chronik=[]; m.chronik.push({datum:state.objekt.von||'',text:'',zeit:'',art:'sonstiges',intervallMonate:0,angekuendigt:false}); commit(); },
  removeChronik(ei,mi,ci){ state.einheiten[ei].mv[mi].chronik.splice(ci,1); commit(); },
  setChronikFeld(ei,mi,ci,field,val){ const m=state.einheiten[ei].mv[mi]; if(!m.chronik)m.chronik=[]; m.chronik[ci][field]=val; commit(); },
  // Kosten
  addKosten(bez){ if(!state.kosten.some(k=>k.bez===bez)) state.kosten.push({bez, betrag:0, schluessel:nkVorschlagSchluessel(bez)}); commit(); },
  /* Kostenart oben in die Rubrik „Betriebskosten" einfügen (sofort sichtbar; per Drag verschiebbar). */
  addKostenOben(bez){ bez=String(bez||'').trim(); if(!bez || state.kosten.some(k=>k.bez===bez)) return;
    const id=state.kosten.reduce((m,k)=>Math.max(m,k.id||0),0)+1;
    state.kosten.unshift({ id:id, bez:bez, betrag:0, schluessel:nkVorschlagSchluessel(bez), rubrik:'Betriebskosten' }); commit(); },
  addKostenPos(pos){ state.kosten.push(pos); commit(); }, /* US-05: vollständige Position (z. B. Heizblock) */
  removeKosten(idx){ this._verweiseLoesen('kosten', (state.kosten[idx]||{}).id); state.kosten.splice(idx,1); commit(); },
  /* US-171: IDs werden nach dem Löschen neu vergeben – Verweise lösen, sonst hingen alte Zahlungen an einer fremden Position. */
  _verweiseLoesen(art,id){ if(id==null) return; const o=state.objekt, k=nkGebucht(o, state.kosten).filter(e=>!(e.art===art&&e.id===id)); if(o.gebucht) o.gebucht=k;
    (o.umsaetze||[]).forEach(u=>{ if(u.pos&&u.pos.art===art&&u.pos.id===id) delete u.pos; });
    if(art==='kosten') (o.erstattungen||[]).forEach(e=>{ if(e.kostenId===id) delete e.kostenId; });
    if(o.aufgaben) o.aufgaben=o.aufgaben.filter(a=>!(a.ziel&&a.ziel.art===art&&a.ziel.id===id)); },
  /* US-170: Position in eine andere überführen: Belege, Bankregeln und Buchungen ziehen mit, der Betrag des Ziels bleibt. */
  kostenZusammenfuehren(von,ziel){ const a=state.kosten[von], z=state.kosten[ziel], o=state.objekt; if(!a||!z||a===z) return;
    if((a.belege||[]).length){ z.belege=(z.belege||[]).concat(a.belege); z.verfuegbar='vorhanden'; }
    if(a.notiz) z.notiz=z.notiz?(z.notiz+' · '+a.notiz):a.notiz;
    const alt=String(a.bez||'').trim(), neu=String(z.bez||'').trim();
    if(alt && neu && alt!==neu){ if(o.importRegeln) o.importRegeln=nkRegelKostenartUmbenennen(o.importRegeln, alt, neu); }
    (o.umsaetze||[]).forEach(u=>{ if(u.pos&&u.pos.art==='kosten'&&u.pos.id===a.id) u.pos={art:'kosten',id:z.id}; });
    (o.gebucht||[]).forEach(e=>{ if(e.art==='kosten'&&e.id===a.id){ e.id=z.id; e.bez=String(z.bez||'').trim(); if(z.techem) e.ohneBetrag=true; } });
    (o.erstattungen||[]).forEach(e=>{ if(e.kostenId===a.id) e.kostenId=z.id; });
    (o.aufgaben||[]).forEach(t=>{ if(t.ziel&&t.ziel.art==='kosten'&&t.ziel.id===a.id) t.ziel={art:'kosten',id:z.id}; });
    state.kosten.splice(von,1); commit(); },
  setKostenFeld(idx,field,val){ if(NK_BETRAG_MERKER.includes(field)) throw new Error('„'+field+'“ nur über setKostenBetrag/betragBestaetigen ändern (US-172)'); state.kosten[idx][field]=val; commit(); },
  /* US-172: einziger Weg, den Betrag einer Kostenart zu ändern. quelle: hand | zahlung | beleg | techem (s. nkBetragSetzen). */
  setKostenBetrag(idx,val,quelle,opts){ const k=state.kosten[idx]; nkBetragSetzen(k,val,quelle,opts);
    if(quelle==='techem') (state.objekt.gebucht||[]).forEach(e=>{ if(e.art==='kosten'&&e.id===k.id) e.ohneBetrag=true; }); /* früher eingelesene Zahlungen stecken nicht mehr im Betrag */
    commit(); },
  betragBestaetigen(idx){ nkBetragBestaetigen(state.kosten[idx]); commit(); },
  /* „Der Betrag stimmt so“: Abweichung von den Zahlungen gilt als bewusst erfasster Handteil. */
  betragAlsRichtigMerken(idx,rest){ const k=state.kosten[idx]; nkBetragSetzen(k,k.betrag,'zahlung',{sockel:rest,pruefen:false}); k.doppeltOk=true; commit(); },
  setKostenVerbrauch(idx,einheitId,val){ const k=state.kosten[idx]; if(!k.verbrauch) k.verbrauch={}; if(val==null) delete k.verbrauch[einheitId]; else k.verbrauch[einheitId]=+val||0; commit(); }, /* US-57; null = nicht erfasst (US-124) */
  /* Ralf-Vorgabe 2026-07-13: Gesamtmenge (schluessel="verbrauch") aus Techem-Import, noch nicht
     bestätigt (WISO-Stil blaues Eck, wie setZahlungVorschlagFeld). */
  setKostenVorschlagFeld(idx,field,val){ const k=state.kosten[idx]; if(!k.vorschlag) k.vorschlag={}; k.vorschlag[field]=val; commit(); },
  setKostenart(idx,val){ const k=state.kosten[idx]; k.bez=val; k.schluessel=nkVorschlagSchluessel(val); k.vorsteuer=nkVorschlagVorsteuer(val); commit(); },
  resetKostenSchluessel(idx){ const k=state.kosten[idx]; k.schluessel=nkVorschlagSchluessel(k.bez); commit(); },
  // Rubriken (US-89): objekt-eigene, geordnete Liste; Zuordnung über k.rubrik (Name)
  addRubrik(name){ name=String(name||'').trim(); if(!name) return; ensureRubrikenMaterialisiert(); if(state.objekt.rubriken.indexOf(name)<0){ state.objekt.rubriken.push(name); commit(); } },
  renameRubrik(alt,neu){ neu=String(neu||'').trim(); if(!neu||neu===alt) return; ensureRubrikenMaterialisiert(); const i=state.objekt.rubriken.indexOf(alt); if(i<0 || state.objekt.rubriken.indexOf(neu)>=0) return; state.objekt.rubriken[i]=neu; state.kosten.forEach(k=>{ if(k.rubrik===alt) k.rubrik=neu; }); commit(); },
  deleteRubrik(name){ ensureRubrikenMaterialisiert(); if(state.kosten.some(k=>k.rubrik===name)) return; /* nur leere Rubriken löschen */ state.objekt.rubriken=state.objekt.rubriken.filter(r=>r!==name); commit(); },
  moveRubrik(from,to){ ensureRubrikenMaterialisiert(); state.objekt.rubriken=nkArrMove(state.objekt.rubriken, from, to); commit(); },
  /* US-89 Phase 2: Kostenposition (per id) verschieben – Rubrik setzen und vor das Ziel (id)
     einsortieren; zielId null => ans Ende der Rubrik. Drag & Drop in der Kostenliste. */
  moveKosten(dragId,zielId,rubrik){ ensureRubrikenMaterialisiert(); if(rubrik!=null && rubrik!==''){ const d=state.kosten.find(k=>k.id===dragId); if(d) d.rubrik=rubrik; } state.kosten=nkListeEinsortieren(state.kosten, dragId, zielId); commit(); },
  // Sonstige Ausgaben, nicht umlagefähig (US-130)
  ausgabe(idx){ return state.ausgaben[idx]; },
  addAusgabe(){ if(!state.ausgaben) state.ausgaben=[]; state.ausgaben.push(nkAusgabeNeu(objektJahr(snapshot()))); commit(); },
  /* Für den CSV-Import (US-130): vollständige, bereits befüllte Position anlegen (vgl. addKostenPos). */
  addAusgabePos(pos){ if(!state.ausgaben) state.ausgaben=[]; state.ausgaben.push(pos); commit(); },
  removeAusgabe(idx){ this._verweiseLoesen('ausgabe', (state.ausgaben[idx]||{}).id); state.ausgaben.splice(idx,1); commit(); },
  setAusgabeFeld(idx,field,val){ state.ausgaben[idx][field]=val; commit(); },
  setAusgabeBetrag(idx,val){ state.ausgaben[idx].betrag=+val||0; commit(); },
  // Belege (US-131): art='kosten'|'ausgabe' – dieselbe kleine API für beide Positionsarten.
  _belegListe(art,idx){ const pos=art==='kosten'?state.kosten[idx]:state.ausgaben[idx]; if(!pos) return null; if(!pos.belege) pos.belege=[]; return pos; },
  addBeleg(art,idx,beleg){ const pos=this._belegListe(art,idx); if(!pos) return; pos.belege.push(beleg); this._betragNachBelegen(pos); commit(); },
  removeBeleg(art,idx,belegIdx){ const pos=this._belegListe(art,idx); if(!pos) return; pos.belege.splice(belegIdx,1); this._betragNachBelegen(pos); commit(); },
  /* US-151: Betrag, der aus den Belegen stammt, folgt ihrer Summe – bis er von Hand oder per Kontoauszug gesetzt wird. */
  _betragNachBelegen(pos){ if(!pos.betragAusBeleg) return; nkBetragSetzen(pos, nkBelegSumme(pos.belege), 'beleg'); if(!pos.belege.length && pos.vorschlag) delete pos.vorschlag.betrag; },
  /* US-151: aus dem Beleg gelesene Werte setzen; unbestätigt = blaue Ecke. */
  /* Eingabe von Hand: Vorschlag ist erledigt; beim einzigen Beleg der Position die Angabe gleich mitkorrigieren. */
  bestaetigePosWert(art,idx,feld,val){ const pos=this._belegListe(art,idx); if(!pos) return;
    if(pos.vorschlag){ delete pos.vorschlag[feld]; if(!Object.keys(pos.vorschlag).length) delete pos.vorschlag; }
    if(val!==undefined){ if(feld==='betrag') nkBetragSetzen(pos, val, 'hand');
      /* US-157: der Belegbetrag bleibt stehen, sonst fiele eine Abweichung nie auf */ const bf={datum:'belegdatum',dienstleister:'lieferant'}[feld], b=pos.belege.length===1?pos.belege[0]:null; if(bf && b && b[bf]!==undefined) b[bf]=val; }
    commit(); },
  setBelegBetrag(art,idx,belegIdx,val){ const pos=this._belegListe(art,idx); if(pos&&pos.belege[belegIdx]){ pos.belege[belegIdx].betrag=val; commit(); } },
  // US-139: Papierkorb-Einträge (gelöschte Belege/Mieterdokumente) je Jahrgang.
  addPapierkorb(e){ if(!state.papierkorb) state.papierkorb=[]; state.papierkorb.push(e); commit(); },
  removePapierkorb(id){ state.papierkorb=(state.papierkorb||[]).filter(e=>e.id!==id); commit(); },
  leerePapierkorb(){ state.papierkorb=[]; commit(); },
  toggleSchlussrechnung(art,idx,belegIdx){ const pos=this._belegListe(art,idx); if(!pos||!pos.belege[belegIdx]) return; pos.belege[belegIdx].schlussrechnung=!pos.belege[belegIdx].schlussrechnung; commit(); }
};
/* US-89: beim ersten Rubriken-Eingriff materialisieren – die effektive Liste am Objekt festschreiben
   und jede Position auf ihre aktuelle (vorgeschlagene) Rubrik festlegen, damit Umbenennen/Umordnen
   stabil bleibt (Positionen ohne explizite Rubrik würden sonst dem Vorschlag „weglaufen"). */
function ensureRubrikenMaterialisiert(){
  if(!state.objekt) return;
  if(!Array.isArray(state.objekt.rubriken) || !state.objekt.rubriken.length){
    state.objekt.rubriken = nkRubrikenListe(state.objekt, state.kosten);
  }
  state.kosten.forEach(k=>{ if(!k.rubrik) k.rubrik=nkRubrik(k); });
}

/* ---------- Persistenz (US-27 / US-30) ---------- */
function ensureIds(){
  let max=0; const bump=o=>{ if(o.id&&o.id>max)max=o.id; };
  /* US-163: IDs ausgezogener Mieter (Mieterwechsel, Übergabewerte) nie neu vergeben, auch wenn sie im Jahrgang fehlen. */
  state.einheiten.forEach(e=>{ const w=e.wechsel||{}; [w.altId,w.neuId,...Object.keys((e.protokoll&&e.protokoll.ueb)||{})].forEach(id=>bump({id:Math.round(+id)||0})); });
  state.einheiten.forEach(e=>{bump(e);(e.mv||[]).forEach(bump);}); state.kosten.forEach(bump); (state.ausgaben||[]).forEach(bump);
  const set=o=>{ if(!o.id) o.id=++max; };
  state.einheiten.forEach(e=>{set(e);(e.mv||[]).forEach(set);}); state.kosten.forEach(set); (state.ausgaben||[]).forEach(set);
  /* US-148: Vorsteuersatz schon beim Laden ergänzen – bisher tat das erst renderKosten(), wodurch ohne Eingabe „Ungespeicherte Änderungen" erschien. */
  state.kosten.forEach(k=>{ if(k.typ!=='heizung' && k.vorsteuer===undefined) k.vorsteuer=nkVorschlagVorsteuer(k.bez); });
  ensureObjektId();
}
/* Ralf-Vorgabe 2026-07-08 (Datenablage v2): stabile, GLOBAL (über alle objekte[] hinweg) eindeutige
   Objekt-ID – Basis für den eigenen Dokumenten-Stammordner je Objekt (siehe docs.js). Eigener
   Zähler, unabhängig von den objektINTERNEN IDs oben (Einheiten/MV/Kosten sind pro Objekt
   eindeutig, die Objekt-ID muss es über ALLE gespeicherten Objekte hinweg sein). */
function ensureObjektId(){
  if(!state.objekt || state.objekt.id) return;
  state.objekt.id=naechsteObjektId();
}
/* Liefert eine frische, noch nirgends vergebene Objekt-ID – für "Speichern unter" (US-91/US-84),
   das bewusst eine NEUE, eigenständige Identität erzeugt (Fork: Ausgangsobjekt bleibt unverändert
   erhalten, siehe speichernUnter() in view-shell.js). Berücksichtigt auch state.objekt.id, falls
   das aktive Objekt noch nicht in objekte[] committet ist (frisch angelegt, vor dem ersten saveState). */
function naechsteObjektId(){
  let max=0; objekte.forEach(d=>{ if(d && d.objekt && d.objekt.id>max) max=d.objekt.id; });
  if(state.objekt && state.objekt.id>max) max=state.objekt.id;
  return max+1;
}
/* aktives Objekt als reine Daten herausziehen / in `state` laden */
function snapshot(){ return { objekt:state.objekt, einheiten:state.einheiten, kosten:state.kosten, ausgaben:state.ausgaben||[], papierkorb:state.papierkorb||[], zahlung:state.zahlung, abrechnungStatus:state.abrechnungStatus, vorjahr:!!state.vorjahr }; }
function ladeDaten(d){ state.objekt=d.objekt; state.einheiten=d.einheiten||[]; state.kosten=d.kosten||[]; state.ausgaben=d.ausgaben||[]; state.papierkorb=d.papierkorb||[]; /* US-139 */ state.zahlung=d.zahlung||{}; state.abrechnungStatus=d.abrechnungStatus||"inArbeit"; state.vorjahr=!!d.vorjahr; if(state.objekt && !state.objekt.name) state.objekt.name=state.objekt.addr||""; /* US-65: Objektname aus Adresse vorbelegen, danach stabil */ migriereAnkuendigungen(); }
/* US-118 AC-2b: beim Laden die drei Alt-Speicher (mhAngekuendigt, stafAngekuendigt,
   idxAnpassungen[].angekuendigt/ankSnapshot) in die vereinte per-MV-Map `ankuendigungen` falten
   und die Alt-Felder entfernen. Idempotent (nkMigrateAnkuendigungen), verlustfrei. */
function migriereAnkuendigungen(){ state.einheiten.forEach(e=>(e.mv||[]).forEach(m=>{
  const map=nkMigrateAnkuendigungen(m); if(Object.keys(map).length) m.ankuendigungen=map; else delete m.ankuendigungen;
  delete m.mhAngekuendigt; delete m.stafAngekuendigt;
  (m.idxAnpassungen||[]).forEach(a=>{ if(a){ delete a.angekuendigt; delete a.ankSnapshot; } });
})); }
/* Neues, leeres Objekt. Seit US-141 hat jedes Objekt seinen eigenen Objektordner (docs.js); das
   frühere Kennzeichen dokAblageVersion entfiel. */
function makeFreshDaten(){ const von="2025-01-01", bis="2025-12-31"; return {
  objekt:{ addr:"Neues Objekt", name:"Neues Objekt", von, bis },
  einheiten:[{ id:1, name:"EG", flaeche:0, personen:1, mv:[{ mieter:"Mieter 1", von, bis, vmonat:0, vmonate:12, vjahr:0, einmal:0, voraus:0, grundmiete:0, stellAnzahl:0, stellPreis:0, bezahlt:{} }] }],
  kosten:[],
  ausgaben:[],
  zahlung:{ frist:"14 Tage nach Zugang", iban:"", bic:"", empfaenger:"", anschrift:"" },
  abrechnungStatus:"inArbeit"
}; }
function objektJahr(d){ const v=d&&d.objekt&&(d.objekt.von||d.objekt.bis); const m=String(v||'').match(/^(\d{4})/); return m?m[1]:''; }
/* US-65: Objekt-/Dateiname (name), nicht das Live-Adressfeld. Fallback: Adresse, dann „Objekt N". */
function objName(d,i){ return (d&&d.objekt&&String((d.objekt.name||d.objekt.addr)||"").trim())||("Objekt "+(i+1)); }
/* Kombiniertes Label (Name + Jahr) – wird noch für „Objekt öffnen…" und „Zuletzt verwendet" genutzt.
   Der Header-Titel selbst trennt Name und Jahr seit 2026-07-10 in zwei eigene Felder (view-shell.js). */
function objektZeitraum(d){ const o=(d&&d.objekt)||{}; return nkZeitraumMonate(o.von,o.bis)||objektJahr(d); } /* US-192: Anzeige; Ordner, Belege und Freischaltung zählen weiter mit objektJahr */
function objektLabel(d,i){ const nm=objName(d,i); const j=objektZeitraum(d); return j?(nm+" · "+j):nm; }
function objSignatur(d){ const o=(d&&d.objekt)||{}; return [String(o.addr||"").trim(), o.von||"", o.bis||""].join("|"); }
/* US-38: Persistenz meldet Erfolg/Fehler über einen Listener; die DOM-Anzeige liegt im View. */
let _persistListener = null;
function onPersist(fn){ _persistListener = fn; }
/* US-84: Dokument-Modell – Signatur des zuletzt explizit gespeicherten Stands je Objekt
   (parallel zu `objekte`). Arbeitsstand wird weiter laufend in localStorage gehalten
   (Absturzschutz); „gespeichert" ist nur, was über markGespeichert() bestätigt wurde. */
let savedSigs = [];
/* Speicher: die zuletzt explizit gespeicherten Daten je Objekt (parallel zu savedSigs).
   Dient dem Verwerfen ungespeicherter Änderungen beim Objektwechsel (zurück auf den
   gespeicherten Stand). Wird mitpersistiert, damit „verwerfen" auch über einen Reload geht. */
let savedData = [];
/* US-91: Zuletzt verwendete Objekte (MRU) als Liste von Objekt-Signaturen, neueste zuerst, max 8.
   Persistiert, damit „Zuletzt verwendet" einen Reload übersteht. */
let mru = [];
function mruPush(sig){ if(!sig) return; mru = mru.filter(s => s !== sig); mru.unshift(sig); if(mru.length > 8) mru.length = 8; }
let _stateChangeListener = null;
function onStateChange(fn){ _stateChangeListener = fn; }
function notifyStateChange(){ if(_stateChangeListener) _stateChangeListener(); }
function aktSig(){ return nkSig(snapshot()); }
function istGespeichert(){ return savedSigs[aktivIdx] === aktSig(); }
/* US-173: Wann und in welchem Stand liegt ein Objekt zuletzt als Datei vor? Je Objekt und Jahr in diesem Browser gemerkt, damit
   der Sicherungshinweis jede Datei mitzählt: Objektordner, Einzeldatei, Gesamtsicherung und geöffnete Datei.
   „Gespeichert" (US-84) heißt dagegen nur: im Browser. */
const DATEISTAND_KEY="nekofix-dateistand-v1";
let _dateiStand=null;
function _dateiStandLaden(){ if(_dateiStand) return _dateiStand; let o=null; try{ o=JSON.parse(localStorage.getItem(DATEISTAND_KEY)); }catch(e){}
  if(o && typeof o==='object' && !Array.isArray(o)) return _dateiStand=o;
  _dateiStand={}; let alt=null; try{ alt=localStorage.getItem('nekofix-letzte-sicherung'); }catch(e){} /* bis US-173 gab es nur ein Datum für alle Objekte */
  if(alt){ objekte.forEach(d=>{ _dateiStand[_dateiStandKey(d)]={am:alt,sig:''}; }); _dateiStandSichern(); }
  return _dateiStand; }
function _dateiStandSichern(){ try{ localStorage.setItem(DATEISTAND_KEY, JSON.stringify(_dateiStand)); }catch(e){} }
function _dateiStandName(d){ return 'name:'+objName(d,0)+'|'+objektJahr(d); }
function _dateiStandKey(d){ const id=d&&d.objekt&&d.objekt.id; return id ? id+'|'+objektJahr(d) : _dateiStandName(d); }
function dateiStand(d){ const S=_dateiStandLaden(); return S[_dateiStandKey(d)]||S[_dateiStandName(d)]||null; }
function dateiStandMerken(d){ _dateiStandLaden()[_dateiStandKey(d)]={ am:new Date().toISOString(), sig:nkSig(d) }; _dateiStandSichern(); if(typeof sicherungBannerAuffrischen==='function') sicherungBannerAuffrischen(); }
function dateiStandVergessen(d){ const S=_dateiStandLaden(), k=_dateiStandKey(d); if(objekte.some(x=>_dateiStandKey(x)===k)) return; delete S[k]; delete S[_dateiStandName(d)]; _dateiStandSichern(); }
function markDateiGesichert(){ if(objekte.length) dateiStandMerken(snapshot()); }
function istDateiGesichert(){ const s=objekte.length?dateiStand(snapshot()):null; return !!s && s.sig===aktSig(); }
/* Teilen sich zwei Objekte ausnahmsweise ID und Jahr, zählt der gemerkte Stand nur bei exakt gleichem Inhalt. */
function ungesicherteObjekte(vorlagen){ const alle=objekte.map((d,i)=>i===aktivIdx?snapshot():d), anz={}; alle.forEach(d=>{ const k=_dateiStandKey(d); anz[k]=(anz[k]||0)+1; });
  return nkUngesichert(alle.map((d,i)=>{ const sig=nkSig(d); let st=dateiStand(d); if(st && anz[_dateiStandKey(d)]>1 && st.sig!==sig) st=null;
    return { name:objektLabel(d,i), sig, stand:st, unberuehrt:vorlagen.some(v=>nkObjektUnberuehrt(d,v)) }; }), new Date().toISOString(), 30); }
function markGespeichert(){ if(objekte.length){ objekte[aktivIdx]=snapshot(); savedSigs[aktivIdx]=aktSig(); savedData[aktivIdx]=nkClone(objekte[aktivIdx]); } saveState(); notifyStateChange(); }
/* Speicher: ungespeicherte Änderungen des aktiven Objekts verwerfen – zurück auf den zuletzt
   gespeicherten Stand (savedData). Ohne gespeicherten Stand (nie gespeichertes neues Objekt)
   bleibt der Arbeitsstand unverändert. */
function verwerfeAenderungen(){ if(savedData[aktivIdx]){ const d=nkClone(savedData[aktivIdx]); objekte[aktivIdx]=d; ladeDaten(d); ensureIds(); saveState(); notifyStateChange(); } }
/* US-91: aktuelles Objekt aus der Liste löschen. War es das letzte, wird ein frisches, leeres
   Objekt geladen. Hält alle Parallel-Listen (savedSigs/savedData) und die MRU konsistent. */
function deleteAktivesObjekt(){ if(!objekte.length) return;
  const sig = objSignatur(objekte[aktivIdx]), weg=objekte[aktivIdx];
  objekte.splice(aktivIdx,1); savedSigs.splice(aktivIdx,1); savedData.splice(aktivIdx,1);
  dateiStandVergessen(weg);
  mru = mru.filter(s => s !== sig);
  if(!objekte.length){ objekte=[makeFreshDaten()]; savedSigs=[]; savedData=[]; }
  aktivIdx = Math.max(0, Math.min(aktivIdx, objekte.length-1));
  ladeDaten(objekte[aktivIdx]); ensureIds();
  if(savedSigs.length!==objekte.length){ savedSigs = objekte.map(d=>nkSig(d)); }
  if(savedData.length!==objekte.length){ savedData = objekte.map(d=>nkClone(d)); }
  saveState(); notifyStateChange();
}
/* US-137: Schutz vor Datenverlust. _speicherSperre verhindert jedes Schreiben, solange der Stand
   nicht sicher überschrieben werden darf: 'fremdTab' (ein anderer Tab hat gespeichert),
   'neuereVersion' (gespeicherter Stand stammt aus einer neueren App-Version) oder
   'defektOhneKopie' (unlesbarer Stand konnte nicht gesichert werden). _ladeProblem beschreibt einen
   Fund beim Start für die Anzeige; _letzterSpeicherFehler den Fehlernamen (z. B. QuotaExceededError). */
const DEFEKT_KEY=STORAGE_KEY+"-defekt";
let _speicherSperre=null, _ladeProblem=null, _letzterSpeicherFehler=null;
function sperreSpeichern(grund){ if(!_speicherSperre) _speicherSperre=grund; }
function speicherSperre(){ return _speicherSperre; }
function ladeProblem(){ return _ladeProblem; }
function letzterSpeicherFehler(){ return _letzterSpeicherFehler; }
/* US-147: Solange die Frage beim ersten Start offen ist, wird nichts gespeichert – sonst gälte der
   Platzhalter nach einem Neuladen als vorhandenes Objekt und die Frage käme nie wieder. */
let _startwahlOffen=false, _letztesObjektUnklar=false;
function startwahlOffen(){ return _startwahlOffen; }
function startwahlBeginnen(){ _startwahlOffen=true; }
function startwahlAbschliessen(platzhalterVerwerfen){ _startwahlOffen=false;
  if(platzhalterVerwerfen){ objekte=[]; savedSigs=[]; savedData=[]; aktivIdx=0; } }
function letztesObjektUnklar(){ return _letztesObjektUnklar; }
function saveState(){ if(_startwahlOffen) return; let ok=true;
  if(_speicherSperre){ if(_persistListener) _persistListener(false); return false; }
  try{ if(objekte.length) objekte[aktivIdx]=snapshot(); localStorage.setItem(STORAGE_KEY, JSON.stringify({ schema:NK_SCHEMA_VERSION, objekte, aktivIdx, savedSigs, savedData, mru })); _letzterSpeicherFehler=null; }
  catch(e){ ok=false; _letzterSpeicherFehler=(e&&e.name)||'Fehler'; }
  if(_persistListener) _persistListener(ok); return ok; }
/* US-137: unlesbaren Stand vor dem Überschreiben unter DEFEKT_KEY sichern. Gelingt das nicht
   (z. B. Speicher voll), wird das Speichern gesperrt, damit der Rohstand erhalten bleibt. */
function _sichereDefektenStand(raw, grund){
  _ladeProblem={ art:'defekt', grund, raw };
  try{ localStorage.setItem(DEFEKT_KEY, raw); _ladeProblem.gesichert=true; }
  catch(e){ _ladeProblem.gesichert=false; sperreSpeichern('defektOhneKopie'); }
}
function loadState(){ let raw=null; try{ raw=localStorage.getItem(STORAGE_KEY); if(!raw) return false; const o=JSON.parse(raw);
    if(o && typeof o.schema==='number' && o.schema>NK_SCHEMA_VERSION){ /* US-137: neuerer Stand – nicht anfassen */
      _ladeProblem={ art:'neuereVersion', schema:o.schema }; sperreSpeichern('neuereVersion'); return false; }
    if(o && Array.isArray(o.objekte) && o.objekte.length){ _letztesObjektUnklar=!(Number.isInteger(o.aktivIdx) && o.aktivIdx>=0 && o.aktivIdx<o.objekte.length); objekte=nkDedupeObjekte(o.objekte); aktivIdx=Math.max(0,Math.min(o.aktivIdx||0, objekte.length-1));
      savedSigs = (Array.isArray(o.savedSigs) && o.savedSigs.length===objekte.length) ? o.savedSigs : []; /* US-84: vorhandene Speicherpunkte behalten (dirty übersteht Reload); sonst Baseline im Init */
      savedData = (Array.isArray(o.savedData) && o.savedData.length===objekte.length) ? o.savedData : []; /* Speicher: gespeicherte Daten je Objekt fürs Verwerfen; sonst Baseline im Init */
      mru = Array.isArray(o.mru) ? o.mru : []; /* US-91: Zuletzt verwendet */
      ladeDaten(objekte[aktivIdx]); return true; }
    if(o && Array.isArray(o.einheiten)){ objekte=[o]; aktivIdx=0; savedSigs=[]; savedData=[]; ladeDaten(o); return true; } /* Migration: altes Einzelformat */
    _sichereDefektenStand(raw, 'unbekannte Struktur'); return false; }
  catch(e){ if(raw) _sichereDefektenStand(raw, (e&&e.message)||'nicht lesbar'); return false; } }
/* US-137: alle Objekte gelten als Datei gesichert (nach „Alle Objekte sichern"). */
function markAlleDateiGesichert(){ if(!objekte.length) return; objekte[aktivIdx]=snapshot(); objekte.forEach(dateiStandMerken); }
/* ---------- US-136: Briefkopf (Logo + Textvorlagen) ----------
   Bewusst GETRENNT vom objektbezogenen `state`/`objekte[]` gespeichert (eigener localStorage-Key,
   analog zu NAV_KEY/DOK_KEY in view-shell.js/docs.js): Logo und Textvorlagen gelten für ALLE
   Objekte gleich, nicht pro Objekt wie state.zahlung. `texte` hält nur vom Nutzer geänderte
   Bausteine (Key -> Text); fehlt ein Key, gilt der Standard aus NK_BRIEFKOPF_TEXTE (calc.js). */
const BRIEFKOPF_KEY="nekofix-briefkopf-v1";
let briefkopf={ logo:null, logoW:0, logoH:0, texte:{} };
function loadBriefkopf(){ try{ const raw=localStorage.getItem(BRIEFKOPF_KEY); if(!raw) return;
  const o=JSON.parse(raw); briefkopf={ logo:o.logo||null, logoW:+o.logoW||0, logoH:+o.logoH||0, texte:(o.texte&&typeof o.texte==='object')?o.texte:{} }; }catch(e){} }
function saveBriefkopf(){ try{ localStorage.setItem(BRIEFKOPF_KEY, JSON.stringify(briefkopf)); }catch(e){} }
/* Effektiver Text eines Bausteins: nutzerdefiniert, falls vorhanden (auch leerer String zählt als
   bewusste Entscheidung), sonst der Standard. */
function briefkopfText(key){ const t=briefkopf.texte[key]; return (t!=null) ? t : nkBriefkopfStandard(key); }
function briefkopfIstStandard(key){ return briefkopf.texte[key]==null; }
Object.assign(store, {
  /* Fund 2026-08-06 (Ralf): ohne logoW/logoH kennt nkLogoBox() nur den 1x1-Fallback -> Logo wurde
     ins Quadrat verzerrt. Naturmaße kommen von view-shell.js (dort ohnehin schon per Image() ermittelt). */
  setBriefkopfLogo(dataUrl,w,h){ briefkopf.logo=dataUrl; briefkopf.logoW=+w||0; briefkopf.logoH=+h||0; saveBriefkopf(); },
  removeBriefkopfLogo(){ briefkopf.logo=null; briefkopf.logoW=0; briefkopf.logoH=0; saveBriefkopf(); },
  setBriefkopfText(key,val){ briefkopf.texte[key]=val; saveBriefkopf(); },
  resetBriefkopfText(key){ delete briefkopf.texte[key]; saveBriefkopf(); },
});

/* Ralf-Fund 2026-08-03: der beforeunload-Handler (view-shell.js) speichert bei JEDEM Verlassen der
   Seite (auch bei reload) den aktuellen Stand erneut – das unterlief bisher lautlos den Reset, weil
   er direkt nach dem removeItem, aber VOR dem eigentlichen Reload, den alten Stand zurückschrieb.
   _resetInProgress lässt den Handler diesen einen Fall auslassen. */
let _resetInProgress=false;
function resetState(){ if(confirm('Aktuelle Eingaben verwerfen und die Beispiel-/Testdaten laden? Alle gespeicherten Daten (auch weitere Objekte) gehen dabei verloren.')){ _resetInProgress=true; try{ localStorage.removeItem(STORAGE_KEY); }catch(e){} location.reload(); } }
/* ---------- US-82: Undo/Redo-Verlauf (aktives Objekt) ----------
   Jede granulare Bearbeitung läuft durch commit(); dort wird der vorige Stand erfasst.
   Objekt-Operationen (Wechsel/Neu/Import/Vorjahr/Reset) setzen den Verlauf über histReset()
   zurück. Rein im Arbeitsspeicher (nicht über Reload hinweg). */
const HIST_MAX=60, HIST_COALESCE_MS=500;
let histPast=[], histFuture=[], histBase=null, histTs=0;
function histReset(){ histPast=[]; histFuture=[]; histBase=nkClone(snapshot()); histTs=0; }
function histCanUndo(){ return histPast.length>0; }
function histCanRedo(){ return histFuture.length>0; }
/* Wird bei jedem commit() aufgerufen – der Stand ist hier bereits der NEUE; histBase hält den
   vorigen. Schnell aufeinanderfolgende Commits verschmelzen zu einem Schritt. */
function histCapture(){
  const curJson=JSON.stringify(snapshot());
  if(histBase!=null && curJson===JSON.stringify(histBase)) return; /* nichts geändert (auch Doppel-Events) */
  const now=Date.now(), cur=JSON.parse(curJson);
  if(histBase==null){ histBase=cur; histTs=now; return; }
  if(nkHistCoalesce(histTs, now, HIST_COALESCE_MS)){ histBase=cur; histTs=now; return; } /* schnelles Tippen => ein Schritt */
  histPast.push(histBase); if(histPast.length>HIST_MAX) histPast.shift();
  histFuture=[]; histBase=cur; histTs=now;
}
function histLoad(d){ ladeDaten(nkClone(d)); ensureIds(); histBase=nkClone(snapshot()); histTs=0; saveState(); }
/* US-192: auf einen früheren Stand zurück, der Pfeil „Rückgängig“ holt den verworfenen wieder. */
function histErsetze(d){ histPast.push(nkClone(snapshot())); if(histPast.length>HIST_MAX) histPast.shift(); histFuture=[]; histLoad(d); }
function histUndo(){ if(!histPast.length) return false; histFuture.push(nkClone(snapshot())); histLoad(histPast.pop()); return true; }
function histRedo(){ if(!histFuture.length) return false; histPast.push(nkClone(snapshot())); histLoad(histFuture.pop()); return true; }

/* US-34: einzelner Auslöser fürs (entprellte) Speichern. Der Store ruft ausschließlich commit(). */
let _saveTimer; function commit(){ histCapture(); notifyStateChange(); clearTimeout(_saveTimer); _saveTimer=setTimeout(saveState,600); }
function scheduleSave(){ commit(); } /* Rückwärtskompatibel */
