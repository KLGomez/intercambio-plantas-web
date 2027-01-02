import type { Snapshot, meetingList } from './offline/list.ts'

const key = 'plantas-demo-v1'
const initial: Snapshot = {
  meeting_id: 'demo', meeting_revision: 1, place: 'Plaza San Martín · Quilmes',
  starts: Date.parse('2027-01-16T10:00:00-03:00') / 1000,
  ends: Date.parse('2027-01-16T12:00:00-03:00') / 1000,
  timezone: 'America/Argentina/Buenos_Aires', synced_at: 0,
  lines: [
    ['a', 'Bea', 'give', 'Potus', 'gajo', 2],
    ['a', 'Bea', 'receive', 'Maceta de barro', 'unidad', 1],
    ['b', 'Martín', 'give', 'Lavanda', 'plantín', 1],
    ['b', 'Martín', 'receive', 'Romero', 'gajo', 3]
  ].map(([trade, alias, direction, name, unit, quantity], index) => ({
    trade_id: String(trade), alias: String(alias), direction: direction === 'give' ? 'give' : 'receive',
    name: String(name), unit: String(unit), quantity: Number(quantity), item_id: String(index),
    revision: 1, delivered: 0, received: 0, mismatch: 0, status: 'confirmed'
  }))
}

// Local stand-in for the other party. Never handles a real session.
export const demoApi: Parameters<typeof meetingList>[1] = async (_, mark) => {
  if (!navigator.onLine) throw Error('Sin conexión')
  const snapshot: Snapshot = JSON.parse(localStorage.getItem(key) ?? JSON.stringify(initial))
  if (!mark) return Response.json({ ...snapshot, synced_at: Math.floor(Date.now() / 1000) })
  const line = snapshot.lines.find(row => row.item_id === mark.item_id)!
  line.received = line.delivered = Math.max(line.delivered, mark.total)
  localStorage.setItem(key, JSON.stringify(snapshot))
  return Response.json(line)
}

export function resetDemo() { localStorage.removeItem(key) }
