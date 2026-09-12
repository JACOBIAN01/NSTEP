import { useState } from 'react'
import { api } from '../lib/api'
import { Field } from './Field'
import { Button } from './Button'
import { Alert } from './Alert'

// Lets the student set (or clear) their own presentation link for one
// evaluation. Kept separate from EvaluationCard, which also renders the link
// read-only for the admin's view of the same student.
export function SubmissionLinkForm({ evaluationId, label, initialLink, onSaved }) {
  const [value, setValue] = useState(initialLink || '')
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState('')
  const [notice, setNotice] = useState('')

  async function handleSubmit(e) {
    e.preventDefault()
    setError('')
    setNotice('')
    setSaving(true)
    try {
      const data = await api.patch('/students/me/submission', { evaluationId, url: value })
      setValue(data.link || '')
      setNotice(data.link ? 'Link saved.' : 'Link cleared.')
      onSaved?.(data.link)
    } catch (err) {
      setError(err.message)
    } finally {
      setSaving(false)
    }
  }

  return (
    <form onSubmit={handleSubmit} className="space-y-2">
      <div className="flex flex-col gap-2 sm:flex-row sm:items-end">
        <Field
          label={label}
          type="url"
          placeholder="https://drive.google.com/..."
          description="Paste a link to your PPT/PDF, e.g. a Google Drive share link. Save with nothing in it to remove the link."
          value={value}
          onChange={(e) => setValue(e.target.value)}
          className="flex-1"
        />
        <Button type="submit" variant="secondary" size="sm" loading={saving} loadingLabel="Saving...">
          Save link
        </Button>
      </div>
      {error && <Alert padding="px-3 py-2">{error}</Alert>}
      {notice && (
        <Alert tone="success" padding="px-3 py-2">
          {notice}
        </Alert>
      )}
    </form>
  )
}
