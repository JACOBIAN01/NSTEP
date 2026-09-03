import mongoose from 'mongoose'

let connectionPromise = null

export function connectDB() {
  if (!connectionPromise) {
    const uri = process.env.MONGODB_URI
    if (!uri) {
      throw new Error('MONGODB_URI is not set')
    }
    connectionPromise = mongoose.connect(uri)
  }
  return connectionPromise
}

export default connectDB
