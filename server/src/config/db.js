import mongoose from 'mongoose'

let connectionPromise = null

// Memoised so a warm serverless instance connects once — but only on success.
// A rejected promise is forgotten rather than cached: otherwise one transient
// failure on the first request (an Atlas blip, a DNS hiccup) would be replayed
// to every later request on that instance until Vercel happened to recycle it.
export function connectDB() {
  if (!connectionPromise) {
    const uri = process.env.MONGODB_URI
    if (!uri) {
      throw new Error('MONGODB_URI is not set')
    }
    connectionPromise = mongoose.connect(uri).catch((err) => {
      connectionPromise = null
      throw err
    })
  }
  return connectionPromise
}

export default connectDB
