import { fileURLToPath } from 'node:url'
import path from 'node:path'
import dotenv from 'dotenv'

dotenv.config({ path: path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../../.env') })

const { getSheetsClient } = await import('../src/config/sheetsClient.js')
const { EVALUATIONS, CRITERIA_COUNT, columnSpanFor, linkColumnFor } = await import('../src/config/rubrics.js')

const spreadsheetId = process.env.GOOGLE_SHEETS_SPREADSHEET_ID

const CREDENTIALS_HEADER = ['username', 'password', 'studentName', 'userId', 'enrollmentNo', 'email']
const BOOKING_LOG_HEADER = ['bookingId', 'date', 'startTime', 'studentUsername', 'bookedAt', 'source']
const ADMIN_HEADER = ['username', 'password']

// Only the marks half of the Students tab. Columns A:D are the identity fields
// the admin owns, and this script never writes them.
//
// Both the labels and the range they are written to come from the same column
// map, so the two can no longer disagree in length — a hardcoded range that
// outlived a layout change would shift every header one column off its data.
const STUDENT_MARKS_HEADER = EVALUATIONS.flatMap((evaluation) => [
  `${evaluation.label}: Attendance`,
  ...evaluation.criteria.map((c) => `${evaluation.label}: ${c.label} (${c.max})`),
  `${evaluation.label}: Total`,
  `${evaluation.label}: Marked At`,
])

const STUDENT_MARKS_RANGE = (() => {
  const first = columnSpanFor(EVALUATIONS[0]).first
  const last = columnSpanFor(EVALUATIONS[EVALUATIONS.length - 1]).last
  return `Students!${first}1:${last}1`
})()

if (STUDENT_MARKS_HEADER.length !== EVALUATIONS.length * (CRITERIA_COUNT + 3)) {
  throw new Error('The Students header does not match the column map; one of the two has drifted.')
}

// The submission-link columns (U, V) sit after both evaluations' contiguous
// blocks, not adjacent to either, so each gets its own single-cell header
// write rather than joining STUDENT_MARKS_RANGE.
const SUBMISSION_LINK_HEADERS = EVALUATIONS.map((evaluation) => ({
  range: `Students!${linkColumnFor(evaluation)}1`,
  values: [[`${evaluation.label}: Submission Link`]],
}))

// Seeded so the integration suite has an admin to log in as once admin auth
// reads the sheet instead of ADMIN_PASSWORD. Not a real administrator.
const TEST_ADMIN = ['testadmin', 'TestAdmin@1234']

// The seeded test student needs a directory row too, or the profile endpoints
// have no student to resolve in tests. Like the Credentials seed row, this is a
// fixture — see deployment.md for removing both before production.
const TEST_STUDENT_ROW = ['teststudent', 'TEST-ENROLLMENT', 'Test Student', 'teststudent@example.test']

const REQUIRED_TABS = ['Credentials', 'BookingLog', 'Students', 'Admin']

async function main() {
  const sheets = getSheetsClient()

  const { data } = await sheets.spreadsheets.get({ spreadsheetId })
  const byTitle = Object.fromEntries(data.sheets.map((s) => [s.properties.title, s.properties]))

  const requests = []

  if (!byTitle.Credentials && byTitle.Sheet1) {
    requests.push({
      updateSheetProperties: {
        properties: { sheetId: byTitle.Sheet1.sheetId, title: 'Credentials' },
        fields: 'title',
      },
    })
  }

  for (const title of REQUIRED_TABS) {
    if (!byTitle[title] && !(title === 'Credentials' && byTitle.Sheet1)) {
      requests.push({ addSheet: { properties: { title } } })
    }
  }

  if (requests.length > 0) {
    await sheets.spreadsheets.batchUpdate({ spreadsheetId, requestBody: { requests } })
    console.log('Created/renamed tabs:', requests.length)
  } else {
    console.log('All four tabs already exist.')
  }

  // One call for every header row. Students!E1 onward only — A1:D1 is the
  // admin's own identity header and is deliberately not in this list.
  await sheets.spreadsheets.values.batchUpdate({
    spreadsheetId,
    requestBody: {
      valueInputOption: 'RAW',
      data: [
        { range: 'Credentials!A1:F1', values: [CREDENTIALS_HEADER] },
        { range: 'BookingLog!A1:F1', values: [BOOKING_LOG_HEADER] },
        { range: 'Admin!A1:B1', values: [ADMIN_HEADER] },
        { range: STUDENT_MARKS_RANGE, values: [STUDENT_MARKS_HEADER] },
        ...SUBMISSION_LINK_HEADERS,
      ],
    },
  })
  console.log('Header rows written.')

  const { data: existingCredentials } = await sheets.spreadsheets.values.get({
    spreadsheetId,
    range: 'Credentials!A2:F2',
  })

  if (!existingCredentials.values || existingCredentials.values.length === 0) {
    await sheets.spreadsheets.values.append({
      spreadsheetId,
      range: 'Credentials!A2:F2',
      valueInputOption: 'RAW',
      requestBody: {
        values: [['teststudent', 'Test@1234', 'Test Student', 'teststudent', '', '']],
      },
    })
    console.log('Inserted the test credential row.')
  } else {
    console.log('Credentials row 2 already has data, left as-is.')
  }

  const { data: existingAdmins } = await sheets.spreadsheets.values.get({
    spreadsheetId,
    range: 'Admin!A2:B',
  })
  const adminRows = existingAdmins.values ?? []

  if (!adminRows.some((row) => row[0] === TEST_ADMIN[0])) {
    await sheets.spreadsheets.values.append({
      spreadsheetId,
      range: 'Admin!A2:B',
      valueInputOption: 'RAW',
      insertDataOption: 'INSERT_ROWS',
      requestBody: { values: [TEST_ADMIN] },
    })
    console.log('Inserted the test admin row.')
  } else {
    console.log('Test admin row already present, left as-is.')
  }

  const { data: existingStudents } = await sheets.spreadsheets.values.get({
    spreadsheetId,
    range: 'Students!A2:A',
  })
  const studentIds = (existingStudents.values ?? []).map((row) => String(row[0] ?? '').trim())

  if (!studentIds.includes(TEST_STUDENT_ROW[0])) {
    await sheets.spreadsheets.values.append({
      spreadsheetId,
      range: 'Students!A:D',
      valueInputOption: 'RAW',
      insertDataOption: 'INSERT_ROWS',
      requestBody: { values: [TEST_STUDENT_ROW] },
    })
    console.log('Inserted the test student directory row.')
  } else {
    console.log('Test student directory row already present, left as-is.')
  }

  console.log(`Admin tab now has ${adminRows.length + 1} row(s). Add your own administrator there.`)
}

main().catch((err) => {
  console.error('Sheet setup failed:', err.message)
  process.exit(1)
})
