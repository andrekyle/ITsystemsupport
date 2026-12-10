"""Reproduce the supplied instrument without rebuilding or reflowing its pages."""
import hashlib
import json
from pathlib import Path
import pymupdf

source = Path('artifacts/8968 - Assessment Instrument.pdf')
target = Path('public/assessments/67465/8968')
target.mkdir(parents=True, exist_ok=True)
document = pymupdf.open(source)
pages = []
fields = []
for index, page in enumerate(document):
    number = index + 1
    # Glyph outlines retain the source fonts exactly, including rotated labels.
    svg = page.get_svg_image(text_as_path=True)
    (target / f'page-{number}.svg').write_text(svg, encoding='utf-8')
    pages.append({'number': number, 'width': page.rect.width, 'height': page.rect.height, 'text': page.get_text(), 'src': f'/assessments/67465/8968/page-{number}.svg'})
    if number not in [1, 4, 8, 9, 11, 12, 16, 17, 18, 19]:
        continue
    for table in page.find_tables().tables:
        rows = table.extract()
        for row_index, row in enumerate(rows):
            for column, value in enumerate(row):
                rect = table.rows[row_index].cells[column]
                if not rect:
                    continue
                x0, y0, x1, y1 = rect
                is_blank = value == ''
                role = 'learner' if number in [1, 4] else 'assessor'
                if number == 1:
                    if column != 1 or row_index < 1: continue
                    label = rows[row_index][0]
                elif number == 4:
                    if column != 2 or row_index < 2: continue
                    label = f'Question 1, statements {row_index - 1}: fact or opinion and motivation'
                elif number in [18, 19]:
                    if column != 2 or not value or not value.startswith('/'): continue
                    label = f'Assessor score, page {number}, row {row_index + 1} ({value})'
                    # Leave the printed maximum visible at the right.
                    x1 -= 22
                else:
                    if not is_blank or column == 0: continue
                    label = f'Assessor page {number}: {row[0] or "Observation"}, column {column + 1}'
                fields.append({'id': f'p{number}-r{row_index}-c{column}', 'page': number, 'label': label, 'role': role, 'x': x0 + 3, 'y': y0 + 3, 'width': x1-x0-6, 'height': y1-y0-6})

def field(id, page, label, box, role='assessor'):
    fields.append(dict(id=id, page=page, label=label, role=role, **dict(zip(['x','y','width','height'],box))))

# Printed write-in areas inside cells which also contain their own labels.
for number in [8, 11, 16]:
    page = document[number-1]
    for word, label in [('NAME:', 'Name'), ('ID No', 'ID number'), ('DATE:', 'Date'), ('TIME:', 'Time')]:
        for index, rect in enumerate(page.search_for(word)):
            field(f'p{number}-{word[:2]}-{index}', number, f'Checklist {label} {index+1}', [rect.x1+3, rect.y0, (255 if rect.x0<280 else 520)-rect.x1-3, 15])
for number in [9, 12, 17]:
    for label in ['Name of facilitator/ assessor', 'Name of Mentor/Manager', 'Date', 'Signature']:
        for rect in document[number-1].search_for(label):
            if rect.y0 < 80: continue  # Printed revision date in the header is not an answer field.
            field(f'p{number}-{label.replace(" ", "-")}', number, label, [rect.x0, rect.y1+4, 130 if label.startswith('Name') else 100, 28])
for number in [9, 11, 17, 19]:
    for rect in document[number-1].search_for('General comments'):
        field(f'p{number}-comments', number, 'Assessor general comments', [73,rect.y1+5,448,55])

def question(id, label, page, marks, prompt, field_ids=None, context=False):
    return dict(id=id,label=label,page=page,marks=marks,prompt=prompt,fieldIds=field_ids or [id],requiresContext=context)

texts=[p['text'] for p in pages]
questions=[
 question('a-q1','Section A · Question 1',4,6,texts[3].split('Question 1')[1].split('Question 2')[0], [f'p4-r{r}-c2' for r in [2,3,4]]),
 question('a-q2','Section A · Question 2',5,7,texts[3].split('Question 2')[1]+texts[4].split('Question 3')[0]),
 question('a-q3','Section A · Question 3',5,10,texts[4].split('Question 3')[1]),
 question('a-q4','Section A · Question 4',6,4,texts[5].split('Question 4')[1]),
 question('b-t3','Section B · Task 3',13,8,texts[12].split('Task 3')[1].split('Total marks')[0],context=True),
 question('sum-q1','Summative · Question 1',14,6,texts[13].split('Question 1')[1].split('Question 2')[0]),
 question('sum-q2','Summative · Question 2',14,11,texts[13].split('Question 2')[1].split('Question 3')[0],context=True),
 question('sum-q3','Summative · Question 3',14,8,texts[13].split('Question 3')[1]),
 question('sum-t2-plan','Summative · Task 2 presentation plan',15,8,texts[14].split('Task 2')[1].split('II.')[0]),
]
manifest=dict(qualification='67465',unit='8968',sha256=hashlib.sha256(source.read_bytes()).hexdigest(),pages=pages,fields=fields,questions=questions)
Path('src/data/assessment8968.json').write_text(json.dumps(manifest,ensure_ascii=False,indent=2),encoding='utf-8')
print(f'Generated {len(pages)} unchanged vector pages, {len(fields)} positioned fields and {len(questions)} written assessment groups.')
