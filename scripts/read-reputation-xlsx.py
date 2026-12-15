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
   rows=[]; cell_types=[]
   for row in E.fromstring(z.read(name)).findall('.//m:sheetData/m:row',N):
    cells={}; types={}
    for c in row:
     v=c.find('m:v',N);val=v.text if v is not None else None
     if c.get('t')=='s' and val is not None:val=ss[int(val)]
     if c.get('t')=='inlineStr':val=''.join(c.find('m:is',N).itertext())
     cells[re.sub('[0-9]','',c.get('r'))]=val
     types[re.sub('[0-9]','',c.get('r'))]=c.get('t','n')
    rows.append(cells)
    cell_types.append(types)
   if rows:
    h=rows[0]
    if len(set(h.values()))!=len(h):raise ValueError('Duplicate headers')
    for r,types in zip(rows[1:],cell_types[1:]):
     for k,label in h.items():
      if label and label.endswith('ID') and r.get(k) and types.get(k)=='n' and (len(r[k])>15 or 'e' in r[k].lower()):
       raise ValueError('Numeric ID may have lost precision; export it as text')
    sheets.append({'sheet':name,'headers':list(h.values()),'rows':[{v:r.get(k) for k,v in h.items()} for r in rows[1:]]})
  books.append(sheets)
print(json.dumps(books,ensure_ascii=False))
