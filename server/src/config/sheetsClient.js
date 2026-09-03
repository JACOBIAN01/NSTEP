import { google } from 'googleapis'

let sheetsClient = null

export function getSheetsClient() {
  if (!sheetsClient) {
    const clientEmail = process.env.GOOGLE_SHEETS_CLIENT_EMAIL
    const privateKey = process.env.GOOGLE_SHEETS_PRIVATE_KEY

    if (!clientEmail || !privateKey) {
      throw new Error('Google Sheets service account env vars are not set')
    }

    const auth = new google.auth.JWT({
      email: clientEmail,
      key: privateKey.replace(/\\n/g, '\n'),
      scopes: ['https://www.googleapis.com/auth/spreadsheets'],
    })

    sheetsClient = google.sheets({ version: 'v4', auth })
  }

  return sheetsClient
}

export default getSheetsClient
