const Case = require('../models/Case')
const Report = require('../models/Report')

async function backfillCasesFromReports() {
  const reportsWithoutCases = await Report.find({
    $or: [{ caseId: { $exists: false } }, { caseId: '' }, { caseId: null }],
  })
    .sort({ createdAt: 1 })
    .lean()

  if (reportsWithoutCases.length === 0) {
    return 0
  }

  let total = await Case.countDocuments()

  for (const report of reportsWithoutCases) {
    total += 1
    const caseId = `CASE-${String(total).padStart(3, '0')}`
    const createdCase = await Case.create({
      caseId,
      name: `${report.category || 'Evidence Case'} ${report.blockchainEvidenceId}`,
      description: report.text || `Case created from evidence ${report.blockchainEvidenceId}`,
      priority: 'medium',
      investigator: 'Pending assignment',
      investigatorName: 'Pending assignment',
      analystName: 'Unassigned',
      analysisSummary: '',
      legalAction: '',
      status: 'active',
      threats: 0,
      evidence: 1,
      createdBy: report.uploadedBy || null,
      reporterId: report.uploadedBy || null,
      reporterName: '',
      reporterEmail: '',
    })

    await Report.updateOne({ _id: report._id }, { $set: { caseId: createdCase.caseId } })
  }

  return reportsWithoutCases.length
}

module.exports = {
  backfillCasesFromReports,
}
