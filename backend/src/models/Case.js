const mongoose = require('mongoose')

const caseSchema = new mongoose.Schema(
  {
    caseId: { type: String, required: true, unique: true, index: true },
    name: { type: String, required: true, trim: true },
    status: {
      type: String,
      enum: ['active', 'in-progress', 'resolved'],
      default: 'active',
    },
    priority: {
      type: String,
      enum: ['critical', 'high', 'medium', 'low'],
      default: 'medium',
    },
    analystName: { type: String, default: 'Unassigned' },
    investigatorName: { type: String, default: 'Unassigned' },
    analysisSummary: { type: String, default: '' },
    legalAction: { type: String, default: '' },
    investigator: { type: String, default: 'Unassigned' },
    threats: { type: Number, default: 0 },
    evidence: { type: Number, default: 0 },
    description: { type: String, default: '' },
    createdBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User', default: null },
    reporterId: { type: mongoose.Schema.Types.ObjectId, ref: 'User', default: null },
    reporterName: { type: String, default: '' },
    reporterEmail: { type: String, default: '' },
  },
  { timestamps: true }
)

module.exports = mongoose.model('Case', caseSchema)
