require('dotenv').config()

const express = require('express')
const cors = require('cors')
const path = require('path')
const multer = require('multer')
const { connectMongo } = require('./db')
const authRoutes = require('./routes/auth')
const reportRoutes = require('./routes/reports')
const caseRoutes = require('./routes/cases')
const dashboardRoutes = require('./routes/dashboard')
const mapsRoutes = require('./routes/maps')
const User = require('./models/User')
const { hashPassword } = require('./utils/crypto')

const app = express()
const port = Number(process.env.NODE_API_PORT || 8000)
const pythonApiBaseUrl = process.env.PYTHON_API_URL || 'http://127.0.0.1:8001'
const mlServiceUrl = process.env.ML_SERVICE_URL || `${pythonApiBaseUrl}/ml/predict`
const primaryMongoUri = process.env.MONGODB_URI || ''
const fallbackMongoUri = process.env.LOCAL_MONGODB_URI || 'mongodb://127.0.0.1:27017/cybercrime'

app.use(
  cors({
    origin: process.env.FRONTEND_ORIGIN || 'http://localhost:3000',
    credentials: true,
  })
)
app.use(express.json({ limit: '2mb' }))
app.use('/storage', express.static(path.join(process.cwd(), 'storage')))

app.get('/health', (_req, res) => {
  res.json({ status: 'ok', service: 'cybercrime-node-api' })
})

// Compatibility with current frontend health path.
app.get('/ml/health', (_req, res) => {
  res.json({ status: 'healthy' })
})

async function proxyPythonJson(req, res, targetUrl, body) {
  try {
    const response = await fetch(targetUrl, {
      method: req.method,
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(body),
    })

    const payload = await response.json()
    return res.status(response.status).json(payload)
  } catch (_error) {
    return res.status(502).json({ message: 'Python analysis service is unavailable' })
  }
}

async function proxyPythonUpload(req, res, targetUrl) {
  if (!req.file) {
    return res.status(400).json({ message: 'file is required' })
  }

  try {
    const form = new FormData()
    const blob = new Blob([req.file.buffer], { type: req.file.mimetype || 'application/octet-stream' })
    form.append('file', blob, req.file.originalname)

    const response = await fetch(targetUrl, {
      method: 'POST',
      body: form,
    })

    const payload = await response.json()
    return res.status(response.status).json(payload)
  } catch (_error) {
    return res.status(502).json({ message: 'Python analysis service is unavailable' })
  }
}

// Compatibility with current frontend analysis path.
app.post('/ml/predict', async (req, res) => {
  const text = String(req.body?.text || '').toLowerCase()
  try {
    const response = await fetch(mlServiceUrl, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ text }),
    })

    if (response.ok) {
      const payload = await response.json()
      return res.json(payload)
    }
  } catch (_error) {
    // Fall through to local heuristic fallback if the Python ML service is unavailable.
  }

  let prediction = 'original'
  let confidence = 0.72
  let source = 'node-fallback'

  if (text.includes('duplicate') || text.includes('same incident') || text.includes('already reported') || text.includes('again reporting')) {
    prediction = 'duplicate'
    confidence = 0.9
  } else if (text.includes('fake') || text.includes('false complaint') || text.includes('prank') || text.includes('just testing')) {
    prediction = 'false'
    confidence = 0.88
  } else if (
    text.includes('ransomware') ||
    text.includes('phishing') ||
    text.includes('malware') ||
    text.includes('harassment') ||
    text.includes('threat') ||
    text.includes('fraud') ||
    text.includes('unauthorized') ||
    text.includes('stolen') ||
    text.includes('extortion')
  ) {
    prediction = 'malicious'
    confidence = 0.94
  }

  res.json({ prediction, confidence, source })
})

const pythonUpload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: 100 * 1024 * 1024 },
})

app.post('/ml/predict-image', pythonUpload.single('file'), async (req, res) => {
  return proxyPythonUpload(req, res, `${pythonApiBaseUrl}/ml/predict-image`)
})

app.post('/ml/predict-video', pythonUpload.single('file'), async (req, res) => {
  return proxyPythonUpload(req, res, `${pythonApiBaseUrl}/ml/predict-video`)
})

app.post('/submit', pythonUpload.single('file'), async (req, res) => {
  return proxyPythonUpload(req, res, `${pythonApiBaseUrl}/submit`)
})

app.use('/api/auth', authRoutes)
app.use('/api/reports', reportRoutes)
app.use('/api/cases', caseRoutes)
app.use('/api/dashboard', dashboardRoutes)
app.use('/api/maps', mapsRoutes)
async function seedDefaultAdmin() {
  const email = process.env.DEFAULT_ADMIN_EMAIL?.toLowerCase().trim()
  const password = process.env.DEFAULT_ADMIN_PASSWORD
  const name = process.env.DEFAULT_ADMIN_NAME || 'System Admin'

  if (!email || !password) {
    return
  }

  const existing = await User.findOne({ email })
  if (existing) {
    return
  }

  const passwordHash = await hashPassword(password)
  await User.create({
    name,
    email,
    passwordHash,
    role: 'admin',
    provider: 'local',
  })

  console.log(`Seeded default admin: `)
}

async function ensureUserIndexes() {
  const collection = User.collection

  await collection.updateMany(
    { googleId: null },
    { $unset: { googleId: '' } }
  )

  try {
    await collection.dropIndex('googleId_1')
  } catch (error) {
    const codeName = error?.codeName || ''
    const message = error?.message || ''
    if (codeName !== 'IndexNotFound' && !message.includes('index not found')) {
      throw error
    }
  }

  await collection.createIndex(
    { googleId: 1 },
    { unique: true, sparse: true, name: 'googleId_1' }
  )
}

app.use((err, _req, res, _next) => {
  console.error(err)
  res.status(500).json({ message: 'Internal server error' })
})

async function startServer(mongoUri) {
  await connectMongo(mongoUri)
  await ensureUserIndexes()
  await seedDefaultAdmin()
  app.listen(port, () => {
    console.log(`API listening on http://localhost:${port}`)
  })
}

startServer(primaryMongoUri)
  .catch(async (error) => {
    const isRemoteMongo = primaryMongoUri && !/localhost|127\.0\.0\.1/.test(primaryMongoUri)

    if (isRemoteMongo) {
      console.warn('Primary MongoDB connection failed, retrying with local MongoDB fallback...')
      console.warn(error)
      return startServer(fallbackMongoUri)
    }

    throw error
  })
  .catch((error) => {
    console.error('Failed to connect MongoDB:', error)
    process.exit(1)
  })


