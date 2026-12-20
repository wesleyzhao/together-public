import { Capacitor, registerPlugin } from '@capacitor/core'
import { readBackup } from './workout/backup'

type Backup = { filename: string; json: string }
const files = registerPlugin<{ save(options: Backup): Promise<{ saved: boolean }> }>('WorkoutExport')

export async function exportWorkout({ filename, json }: Backup): Promise<void> {
  if (Capacitor.getPlatform() !== 'ios' || !Capacitor.isPluginAvailable('WorkoutExport')) {
    throw new Error('Save to Files is unavailable.')
  }
  if (!/^Together-Workouts-\d{4}-\d{2}-\d{2}\.json$/.test(filename)) {
    throw new Error('Invalid workout backup filename.')
  }
  readBackup(json)
  const { saved } = await files.save({ filename, json })
  if (!saved) throw Object.assign(new Error('Export cancelled.'), { name: 'AbortError' })
}
