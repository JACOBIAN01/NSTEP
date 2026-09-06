import { fileURLToPath } from 'node:url'
import path from 'node:path'
import crypto from 'node:crypto'
import dotenv from 'dotenv'

dotenv.config({ path: path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../../.env') })

const { getSheetsClient } = await import('../src/config/sheetsClient.js')

const spreadsheetId = process.env.GOOGLE_SHEETS_SPREADSHEET_ID
const PASSWORD_LENGTH = 8

// Deliberately excludes 0/O, 1/l/I and similar look-alikes: these passwords are
// read off a spreadsheet and typed by hand, so an ambiguous glyph costs a
// support conversation. crypto.randomInt is used rather than Math.random so the
// choice is unbiased and cryptographically sourced.
const PASSWORD_ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnopqrstuvwxyz23456789'

function generatePassword() {
  let password = ''
  for (let i = 0; i < PASSWORD_LENGTH; i += 1) {
    password += PASSWORD_ALPHABET[crypto.randomInt(PASSWORD_ALPHABET.length)]
  }
  return password
}

async function main() {
  const dryRun = process.argv.includes('--dry-run')
  const sheets = getSheetsClient()

  const { data } = await sheets.spreadsheets.values.batchGet({
    spreadsheetId,
    ranges: ['Students!A2:D', 'Credentials!A2:F'],
  })

  const studentRows = data.valueRanges[0].values ?? []
  const credentialRows = data.valueRanges[1].values ?? []

  // The username is the User ID, so an existing username is the marker that a
  // student already has a credential. Skipping them is what makes a re-run
  // safe: a live password is never rotated.
  const existingUsernames = new Set(credentialRows.map((row) => String(row[0] ?? '').trim()))

  const newRows = []
  const skipped = []
  const malformed = []

  for (const row of studentRows) {
    const [userId, enrollmentNo, name, email] = row.map((cell) => String(cell ?? '').trim())

    if (!userId || !name) {
      malformed.push(row)
      continue
    }

    if (existingUsernames.has(userId)) {
      skipped.push(userId)
      continue
    }

    // Guards against a duplicate User ID inside the Students tab itself, which
    // would otherwise produce two credential rows for one student and make
    // login non-deterministic (verifyCredentials matches the first row).
    existingUsernames.add(userId)
    newRows.push([userId, generatePassword(), name, userId, enrollmentNo, email])
  }

  console.log(`Students read:      ${studentRows.length}`)
  console.log(`Already credentialed: ${skipped.length}`)
  console.log(`Malformed (skipped):  ${malformed.length}`)
  console.log(`To create:            ${newRows.length}`)

  if (malformed.length > 0) {
    console.log('Malformed rows (missing User ID or Name):', JSON.stringify(malformed.slice(0, 5)))
  }

  if (newRows.length === 0) {
    console.log('Nothing to do.')
    return
  }

  if (dryRun) {
    console.log('--dry-run: no write performed. Sample of what would be appended:')
    newRows.slice(0, 3).forEach((row) => console.log(' ', JSON.stringify(row)))
    return
  }

  await sheets.spreadsheets.values.append({
    spreadsheetId,
    range: 'Credentials!A:F',
    valueInputOption: 'RAW',
    insertDataOption: 'INSERT_ROWS',
    requestBody: { values: newRows },
  })

  console.log(`created ${newRows.length}, skipped ${skipped.length}`)
}

main().catch((err) => {
  console.error('Credential generation failed:', err.message)
  process.exit(1)
})
