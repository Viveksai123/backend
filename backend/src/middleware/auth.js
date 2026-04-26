const { verifyEncryptedToken } = require('../utils/crypto')
const User = require('../models/User')

const testMultiRoleEmail = (process.env.TEST_MULTI_ROLE_EMAIL || 'periketiviveksai04@gmail.com').toLowerCase().trim()
const testMultiRoleOptions = ['user', 'analyst', 'investigator']

async function authMiddleware(req, res, next) {
  const authHeader = req.headers.authorization || ''

  if (!authHeader.startsWith('Bearer ')) {
    return res.status(401).json({ message: 'Missing bearer token' })
  }

  const token = authHeader.slice(7)

  try {
    const decoded = verifyEncryptedToken(token)
    const user = await User.findById(decoded.sub).lean()

    if (!user) {
      return res.status(401).json({ message: 'User no longer exists' })
    }

    const effectiveRole =
      user.email === testMultiRoleEmail && testMultiRoleOptions.includes(decoded.role) ? decoded.role : user.role

    req.user = {
      ...user,
      role: effectiveRole,
    }
    req.auth = decoded
    return next()
  } catch (error) {
    return res.status(401).json({ message: 'Invalid or expired token' })
  }
}

function requireRoles(...allowedRoles) {
  return (req, res, next) => {
    if (!req.user) {
      return res.status(401).json({ message: 'Authentication required' })
    }

    if (!allowedRoles.includes(req.user.role)) {
      return res.status(403).json({ message: 'You do not have permission to perform this action' })
    }

    return next()
  }
}

module.exports = {
  authMiddleware,
  requireRoles,
}
