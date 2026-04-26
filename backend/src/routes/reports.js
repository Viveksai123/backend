const express = require('express')
const fs = require('fs')
const path = require('path')
const multer = require('multer')
const Report = require('../models/Report')
const Case = require('../models/Case')
const { authMiddleware, requireRoles } = require('../middleware/auth')
const { backfillCasesFromReports } = require('../utils/caseBackfill')

const router = express.Router()

const storageDir = path.join(process.cwd(), 'storage')
fs.mkdirSync(storageDir, { recursive: true })

const upload = multer({
  storage: multer.diskStorage({
    destination: (_req, _file, cb) => cb(null, storageDir),
    filename: (_req, file, cb) => cb(null, `${Date.now()}-${file.originalname.replace(/\s+/g, '_')}`),
  }),
  limits: { fileSize: 100 * 1024 * 1024 },
})

function mapReport(report) {
  return {
    id: report._id.toString(),
    blockchainEvidenceId: report.blockchainEvidenceId,
    text: report.text,
    prediction: report.prediction,
    confidence: report.confidence,
    category: report.category,
    cid: report.cid,
    fileHash: report.fileHash,
    txHash: report.txHash,
    walletAddress: report.walletAddress,
    location: report.location || null,
    caseId: report.caseId || '',
    createdAt: report.createdAt,
    updatedAt: report.updatedAt,
  }
}

async function claimCaseForReviewer({ report, user }) {
  if (!report.caseId) {
    throw new Error('This evidence is not linked to a case yet')
  }

  const linkedCase = await Case.findOne({ caseId: report.caseId })
  if (!linkedCase) {
    throw new Error('Linked case not found')
  }

  if (user.role === 'analyst') {
    if (linkedCase.analystName && linkedCase.analystName !== 'Unassigned' && linkedCase.analystName !== user.name) {
      throw new Error(`Case already claimed by analyst ${linkedCase.analystName}`)
    }

    linkedCase.analystName = user.name
  }

  if (user.role === 'investigator') {
    const currentInvestigator = linkedCase.investigatorName || linkedCase.investigator || 'Unassigned'
    if (currentInvestigator !== 'Unassigned' && currentInvestigator !== 'Pending assignment' && currentInvestigator !== user.name) {
      throw new Error(`Case already claimed by investigator ${currentInvestigator}`)
    }

    linkedCase.investigator = user.name
    linkedCase.investigatorName = user.name
  }

  if (linkedCase.status === 'active') {
    linkedCase.status = 'in-progress'
  }

  await linkedCase.save()
  return linkedCase
}

async function ensureCaseForReport({ report, user, category, text }) {
  if (report.caseId) {
    const existingCase = await Case.findOne({ caseId: report.caseId })
    if (existingCase) {
      return existingCase
    }
  }

  const total = await Case.countDocuments()
  const caseId = `CASE-${String(total + 1).padStart(3, '0')}`
  const createdCase = await Case.create({
    caseId,
    name: `${category || 'Evidence Case'} ${report.blockchainEvidenceId}`,
    description: text || `Case created from evidence ${report.blockchainEvidenceId}`,
    priority: 'medium',
    investigator: user.role === 'user' ? 'Pending assignment' : user.name,
    status: 'active',
    threats: 0,
    evidence: 1,
    createdBy: user._id,
    reporterId: user.role === 'user' ? user._id : null,
    reporterName: user.role === 'user' ? user.name : '',
    reporterEmail: user.role === 'user' ? user.email : '',
  })

  return createdCase
}

async function uploadFileToIpfs(file) {
  const ipfsUrl = process.env.IPFS_API_ADD_URL || 'http://127.0.0.1:5001/api/v0/add?pin=true'
  const fileBuffer = await fs.promises.readFile(file.path)
  const form = new FormData()
  const blob = new Blob([fileBuffer], { type: file.mimetype || 'application/octet-stream' })

  form.append('file', blob, file.originalname)

  const headers = {}
  if (process.env.IPFS_API_AUTH) {
    headers.Authorization = process.env.IPFS_API_AUTH
  }

  const ipfsRes = await fetch(ipfsUrl, {
    method: 'POST',
    headers,
    body: form,
  })

  const rawBody = await ipfsRes.text()

  if (!ipfsRes.ok) {
    throw new Error(`IPFS gateway rejected the upload (${ipfsRes.status}): ${rawBody || 'no response body'}`)
  }

  const lastLine = rawBody.trim().split('\n').filter(Boolean).pop() || rawBody.trim()

  let parsed = null
  if (lastLine) {
    try {
      parsed = JSON.parse(lastLine)
    } catch (_error) {
      parsed = null
    }
  }

  const cid = parsed?.Hash || parsed?.cid || parsed?.Cid?.['/'] || null
  if (!cid) {
    throw new Error('IPFS upload completed without returning a CID')
  }

  return cid
}

router.get('/', authMiddleware, async (req, res) => {
  await backfillCasesFromReports()
  const query = {}

  if (req.user.role === 'user') {
    query.uploadedBy = req.user._id
  }

  const reports = await Report.find(query).sort({ createdAt: -1 }).limit(200).lean()
  return res.json({ reports: reports.map(mapReport) })
})

router.get('/:blockchainEvidenceId', authMiddleware, async (req, res) => {
  const report = await Report.findOne({ blockchainEvidenceId: req.params.blockchainEvidenceId }).lean()

  if (!report) {
    return res.status(404).json({ message: 'Report not found' })
  }

  if (req.user.role === 'user' && String(report.uploadedBy) !== String(req.user._id)) {
    return res.status(403).json({ message: 'You can only view your own evidence' })
  }

  return res.json({ report: mapReport(report) })
})

router.post('/:blockchainEvidenceId/claim', authMiddleware, requireRoles('analyst', 'investigator'), async (req, res) => {
  const report = await Report.findOne({ blockchainEvidenceId: req.params.blockchainEvidenceId })

  if (!report) {
    return res.status(404).json({ message: 'Report not found' })
  }

  try {
    const linkedCase = await claimCaseForReviewer({ report, user: req.user })

    return res.json({
      message: `Evidence ${report.blockchainEvidenceId} claimed successfully`,
      report: mapReport(report),
      case: {
        id: linkedCase.caseId,
        analystName: linkedCase.analystName || 'Unassigned',
        investigatorName: linkedCase.investigatorName || linkedCase.investigator || 'Unassigned',
        status: linkedCase.status,
      },
    })
  } catch (error) {
    return res.status(409).json({ message: error.message || 'Failed to claim evidence' })
  }
})

router.post('/', authMiddleware, requireRoles('user'), async (req, res) => {
  const {
    blockchainEvidenceId,
    text,
    prediction,
    confidence,
    category,
    cid,
    fileHash,
    txHash,
    walletAddress,
    location,
  } = req.body

  if (!blockchainEvidenceId) {
    return res.status(400).json({ message: 'blockchainEvidenceId is required' })
  }

  let report = await Report.findOneAndUpdate(
    { blockchainEvidenceId: String(blockchainEvidenceId) },
    {
      $set: {
        text: text || '',
        prediction: prediction || '',
        confidence: Number.isFinite(Number(confidence)) ? Number(confidence) : 0,
        category: category || 'Uncategorized',
        cid: cid || '',
        fileHash: fileHash || '',
        txHash: txHash || '',
        walletAddress: walletAddress || '',
        location: {
          latitude: Number.isFinite(Number(location?.latitude)) ? Number(location.latitude) : null,
          longitude: Number.isFinite(Number(location?.longitude)) ? Number(location.longitude) : null,
          label: location?.label || '',
          mapUrl: location?.mapUrl || '',
        },
        uploadedBy: req.user._id,
      },
    },
    { upsert: true, new: true, setDefaultsOnInsert: true }
  )

  const linkedCase = await ensureCaseForReport({
    report,
    user: req.user,
    category: category || 'Evidence Submission',
    text: text || '',
  })

  if (report.caseId !== linkedCase.caseId) {
    report = await Report.findOneAndUpdate(
      { _id: report._id },
      { $set: { caseId: linkedCase.caseId } },
      { new: true }
    )
  }

  return res.status(201).json({ report: mapReport(report) })
})

router.post('/upload', authMiddleware, requireRoles('user'), upload.single('file'), async (req, res) => {
  if (!req.file) {
    return res.status(400).json({ message: 'file is required' })
  }

  try {
    const cid = await uploadFileToIpfs(req.file)

    return res.status(201).json({
      filename: req.file.filename,
      path: req.file.path,
      size: req.file.size,
      cid,
    })
  } catch (error) {
    return res.status(502).json({
      message: 'Evidence upload reached the server, but IPFS storage failed',
      error: error instanceof Error ? error.message : 'Unknown IPFS error',
      filename: req.file.filename,
      path: req.file.path,
      size: req.file.size,
      cid: null,
    })
  }
})

module.exports = router
