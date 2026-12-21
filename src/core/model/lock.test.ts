import { describe, expect, it } from 'vitest';
import { addDevice, moveDevice, removeDevice, renameDevice, setDeviceColor, setDeviceLocked } from './topology';
import { emptyTopology } from './topology';
import { parseProject, serializeProject } from '../io/project';

function withDevice() {
  const added = addDevice(emptyTopology(), 'pc', 'PC', { x: 100, y: 100 });
  if (!added.ok) throw new Error('addDevice fehlgeschlagen');
  return { t: added.value.topology, id: added.value.id };
}

describe('Gerätesperre (locked)', () => {
  it('verhindert Verschieben, Umbenennen und Löschen', () => {
    const { t, id } = withDevice();
    const locked = setDeviceLocked(t, id, true);
    expect(locked.ok).toBe(true);
    if (!locked.ok) return;
    const lt = locked.value;

    // Verschieben: bleibt an Ort und Stelle (kein Fehler, aber keine Änderung).
    const moved = moveDevice(lt, id, { x: 400, y: 400 });
    expect(moved.ok).toBe(true);
    if (moved.ok) expect(moved.value.devices[0]!.position).toEqual({ x: 100, y: 100 });

    // Umbenennen: Name unverändert.
    const renamed = renameDevice(lt, id, 'Neuer Name');
    expect(renamed.ok).toBe(true);
    if (renamed.ok) expect(renamed.value.devices[0]!.name).toBe(lt.devices[0]!.name);

    // Löschen: abgelehnt.
    const removed = removeDevice(lt, id);
    expect(removed.ok).toBe(false);
    if (!removed.ok) expect(removed.error.code).toBe('deviceLocked');
  });

  it('lässt Entsperren und danach Ändern wieder zu', () => {
    const { t, id } = withDevice();
    const locked = setDeviceLocked(t, id, true);
    expect(locked.ok).toBe(true);
    if (!locked.ok) return;
    const unlocked = setDeviceLocked(locked.value, id, false);
    expect(unlocked.ok).toBe(true);
    if (!unlocked.ok) return;
    expect(unlocked.value.devices[0]!.locked).toBeUndefined();
    const moved = moveDevice(unlocked.value, id, { x: 300, y: 300 });
    expect(moved.ok).toBe(true);
    if (moved.ok) expect(moved.value.devices[0]!.position).toEqual({ x: 300, y: 300 });
  });

  it('erlaubt die Farbmarkierung auch bei gesperrten Geräten', () => {
    const { t, id } = withDevice();
    const locked = setDeviceLocked(t, id, true);
    expect(locked.ok).toBe(true);
    if (!locked.ok) return;
    const colored = setDeviceColor(locked.value, id, 'blue');
    expect(colored.ok).toBe(true);
    if (colored.ok) expect(colored.value.devices[0]!.color).toBe('blue');
    const cleared = setDeviceColor(colored.ok ? colored.value : locked.value, id, null);
    expect(cleared.ok).toBe(true);
    if (cleared.ok) expect(cleared.value.devices[0]!.color).toBeUndefined();
  });

  it('speichert und liest color und locked', () => {
    const { t, id } = withDevice();
    const c = setDeviceColor(t, id, 'green');
    expect(c.ok).toBe(true);
    if (!c.ok) return;
    const l = setDeviceLocked(c.value, id, true);
    expect(l.ok).toBe(true);
    if (!l.ok) return;
    const again = parseProject(serializeProject(l.value, null, []));
    expect(again.ok).toBe(true);
    if (!again.ok) return;
    expect(again.topology.devices[0]!.color).toBe('green');
    expect(again.topology.devices[0]!.locked).toBe(true);
  });
});
