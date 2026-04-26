const express = require('express')
const { authMiddleware } = require('../middleware/auth')

const router = express.Router()

router.get('/geocode', authMiddleware, async (req, res) => {
  const address = String(req.query.address || '').trim()
  const keyFromHeader = req.headers['x-maps-key']
  const apiKey = process.env.GOOGLE_MAPS_API_KEY || (typeof keyFromHeader === 'string' ? keyFromHeader : '')

  if (!address) {
    return res.status(400).json({ message: 'address query is required' })
  }

  if (!apiKey) {
    return res.status(400).json({ message: 'Google Maps API key is not configured' })
  }

  try {
    const url = `https://maps.googleapis.com/maps/api/geocode/json?address=${encodeURIComponent(address)}&key=${encodeURIComponent(apiKey)}`
    const response = await fetch(url)
    const payload = await response.json()

    if (!response.ok || payload.status !== 'OK') {
      return res.status(400).json({
        message: `Geocode failed: ${payload.status || 'UNKNOWN'}`,
        details: payload.error_message || null,
      })
    }

    const results = (payload.results || []).slice(0, 5).map((result) => ({
      formattedAddress: result.formatted_address || '',
      lat: Number(result.geometry?.location?.lat),
      lng: Number(result.geometry?.location?.lng),
    }))

    return res.json({ results })
  } catch (_error) {
    return res.status(500).json({ message: 'Geocode request failed' })
  }
})

module.exports = router
