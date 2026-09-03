import { fileURLToPath } from 'node:url'
import path from 'node:path'
import dotenv from 'dotenv'

dotenv.config({ path: path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../../.env') })

const { getSheetsClient } = await import('../src/config/sheetsClient.js')

const spreadsheetId = process.env.GOOGLE_SHEETS_SPREADSHEET_ID
const CREDENTIALS_HEADER = ['username', 'password', 'studentName']
const BOOKING_LOG_HEADER = ['bookingId', 'date', 'startHour', 'studentUsername', 'bookedAt', 'source']

async function main() {
  const sheets = getSheetsClient()

  const { data } = await sheets.spreadsheets.get({ spreadsheetId })
  const existingSheets = data.sheets.map((s) => s.properties)
  const byTitle = Object.fromEntries(existingSheets.map((p) => [p.title, p]))

  const requests = []

  if (!byTitle.Credentials && byTitle.Sheet1) {
    requests.push({
      updateSheetProperties: {
        properties: { sheetId: byTitle.Sheet1.sheetId, title: 'Credentials' },
        fields: 'title',
      },
    })
  } else if (!byTitle.Credentials) {
    requests.push({ addSheet: { properties: { title: 'Credentials' } } })
  }

  if (!byTitle.BookingLog) {
    requests.push({ addSheet: { properties: { title: 'BookingLog' } } })
  }

  if (requests.length > 0) {
    await sheets.spreadsheets.batchUpdate({ spreadsheetId, requestBody: { requests } })
    console.log('Created/renamed tabs:', requests.length)
  } else {
    console.log('Credentials and BookingLog tabs already exist.')
  }

  await sheets.spreadsheets.values.update({
    spreadsheetId,
    range: 'Credentials!A1:C1',
    valueInputOption: 'RAW',
    requestBody: { values: [CREDENTIALS_HEADER] },
  })

  await sheets.spreadsheets.values.update({
    spreadsheetId,
    range: 'BookingLog!A1:F1',
    valueInputOption: 'RAW',
    requestBody: { values: [BOOKING_LOG_HEADER] },
  })

  const { data: existingRows } = await sheets.spreadsheets.values.get({
    spreadsheetId,
    range: 'Credentials!A2:C2',
  })

  if (!existingRows.values || existingRows.values.length === 0) {
    await sheets.spreadsheets.values.append({
      spreadsheetId,
      range: 'Credentials!A2:C2',
      valueInputOption: 'RAW',
      requestBody: { values: [['teststudent', 'Test@1234', 'Test Student']] },
    })
    console.log('Inserted a test credential row.')
  } else {
    console.log('Row 2 already has data, left as-is.')
  }

  const { data: verify } = await sheets.spreadsheets.values.get({
    spreadsheetId,
    range: 'Credentials!A2:C2',
  })

  console.log('Read back from Credentials tab:', verify.values)
}

main().catch((err) => {
  console.error('Sheet setup failed:', err.message)
  process.exit(1)
})
