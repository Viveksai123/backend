const express = require('express')
const Case = require('../models/Case')
const { authMiddleware, requireRoles } = require('../middleware/auth')
const { backfillCasesFromReports } = require('../utils/caseBackfill')

const router = express.Router()

const allowedStatuses = ['active', 'in-progress', 'resolved']
const allowedPriorities = ['critical', 'high', 'medium', 'low']

function mapCase(item) {
  return {
    id: item.caseId,
    name: item.name,
    status: item.status,
    priority: item.priority,
    analystName: item.analystName || 'Unassigned',
    investigatorName: item.investigatorName || item.investigator || 'Unassigned',
    analysisSummary: item.analysisSummary || '',
    legalAction: item.legalAction || '',
    investigator: item.investigator,
    threats: item.threats,
    evidence: item.evidence,
    created: item.createdAt,
    lastUpdated: item.updatedAt,
    description: item.description,
    reporterName: item.reporterName || '',
    reporterEmail: item.reporterEmail || '',
  }
}

function buildClaimUpdate(user, caseItem) {
  if (user.role === 'analyst') {
    if (caseItem.analystName && caseItem.analystName !== 'Unassigned' && caseItem.analystName !== user.name) {
      return { error: `Case already claimed by analyst ${caseItem.analystName}` }
    }

    return {
      update: {
        analystName: user.name,
        status: caseItem.status === 'active' ? 'in-progress' : caseItem.status,
      },
    }
  }

  if (user.role === 'investigator') {
    const currentInvestigator = caseItem.investigatorName || caseItem.investigator || 'Unassigned'
    if (currentInvestigator !== 'Unassigned' && currentInvestigator !== user.name && currentInvestigator !== 'Pending assignment') {
      return { error: `Case already claimed by investigator ${currentInvestigator}` }
    }

    return {
      update: {
        investigator: user.name,
        investigatorName: user.name,
        status: caseItem.status === 'active' ? 'in-progress' : caseItem.status,
      },
    }
  }

  return { error: 'Only analysts or investigators can claim cases' }
}

router.use(authMiddleware)

router.get('/', async (req, res) => {
  await backfillCasesFromReports()
  const query = req.user.role === 'user' ? { reporterId: req.user._id } : {}
  const cases = await Case.find(query).sort({ createdAt: -1 }).lean()
  return res.json({ cases: cases.map(mapCase) })
})

router.get('/:caseId', async (req, res) => {
  const caseItem = await Case.findOne({ caseId: req.params.caseId }).lean()

  if (!caseItem) {
    return res.status(404).json({ message: 'Case not found' })
  }

  if (req.user.role === 'user' && String(caseItem.reporterId) !== String(req.user._id)) {
    return res.status(403).json({ message: 'You can only view your own cases' })
  }

  return res.json({ case: mapCase(caseItem) })
})

router.post('/:caseId/claim', requireRoles('analyst', 'investigator'), async (req, res) => {
  const caseItem = await Case.findOne({ caseId: req.params.caseId })

  if (!caseItem) {
    return res.status(404).json({ message: 'Case not found' })
  }

  const { update, error } = buildClaimUpdate(req.user, caseItem)
  if (error) {
    return res.status(409).json({ message: error })
  }

  Object.assign(caseItem, update)
  await caseItem.save()

  return res.json({
    message: `Case ${caseItem.caseId} claimed successfully`,
    case: mapCase(caseItem),
  })
})

router.post('/', requireRoles('admin', 'investigator'), async (req, res) => {
  const { name, description, priority, investigator } = req.body

  if (!name || !String(name).trim()) {
    return res.status(400).json({ message: 'Case name is required' })
  }

  const total = await Case.countDocuments()
  const caseId = `CASE-${String(total + 1).padStart(3, '0')}`

  const created = await Case.create({
    caseId,
    name: String(name).trim(),
    description: String(description || '').trim(),
    priority: allowedPriorities.includes(priority) ? priority : 'medium',
    investigator: String(investigator || 'Unassigned').trim(),
    investigatorName: String(investigator || 'Unassigned').trim(),
    analystName: 'Unassigned',
    analysisSummary: '',
    legalAction: '',
    status: 'active',
    threats: 0,
    evidence: 0,
    createdBy: req.user._id,
    reporterId: null,
    reporterName: '',
    reporterEmail: '',
  })

  return res.status(201).json({ case: mapCase(created) })
})

router.patch('/:caseId', requireRoles('admin', 'investigator', 'analyst'), async (req, res) => {
  const { name, description, priority, status, investigator, investigatorName, analystName, threats, evidence, analysisSummary, legalAction } = req.body

  const update = {}

  if (req.user.role === 'admin') {
    if (typeof name === 'string' && name.trim()) update.name = name.trim()
    if (typeof description === 'string') update.description = description.trim()
    if (allowedPriorities.includes(priority)) update.priority = priority
    if (typeof investigator === 'string' && investigator.trim()) update.investigator = investigator.trim()
    if (typeof investigatorName === 'string' && investigatorName.trim()) update.investigatorName = investigatorName.trim()
    if (typeof analystName === 'string' && analystName.trim()) update.analystName = analystName.trim()
    if (Number.isFinite(Number(threats))) update.threats = Number(threats)
    if (Number.isFinite(Number(evidence))) update.evidence = Number(evidence)
    if (typeof analysisSummary === 'string') update.analysisSummary = analysisSummary.trim()
    if (typeof legalAction === 'string') update.legalAction = legalAction.trim()
  }

  if (req.user.role === 'analyst') {
    update.analystName = req.user.name
    if (allowedStatuses.includes(status)) update.status = status
    if (typeof analysisSummary === 'string') update.analysisSummary = analysisSummary.trim()
  }

  if (req.user.role === 'investigator') {
    update.investigator = req.user.name
    update.investigatorName = req.user.name
    if (allowedStatuses.includes(status)) update.status = status
    if (typeof legalAction === 'string') update.legalAction = legalAction.trim()
    if (Number.isFinite(Number(evidence))) update.evidence = Number(evidence)
  }

  if (req.user.role !== 'admin' && Object.keys(update).length === 0) {
    return res.status(400).json({ message: 'No permitted case updates provided' })
  }

  const caseItem = await Case.findOneAndUpdate({ caseId: req.params.caseId }, { $set: update }, { new: true })

  if (!caseItem) {
    return res.status(404).json({ message: 'Case not found' })
  }

  return res.json({ case: mapCase(caseItem) })
})

router.delete('/:caseId', requireRoles('admin', 'investigator'), async (req, res) => {
  const deleted = await Case.findOneAndDelete({ caseId: req.params.caseId })

  if (!deleted) {
    return res.status(404).json({ message: 'Case not found' })
  }

  return res.json({ message: 'Case deleted' })
})

module.exports = router
