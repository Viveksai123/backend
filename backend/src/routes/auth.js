const express = require('express')
const fs = require('fs')
const path = require('path')
const multer = require('multer')
const { OAuth2Client } = require('google-auth-library')
const User = require('../models/User')
const { authMiddleware, requireRoles } = require('../middleware/auth')
const { hashPassword, verifyPassword, signEncryptedToken } = require('../utils/crypto')

const router = express.Router()
const googleClient = new OAuth2Client(process.env.GOOGLE_CLIENT_ID)
const publicRoles = ['user', 'analyst', 'investigator']
const privilegedRoles = ['analyst', 'investigator']
const testMultiRoleEmail = (process.env.TEST_MULTI_ROLE_EMAIL || 'periketiviveksai04@gmail.com').toLowerCase().trim()

const proofStorageDir = path.join(process.cwd(), 'storage', 'id-proofs')
fs.mkdirSync(proofStorageDir, { recursive: true })

const uploadProof = multer({
  storage: multer.diskStorage({
    destination: (_req, _file, cb) => cb(null, proofStorageDir),
    filename: (_req, file, cb) => cb(null, `${Date.now()}-${file.originalname.replace(/\s+/g, '_')}`),
  }),
  limits: { fileSize: 25 * 1024 * 1024 },
})

function sanitizeUser(user) {
  return {
    id: user._id.toString(),
    name: user.name,
    email: user.email,
    role: user.role,
    requestedRole: user.requestedRole || user.role,
    approvalStatus: user.approvalStatus || 'approved',
    provider: user.provider,
    idProofFilename: user.idProofFilename || '',
    idProofPath: user.idProofPath || '',
    lastLoginAt: user.lastLoginAt || null,
    previousLoginAt: user.previousLoginAt || null,
  }
}

function mapAdminUser(user) {
  return {
    id: user._id.toString(),
    name: user.name,
    email: user.email,
    role: user.role,
    requestedRole: user.requestedRole || user.role,
    approvalStatus: user.approvalStatus || 'approved',
    provider: user.provider,
    idProofFilename: user.idProofFilename || '',
    idProofPath: user.idProofPath || '',
    idProofUrl: user.idProofPath ? `/storage/id-proofs/${path.basename(user.idProofPath)}` : '',
    lastLoginAt: user.lastLoginAt || null,
    previousLoginAt: user.previousLoginAt || null,
    createdAt: user.createdAt,
  }
}

function resolveRequestedRole(role) {
  return publicRoles.includes(role) ? role : 'user'
}

function shouldAllowTestRoleOverride(email) {
  return String(email || '').toLowerCase().trim() === testMultiRoleEmail
}

function withEffectiveRole(user, requestedRole) {
  if (shouldAllowTestRoleOverride(user.email) && publicRoles.includes(requestedRole)) {
    return {
      ...user.toObject(),
      role: requestedRole,
    }
  }

  return user
}

function buildRoleAssignment(requestedRole, file) {
  const normalizedRole = resolveRequestedRole(requestedRole)
  const requiresApproval = privilegedRoles.includes(normalizedRole)

  if (requiresApproval && !file) {
    throw new Error('ID proof is required for analyst or investigator requests')
  }

  return {
    role: requiresApproval ? 'user' : 'user',
    requestedRole: normalizedRole,
    approvalStatus: requiresApproval ? 'pending' : 'approved',
    idProofFilename: file?.filename || '',
    idProofPath: file?.path || '',
    idProofUploadedAt: file ? new Date() : null,
  }
}

async function markLogin(user) {
  const now = new Date()
  const previousLoginAt = user.lastLoginAt || null

  user.previousLoginAt = previousLoginAt
  user.lastLoginAt = now
  await user.save()

  return user
}

async function verifyGoogleCredential(credential) {
  if (!credential) {
    throw new Error('Google credential token is required')
  }

  if (!process.env.GOOGLE_CLIENT_ID) {
    throw new Error('GOOGLE_CLIENT_ID is not configured')
  }

  const ticket = await googleClient.verifyIdToken({
    idToken: credential,
    audience: process.env.GOOGLE_CLIENT_ID,
  })

  const payload = ticket.getPayload()
  if (!payload || !payload.email) {
    throw new Error('Invalid Google token payload')
  }

  return payload
}

router.post('/register', uploadProof.single('idProof'), async (req, res) => {
  try {
    const { name, email, password, role } = req.body

    if (!name || !email || !password) {
      return res.status(400).json({ message: 'name, email and password are required' })
    }

    const normalizedEmail = String(email).toLowerCase().trim()
    const existing = await User.findOne({ email: normalizedEmail })
    if (existing) {
      return res.status(409).json({ message: 'Email already exists' })
    }

    const passwordHash = await hashPassword(password)
    const roleAssignment = buildRoleAssignment(role, req.file)
    const user = await User.create({
      name: String(name).trim(),
      email: normalizedEmail,
      passwordHash,
      provider: 'local',
      lastLoginAt: new Date(),
      ...roleAssignment,
    })

    const token = signEncryptedToken(user)
    return res.status(201).json({ user: sanitizeUser(user), token })
  } catch (error) {
    return res.status(400).json({ message: error.message || 'Registration failed' })
  }
})

router.post('/google/register', uploadProof.single('idProof'), async (req, res) => {
  try {
    const payload = await verifyGoogleCredential(req.body.credential)
    const email = payload.email.toLowerCase().trim()
    const existing = await User.findOne({ email })

    if (existing) {
      return res.status(409).json({ message: 'Email already exists. Please sign in instead.' })
    }

    const roleAssignment = buildRoleAssignment(req.body.role, req.file)
    const user = await User.create({
      name: req.body.name || payload.name || email.split('@')[0],
      email,
      provider: 'google',
      googleId: payload.sub,
      lastLoginAt: new Date(),
      ...roleAssignment,
    })

    const token = signEncryptedToken(user)
    return res.status(201).json({ user: sanitizeUser(user), token })
  } catch (error) {
    return res.status(400).json({ message: error.message || 'Google registration failed' })
  }
})

router.post('/login', async (req, res) => {
  try {
    const { email, password, role } = req.body

    if (!email || !password) {
      return res.status(400).json({ message: 'email and password are required' })
    }

    const user = await User.findOne({ email: String(email).toLowerCase().trim() })
    if (!user || !user.passwordHash) {
      return res.status(401).json({ message: 'Invalid credentials' })
    }

    const ok = await verifyPassword(password, user.passwordHash)
    if (!ok) {
      return res.status(401).json({ message: 'Invalid credentials' })
    }

    if (user.approvalStatus === 'pending' && privilegedRoles.includes(role)) {
      return res.status(403).json({ message: 'Your privileged role request is pending admin approval' })
    }

    if (role && !shouldAllowTestRoleOverride(user.email) && user.role !== 'admin' && user.role !== role) {
      return res.status(403).json({ message: `This account is registered as ${user.role}` })
    }

    await markLogin(user)
    const effectiveUser = withEffectiveRole(user, role)
    const token = signEncryptedToken(effectiveUser)
    return res.json({ user: sanitizeUser(effectiveUser), token })
  } catch (error) {
    return res.status(500).json({ message: 'Login failed', error: error.message })
  }
})

router.post('/google', async (req, res) => {
  try {
    const { role } = req.body
    const payload = await verifyGoogleCredential(req.body.credential)
    const email = payload.email.toLowerCase().trim()
    const user = await User.findOne({ email })

    if (!user) {
      return res.status(404).json({ message: 'Account not found. Please sign up first.' })
    }

    if (user.approvalStatus === 'pending' && privilegedRoles.includes(role)) {
      return res.status(403).json({ message: 'Your privileged role request is pending admin approval' })
    }

    if (role && !shouldAllowTestRoleOverride(user.email) && user.role !== 'admin' && user.role !== role) {
      return res.status(403).json({ message: `This account is registered as ${user.role}` })
    }

    await markLogin(user)
    const effectiveUser = withEffectiveRole(user, role)
    const token = signEncryptedToken(effectiveUser)
    return res.json({ user: sanitizeUser(effectiveUser), token })
  } catch (error) {
    return res.status(400).json({ message: error.message || 'Google authentication failed' })
  }
})

router.get('/me', authMiddleware, async (req, res) => {
  return res.json({
    user: {
      id: req.user._id.toString(),
      name: req.user.name,
      email: req.user.email,
      role: req.user.role,
      requestedRole: req.user.requestedRole || req.user.role,
      approvalStatus: req.user.approvalStatus || 'approved',
      provider: req.user.provider,
      idProofFilename: req.user.idProofFilename || '',
      idProofPath: req.user.idProofPath || '',
      lastLoginAt: req.user.lastLoginAt || null,
      previousLoginAt: req.user.previousLoginAt || null,
    },
  })
})

router.get('/admin/users', authMiddleware, requireRoles('admin'), async (_req, res) => {
  const users = await User.find().sort({ createdAt: -1 }).lean()
  return res.json({ users: users.map(mapAdminUser) })
})

router.patch('/admin/users/:userId', authMiddleware, requireRoles('admin'), async (req, res) => {
  const { role, approvalStatus } = req.body
  const nextRole = resolveRequestedRole(role)
  const nextApprovalStatus = ['approved', 'pending', 'rejected'].includes(approvalStatus) ? approvalStatus : 'approved'

  const update = {
    role: nextApprovalStatus === 'approved' ? nextRole : 'user',
    requestedRole: nextRole,
    approvalStatus: nextApprovalStatus,
  }

  const user = await User.findByIdAndUpdate(req.params.userId, { $set: update }, { new: true })
  if (!user) {
    return res.status(404).json({ message: 'User not found' })
  }

  return res.json({ user: mapAdminUser(user) })
})

module.exports = router
