import { h, render } from 'vue'
import { jsPDF } from 'jspdf'
import PlanScene from './PlanScene.vue'
import { groupsByTable, tableKind, type Space, type Workspace } from './model'

async function picture(space: Space, data: Workspace, overflow: Record<string, number>, image?: string) {
  const scale = 2800 / Math.max(space.width, space.height)
  const width = Math.max(1, Math.round(space.width * scale)),
    height = Math.max(1, Math.round(space.height * scale))
  const holder = document.createElement('div')
  render(
    h(
      'svg',
      { xmlns: 'http://www.w3.org/2000/svg', width, height, viewBox: [0, 0, space.width, space.height].join(' ') },
      [
        h(PlanScene, {
          space,
          objects: data.objects.filter((o) => o.spaceId === space.id),
          assignments: data.assignments,
          image,
          overflow,
        }),
      ],
    ),
    holder,
  )
  const source = new XMLSerializer().serializeToString(holder.firstElementChild!)
  render(null, holder)
  const url = URL.createObjectURL(new Blob([source], { type: 'image/svg+xml;charset=utf-8' }))
  try {
    const raster = new Image()
    raster.src = url
    await raster.decode()
    const canvas = document.createElement('canvas')
    canvas.width = width
    canvas.height = height
    const ctx = canvas.getContext('2d')
    if (!ctx) throw new Error('No se pudo dibujar el plano')
    ctx.fillStyle = '#fffdf9'
    ctx.fillRect(0, 0, width, height)
    ctx.drawImage(raster, 0, 0)
    return canvas.toDataURL('image/jpeg', 0.96)
  } finally {
    URL.revokeObjectURL(url)
  }
}
export async function exportPlan(
  eventName: string,
  data: Workspace,
  spaces: Space[],
  listing: boolean,
  background: (space: Space) => Promise<string | undefined>,
) {
  const groups = groupsByTable(data)
  const excess: Record<string, number> = {}
  for (const object of data.objects) {
    const occupied = groups.get(object.id)?.reduce((sum, g) => sum + g.places, 0) ?? 0
    excess[object.id] = Math.max(0, occupied - object.capacity)
  }
  const pdf = new jsPDF({ orientation: 'landscape', unit: 'mm', format: 'a4', compress: true })
  function heading(title: string, subtitle: string) {
    pdf.setTextColor('#332f2a')
    pdf.setFont('helvetica', 'bold')
    pdf.setFontSize(17)
    const lines = pdf.splitTextToSize(title, 267) as string[]
    pdf.text(lines, 14, 17)
    const y = 18 + lines.length * 6
    pdf.setFont('helvetica', 'normal')
    pdf.setFontSize(10)
    const sub = pdf.splitTextToSize(subtitle, 267) as string[]
    pdf.text(sub, 14, y)
    return y + sub.length * 4 + 5
  }
  for (const [index, space] of spaces.entries()) {
    if (index) pdf.addPage()
    const tables = data.objects.filter((o) => o.spaceId === space.id && tableKind(o.kind))
    const overflow = tables.reduce((total, table) => total + (excess[table.id] ?? 0), 0)
    const y = heading(
      space.name,
      eventName +
        '  |  ' +
        space.width +
        ' × ' +
        space.height +
        ' m' +
        (overflow ? '  |  Sobrecupo: ' + overflow + ' plazas' : ''),
    )
    const scale = Math.min(269 / space.width, (193 - y) / space.height)
    const w = space.width * scale,
      height = space.height * scale
    pdf.addImage(
      await picture(space, data, excess, await background(space)),
      'JPEG',
      (297 - w) / 2,
      y + (193 - y - height) / 2,
      w,
      height,
    )
  }
  if (listing) {
    for (const space of spaces) {
      pdf.addPage()
      let y = 0
      function columns() {
        y = heading('Asignaciones · ' + space.name, eventName)
        pdf.setFillColor('#e6ece7')
        pdf.rect(14, y, 269, 9, 'F')
        pdf.setFontSize(10)
        pdf.text('Titular', 17, y + 6)
        pdf.text('Silla', 179, y + 6)
        pdf.text('Acompañantes', 209, y + 6)
        pdf.text('Plazas', 263, y + 6)
        y += 15
      }
      columns()
      const tables = data.objects.filter((o) => o.spaceId === space.id && tableKind(o.kind))
      if (!tables.length) pdf.text('Este espacio aún no tiene mesas.', 17, y)
      for (const table of tables) {
        const rows = groups.get(table.id) ?? []
        const occupied = rows.reduce((n, r) => n + r.places, 0)
        const tableTitle =
          table.name +
          '  ·  ' +
          occupied +
          '/' +
          table.capacity +
          ' plazas' +
          (occupied > table.capacity ? '  ·  Sobrecupo de ' + (occupied - table.capacity) : '')
        function tableHeading() {
          pdf.setFont('helvetica', 'bold')
          const lines = pdf.splitTextToSize(tableTitle, 260) as string[]
          pdf.text(lines, 17, y)
          y += lines.length * 4 + 3
          pdf.setFont('helvetica', 'normal')
        }
        if (y > 173) {
          pdf.addPage()
          columns()
        }
        tableHeading()
        if (!rows.length) {
          pdf.text('Sin asignaciones', 17, y)
          y += 7
        }
        for (const row of rows) {
          const lines = pdf.splitTextToSize(row.name, 150) as string[]
          if (y + lines.length * 4 > 192) {
            pdf.addPage()
            columns()
            tableHeading()
          }
          pdf.text(lines, 17, y)
          pdf.text(row.seat === null ? 'Libre' : String(row.seat), 179, y)
          pdf.text(String(row.companions), 209, y)
          pdf.text(String(row.places), 263, y)
          y += lines.length * 4 + 3
        }
        y += 3
      }
    }
  }
  const pages = pdf.getNumberOfPages()
  for (let i = 1; i <= pages; i++) {
    pdf.setPage(i)
    pdf.setFontSize(8)
    pdf.setTextColor('#59564e')
    pdf.text('Treenvite', 14, 202)
    pdf.text(i + ' / ' + pages, 282, 202, { align: 'right' })
  }
  pdf.save('Plano de mesas - ' + eventName.replace(/[^\p{L}\p{N} ._-]/gu, '') + '.pdf')
}
