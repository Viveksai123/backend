const mongoose = require('mongoose')

async function connectMongo(uri) {
  if (!uri) {
    throw new Error('MONGODB_URI is missing')
  }

  mongoose.set('strictQuery', true)
  await mongoose.connect(uri)
}

module.exports = {
  connectMongo,
}
