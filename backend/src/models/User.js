const mongoose = require('mongoose')

const userSchema = new mongoose.Schema(
  {
    name: { type: String, required: true, trim: true },
    email: { type: String, required: true, unique: true, lowercase: true, trim: true },
    passwordHash: { type: String, default: null },
    role: { type: String, enum: ['admin', 'investigator', 'analyst', 'user'], default: 'user' },
    requestedRole: { type: String, enum: ['user', 'investigator', 'analyst'], default: 'user' },
    approvalStatus: { type: String, enum: ['approved', 'pending', 'rejected'], default: 'approved' },
    provider: { type: String, enum: ['local', 'google'], default: 'local' },
    googleId: { type: String, default: undefined },
    idProofFilename: { type: String, default: '' },
    idProofPath: { type: String, default: '' },
    idProofUploadedAt: { type: Date, default: null },
    lastLoginAt: { type: Date, default: null },
    previousLoginAt: { type: Date, default: null },
  },
  { timestamps: true }
)

userSchema.index({ googleId: 1 }, { unique: true, sparse: true })

module.exports = mongoose.model('User', userSchema)
