// Medication-list PNG for showing a provider: two sections — scheduled meds
// and as-needed (PRN) meds — each row echoing the on-screen MedicationCard
// (name, dose · schedule, instructions, active/paused + supply).

import type { Medication } from '@shared/care/models'
import { scheduleText, supplyInfo } from './format'
import {
  DISCLAIMER,
  type Doc,
  drawFooter,
  drawHeader,
  type ExportProfile,
  renderDoc,
  sectionLabel,
} from '@/lib/exportCanvas'

const RIGHT_GUTTER = 128 // reserved column for the status/supply text
const STATUS_COLORS = {
  light: { active: '#059669', asNeeded: '#f59e0b', low: '#d97706', empty: '#dc2626' },
  dark: { active: '#34d399', asNeeded: '#fbbf24', low: '#fbbf24', empty: '#f87171' },
}

function statusText(medication: Medication, isPrn: boolean): string {
  if (!medication.isActive) return isPrn ? 'Hidden' : 'Paused'
  return isPrn ? 'As needed' : 'Active'
}

function drawRow(doc: Doc, medication: Medication, isPrn: boolean): void {
  const { ink, muted, faint } = doc.palette
  const colors = STATUS_COLORS[doc.theme]
  const contentX = doc.left + 22
  const detailWidth = doc.width - 22 - RIGHT_GUTTER
  const rowTop = doc.y

  // Status dot, centered on the name line.
  if (doc.paint) {
    doc.ctx.fillStyle = medication.isActive ? (isPrn ? colors.asNeeded : colors.active) : faint
    doc.ctx.beginPath()
    doc.ctx.arc(doc.left + 6, rowTop + 9, 4.5, 0, Math.PI * 2)
    doc.ctx.fill()
  }

  // Right column: status word, then supply beneath it.
  const status = statusText(medication, isPrn)
  doc.drawText(status, doc.right, rowTop, {
    size: 12,
    weight: 600,
    align: 'right',
    color: medication.isActive ? ink : faint,
  })
  const supply = supplyInfo(medication)
  if (supply) {
    doc.drawText(supply.label, doc.right, rowTop + 17, {
      size: 11,
      weight: 500,
      align: 'right',
      color: supply.low ? (supply.empty ? colors.empty : colors.low) : faint,
    })
  }

  // Name.
  doc.drawText(medication.name, contentX, rowTop, { size: 15.5, weight: 650 })
  doc.y = rowTop + 22

  // Dose · schedule.
  const dose = medication.dosage?.trim()
  const detail = dose ? `${dose}  ·  ${scheduleText(medication)}` : scheduleText(medication)
  doc.paragraph(detail, {
    size: 12.5,
    color: muted,
    x: contentX,
    maxWidth: detailWidth,
    lineHeight: 17,
  })

  // Instructions, if any.
  const instructions = medication.instructions?.trim()
  if (instructions) {
    doc.gap(2)
    doc.paragraph(instructions, {
      size: 12,
      italic: true,
      color: muted,
      x: contentX,
      maxWidth: detailWidth,
      lineHeight: 16,
    })
  }

  // Keep the row at least as tall as the right column (status + supply).
  const minBottom = rowTop + (supply ? 34 : 20)
  if (doc.y < minBottom) doc.y = minBottom
}

function drawSection(doc: Doc, title: string, meds: Medication[], isPrn: boolean): void {
  sectionLabel(doc, title, meds.length)
  if (meds.length === 0) {
    doc.line('None on file.', { size: 13, italic: true, color: doc.palette.faint })
    return
  }
  meds.forEach((medication, index) => {
    if (index > 0) {
      doc.gap(11)
      doc.rule(doc.palette.panelEdge)
      doc.gap(11)
    }
    drawRow(doc, medication, isPrn)
  })
}

export function buildMedicationsPng(medications: Medication[], profile: ExportProfile): HTMLCanvasElement {
  const theme = document.documentElement.dataset.theme === 'dark' ? 'dark' : 'light'
  const generatedAt = new Date()
  const scheduled = medications.filter((m) => m.scheduleKind !== 'AS_NEEDED')
  const prn = medications.filter((m) => m.scheduleKind === 'AS_NEEDED')

  return renderDoc((doc) => {
    drawHeader(doc, {
      title: 'Medication List',
      subtitle: profile.name ? `For ${profile.name}` : 'Personal medication summary',
      profile,
      generatedAt,
    })

    drawSection(doc, 'Scheduled medications', scheduled, false)
    doc.gap(24)
    drawSection(doc, 'As-needed (PRN) medications', prn, true)

    drawFooter(doc, DISCLAIMER)
  }, theme)
}
