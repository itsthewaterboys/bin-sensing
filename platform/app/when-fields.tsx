import { localHour } from '@/server/time'
export function When({ name, legend, at, tz }: { name: (part: 'Day' | 'Hour') => string; legend: string; at: number; tz: string }) {
  const [day, hour] = localHour(at, tz).split('T')
  return <fieldset className="row"><legend>{legend}</legend><input type="date" name={name('Day')} defaultValue={day} required aria-label={`${legend}, day`} />
    <select name={name('Hour')} defaultValue={hour} aria-label={`${legend}, hour`}>{Array.from({ length: 24 }, (_, h) => <option key={h} value={`${String(h).padStart(2, '0')}:00`}>{h % 12 || 12} {h < 12 ? 'AM' : 'PM'}</option>)}</select></fieldset>
}
