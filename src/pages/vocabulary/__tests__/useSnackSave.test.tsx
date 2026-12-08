import { fireEvent, render, screen, waitFor } from '@testing-library/react'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import type { AuthUser } from '../../../lib/auth/AuthProvider'
import { useSnackSave } from '../useSnackSave'

const saveSnack = vi.fn()
const savePack = vi.fn()
const updatePack = vi.fn()
const listPacks = vi.fn()

vi.mock('../../../lib/snacks/store', () => ({
  saveSnack: (...args: unknown[]) => saveSnack(...args),
  savePack: (...args: unknown[]) => savePack(...args),
  updatePack: (...args: unknown[]) => updatePack(...args),
  updateSnack: vi.fn(),
  listPacks: () => listPacks(),
  snackErrorMessage: (error: unknown) => (error instanceof Error ? error.message : 'error'),
}))

const user: AuthUser = { uid: 'user-a', email: 'a@b.c' }

function Probe() {
  const save = useSnackSave({
    user,
    restudySnack: null,
    paste: 'bonjour: hello',
    secondsText: '12',
    smartAnswers: false,
    canUseSmartAnswers: false,
    phase: { kind: 'input' },
    setError: () => {},
  })
  return (
    <div>
      <button type="button" onClick={() => void save.saveList()}>
        Save
      </button>
      <button type="button" onClick={() => save.setPackChoice('pack-1')}>
        Pick DE
      </button>
      <button type="button" onClick={() => save.setPackChoice('new')}>
        Pick new
      </button>
      <input
        aria-label="New pack name"
        value={save.newPackTitle}
        onChange={(event) => save.setNewPackTitle(event.target.value)}
      />
      <p>{save.saveError}</p>
      <p>{save.saved ? 'saved' : 'open'}</p>
      <p>{save.packs.map((pack) => pack.title).join(',')}</p>
    </div>
  )
}

describe('useSnackSave pack filing', () => {
  beforeEach(() => {
    saveSnack.mockReset()
    savePack.mockReset()
    updatePack.mockReset()
    listPacks.mockReset()
    listPacks.mockResolvedValue([
      { id: 'pack-1', ownerId: 'user-a', title: 'DE', snackIds: ['old'], createdAt: 1 },
    ])
    saveSnack.mockResolvedValue('snack-9')
    savePack.mockResolvedValue('pack-new')
    updatePack.mockResolvedValue(undefined)
  })

  it('adds a new snack to the pack chosen while saving', async () => {
    render(<Probe />)
    expect(await screen.findByText('DE')).toBeTruthy()
    fireEvent.click(screen.getByRole('button', { name: 'Pick DE' }))
    fireEvent.click(screen.getByRole('button', { name: 'Save' }))
    await waitFor(() => expect(saveSnack).toHaveBeenCalled())
    await waitFor(() =>
      expect(updatePack).toHaveBeenCalledWith('user-a', 'pack-1', { snackIds: ['old', 'snack-9'] }),
    )
    expect(await screen.findByText('saved')).toBeTruthy()
  })

  it('asks for a pack name before creating a pack', async () => {
    render(<Probe />)
    expect(await screen.findByText('DE')).toBeTruthy()
    fireEvent.click(screen.getByRole('button', { name: 'Pick new' }))
    fireEvent.click(screen.getByRole('button', { name: 'Save' }))
    expect(await screen.findByText('Name the pack before saving.')).toBeTruthy()
    expect(saveSnack).not.toHaveBeenCalled()
  })

  it('creates the pack and files the snack in the same save', async () => {
    render(<Probe />)
    expect(await screen.findByText('DE')).toBeTruthy()
    fireEvent.change(screen.getByLabelText('New pack name'), { target: { value: 'Verbs' } })
    fireEvent.click(screen.getByRole('button', { name: 'Pick new' }))
    fireEvent.click(screen.getByRole('button', { name: 'Save' }))
    await waitFor(() => expect(savePack).toHaveBeenCalledWith('user-a', 'Verbs', ['snack-9']))
    expect(await screen.findByText('saved')).toBeTruthy()
  })
})
