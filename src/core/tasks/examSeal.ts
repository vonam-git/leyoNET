// Notfall-Abgabe: Verliert ein Prüfungsplatz die Verbindung, lässt sich die
// Abgabe als versiegelte Datei herunterladen und später im Cockpit einlesen.
//
// Die Datei ist mit einem Schlüsselpaar der Prüfung gesichert (hybrides Verfahren,
// RFC 8017 RSA-OAEP um einen AES-256-GCM-Schlüssel, NIST SP 800-38D):
// - Der ÖFFENTLICHE Schlüssel steckt in der Lernenden-Datei (`tasks.exam.seal`).
//   Damit kann ein Platz nur VERSIEGELN, nicht lesen.
// - Der PRIVATE Schlüssel steckt nur im Prüfungsschlüssel (`key.seal`), den die
//   Lehrperson hat. Nur damit lässt sich die Datei ENTSIEGELN.
// So kann niemand die Datei eines fremden Platzes lesen, verfälschen oder tauschen;
// die Lösung steckt ohnehin nie in der Lernenden-Datei.

export const SUBMISSION_FORMAT = 'netzwerk-simulator-abgabe';
export const SUBMISSION_VERSION = 1;

/** Grenzen gegen überlange Eingaben beim Einlesen. */
const MAX_KEY_HEX = 4096; // SPKI/PKCS8 eines RSA-2048-Schlüssels als Hex
const MAX_CIPHER_HEX = 8 * 1024 * 1024; // versiegeltes Projekt (Hex), grosszügig

/** Schlüsselpaar einer Prüfung: beide als Hex (SPKI bzw. PKCS8, DER). */
export interface ExamSealKeys {
  /** Öffentlicher Schlüssel (SPKI), kommt in die Lernenden-Datei. */
  public: string;
  /** Privater Schlüssel (PKCS8), kommt nur in den Prüfungsschlüssel. */
  private: string;
}

/** Versiegelte Abgabe (Inhalt der heruntergeladenen Datei). */
export interface SealedSubmission {
  meta: { format: typeof SUBMISSION_FORMAT; version: number };
  /** Kennung der Prüfung (zur Zuordnung; die Bindung erzwingt das GCM-AAD). */
  exam: string;
  /** Platz-Code dieses Platzes. */
  seat: string;
  /** Titel der Prüfung (nur Anzeige). */
  title?: string;
  /** Mit RSA-OAEP umschlossener AES-Schlüssel (Hex). */
  ek: string;
  /** Initialisierungsvektor für AES-GCM (Hex, 12 Byte). */
  iv: string;
  /** Verschlüsseltes Projekt (Hex, inkl. GCM-Prüfsumme). */
  ct: string;
}

/** Web Crypto (Browser und Node.js); der Kern kennt die DOM-Typen nicht. */
const platform = globalThis as unknown as {
  crypto: {
    getRandomValues(a: Uint8Array): Uint8Array;
    subtle: {
      generateKey(algorithm: object, extractable: boolean, usages: string[]): Promise<{ publicKey: unknown; privateKey: unknown }>;
      exportKey(format: 'spki' | 'pkcs8' | 'raw', key: unknown): Promise<ArrayBuffer>;
      importKey(format: 'spki' | 'pkcs8' | 'raw', keyData: Uint8Array, algorithm: object, extractable: boolean, usages: string[]): Promise<unknown>;
      encrypt(algorithm: object, key: unknown, data: Uint8Array): Promise<ArrayBuffer>;
      decrypt(algorithm: object, key: unknown, data: Uint8Array): Promise<ArrayBuffer>;
    };
  };
  TextEncoder: new () => { encode(text: string): Uint8Array };
  TextDecoder: new () => { decode(data: Uint8Array): string };
};

const RSA = { name: 'RSA-OAEP', modulusLength: 2048, publicExponent: new Uint8Array([1, 0, 1]), hash: 'SHA-256' };
const RSA_IMPORT = { name: 'RSA-OAEP', hash: 'SHA-256' };

const hex = (bytes: Uint8Array) => [...bytes].map((b) => b.toString(16).padStart(2, '0')).join('');
const fromHex = (text: string) => new Uint8Array((text.match(/../g) ?? []).map((h) => parseInt(h, 16)));
const bytes = (buffer: ArrayBuffer) => new Uint8Array(buffer);
const aad = (examId: string, seat: string) => new platform.TextEncoder().encode(`${SUBMISSION_FORMAT}:${examId}:${seat}`);

/** Neues Schlüsselpaar für eine Prüfung (beim Erstellen). */
export async function generateSealKeys(): Promise<ExamSealKeys> {
  const pair = await platform.crypto.subtle.generateKey(RSA, true, ['encrypt', 'decrypt']);
  const pub = bytes(await platform.crypto.subtle.exportKey('spki', pair.publicKey));
  const priv = bytes(await platform.crypto.subtle.exportKey('pkcs8', pair.privateKey));
  return { public: hex(pub), private: hex(priv) };
}

/** Versiegelt ein Projekt mit dem öffentlichen Schlüssel der Prüfung. */
export async function sealSubmission(input: { examId: string; seat: string; title?: string; publicKey: string; project: unknown }): Promise<SealedSubmission> {
  const pub = await platform.crypto.subtle.importKey('spki', fromHex(input.publicKey), RSA_IMPORT, false, ['encrypt']);
  const aesRaw = platform.crypto.getRandomValues(new Uint8Array(32));
  const aesKey = await platform.crypto.subtle.importKey('raw', aesRaw, { name: 'AES-GCM' }, false, ['encrypt']);
  const iv = platform.crypto.getRandomValues(new Uint8Array(12));
  const data = new platform.TextEncoder().encode(JSON.stringify(input.project));
  const ct = bytes(await platform.crypto.subtle.encrypt({ name: 'AES-GCM', iv, additionalData: aad(input.examId, input.seat) }, aesKey, data));
  const ek = bytes(await platform.crypto.subtle.encrypt(RSA_IMPORT, pub, aesRaw));
  return {
    meta: { format: SUBMISSION_FORMAT, version: SUBMISSION_VERSION },
    exam: input.examId,
    seat: input.seat,
    ...(input.title ? { title: input.title } : {}),
    ek: hex(ek),
    iv: hex(iv),
    ct: hex(ct),
  };
}

/** Entsiegelt eine Abgabe mit dem privaten Schlüssel der Prüfung (nur Lehrperson). */
export async function unsealSubmission(sealed: SealedSubmission, privateKey: string): Promise<{ examId: string; seat: string; project: unknown }> {
  const priv = await platform.crypto.subtle.importKey('pkcs8', fromHex(privateKey), RSA_IMPORT, false, ['decrypt']);
  const aesRaw = bytes(await platform.crypto.subtle.decrypt(RSA_IMPORT, priv, fromHex(sealed.ek)));
  const aesKey = await platform.crypto.subtle.importKey('raw', aesRaw, { name: 'AES-GCM' }, false, ['decrypt']);
  const data = bytes(await platform.crypto.subtle.decrypt({ name: 'AES-GCM', iv: fromHex(sealed.iv), additionalData: aad(sealed.exam, sealed.seat) }, aesKey, fromHex(sealed.ct)));
  const project = JSON.parse(new platform.TextDecoder().decode(data));
  return { examId: sealed.exam, seat: sealed.seat, project };
}

/** Liest und prüft die Hülle einer versiegelten Abgabe (vor dem Entsiegeln). */
export function parseSealed(text: string): SealedSubmission | null {
  let data: unknown;
  try {
    data = JSON.parse(text);
  } catch {
    return null;
  }
  const obj = (v: unknown): v is Record<string, unknown> => typeof v === 'object' && v !== null && !Array.isArray(v);
  if (!obj(data) || !obj(data.meta) || data.meta.format !== SUBMISSION_FORMAT) return null;
  const str = (v: unknown, max: number) => (typeof v === 'string' && v.length > 0 && v.length <= max ? v : null);
  const hexStr = (v: unknown, max: number) => (typeof v === 'string' && v.length > 0 && v.length <= max && v.length % 2 === 0 && /^[0-9a-f]+$/.test(v) ? v : null);
  const exam = str(data.exam, 40);
  const seat = str(data.seat, 40);
  const ek = hexStr(data.ek, MAX_KEY_HEX);
  const iv = hexStr(data.iv, 48);
  const ct = hexStr(data.ct, MAX_CIPHER_HEX);
  if (!exam || !seat || !ek || !iv || !ct) return null;
  return { meta: { format: SUBMISSION_FORMAT, version: SUBMISSION_VERSION }, exam, seat, ...(str(data.title, 200) ? { title: data.title as string } : {}), ek, iv, ct };
}
