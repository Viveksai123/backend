const express = require('express')
const Report = require('../models/Report')
const Case = require('../models/Case')
const { authMiddleware } = require('../middleware/auth')
const { backfillCasesFromReports } = require('../utils/caseBackfill')

const router = express.Router()

function dateKey(date) {
  const d = new Date(date)
  return `${d.getUTCFullYear()}-${String(d.getUTCMonth() + 1).padStart(2, '0')}-${String(d.getUTCDate()).padStart(2, '0')}`
}

function severityFromPrediction(prediction) {
  const text = String(prediction || '').toLowerCase()
  if (text.includes('critical')) return 'critical'
  if (text.includes('high')) return 'high'
  if (text.includes('medium')) return 'medium'
  return 'low'
}

router.get('/', authMiddleware, async (_req, res) => {
  await backfillCasesFromReports()
  const [reports, cases] = await Promise.all([
    Report.find().sort({ createdAt: -1 }).limit(1000).lean(),
    Case.find().lean(),
  ])

  const now = new Date()
  const chartData = []

  for (let i = 6; i >= 0; i -= 1) {
    const d = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate() - i))
    const key = dateKey(d)

    const threats = reports.filter((r) => dateKey(r.createdAt) === key).length
    const resolved = cases.filter((c) => c.status === 'resolved' && dateKey(c.updatedAt) === key).length

    chartData.push({
      date: d.toLocaleDateString('en-US', { month: 'short', day: 'numeric' }),
      threats,
      resolved,
    })
  }

  const last7 = chartData.reduce((acc, item) => acc + item.threats, 0)
  const prev7Start = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate() - 13))
  const prev7End = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate() - 7))
  const prev7 = reports.filter((r) => {
    const created = new Date(r.createdAt)
    return created >= prev7Start && created <= prev7End
  }).length
  const threatsTrend = prev7 > 0 ? Math.round(((last7 - prev7) / prev7) * 100) : last7 > 0 ? 100 : 0

  const severityCounts = { critical: 0, high: 0, medium: 0, low: 0 }
  reports.forEach((report) => {
    severityCounts[severityFromPrediction(report.prediction)] += 1
  })

  const recentThreats = reports.slice(0, 5).map((report, index) => ({
    id: index + 1,
    name: report.prediction || report.text || `Evidence #${report.blockchainEvidenceId}`,
    severity: severityFromPrediction(report.prediction),
    time: report.createdAt,
  }))

  const payload = {
    stats: {
      threatsDetected: reports.length,
      casesActive: cases.filter((c) => c.status !== 'resolved').length,
      filesAnalyzed: reports.length,
      threatsTrend,
    },
    chartData,
    threatDistribution: [
      { level: 'Critical', count: severityCounts.critical },
      { level: 'High', count: severityCounts.high },
      { level: 'Medium', count: severityCounts.medium },
      { level: 'Low', count: severityCounts.low },
    ],
    recentThreats,
  }

  return res.json(payload)
})

module.exports = router
