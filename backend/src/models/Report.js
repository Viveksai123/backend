const mongoose = require('mongoose')

const reportSchema = new mongoose.Schema(
  {
    blockchainEvidenceId: { type: String, required: true, unique: true, index: true },
    text: { type: String, default: '' },
    prediction: { type: String, default: '' },
    confidence: { type: Number, default: 0 },
    category: { type: String, default: 'Uncategorized' },
    cid: { type: String, default: '' },
    fileHash: { type: String, default: '' },
    txHash: { type: String, default: '' },
    walletAddress: { type: String, default: '' },
    location: {
      latitude: { type: Number, default: null },
      longitude: { type: Number, default: null },
      label: { type: String, default: '' },
      mapUrl: { type: String, default: '' },
    },
    caseId: { type: String, default: '' },
    uploadedBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User', default: null },
  },
  { timestamps: true }
)

module.exports = mongoose.model('Report', reportSchema)
