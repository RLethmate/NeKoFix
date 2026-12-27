#!/usr/bin/env python3
"""Erzeugt arimo-pdf.js: die Schrift Arimo für die PDFs, verkleinert auf lateinische, griechische und
kyrillische Schrift. Nur bei einem Update der Schrift nötig.
Aufruf: npm pack @expo-google-fonts/arimo && tar xzf *.tgz && pip install fonttools
        python3 arimo-pdf-erzeugen.py <entpackter Ordner package>"""
import base64, io, pathlib, sys
from fontTools import subset
from fontTools.ttLib import TTFont
P=pathlib.Path(sys.argv[1]); out=[]
Z=[*range(0x20,0x7F),*range(0xA0,0x250),*range(0x2B0,0x300),*range(0x370,0x400),*range(0x400,0x530),*range(0x1E00,0x1F00),*range(0x2010,0x2050),*range(0x20A0,0x20C0),0x2116,0x2122,0x2190,0x2192,0x2212,0x2260,0x2264,0x2265,0x2082]
for name,datei in (('normal','400Regular/Arimo_400Regular.ttf'),('bold','700Bold/Arimo_700Bold.ttf')):
    f=TTFont(P/datei,recalcTimestamp=False); o=subset.Options(hinting=False,layout_features=[],name_IDs=[0,1,2,3,4,5,6,13,14],notdef_outline=True,glyph_names=False)
    s=subset.Subsetter(o); s.populate(unicodes=Z); s.subset(f); b=io.BytesIO(); f.save(b); out.append(f"{name}:'{base64.b64encode(b.getvalue()).decode()}'")
(pathlib.Path(__file__).parent/'arimo-pdf.js').write_text("/* Arimo 1.341, Copyright The Arimo Project Authors, SIL Open Font License 1.1 (LICENSE-arimo). Erzeugt mit arimo-pdf-erzeugen.py */\nwindow.NK_PDF_SCHRIFT={"+',\n'.join(out)+'};\n','utf-8')
