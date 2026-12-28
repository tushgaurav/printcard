import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import {
  applyTemplate,
  defaultCard,
  detailFonts,
  swapLayout,
  templates,
  cardSizes,
  totalThickness,
  type Card,
} from '../src/card/templates'
import { lettering, loadFonts } from '../src/card/type'
import { bounds } from '../src/card/geometry'
import { compose } from '../src/card/compose'
import { qrPayload, websiteLink } from '../src/card/qr'
import { makeSVG } from '../src/card/svg'
import { checkDetails } from '../src/print/geometry'
import { testStrip } from '../src/card/testStrip'
import type { Point, Ring } from '../src/print/model'

await loadFonts(async (url) => Uint8Array.from(await readFile('public' + url)).buffer)

test('Every preset composes a complete default card with bounded, finite outline groups', () => {
  for (const template of templates) {
    const card = applyTemplate(defaultCard, template)
    const { model, groups, issues } = compose(card)
    assert.deepEqual(issues, [], template.id)
    assert.equal(groups.length, 4, template.id)
    for (const g of groups) {
      assert.ok(g.x >= 0 && g.x + g.w <= model.width, template.id + ' ' + g.id)
      assert.ok(g.y >= 0 && g.y + g.h <= model.height, template.id + ' ' + g.id)
    }
    for (const layer of Object.values(model.art)) {
      assert.ok(layer.length)
      for (const shape of layer)
        for (const ring of shape) {
          assert.ok(ring.length >= 3)
          assert.ok(ring.every((p) => p.every(Number.isFinite)))
        }
    }
  }
})
test('A template switch preserves the user’s details, physical settings and uploaded mark', () => {
  const card: Card = {
    ...defaultCard,
    title: 'My card',
    name: 'Óscar García',
    logo: 'custom',
    upload: {
      name: 'logo.svg',
      shape: [
        [
          [0, 0],
          [1, 0],
          [0, 1],
        ],
      ],
    },
    mode: 'single',
    finish: 'engraved',
    height: 51,
    qr: true,
  }
  const updated = applyTemplate(card, templates[8])
  for (const key of [
    'title',
    'name',
    'contacts',
    'upload',
    'logo',
    'mode',
    'finish',
    'height',
    'qr',
  ] as const)
    assert.deepEqual(updated[key], card[key])
  assert.equal(updated.template, templates[8].id)
})

test('Swapping sides reflows text and moves the logo and QR without reversing their shapes', () => {
  for (const template of templates) {
    for (const qr of [false, true]) {
      const card = { ...applyTemplate(defaultCard, template), qr }
      const a = compose(card)
      const b = compose({ ...card, ...swapLayout(card) })
      assert.deepEqual(b.issues, [], template.id)
      assert.equal(a.model.art.text.length, b.model.art.text.length)
      for (const g of a.groups) {
        const other = b.groups.find((item) => item.id === g.id)!
        assert.ok(Math.abs(other.x + g.x + g.w - card.width) < 0.15, template.id + ' ' + g.id)
        assert.ok(Math.abs(other.y - g.y) < 0.015)
      }
      // A translation preserves the direction of the first edge on every
      // glyph and QR cell, including when the name spans multiple lines.
      a.model.art.text.forEach(([ring], i) => {
        const other = b.model.art.text[i][0]
        assert.ok(Math.abs(ring[1][0] - ring[0][0] - (other[1][0] - other[0][0])) < 1e-5)
      })
    }
  }
  const card: Card = { ...defaultCard, offsets: { name: [3, 2], contacts: [-1, 2] } }
  const opposite = { ...card, ...swapLayout(card) }
  assert.deepEqual(opposite.offsets.name, [-3, 2])
  assert.deepEqual({ ...opposite, ...swapLayout(opposite) }, card)
})

test('A locked palette keeps filament choices while a template changes the layout', () => {
  const card: Card = { ...defaultCard, keepColors: true, logoInk: 'text', swapSides: true }
  const next = applyTemplate(card, templates[2])
  assert.deepEqual(next.colors, card.colors)
  assert.equal(next.logoInk, 'text')
  assert.equal(next.swapSides, true)
  assert.equal(next.template, 'signal')
  assert.deepEqual(
    applyTemplate({ ...card, keepColors: false }, templates[2]).colors,
    templates[2].colors,
  )
})

test('Placing content over a pattern warns without trimming it or changing the placement', () => {
  const card: Card = { ...defaultCard, offsets: { logo: [58, 15] } }
  const placed = compose(card)
  const clear = compose({ ...card, pattern: false })
  const logo = placed.groups.find((g) => g.id === 'logo')!
  assert.equal(logo.conflict, 'pattern')
  assert.deepEqual(logo.offset, [58, 15])
  assert.equal(clear.groups.find((g) => g.id === 'logo')!.conflict, undefined)
  assert.ok(placed.issues.some((i) => i.message.includes('overlap the pattern')))
  assert.ok(!clear.issues.length)
})
test('Long, accented and mixed-alphabet names fit even when dragged past a card edge', () => {
  for (const preset of cardSizes) {
    const card: Card = {
      ...defaultCard,
      ...preset,
      name: 'Văn Đặng · Zając · Αλεξία · Юрий',
      offsets: { name: [100, 100] },
    }
    const { issues, groups } = compose(card)
    assert.ok(!issues.some((i) => i.level === 'error'), JSON.stringify(issues))
    const name = groups.find((g) => g.id === 'name')!
    assert.ok(name.x + name.w <= preset.width && name.y + name.h <= preset.height)
  }
})
test('Unsupported characters are flagged and SVG never contains unescaped user text', () => {
  const card = { ...defaultCard, name: '<script>alert(1)</script>😄' }
  const { model, issues } = compose(card)
  assert.ok(issues.some((i) => i.level === 'error'))
  const svg = makeSVG(model)
  assert.ok(svg.includes('width="85mm"'))
  assert.doesNotMatch(svg, /<script|alert\(|<text|NaN/)
})
test('QR targets follow the website, escape vCard fields and report missing data', () => {
  assert.equal(qrPayload(defaultCard), 'https://morgan.design')
  assert.ok(qrPayload({ ...defaultCard, qrMode: 'vcard', company: 'A,B' }).includes('ORG:A\\,B'))
  assert.ok(compose({ ...defaultCard, qr: true }).module > 0.6)
  assert.ok(
    compose({ ...defaultCard, qr: true, contacts: [] }).issues.some((i) => i.level === 'error'),
  )
})

test('QR websites accept domain names and paths but never silently redirect malformed addresses', () => {
  const site = (value: string): Card => ({
    ...defaultCard,
    qr: true,
    contacts: [{ type: 'website', value }],
  })
  for (const value of [
    'not a website',
    'name@example.com',
    'https://',
    'https://http://example.com',
    'http:/example.com',
    'ftp://example.com',
    'mailto:name@example.com',
  ]) {
    assert.equal(websiteLink(site(value)), null, value)
    for (const qrMode of ['website', 'vcard'] as const) {
      const result = compose({ ...site(value), qrMode })
      assert.equal(result.module, 0)
      assert.ok(result.issues.some((i) => i.level === 'error' && i.message.includes('website')))
    }
  }
  assert.equal(qrPayload(site('//example.com')), 'https://example.com')
  assert.equal(
    qrPayload(site('example.com:8443/work?a=Hello world')),
    'https://example.com:8443/work?a=Hello%20world',
  )
  assert.equal(qrPayload(site('http://例子.测试/')), 'http://例子.测试/')
  const text = {
    ...site('not a website'),
    qrMode: 'custom' as const,
    qrValue: 'mailto:hi@example.com',
  }
  assert.equal(qrPayload(text), text.qrValue)
  assert.ok(compose(text).module)
  assert.ok(compose({ ...site(''), qrMode: 'vcard' }).module)
})

test('Small contact type preserves printable dot islands without enlarging display type', () => {
  const { shapes } = lettering('i.j:', 0, 10, { face: 'detail', size: 3.35, width: 50 })
  const dots = shapes.flat().filter((ring) => bounds([[ring]]).h < 0.8)
  assert.equal(dots.length, 5)
  for (const ring of dots) {
    const box = bounds([[ring]])
    assert.equal(ring.length, 4)
    assert.ok(box.w >= 0.539 && box.h >= 0.539)
  }
  const display = lettering('.', 0, 10, { face: 'detail', size: 10, width: 50 })
  assert.ok(display.shapes[0][0].length > 4)
})

test('A text proof is a translation of the finished lettering, even for moved and wrapped fields', () => {
  const card = {
    ...defaultCard,
    name: 'Serena Martínez-López',
    company: 'Studio 8',
    swapSides: true,
    contacts: [
      { type: 'email' as const, value: 'samantha.clark@mycompany.co' },
      ...defaultCard.contacts.slice(1),
    ],
    offsets: { contacts: [-1, 0.5] as [number, number] },
  }
  const { fields, model } = compose(card)
  assert.equal(fields.length, 4)
  for (const field of fields) {
    const sample = testStrip(model, field)
    assert.equal(sample.thickness, model.thickness)
    assert.equal(sample.relief, model.relief)
    const before = [...field.art.text, ...field.art.accent]
    const after = [...sample.art.text, ...sample.art.accent]
    const box = bounds(after)
    assert.ok(box.x >= 1.999 && box.y >= 1.999)
    assert.ok(sample.width - box.x - box.w >= 1.999 && sample.height - box.y - box.h >= 1.999)
    const dx = box.x - bounds(before).x,
      dy = box.y - bounds(before).y
    assert.equal(before.length, after.length)
    for (const [i, shape] of before.entries())
      for (const [j, ring] of shape.entries())
        for (const [k, [x, y]] of ring.entries()) {
          assert.ok(Math.abs(after[i][j][k][0] - x - dx) < 0.00001)
          assert.ok(Math.abs(after[i][j][k][1] - y - dy) < 0.00001)
        }
  }
})

test('A 0.42 mm wall can follow the default lettering, contact symbols and a wrapped email', async () => {
  const long = 'samantha.clark@mycompany.co'
  const card: Card = {
    ...defaultCard,
    contacts: [{ type: 'email', value: long }, ...defaultCard.contacts.slice(1)],
  }
  for (const design of [defaultCard, card]) {
    const original = compose({ ...design, strengthenText: false })
    const updated = compose(design)
    assert.ok(
      (
        await checkDetails(
          { ...original.model, art: { text: original.lettering, accent: [] } },
          0.42,
        )
      ).length > 15,
    )
    assert.equal(
      (await checkDetails({ ...updated.model, art: { text: updated.lettering, accent: [] } }, 0.42))
        .length,
      0,
    )
    assert.equal(original.lettering.length, updated.lettering.length)
    assert.ok(updated.minType > 3.4)
    const contacts = updated.groups.find((g) => g.id === 'contacts')!
    const narrow = await checkDetails(updated.model, 0.42)
    assert.ok(
      narrow.every(
        (part) => bounds([part]).x > contacts.x + contacts.w || bounds([part]).y < contacts.y,
      ),
    )
  }
  assert.ok(qrPayload({ ...card, qrMode: 'vcard' }).includes('EMAIL:' + long + '\r\n'))
  const contacts = compose(card).groups.find((g) => g.id === 'contacts')!
  assert.ok(contacts.h > 17)
})

test('Titles and contact details stay large enough to read from a 0.4 mm nozzle', () => {
  // Height of the capital letter or digit that starts a line, in mm.
  const capital = (card: Card, id: 'role' | 'contacts', index = 0) =>
    bounds([compose(card).fields.find((f) => f.id === id)!.art.text[index]]).h
  const phone = 'alex@morgan.design'.length + 1
  for (const template of templates) {
    const card = applyTemplate(defaultCard, template)
    assert.ok(capital(card, 'role') > 3.8, template.id)
    assert.ok(capital(card, 'contacts', phone) > 3.4, template.id)
    assert.ok(compose(card).minType > 3.9, template.id)
    assert.deepEqual(compose(card).issues, [], template.id)
    const larger = { ...card, bodySize: 135 }
    assert.ok(capital(larger, 'contacts', phone) > capital(card, 'contacts', phone), template.id)
  }
})

test('A crowded card shares its height between details and warns when they get too small', () => {
  const contacts: Card['contacts'] = [
    ...defaultCard.contacts,
    { type: 'social', value: '@alexmorgan' },
    { type: 'address', value: 'San Francisco, CA' },
  ]
  const crowded = { ...defaultCard, company: 'Morgan Design', contacts }
  const { fields, minType, nameSize } = compose(crowded)
  const size = (id: string) =>
    Math.max(...fields.find((f) => f.id === id)!.art.text.map((letter) => bounds([letter]).h))
  assert.ok(minType > 3.6)
  assert.ok(size('contacts') > size('role') * 0.85)
  assert.ok(nameSize > minType * 1.5)
  const full = { ...crowded, name: 'Maria Fernanda Rodríguez-López', role: 'Design Director' }
  assert.ok(compose(full).issues.some((i) => i.message.includes('too small to read')))
  const calm = compose({ ...full, contacts: contacts.slice(0, 3), logoEnabled: false })
  assert.deepEqual(calm.issues, [])
})

test('An address breaks at the domain, but a phone number stays on one line', () => {
  const contacts: Card['contacts'] = [
    { type: 'email', value: 'samantha.clark@mycompany.co' },
    { type: 'phone', value: '+44 20 7946 0958 ext 12345' },
  ]
  const rows = (index: number) => {
    const { groups } = compose({ ...defaultCard, contacts: [contacts[index]] })
    return groups.find((g) => g.id === 'contacts')!.h
  }
  assert.ok(rows(0) > 8)
  assert.ok(rows(1) < 6)
})

test('Long titles and organizations wrap without shortening the printed text or vCard', () => {
  const card = {
    ...defaultCard,
    name: 'Dana Lee',
    role: 'Senior Director, Strategy & Communications',
    company: 'Museum of Science and Industry',
  }
  const single = compose({ ...card, strengthenText: false })
  const wrapped = compose(card)
  assert.ok(single.minType < 2.5 && wrapped.minType > 3)
  assert.equal(wrapped.lettering.length, single.lettering.length)
  assert.deepEqual(wrapped.issues, [])
  for (const id of ['role', 'company']) {
    const height = (result: typeof single) => result.groups.find((g) => g.id === id)!.h
    assert.ok(height(wrapped) > height(single) * 1.6, id)
  }
  const payload = qrPayload({ ...card, qrMode: 'vcard' })
  assert.ok(payload.includes('TITLE:Senior Director\\, Strategy & Communications\r\n'))
  assert.ok(payload.includes('ORG:' + card.company + '\r\n'))
})

test('Strengthened outlines that meet are joined instead of cutting into each other', () => {
  const crosses = (a: Ring, b: Ring) => {
    const side = (p: Point, q: Point, r: Point) =>
      Math.sign((q[0] - p[0]) * (r[1] - p[1]) - (q[1] - p[1]) * (r[0] - p[0]))
    return a.some((p, i) => {
      const q = a[(i + 1) % a.length]
      return b.some((r, j) => {
        const s = b[(j + 1) % b.length]
        return side(p, q, r) * side(p, q, s) < 0 && side(r, s, p) * side(r, s, q) < 0
      })
    })
  }
  for (const [face, text] of [
    ['syne', 'kK'],
    ['bodoni', 'őďű'],
    ['lora', 'äïöü%'],
    ['fraunces', 'ïő%'],
    ['detail', 'őű&@8'],
  ] as const) {
    const { shapes } = lettering(text, 0, 8, { face, size: 5, width: 60, lineWidth: 0.42 })
    assert.equal(shapes.length, text.length)
    for (const [index, shape] of shapes.entries())
      for (const [i, ring] of shape.entries())
        assert.ok(!shape.slice(i + 1).some((other) => crosses(ring, other)), face + text[index])
  }
  // Syne draws this letter in two parts, which should print as one.
  const [k] = lettering('k', 0, 8, { face: 'syne', size: 7, width: 60, lineWidth: 0.42 }).shapes
  assert.equal(k.length, 1)
})

test('Strengthening small type leaves a gap below each detached dot and accent', () => {
  for (const char of ['i', 'j', 'ó', 'ü', 'Á']) {
    const { shapes } = lettering(char, 0, 5, {
      face: 'detail',
      size: 3.7,
      width: 20,
      lineWidth: 0.42,
    })
    const boxes = shapes[0].map((ring) => bounds([[ring]]))
    const body = boxes.reduce((a, b) => (a.h > b.h ? a : b))
    const marks = boxes.filter((box) => box.y < body.y)
    assert.equal(marks.length, char === 'ü' ? 2 : 1, char)
    for (const mark of marks) assert.ok(body.y - mark.y - mark.h > 0.12, char)
  }
})

test('Monospaced phone numbers leave room beside the center of each dotted zero', () => {
  for (const lineWidth of [0.38, 0.4, 0.42, 0.45, 0.48]) {
    const style = { face: 'mono' as const, size: 3.72, width: 20, lineWidth }
    const [zero] = lettering('0', 0, 5, style).shapes
    assert.equal(zero.length, 3)
    const [, opening, dot] = zero.map((ring) => bounds([[ring]])).sort((a, b) => b.w - a.w)
    assert.ok(dot.w >= lineWidth && dot.h >= lineWidth)
    assert.ok(dot.x - opening.x >= lineWidth / 4)
    assert.ok(opening.x + opening.w - dot.x - dot.w >= lineWidth / 4)
    const [small] = lettering('0', 0, 5, { ...style, size: 2.5 }).shapes
    assert.equal(small.length, 2)
  }
})

test('All detail fonts keep the sample contact strokes connected at a 0.3 mm line width', async () => {
  for (const { id: bodyFont, label } of detailFonts) {
    const { model } = compose({
      ...defaultCard,
      bodyFont,
      logoEnabled: false,
      contactIcons: false,
      name: '',
      pattern: false,
    })
    const narrow = await checkDetails(model, 0.3)
    assert.equal(narrow.length, 0, label)
    // A wider stroke must not fill the counters in the email address.
    const face = bodyFont === 'sans' ? 'detail' : bodyFont
    const { shapes } = lettering('ode', 1, 5, { face, size: 3.35, width: 35 })
    for (const shape of shapes) {
      assert.equal(shape.length, 2, label)
      const hole = shape.map((ring) => bounds([[ring]])).sort((a, b) => a.h - b.h)[0]
      assert.ok(hole.w > 0.4 && hole.h > 0.2, label)
    }
  }
})

test('All moveable groups stay inside rounded corners, even on a narrow card', () => {
  for (const preset of [...cardSizes, { width: 55, height: 40 }]) {
    for (const [x, y] of [
      [-100, -100],
      [100, -100],
      [100, 100],
      [-100, 100],
    ]) {
      const card: Card = {
        ...defaultCard,
        ...preset,
        radius: 12,
        qr: true,
        offsets: {
          name: [x, y],
          role: [x, y],
          contacts: [x, y],
          logo: [x, y],
          qr: [x, y],
        },
      }
      for (const group of compose(card).groups) {
        const dx = Math.max(0, 12 - Math.min(group.x, card.width - group.x - group.w))
        const dy = Math.max(0, 12 - Math.min(group.y, card.height - group.y - group.h))
        assert.ok(Math.hypot(dx, dy) <= 11.000001, group.id + ' is outside the 1 mm border')
      }
    }
  }
})

test('Balanced name wrapping preserves manual choices and the increase in type size', () => {
  const long = { ...defaultCard, name: 'Maria Fernanda Rodríguez-López' }
  const two = compose(long)
  const one = compose({ ...long, nameLines: 'one' })
  assert.equal(two.nameLines, 2)
  assert.equal(one.nameLines, 1)
  assert.ok(two.nameSize > one.nameSize * 1.7)
  assert.ok(one.issues.some((issue) => issue.message.includes('name is small')))
  assert.equal(compose({ ...long, name: 'Fernanda', nameLines: 'two' }).nameLines, 1)
  assert.equal(compose({ ...defaultCard, nameLines: 'two' }).nameLines, 2)
  assert.equal(compose({ ...defaultCard, nameSize: 120 }).nameLines, 2)
  assert.equal(compose(defaultCard).nameLines, 1)
})

test('All template columns allow a company, five contact rows and a long accented name', () => {
  const full: Card = {
    ...defaultCard,
    name: 'Maria Fernanda Rodríguez-López',
    company: 'Cedar Studio',
    contacts: [
      ...defaultCard.contacts,
      { type: 'address', value: 'San Francisco, CA' },
      { type: 'social', value: '@cedarstudio' },
    ],
  }
  for (const t of templates) {
    for (const size of [cardSizes[0], cardSizes[1], cardSizes[4], { width: 55, height: 40 }]) {
      const { groups, issues } = compose({ ...applyTemplate(full, t), ...size })
      assert.ok(
        !issues.some((i) => i.message.includes('overlap') || i.level === 'error'),
        t.id + ' ' + JSON.stringify(issues),
      )
      const company = groups.find((item) => item.id === 'company')!
      const contacts = groups.find((item) => item.id === 'contacts')!
      assert.ok(company.y + company.h < contacts.y, t.id)
    }
  }
})

test('Relief and color constraints keep the requested settings in the editable project', () => {
  const draft = { ...defaultCard, linkColors: true, thickness: 0.6, relief: 0.8 }
  const thin = compose(draft).model
  assert.equal(thin.relief, 0.2)
  assert.equal(thin.colors.accent, thin.colors.text)
  assert.equal(totalThickness(thin), 0.8)
  const restored = compose({ ...draft, linkColors: false, thickness: 2 }).model
  assert.equal(restored.relief, 0.8)
  assert.equal(restored.colors.accent, defaultCard.colors.accent)
  const blank = compose({
    ...defaultCard,
    pattern: false,
    name: '',
    role: '',
    contacts: [],
    logoEnabled: false,
  }).model
  assert.equal(totalThickness(blank), defaultCard.thickness)
})

test('Changing QR size reserves a square separate from actual artwork and contact fields', () => {
  const full: Card = {
    ...defaultCard,
    name: 'Taylor Winters',
    company: 'Morgan Design',
    bodySize: 135,
    qr: true,
    contacts: [
      ...defaultCard.contacts,
      { type: 'address', value: 'San Francisco' },
      { type: 'social', value: '@winter' },
    ],
  }
  for (const t of templates)
    for (const qrSize of [14, undefined, 50]) {
      const result = compose({ ...applyTemplate(full, t), bodySize: 135, qrSize })
      const code = result.groups.find((g) => g.id === 'qr')!
      assert.ok(code.w === code.h && code.w >= 14 && code.w <= 39.1)
      assert.ok(result.module > 0)
      assert.ok(
        !result.issues.some((i) => i.message.includes('overlap') || i.level === 'error'),
        t.id,
      )
    }
  const small = compose({ ...full, qrSize: 14 })
  assert.ok(small.issues.some((i) => i.message.includes('cells')))
  assert.match(qrPayload({ ...full, qrMode: 'vcard' }), /NOTE:San Francisco\\n@winter/)
  const empty = compose({ ...full, qrMode: 'vcard', name: '', company: '' })
  assert.ok(empty.issues.some((i) => i.level === 'error' && i.message.includes('name or company')))
})
