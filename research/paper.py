"""Rebuild the paper with Python 3.10+ and reportlab 4.4.9. No network needed."""
from pathlib import Path
from math import sin, cos, pi
import json
import reportlab
from reportlab.lib.colors import HexColor
from reportlab.lib.styles import ParagraphStyle
from reportlab.pdfgen import canvas
from reportlab.pdfbase import pdfmetrics
from reportlab.pdfbase.ttfonts import TTFont
from reportlab.platypus import Paragraph

ROOT = Path(__file__).resolve().parent
OUT = ROOT / "OpenGemStudio-interoperability.pdf"
R = json.loads((ROOT / "results.json").read_text())
PEAR = json.loads((ROOT / "pear.json").read_text())
FILES = json.loads((ROOT / "samples.json").read_text())
DV, STUDY = R["datavue"], R["reconstructed"]
SAMPLES = R["samples"]
W, H = 595.28, 841.89
L = 46
RGT, BODY = W - L, W - 2*L
NAVY, INK, DIM = "#102E3C", "#193942", "#4D6670"
GREEN, TEAL, MINT = "#006C61", "#06897D", "#78E7C8"
PALE, SOFT, RULE, PAPER = "#E0F5EF", "#F1F6F6", "#C9DADB", "#FFFFFF"
RUST, SAND = "#954627", "#F9EDE4"
FONTS = Path(reportlab.__file__).parent/"fonts"
for key, file in (("Body", "Vera"), ("Strong", "VeraBd"), ("Em", "VeraIt"), ("StrongEm", "VeraBI")):
    pdfmetrics.registerFont(TTFont(key, str(FONTS/(file+".ttf"))))
pdfmetrics.registerFontFamily("Body", normal="Body", bold="Strong", italic="Em", boldItalic="StrongEm")
serif, mono = "Times-Roman", "Courier"
doc = canvas.Canvas(str(OUT), pagesize=(W,H), pageCompression=1, invariant=1)
doc.setTitle("How faceting files describe a stone")
doc.setSubject("Testing GCS, GEM, ASC and PSDD interchange and mapping a DataVue II collection")
doc.setAuthor("OpenGemStudio project")
doc.setCreator("OpenGemStudio / research / paper.py")
doc.setKeywords("gem faceting, DataVue II, GCS, GEM, ASC, PSDD, Pleochroma, geometry")

REPO = "https://github.com/daeken/OpenGemStudio"
PC = "https://github.com/suitable-name/pleochroma/blob/a63830b36430692dd994e10de636cb887f6132b1/crates/"
FORMATS = PC+"pleochroma-formats/"
MANUAL = "https://www.gemcutstudio.com/app_download/UserManual_v110.pdf#page="
U = dict(gcs=MANUAL+"59", geometry=MANUAL+"60", light=MANUAL+"58",
         materials=MANUAL+"58", file=MANUAL+"21",
         cad="https://gemcad.com/downloads/gemcadman.pdf#page=21",
         formats=FORMATS+"README.md", gem=FORMATS+"src/gem/mod.rs",
         asc=FORMATS+"src/asc/mod.rs", native=FORMATS+"src/native/mod.rs",
         gcsread=FORMATS+"src/gcs/mod.rs",
         pc=PC+"pleochroma/README.md", pcdesign="https://pleochroma.com/manual/11-saving-and-file-formats.html",
         axis="https://pleochroma.com/manual/25-crystal-axis.html",
         db="https://www.promotic.eu/en/pmdoc/Subsystems/Db/dBase/DbfFormat.htm",
         dv=FILES["collection"]["source"], png="https://www.w3.org/TR/2025/REC-png-3-20250624/",
         wmf="https://learn.microsoft.com/en-us/openspecs/windows_protocols/ms-wmf/ba5458c6-e885-41e6-b5d7-d54ef9e1065f",
         objects="https://learn.microsoft.com/en-us/openspecs/windows_protocols/ms-wmf/ea7c8077-111a-451e-8b99-181705f97cf4",
         drawing="https://learn.microsoft.com/en-us/openspecs/windows_protocols/ms-wmf/cb1d4bfe-bfeb-4348-9e51-ba7f06096808",
         obj="https://www.loc.gov/preservation/digital/formats/fdd/fdd000507.shtml",
         stl="https://www.loc.gov/preservation/digital/formats/fdd/fdd000506.shtml",
         dxf="https://help.autodesk.com/cloudhelp/2020/ENU/AutoCAD-DXF/files/GUID-747865D5-51F0-45F2-BEFE-9572DBC5B151.htm",
         meshcode=REPO+"/blob/main/src/exchange/reconstruct.ts",
         repo=REPO, research=REPO+"/tree/main/research",
         results=REPO+"/blob/main/research/results.json",
         adapter=REPO+"/tree/main/optics/src", code=REPO+"/tree/main/src/exchange",
         samples=REPO+"/blob/main/research/samples.json", test=REPO+"/tree/main/tests",
         audit=REPO+"/blob/main/research/audit.py")
for item in FILES["samples"]:
    U[item["repo"].split("/")[-1]] = "https://github.com/"+item["repo"]+"/tree/"+item["sha"]
    U[Path(item["path"]).name] = ("https://github.com/"+item["repo"]+"/blob/"+item["sha"]+"/"+item["path"])


def ref(label, key):
    return f'<link href="{U[key]}" color="{GREEN}"><u>{label}</u></link>'


def width(s, font, size):
    return pdfmetrics.stringWidth(str(s),font,size)


def label(x, y, s, size=9, font="Body", color=INK, align="left", limit=None):
    s = str(s)
    w = width(s,font,size)
    if limit is not None and w > limit+.2:
        raise ValueError((num,"too wide",s,w,limit))
    left = x - (w/2 if align=="center" else w if align=="right" else 0)
    if left < L-3 or left+w > RGT+3:
        raise ValueError((num,"margin",s,left,w))
    doc.setFillColor(HexColor(color))
    doc.setFont(font,size)
    doc.drawString(left,H-y-size*.82,s)


def line(x1, y1, x2, y2, color=RULE, lw=.7):
    doc.setLineWidth(lw)
    doc.setStrokeColor(HexColor(color))
    doc.line(x1,H-y1,x2,H-y2)


def box(x,y,w,h,c):
    doc.setFillColor(HexColor(c))
    doc.rect(x,H-y-h,w,h,fill=1,stroke=0)


def poly(pts,edge=TEAL,fill=None,weight=.8):
    path=doc.beginPath()
    path.moveTo(pts[0][0],H-pts[0][1])
    for x,y in pts[1:]:
        path.lineTo(x,H-y)
    path.close()
    doc.setLineJoin(1)
    doc.setLineWidth(weight)
    doc.setStrokeColor(HexColor(edge))
    if fill:
        doc.setFillColor(HexColor(fill))
    doc.drawPath(path,fill=bool(fill),stroke=1)


def para(y,s,x=L,w=BODY,size=10.35,leading=15.4,color=INK,face="Body"):
    style=ParagraphStyle("p",fontName=face,fontSize=size,textColor=HexColor(color),
                         leading=leading,spaceShrinkage=0,splitLongWords=0,spaceBefore=0,spaceAfter=0)
    p=Paragraph(s,style)
    _,h=p.wrap(w,H)
    if any(row.extraSpace < -1 for row in p.blPara.lines if hasattr(row,'extraSpace')):
        raise ValueError((num, "Line too wide",[(row.extraSpace) for row in p.blPara.lines if hasattr(row,'extraSpace')],s[:51]))
    p.drawOn(doc,x,H-y-h)
    return y+h


def head(y,s):
    label(L,y,s,14,"Strong",NAVY)
    return y+22


def note(y,title,s,warning=False):
    bg,c=(SAND,RUST) if warning else (PALE,GREEN)
    style=ParagraphStyle("n",fontName="Body",fontSize=9.65,leading=14.3)
    p=Paragraph(s,style)
    _,h=p.wrap(BODY-30,H)
    box(L,y,BODY,h+42,bg)
    box(L,y,2.6,h+42,c)
    label(L+15,y+11,title,9.3,"Strong",c)
    para(y+26,s,L+15,BODY-30,9.65,14.3)
    return y+42+h


def table(y,heads,rows,widths,align="",row=23,fs=9.3,number=False):
    widths=widths+[BODY-sum(widths)]
    for i,fields in enumerate([heads]+rows):
        if i==0 or i%2==0:
            box(L,y,BODY,row,NAVY if i==0 else SOFT)
        x=L
        for j,(s,w) in enumerate(zip(fields,widths,strict=True)):
            font="Strong" if i==0 else ("Courier" if number and j>0 else ("Strong" if j==0 else "Body"))
            size=8.0 if i==0 else (fs+.6 if font==mono else fs)
            right=j<len(align) and align[j]=="r"
            label(x+w-8 if right else x+8,y+(row-size)/2,s,size,font,
                  PAPER if i==0 else INK,"right" if right else "left",limit=w-15)
            x+=w
        y+=row
    line(L,y,RGT,y)
    return y


def code(y,lines,size=10,step=16):
    box(L,y,BODY,21+len(lines)*step,NAVY)
    for i,text in enumerate(lines):
        label(L+13,y+11+i*step,text,size,"Courier",MINT if i==0 else PAPER,limit=BODY-25)
    return y+21+len(lines)*step


def pear(x,y,span):
    points = [v for face in PEAR for v in face]
    lo,hi=[min(a) for a in zip(*points)],[max(a) for a in zip(*points)]
    k=span/(hi[1]-lo[1])
    def at(u,v):
        return (x+(u-(hi[0]+lo[0])/2)*k, y-(v-(hi[1]+lo[1])/2)*k)
    cols=["#55CABB","#158B87","#2AABA0","#B4F4D8","#65CDBB","#248F8E","#FCF5CF","#14636C"]
    for j,f in enumerate(PEAR):
        poly([at(u,v) for u,v in f], NAVY,cols[(j*3+j//6)%len(cols)] if j!=len(PEAR)-1 else "#D9FBE8",.8)


def start(n,section,title,subtitle=""):
    global num
    num=n
    doc.bookmarkPage("page"+str(n))
    doc.addOutlineEntry(title,"page"+str(n))
    poly([(L,31),(L+4,26),(L+13,26),(L+17,31),(L+8.5,39)],GREEN,PALE,1)
    line(L,31,L+17,31,GREEN)
    line(L+4,26,L+8.5,39,GREEN)
    line(L+13,26,L+8.5,39,GREEN)
    label(L+24,27.2,"OpenGemStudio",10.5,"Strong",NAVY)
    label(RGT,28,"INTEROPERABILITY     /     "+section.upper(),8.2,"Strong",GREEN,"right")
    line(L,50,RGT,50)
    if n==1:
        return 66
    label(L,70,title,29,serif,NAVY,limit=BODY)
    return para(111,subtitle,size=11.3,leading=16.6,color=DIM)+19


def end(y):
    print("Page",num,"ends",round(y,1),"of 781")
    if y>781:
        print("PAGE OVERFLOW",num, round(y-781))
    line(L,794,RGT,794)
    label(L,805,"OpenGemStudio     /     Technical paper     /     December 2026",8.0,"Body",DIM)
    doc.linkURL(U["research"],(L,H-819,L+225,H-799),relative=0)
    label(RGT,804,f"{num:02}    /    15",8.4,"Strong",GREEN,"right")
    doc.showPage()


def exp(n):
    return f"{n:.3g}" if not n else f"{n:.2e}".replace("e-0","e-")


def cover():
    start(1,"Field study","How faceting files describe a stone")
    box(L,67,BODY,244,NAVY)
    label(L+20,90,"FACETING   /   FILE FORMATS",8.8,"Strong",MINT)
    for j,t in enumerate(["How faceting files", "describe a stone"]):
        label(L+19,121+j*41,t,36,serif,PAPER)
    para(225,"An experimental study of GCS, ASC, GEM, PSDD and a DataVue II collection",L+21,240,11.2,16.7,"#CCECE9")
    pear(RGT-102,188,175)
    label(RGT-102,286,"ARROW   /   61 FACETS",7.4,"Strong",MINT,"center")
    y=head(339,"Abstract")
    y=para(y,"A faceting file can record a cutting sequence, a solid, or both. We tested how to recover an editable design when the representations disagree. An independent scan covered four binary GEM files, four GCS documents and the directories and drawings of a DataVue II collection. We then passed an asymmetric pear through Gem Cut Studio 1.1.0 on macOS and measured the returned files.")
    y=para(y+10,"In the desktop GEM export, the dot product of a plane vector and a vertex was 0.81. Comparison with the paired XML explained it. Both quantities had been scaled by 0.9. A separate test found 14 conflicting crown angles in one public GCS file. These cases show why agreement on facet counts alone cannot establish interchange fidelity.")
    y=para(y+10,"The DataVue directory yielded 4,090 cutting schedules. Each survived export and reimport in four formats within the stated geometry thresholds. Two sources needed a starting block to complete the solid. We decoded 4,005 thumbnails and found that 3,259 matched the quantized vertices of their schedules. The experiment measures geometric consistency. It cannot certify machine settings or optical performance.")
    y+=20
    line(L,y,RGT,y,TEAL,1.4)
    stats=[("17","public design files"),("4,090","archived schedules"),("16,360","archive round trips")]
    for i,(value,title) in enumerate(stats):
        x=L+i*BODY/3
        label(x,y+12,value,26,serif,GREEN)
        label(x,y+45,title,9.1,"Strong",DIM)
    y+=72
    line(L,y,RGT,y)
    y=para(y+15,f"OpenGemStudio project   /   30 December 2026   /   {ref('Methods, code and results','research')}",
           size=9.1,leading=13.8,color=DIM)
    y=para(y+6,"The illustration is the face-up projection of the original test pear, rotated eight teeth on a 96-tooth gear.",size=8.9,leading=13.2,color=DIM)
    end(y)


def methods():
    y=start(2,"01   /   Methods","What counts as the same cut?",
      "The same solid can have different units, origins, facet order and numbers of vertices along an edge. A mirror image can have exactly the same volume.")
    y=head(y,"Evidence and scope")
    y=para(y,f"We used the {ref('Gem Cut Studio manual','gcs')}, the open {ref('Pleochroma formats library','formats')} at version 0.12.4, public data files and ordinary File menu commands in a desktop evaluation. We studied the data files and visible results without inspecting any proprietary program code.")
    y=table(y+14,["Material","Count","Test"],[
        ("ASC schedules","8","Four paired with binary files, four additional cuts"),
        ("GEM bodies","4","Sequential byte scan and comparison to ASC"),
        ("GCS XML","4","Normals, depths, angles and vertex residuals"),
        ("PSDD document","1","Resolve the design using Pleochroma’s solver"),
        ("DataVue II","1 ZIP","Cross-check 12 stores against a dBASE table"),
        ("Original pear","9 files","Open three formats, save six from one input"),
        ],[125,58],"lrl",row=22,fs=9.0)
    y=para(y+9,f"The {ref('sample manifest','samples')} gives each repository, revision, path and SHA-256 digest. The {ref('DataVue record','dv')} identifies one distribution. No external designs are bundled.",size=9.1,leading=13.5,color=DIM)
    y=head(y+19,"Geometry test")
    y=para(y,"Let c be the center of the axis-aligned bounding box and W its span on the x axis. Center each mesh and divide lengths by its own W. This removes uniform scale and translation. We allow no rotation, reflection or best-fit alignment.")
    y=code(y+11,["q = (vertex - c) / W          u = volume / W^3",
       "Evol = |1 - u_after / u_before|",
       "Eplane = max(0, n dot q - (d - n dot c_other) / W_other)"],10.35)
    y=para(y+11,"For Eplane, test every normalized vertex of each body against every outward unit plane of the other. Take the worst positive excess in both directions. Extra vertices on a straight edge do not contribute. For the smaller study, use the maximum nearest-vertex distance in both directions, Evertex. This stricter check can detect a changed subdivision.")
    y=note(y+15,"Acceptance rule","The archive tests require Evol and Eplane below 0.00001. The 17 individual designs and desktop returns require Evol below 0.00001 and Evertex below 0.0001. These are numerical regression thresholds, independent of a cutter’s working tolerance.")
    end(y)


def dial(cx,cy,r,pav):
    doc.setLineWidth(.8)
    doc.setStrokeColor(HexColor(TEAL))
    doc.circle(cx,H-cy,r,fill=0,stroke=1)
    for i in range(96):
        a=i*pi/48
        u,v=sin(a),(-1 if pav else 1)*cos(a)
        major=i%24==0
        s=6.4 if major else 4 if i%6==0 else 1.8
        line(cx+u*(r-s),cy+v*(r-s),cx+u*r,cy+v*r,INK if major else TEAL,1 if major else .45)
        if major:
            t=(96-i if pav else i or 96)
            label(cx+u*(r+13),cy+v*(r+10)-4,str(t),8.2,"Strong",INK,"center")
        if i==8:
            px,py=cx+u*r,cy+v*r
            line(cx,cy,px,py,RUST,1.6)
            doc.setFillColor(HexColor(RUST))
            doc.circle(px,H-py,2.6,fill=1,stroke=0)
            label(px+12,py-5,"88" if pav else "08",9.2,"Strong",RUST)
    doc.setFillColor(HexColor(NAVY))
    doc.circle(cx,H-cy,2.5,fill=1,stroke=0)


def xml():
    y=start(3,"02   /   GCS","One gear, two directions",
      "A GCS facet may describe its direction twice. Checking the two values against each other reveals a discrepancy that a symmetric outline can hide.")
    y=para(y,f"The {ref('annotated GCS example','geometry')} gives a polar tier angle A in degrees. A table is 0°, a girdle is 90° and a flat culet is 180°. For an outward unit normal n, define a face-up azimuth t from the negative y axis toward positive x. The {ref('open reader','gcsread')} supplies missing normals or depths where the remaining data permits it.")
    y=code(y+10,["t = atan2(nx, -ny) in degrees          i = gear * t / 360",
                  "index_angle = t if A < 90, otherwise -t      (mod 360)"])
    box(L,y+14,BODY,149,SOFT)
    for j,x in enumerate([L+84,L+234]):
        dial(x,y+82,42,j==1)
        label(x,y+143,["CROWN VIEW","PAVILION VIEW"][j],8.0,"Strong",GREEN,"center")
    para(y+36,"The same horizontal direction reads 08 above the girdle and 88 on the opposite side. Viewing the other face flips the vertical axis. Both diagrams show the GCS convention.",L+312,174,9.3,13.5)
    y+=180
    y=head(y,"A test against independent XML files")
    names=list(R["gcs"].keys())
    rows=[]
    for name in names:
        v=R["gcs"][name]
        rows.append((name,v["facets"],v["vertices"],sum(v["inconsistent"].values()),exp(v["max_depth_error"])))
    y=table(y,["Example","Facets","Points","Conflicts","Max |n·v - d|"],rows,
            [172,68,65,78],"lrrrr",row=22.7,fs=9.1,number=True)
    y=para(y+11,f"Across 1,048 point observations, depths agreed within 0.0000145 file units. Four horizontal faces have no defined azimuth. Of 228 remaining records, 214 followed the side rule within 0.00001°. All 14 exceptions were crown facets in {ref('demo.gcs','demo.gcs')}. Their vertex loops support the normals. The other files came from {ref('GCSViewer','GCSViewer')} and {ref('OpenGemCutting','OpenGemCutting')}.")
    y=note(y+15,"Practical consequence","Use the horizontal normal for the physical index, take the tier’s angle and depth, and flag inconsistent directions. A regular polygon can map onto itself under reversal. A rotated pear is a much better orientation check.",True)
    end(y)

def asc():
    y=start(4,"03   /   ASC","From a line of text to a facet",
      "A schedule asks a cutter to repeat one setting at several gear positions. A useful reader must recover both the resulting planes and the instructions that go with them.")
    y=head(y,"A fractional index from the test pear")
    y=code(y,["GemCad 5.0", "g 96 0", "y 1 n", "I 1.67",
       "a 20.707166087548 0.246010151022 38.5 n S3 73.5 G Follow crown ribs."],10)
    y=para(y+8,"Illustrative excerpt. Other tiers are omitted and the instruction is abbreviated.",size=8.9,leading=13,color=DIM)
    y=para(y+13,f"The {ref('GemCad manual','cad')} describes design exchange. We used the {ref('open ASC reader','asc')} for syntax. The g line sets the gear and reference. The y line states symmetry and mirroring. I gives refractive index. Repeated H and F records hold headings and footnotes. Each a line starts a tier with a signed angle, mast distance and one or more indices.")
    y=para(y+9,"Here, 38.5 and 73.5 specify two facets. The n token attaches a name to an index. G introduces free text. Positive angles lie on the crown. The negative sign selects the pavilion. A 96-tooth gear advances 3.75° per tooth, so rounding either position to a whole tooth would move its azimuth by 1.875°.")
    y=head(y+18,"Recovering a cutting plane")
    y=para(y,"For a common face-up index i and an unsigned angle a, set t = 2πi / N on an N-tooth gear. Let s be +1 on the crown and -1 on the pavilion. In the studio frame the table is above the origin. The mast supplies the signed plane offset d.")
    y=code(y+10,["n = (sin(a) sin(t), -sin(a) cos(t), s cos(a))",
                  "Retain each point x satisfying  n dot x <= d"])
    y=para(y+10,"Repeatedly clip the starting block with these half-spaces. A cut may be covered by a later cut and leave no face. Hence counting visible faces cannot recover the original operation count or order. A horizontal table or culet needs only a single plane.")
    y=note(y+15,"A text variant observed in the desktop return","The exported file began with the bare gear line 96 0.0. We accept that two-number form immediately after the banner. The writer emits an explicit g. At the bench, distinguish the ASC tooth from the reversed pavilion label on a GCS sheet.")
    end(y)


def binary():
    y=start(5,"04   /   GEM","Testing a binary facet against its polygon",
      "A GEM record supplies a plane vector and the boundary of a polygon. Those two descriptions can be checked against each other before rendering.")
    y=para(y,f"We followed the published {ref('Pleochroma GEM description','gem')} and wrote a separate Python scanner. In four {ref('paired samples','gemcad-file-reader')}, a sequence of little-endian records starts at byte zero. This is the observed single-body layout. The scanner rejects unexplained trailing bytes.")
    y=table(y+13,["Location","Representation","Reading"],[
        ("Facet","3 × f64, i32","Plane vector p, then a tier key"),
        ("Label","u8 k, then k bytes","Name and instruction split by a tab"),
        ("Boundary","i32 1, then 3 × f64","Repeat once for each polygon point"),
        ("End of loop","i32 0","Read the next facet’s first double"),
        ("End of body","f64 -99999","In place of the next plane’s x value"),
        ("Trailer","3 × i32, then f64","Symmetry, mirror, signed gear, RI"),
        ("Remainder","u32, f64, eight strings","Unknown word, reference, H1-H4, F1-F4"),
    ],[106,144],"lll",row=21.5,fs=9.2)
    y=para(y+11,"For a plane satisfying p·v = 1, recover the outward normal as p / |p| and the distance as 1 / |p|. Keep the gear sign and the reference tooth. In the GEM frame the plane azimuth in degrees is 90 - 360(i - reference) / signed_gear. Losing either value can flip or rotate a design.")
    y=head(y+17,"Comparison with the matching text schedules")
    rows=[]
    for key,v in R["gem"].items():
        rows.append((key[:-4],v["gear"],int(v["reference"]),v["facets"],v["vertices"],exp(SAMPLES["pairs"][key]["error"])))
    y=table(y,["Pair","Gear","Ref.","Faces","Points","Evertex"],rows,[151,59,55,64,68],"lrrrrr",row=21,fs=9.1,number=True)
    y=para(y+11,"The four binaries supplied 265 faces and 1,198 point observations. Every loop wound outward and every label held a tab. The largest |p·v - 1| was below 6.45e-9. Each trailer contained 0x7FFF. Its purpose remains unknown.")
    y=para(y+10,f"The {ref('library','gem')} also describes a separate preform body. Our four samples had none. We tested a generated companion cut separately. The writer limits single-byte Windows-1252 strings to 127 bytes to avoid ambiguous long lengths and reports any truncation.",size=9.25,leading=13.8,color=DIM)
    end(y)


def return_study():
    y=start(6,"05   /   Desktop experiment","Why a plane check gives 0.81",
      "Pleochroma’s authors reported 30 files with an unusual dot product and suggested a possible exporter. A paired save lets us test that hypothesis directly.")
    y=para(y,f"The {ref('open reader’s notes','gem')} motivated this experiment. We rotated the studio’s pear eight positions on a 96-tooth gear and exported it three ways. Gem Cut Studio 1.1.0 opened each as a 61-facet pear with its point toward the upper left, L/W 1.163 and RI 1.67. The unrotated design showed L/W 1.364.")
    y=para(y+9,"With the GEM input active, we used Save As for GCS and Export for GEM and ASC. The three files describe the same desktop state. The XML and binary records differ in order, so the comparison matches planes and then vertices one to one.")
    y=head(y+18,"Test a common scale for both records")
    y=para(y,"Let F reflect the y coordinate. For this positive gear with zero reference, form the expected GEM vector q = F(n) / d from each XML facet. For an XML vertex v, write w = F(v). The following model fits all 61 planes and 270 vertices.")
    y=code(y+11,["p_stored = 0.9 q                 v_stored = 0.9 w",
                  "p_stored dot v_stored  =  0.9^2 (q dot w)  =  0.81"])
    fit=R["desktop"]
    y=table(y+11,["Quantity compared","Largest absolute residual"],[
        ("Plane vector fit, Euclidean distance",exp(fit["plane_fit"])),
        ("Vertex fit, Euclidean distance","0 at binary64 precision" if fit["vertex_fit"]==0 else exp(fit["vertex_fit"])),
        ("Dot product relative to 0.81",exp(fit["max_081_error"]))],[309],"lr",row=21.8,fs=9.3)
    y=head(y+16,"Reopen the three desktop saves")
    rows=[(key.upper(),v["tiers"],v["faces"],exp(v["error"]),exp(v["volume"])) for key,v in SAMPLES["desktop"].items() if key in ("gcs","gem","asc")]
    y=table(y,["Return file","Tiers","Faces","Evertex","Evol"],rows,[123,65,66,128],"lrrrr",row=21.5,number=True)
    y=para(y+11,"The result identifies one way to produce the observed factor. It cannot establish the provenance of the earlier 30 files or the behavior of other releases. Rebuilding from planes discards a common change of scale during width normalization. It also avoids mixing vertices and depths from different scales.")
    end(y)

def directory():
    y=start(7,"06   /   DataVue II","Finding the directory in a store",
      "A .STO file can hold hundreds of named records. Looking for the next text banner would lose record boundaries, revision suffixes and the link to the catalog.")
    y=para(y,f"We inspected only data in one {ref('archived distribution','dv')}. Repeated leading bytes suggested a fixed header. Reading the four bytes at offset 6 as a little-endian integer gave an address where the same 12 bytes appeared again. The next two bytes in the header predicted exactly how many variable-length entries fitted after that copy.")
    y=code(y+11,["GASC0101.STO   /   first twelve bytes, hexadecimal",
                  "67 45 23 01    e9 03    bd 57 06 00    5e 02",
                  "signature      1001     p = 415677     count = 606"])
    y+=14
    x=L
    for w,c,cap,addr in [(68,GREEN,"Header","0"),(231,"#20695E","Record data","12"),(78,GREEN,"Copy","p"),(BODY-377,NAVY,"Directory","p + 12")]:
        box(x,y,w-1,32,c)
        label(x+w/2,y+11,cap,8.7,"Strong",PAPER,"center")
        label(x,y+39,addr,9.4,mono,DIM)
        x+=w
    label(RGT,y+39,"EOF",9.4,mono,DIM,"right")
    y=para(y+56,"Logical layout, widths drawn for legibility. The first 12 bytes decode as u32 signature 0x01234567, u16 apparent version, u32 address p, then u16 entry count. All offsets are absolute byte positions.",size=9.1,leading=13.5,color=DIM)
    y=head(y+17,"Directory record at p + 12 and subsequent entries")
    y=table(y,["+ Byte","Read","First example","Interpretation"],[
      ("0","u32","12","Start of this payload"),
      ("4","u32","746","Length in bytes"),
      ("8","u32","0x20F292D7","Plausible packed DOS date and time"),
      ("12","u32","0","Unknown word, zero in all entries"),
      ("16","u16","11","Byte count k for the name"),
      ("18","k bytes","PC01579.ASC","File name with no trailing zero"),
    ],[64,76,105],"llll",row=21.2,fs=9.15)
    y=para(y+12,"Advance by 18 + k bytes. The 606 entries end at byte 433315, exactly the file size. Across 12 stores and 8,287 records the scanner validated both headers, every range and the final cursor. The ranges filled bytes 12 through p - 1 in order, with no gaps or overlaps.")
    y=note(y+13,"What the layout cannot prove","All 8,287 candidate timestamps decode to calendar values, which supports using them to order variants. Only one apparent version and one value of the unknown word were seen. Every variant remains available regardless of date.")
    end(y)


def catalog():
    y=start(8,"07   /   DataVue II","How catalog rows find their files",
      "There are 3,816 active catalog rows, 3,990 distinct schedule names and 4,090 stored schedules. The three counts answer different questions.")
    y=para(y,f"The {ref('dBASE layout','db')} describes DLIST.DBF. Bytes 4, 8 and 10 give the row count, the first record address (353) and row size (212). Each row begins with a deletion marker. Ten text columns account for the other 211 bytes. Decode the field descriptors before reading a record.")
    fields=list(DV["fields"].items())
    cols=[]
    offset=1
    for name,length in fields:
        cols.append((name,offset,length))
        offset+=length
    y=table(y+12,["Column","Offset","Bytes","Column","Offset","Bytes"],
            [cols[i]+cols[i+5] for i in range(5)],[111,61,66,125,71],"lrrlrr",row=20.6,fs=8.95)
    y=head(y+16,"Resolve exact diagram numbers before aliases")
    y=para(y,"First remove the dot in D_CODE, preserve any revision suffix and wrap the result in PC and .ASC. This found 3,700 rows. Where that failed, the GG thumbnail stem or the GX drawing stem plus W supplied 108 plausible links through BMP_FILE. These are inferred associations. A similar title alone is insufficient evidence.")
    y+=13
    for i,(n,v,explanation,c) in enumerate([("3,700","Direct","A schedule with the same diagram code",GREEN),("108","By image","A remaining row linked through its picture name",GREEN),("8","Catalog only","No corresponding schedule found",RUST)]):
        box(L,y,BODY,24,SOFT if i!=2 else SAND)
        label(L+63,y+7,n,10,"Strong",c,"right")
        label(L+82,y+7,v,9,"Strong",INK)
        label(L+180,y+7,explanation,9,"Body",INK)
        y+=26
    y=para(y+7,"Nine diagram IDs have two citations. Twenty rows have both a direct file and a different W candidate. OpenGemStudio gives the direct ID priority and keeps the other files accessible. For example, 43.001 remains unresolved and 43.001A is a distinct file. The desktop list also began at 43.002.")
    y=head(y+17,"Cross-check the small freeform group")
    stats=R.get("comparison43",[])
    if len(stats)==11:
        counts=sum(x["gcs_count"]==x["facets"] for x in stats)
        ratios=sum(abs(x["gcs_ratio"]-x["long_short"])<.0005 for x in stats)
        reading=f"All {counts} face counts for 43.002 through 43.012 matched GCS. Nine ratios appeared inverted using y / x. Taking the longer span first reproduced all {ratios} desktop values to three decimals."
    else:
        reading="We transcribed the eleven face counts and three-decimal length-to-width ratios of records 43.002 through 43.012 from the GCS browser for a separate comparison."
    y=para(y,reading+f" We apply this {ref('observed convention','results')} to previews and retain the original axes in the editor.")
    if len(stats)==11:
        y=table(y+10,["Code","y span / x span","Long / short","GCS readout"],[(v["code"],f"{v['ratio']:.5f}",f"{v['long_short']:.5f}",f"{v['gcs_ratio']:.3f}") for v in [stats[0],stats[3],stats[9]]],[86,147,132],"lrrr",row=19,number=True)
    end(y)


def outcomes():
    y=start(9,"08   /   Results","How much geometry survived?",
      "The archive experiment starts after import. It tests whether a reconstructed body changes during a write and a second read. Any systematic first-read error could survive the test.")
    y=head(y,"Archive schedules")
    y=para(y,f"Six GA stores supplied the 4,090 schedules. Their banners span ten versions from 4.2 to 4.56. There were 4,046 distinct payloads by SHA-256. We retained repetitions to measure every directory entry, including update stores. The initial reconstructions contained {STUDY['faces']:,} surviving faces for {STUDY['facets']:,} scheduled planes.")
    rows=[]
    for k in ["gcs","asc","gem","psdd"]:
        rows.append((k.upper(),f"{STUDY['files']:,}",exp(STUDY["maxExcess"][k]),exp(STUDY["maxError"][k])))
    y=table(y+13,["Output","Passes","Max Eplane","Max Evol"],rows,[120,103,145],"lrrr",row=23,number=True)
    y=para(y+9,f"All {STUDY['passes']:,} trials passed. Maximum plane excess was about {exp(max(STUDY['maxExcess'].values()))} of the original width. Maximum relative volume difference was about {exp(max(STUDY['maxError'].values()))}. A repeated numeric residual across several formats can reflect shared reconstruction tolerances.",size=9.4,leading=13.9,color=DIM)
    y=head(y+19,"Seventeen public inputs")
    rows=[]
    for k in ["gcs","asc","gem","psdd"]:
        measures=[f["roundTrips"][k] for f in SAMPLES["files"].values()]
        rows.append((k.upper(),len(measures),exp(max(v["error"] for v in measures)),exp(max(v["volume"] for v in measures))))
    y=table(y,["Output","Passes","Max Evertex","Max Evol"],rows,[120,103,145],"lrrr",row=21.3,number=True)
    y=para(y+9,"This set includes paired versions of four cuts and two revisions of one GCS design. It measures format coverage. The rows are correlated. Zero means identical measured values at the precision of this calculation.",size=9.4,leading=13.9,color=DIM)
    w=R["warnings"]
    assert w["text"] == 0 and w["padding"] == w["wrapped"] == 1 and STUDY["open"] == 2
    y=note(y+15,f'{STUDY["warnings"]} archive inputs need review',f'We used a provisional refractive index for {w["assumed_ri"]} schedules. One file ended in 35 NUL bytes. In another, we treated text after an empty G field as a wrapped note. Check this reading against the source. PC08045C.ASC and PC13026.ASC need stock to close open sides. Their volumes depend on that choice.',True)
    end(y)

def other_files():
    M = R["libraries"]
    assert M["palette_images"] == M["images"] == 4 and M["entries"] == 27
    assert M["different_fields"] == M["different_pixels"] == 0
    y=start(10,"09   /   Companion files","What the shape leaves out",
      "A design may travel with its refractive index and still lose its color, physical scale, lighting environment or crystal orientation. Each needs a separate check.")
    y=head(y,"Material libraries")
    y=para(y,f"The {ref('desktop manual','materials')} describes materials.xml. The trial generated 27 entries. Each material element held a name, refractive index, dispersion, hexadecimal RGB color, clarity and density. An XML read, write and independent parse preserved the two strings and four numeric values for every entry.")
    y=para(y+9,"Density in this file controls color strength. Using it as specific gravity would change the estimated carat weight. We keep specific gravity separate, use a matching project preset when available and ask the cutter to verify the value.")
    y=head(y+18,"LightingModels PNG")
    y=para(y,f"The {ref('lighting instructions','light')} specify 256 × 256 RGB maps. Mid-gray code 128 serves as unit white. The four installed maps used {ref('indexed PNG','png')} storage. We decoded the palette and exported eight-bit RGB PNGs. Comparing decoded pixels bypasses differences in compression and palette order.")
    y=table(y+12,["Round trip","Inputs","Compared","Changed"],[
      ("Material XML","1 file",f'{M["entries"]} × {M["fields_per_entry"]} fields',str(M["different_fields"])),
      ("Lighting PNG",f'{M["images"]} images',f'{M["pixels"]:,} pixels',str(M["different_pixels"]))],[157,87,150],"lrrr",row=22,fs=9.3)
    y=para(y+10,"The application maps the upper hemisphere to a centered disc. The radial coordinate is proportional to the sine of the tilt. This is an approximation informed by the angle rings. Pixel equality checks file transport only. It does not demonstrate equivalent illumination.")
    y=head(y+18,"From a PSDD design to a fixed schedule")
    y=para(y,f"Pleochroma’s {ref('native design format','pcdesign')} can express relationships between cuts. We used its open solver to resolve an independent {ref('sapphire example','Pentalume_Sapphire.psdd')}. The result had 15 tiers and 51 faces. An export writes the solved distances. Those cuts remain editable, but changing one no longer recomputes its dependents.")
    y=note(y+16,"Two coordinate conversions","The PSDD editor places index zero at +X and its table at +Y. A point (x, y, z) maps to (z, -x, y) to retain tooth labels. The spectral renderer receives studio coordinates through a separate rotation (x, z, -y). Orientation belongs to a specified frame.")
    end(y)


def thumbnail():
    t = DV["thumbnails"]
    y=start(11,"10   /   DataVue II","Reading the 3D thumbnails",
      "A THB record encodes closed polygons on a coarse integer grid. Its structure can be tested without interpreting a single cutting instruction.")
    y=para(y,f"The {t['thumbs']:,} thumbnails had {t['names']:,} names and {t['contents']:,} distinct payloads. Treating the first two little-endian words as counts located an all-zero triple, a run of signed coordinates and a region of bytes no larger than seven. Testing the next bytes as vertex references closed every loop and exhausted every record exactly.")
    y=table(y+12,["Byte offset","Encoding","Interpretation"],[
      ("0","u16 F, u16 V","Face slots and vertex slots"),
      ("4","V × (i8, i8, i8)","Reserved origin, then points 1 to V - 1"),
      ("4 + 3V","F × u8","Candidate normal sign bits, in face order"),
      ("4 + 3V + F","F loops","Repeat the first index to close each polygon"),
      ("Final byte","ff","Single marker after the last closed loop"),
    ],[103,124],"lll",row=21.5,fs=9.15)
    y=para(y+12,f"References 1 through 254 occupy one byte. Within a loop, ff introduces a u16 index. We counted {t['wide']:,} extended references, including closures, in {t['thumbs']-t['small']:,} thumbnails. The remaining {t['small']:,} needed only one-byte indices. Five slots contained 00 00 and drew no polygon.")
    y=code(y+11,["Synthetic triangle     /    hexadecimal     /    V at least 257",
        "ff 00 01    03    05    ff 00 01      ff",
        "   256       3     5       256         end of record"],9.8,14.5)
    y=para(y+10,f"Every nonzero slot was used. The {t['points']:,} coordinate triples ranged from {t['min']} to {t['max']} per component. The {t['polygons']:,} closed polygons had {t['shortest']} to {t['longest']} distinct indices each. Different indices sometimes stored identical triples.",size=9.5,leading=14,color=DIM)
    y=head(y+14,"What do the three bits encode?")
    y=para(y,"Both winding orders occurred. We summed cross products of consecutive points and chose the sign pointing from the mean of the stored vertices toward the face mean. We excluded ambiguous signs, area vectors of length at most 100 and components at most 10% of that length. These exploratory filters reduce rounding noise.")
    rows = [(f"Bit {i}   /   negative {axis}",f"{t['trials'][i]:,}",f"{t['matches'][i]:,}",f"{t['trials'][i]-t['matches'][i]:,}") for i,axis in enumerate("xyz")]
    y=table(y+11,["Hypothesis","Eligible","Agree","Exceptions"],rows,[184,106,106],"lrrr",row=19.8,fs=9.05)
    y=para(y+10,"This is evidence for an octant code, with exceptions. The viewer uses the strongest component to orient a display normal. It never derives machine settings from these bytes.",size=9.45,leading=13.6,color=DIM)
    end(y)


def figures():
    p, m = R["drawings"], DV["figures"]
    assert p["paired"] == p["sameStamp"] == p["linkedThumbnails"] == p["thumbs"]
    y=start(12,"11   /   Geometry check","Does the picture fit the cut?",
      "All 4,005 thumbnails linked to an ASC with the same stem and packed time. These pairs offer a second check on orientation and rounding.")
    y=para(y,"For each reconstructed vertex (x, y, z), let g be the signed gear and r the reference tooth. Set a = 2πr / |g|, c = cos(a), s = sin(a). Apply the file coordinate conversion below, then quantize each component. We inferred this rule on the same collection used to evaluate it.")
    y=code(y+10,["File axes     (sign(g) (cx + sy),  sx - cy,  z)",
                   "Grid          q(u) = truncate toward zero (100u + 0.5)"],10,15)
    y=para(y+10,"For each point in one set, find the nearest point in the other by Euclidean distance. Take the largest distance and repeat in reverse. The two-way test uses the worse result. Counts are cumulative by record, in integer grid units. Identical positions count once.")
    keys=[("Drawing to cut","toMesh"),("Cut to drawing","fromMesh"),("Two-way, file axes","both"),("Two-way, nearest integer","nearest"),("Two-way, editor axes","editorAxes")]
    y=table(y+11,["Test","Exact","Within 1","Within 2","Within 5"],
      [(name,*(f"{p[key][k]:,}" for k in ("exact","within1","within2","within5"))) for name,key in keys],
      [188,69,82,82],"lrrrr",row=20,fs=9.05)
    y=para(y+10,"The fourth row uses floor(100u + 0.5) in file axes. The fifth skips the coordinate conversion. Neither alternative matched as often as truncation in file axes. Shifting a negative value by half a unit before truncation introduces a visible bias.",size=9.65,leading=14.1)
    y=para(y+10,f"Face counts agreed for {p['faceCount']:,} pairs. Among pairs with matching counts and positions, {p['faceEdges']:,} shared every face’s undirected edges including multiplicities. Dropping edges whose endpoints coincided after quantization raised this to {p['nonzeroEdges']:,}. A drawing can conceal small geometric differences and cannot establish the accuracy of a meet.")
    y=head(y+15,"The other pictures are Windows Metafiles")
    y=para(y,f"The {m['wmf']} WMF records held {m['contents']} distinct payloads. We checked {m['placed']} optional 22-byte placeable headers by XOR of their eleven words, then read the 18-byte {ref('WMF header','wmf')}. The file size in words excluded the prefix. Every record began with a u32 word count and u16 function. All {m['records']:,} spans ended within bounds.")
    y=para(y+9,f"We followed the {ref('object table','objects')} to count {ref('drawing operations','drawing')}. Two readers agreed on {p['filled']:,} fills, {p['stroked']:,} strokes and {p['labels']} labels. The viewer substitutes fonts. The eight headings without a schedule all have pictures, including introductory art.")
    y=para(y+8,f"Of {m['wmf']} WMFs, {p['linkedWmf']} link to cuts, including {p['inferredWmf']} by unique stem alone. The other {m['wmf']-p['linkedWmf']} are drawing-only. A shared name does not establish authorship or identical geometry.",size=9.35,leading=13.4,color=DIM)
    end(y)


def surface_controls():
    raw = R["surfaces"]
    results = SAMPLES["desktop"]
    y=start(13,"12   /   Mesh experiment","From triangles back to facets",
      "We exported the same Arrow.gem in three surface formats from the desktop application, then tried to reconstruct the cutting planes from vertices alone.")
    y=para(y,f"The desktop wrote {ref('OBJ','obj')} face triplets, {ref('text STL','stl')} triangles and {ref('DXF 3DFACE','dxf')} entities with the fourth corner equal to the third. The independent scanner found 76 distinct vertices, 222 undirected edges and 148 triangles in each file. Every edge occurred twice. The Euler characteristic was 76 - 222 + 148 = 2.")
    y+=12
    box(L,y,BODY,108,SOFT)
    for i,caption in enumerate(["01   /   Triangulation","02   /   Common plane","03   /   Exterior loop"]):
        u=L+BODY*(i+.5)/3
        a,b,c,d,e=[(u+dx,y+dy) for dx,dy in [(-56,46),(-25,15),(39,15),(56,52),(0,75)]]
        if i==0:
            for t in [(a,b,c),(a,c,d),(a,d,e)]:
                poly(t,NAVY,"#D8E8EC",1.2)
        else:
            poly([a,b,c,d,e],GREEN,PALE,1.3)
            if i==1:
                doc.setDash(3,2)
                for x,z in [c,d]:
                    line(*a,x,z,TEAL,1)
                doc.setDash()
                line(u,y+39,u-14,y+5,GREEN,1.5)
                poly([(u-14,y+5),(u-14,y+13),(u-8,y+11)],GREEN,GREEN)
        label(u,y+87,caption,8.3,"Strong",NAVY,"center")
    y=para(y+116,"Schematic of one facet. A diagonal used for triangulation disappears if the neighboring faces fit a common plane. The exterior remains constrained by adjacent facets.",size=9.2,leading=13.5,color=DIM)
    y=head(y+16,"Separate two sources of error")
    y=para(y,"First compare the raw mesh coordinates with the vertices of StudioRef.gcs, in the same unscaled frame. Then compare the reconstructed stone with the original OpenGemStudio design using the width normalization on page 2. Both point tests use the worse of the two directed distances.")
    rows=[(k.upper(),f"{results[k]['bytes']:,}",exp(raw[k]["raw_error"]),exp(results[k]["error"]),exp(results[k]["volume"])) for k in ("obj","stl","dxf")]
    y=table(y+10,["File","Bytes","Raw distance","Evertex","Evol"],rows,[80,82,128,107],"lrrrr",row=21.3,number=True)
    y=para(y+12,"All three reconstructions yielded 61 faces in 18 inferred tiers. The worst point error was less than three millionths of the width. We did not supply original tiers, the labels on the XML facets or the STL normal attributes to the fitter.")
    y=note(y+14,"Scale remains ambiguous","The three meshes span about 1.44362 units along X. The files provide no dependable millimeter size for this stone. The browser treats unmarked units as millimeters and flags the assumption. Set a known width or weight before evaluating the result.",True)
    end(y)


def surface_fitting():
    y=start(14,"13   /   Reconstruction","Which facets can we recover?",
      "A closed convex stone is the intersection of its supporting half-spaces. That fact lets us test a proposed schedule directly against the boundary that supplied it.")
    y=head(y,"Build the shell")
    y=para(y,f"The {ref('surface reader','meshcode')} welds equal coordinate triples, removing consecutive duplicate corners. We require one connected shell, two occurrences of every undirected edge and Euler characteristic two. We use the mean of the vertices to choose the outward sign of polygon area vectors. All fitting distances below are fractions of the longest axis-aligned span.")
    y=head(y+16,"Find supporting planes")
    y=para(y,"Starting with the largest unassigned polygon, traverse its neighbors. Accept a neighbor if its normal is within 0.01° of the starting normal and every vertex is within 0.000003 of the starting plane. Sum the oriented area vectors, normalize and locate the new plane through the group’s mean vertex. Test planarity again, then check every vertex against the retained side.")
    y=para(y+9,"For a normal n, the mast angle is atan2(length of its XY projection, |nz|). An azimuth of atan2(nx, -ny) determines a fractional tooth on a provisional 96-tooth gear. We group close angles and offsets and retry with tighter grouping if needed. The reconstruction must preserve all fitted planes, leave no stock faces, match volume within 0.02% and pass a two-way plane test at 0.00001.")
    y=head(y+16,"Controlled exports from the archive")
    y=para(y,"We took the 4,090 already reconstructed stones, exported our own meshes in millimeters and fed each one to the same fitting code. OBJ used polygon loops. STL and DXF used triangles. We recorded face counts, maximum outward excess in X widths and relative error in physical volume, including any change of scale.")
    stats=R["surface_returns"]
    rows=[]
    for k in ("obj","stl","dxf"):
        s=stats[k]
        assert s["ok"]+s["exceptions"]==DV["schedules"]
        rows.append((k.upper(),f"{s['ok']:,}",f"{s['faceMatches']:,}",str(s["exceptions"]),exp(s["excess"]),exp(s["volume"])))
    y=table(y+10,["File","Fit","Same count","Refused","Excess","Volume error"],rows,[57,62,101,84,95],"lrrrrr",row=20,number=True)
    y=para(y+11,"These files exercise our own exporter at high numeric precision. They are easier to reconstruct than many rounded, scanned or heavily subdivided surfaces. The two original open designs include the stock faces used on import.")
    y=note(y+14,"What the boundary cannot say","The gear, tooth zero, grouping, order, material, preform and polish history are not uniquely determined by the surface. A new schedule is a proposal. Keep the source drawing and compare the recovered planes before use.")
    end(y)


def closing():
    y=start(15,"14   /   Reproduction","How to repeat the checks",
      "The repository separates a byte-level survey, numerical geometry tests and desktop observations. Each can be challenged independently.")
    y=head(y,"1    Check file structure")
    y=para(y,f"Open the {ref('research directory','research')} at the version you intend to test. The {ref('Python scanner','audit')} uses the standard library and verifies file digests. Pass a private directory of the 17 listed samples. The optional --fetch flag retrieves missing samples at the pinned revisions. Supply the exact local DataVue ZIP separately if you have it.")
    y=code(y+9,["python3 research/audit.py /path/to/samples --fetch",
       "python3 research/audit.py /path/to/samples --datavue /path/to/Datavue.zip"],9.7)
    y=head(y+17,"2    Exercise the browser code")
    y=para(y,f"The {ref('tests','test')} use the same compiled WebAssembly decoders, TypeScript writers and clipping code as the browser. Run npm ci and npm test first. The {ref('research guide','research')} lists optional environment variables for the public set, collection round trips, reference files and JSON output. The {ref('recorded results','results')} include the measured maxima.")
    y=head(y+17,"3    Check an independent reader")
    y=para(y,"Generate Arrow from the study helper. Open each input separately and record its orientation, ratio, gear, RI and face count. With Arrow.gem active, save GCS, GEM, ASC, OBJ, STL and DXF as StudioRef. Supply that directory to the scanner with --desktop. Check the 0.9 fit and compare the return files to the original pear.")
    y=head(y+17,"Limits of the findings")
    y=para(y,"One desktop release, one collection and a small convenience sample cannot characterize every format revision. Several tests share the same geometry engine in both directions. They can miss matching errors in reader and writer. Only the desktop checks and the independent scans provide a separate reference.")
    y=para(y+9,"We have no basis here for predicting color accuracy, physical yield or machine calibration. The solid model assumes flat convex cuts. Hidden construction steps, material spectra, edit histories, named indices and guide facets have different meanings in different programs. Retain the source and inspect conversion notices.")
    y=note(y+14,"Conclusion","The most informative tests deliberately use redundant evidence. Compare the polygon to its plane, the angle to its normal and the catalog to its directory. An asymmetric control provides an independent check on the final orientation.")
    end(y)


if __name__ == "__main__":
    if STUDY["passes"] != 4*DV["schedules"] or len(SAMPLES["files"]) != 17:
        raise ValueError("Regenerate the full study before building the paper")
    for chapter in (cover,methods,xml,asc,binary,return_study,directory,catalog,outcomes,other_files,thumbnail,figures,surface_controls,surface_fitting,closing):
        chapter()
    doc.save()
