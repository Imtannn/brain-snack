import { fireEvent, render, screen, waitFor } from '@testing-library/react'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { ThemeProvider } from '../../../theme/ThemeProvider'
import { SavedSnacks } from '../SavedSnacks'

const listSnacks = vi.fn()
const listPacks = vi.fn()
const savePack = vi.fn()
const updatePack = vi.fn()
const deletePack = vi.fn()
const deleteSnack = vi.fn()
const updateSnack = vi.fn()

vi.mock('../../../lib/snacks/store', () => ({
  listSnacks: () => listSnacks(),
  listSnackRecall: async () => [],
  findSavedWords: async () => [],
  listPacks: () => listPacks(),
  savePack: (...args: unknown[]) => savePack(...args),
  updatePack: (...args: unknown[]) => updatePack(...args),
  deletePack: (...args: unknown[]) => deletePack(...args),
  deleteSnack: (...args: unknown[]) => deleteSnack(...args),
  updateSnack: (...args: unknown[]) => updateSnack(...args),
  snackErrorMessage: (error: unknown) => (error instanceof Error ? error.message : 'error'),
  readCachedSnacks: () => [],
  readCachedPacks: () => [],
  ensureSnack: async (_userId: string, snack: unknown) => snack,
}))

function snack(id: string, title: string) {
  return {
    id,
    ownerId: 'user-a',
    title,
    rawText: `${id}: ${title}`,
    seconds: 12,
    createdAt: 1,
    questions: [
      {
        id: `q-${id}`,
        noteId: `n-${id}`,
        promptLabel: 'Word',
        prompt: id,
        correctLabel: title,
        choices: [{ id: `c-${id}`, label: title, correct: true }],
        explanation: { summary: `${id} means ${title}.`, usage: '', contrasts: [] },
      },
    ],
    model: null,
    smartAnswers: false,
  }
}

describe('SavedSnacks packs', () => {
  beforeEach(() => {
    localStorage.clear()
    listSnacks.mockReset()
    listPacks.mockReset()
    savePack.mockReset()
    updatePack.mockReset()
    listSnacks.mockResolvedValue([snack('aller', 'ALLER'), snack('avoir', 'AVOIR')])
    listPacks.mockResolvedValue([])
    savePack.mockResolvedValue('pack-1')
  })

  it('creates a pack from checked snacks', async () => {
    const onRestudy = vi.fn()
    render(
      <ThemeProvider>
        <SavedSnacks uid="user-a" onRestudy={onRestudy} />
      </ThemeProvider>,
    )
    expect((await screen.findAllByText('ALLER')).length).toBeGreaterThan(0)
    fireEvent.click(screen.getByRole('button', { name: 'New pack' }))
    fireEvent.change(screen.getByLabelText('Pack name'), { target: { value: 'French verbs' } })
    fireEvent.click(screen.getByRole('checkbox', { name: /ALLER/ }))
    fireEvent.click(screen.getByRole('checkbox', { name: /AVOIR/ }))
    fireEvent.click(screen.getByRole('button', { name: 'Create pack' }))
    await waitFor(() => expect(savePack).toHaveBeenCalledWith('user-a', 'French verbs', ['aller', 'avoir']))
    expect(await screen.findByText('French verbs')).toBeTruthy()
    fireEvent.click(screen.getByRole('button', { name: 'Crunch pack' }))
    await waitFor(() => expect(onRestudy).toHaveBeenCalled())
    expect(onRestudy.mock.calls[0]?.[0]?.title).toBe('French verbs')
    expect(onRestudy.mock.calls[0]?.[0]?.questions).toHaveLength(2)
    expect(onRestudy.mock.calls[0]?.[0]?.seconds).toBe(12)
  })

  it('uses the time chosen on the pack for every word', async () => {
    const onRestudy = vi.fn()
    render(
      <ThemeProvider>
        <SavedSnacks uid="user-a" onRestudy={onRestudy} />
      </ThemeProvider>,
    )
    expect((await screen.findAllByText('ALLER')).length).toBeGreaterThan(0)
    fireEvent.click(screen.getByRole('button', { name: 'New pack' }))
    fireEvent.change(screen.getByLabelText('Pack name'), { target: { value: 'French verbs' } })
    fireEvent.click(screen.getByRole('checkbox', { name: /ALLER/ }))
    fireEvent.click(screen.getByRole('button', { name: 'Create pack' }))
    expect(await screen.findByText('French verbs')).toBeTruthy()
    fireEvent.change(screen.getByLabelText('Seconds per word in French verbs'), { target: { value: '20' } })
    fireEvent.click(screen.getByRole('button', { name: 'Crunch pack' }))
    await waitFor(() => expect(onRestudy.mock.calls[0]?.[0]?.seconds).toBe(20))
  })

  it('shows the snack and packs that already contain a pasted word', async () => {
    listPacks.mockResolvedValue([
      {
        id: 'pack-1',
        ownerId: 'user-a',
        title: 'DE',
        snackIds: ['aller'],
        createdAt: 1,
      },
    ])
    render(
      <ThemeProvider>
        <SavedSnacks uid="user-a" onRestudy={vi.fn()} />
      </ThemeProvider>,
    )
    expect(await screen.findByText('ALLER')).toBeTruthy()
    fireEvent.change(screen.getByLabelText('Find a saved word'), { target: { value: 'aller' } })
    expect(await screen.findByText('Snack · ALLER')).toBeTruthy()
    expect(screen.getByText('Pack · DE')).toBeTruthy()
    fireEvent.change(screen.getByLabelText('Find a saved word'), { target: { value: 'papillon' } })
    expect(await screen.findByText('That word isn’t saved in a snack yet.')).toBeTruthy()
  })

  it('filters the add-snacks list as the name is typed', async () => {
    listPacks.mockResolvedValue([
      {
        id: 'pack-1',
        ownerId: 'user-a',
        title: 'DE',
        snackIds: [],
        createdAt: 1,
      },
    ])
    updatePack.mockResolvedValue(undefined)
    render(
      <ThemeProvider>
        <SavedSnacks uid="user-a" onRestudy={vi.fn()} />
      </ThemeProvider>,
    )
    expect(await screen.findByText('DE')).toBeTruthy()
    fireEvent.click(screen.getByRole('button', { name: 'More actions for DE' }))
    fireEvent.click(screen.getByRole('menuitem', { name: 'Add snacks' }))
    expect(screen.getByRole('checkbox', { name: /ALLER/ })).toBeTruthy()
    fireEvent.change(screen.getByLabelText('Search snacks to add'), { target: { value: 'beer' } })
    expect(screen.queryByRole('checkbox', { name: /ALLER/ })).toBeNull()
    expect(screen.getByText('No snacks match that search.')).toBeTruthy()
    fireEvent.change(screen.getByLabelText('Search snacks to add'), { target: { value: 'ALL' } })
    fireEvent.click(screen.getByRole('checkbox', { name: /ALLER/ }))
    fireEvent.change(screen.getByLabelText('Search snacks to add'), { target: { value: 'AVO' } })
    fireEvent.click(screen.getByRole('checkbox', { name: /AVOIR/ }))
    fireEvent.click(screen.getByRole('button', { name: 'Add to pack' }))
    await waitFor(() => expect(updatePack).toHaveBeenCalledWith('user-a', 'pack-1', { snackIds: ['aller', 'avoir'] }))
  })

  it('crunches snacks ticked from a pack and deletes a ticked snack', async () => {
    listPacks.mockResolvedValue([
      {
        id: 'pack-1',
        ownerId: 'user-a',
        title: 'French verbs',
        snackIds: ['aller'],
        createdAt: 1,
      },
    ])
    deleteSnack.mockResolvedValue(undefined)
    const onRestudy = vi.fn()
    vi.spyOn(window, 'confirm').mockReturnValue(true)
    render(
      <ThemeProvider>
        <SavedSnacks uid="user-a" onRestudy={onRestudy} />
      </ThemeProvider>,
    )
    expect(await screen.findByText('French verbs')).toBeTruthy()
    fireEvent.click(screen.getByRole('button', { name: 'Select' }))
    fireEvent.click(screen.getByRole('checkbox', { name: 'Select all snacks in French verbs' }))
    fireEvent.click(screen.getByRole('checkbox', { name: 'Select AVOIR' }))
    fireEvent.click(screen.getByRole('button', { name: 'Crunch selected' }))
    await waitFor(() => expect(onRestudy.mock.calls[0]?.[0]?.title).toBe('2 snacks'))
    expect(onRestudy.mock.calls[0]?.[0]?.questions).toHaveLength(2)
    fireEvent.click(screen.getByRole('button', { name: 'Delete selected' }))
    await waitFor(() => expect(deleteSnack).toHaveBeenCalledWith('user-a', 'aller'))
    expect(deleteSnack).toHaveBeenCalledWith('user-a', 'avoir')
  })

  it('keeps snacks inside a pack hidden until the pack is opened', async () => {
    listPacks.mockResolvedValue([
      {
        id: 'pack-1',
        ownerId: 'user-a',
        title: 'French verbs',
        snackIds: ['aller', 'avoir'],
        createdAt: 1,
      },
    ])
    render(
      <ThemeProvider>
        <SavedSnacks uid="user-a" onRestudy={vi.fn()} />
      </ThemeProvider>,
    )
    expect(await screen.findByText('French verbs')).toBeTruthy()
    expect(screen.queryByText('AVOIR')).toBeNull()
    fireEvent.click(screen.getByRole('button', { name: 'Open French verbs' }))
    expect(screen.getAllByText('ALLER').length).toBeGreaterThan(0)
    expect(screen.getByText('AVOIR')).toBeTruthy()
  })
})
