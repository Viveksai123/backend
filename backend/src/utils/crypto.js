const bcrypt = require('bcryptjs')
const crypto = require('crypto')
const jwt = require('jsonwebtoken')

function normalizePem(multiline) {
  return multiline ? multiline.replace(/\\n/g, '\n') : ''
}

const aesSecret = process.env.AUTH_AES_SECRET || 'dev-aes-secret-change-me'
const authPepper = process.env.AUTH_PEPPER || 'dev-pepper-change-me'
const aesKey = crypto.createHash('sha256').update(aesSecret).digest()

let privateKey = normalizePem(process.env.JWT_RSA_PRIVATE_KEY)
let publicKey = normalizePem(process.env.JWT_RSA_PUBLIC_KEY)

if (!privateKey || !publicKey) {
  const pair = crypto.generateKeyPairSync('rsa', { modulusLength: 2048 })
  privateKey = pair.privateKey.export({ type: 'pkcs8', format: 'pem' })
  publicKey = pair.publicKey.export({ type: 'spki', format: 'pem' })
}

function sha256(input) {
  return crypto.createHash('sha256').update(input).digest('hex')
}

async function hashPassword(password) {
  const digested = sha256(`${password}:${authPepper}`)
  return bcrypt.hash(digested, 12)
}

async function verifyPassword(password, passwordHash) {
  const digested = sha256(`${password}:${authPepper}`)
  return bcrypt.compare(digested, passwordHash)
}

function encryptAes(plainText) {
  const iv = crypto.randomBytes(12)
  const cipher = crypto.createCipheriv('aes-256-gcm', aesKey, iv)
  const encrypted = Buffer.concat([cipher.update(plainText, 'utf8'), cipher.final()])
  const authTag = cipher.getAuthTag()
  return Buffer.concat([iv, authTag, encrypted]).toString('base64url')
}

function decryptAes(token) {
  const payload = Buffer.from(token, 'base64url')
  const iv = payload.subarray(0, 12)
  const authTag = payload.subarray(12, 28)
  const encrypted = payload.subarray(28)
  const decipher = crypto.createDecipheriv('aes-256-gcm', aesKey, iv)
  decipher.setAuthTag(authTag)
  const decrypted = Buffer.concat([decipher.update(encrypted), decipher.final()])
  return decrypted.toString('utf8')
}

function signEncryptedToken(user) {
  const jwtToken = jwt.sign(
    {
      sub: user._id.toString(),
      email: user.email,
      name: user.name,
      role: user.role,
      provider: user.provider,
    },
    privateKey,
    { algorithm: 'RS256', expiresIn: '7d' }
  )

  return encryptAes(jwtToken)
}

function verifyEncryptedToken(encryptedToken) {
  const jwtToken = decryptAes(encryptedToken)
  return jwt.verify(jwtToken, publicKey, { algorithms: ['RS256'] })
}

module.exports = {
  hashPassword,
  verifyPassword,
  signEncryptedToken,
  verifyEncryptedToken,
}
