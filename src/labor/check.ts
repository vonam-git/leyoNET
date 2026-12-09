/**
 * Prüfung der Labor-Aufgaben ohne Oberfläche: eine eigene Simulation mit der Topologie der
 * Lernenden, nach kurzer Startzeit ein Ping vom Gerät zum Ziel. Gelöst, wenn eine Antwort kommt.
 */
import { Simulation, type Topology } from '../core';
import type { LabGoal } from './scenarios';

/** Startzeit (ARP, STP, DHCP) und Dauer des Pings in Simulationszeit (ms). */
const BOOT_MS = 3000;
const PING_MS = 6000;

export function goalReached(topology: Topology, goal: LabGoal): boolean {
  const device = topology.devices.find((d) => d.name === goal.device);
  if (!device) return false;
  const sim = new Simulation(topology);
  sim.runUntil(BOOT_MS);
  sim.ping(device.id, goal.target, 1, undefined, { count: 3 });
  sim.runUntil(BOOT_MS + PING_MS);
  return sim.getDeviceState(device.id).console.some((l) => l.code === 'ping.reply');
}
