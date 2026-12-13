"""Read values without executing workbook formulas, links or macros."""
import sys,json,zipfile,xml.etree.ElementTree as E,re
N={'m':'http://schemas.openxmlformats.org/spreadsheetml/2006/main'}
books=[]
for path in sys.argv[1:]:
 with zipfile.ZipFile(path) as z:
  if sum(f.file_size for f in z.infolist())>50000000:raise ValueError('File too large')
  ss=[''.join(x.itertext()) for x in E.fromstring(z.read('xl/sharedStrings.xml'))] if 'xl/sharedStrings.xml' in z.namelist() else []
  sheets=[]
  for name in z.namelist():
   if not re.fullmatch(r'xl/worksheets/sheet\d+\.xml',name):continue
   rows=[]
   for row in E.fromstring(z.read(name)).findall('.//m:sheetData/m:row',N):
    cells={}
    for c in row:
     v=c.find('m:v',N);val=v.text if v is not None else None
     if c.get('t')=='s' and val is not None:val=ss[int(val)]
     if c.get('t')=='inlineStr':val=''.join(c.find('m:is',N).itertext())
     cells[re.sub('[0-9]','',c.get('r'))]=val
    rows.append(cells)
   if rows:
    h=rows[0]
    if len(set(h.values()))!=len(h):raise ValueError('Duplicate headers')
    sheets.append({'sheet':name,'headers':list(h.values()),'rows':[{v:r.get(k) for k,v in h.items()} for r in rows[1:]]})
  books.append(sheets)
print(json.dumps(books,ensure_ascii=False))
